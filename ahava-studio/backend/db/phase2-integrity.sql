BEGIN;
ALTER TABLE photos ADD COLUMN integrity_verified_at timestamptz, ADD COLUMN duplicate_of_photo_id uuid REFERENCES photos(id);
ALTER TABLE photo_batches ADD COLUMN integrity_verified_at timestamptz, ADD COLUMN received_photo_count integer, ADD COLUMN original_zip_sha256 text, ADD COLUMN original_zip_size_bytes bigint, ADD COLUMN original_zip_manifest jsonb;
CREATE UNIQUE INDEX jobs_original_package_once ON processing_jobs(batch_id) WHERE job_type='package';
CREATE FUNCTION public.claim_preparation_job(p_job_type text,p_job_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; result jsonb;
BEGIN
 IF p_job_type IS NULL OR p_job_type NOT IN ('verify','package') THEN RAISE EXCEPTION 'invalid type'; END IF;
 FOR j IN SELECT * FROM public.processing_jobs WHERE job_type IN ('verify','package') AND status='running' AND locked_at<now()-interval '10 minutes' FOR UPDATE SKIP LOCKED LOOP
 PERFORM public.fail_preparation_job(j.id,j.lease_token,'lease_expired'); END LOOP;
 SELECT q.* INTO j FROM public.processing_jobs q JOIN public.photo_batches b ON b.id=q.batch_id WHERE q.job_type=p_job_type AND q.status='queued' AND q.run_after<=now() AND q.attempts<q.max_attempts AND (p_job_id IS NULL OR q.id=p_job_id) AND ((p_job_type='verify' AND b.status='downloaded') OR (p_job_type='package' AND b.status='awaiting_edit' AND b.integrity_verified_at IS NOT NULL)) AND EXISTS(SELECT 1 FROM public.brokers br WHERE br.id=b.broker_id AND br.is_active) AND NOT EXISTS(SELECT 1 FROM public.batch_exceptions e WHERE e.batch_id=b.id AND e.status='open') ORDER BY q.created_at LIMIT 1 FOR UPDATE OF q SKIP LOCKED;
 IF j.id IS NULL THEN RETURN NULL; END IF;
 UPDATE public.processing_jobs SET status='running',attempts=attempts+1,locked_at=now(),lease_token=gen_random_uuid() WHERE id=j.id RETURNING * INTO j;
 SELECT jsonb_build_object('job_id',j.id,'lease_token',j.lease_token,'batch_id',b.id,'property_code',b.detected_property_code,'expected_photo_count',b.expected_photo_count,'received_photo_count',coalesce(b.received_photo_count,b.expected_photo_count),'photos',(SELECT jsonb_agg(to_jsonb(p) ORDER BY sequence_number) FROM public.photos p WHERE p.batch_id=b.id)) INTO result FROM public.photo_batches b WHERE id=j.batch_id;
 RETURN result;
END $$;
CREATE FUNCTION public.complete_integrity_job(p_job_id uuid,p_lease_token uuid,p_report jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; b public.photo_batches; r jsonb; photo public.photos; bad integer:=0; n integer;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type IS DISTINCT FROM 'verify' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 IF b.status<>'downloaded' OR jsonb_typeof(p_report) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid state'; END IF;
 SELECT count(*) INTO n FROM public.photos WHERE batch_id=b.id;
 IF n=0 OR jsonb_array_length(p_report)<>n OR n<>coalesce(b.received_photo_count,b.expected_photo_count) OR (SELECT count(DISTINCT x->>'photo_id') FROM jsonb_array_elements(p_report) x)<>n THEN RAISE EXCEPTION 'photo set mismatch'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_report) LOOP
 SELECT * INTO photo FROM public.photos WHERE id=(r->>'photo_id')::uuid AND batch_id=b.id FOR UPDATE;
 IF photo.id IS NULL OR photo.original_path IS DISTINCT FROM r->>'original_path' OR r->>'valid' NOT IN ('true','false') OR r->>'valid' IS NULL THEN RAISE EXCEPTION 'stale report'; END IF;
 IF r->>'valid'='false' OR r->>'sha256' IS NULL OR r->>'sha256' !~ '^[0-9a-f]{64}$' OR coalesce((r->>'size')::bigint,0)<=0 OR (r->>'size')::bigint>20971520 OR coalesce((r->>'width')::bigint,0)*coalesce((r->>'height')::bigint,0)>12000000 OR r->>'sha256' IS DISTINCT FROM photo.original_sha256 OR (r->>'size')::bigint IS DISTINCT FROM photo.file_size_bytes OR coalesce((r->>'width')::integer,0)<=0 OR coalesce((r->>'height')::integer,0)<=0 THEN
 bad:=bad+1; UPDATE public.photos SET status='corrupted',last_error='integrity_failed',integrity_verified_at=NULL WHERE id=photo.id;
 ELSE UPDATE public.photos SET width=(r->>'width')::integer,height=(r->>'height')::integer,integrity_verified_at=now() WHERE id=photo.id; END IF;
 END LOOP;
 IF bad>0 THEN
 UPDATE public.processing_jobs SET status='queued',lease_token=NULL,locked_at=NULL,last_error='integrity_failed',run_after=now()+interval '2 minutes' WHERE id=j.id;
 IF EXISTS(SELECT 1 FROM public.photos p LEFT JOIN public.processing_jobs d ON d.photo_id=p.id AND d.job_type='download' WHERE p.batch_id=b.id AND p.status='corrupted' AND (d.id IS NULL OR d.attempts>=d.max_attempts)) THEN
 UPDATE public.photo_batches SET status='failed',integrity_verified_at=NULL WHERE id=b.id;
 UPDATE public.processing_jobs SET status='failed' WHERE id=j.id;
 INSERT INTO public.batch_exceptions(batch_id,exception_type,message) VALUES(b.id,'unrecoverable_photo','Integrity retries exhausted; originals preserved');
 ELSE
 UPDATE public.processing_jobs d SET status='queued',run_after=now()+make_interval(mins=>power(2,least(d.attempts,10))::int),lease_token=NULL,locked_at=NULL,last_error='integrity_failed' FROM public.photos p WHERE d.photo_id=p.id AND d.job_type='download' AND p.batch_id=b.id AND p.status='corrupted';
 UPDATE public.photo_batches SET status='received',integrity_verified_at=NULL WHERE id=b.id;
 END IF;
 RETURN jsonb_build_object('ok',true,'valid',false,'total',n,'corrupted',(SELECT coalesce(jsonb_agg(id),'[]'::jsonb) FROM public.photos WHERE batch_id=b.id AND status='corrupted'));
 END IF;
 UPDATE public.photos p SET duplicate_of_photo_id=(SELECT k.id FROM public.photos k WHERE k.batch_id=p.batch_id AND k.original_sha256=p.original_sha256 AND k.sequence_number<p.sequence_number ORDER BY k.sequence_number LIMIT 1) WHERE p.batch_id=b.id;
 UPDATE public.photo_batches SET received_photo_count=coalesce(received_photo_count,expected_photo_count),expected_photo_count=(SELECT count(*) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL),integrity_verified_at=now(),status='awaiting_edit' WHERE id=b.id;
 UPDATE public.properties SET current_stage='awaiting_edit' WHERE id=b.property_id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL WHERE id=j.id;
 INSERT INTO public.processing_jobs(batch_id,job_type,max_attempts) VALUES(b.id,'package',1+(SELECT max_retries FROM public.app_settings WHERE singleton=1)) ON CONFLICT DO NOTHING;
 RETURN jsonb_build_object('ok',true,'valid',true,'total',n,'unique',(SELECT count(*) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL),'duplicates',(SELECT coalesce(jsonb_agg(id),'[]'::jsonb) FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NOT NULL),'corrupted','[]'::jsonb);
END $$;
CREATE FUNCTION public.complete_package_job(p_job_id uuid,p_lease_token uuid,p_path text,p_sha256 text,p_size bigint,p_manifest jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs; b public.photo_batches;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type IS DISTINCT FROM 'package' OR j.lease_token IS DISTINCT FROM p_lease_token OR j.locked_at<now()-interval '10 minutes' THEN RAISE EXCEPTION 'stale lease'; END IF;
 SELECT * INTO b FROM public.photo_batches WHERE id=j.batch_id FOR UPDATE;
 IF b.status<>'awaiting_edit' OR b.integrity_verified_at IS NULL OR p_path IS DISTINCT FROM b.detected_property_code||'/'||b.id::text||'/original.zip' OR p_sha256 IS NULL OR p_sha256 !~ '^[0-9a-f]{64}$' OR p_size IS NULL OR p_size<=0 OR jsonb_typeof(p_manifest) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'invalid package'; END IF;
 IF jsonb_array_length(p_manifest)<>b.expected_photo_count OR (SELECT count(DISTINCT x->>'photo_id') FROM jsonb_array_elements(p_manifest) x)<>b.expected_photo_count OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_manifest) x LEFT JOIN public.photos p ON p.id=(x->>'photo_id')::uuid AND p.batch_id=b.id AND p.duplicate_of_photo_id IS NULL WHERE p.id IS NULL OR p.integrity_verified_at IS NULL OR x->>'sha256' IS DISTINCT FROM p.original_sha256 OR (x->>'size')::bigint IS DISTINCT FROM p.file_size_bytes) THEN RAISE EXCEPTION 'manifest mismatch'; END IF;
 IF EXISTS(
 SELECT 1 FROM jsonb_array_elements(p_manifest) WITH ORDINALITY r(x,ord)
 JOIN (SELECT id,row_number() OVER(ORDER BY sequence_number) ord,original_path FROM public.photos WHERE batch_id=b.id AND duplicate_of_photo_id IS NULL) p ON p.id=(r.x->>'photo_id')::uuid
 WHERE r.ord<>p.ord OR r.x->>'name' IS DISTINCT FROM lpad(p.ord::text,3,'0')||'.'||substring(p.original_path from '\.([a-z]+)$')
 ) THEN RAISE EXCEPTION 'manifest ordering mismatch'; END IF;
 IF b.original_zip_path IS NOT NULL AND (b.original_zip_path IS DISTINCT FROM p_path OR b.original_zip_sha256 IS DISTINCT FROM p_sha256) THEN RAISE EXCEPTION 'immutable package'; END IF;
 UPDATE public.photo_batches SET original_zip_path=p_path,original_zip_sha256=p_sha256,original_zip_size_bytes=p_size,original_zip_manifest=p_manifest WHERE id=b.id;
 UPDATE public.processing_jobs SET status='done',lease_token=NULL,locked_at=NULL WHERE id=j.id;
 RETURN jsonb_build_object('ok',true);
