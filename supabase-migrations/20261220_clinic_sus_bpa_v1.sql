-- MedicsPro — Clinic SUS / BPA-I V1
-- Habilita faturamento SUS basico (BPA Magnético / BPA-I) por clinica:
--   1. configuracao da remessa (CNES, orgao responsavel, destino, versao);
--   2. dados SUS dos profissionais (CNS, CBO, INE opcional);
--   3. dados SUS dos pacientes (CNS, sexo, municipio IBGE, raca/cor, etnia, nacionalidade, endereco);
--   4. catalogo local de procedimentos SIGTAP usados pela clinica;
--   5. producao BPA em rascunho e lotes exportados imutaveis.
-- Consome o serializador portado do Pulso (MIT) src/lib/bpaSerializer.ts no frontend.
-- Escrita operacional: owner/admin/financeiro. Leitura de profissional: apenas a propria linha.
-- Nenhum dado e enviado ao SUS; o arquivo e gerado localmente e importado pela prefeitura.

BEGIN;

-- 1) Configuracao da remessa BPA da clinica (uma linha por clinica).
CREATE TABLE IF NOT EXISTS public.clinic_sus_settings (
  clinic_id UUID PRIMARY KEY REFERENCES public.clinics(id) ON DELETE CASCADE,
  cnes TEXT NOT NULL,
  responsible_name TEXT NOT NULL,
  responsible_acronym TEXT NOT NULL,
  responsible_document TEXT NOT NULL,
  destination_name TEXT NOT NULL,
  destination_indicator TEXT NOT NULL DEFAULT 'M',
  system_version TEXT NOT NULL DEFAULT 'MEDICSPRO',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clinic_sus_settings_cnes_check CHECK (cnes ~ '^[0-9]{7}$'),
  CONSTRAINT clinic_sus_settings_responsible_name_check CHECK (
    char_length(responsible_name) BETWEEN 1 AND 30
    AND responsible_name = btrim(responsible_name)
    AND responsible_name !~ '[[:cntrl:]]'
  ),
  CONSTRAINT clinic_sus_settings_responsible_acronym_check CHECK (
    char_length(responsible_acronym) BETWEEN 1 AND 6
    AND responsible_acronym = btrim(responsible_acronym)
    AND responsible_acronym = upper(responsible_acronym)
    AND responsible_acronym !~ '[[:cntrl:]]'
  ),
  CONSTRAINT clinic_sus_settings_responsible_document_check CHECK (
    responsible_document ~ '^[0-9]{11}$' OR responsible_document ~ '^[0-9]{14}$'
  ),
  CONSTRAINT clinic_sus_settings_destination_name_check CHECK (
    char_length(destination_name) BETWEEN 1 AND 40
    AND destination_name = btrim(destination_name)
    AND destination_name !~ '[[:cntrl:]]'
  ),
  CONSTRAINT clinic_sus_settings_destination_indicator_check CHECK (destination_indicator IN ('M', 'E')),
  CONSTRAINT clinic_sus_settings_system_version_check CHECK (
    char_length(system_version) BETWEEN 1 AND 10
    AND system_version ~ '^[A-Za-z0-9]+$'
  )
);

COMMENT ON TABLE public.clinic_sus_settings IS 'Cabecalho da remessa BPA-I da clinica: CNES, orgao responsavel, orgao de destino, gestao e versao do sistema.';

-- 2) Dados SUS dos profissionais da clinica (CNS, CBO e INE/equipe opcional).
CREATE TABLE IF NOT EXISTS public.clinic_sus_professionals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cns TEXT NOT NULL,
  cbo TEXT NOT NULL,
  team TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clinic_sus_professionals_clinic_profile_key UNIQUE (clinic_id, profile_id),
  CONSTRAINT clinic_sus_professionals_cns_check CHECK (cns ~ '^[0-9]{15}$' AND cns <> '000000000000000'),
  CONSTRAINT clinic_sus_professionals_cbo_check CHECK (cbo ~ '^[0-9]{6}$'),
  CONSTRAINT clinic_sus_professionals_team_check CHECK (team IS NULL OR team ~ '^[0-9]{10}$')
);

