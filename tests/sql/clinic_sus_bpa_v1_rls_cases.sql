-- MedicsPro — Clinic SUS / BPA-I V1: prova de RLS, constraints e RPC em transacao descartavel.
-- Executar como postgres (dono das tabelas) num banco com shim + schema + migrations aplicados.
-- Tudo roda em BEGIN ... ROLLBACK: nenhum fixture persiste.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'owner-a@sus.test'),
  ('22222222-2222-4222-8222-222222222222', 'recep-a@sus.test'),
  ('33333333-3333-4333-8333-333333333333', 'prof-a@sus.test'),
  ('44444444-4444-4444-8444-444444444444', 'fin-a@sus.test'),
  ('55555555-5555-4555-8555-555555555555', 'owner-b@sus.test'),
  ('66666666-6666-4666-8666-666666666666', 'prof-2-a@sus.test');

INSERT INTO public.clinics (id, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Clinica SUS A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Clinica SUS B');

INSERT INTO public.profiles (id, clinic_id, email, nome, role, ativo) VALUES
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-a@sus.test', 'Owner A', 'owner', true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'recep-a@sus.test', 'Recep A', 'recep', true),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prof-a@sus.test', 'Prof A', 'professional', true),
  ('44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'fin-a@sus.test', 'Fin A', 'financeiro', true),
  ('55555555-5555-4555-8555-555555555555', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'owner-b@sus.test', 'Owner B', 'owner', true),
  ('66666666-6666-4666-8666-666666666666', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prof-2-a@sus.test', 'Prof 2 A', 'professional', true);

INSERT INTO public.patients (id, clinic_id, nome, nascimento) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Paciente SUS A', '1985-04-20'),
  ('b0000000-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Paciente SUS B', '1990-01-10');

SET LOCAL ROLE authenticated;

-- 1) Owner A: configura, cadastra profissional/paciente/procedimento, cria rascunho e exporta.
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
DO $$
DECLARE
  v_rows integer;
  v_export_id uuid;
  v_version integer;
  v_record_id uuid := 'c0000000-0000-4000-8000-000000000001';
  v_record_id_2 uuid := 'c0000000-0000-4000-8000-000000000002';
BEGIN
  INSERT INTO public.clinic_sus_settings (clinic_id, cnes, responsible_name, responsible_acronym, responsible_document, destination_name, destination_indicator, system_version)
  VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '1234567', 'Dra. Helena Vilar', 'HVL', '12345678909', 'Secretaria Municipal de Saude', 'M', 'MEDICSPRO');

  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 1 THEN
    RAISE EXCEPTION 'owner-a should see exactly its own SUS settings';
  END IF;

  BEGIN
    INSERT INTO public.clinic_sus_settings (clinic_id, cnes, responsible_name, responsible_acronym, responsible_document, destination_name, destination_indicator, system_version)
    VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '7654321', 'Clinica B', 'CLB', '12345678909', 'Secretaria B', 'M', 'MEDICSPRO');
    RAISE EXCEPTION 'owner-a inserted SUS settings into another clinic';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.clinic_sus_settings SET cnes = '123' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'invalid CNES accepted by check constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  BEGIN
    UPDATE public.clinic_sus_settings SET responsible_acronym = 'hvl' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'lowercase responsible acronym accepted by check constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE public.clinic_sus_settings SET system_version = 'MEDICSPRO2' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF (SELECT system_version FROM public.clinic_sus_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'MEDICSPRO2' THEN
    RAISE EXCEPTION 'owner-a could not update its own SUS settings';
  END IF;

  INSERT INTO public.clinic_sus_professionals (clinic_id, profile_id, cns, cbo, team)
  VALUES
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', '700000000000005', '225125', '0000000001'),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '66666666-6666-4666-8666-666666666666', '710000000000002', '225125', NULL);

  IF (SELECT count(*) FROM public.clinic_sus_professionals) <> 2 THEN
    RAISE EXCEPTION 'owner-a should see two SUS professionals';
  END IF;

  BEGIN
    INSERT INTO public.clinic_sus_professionals (clinic_id, profile_id, cns, cbo)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '55555555-5555-4555-8555-555555555555', '730000000000007', '225125');
    RAISE EXCEPTION 'cross-tenant professional accepted';
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.clinic_sus_professionals (clinic_id, profile_id, cns, cbo)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '33333333-3333-4333-8333-333333333333', '123', '225125');
    RAISE EXCEPTION 'invalid CNS accepted by check constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  INSERT INTO public.patient_sus_profiles (patient_id, clinic_id, cns, sexo, municipio_residencia, raca_cor, nacionalidade)
  VALUES ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '710000000000002', 'F', '355030', '01', '010');

  IF (SELECT count(*) FROM public.patient_sus_profiles) <> 1 THEN
    RAISE EXCEPTION 'owner-a should see its patient SUS profile';
  END IF;

  BEGIN
    INSERT INTO public.patient_sus_profiles (patient_id, clinic_id, sexo)
    VALUES ('b0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'M');
    RAISE EXCEPTION 'cross-tenant patient SUS profile accepted';
  EXCEPTION WHEN check_violation OR insufficient_privilege THEN NULL;
  END;

  INSERT INTO public.clinic_sus_procedures (id, clinic_id, code, name, default_quantity, default_carater, default_servico, default_classificacao)
  VALUES
    ('d0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '3010100020', 'Consulta de fisioterapia', 1, '01', '128', '001');

  BEGIN
    INSERT INTO public.clinic_sus_procedures (clinic_id, code, name)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '3010100020', 'Procedimento duplicado');
    RAISE EXCEPTION 'duplicate procedure code accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name, quantity, cid)
  VALUES (v_record_id, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'd0000000-0000-4000-8000-000000000001', '2026-12-10', '3010100020', 'Consulta de fisioterapia', 1, 'M54');

  BEGIN
    INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name, status, export_id, exported_at)
    VALUES ('c0000000-0000-4000-8000-000000000099', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'd0000000-0000-4000-8000-000000000001', '2026-12-11', '3010100020', 'Consulta de fisioterapia', 'exportado', NULL, now());
    RAISE EXCEPTION 'authenticated inserted exported record directly';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name)
    VALUES ('c0000000-0000-4000-8000-000000000098', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'd0000000-0000-4000-8000-000000000001', '2026-12-10', '3010100020', 'Consulta de fisioterapia');
    RAISE EXCEPTION 'duplicate active BPA record accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  BEGIN
    INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name)
    VALUES ('c0000000-0000-4000-8000-000000000097', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'b0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'd0000000-0000-4000-8000-000000000001', '2026-12-12', '3010100020', 'Consulta de fisioterapia');
    RAISE EXCEPTION 'cross-tenant patient accepted in BPA record';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL;
  END;

  UPDATE public.sus_bpa_records SET quantity = 2 WHERE id = v_record_id;
  IF (SELECT quantity FROM public.sus_bpa_records WHERE id = v_record_id) <> 2 THEN
    RAISE EXCEPTION 'owner-a could not update draft BPA record';
  END IF;

  BEGIN
    INSERT INTO public.sus_bpa_exports (clinic_id, competence, version, file_name, content, record_count, sheet_count, control)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '202612', 1, 'BPA-202612.txt', 'BPA', 1, 1, '1118');
    RAISE EXCEPTION 'authenticated inserted into sus_bpa_exports directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT e.export_id, e.version INTO v_export_id, v_version
  FROM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo', 1, 1, '1118', ARRAY[v_record_id]) e;
  IF v_version <> 1 OR (SELECT status FROM public.sus_bpa_records WHERE id = v_record_id) <> 'exportado' THEN
    RAISE EXCEPTION 'owner-a export did not lock the record';
  END IF;
  IF (SELECT count(*) FROM public.sus_bpa_exports) <> 1 THEN
    RAISE EXCEPTION 'owner-a should see exactly one export';
  END IF;

  BEGIN
    SELECT * FROM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo', 1, 1, '1118', ARRAY[v_record_id]);
    RAISE EXCEPTION 'same record exported twice';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  UPDATE public.sus_bpa_records SET quantity = 9 WHERE id = v_record_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'exported BPA record was updated by authenticated'; END IF;

  DELETE FROM public.sus_bpa_records WHERE id = v_record_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'exported BPA record was deleted by authenticated'; END IF;

  -- Segundo rascunho para a Financeiro provar que tambem opera e incrementa a versao.
  INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name, quantity)
  VALUES (v_record_id_2, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333', 'd0000000-0000-4000-8000-000000000001', '2026-12-15', '3010100020', 'Consulta de fisioterapia', 1);
END $$;

-- 2) Owner B: nao ve nem altera dados da clinica A; nao consegue exportar registro alheio.
SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 0
     OR (SELECT count(*) FROM public.clinic_sus_professionals) <> 0
     OR (SELECT count(*) FROM public.patient_sus_profiles) <> 0
     OR (SELECT count(*) FROM public.clinic_sus_procedures) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_records) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_exports) <> 0 THEN
    RAISE EXCEPTION 'owner-b can see clinic-a SUS data';
  END IF;

  UPDATE public.clinic_sus_settings SET system_version = 'HIJACK' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'owner-b updated clinic-a SUS settings'; END IF;

  BEGIN
    SELECT * FROM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo', 1, 1, '1118', ARRAY['c0000000-0000-4000-8000-000000000002'::uuid]);
    RAISE EXCEPTION 'owner-b exported clinic-a record';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  INSERT INTO public.clinic_sus_settings (clinic_id, cnes, responsible_name, responsible_acronym, responsible_document, destination_name, destination_indicator, system_version)
  VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '7654321', 'Clinica B', 'CLB', '12345678909', 'Secretaria B', 'M', 'MEDICSPRO');
  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 1 THEN
    RAISE EXCEPTION 'owner-b should see its own SUS settings';
  END IF;
