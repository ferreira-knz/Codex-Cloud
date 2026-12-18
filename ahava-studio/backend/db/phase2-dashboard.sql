-- Read-only dashboard. Authorization and every underlying SELECT retain RLS.
CREATE OR REPLACE FUNCTION public.get_dashboard_counts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'Acesso não autorizado' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'total_batches',(SELECT count(*) FROM public.photo_batches),
  'by_status',(SELECT jsonb_object_agg(s.status::text,(SELECT count(*) FROM public.photo_batches b WHERE b.status=s.status)) FROM unnest(enum_range(NULL::public.batch_status)) AS s(status)),
  'open_exceptions',(SELECT count(*) FROM public.batch_exceptions WHERE status='open')
 );
END $$;
REVOKE ALL ON FUNCTION public.get_dashboard_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_counts() TO authenticated;

-- Supabase supplies this publication; lightweight local fixtures need not create it.
DO $$ DECLARE table_name text; BEGIN
 IF EXISTS(SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
  FOREACH table_name IN ARRAY ARRAY['photo_batches','photos','batch_exceptions','stage_history'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename=table_name) THEN
    EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I',table_name);
   END IF;
  END LOOP;
 END IF;
END $$;