COMMENT ON TABLE public.clinic_sus_professionals IS 'Identificacao SUS do profissional que assina linhas BPA-I: CNS (15), CBO (6) e INE/equipe opcional (10).';

-- 3) Dados SUS do paciente (complementares ao cadastro canonico de patients).
CREATE TABLE IF NOT EXISTS public.patient_sus_profiles (
  patient_id UUID PRIMARY KEY REFERENCES public.patients(id) ON DELETE CASCADE,
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  cns TEXT,
  sexo TEXT,
  municipio_residencia TEXT,
  raca_cor TEXT,
  etnia TEXT,
  nacionalidade TEXT,
  cep TEXT,
  numero TEXT,
  complemento TEXT,
  bairro TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT patient_sus_profiles_cns_check CHECK (cns IS NULL OR (cns ~ '^[0-9]{15}$' AND cns <> '000000000000000')),
  CONSTRAINT patient_sus_profiles_sexo_check CHECK (sexo IS NULL OR sexo IN ('M', 'F')),
  CONSTRAINT patient_sus_profiles_municipio_check CHECK (municipio_residencia IS NULL OR municipio_residencia ~ '^[0-9]{6}$'),
  CONSTRAINT patient_sus_profiles_raca_check CHECK (raca_cor IS NULL OR raca_cor IN ('01', '02', '03', '04', '05')),
  CONSTRAINT patient_sus_profiles_etnia_check CHECK (etnia IS NULL OR etnia ~ '^[0-9]{4}$'),
  CONSTRAINT patient_sus_profiles_nacionalidade_check CHECK (nacionalidade IS NULL OR nacionalidade ~ '^[0-9]{3}$'),
  CONSTRAINT patient_sus_profiles_cep_check CHECK (cep IS NULL OR cep ~ '^[0-9]{8}$'),
  CONSTRAINT patient_sus_profiles_numero_check CHECK (numero IS NULL OR (char_length(numero) <= 5 AND numero !~ '[[:cntrl:]]')),
  CONSTRAINT patient_sus_profiles_complemento_check CHECK (complemento IS NULL OR (char_length(complemento) <= 10 AND complemento !~ '[[:cntrl:]]')),
  CONSTRAINT patient_sus_profiles_bairro_check CHECK (bairro IS NULL OR (char_length(bairro) <= 30 AND bairro !~ '[[:cntrl:]]'))
);

COMMENT ON TABLE public.patient_sus_profiles IS 'Dados exigidos pelo BPA-I que nao existem no cadastro canonico do paciente (CNS, sexo, IBGE, raca/cor, etnia, nacionalidade, CEP e complemento).';

-- 4) Catalogo local de procedimentos SIGTAP usados pela clinica (nao substitui a tabela oficial).
CREATE TABLE IF NOT EXISTS public.clinic_sus_procedures (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  default_quantity INTEGER NOT NULL DEFAULT 1,
  default_carater TEXT,
  default_servico TEXT,
  default_classificacao TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clinic_sus_procedures_clinic_code_key UNIQUE (clinic_id, code),
  CONSTRAINT clinic_sus_procedures_code_check CHECK (code ~ '^[0-9]{10}$'),
  CONSTRAINT clinic_sus_procedures_name_check CHECK (
    char_length(name) BETWEEN 1 AND 120
    AND name = btrim(name)
    AND name !~ '[[:cntrl:]]'
  ),
  CONSTRAINT clinic_sus_procedures_quantity_check CHECK (default_quantity BETWEEN 1 AND 999999),
  CONSTRAINT clinic_sus_procedures_carater_check CHECK (default_carater IS NULL OR default_carater ~ '^[0-9]{2}$'),
  CONSTRAINT clinic_sus_procedures_servico_check CHECK (default_servico IS NULL OR default_servico ~ '^[0-9]{3}$'),
  CONSTRAINT clinic_sus_procedures_classificacao_check CHECK (default_classificacao IS NULL OR default_classificacao ~ '^[0-9]{3}$')
);

