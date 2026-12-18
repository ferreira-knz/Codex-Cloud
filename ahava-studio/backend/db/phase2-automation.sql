BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- Credentials are inserted by a temporary server-side bootstrap, never SQL literals.
CREATE OR REPLACE FUNCTION public.configure_download_automation(p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE secret_id uuid;
BEGIN
  IF p_key IS NULL OR p_key !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid server configuration';
  END IF;
  SELECT id INTO secret_id FROM vault.secrets
    WHERE name IN ('ahava_download_cron_key','ahava_download_service_role') ORDER BY CASE WHEN name='ahava_download_cron_key' THEN 0 ELSE 1 END LIMIT 1;
  IF secret_id IS NULL THEN
    PERFORM vault.create_secret(p_key,'ahava_download_cron_key',
      'Scoped HMAC for Ahava cron; derived server-side from webhook secret');
  ELSE
    PERFORM vault.update_secret(secret_id,p_key,'ahava_download_cron_key',
      'Scoped HMAC for Ahava cron; derived server-side from webhook secret');
  END IF;
  RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.configure_download_automation(text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.configure_download_automation(text) TO service_role;

REVOKE ALL ON vault.secrets,vault.decrypted_secrets FROM anon,authenticated;
-- pg_net queue ACLs are extension-managed. Requests contain only expiring,
-- task-scoped signatures; never put a persistent credential in these headers.

SELECT cron.schedule('ahava-batch-closer','*/2 * * * *',$cron$
  WITH invocation AS (
    SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS stamp
  ), signed AS (
    SELECT stamp,encode(extensions.hmac(stamp||':close',decrypted_secret,'sha256'),'hex') AS signature
    FROM invocation CROSS JOIN vault.decrypted_secrets
    WHERE name='ahava_download_cron_key'
  )
  SELECT net.http_post(
    url:='https://fotqaelmrdtuiqwosbea.supabase.co/functions/v1/download-cron',
    headers:=jsonb_build_object('Content-Type','application/json',
      'x-ahava-timestamp',stamp,'x-ahava-signature',signature),
    body:='{"task":"close"}'::jsonb,timeout_milliseconds:=60000)
  FROM signed;
$cron$);
SELECT cron.schedule('ahava-download-dispatcher','* * * * *',$cron$
  WITH invocation AS (
    SELECT floor(extract(epoch FROM clock_timestamp()))::bigint::text AS stamp
  ), signed AS (
    SELECT stamp,encode(extensions.hmac(stamp||':dispatch',decrypted_secret,'sha256'),'hex') AS signature
    FROM invocation CROSS JOIN vault.decrypted_secrets
    WHERE name='ahava_download_cron_key'
  )
  SELECT net.http_post(
    url:='https://fotqaelmrdtuiqwosbea.supabase.co/functions/v1/download-cron',
    headers:=jsonb_build_object('Content-Type','application/json',
      'x-ahava-timestamp',stamp,'x-ahava-signature',signature),
    body:='{"task":"dispatch"}'::jsonb,timeout_milliseconds:=125000)
  FROM signed;
$cron$);
COMMIT;
