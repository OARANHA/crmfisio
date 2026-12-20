-- MedicsPro — Clinic Pix Settings V1
-- Configuracao de recebimento Pix estatico por clinica (chave + dados do recebedor).
-- Consome o modulo portado do Pulso (MIT) src/lib/pix.ts no frontend para montar o BR Code.
-- Aditivo: uma linha por clinica; leitura para owner/admin/financeiro/recep da propria clinica;
-- escrita somente owner/admin. Nao guarda segredo (chave Pix e dado compartilhado com o pagador).

BEGIN;

CREATE TABLE IF NOT EXISTS public.clinic_pix_settings (
  clinic_id UUID PRIMARY KEY REFERENCES public.clinics(id) ON DELETE CASCADE,
  pix_key TEXT NOT NULL,
  key_type TEXT NOT NULL,
  merchant_name TEXT NOT NULL,
  merchant_city TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT clinic_pix_settings_key_type_check CHECK (key_type IN ('cpf','cnpj','email','telefone','aleatoria')),
  CONSTRAINT clinic_pix_settings_key_length_check CHECK (
    char_length(pix_key) BETWEEN 1 AND 77 AND pix_key = btrim(pix_key)
  ),
  CONSTRAINT clinic_pix_settings_key_shape_check CHECK (
    (key_type = 'cpf' AND pix_key ~ '^[0-9]{11}$')
    OR (key_type = 'cnpj' AND pix_key ~ '^[0-9]{14}$')
    OR (key_type = 'telefone' AND pix_key ~ '^[+][0-9]{12,15}$')
    OR (key_type = 'email' AND char_length(pix_key) <= 77 AND pix_key ~ '^[^@[:space:]]+@[^@[:space:]]+$')
    OR (key_type = 'aleatoria' AND char_length(pix_key) BETWEEN 1 AND 77 AND pix_key !~ '[[:space:]]')
  ),
  CONSTRAINT clinic_pix_settings_name_check CHECK (
    char_length(merchant_name) BETWEEN 1 AND 25
    AND merchant_name = upper(merchant_name)
    AND merchant_name ~ '^[A-Z0-9 @._/-]+$'
  ),
  CONSTRAINT clinic_pix_settings_city_check CHECK (
    char_length(merchant_city) BETWEEN 1 AND 15
    AND merchant_city = upper(merchant_city)
    AND merchant_city ~ '^[A-Z0-9 @._/-]+$'
  )
);

COMMENT ON TABLE public.clinic_pix_settings IS 'Configuracao Pix estatico da clinica (chave, tipo, nome e cidade do recebedor); usada para gerar BR Code copia-e-cola no Financeiro.';
COMMENT ON COLUMN public.clinic_pix_settings.pix_key IS 'Chave Pix normalizada pelo modulo src/lib/pix.ts (CPF/CNPJ so digitos, telefone E.164 com +55, email minusculo, aleatoria ate 77 chars).';

DROP TRIGGER IF EXISTS trg_clinic_pix_settings_updated_at ON public.clinic_pix_settings;
CREATE TRIGGER trg_clinic_pix_settings_updated_at
BEFORE UPDATE ON public.clinic_pix_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.clinic_pix_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS clinic_pix_settings_select_billing_roles ON public.clinic_pix_settings;
CREATE POLICY clinic_pix_settings_select_billing_roles ON public.clinic_pix_settings
FOR SELECT TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin', 'financeiro', 'recep')
);

DROP POLICY IF EXISTS clinic_pix_settings_insert_admin ON public.clinic_pix_settings;
CREATE POLICY clinic_pix_settings_insert_admin ON public.clinic_pix_settings
FOR INSERT TO authenticated
WITH CHECK (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin')
);

DROP POLICY IF EXISTS clinic_pix_settings_update_admin ON public.clinic_pix_settings;
CREATE POLICY clinic_pix_settings_update_admin ON public.clinic_pix_settings
FOR UPDATE TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin')
)
WITH CHECK (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin')
);

DROP POLICY IF EXISTS clinic_pix_settings_delete_admin ON public.clinic_pix_settings;
CREATE POLICY clinic_pix_settings_delete_admin ON public.clinic_pix_settings
FOR DELETE TO authenticated
USING (
  clinic_id = public.current_clinic_id()
  AND public.current_app_role() IN ('owner', 'admin')
);

REVOKE ALL ON TABLE public.clinic_pix_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.clinic_pix_settings TO authenticated;
GRANT ALL ON TABLE public.clinic_pix_settings TO service_role;

COMMIT;