COMMENT ON TABLE public.clinic_sus_procedures IS 'Catalogo local de procedimentos SIGTAP da clinica com defaults de quantidade, carater, servico e classificacao para o BPA-I.';

-- 5) Lotes BPA exportados (arquivo congelado para reimpressao e auditoria).
CREATE TABLE IF NOT EXISTS public.sus_bpa_exports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  competence TEXT NOT NULL,
  version INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  content TEXT NOT NULL,
  record_count INTEGER NOT NULL,
  sheet_count INTEGER NOT NULL,
  control TEXT NOT NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sus_bpa_exports_clinic_competence_version_key UNIQUE (clinic_id, competence, version),
  CONSTRAINT sus_bpa_exports_competence_check CHECK (competence ~ '^[0-9]{4}(0[1-9]|1[0-2])$'),
  CONSTRAINT sus_bpa_exports_version_check CHECK (version >= 1),
  CONSTRAINT sus_bpa_exports_file_name_check CHECK (char_length(file_name) BETWEEN 1 AND 120),
  CONSTRAINT sus_bpa_exports_content_check CHECK (char_length(content) > 0),
  CONSTRAINT sus_bpa_exports_record_count_check CHECK (record_count >= 1),
  CONSTRAINT sus_bpa_exports_sheet_count_check CHECK (sheet_count >= 1),
  CONSTRAINT sus_bpa_exports_control_check CHECK (control ~ '^[0-9]{4}$')
);

COMMENT ON TABLE public.sus_bpa_exports IS 'Lotes BPA-I exportados: conteudo Latin-1 congelado, contagem, digito de controle e versao por competencia. Escrita somente pela RPC register_sus_bpa_export.';

