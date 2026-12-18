BEGIN;
ALTER TABLE public.photo_batches ADD COLUMN intake_finalized_at timestamptz;
ALTER TABLE public.processing_jobs ADD COLUMN lease_token uuid, ADD COLUMN locked_at timestamptz;
CREATE UNIQUE INDEX jobs_download_once ON public.processing_jobs(photo_id) WHERE job_type='download';
CREATE UNIQUE INDEX jobs_verify_once ON public.processing_jobs(batch_id) WHERE job_type='verify';
CREATE FUNCTION public.close_due_batches(p_limit integer DEFAULT 50) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE b public.photo_batches; idle timestamptz; n integer:=0; missing integer:=0; acct uuid; prop uuid;
BEGIN
 FOR b IN SELECT * FROM public.photo_batches WHERE status='received' AND intake_finalized_at IS NULL AND expected_photo_count>0 AND (SELECT greatest(max(t.created_at),max(t.sent_at)) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id)<=now()-make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1)) ORDER BY created_at LIMIT greatest(1,least(p_limit,100)) LOOP
  IF NOT pg_try_advisory_xact_lock(hashtextextended(b.telegram_chat_id::text||':'||b.telegram_user_id::text||':'||b.telegram_topic_id::text,0)) THEN CONTINUE; END IF;
  SELECT * INTO b FROM public.photo_batches WHERE id=b.id AND status='received' AND intake_finalized_at IS NULL FOR UPDATE SKIP LOCKED;
  IF b.id IS NULL THEN CONTINUE; END IF;
  SELECT greatest(max(created_at),max(sent_at)) INTO idle FROM public.telegram_messages WHERE batch_id=b.id;
  IF idle IS NULL OR idle>now()-make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1)) THEN CONTINUE; END IF;
  IF b.expected_photo_count=0 THEN CONTINUE; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.brokers WHERE id=b.broker_id AND is_active) OR b.detected_property_code IS NULL OR EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open') THEN
   UPDATE public.photo_batches SET status='pending_identification',closed_at=coalesce(closed_at,now()),intake_finalized_at=now() WHERE id=b.id;
   INSERT INTO public.batch_exceptions(batch_id,exception_type,message) SELECT b.id,'missing_property_code','Identification or active broker required' WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open');
   missing:=missing+1; CONTINUE;
  END IF;
  acct:=NULL; prop:=b.property_id;
  IF (SELECT count(*) FROM public.imoview_accounts WHERE is_default)=1 THEN
   SELECT id INTO acct FROM public.imoview_accounts WHERE is_default;
   INSERT INTO public.properties(property_code,imoview_account_id) VALUES(b.detected_property_code,acct) ON CONFLICT(imoview_account_id,property_code) DO UPDATE SET property_code=excluded.property_code RETURNING id INTO prop;
  END IF;
  UPDATE public.photo_batches SET closed_at=coalesce(closed_at,now()),intake_finalized_at=now(),property_id=prop WHERE id=b.id;
  INSERT INTO public.processing_jobs(batch_id,photo_id,job_type,max_attempts)
   SELECT b.id,p.id,'download',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1) FROM public.photos p WHERE batch_id=b.id AND status='pending_download' ON CONFLICT DO NOTHING;
  n:=n+1;
 END LOOP;
 RETURN jsonb_build_object('closed',n,'pending_identification',missing,'ambiguous',0);
END $$;
CREATE FUNCTION public.fail_download_job(p_job_id uuid,p_lease_token uuid,p_error_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; code text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token THEN RAISE EXCEPTION 'stale lease'; END IF;
 code:=CASE WHEN p_error_code IN ('telegram_failed','storage_failed','invalid_image','too_large','integrity_failed','lease_expired') THEN p_error_code ELSE 'download_failed' END;
 UPDATE public.processing_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,run_after=now()+make_interval(mins=>power(2,least(attempts,10))::int),last_error=code,lease_token=NULL,locked_at=NULL WHERE id=j.id;
 UPDATE public.photos SET last_error=code WHERE id=j.photo_id;
 IF j.attempts>=j.max_attempts THEN
  UPDATE public.photo_batches SET status='failed' WHERE id=j.batch_id;
  INSERT INTO public.batch_exceptions(batch_id,photo_id,exception_type,message) SELECT j.batch_id,j.photo_id,'unrecoverable_photo',code WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE photo_id=j.photo_id AND status='open');
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
CREATE FUNCTION public.claim_download_job(p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type='download' AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.fail_download_job(j.id,j.lease_token,'lease_expired');
 END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type='download' AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND b.intake_finalized_at IS NOT NULL AND b.status='received' AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') AND (p_job_id IS NULL OR q.id=p_job_id) ORDER BY q.created_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,lease_token=gen_random_uuid(),locked_at=now() WHERE id=j.id RETURNING * INTO j;
 UPDATE public.photos SET download_attempts=download_attempts+1 WHERE id=j.photo_id;
 SELECT jsonb_build_object('job_id',j.id,'batch_id',j.batch_id,'photo_id',p.id,'file_id',p.telegram_file_id,'property_code',b.detected_property_code,'sequence_number',p.sequence_number,'attempts',j.attempts,'lease_token',j.lease_token) INTO result FROM public.photos p JOIN public.photo_batches b ON b.id=p.batch_id WHERE p.id=j.photo_id;
 RETURN result;
END $$;
CREATE FUNCTION public.complete_download_job(p_job_id uuid,p_lease_token uuid,p_original_path text,p_sha256 text,p_size bigint,p_width integer,p_height integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; p public.photos; b public.photo_batches; prefix text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 SELECT * INTO p FROM public.photos WHERE id=j.photo_id FOR UPDATE;
 prefix:=b.detected_property_code||'/'||b.id::text||'/original/'||p.sequence_number::text;
 IF j.job_type<>'download' OR p.batch_id IS DISTINCT FROM b.id OR b.status<>'received' OR b.intake_finalized_at IS NULL OR p_original_path IS NULL OR p_sha256 IS NULL OR p.original_path IS NOT NULL OR p_original_path NOT IN (prefix||'.jpg',prefix||'.png',prefix||'.webp',prefix||'.gif') OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR p_size>20971520 OR p_width IS NULL OR p_width<=0 OR p_width>50000 OR p_height IS NULL OR p_height<=0 OR p_height>50000 THEN RAISE EXCEPTION 'invalid metadata'; END IF;
 UPDATE public.photos SET status='downloaded',original_path=p_original_path,original_sha256=p_sha256,file_size_bytes=p_size,width=p_width,height=p_height,last_error=NULL WHERE id=p.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL,last_error=NULL WHERE id=j.id;
 IF (SELECT count(*) FROM public.photos WHERE batch_id=b.id)=b.expected_photo_count AND NOT EXISTS(SELECT 1 FROM public.photos WHERE batch_id=b.id AND status<>'downloaded') THEN
  UPDATE public.photo_batches SET status='downloaded' WHERE id=b.id;
  UPDATE public.properties SET current_stage='downloaded' WHERE id=b.property_id;
  INSERT INTO public.processing_jobs(batch_id,job_type) VALUES(b.id,'verify') ON CONFLICT DO NOTHING;
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.close_due_batches(integer),public.claim_download_job(uuid),public.complete_download_job(uuid,uuid,text,text,bigint,integer,integer),public.fail_download_job(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.close_due_batches(integer),public.claim_download_job(uuid),public.complete_download_job(uuid,uuid,text,text,bigint,integer,integer),public.fail_download_job(uuid,uuid,text) TO service_role;
COMMIT;
