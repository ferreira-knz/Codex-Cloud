BEGIN;
REVOKE INSERT,UPDATE,DELETE ON public.editing_standards FROM authenticated,anon;
-- A reviewed revision must change even for two updates in the same transaction.
CREATE FUNCTION public.touch_editing_standard_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 NEW.updated_at:=greatest(clock_timestamp(),OLD.updated_at+interval '1 microsecond');
 RETURN NEW;
END $$;
DROP TRIGGER trg_editing_standards_updated_at ON public.editing_standards;
CREATE TRIGGER trg_editing_standards_updated_at BEFORE UPDATE ON public.editing_standards
FOR EACH ROW EXECUTE FUNCTION public.touch_editing_standard_revision();
REVOKE ALL ON FUNCTION public.touch_editing_standard_revision() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.save_editing_standard(p_standard_id uuid,p_name text,p_prompt text,p_remove_clutter boolean,p_fix_lighting boolean,p_fix_colors boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result public.editing_standards;
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 IF p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 120 OR p_prompt IS NULL OR length(trim(p_prompt)) NOT BETWEEN 20 AND 12000 OR p_remove_clutter IS NULL OR p_fix_lighting IS NULL OR p_fix_colors IS NULL THEN RAISE EXCEPTION 'invalid standard'; END IF;
 PERFORM pg_advisory_xact_lock(870021684);
 IF p_standard_id IS NULL THEN
 INSERT INTO public.editing_standards(name,prompt,remove_clutter,fix_lighting,fix_colors,ai_model)
 VALUES(trim(p_name),trim(p_prompt),p_remove_clutter,p_fix_lighting,p_fix_colors,'disabled') RETURNING * INTO result;
 ELSE
 SELECT * INTO result FROM public.editing_standards WHERE id=p_standard_id FOR UPDATE;
 IF result.id IS NULL THEN RAISE EXCEPTION 'standard not found'; END IF;
 IF result.is_active OR result.approved_at IS NOT NULL THEN RAISE EXCEPTION 'Approved versions are immutable; create a new version'; END IF;
 UPDATE public.editing_standards SET name=trim(p_name),prompt=trim(p_prompt),remove_clutter=p_remove_clutter,fix_lighting=p_fix_lighting,fix_colors=p_fix_colors,ai_model='disabled' WHERE id=p_standard_id RETURNING * INTO result;
 END IF;
 RETURN to_jsonb(result);
END $$;
CREATE FUNCTION public.activate_editing_standard(standard_id uuid, expected_updated_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result public.editing_standards;
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(870021684);
 SELECT * INTO result FROM public.editing_standards WHERE id=standard_id FOR UPDATE;
 IF result.id IS NULL THEN RAISE EXCEPTION 'standard not found'; END IF;
 IF expected_updated_at IS NULL OR expected_updated_at IS DISTINCT FROM result.updated_at THEN
  RAISE EXCEPTION 'O padrão foi alterado. Recarregue e revise novamente.' USING ERRCODE='40001';
 END IF;
 IF result.name IS NULL OR length(trim(result.name)) NOT BETWEEN 1 AND 120 OR result.prompt IS NULL OR length(trim(result.prompt)) NOT BETWEEN 20 AND 12000 THEN RAISE EXCEPTION 'invalid standard'; END IF;
 UPDATE public.editing_standards SET is_active=false WHERE is_active AND id<>standard_id;
 UPDATE public.editing_standards SET is_active=true,approved_by=coalesce(approved_by,auth.uid()),approved_at=coalesce(approved_at,now()) WHERE id=standard_id RETURNING * INTO result;
 RETURN to_jsonb(result);
END $$;
REVOKE ALL ON FUNCTION public.save_editing_standard(uuid,text,text,boolean,boolean,boolean),public.activate_editing_standard(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_editing_standard(uuid,text,text,boolean,boolean,boolean),public.activate_editing_standard(uuid,timestamptz) TO authenticated;
COMMIT;