-- 6) Producao BPA (rascunhos editaveis; exportado trava por RLS).
CREATE TABLE IF NOT EXISTS public.sus_bpa_records (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  clinic_id UUID NOT NULL REFERENCES public.clinics(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  professional_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  procedure_id UUID REFERENCES public.clinic_sus_procedures(id) ON DELETE SET NULL,
  attendance_date DATE NOT NULL,
  procedure_code TEXT NOT NULL,
  procedure_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  cid TEXT,
  carater_atendimento TEXT,
  numero_autorizacao TEXT,
  servico TEXT,
  classificacao TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho',
  export_id UUID REFERENCES public.sus_bpa_exports(id) ON DELETE RESTRICT,
  exported_at TIMESTAMPTZ,
  created_by UUID DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sus_bpa_records_procedure_code_check CHECK (procedure_code ~ '^[0-9]{10}$'),
  CONSTRAINT sus_bpa_records_procedure_name_check CHECK (char_length(procedure_name) BETWEEN 1 AND 120 AND procedure_name = btrim(procedure_name)),
  CONSTRAINT sus_bpa_records_quantity_check CHECK (quantity BETWEEN 1 AND 999999),
  CONSTRAINT sus_bpa_records_cid_check CHECK (cid IS NULL OR cid ~ '^[A-Z0-9]{1,4}$'),
  CONSTRAINT sus_bpa_records_carater_check CHECK (carater_atendimento IS NULL OR carater_atendimento ~ '^[0-9]{2}$'),
  CONSTRAINT sus_bpa_records_autorizacao_check CHECK (numero_autorizacao IS NULL OR char_length(numero_autorizacao) <= 13),
  CONSTRAINT sus_bpa_records_servico_check CHECK (servico IS NULL OR servico ~ '^[0-9]{3}$'),
  CONSTRAINT sus_bpa_records_classificacao_check CHECK (classificacao IS NULL OR classificacao ~ '^[0-9]{3}$'),
  CONSTRAINT sus_bpa_records_status_check CHECK (status IN ('rascunho', 'exportado', 'cancelado')),
  CONSTRAINT sus_bpa_records_export_state_check CHECK (
    (status = 'exportado' AND export_id IS NOT NULL AND exported_at IS NOT NULL)
    OR (status IN ('rascunho', 'cancelado') AND export_id IS NULL AND exported_at IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_sus_bpa_records_clinic_date
  ON public.sus_bpa_records (clinic_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_sus_bpa_records_clinic_status
  ON public.sus_bpa_records (clinic_id, status);

-- O SIA recusa a mesma combinacao paciente + procedimento + profissional + dia; quantidade cobre repeticoes legitimas.
CREATE UNIQUE INDEX IF NOT EXISTS uq_sus_bpa_records_active_item
  ON public.sus_bpa_records (clinic_id, patient_id, professional_id, procedure_code, attendance_date)
  WHERE status <> 'cancelado';

CREATE INDEX IF NOT EXISTS idx_clinic_sus_professionals_clinic
  ON public.clinic_sus_professionals (clinic_id);
CREATE INDEX IF NOT EXISTS idx_patient_sus_profiles_clinic
  ON public.patient_sus_profiles (clinic_id);
CREATE INDEX IF NOT EXISTS idx_clinic_sus_procedures_clinic
  ON public.clinic_sus_procedures (clinic_id, active);

-- updated_at triggers.
DROP TRIGGER IF EXISTS trg_clinic_sus_settings_updated_at ON public.clinic_sus_settings;
CREATE TRIGGER trg_clinic_sus_settings_updated_at BEFORE UPDATE ON public.clinic_sus_settings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_clinic_sus_professionals_updated_at ON public.clinic_sus_professionals;
CREATE TRIGGER trg_clinic_sus_professionals_updated_at BEFORE UPDATE ON public.clinic_sus_professionals FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_patient_sus_profiles_updated_at ON public.patient_sus_profiles;
CREATE TRIGGER trg_patient_sus_profiles_updated_at BEFORE UPDATE ON public.patient_sus_profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_clinic_sus_procedures_updated_at ON public.clinic_sus_procedures;
CREATE TRIGGER trg_clinic_sus_procedures_updated_at BEFORE UPDATE ON public.clinic_sus_procedures FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS trg_sus_bpa_records_updated_at ON public.sus_bpa_records;
CREATE TRIGGER trg_sus_bpa_records_updated_at BEFORE UPDATE ON public.sus_bpa_records FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Tenant guards (protegem mesmo chamadas service_role e RPCs futuras).
CREATE OR REPLACE FUNCTION public.guard_clinic_sus_professional_tenant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = NEW.profile_id AND p.clinic_id = NEW.clinic_id
  ) THEN
    RAISE EXCEPTION 'professional must belong to the same clinic' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clinic_sus_professionals_tenant ON public.clinic_sus_professionals;
CREATE TRIGGER trg_clinic_sus_professionals_tenant
BEFORE INSERT OR UPDATE ON public.clinic_sus_professionals
FOR EACH ROW EXECUTE FUNCTION public.guard_clinic_sus_professional_tenant();

CREATE OR REPLACE FUNCTION public.guard_patient_sus_profile_tenant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.patients pt WHERE pt.id = NEW.patient_id AND pt.clinic_id = NEW.clinic_id
  ) THEN
    RAISE EXCEPTION 'patient must belong to the same clinic' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_patient_sus_profiles_tenant ON public.patient_sus_profiles;
CREATE TRIGGER trg_patient_sus_profiles_tenant
BEFORE INSERT OR UPDATE ON public.patient_sus_profiles
FOR EACH ROW EXECUTE FUNCTION public.guard_patient_sus_profile_tenant();

CREATE OR REPLACE FUNCTION public.guard_sus_bpa_record_refs()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.patients pt WHERE pt.id = NEW.patient_id AND pt.clinic_id = NEW.clinic_id
  ) THEN
    RAISE EXCEPTION 'patient must belong to the same clinic' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles pr WHERE pr.id = NEW.professional_id AND pr.clinic_id = NEW.clinic_id
  ) THEN
    RAISE EXCEPTION 'professional must belong to the same clinic' USING ERRCODE = '23514';
  END IF;
  IF NEW.procedure_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.clinic_sus_procedures cp WHERE cp.id = NEW.procedure_id AND cp.clinic_id = NEW.clinic_id
  ) THEN
    RAISE EXCEPTION 'procedure must belong to the same clinic' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sus_bpa_records_refs ON public.sus_bpa_records;
