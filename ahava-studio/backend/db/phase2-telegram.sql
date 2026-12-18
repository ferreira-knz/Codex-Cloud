BEGIN;

ALTER TABLE public.photo_batches ADD COLUMN telegram_user_id bigint, ADD COLUMN telegram_topic_id bigint NOT NULL DEFAULT 0, ADD COLUMN media_group_id text;

ALTER TABLE public.telegram_messages ADD COLUMN batch_id uuid REFERENCES public.photo_batches(id);

CREATE INDEX idx_batch_telegram_scope ON public.photo_batches(telegram_chat_id,telegram_user_id,telegram_topic_id,created_at DESC);

CREATE INDEX idx_messages_batch ON public.telegram_messages(batch_id);

CREATE OR REPLACE FUNCTION public.ingest_telegram_update(p_update jsonb) RETURNS jsonb

LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$

DECLARE

 m jsonb:=p_update->'message'; msg public.telegram_messages; b public.photo_batches; broker public.brokers;

 uid bigint:=(p_update->>'update_id')::bigint; chat bigint:=(m->'chat'->>'id')::bigint;

 sender bigint:=(m->'from'->>'id')::bigint; topic bigint:=coalesce((m->>'message_thread_id')::bigint,0);

 txt text:=coalesce(m->>'caption',m->>'text',''); code text; codes text[]; f jsonb; pid uuid;

 sent timestamptz:=to_timestamp((m->>'date')::double precision); ambiguous boolean:=false; n int;