END $$;

-- 3) Financeiro A: le tudo da clinica A, cria/edita rascunho, exporta e incrementa versao.
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
DO $$
DECLARE
  v_export_id uuid;
  v_version integer;
  v_rows integer;
  v_draft uuid := 'c0000000-0000-4000-8000-000000000003';
BEGIN
  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 1
     OR (SELECT count(*) FROM public.clinic_sus_professionals) <> 2
     OR (SELECT count(*) FROM public.patient_sus_profiles) <> 1
     OR (SELECT count(*) FROM public.clinic_sus_procedures) <> 1
     OR (SELECT count(*) FROM public.sus_bpa_records) <> 2
     OR (SELECT count(*) FROM public.sus_bpa_exports) <> 1 THEN
    RAISE EXCEPTION 'financeiro-a should read all clinic-a SUS data';
  END IF;

  INSERT INTO public.sus_bpa_records (id, clinic_id, patient_id, professional_id, procedure_id, attendance_date, procedure_code, procedure_name, quantity)
  VALUES (v_draft, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'a0000000-0000-4000-8000-000000000001', '66666666-6666-4666-8666-666666666666', NULL, '2026-12-20', '3010100020', 'Consulta de fisioterapia', 1);

  UPDATE public.sus_bpa_records SET cid = 'M54' WHERE id = v_draft;
  IF (SELECT cid FROM public.sus_bpa_records WHERE id = v_draft) IS DISTINCT FROM 'M54' THEN
    RAISE EXCEPTION 'financeiro-a could not update draft';
  END IF;

  DELETE FROM public.sus_bpa_records WHERE id = v_draft;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'financeiro-a could not delete draft'; END IF;

  SELECT e.export_id, e.version INTO v_export_id, v_version
  FROM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo2', 1, 1, '2222', ARRAY['c0000000-0000-4000-8000-000000000002'::uuid]) e;
  IF v_version <> 2 THEN RAISE EXCEPTION 'financeiro-a export should be version 2, got %', v_version; END IF;
  IF (SELECT count(*) FROM public.sus_bpa_exports) <> 2 THEN
    RAISE EXCEPTION 'financeiro-a should read both exports';
  END IF;