CREATE TRIGGER trg_sus_bpa_records_refs
BEFORE INSERT OR UPDATE ON public.sus_bpa_records
FOR EACH ROW EXECUTE FUNCTION public.guard_sus_bpa_record_refs();

-- RLS.
ALTER TABLE public.clinic_sus_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_sus_professionals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_sus_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinic_sus_procedures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sus_bpa_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sus_bpa_exports ENABLE ROW LEVEL SECURITY;

-- clinic_sus_settings: owner/admin/financeiro leem e escrevem.
DROP POLICY IF EXISTS clinic_sus_settings_select_billing ON public.clinic_sus_settings;
CREATE POLICY clinic_sus_settings_select_billing ON public.clinic_sus_settings
FOR SELECT TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_settings_insert_billing ON public.clinic_sus_settings;
CREATE POLICY clinic_sus_settings_insert_billing ON public.clinic_sus_settings
FOR INSERT TO authenticated
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_settings_update_billing ON public.clinic_sus_settings;
CREATE POLICY clinic_sus_settings_update_billing ON public.clinic_sus_settings
FOR UPDATE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'))
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_settings_delete_billing ON public.clinic_sus_settings;
CREATE POLICY clinic_sus_settings_delete_billing ON public.clinic_sus_settings
FOR DELETE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

-- clinic_sus_professionals: billing le/escreve; profissional le apenas a propria linha.
DROP POLICY IF EXISTS clinic_sus_professionals_select_billing_or_self ON public.clinic_sus_professionals;
CREATE POLICY clinic_sus_professionals_select_billing_or_self ON public.clinic_sus_professionals
FOR SELECT TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND (public.current_app_role() IN ('owner', 'admin', 'financeiro') OR profile_id = auth.uid())
);
DROP POLICY IF EXISTS clinic_sus_professionals_insert_billing ON public.clinic_sus_professionals;
CREATE POLICY clinic_sus_professionals_insert_billing ON public.clinic_sus_professionals
FOR INSERT TO authenticated
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_professionals_update_billing ON public.clinic_sus_professionals;
CREATE POLICY clinic_sus_professionals_update_billing ON public.clinic_sus_professionals
FOR UPDATE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'))
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_professionals_delete_billing ON public.clinic_sus_professionals;
CREATE POLICY clinic_sus_professionals_delete_billing ON public.clinic_sus_professionals
FOR DELETE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

-- patient_sus_profiles: somente billing.
DROP POLICY IF EXISTS patient_sus_profiles_select_billing ON public.patient_sus_profiles;
CREATE POLICY patient_sus_profiles_select_billing ON public.patient_sus_profiles
FOR SELECT TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS patient_sus_profiles_insert_billing ON public.patient_sus_profiles;
CREATE POLICY patient_sus_profiles_insert_billing ON public.patient_sus_profiles
FOR INSERT TO authenticated
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS patient_sus_profiles_update_billing ON public.patient_sus_profiles;
CREATE POLICY patient_sus_profiles_update_billing ON public.patient_sus_profiles
FOR UPDATE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'))
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS patient_sus_profiles_delete_billing ON public.patient_sus_profiles;
CREATE POLICY patient_sus_profiles_delete_billing ON public.patient_sus_profiles
FOR DELETE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

-- clinic_sus_procedures: somente billing.
DROP POLICY IF EXISTS clinic_sus_procedures_select_billing ON public.clinic_sus_procedures;
CREATE POLICY clinic_sus_procedures_select_billing ON public.clinic_sus_procedures
FOR SELECT TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_procedures_insert_billing ON public.clinic_sus_procedures;
CREATE POLICY clinic_sus_procedures_insert_billing ON public.clinic_sus_procedures
FOR INSERT TO authenticated
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_procedures_update_billing ON public.clinic_sus_procedures;
CREATE POLICY clinic_sus_procedures_update_billing ON public.clinic_sus_procedures
FOR UPDATE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'))
WITH CHECK (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));
DROP POLICY IF EXISTS clinic_sus_procedures_delete_billing ON public.clinic_sus_procedures;
CREATE POLICY clinic_sus_procedures_delete_billing ON public.clinic_sus_procedures
FOR DELETE TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

