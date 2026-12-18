BEGIN;
CREATE OR REPLACE FUNCTION public.claim_download_job(p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type='download' AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
  PERFORM public.fail_download_job(j.id,j.lease_token,'lease_expired');
 END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type='download' AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND b.intake_finalized_at IS NOT NULL AND b.status='received' AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') AND (p_job_id IS NULL OR q.id=p_job_id) ORDER BY q.created_at,q.id LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,lease_token=gen_random_uuid(),locked_at=now() WHERE id=j.id RETURNING * INTO j;
 UPDATE public.photos SET download_attempts=download_attempts+1 WHERE id=j.photo_id;
 SELECT jsonb_build_object('job_id',j.id,'batch_id',j.batch_id,'photo_id',p.id,'file_id',p.telegram_file_id,'property_code',b.detected_property_code,'sequence_number',p.sequence_number,'repair',(p.status='corrupted' OR p.original_path IS NOT NULL),'attempts',j.attempts,'lease_token',j.lease_token) INTO result FROM public.photos p JOIN public.photo_batches b ON b.id=p.batch_id WHERE p.id=j.photo_id;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.complete_download_job(p_job_id uuid,p_lease_token uuid,p_original_path text,p_sha256 text,p_size bigint,p_width integer,p_height integer) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; p public.photos; b public.photo_batches; prefix text;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 SELECT * INTO p FROM public.photos WHERE id=j.photo_id FOR UPDATE;
 prefix:=b.detected_property_code||'/'||b.id::text||'/original/'||p.sequence_number::text;
 IF p.status='corrupted' THEN prefix:=prefix||'_r'||j.attempts::text; END IF;
 IF j.job_type<>'download' OR p.batch_id IS DISTINCT FROM b.id OR b.status<>'received' OR b.intake_finalized_at IS NULL OR p_original_path IS NULL OR p_sha256 IS NULL OR (p.original_path IS NOT NULL AND p.status<>'corrupted') OR p_original_path NOT IN (prefix||'.jpg',prefix||'.png',prefix||'.webp',prefix||'.gif') OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR p_size>20971520 OR p_width IS NULL OR p_width<=0 OR p_width>50000 OR p_height IS NULL OR p_height<=0 OR p_height>50000 THEN RAISE EXCEPTION 'invalid metadata'; END IF;
 UPDATE public.photos SET status='downloaded',integrity_verified_at=NULL,original_path=p_original_path,original_sha256=p_sha256,file_size_bytes=p_size,width=p_width,height=p_height,last_error=NULL WHERE id=p.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL,last_error=NULL WHERE id=j.id;
 IF (SELECT count(*) FROM public.photos WHERE batch_id=b.id)=b.expected_photo_count AND NOT EXISTS(SELECT 1 FROM public.photos WHERE batch_id=b.id AND status<>'downloaded') THEN
  UPDATE public.photo_batches SET status='downloaded' WHERE id=b.id;
  UPDATE public.properties SET current_stage='downloaded' WHERE id=b.property_id;
  INSERT INTO public.processing_jobs(batch_id,job_type,max_attempts) VALUES(b.id,'verify',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) ON CONFLICT (batch_id) WHERE job_type='verify' DO UPDATE SET status='queued',run_after=now(),lease_token=NULL,locked_at=NULL,max_attempts=greatest(public.processing_jobs.attempts+1,1+(SELECT max_retries FROM public.app_settings WHERE singleton=1));
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
UPDATE public.processing_jobs SET max_attempts=greatest(attempts+CASE WHEN status='queued' THEN 1 ELSE 0 END,1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) WHERE job_type='verify';
COMMIT;
