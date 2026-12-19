-- MEDICSPRO — reconciliação do helper public.set_updated_at()
-- Corrige replay a partir de zero: 20260911_clinic_configuration_core.sql e
-- 20260913_clinic_referral_authoring_policy_v1.sql referenciam
-- public.set_updated_at() em triggers BEFORE UPDATE, mas nenhuma migração
-- versionada o define (só existia em tests/sql/clinic_configuration_core_fixture.sql).
-- Aditivo e idempotente: cria apenas quando ausente; não altera nada existente.

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $reconcile$
BEGIN
  IF to_regprocedure('public.set_updated_at()') IS NULL THEN
    EXECUTE $sql$
      CREATE FUNCTION public.set_updated_at()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $fn$
      BEGIN
        NEW.updated_at = now();
        RETURN NEW;
      END;
      $fn$
    $sql$;
  END IF;
END
$reconcile$;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_updated_at() TO postgres, service_role;

COMMIT;