-- sus_bpa_records: somente rascunhos sao editaveis/apagaveis por authenticated; exportado e imutavel.
DROP POLICY IF EXISTS sus_bpa_records_select_billing ON public.sus_bpa_records;
CREATE POLICY sus_bpa_records_select_billing ON public.sus_bpa_records
FOR SELECT TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

DROP POLICY IF EXISTS sus_bpa_records_insert_billing ON public.sus_bpa_records;
CREATE POLICY sus_bpa_records_insert_billing ON public.sus_bpa_records
FOR INSERT TO authenticated
WITH CHECK (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin', 'financeiro')
  AND status = 'rascunho'
  AND export_id IS NULL
  AND exported_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.patients pt
    WHERE pt.id = patient_id AND pt.clinic_id = sus_bpa_records.clinic_id
      AND pt.deleted_at IS NULL AND pt.anonimizado = false
  )
  AND EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.id = professional_id AND pr.clinic_id = sus_bpa_records.clinic_id
  )
  AND (
    procedure_id IS NULL
    OR EXISTS (
      SELECT 1 FROM public.clinic_sus_procedures cp
      WHERE cp.id = procedure_id AND cp.clinic_id = sus_bpa_records.clinic_id
    )
  )
);

DROP POLICY IF EXISTS sus_bpa_records_update_draft_billing ON public.sus_bpa_records;
CREATE POLICY sus_bpa_records_update_draft_billing ON public.sus_bpa_records
FOR UPDATE TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin', 'financeiro')
  AND status = 'rascunho'
)
WITH CHECK (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin', 'financeiro')
  AND status = 'rascunho'
  AND export_id IS NULL
  AND exported_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.patients pt
    WHERE pt.id = patient_id AND pt.clinic_id = sus_bpa_records.clinic_id
      AND pt.deleted_at IS NULL AND pt.anonimizado = false
  )
  AND EXISTS (
    SELECT 1 FROM public.profiles pr
    WHERE pr.id = professional_id AND pr.clinic_id = sus_bpa_records.clinic_id
  )
  AND (
    procedure_id IS NULL
    OR EXISTS (
      SELECT 1 FROM public.clinic_sus_procedures cp
      WHERE cp.id = procedure_id AND cp.clinic_id = sus_bpa_records.clinic_id
    )
  )
);

DROP POLICY IF EXISTS sus_bpa_records_delete_draft_billing ON public.sus_bpa_records;
CREATE POLICY sus_bpa_records_delete_draft_billing ON public.sus_bpa_records
FOR DELETE TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin', 'financeiro')
  AND status = 'rascunho'
);

-- sus_bpa_exports: leitura billing; insercao apenas pela RPC security definer.
DROP POLICY IF EXISTS sus_bpa_exports_select_billing ON public.sus_bpa_exports;
CREATE POLICY sus_bpa_exports_select_billing ON public.sus_bpa_exports
FOR SELECT TO authenticated
USING (clinic_id = public.current_clinic_id() AND public.current_app_role() IN ('owner', 'admin', 'financeiro'));