END $$;
CREATE FUNCTION public.fail_preparation_job(p_job_id uuid,p_lease_token uuid,p_error_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public.processing_jobs;
BEGIN
 SELECT * INTO j FROM public.processing_jobs WHERE id=p_job_id FOR UPDATE;
 IF j.status IS DISTINCT FROM 'running' OR j.job_type NOT IN ('verify','package') OR j.lease_token IS DISTINCT FROM p_lease_token THEN RAISE EXCEPTION 'stale lease'; END IF;
 UPDATE public.processing_jobs SET status=CASE WHEN attempts<max_attempts THEN 'queued' ELSE 'failed' END,run_after=now()+make_interval(mins=>power(2,least(attempts,10))::int),lease_token=NULL,locked_at=NULL,last_error='preparation_failed' WHERE id=j.id;
 IF j.attempts>=j.max_attempts THEN UPDATE public.photo_batches SET status='failed' WHERE id=j.batch_id; INSERT INTO public.batch_exceptions(batch_id,exception_type,message) VALUES(j.batch_id,'count_mismatch','Preparation failed; originals preserved'); END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.claim_preparation_job(text,uuid),public.complete_integrity_job(uuid,uuid,jsonb),public.complete_package_job(uuid,uuid,text,text,bigint,jsonb),public.fail_preparation_job(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_preparation_job(text,uuid),public.complete_integrity_job(uuid,uuid,jsonb),public.complete_package_job(uuid,uuid,text,text,bigint,jsonb),public.fail_preparation_job(uuid,uuid,text) TO service_role;
COMMIT;
