-- MedicsPro — catalogo: Clinic SUS / BPA-I V1 (contrato estrutural somente leitura).
BEGIN;
SET TRANSACTION READ ONLY;

DO $$
DECLARE
  v_table text;
  v_policy_count integer;
  v_policies_expected integer;
  v_check_count integer;
  v_trigger_count integer;
  v_anon boolean;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'clinic_sus_settings',
    'clinic_sus_professionals',
    'patient_sus_profiles',
    'clinic_sus_procedures',
    'sus_bpa_records',
    'sus_bpa_exports'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      RAISE EXCEPTION 'missing SUS BPA table: %', v_table;
    END IF;
    IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = ('public.' || v_table)::regclass) THEN
      RAISE EXCEPTION 'RLS not enabled on %', v_table;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clinic_sus_settings'
    AND policyname IN ('clinic_sus_settings_select_billing','clinic_sus_settings_insert_billing','clinic_sus_settings_update_billing','clinic_sus_settings_delete_billing');
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'clinic_sus_settings policies missing: %', v_policy_count; END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clinic_sus_professionals'
    AND policyname IN ('clinic_sus_professionals_select_billing_or_self','clinic_sus_professionals_insert_billing','clinic_sus_professionals_update_billing','clinic_sus_professionals_delete_billing');
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'clinic_sus_professionals policies missing: %', v_policy_count; END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'patient_sus_profiles'
    AND policyname IN ('patient_sus_profiles_select_billing','patient_sus_profiles_insert_billing','patient_sus_profiles_update_billing','patient_sus_profiles_delete_billing');
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'patient_sus_profiles policies missing: %', v_policy_count; END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clinic_sus_procedures'
    AND policyname IN ('clinic_sus_procedures_select_billing','clinic_sus_procedures_insert_billing','clinic_sus_procedures_update_billing','clinic_sus_procedures_delete_billing');
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'clinic_sus_procedures policies missing: %', v_policy_count; END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sus_bpa_records'
    AND policyname IN ('sus_bpa_records_select_billing','sus_bpa_records_insert_billing','sus_bpa_records_update_draft_billing','sus_bpa_records_delete_draft_billing');
  IF v_policy_count <> 4 THEN RAISE EXCEPTION 'sus_bpa_records policies missing: %', v_policy_count; END IF;

  SELECT count(*) INTO v_policy_count FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sus_bpa_exports'
    AND policyname IN ('sus_bpa_exports_select_billing');
  IF v_policy_count <> 1 THEN RAISE EXCEPTION 'sus_bpa_exports policies missing: %', v_policy_count; END IF;

  -- authenticated grants: CRUD nas tabelas operacionais; somente SELECT em exports.
  FOREACH v_table IN ARRAY ARRAY[
    'clinic_sus_settings','clinic_sus_professionals','patient_sus_profiles','clinic_sus_procedures','sus_bpa_records'
  ] LOOP
    IF has_table_privilege('authenticated', 'public.' || v_table, 'SELECT') IS NOT TRUE
       OR has_table_privilege('authenticated', 'public.' || v_table, 'INSERT') IS NOT TRUE
       OR has_table_privilege('authenticated', 'public.' || v_table, 'UPDATE') IS NOT TRUE
       OR has_table_privilege('authenticated', 'public.' || v_table, 'DELETE') IS NOT TRUE THEN
      RAISE EXCEPTION 'authenticated CRUD grants missing on %', v_table;
    END IF;
    IF has_table_privilege('anon', 'public.' || v_table, 'SELECT')
       OR has_table_privilege('anon', 'public.' || v_table, 'INSERT')
       OR has_table_privilege('anon', 'public.' || v_table, 'UPDATE')
       OR has_table_privilege('anon', 'public.' || v_table, 'DELETE') THEN
      RAISE EXCEPTION 'anon must not access %', v_table;
    END IF;
  END LOOP;

  IF has_table_privilege('authenticated', 'public.sus_bpa_exports', 'SELECT') IS NOT TRUE THEN
    RAISE EXCEPTION 'authenticated SELECT missing on sus_bpa_exports';
  END IF;
  IF has_table_privilege('authenticated', 'public.sus_bpa_exports', 'INSERT')
     OR has_table_privilege('authenticated', 'public.sus_bpa_exports', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.sus_bpa_exports', 'DELETE') THEN
    RAISE EXCEPTION 'direct write grants on sus_bpa_exports must be absent';
  END IF;

  -- Checks principais por tabela.
  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.clinic_sus_settings'::regclass AND contype = 'c'
    AND conname IN ('clinic_sus_settings_cnes_check','clinic_sus_settings_responsible_name_check','clinic_sus_settings_responsible_acronym_check','clinic_sus_settings_responsible_document_check','clinic_sus_settings_destination_name_check','clinic_sus_settings_destination_indicator_check','clinic_sus_settings_system_version_check');
  IF v_check_count <> 7 THEN RAISE EXCEPTION 'clinic_sus_settings checks missing: %', v_check_count; END IF;

  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.clinic_sus_professionals'::regclass AND contype = 'c'
    AND conname IN ('clinic_sus_professionals_cns_check','clinic_sus_professionals_cbo_check','clinic_sus_professionals_team_check');
  IF v_check_count <> 3 THEN RAISE EXCEPTION 'clinic_sus_professionals checks missing: %', v_check_count; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.clinic_sus_professionals'::regclass AND conname = 'clinic_sus_professionals_clinic_profile_key' AND contype = 'u') THEN
    RAISE EXCEPTION 'clinic_sus_professionals unique clinic_profile missing';
  END IF;

  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.patient_sus_profiles'::regclass AND contype = 'c'
    AND conname IN ('patient_sus_profiles_cns_check','patient_sus_profiles_sexo_check','patient_sus_profiles_municipio_check','patient_sus_profiles_raca_check','patient_sus_profiles_etnia_check','patient_sus_profiles_nacionalidade_check','patient_sus_profiles_cep_check','patient_sus_profiles_numero_check','patient_sus_profiles_complemento_check','patient_sus_profiles_bairro_check');
  IF v_check_count <> 10 THEN RAISE EXCEPTION 'patient_sus_profiles checks missing: %', v_check_count; END IF;

  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.clinic_sus_procedures'::regclass AND contype = 'c'
    AND conname IN ('clinic_sus_procedures_code_check','clinic_sus_procedures_name_check','clinic_sus_procedures_quantity_check','clinic_sus_procedures_carater_check','clinic_sus_procedures_servico_check','clinic_sus_procedures_classificacao_check');
  IF v_check_count <> 6 THEN RAISE EXCEPTION 'clinic_sus_procedures checks missing: %', v_check_count; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.clinic_sus_procedures'::regclass AND conname = 'clinic_sus_procedures_clinic_code_key' AND contype = 'u') THEN
    RAISE EXCEPTION 'clinic_sus_procedures unique clinic_code missing';
  END IF;

  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.sus_bpa_exports'::regclass AND contype = 'c'
    AND conname IN ('sus_bpa_exports_competence_check','sus_bpa_exports_version_check','sus_bpa_exports_file_name_check','sus_bpa_exports_content_check','sus_bpa_exports_record_count_check','sus_bpa_exports_sheet_count_check','sus_bpa_exports_control_check');
  IF v_check_count <> 7 THEN RAISE EXCEPTION 'sus_bpa_exports checks missing: %', v_check_count; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.sus_bpa_exports'::regclass AND conname = 'sus_bpa_exports_clinic_competence_version_key' AND contype = 'u') THEN
    RAISE EXCEPTION 'sus_bpa_exports unique version missing';
  END IF;

  SELECT count(*) INTO v_check_count FROM pg_constraint WHERE conrelid = 'public.sus_bpa_records'::regclass AND contype = 'c'
    AND conname IN ('sus_bpa_records_procedure_code_check','sus_bpa_records_procedure_name_check','sus_bpa_records_quantity_check','sus_bpa_records_cid_check','sus_bpa_records_carater_check','sus_bpa_records_autorizacao_check','sus_bpa_records_servico_check','sus_bpa_records_classificacao_check','sus_bpa_records_status_check','sus_bpa_records_export_state_check');
  IF v_check_count <> 10 THEN RAISE EXCEPTION 'sus_bpa_records checks missing: %', v_check_count; END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'sus_bpa_records' AND indexname = 'uq_sus_bpa_records_active_item') THEN
    RAISE EXCEPTION 'sus_bpa_records anti-duplicate unique index missing';
  END IF;

  -- Triggers de updated_at e tenant.
  SELECT count(*) INTO v_trigger_count FROM pg_trigger
  WHERE NOT tgisinternal
    AND tgname IN (
      'trg_clinic_sus_settings_updated_at','trg_clinic_sus_professionals_updated_at','trg_patient_sus_profiles_updated_at',
      'trg_clinic_sus_procedures_updated_at','trg_sus_bpa_records_updated_at',
      'trg_clinic_sus_professionals_tenant','trg_patient_sus_profiles_tenant','trg_sus_bpa_records_refs'
    );
  IF v_trigger_count <> 8 THEN RAISE EXCEPTION 'SUS BPA triggers missing: %', v_trigger_count; END IF;

  IF to_regprocedure('public.guard_clinic_sus_professional_tenant()') IS NULL
     OR to_regprocedure('public.guard_patient_sus_profile_tenant()') IS NULL
     OR to_regprocedure('public.guard_sus_bpa_record_refs()') IS NULL THEN
    RAISE EXCEPTION 'SUS BPA guard functions missing';
  END IF;

  IF to_regprocedure('public.register_sus_bpa_export(text,text,text,integer,integer,text,uuid[])') IS NULL THEN
    RAISE EXCEPTION 'register_sus_bpa_export missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = 'public.register_sus_bpa_export(text,text,text,integer,integer,text,uuid[])'::regprocedure
      AND p.prosecdef = true
      AND EXISTS (SELECT 1 FROM unnest(p.proconfig) cfg WHERE cfg LIKE 'search_path=%')
  ) THEN
    RAISE EXCEPTION 'register_sus_bpa_export must be SECURITY DEFINER with fixed search_path';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.register_sus_bpa_export(text,text,text,integer,integer,text,uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated EXECUTE missing on register_sus_bpa_export';
  END IF;
  IF has_function_privilege('anon', 'public.register_sus_bpa_export(text,text,text,integer,integer,text,uuid[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute register_sus_bpa_export';
  END IF;
END $$;

ROLLBACK;
\echo 'MEDICSPRO CLINIC SUS BPA V1 VERIFY PASSED'
