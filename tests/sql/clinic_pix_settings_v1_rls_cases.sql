-- MedicsPro — Clinic Pix Settings V1: prova de RLS e constraints em transacao descartavel.
-- Executar como postgres (dono das tabelas) num banco com shim + schema + migrations aplicados.
-- Tudo roda em BEGIN ... ROLLBACK: nenhum fixture persiste.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-4111-8111-111111111111', 'owner-a@pix.test'),
  ('22222222-2222-4222-8222-222222222222', 'recep-a@pix.test'),
  ('33333333-3333-4333-8333-333333333333', 'prof-a@pix.test'),
  ('44444444-4444-4444-8444-444444444444', 'fin-a@pix.test'),
  ('55555555-5555-4555-8555-555555555555', 'owner-b@pix.test');

INSERT INTO public.clinics (id, name) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Clinica Pix A'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Clinica Pix B');

INSERT INTO public.profiles (id, clinic_id, email, nome, role, ativo) VALUES
  ('11111111-1111-4111-8111-111111111111', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'owner-a@pix.test', 'Owner A', 'owner', true),
  ('22222222-2222-4222-8222-222222222222', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'recep-a@pix.test', 'Recep A', 'recep', true),
  ('33333333-3333-4333-8333-333333333333', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'prof-a@pix.test', 'Prof A', 'professional', true),
  ('44444444-4444-4444-8444-444444444444', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'fin-a@pix.test', 'Fin A', 'financeiro', true),
  ('55555555-5555-4555-8555-555555555555', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'owner-b@pix.test', 'Owner B', 'owner', true);

SET LOCAL ROLE authenticated;

-- 1) Owner A: cria, le e atualiza a propria configuracao; nao alcanca outra clinica; CHECK barra chave invalida.
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
DO $$
BEGIN
  INSERT INTO public.clinic_pix_settings (clinic_id, pix_key, key_type, merchant_name, merchant_city)
  VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '12345678909', 'cpf', 'CLINICA PIX A', 'SAO PAULO');

  IF (SELECT count(*) FROM public.clinic_pix_settings) <> 1 THEN
    RAISE EXCEPTION 'owner-a should see exactly its own pix settings';
  END IF;

  BEGIN
    INSERT INTO public.clinic_pix_settings (clinic_id, pix_key, key_type, merchant_name, merchant_city)
    VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'contato@b.com', 'email', 'CLINICA PIX B', 'RIO DE JANEIRO');
    RAISE EXCEPTION 'owner-a inserted into another clinic';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.clinic_pix_settings SET pix_key = '123' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    RAISE EXCEPTION 'invalid CPF accepted by check constraint';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  UPDATE public.clinic_pix_settings SET merchant_city = 'CAMPINAS' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF (SELECT merchant_city FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'CAMPINAS' THEN
    RAISE EXCEPTION 'owner-a could not update its own pix settings';
  END IF;
END $$;

-- 2) Owner B: nao ve nem altera a clinica A; cria a propria.
SELECT set_config('request.jwt.claim.sub', '55555555-5555-4555-8555-555555555555', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_pix_settings) <> 0 THEN
    RAISE EXCEPTION 'owner-b can see clinic-a pix settings';
  END IF;

  UPDATE public.clinic_pix_settings SET merchant_city = 'RIO DE JANEIRO' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN
    RAISE EXCEPTION 'owner-b updated clinic-a pix settings';
  END IF;

  INSERT INTO public.clinic_pix_settings (clinic_id, pix_key, key_type, merchant_name, merchant_city)
  VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'contato@b.com', 'email', 'CLINICA PIX B', 'RIO DE JANEIRO');

  IF (SELECT count(*) FROM public.clinic_pix_settings) <> 1 THEN
    RAISE EXCEPTION 'owner-b should see its own pix settings';
  END IF;
END $$;

-- 3) Recepcao le a propria clinica, mas nao atualiza, apaga ou insere.
SELECT set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 1 THEN
    RAISE EXCEPTION 'recep-a should read clinic-a pix settings';
  END IF;

  UPDATE public.clinic_pix_settings SET merchant_city = 'RECEP EDITOU' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'recep-a updated pix settings'; END IF;

  DELETE FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'recep-a deleted pix settings'; END IF;

  BEGIN
    INSERT INTO public.clinic_pix_settings (clinic_id, pix_key, key_type, merchant_name, merchant_city)
    VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '99999999999', 'cpf', 'RECEP', 'BAURU');
    RAISE EXCEPTION 'recep-a inserted pix settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- 4) Financeiro le, mas nao escreve.
SELECT set_config('request.jwt.claim.sub', '44444444-4444-4444-8444-444444444444', true);
DO $$
DECLARE v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 1 THEN
    RAISE EXCEPTION 'financeiro-a should read clinic-a pix settings';
  END IF;

  UPDATE public.clinic_pix_settings SET merchant_city = 'FIN EDITOU' WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'financeiro-a updated pix settings'; END IF;
END $$;

-- 5) Profissional clinico nao le a configuracao Pix.
SELECT set_config('request.jwt.claim.sub', '33333333-3333-4333-8333-333333333333', true);
DO $$
BEGIN
  IF (SELECT count(*) FROM public.clinic_pix_settings) <> 0 THEN
    RAISE EXCEPTION 'professional-a can read clinic pix settings';
  END IF;
END $$;

-- 6) Owner A confirma que nada foi alterado por recepcao/financeiro/profissional.
SELECT set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
DO $$
BEGIN
  IF (SELECT pix_key FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> '12345678909'
     OR (SELECT merchant_city FROM public.clinic_pix_settings WHERE clinic_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'CAMPINAS'
     OR (SELECT count(*) FROM public.clinic_pix_settings) <> 1 THEN
    RAISE EXCEPTION 'clinic-a pix settings drifted';
  END IF;
END $$;

RESET ROLE;
ROLLBACK;
\echo 'CLINIC PIX SETTINGS V1 RLS CASES PASSED'