BEGIN

 IF m IS NULL OR uid IS NULL OR chat IS NULL OR sender IS NULL THEN RAISE EXCEPTION 'invalid update'; END IF;

 PERFORM pg_advisory_xact_lock(hashtextextended(chat::text||':'||sender::text||':'||topic::text,0));

 IF EXISTS(SELECT 1 FROM public.telegram_messages WHERE telegram_update_id=uid) THEN RETURN jsonb_build_object('ok',true,'duplicate',true); END IF;

 SELECT * INTO broker FROM public.brokers WHERE telegram_user_id=sender;

 SELECT array_agg(DISTINCT upper(x[1])) INTO codes FROM regexp_matches(txt,'\m(?:im[oó]vel|c[oó]digo|ref(?:er[eê]ncia)?)\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9_-]{0,39})(?![A-Za-z0-9_-])','gi') x WHERE x[1] ~ '[0-9]';

 IF codes IS NULL AND trim(txt) ~ '^[0-9]{1,20}$' THEN codes:=ARRAY[trim(txt)]; END IF;

 ambiguous:=coalesce(cardinality(codes)>1,false); IF cardinality(codes)=1 THEN code:=codes[1]; END IF;

 SELECT value INTO f FROM jsonb_array_elements(coalesce(m->'photo','[]')) ORDER BY ((value->>'width')::bigint*(value->>'height')::bigint) DESC LIMIT 1;

 IF f IS NULL AND m->'document'->>'mime_type' LIKE 'image/%' THEN f:=m->'document'; END IF;

 INSERT INTO public.telegram_messages(telegram_update_id,telegram_message_id,telegram_chat_id,broker_id,media_group_id,message_text,detected_property_code,has_photo,sent_at,raw_payload)

 VALUES(uid,(m->>'message_id')::bigint,chat,broker.id,m->>'media_group_id',txt,code,f IS NOT NULL,sent,p_update) RETURNING * INTO msg;

 -- Pure commands/service messages are audited, without empty batches.

 IF f IS NULL AND code IS NULL AND NOT ambiguous THEN UPDATE public.telegram_messages SET processed=true WHERE id=msg.id; RETURN jsonb_build_object('ok',true,'duplicate',false); END IF;

 SELECT * INTO b FROM public.photo_batches WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND ((m->>'media_group_id' IS NOT NULL AND media_group_id=m->>'media_group_id') OR (m->>'media_group_id' IS NULL AND closed_at IS NULL AND media_group_id IS NULL))

 AND status IN ('received','pending_identification')

 AND sent >= coalesce((SELECT min(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)-interval '5 seconds'

 AND sent <= coalesce((SELECT max(t.sent_at) FROM public.telegram_messages t WHERE t.batch_id=photo_batches.id),created_at)

   +make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL AND code IS NOT NULL AND b.detected_property_code IS NOT NULL AND b.detected_property_code<>code THEN

 IF b.media_group_id IS NOT NULL THEN ambiguous:=true; ELSE UPDATE public.photo_batches SET closed_at=now() WHERE id=b.id; b:=NULL; END IF;

 END IF;

 IF b.id IS NULL AND m->>'media_group_id' IS NOT NULL AND NOT ambiguous THEN

 -- A text code immediately before an album supplies context only while its empty batch is open.

 SELECT * INTO b FROM public.photo_batches WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND closed_at IS NULL AND media_group_id IS NULL AND expected_photo_count=0 AND detected_property_code IS NOT NULL AND (code IS NULL OR detected_property_code=code)

 AND sent BETWEEN (SELECT min(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id) AND (SELECT max(sent_at) FROM public.telegram_messages WHERE batch_id=photo_batches.id)+make_interval(mins=>(SELECT batch_close_minutes FROM public.app_settings WHERE singleton=1))

 ORDER BY created_at DESC,id DESC LIMIT 1 FOR UPDATE;

 IF b.id IS NOT NULL THEN UPDATE public.photo_batches SET media_group_id=m->>'media_group_id' WHERE id=b.id; END IF;

 END IF;

 IF m->>'media_group_id' IS NOT NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic

 AND media_group_id IS NULL AND expected_photo_count=0 AND closed_at IS NULL AND id IS DISTINCT FROM b.id;

 END IF;

 IF b.id IS NULL THEN

 UPDATE public.photo_batches SET closed_at=now() WHERE telegram_chat_id=chat AND telegram_user_id=sender AND telegram_topic_id=topic AND closed_at IS NULL AND (code IS NOT NULL AND detected_property_code IS DISTINCT FROM code);

 INSERT INTO public.photo_batches(telegram_chat_id,telegram_user_id,telegram_topic_id,media_group_id,broker_id,detected_property_code,status)

 VALUES(chat,sender,topic,m->>'media_group_id',broker.id,code,CASE WHEN coalesce(broker.is_active,false) AND NOT ambiguous THEN 'received'::public.batch_status ELSE 'pending_identification'::public.batch_status END) RETURNING * INTO b;

 ELSIF b.detected_property_code IS NULL AND code IS NOT NULL AND NOT ambiguous THEN UPDATE public.photo_batches SET detected_property_code=code WHERE id=b.id;

 END IF;

 IF ambiguous OR NOT coalesce(broker.is_active,false) THEN

 UPDATE public.photo_batches SET status='pending_identification' WHERE id=b.id;

 INSERT INTO public.batch_exceptions(batch_id,exception_type,message)

 SELECT b.id,CASE WHEN ambiguous THEN 'ambiguous_batch'::public.exception_type ELSE 'missing_property_code'::public.exception_type END,

 CASE WHEN ambiguous THEN 'Mais de um código no lote; identificação manual necessária' ELSE 'remetente não cadastrado ou inativo' END

 WHERE NOT EXISTS(SELECT 1 FROM public.batch_exceptions WHERE batch_id=b.id AND status='open');

 END IF;

 UPDATE public.telegram_messages SET batch_id=b.id,processed=true WHERE id=msg.id;

 IF f IS NOT NULL THEN

 SELECT coalesce(max(sequence_number),0)+1 INTO n FROM public.photos WHERE batch_id=b.id;

 INSERT INTO public.photos(batch_id,telegram_message_id,telegram_file_id,telegram_file_unique_id,sequence_number,display_order)

 VALUES(b.id,msg.id,f->>'file_id',f->>'file_unique_id',n,n) ON CONFLICT(batch_id,telegram_file_unique_id) DO NOTHING RETURNING id INTO pid;

 -- Shift to a disjoint positive range before ordering by Telegram message ID.

 UPDATE public.photos SET sequence_number=sequence_number+n+1 WHERE batch_id=b.id;

 WITH ranked AS (SELECT p.id,row_number() OVER(ORDER BY t.telegram_message_id,p.id)::int r FROM public.photos p JOIN public.telegram_messages t ON t.id=p.telegram_message_id WHERE p.batch_id=b.id)

 UPDATE public.photos p SET sequence_number=r.r,display_order=r.r FROM ranked r WHERE p.id=r.id;

 UPDATE public.photo_batches SET expected_photo_count=(SELECT count(*) FROM public.photos WHERE batch_id=b.id) WHERE id=b.id;

 END IF;

 RETURN jsonb_build_object('ok',true,'duplicate',false,'batch_id',b.id,'photo_id',pid);

END $$;

REVOKE ALL ON FUNCTION public.ingest_telegram_update(jsonb) FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.ingest_telegram_update(jsonb) TO service_role;

COMMIT;

