-- MedicsPro — template padrao de Fisioterapia (avaliacao + sessao), versao 1.
-- Origem do conteudo: Pulso (MIT) @ 5a2eb1a5 -> porte em src/lib/fisioAssessmentTemplate.ts
--   (buildFisioAssessmentTemplateSchema / FISIO_ASSESSMENT_TEMPLATE_META).
-- Ver THIRD_PARTY_NOTICES.md. O schema abaixo e identico ao builder; o teste
--   src/lib/medicsproFisioAssessmentV1.test.js falha se os dois divergirem.
--
-- Aditivo e idempotente: cria um NOVO template platform-owned e sua versao 1 publicada.
-- Nao altera os templates padrao existentes (10000000-0000-4000-8000-000000000001..0004)
-- nem versoes ja publicadas. RLS de leitura: owner_type = 'platform' e legivel por
-- usuarios autenticados com clinica ativa; specialty e metadado de relevancia, nao ACL.

BEGIN;

INSERT INTO public.assessment_templates (id, clinic_id, owner_type, name, description, specialty, status, created_by)
VALUES (
  '10000000-0000-4000-8000-000000000005',
  NULL,
  'platform',
  'Avaliação e sessão de Fisioterapia',
  'Registro estruturado de avaliação e sessão de fisioterapia: dor (EVA), amplitude de movimento, força muscular (MRC), testes ortopédicos especiais e condutas. Não produz score, classificação nem conduta automática.',
  'fisioterapia',
  'active',
  NULL
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.assessment_template_versions (id, template_id, version, schema, published_at, published_by)
VALUES (
  '11000000-0000-4000-8000-000000000005',
  '10000000-0000-4000-8000-000000000005',
  1,
  $fisio_v1_schema${
  "sections": [
    {
      "key": "sessao_plano",
      "title": "Sessão e plano",
      "description": "Número da sessão, tamanho do plano ou pacote e meta funcional de curto prazo.",
      "components": [
        {
          "key": "sessao_atual",
          "type": "integer",
          "label": "Sessão atual"
        },
        {
          "key": "total_sessoes",
          "type": "integer",
          "label": "Total do plano / pacote"
        },
        {
          "key": "objetivo_curto",
          "type": "short_text",
          "label": "Meta funcional de curto prazo"
        }
      ]
    },
    {
      "key": "dor",
      "title": "Dor (EVA)",
      "description": "Escala Visual Analógica de dor, de 0 a 10.",
      "components": [
        {
          "key": "eva_dor",
          "type": "scale",
          "label": "Intensidade da dor (EVA 0–10)",
          "config": {
            "min": 0,
            "max": 10
          },
          "helpText": "0 = sem dor; 10 = pior dor imaginável. Em dor ≥ 7, o conteúdo clínico original sugere priorizar modulação analgésica antes de progredir carga — é orientação editorial do template, não regra do engine, e não gera score."
        }
      ]
    },
    {
      "key": "goniometria",
      "title": "Goniometria (ADM em graus)",
      "description": "Amplitude de movimento em graus, por lado. Somente os movimentos dos presets são capturados neste template.",
      "components": [
        {
          "key": "gonio_ombro_flexao_d",
          "type": "integer",
          "label": "Ombro — Flexão (direito)",
          "helpText": "Referência: 0–180°"
        },
        {
          "key": "gonio_ombro_flexao_e",
          "type": "integer",
          "label": "Ombro — Flexão (esquerdo)",
          "helpText": "Referência: 0–180°"
        },
        {
          "key": "gonio_ombro_abducao_d",
          "type": "integer",
          "label": "Ombro — Abdução (direito)",
          "helpText": "Referência: 0–180°"
        },
        {
          "key": "gonio_ombro_abducao_e",
          "type": "integer",
          "label": "Ombro — Abdução (esquerdo)",
          "helpText": "Referência: 0–180°"
        },
        {
          "key": "gonio_ombro_rotacao_externa_d",
          "type": "integer",
          "label": "Ombro — Rotação Externa (direito)",
          "helpText": "Referência: 0–90°"
        },
        {
          "key": "gonio_ombro_rotacao_externa_e",
          "type": "integer",
          "label": "Ombro — Rotação Externa (esquerdo)",
          "helpText": "Referência: 0–90°"
        },
        {
          "key": "gonio_joelho_flexao_d",
          "type": "integer",
          "label": "Joelho — Flexão (direito)",
          "helpText": "Referência: 0–140°"
        },
        {
          "key": "gonio_joelho_flexao_e",
          "type": "integer",
          "label": "Joelho — Flexão (esquerdo)",
          "helpText": "Referência: 0–140°"
        },
        {
          "key": "gonio_joelho_extensao_d",
          "type": "integer",
          "label": "Joelho — Extensão (direito)",
          "helpText": "Referência: 0°"
        },
        {
          "key": "gonio_joelho_extensao_e",
          "type": "integer",
          "label": "Joelho — Extensão (esquerdo)",
          "helpText": "Referência: 0°"
        },
        {
          "key": "gonio_quadril_flexao_d",
          "type": "integer",
          "label": "Quadril — Flexão (direito)",
          "helpText": "Referência: 0–125°"
        },
        {
          "key": "gonio_quadril_flexao_e",
          "type": "integer",
          "label": "Quadril — Flexão (esquerdo)",
          "helpText": "Referência: 0–125°"
        },
        {
          "key": "gonio_tornozelo_dorsiflexao_d",
          "type": "integer",
          "label": "Tornozelo — Dorsiflexão (direito)",
          "helpText": "Referência: 0–20°"
        },
        {
          "key": "gonio_tornozelo_dorsiflexao_e",
          "type": "integer",
          "label": "Tornozelo — Dorsiflexão (esquerdo)",
          "helpText": "Referência: 0–20°"
        },
        {
          "key": "gonio_coluna_cervical_rotacao_d",
          "type": "integer",
          "label": "Coluna Cervical — Rotação (direito)",
          "helpText": "Referência: 0–80°"
        },
        {
          "key": "gonio_coluna_cervical_rotacao_e",
          "type": "integer",
          "label": "Coluna Cervical — Rotação (esquerdo)",
          "helpText": "Referência: 0–80°"
        },
        {
          "key": "gonio_coluna_lombar_flexao_d",
          "type": "integer",
          "label": "Coluna Lombar — Flexão (direito)",
          "helpText": "Referência: 0–60°"
        },
        {
          "key": "gonio_coluna_lombar_flexao_e",
          "type": "integer",
          "label": "Coluna Lombar — Flexão (esquerdo)",
          "helpText": "Referência: 0–60°"
        }
      ]
    },
    {
      "key": "forca_mrc",
      "title": "Força muscular (MRC 0–5)",
      "description": "Força muscular pela escala MRC 0–5, em texto por lado (grupo muscular e grau).",
      "components": [
        {
          "key": "forca_mrc_d",
          "type": "long_text",
          "label": "Força muscular — lado direito (grupo e grau MRC)",
          "helpText": "Escala MRC 0–5: 0 = sem contração; 1 = traço / fasciculação; 2 = movimento ativo sem gravidade; 3 = contração ativa contra gravidade; 4 = contra gravidade e resistência parcial; 5 = força normal. Registre um grupo por linha ou separados por ponto e vírgula no formato \"Grupo: grau/5\" (ex.: Quadríceps: 4/5)."
        },
        {
          "key": "forca_mrc_e",
          "type": "long_text",
          "label": "Força muscular — lado esquerdo (grupo e grau MRC)",
          "helpText": "Escala MRC 0–5: 0 = sem contração; 1 = traço / fasciculação; 2 = movimento ativo sem gravidade; 3 = contração ativa contra gravidade; 4 = contra gravidade e resistência parcial; 5 = força normal. Registre um grupo por linha ou separados por ponto e vírgula no formato \"Grupo: grau/5\" (ex.: Quadríceps: 4/5)."
        }
      ]
    },
    {
      "key": "testes_especiais",
      "title": "Testes ortopédicos especiais",
      "description": "Resultado de cada teste. O lado avaliado e observações não são capturados neste template.",
      "components": [
        {
          "key": "teste_lasegue",
          "type": "single_choice",
          "label": "Lasègue",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_neer",
          "type": "single_choice",
          "label": "Neer",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_hawkins_kennedy",
          "type": "single_choice",
          "label": "Hawkins-Kennedy",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_lachman",
          "type": "single_choice",
          "label": "Lachman",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_mcmurray",
          "type": "single_choice",
          "label": "McMurray",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_gaveta_anterior",
          "type": "single_choice",
          "label": "Gaveta Anterior",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_phalen",
          "type": "single_choice",
          "label": "Phalen",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_tinel",
          "type": "single_choice",
          "label": "Tinel",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_spurling",
          "type": "single_choice",
          "label": "Spurling",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        },
        {
          "key": "teste_faber_patrick",
          "type": "single_choice",
          "label": "FABER / Patrick",
          "config": {
            "options": [
              "Negativo",
              "Positivo",
              "Inconclusivo"
            ]
          }
        }
      ]
    },
    {
      "key": "condutas",
      "title": "Condutas da sessão",
      "description": "Condutas aplicadas na sessão (múltipla escolha).",
      "components": [
        {
          "key": "condutas",
          "type": "multiple_choice",
          "label": "Condutas aplicadas na sessão",
          "config": {
            "options": [
              "Cinesioterapia",
              "Terapia Manual",
              "Liberação Miofascial",
              "Eletroterapia / TENS",
              "Ultrassom Terapêutico",
              "Laserterapia",
              "Crioterapia",
              "Termoterapia",
              "Bandagem / Kinesio",
              "Pilates Clínico",
              "Treino Proprioceptivo",
              "Mobilização Neural"
            ]
          }
        }
      ]
    }
  ]
}$fisio_v1_schema$::jsonb,
  now(),
  NULL
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
