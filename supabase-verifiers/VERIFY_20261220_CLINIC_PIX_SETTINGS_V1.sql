-- MedicsPro — catalogo: Clinic Pix Settings V1 (contrato estrutural somente leitura).
BEGIN;
SET TRANSACTION READ ONLY;

DO $$
DECLARE
  v_policy_count integer;
  v_check_count integer;
BEGIN
  IF to_regclass('public.clinic_pix_settings') IS NULL THEN
    RAISE EXCEPTION 'clinic_pix_settings table missing';
  END IF;

  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'public.clinic_pix_settings'::regclass) THEN
    RAISE EXCEPTION 'clinic_pix_settings RLS not enabled';
  END IF;

  SELECT count(*) INTO v_policy_count
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'clinic_pix_settings'
    AND policyname IN (
      'clinic_pix_settings_select_billing_roles',
      'clinic_pix_settings_insert_admin',
      'clinic_pix_settings_update_admin',
      'clinic_pix_settings_delete_admin'
    );
  IF v_policy_count <> 4 THEN
    RAISE EXCEPTION 'clinic_pix_settings policies missing: %', v_policy_count;
  END IF;

  -- SELECT so para authenticated; escrita direta de anon nunca e concedida.
  IF has_table_privilege('authenticated', 'public.clinic_pix_settings', 'SELECT') IS NOT TRUE
     OR has_table_privilege('authenticated', 'public.clinic_pix_settings', 'INSERT') IS NOT TRUE
     OR has_table_privilege('authenticated', 'public.clinic_pix_settings', 'UPDATE') IS NOT TRUE
     OR has_table_privilege('authenticated', 'public.clinic_pix_settings', 'DELETE') IS NOT TRUE THEN
    RAISE EXCEPTION 'authenticated grants missing on clinic_pix_settings';
  END IF;
  IF has_table_privilege('anon', 'public.clinic_pix_settings', 'SELECT')
     OR has_table_privilege('anon', 'public.clinic_pix_settings', 'INSERT')
     OR has_table_privilege('anon', 'public.clinic_pix_settings', 'UPDATE')
     OR has_table_privilege('anon', 'public.clinic_pix_settings', 'DELETE') THEN
    RAISE EXCEPTION 'anon must not access clinic_pix_settings';
  END IF;

  SELECT count(*) INTO v_check_count
  FROM pg_constraint
  WHERE conrelid = 'public.clinic_pix_settings'::regclass
    AND contype = 'c'
    AND conname IN (
      'clinic_pix_settings_key_type_check',
      'clinic_pix_settings_key_length_check',
      'clinic_pix_settings_key_shape_check',
      'clinic_pix_settings_name_check',
      'clinic_pix_settings_city_check'
    );
  IF v_check_count <> 5 THEN
    RAISE EXCEPTION 'clinic_pix_settings checks missing: %', v_check_count;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.clinic_pix_settings'::regclass
      AND tgname = 'trg_clinic_pix_settings_updated_at'
      AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'clinic_pix_settings updated_at trigger missing';
  END IF;

  IF to_regprocedure('public.set_updated_at()') IS NULL THEN
    RAISE EXCEPTION 'public.set_updated_at() missing';
  END IF;
END $$;

ROLLBACK;
\echo 'MEDICSPRO CLINIC PIX SETTINGS V1 VERIFY PASSED'
