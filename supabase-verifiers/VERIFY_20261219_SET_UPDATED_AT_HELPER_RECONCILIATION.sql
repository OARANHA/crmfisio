\set ON_ERROR_STOP on
\pset pager off

-- Verifier for 20261219_set_updated_at_helper_reconciliation.sql
-- Production-safe: catalog reads only.
DO $verify$
DECLARE
  v_oid oid := to_regprocedure('public.set_updated_at()');
  v_language text;
  v_return_type regtype;
  v_security_definer boolean;
  v_source text;
BEGIN
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'set_updated_at_helper_missing';
  END IF;

  SELECT l.lanname, p.prorettype::regtype, p.prosecdef, p.prosrc
    INTO v_language, v_return_type, v_security_definer, v_source
  FROM pg_proc p
  JOIN pg_language l ON l.oid = p.prolang
  WHERE p.oid = v_oid;

  IF v_language IS DISTINCT FROM 'plpgsql' THEN
    RAISE EXCEPTION 'set_updated_at_helper_language_mismatch:%', v_language;
  END IF;

  IF v_return_type IS DISTINCT FROM 'trigger'::regtype THEN
    RAISE EXCEPTION 'set_updated_at_helper_return_type_mismatch:%', v_return_type;
  END IF;

  IF v_security_definer IS TRUE THEN
    RAISE EXCEPTION 'set_updated_at_helper_security_definer_forbidden';
  END IF;

  IF position('new.updated_at' in lower(v_source)) = 0
     OR position('return new' in lower(v_source)) = 0 THEN
    RAISE EXCEPTION 'set_updated_at_helper_body_mismatch';
  END IF;

  IF has_function_privilege('anon', v_oid, 'EXECUTE')
     OR has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
    RAISE EXCEPTION 'set_updated_at_helper_browser_execute_must_be_denied';
  END IF;

  -- The helper only makes sense if the triggers that depend on it are bound to it.
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.clinic_opening_hours'::regclass
      AND t.tgfoid = v_oid
      AND NOT t.tgisinternal
  ) THEN
    RAISE EXCEPTION 'set_updated_at_trigger_binding_missing:clinic_opening_hours';
  END IF;
END
$verify$;

SELECT 'VERIFY SET_UPDATED_AT HELPER RECONCILIATION OK' AS result;