-- RPC de fechamento: cria o lote e trava os registros atomicamente.
CREATE OR REPLACE FUNCTION public.register_sus_bpa_export(
  p_competence text,
  p_file_name text,
  p_content text,
  p_record_count integer,
  p_sheet_count integer,
  p_control text,
  p_record_ids uuid[]
)
RETURNS TABLE (export_id uuid, version integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_export_id uuid;
  v_next_version integer;
  v_expected integer;
  v_updated integer;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid() AND ativo = true;
  IF v_profile.id IS NULL OR v_profile.role NOT IN ('owner', 'admin', 'financeiro') THEN
    RAISE EXCEPTION 'billing role required' USING ERRCODE = '42501';
  END IF;
  IF p_competence IS NULL OR p_competence !~ '^[0-9]{4}(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'invalid competence' USING ERRCODE = '22023';
  END IF;
  IF p_file_name IS NULL OR btrim(p_file_name) = '' OR char_length(p_file_name) > 120 THEN
    RAISE EXCEPTION 'invalid file name' USING ERRCODE = '22023';
  END IF;
  IF p_content IS NULL OR char_length(p_content) = 0 THEN
    RAISE EXCEPTION 'empty BPA content' USING ERRCODE = '22023';
  END IF;
  IF p_record_ids IS NULL OR cardinality(p_record_ids) = 0 THEN
    RAISE EXCEPTION 'export requires at least one draft record' USING ERRCODE = '22023';
  END IF;
  v_expected := cardinality(p_record_ids);
  IF p_record_count IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'record count does not match record ids' USING ERRCODE = '22023';
  END IF;
  IF p_sheet_count IS NULL OR p_sheet_count < 1 OR p_control IS NULL OR p_control !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'invalid BPA metadata' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT x) FROM unnest(p_record_ids) AS x) <> v_expected THEN
    RAISE EXCEPTION 'duplicate record ids in export' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_profile.clinic_id::text || ':' || p_competence));
  PERFORM 1 FROM public.sus_bpa_records r WHERE r.id = ANY(p_record_ids) FOR UPDATE;

  IF (
    SELECT count(*)
    FROM public.sus_bpa_records r
    WHERE r.id = ANY(p_record_ids)
      AND r.clinic_id = v_profile.clinic_id
      AND r.status = 'rascunho'
      AND r.export_id IS NULL
      AND to_char(r.attendance_date, 'YYYYMM') = p_competence
  ) <> v_expected THEN
    RAISE EXCEPTION 'export records must be draft in the same clinic and competence' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(max(e.version), 0) + 1
    INTO v_next_version
    FROM public.sus_bpa_exports e
   WHERE e.clinic_id = v_profile.clinic_id AND e.competence = p_competence;

  INSERT INTO public.sus_bpa_exports (
    clinic_id, competence, version, file_name, content, record_count, sheet_count, control, created_by
  ) VALUES (
    v_profile.clinic_id, p_competence, v_next_version, btrim(p_file_name), p_content, p_record_count, p_sheet_count, p_control, v_profile.id
  ) RETURNING id INTO v_export_id;

  UPDATE public.sus_bpa_records r
     SET export_id = v_export_id, status = 'exportado', exported_at = now()
   WHERE r.id = ANY(p_record_ids)
     AND r.clinic_id = v_profile.clinic_id
     AND r.status = 'rascunho';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  IF v_updated <> v_expected THEN
    RAISE EXCEPTION 'export could not lock all records' USING ERRCODE = '40001';
  END IF;

  RETURN QUERY SELECT v_export_id, v_next_version;
END;
$$;

-- Grants. Supabase applies default privileges to new tables/functions in public
-- (anon/authenticated/service_role). Revoke from every browser role before granting
-- the intended surface; otherwise sus_bpa_exports inherits direct write grants and
-- register_sus_bpa_export inherits anon EXECUTE on a real Supabase project.
REVOKE ALL ON TABLE public.clinic_sus_settings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.clinic_sus_professionals FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.patient_sus_profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.clinic_sus_procedures FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.sus_bpa_records FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.sus_bpa_exports FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clinic_sus_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clinic_sus_professionals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.patient_sus_profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clinic_sus_procedures TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.sus_bpa_records TO authenticated;
GRANT SELECT ON TABLE public.sus_bpa_exports TO authenticated;

GRANT ALL ON TABLE public.clinic_sus_settings TO service_role;
GRANT ALL ON TABLE public.clinic_sus_professionals TO service_role;
GRANT ALL ON TABLE public.patient_sus_profiles TO service_role;
GRANT ALL ON TABLE public.clinic_sus_procedures TO service_role;
GRANT ALL ON TABLE public.sus_bpa_records TO service_role;
GRANT ALL ON TABLE public.sus_bpa_exports TO service_role;

REVOKE ALL ON FUNCTION public.guard_clinic_sus_professional_tenant() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_patient_sus_profile_tenant() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_sus_bpa_record_refs() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.register_sus_bpa_export(text, text, text, integer, integer, text, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_sus_bpa_export(text, text, text, integer, integer, text, uuid[]) TO authenticated, service_role;

COMMIT;