END $$;

-- 4) Profissional A: le apenas a propria linha SUS; nada de configuracao, pacientes, procedimentos, producao ou exports.
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_sus_professionals) <> 1 THEN
    RAISE EXCEPTION 'professional-a should see only its own SUS row';
  END IF;
  IF (SELECT profile_id FROM public.clinic_sus_professionals) <> '33333333-3333-4333-8333-333333333333' THEN
    RAISE EXCEPTION 'professional-a sees another professional SUS row';
  END IF;
  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 0
     OR (SELECT count(*) FROM public.patient_sus_profiles) <> 0
     OR (SELECT count(*) FROM public.clinic_sus_procedures) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_records) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_exports) <> 0 THEN
    RAISE EXCEPTION 'professional-a can read billing data';
  END IF;

  UPDATE public.clinic_sus_professionals SET cbo = '999999';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'professional-a updated SUS data'; END IF;

  BEGIN
    INSERT INTO public.clinic_sus_procedures (clinic_id, code, name)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '3010100099', 'Procedimento indevido');
    RAISE EXCEPTION 'professional-a inserted SUS procedure';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo', 1, 1, '3333', ARRAY['c0000000-0000-4000-8000-000000000002'::uuid]);
    RAISE EXCEPTION 'professional-a executed export RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- 5) Recepcao A: sem leitura e sem escrita no modulo SUS/BPA.
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_sus_settings) <> 0
     OR (SELECT count(*) FROM public.clinic_sus_professionals) <> 0
     OR (SELECT count(*) FROM public.patient_sus_profiles) <> 0
     OR (SELECT count(*) FROM public.clinic_sus_procedures) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_records) <> 0
     OR (SELECT count(*) FROM public.sus_bpa_exports) <> 0 THEN
    RAISE EXCEPTION 'recep-a can read SUS BPA data';
  END IF;

  UPDATE public.sus_bpa_records SET quantity = 9;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'recep-a updated BPA records'; END IF;

  BEGIN
    INSERT INTO public.patient_sus_profiles (patient_id, clinic_id, sexo)
    VALUES ('a0000000-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'M');
    RAISE EXCEPTION 'recep-a inserted patient SUS profile';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.register_sus_bpa_export('202612', 'BPA-202612.txt', '01#BPA#conteudo', 1, 1, '4444', ARRAY[]::uuid[]);
    RAISE EXCEPTION 'recep-a executed export RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- 6) Owner A confirma que os dados da clinica A nao derivaram e que os exports seguem congelados.
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.sus_bpa_records) <> 2
     OR (SELECT count(*) FROM public.sus_bpa_records WHERE status = 'exportado') <> 2
     OR (SELECT count(*) FROM public.sus_bpa_exports) <> 2
     OR (SELECT system_version FROM public.clinic_sus_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'MEDICSPRO2' THEN
    RAISE EXCEPTION 'clinic-a SUS state drifted';
  END IF;
  IF (SELECT quantity FROM public.sus_bpa_records WHERE id = 'c0000000-0000-4000-8000-000000000001') <> 2
     OR (SELECT quantity FROM public.sus_bpa_records WHERE id = 'c0000000-0000-4000-8000-000000000002') <> 1 THEN
    RAISE EXCEPTION 'exported BPA records were mutated';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'CLINIC SUS BPA V1 RLS CASES PASSED'
