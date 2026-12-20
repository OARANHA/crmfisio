-- MedicsPro — catalogo: template padrao de Fisioterapia (Pulso MIT -> MedicsPro), v1.
-- Somente leitura: nao altera dados.
BEGIN;
SET TRANSACTION READ ONLY;

DO $$
DECLARE
  v_schema jsonb;
  v_section_keys text[];
  v_component_count integer;
  v_distinct_component_keys integer;
  v_bad_tests integer;
BEGIN
  IF (SELECT count(*) FROM public.assessment_templates WHERE id = '10000000-0000-4000-8000-000000000005') <> 1 THEN
    RAISE EXCEPTION 'fisio v1 template missing or duplicated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.assessment_templates
    WHERE id = '10000000-0000-4000-8000-000000000005'
      AND clinic_id IS NULL
      AND owner_type = 'platform'
      AND status = 'active'
      AND name = 'Avaliação e sessão de Fisioterapia'
      AND specialty = 'fisioterapia'
      AND created_by IS NULL
  ) THEN
    RAISE EXCEPTION 'fisio v1 template definition drift';
  END IF;

  IF (SELECT count(*) FROM public.assessment_template_versions WHERE template_id = '10000000-0000-4000-8000-000000000005' AND version = 1) <> 1 THEN
    RAISE EXCEPTION 'fisio v1 version missing or duplicated';
  END IF;

  SELECT schema INTO v_schema
  FROM public.assessment_template_versions
  WHERE id = '11000000-0000-4000-8000-000000000005'
    AND template_id = '10000000-0000-4000-8000-000000000005'
    AND version = 1
    AND published_at IS NOT NULL;
  IF v_schema IS NULL THEN
    RAISE EXCEPTION 'fisio v1 published version missing';
  END IF;

  SELECT array_agg(s.value->>'key' ORDER BY s.ordinality)
  INTO v_section_keys
  FROM jsonb_array_elements(v_schema->'sections') WITH ORDINALITY AS s(value, ordinality);
  IF v_section_keys IS DISTINCT FROM ARRAY['sessao_plano','dor','goniometria','forca_mrc','testes_especiais','condutas'] THEN
    RAISE EXCEPTION 'fisio v1 section contract drift: %', v_section_keys;
  END IF;

  SELECT count(*), count(DISTINCT c.value->>'key')
  INTO v_component_count, v_distinct_component_keys
  FROM jsonb_array_elements(v_schema->'sections') s(value),
       jsonb_array_elements(s.value->'components') c(value);
  IF v_component_count <> 35 OR v_distinct_component_keys <> 35 THEN
    RAISE EXCEPTION 'fisio v1 component count drift: total=% distinct=%', v_component_count, v_distinct_component_keys;
  END IF;

  -- EVA 0-10
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_schema->'sections') s(value),
                  jsonb_array_elements(s.value->'components') c(value)
    WHERE c.value->>'key' = 'eva_dor'
      AND c.value->>'type' = 'scale'
      AND c.value->'config'->>'min' = '0'
      AND c.value->'config'->>'max' = '10'
  ) THEN
    RAISE EXCEPTION 'fisio v1 EVA scale contract drift';
  END IF;

  -- 9 presets de goniometria x 2 lados
  IF (SELECT count(*) FROM jsonb_array_elements(v_schema->'sections') s(value),
                        jsonb_array_elements(s.value->'components') c(value)
      WHERE s.value->>'key' = 'goniometria' AND (c.value->>'key') ~ '^gonio_.+_(d|e)$') <> 18 THEN
    RAISE EXCEPTION 'fisio v1 goniometria preset drift';
  END IF;

  -- 10 testes especiais, cada um single_choice com Negativo/Positivo/Inconclusivo
  SELECT count(*) FILTER (
    WHERE c.value->>'type' <> 'single_choice'
       OR COALESCE(c.value->'config'->'options', 'null'::jsonb) IS DISTINCT FROM '["Negativo","Positivo","Inconclusivo"]'::jsonb
  )
  INTO v_bad_tests
  FROM jsonb_array_elements(v_schema->'sections') s(value),
       jsonb_array_elements(s.value->'components') c(value)
  WHERE s.value->>'key' = 'testes_especiais';
  IF (SELECT count(*) FROM jsonb_array_elements(v_schema->'sections') s(value),
                        jsonb_array_elements(s.value->'components') c(value)
      WHERE s.value->>'key' = 'testes_especiais') <> 10
     OR v_bad_tests <> 0 THEN
    RAISE EXCEPTION 'fisio v1 special tests contract drift';
  END IF;

  -- 12 condutas
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_schema->'sections') s(value),
         jsonb_array_elements(s.value->'components') c(value)
    WHERE s.value->>'key' = 'condutas'
      AND c.value->>'key' = 'condutas'
      AND c.value->>'type' = 'multiple_choice'
      AND jsonb_array_length(c.value->'config'->'options') = 12
  ) THEN
    RAISE EXCEPTION 'fisio v1 condutas contract drift';
  END IF;

  -- Editorial: sem instrumento validado nem score automatico.
  IF v_schema::text ~* 'PHQ-9|GAD-7' THEN
    RAISE EXCEPTION 'fisio v1 unexpected validated instrument';
  END IF;
END $$;

ROLLBACK;
\echo 'MEDICSPRO FISIO ASSESSMENT V1 VERIFY PASSED'
