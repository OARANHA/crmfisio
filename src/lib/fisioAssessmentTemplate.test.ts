import { describe, expect, it } from 'vitest';
import {
  isAssessmentTemplateSchema,
  validateAssessmentTemplateSchemaForAuthoring,
  type AssessmentTemplateSchema,
} from './assessmentEngine';
import {
  FISIO_ASSESSMENT_TEMPLATE_META,
  FISIO_CONDUTAS,
  FISIO_GONIOMETRIA_PRESETS,
  FISIO_MRC_GRADES,
  FISIO_TESTES_PRESETS,
  FISIO_TESTE_RESULTADOS,
  buildFisioAssessmentTemplateSchema,
  fisioDataToAssessmentAnswers,
  type FisioData,
} from './fisioAssessmentTemplate';

/**
 * Contagem esperada do schema (documentada aqui para o teste detectar remoções/acréscimos silenciosos):
 * 6 seções e 35 componentes:
 *   sessao_plano  3  (sessao_atual, total_sessoes, objetivo_curto)
 *   dor           1  (eva_dor)
 *   goniometria  18  (9 presets x 2 lados)
 *   forca_mrc     2  (forca_mrc_d, forca_mrc_e)
 *   testes_especiais 10 (um por preset)
 *   condutas      1  (condutas)
 */
const EXPECTED_SECTION_COUNT = 6;
const EXPECTED_COMPONENT_COUNT = 35;

const SLUG_PATTERN = /^[a-z0-9_]+$/;

function allComponents(schema: AssessmentTemplateSchema) {
  return schema.sections.flatMap((section) => section.components);
}

function schemaKeys(schema: AssessmentTemplateSchema): Set<string> {
  return new Set(allComponents(schema).map((component) => component.key));
}

const COMPLETE_FISIO_DATA: FisioData = {
  sessaoAtual: 3,
  totalSessoes: 10,
  objetivoCurto: 'Flexão de ombro 150° sem dor',
  evaDor: 6,
  goniometria: [
    { articulacao: 'Ombro', movimento: 'Flexão', lado: 'D', admGraus: '140', referencia: '0–180°' },
    { articulacao: 'Ombro', movimento: 'Flexão', lado: 'E', admGraus: '150°', referencia: '0–180°' },
    { articulacao: 'Joelho', movimento: 'Flexão', lado: 'Bilateral', admGraus: '120', referencia: '0–140°' },
    { articulacao: 'Punho', movimento: 'Desvio Radial', lado: 'D', admGraus: '20', referencia: '0–20°' },
  ],
  forcaMrc: [
    { grupo: 'Quadríceps', lado: 'D', grau: 4 },
    { grupo: 'Quadríceps', lado: 'E', grau: 3 },
    { grupo: 'Tibial anterior', lado: 'Bilateral', grau: 5 },
  ],
  testesEspeciais: [
    { nome: 'Lasègue', resultado: 'Positivo', lado: 'D', obs: 'dor irradiada até o joelho' },
    { nome: 'McMurray', resultado: 'Negativo', lado: 'E' },
    { nome: 'Neer', resultado: 'Inconclusivo', lado: 'D' },
  ],
  condutas: ['Terapia Manual', 'Cinesioterapia'],
};

describe('conteúdo clínico portado do Pulso', () => {
  it('mantém as contagens de condutas, presets de goniometria e testes do original', () => {
    expect(FISIO_CONDUTAS.length).toBe(12);
    expect(FISIO_GONIOMETRIA_PRESETS.length).toBe(9);
    expect(FISIO_TESTES_PRESETS.length).toBe(10);
    expect(FISIO_MRC_GRADES.length).toBe(6);
  });

  // Rótulos da MRC (FISIO_MRC_GRADES) são redigidos neste porte — não existem no Pulso;
  // o título cobre apenas os textos que vieram do original (condutas, presets, testes, resultados).
  it('preserva condutas, presets de goniometria, testes e resultados do original (com acentuação)', () => {
    expect(FISIO_CONDUTAS).toEqual([
      'Cinesioterapia',
      'Terapia Manual',
      'Liberação Miofascial',
      'Eletroterapia / TENS',
      'Ultrassom Terapêutico',
      'Laserterapia',
      'Crioterapia',
      'Termoterapia',
      'Bandagem / Kinesio',
      'Pilates Clínico',
      'Treino Proprioceptivo',
      'Mobilização Neural',
    ]);
    expect(FISIO_TESTES_PRESETS).toEqual([
      'Lasègue',
      'Neer',
      'Hawkins-Kennedy',
      'Lachman',
      'McMurray',
      'Gaveta Anterior',
      'Phalen',
      'Tinel',
      'Spurling',
      'FABER / Patrick',
    ]);
    expect(FISIO_GONIOMETRIA_PRESETS).toEqual([
      { articulacao: 'Ombro', movimento: 'Flexão', referencia: '0–180°' },
      { articulacao: 'Ombro', movimento: 'Abdução', referencia: '0–180°' },
      { articulacao: 'Ombro', movimento: 'Rotação Externa', referencia: '0–90°' },
      { articulacao: 'Joelho', movimento: 'Flexão', referencia: '0–140°' },
      { articulacao: 'Joelho', movimento: 'Extensão', referencia: '0°' },
      { articulacao: 'Quadril', movimento: 'Flexão', referencia: '0–125°' },
      { articulacao: 'Tornozelo', movimento: 'Dorsiflexão', referencia: '0–20°' },
      { articulacao: 'Coluna Cervical', movimento: 'Rotação', referencia: '0–80°' },
      { articulacao: 'Coluna Lombar', movimento: 'Flexão', referencia: '0–60°' },
    ]);
  });

  it('describes the MRC 0–5 scale from 0 (no contraction) to 5 (normal strength)', () => {
    expect(FISIO_MRC_GRADES.map((item) => item.grau)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(FISIO_MRC_GRADES[0].rotulo).toBe('Sem contração');
    expect(FISIO_MRC_GRADES[5].rotulo).toBe('Força normal');
    for (const item of FISIO_MRC_GRADES) expect(item.rotulo.trim().length).toBeGreaterThan(0);
  });

  it('exposes template metadata with name, description and specialty relevance', () => {
    expect(FISIO_ASSESSMENT_TEMPLATE_META.name).toBe('Avaliação e sessão de Fisioterapia');
    expect(FISIO_ASSESSMENT_TEMPLATE_META.specialty).toBe('fisioterapia');
    expect(FISIO_ASSESSMENT_TEMPLATE_META.description.length).toBeGreaterThan(30);
    expect(FISIO_ASSESSMENT_TEMPLATE_META.description.toLowerCase()).toContain('não produz score');
  });
});

describe('buildFisioAssessmentTemplateSchema — contrato com o Assessment Engine', () => {
  it('passes isAssessmentTemplateSchema', () => {
    expect(isAssessmentTemplateSchema(buildFisioAssessmentTemplateSchema())).toBe(true);
  });

  it('passes validateAssessmentTemplateSchemaForAuthoring with no issue', () => {
    expect(validateAssessmentTemplateSchemaForAuthoring(buildFisioAssessmentTemplateSchema())).toBeNull();
  });

  it('has the expected section and component counts', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    expect(schema.sections.length).toBe(EXPECTED_SECTION_COUNT);
    expect(allComponents(schema).length).toBe(EXPECTED_COMPONENT_COUNT);
    expect(schema.sections.map((section) => section.key)).toEqual([
      'sessao_plano',
      'dor',
      'goniometria',
      'forca_mrc',
      'testes_especiais',
      'condutas',
    ]);
    expect(
      schema.sections.map((section) => [section.key, section.components.length]),
    ).toEqual([
      ['sessao_plano', 3],
      ['dor', 1],
      ['goniometria', 18],
      ['forca_mrc', 2],
      ['testes_especiais', 10],
      ['condutas', 1],
    ]);
  });

  it('has unique section keys and unique component keys across the whole schema', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const sectionKeys = schema.sections.map((section) => section.key);
    expect(new Set(sectionKeys).size).toBe(sectionKeys.length);
    const componentKeys = allComponents(schema).map((component) => component.key);
    expect(new Set(componentKeys).size).toBe(componentKeys.length);
  });

  it('uses only lowercase ASCII slugs with underscores for every component key', () => {
    for (const component of allComponents(buildFisioAssessmentTemplateSchema())) {
      expect(component.key).toMatch(SLUG_PATTERN);
    }
  });

  it('only uses component types allowed by the engine', () => {
    const allowed = new Set([
      'heading', 'short_text', 'long_text', 'integer', 'decimal', 'scale',
      'single_choice', 'multiple_choice', 'yes_no', 'date', 'body_map', 'attachment', 'info',
    ]);
    for (const component of allComponents(buildFisioAssessmentTemplateSchema())) {
      expect(allowed.has(component.type)).toBe(true);
    }
  });

  it('marks nothing as required (partial filling during the session)', () => {
    for (const component of allComponents(buildFisioAssessmentTemplateSchema())) {
      expect(component.required).toBeUndefined();
    }
  });

  it('gives every section a title and a short description, and every component a label', () => {
    for (const section of buildFisioAssessmentTemplateSchema().sections) {
      expect(section.title.trim().length).toBeGreaterThan(0);
      expect(typeof section.description).toBe('string');
      expect((section.description ?? '').trim().length).toBeGreaterThan(0);
      for (const component of section.components) {
        expect(component.label.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('fills choice options with non-empty unique values (normalized)', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    for (const component of allComponents(schema)) {
      if (component.type !== 'single_choice' && component.type !== 'multiple_choice') continue;
      const options = component.config?.options;
      expect(Array.isArray(options)).toBe(true);
      const list = options as string[];
      expect(list.length).toBeGreaterThan(0);
      for (const option of list) expect(option.trim().length).toBeGreaterThan(0);
      const normalized = list.map((option) =>
        option.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR'),
      );
      expect(new Set(normalized).size).toBe(normalized.length);
    }
  });

  it('builds the EVA scale with min 0 and max 10', () => {
    const eva = allComponents(buildFisioAssessmentTemplateSchema()).find((component) => component.key === 'eva_dor');
    expect(eva?.type).toBe('scale');
    expect(eva?.config).toEqual({ min: 0, max: 10 });
    expect(eva?.label).toBe('Intensidade da dor (EVA 0–10)');
  });

  it('builds one integer component per goniometry preset and laterality with the reference in the help text', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const goniometria = schema.sections.find((section) => section.key === 'goniometria');
    expect(goniometria?.components.length).toBe(18);
    const keys = goniometria?.components.map((component) => component.key) ?? [];
    expect(keys).toContain('gonio_ombro_flexao_d');
    expect(keys).toContain('gonio_ombro_flexao_e');
    expect(keys).toContain('gonio_coluna_lombar_flexao_e');

    const ombroFlexaoDireito = goniometria?.components.find((component) => component.key === 'gonio_ombro_flexao_d');
    expect(ombroFlexaoDireito?.type).toBe('integer');
    expect(ombroFlexaoDireito?.label).toBe('Ombro — Flexão (direito)');
    expect(ombroFlexaoDireito?.helpText).toBe('Referência: 0–180°');

    const ombroFlexaoEsquerdo = goniometria?.components.find((component) => component.key === 'gonio_ombro_flexao_e');
    expect(ombroFlexaoEsquerdo?.label).toBe('Ombro — Flexão (esquerdo)');

    const joelhoExtensao = goniometria?.components.find((component) => component.key === 'gonio_joelho_extensao_e');
    expect(joelhoExtensao?.helpText).toBe('Referência: 0°');
  });

  it('builds one single_choice test per preset with the three Pulso outcomes', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const testes = schema.sections.find((section) => section.key === 'testes_especiais');
    expect(testes?.components.length).toBe(10);
    for (const component of testes?.components ?? []) {
      expect(component.type).toBe('single_choice');
      expect(component.config?.options).toEqual(['Negativo', 'Positivo', 'Inconclusivo']);
    }
    const byKey = new Map((testes?.components ?? []).map((component) => [component.key, component]));
    expect(byKey.get('teste_lasegue')?.label).toBe('Lasègue');
    expect(byKey.get('teste_hawkins_kennedy')?.label).toBe('Hawkins-Kennedy');
    expect(byKey.get('teste_gaveta_anterior')?.label).toBe('Gaveta Anterior');
    expect(byKey.get('teste_faber_patrick')?.label).toBe('FABER / Patrick');
  });

  it('builds the condutas multiple_choice with exactly the 12 Pulso options', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const condutas = schema.sections.find((section) => section.key === 'condutas')?.components[0];
    expect(condutas?.key).toBe('condutas');
    expect(condutas?.type).toBe('multiple_choice');
    expect(condutas?.config?.options).toEqual([...FISIO_CONDUTAS]);
  });

  it('returns a fresh object on every call (mutating one result does not leak)', () => {
    const first = buildFisioAssessmentTemplateSchema();
    expect(first).not.toBe(buildFisioAssessmentTemplateSchema());
    expect(first.sections).not.toBe(buildFisioAssessmentTemplateSchema().sections);
    expect(first.sections[0].components).not.toBe(buildFisioAssessmentTemplateSchema().sections[0].components);

    first.sections[0].title = 'ALTERADO';
    first.sections[0].components.push({ key: 'intruso', type: 'info', label: 'Intruso' });
    const evaOptions = first.sections[5].components[0].config?.options as string[];
    evaOptions.push('Intruso');

    const second = buildFisioAssessmentTemplateSchema();
    expect(second.sections[0].title).toBe('Sessão e plano');
    expect(second.sections[0].components.map((component) => component.key)).toEqual([
      'sessao_atual',
      'total_sessoes',
      'objetivo_curto',
    ]);
    expect(second.sections[5].components[0].config?.options).toEqual([...FISIO_CONDUTAS]);
    expect(second).toEqual(buildFisioAssessmentTemplateSchema());
  });

  it('is deterministic', () => {
    expect(buildFisioAssessmentTemplateSchema()).toEqual(buildFisioAssessmentTemplateSchema());
  });
});

describe('fisioDataToAssessmentAnswers', () => {
  it('returns an empty object for empty, null, undefined or non-object input', () => {
    expect(fisioDataToAssessmentAnswers({})).toEqual({});
    expect(fisioDataToAssessmentAnswers(null)).toEqual({});
    expect(fisioDataToAssessmentAnswers(undefined)).toEqual({});
    expect(fisioDataToAssessmentAnswers('texto' as unknown as FisioData)).toEqual({});
    expect(fisioDataToAssessmentAnswers([] as unknown as FisioData)).toEqual({});
  });

  it('emits only keys that exist in the schema (contract test over a full payload)', () => {
    const keys = schemaKeys(buildFisioAssessmentTemplateSchema());
    const answers = fisioDataToAssessmentAnswers(COMPLETE_FISIO_DATA);
    expect(Object.keys(answers).length).toBeGreaterThan(0);
    for (const key of Object.keys(answers)) {
      expect(keys.has(key)).toBe(true);
    }
  });

  it('converts the session plan, goal and EVA fields', () => {
    const answers = fisioDataToAssessmentAnswers({
      sessaoAtual: 3,
      totalSessoes: 10,
      objetivoCurto: '  Flexão de ombro 150° sem dor  ',
      evaDor: 6,
    });
    expect(answers).toEqual({
      sessao_atual: 3,
      total_sessoes: 10,
      objetivo_curto: 'Flexão de ombro 150° sem dor',
      eva_dor: 6,
    });
  });

  it('emits eva_dor 0 (zero is a valid value, not a missing one) and omits blank goals', () => {
    expect(fisioDataToAssessmentAnswers({ evaDor: 0 })).toEqual({ eva_dor: 0 });
    expect(fisioDataToAssessmentAnswers({ evaDor: 0, objetivoCurto: '   ' })).toEqual({ eva_dor: 0 });
    expect(fisioDataToAssessmentAnswers({ evaDor: null })).toEqual({});
  });

  it('ignores out-of-range or fractional EVA values', () => {
    expect(fisioDataToAssessmentAnswers({ evaDor: 11 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ evaDor: -1 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ evaDor: 6.5 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ evaDor: Number.NaN })).toEqual({});
  });

  it('ignores session counters that are zero, negative or not integers', () => {
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: 0, totalSessoes: 0 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: -2 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: 1.5 })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: 'tres' as unknown as number })).toEqual({});
  });

  it('accepts integer strings for session counters and EVA', () => {
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: '2' as unknown as number, evaDor: '7' as unknown as number })).toEqual({
      sessao_atual: 2,
      eva_dor: 7,
    });
  });

  it('maps goniometry by joint and movement, with D, E and Bilateral', () => {
    const answers = fisioDataToAssessmentAnswers({
      goniometria: [
        { articulacao: 'Ombro', movimento: 'Flexão', lado: 'D', admGraus: '140', referencia: '0–180°' },
        { articulacao: 'ombro  ', movimento: ' FLEXAO ', lado: 'E', admGraus: '150°', referencia: '' },
        { articulacao: 'Joelho', movimento: 'Flexão', lado: 'Bilateral', admGraus: '120', referencia: '0–140°' },
        { articulacao: 'Coluna Lombar', movimento: 'Flexão', lado: 'D', admGraus: '45', referencia: '0–60°' },
      ],
    });
    expect(answers).toEqual({
      gonio_ombro_flexao_d: 140,
      gonio_ombro_flexao_e: 150,
      gonio_joelho_flexao_d: 120,
      gonio_joelho_flexao_e: 120,
      gonio_coluna_lombar_flexao_d: 45,
    });
  });

  it('accepts degree notations such as "150°" and ignores empty or non-numeric angles', () => {
    const answers = fisioDataToAssessmentAnswers({
      goniometria: [
        { articulacao: 'Joelho', movimento: 'Flexão', lado: 'D', admGraus: '150°', referencia: '' },
        { articulacao: 'Joelho', movimento: 'Extensão', lado: 'D', admGraus: '', referencia: '' },
        { articulacao: 'Quadril', movimento: 'Flexão', lado: 'E', admGraus: 'não medido', referencia: '' },
        { articulacao: 'Tornozelo', movimento: 'Dorsiflexão', lado: 'D', admGraus: '15 graus', referencia: '' },
      ],
    });
    expect(answers).toEqual({
      gonio_joelho_flexao_d: 150,
      gonio_tornozelo_dorsiflexao_d: 15,
    });
  });

  it('ignores goniometry items outside the nine presets and invalid laterality', () => {
    const answers = fisioDataToAssessmentAnswers({
      goniometria: [
        { articulacao: 'Punho', movimento: 'Desvio Radial', lado: 'D', admGraus: '20', referencia: '0–20°' },
        { articulacao: 'Ombro', movimento: 'Flexão', lado: 'X' as unknown as 'D', admGraus: '100', referencia: '' },
      ],
    });
    expect(answers).toEqual({});
  });

  it('lets the last goniometry measurement for the same key win', () => {
    const answers = fisioDataToAssessmentAnswers({
      goniometria: [
        { articulacao: 'Ombro', movimento: 'Flexão', lado: 'D', admGraus: '120', referencia: '' },
        { articulacao: 'Ombro', movimento: 'Flexão', lado: 'D', admGraus: '135', referencia: '' },
      ],
    });
    expect(answers).toEqual({ gonio_ombro_flexao_d: 135 });
  });

  it('aggregates MRC strength by side in readable text preserving the original order', () => {
    const answers = fisioDataToAssessmentAnswers({
      forcaMrc: [
        { grupo: 'Quadríceps', lado: 'D', grau: 4 },
        { grupo: 'Tibial anterior', lado: 'D', grau: 3 },
        { grupo: 'Glúteo médio', lado: 'Bilateral', grau: 5 },
        { grupo: 'Quadríceps', lado: 'E', grau: 2 },
      ],
    });
    expect(answers).toEqual({
      forca_mrc_d: 'Quadríceps: 4/5; Tibial anterior: 3/5; Glúteo médio: 5/5',
      forca_mrc_e: 'Glúteo médio: 5/5; Quadríceps: 2/5',
    });
  });

  it('accepts MRC grade 0 and ignores grades outside 0..5, fractional grades and blank groups', () => {
    const answers = fisioDataToAssessmentAnswers({
      forcaMrc: [
        { grupo: 'Deltóide', lado: 'D', grau: 0 },
        { grupo: 'Bíceps', lado: 'D', grau: 6 },
        { grupo: 'Tríceps', lado: 'D', grau: -1 },
        { grupo: 'Iliopsoas', lado: 'D', grau: 3.5 },
        { grupo: '   ', lado: 'D', grau: 4 },
        { grupo: 'Isquiotibiais', lado: 'E', grau: 5 },
      ],
    });
    expect(answers).toEqual({
      forca_mrc_d: 'Deltóide: 0/5',
      forca_mrc_e: 'Isquiotibiais: 5/5',
    });
  });

  it('maps special tests ignoring accents and case, and fills only the matching preset keys', () => {
    const answers = fisioDataToAssessmentAnswers({
      testesEspeciais: [
        { nome: 'lasègue', resultado: 'Positivo', lado: 'D', obs: 'dor irradiada até o joelho' },
        { nome: 'NEER', resultado: 'negativo' as unknown as 'Negativo', lado: 'E' },
        { nome: 'Hawkins-Kennedy', resultado: 'Inconclusivo', lado: 'D' },
        { nome: 'FABER', resultado: 'Positivo', lado: 'E' },
        { nome: 'Patrick', resultado: 'Negativo', lado: 'D' },
      ],
    });
    expect(answers).toEqual({
      teste_lasegue: 'Positivo',
      teste_neer: 'Negativo',
      teste_hawkins_kennedy: 'Inconclusivo',
      teste_faber_patrick: 'Negativo',
    });
  });

  it('drops the Pulso obs and laterality of special tests (single_choice only accepts the outcome)', () => {
    const answers = fisioDataToAssessmentAnswers({
      testesEspeciais: [{ nome: 'McMurray', resultado: 'Positivo', lado: 'D', obs: 'estalo medial' }],
    });
    expect(answers).toEqual({ teste_mcmurray: 'Positivo' });
    expect(Object.keys(answers).some((key) => key.includes('obs'))).toBe(false);
  });

  it('ignores unknown test names and unknown outcomes', () => {
    const answers = fisioDataToAssessmentAnswers({
      testesEspeciais: [
        { nome: 'Teste Inventado', resultado: 'Positivo', lado: 'D' },
        { nome: 'Lachman', resultado: 'Duproso' as unknown as 'Positivo', lado: 'D' },
      ],
    });
    expect(answers).toEqual({});
  });

  it('keeps only condutas that belong to the Pulso list, canonicalized and without duplicates', () => {
    const answers = fisioDataToAssessmentAnswers({
      condutas: ['terapia manual', 'Cinesioterapia', 'Massagem Inventada', 'TERAPIA MANUAL', 'Cinesioterapia'],
    });
    expect(answers).toEqual({ condutas: ['Terapia Manual', 'Cinesioterapia'] });
  });

  it('omits condutas when none survive the filter', () => {
    expect(fisioDataToAssessmentAnswers({ condutas: ['Inventada'] })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ condutas: [] })).toEqual({});
  });

  it('never emits undefined or null values', () => {
    const answers = fisioDataToAssessmentAnswers({
      ...COMPLETE_FISIO_DATA,
      evaDor: null,
      objetivoCurto: '',
    });
    for (const value of Object.values(answers)) {
      expect(value).not.toBeUndefined();
      expect(value).not.toBeNull();
    }
  });

  it('converts the full legacy payload to a schema-valid answer set', () => {
    const answers = fisioDataToAssessmentAnswers(COMPLETE_FISIO_DATA);
    expect(answers).toEqual({
      sessao_atual: 3,
      total_sessoes: 10,
      objetivo_curto: 'Flexão de ombro 150° sem dor',
      eva_dor: 6,
      gonio_ombro_flexao_d: 140,
      gonio_ombro_flexao_e: 150,
      gonio_joelho_flexao_d: 120,
      gonio_joelho_flexao_e: 120,
      forca_mrc_d: 'Quadríceps: 4/5; Tibial anterior: 5/5',
      forca_mrc_e: 'Quadríceps: 3/5; Tibial anterior: 5/5',
      teste_lasegue: 'Positivo',
      teste_mcmurray: 'Negativo',
      teste_neer: 'Inconclusivo',
      condutas: ['Terapia Manual', 'Cinesioterapia'],
    });
  });

  it('keeps every emitted goniometry key inside the schema and typed as integer in the schema', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const typesByKey = new Map(allComponents(schema).map((component) => [component.key, component.type]));
    const answers = fisioDataToAssessmentAnswers(COMPLETE_FISIO_DATA);
    for (const [key, value] of Object.entries(answers)) {
      if (!key.startsWith('gonio_')) continue;
      expect(typesByKey.get(key)).toBe('integer');
      expect(Number.isInteger(value)).toBe(true);
    }
  });

  it('emits single_choice options that match the schema options exactly', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const optionsByKey = new Map(
      allComponents(schema)
        .filter((component) => component.type === 'single_choice')
        .map((component) => [component.key, component.config?.options as string[]]),
    );
    const answers = fisioDataToAssessmentAnswers(COMPLETE_FISIO_DATA);
    for (const [key, value] of Object.entries(answers)) {
      const options = optionsByKey.get(key);
      if (!options) continue;
      expect(options).toContain(value as string);
    }
  });
});

describe('fisioDataToAssessmentAnswers — ramos de borda (revisão adversarial)', () => {
  it('accepts every lateralidade alias and ignores unknown or missing side', () => {
    const answers = fisioDataToAssessmentAnswers({
      goniometria: [
        { articulacao: 'Ombro', movimento: 'Flexão', lado: 'dir', admGraus: '150' },
        { articulacao: 'Joelho', movimento: 'Flexão', lado: 'direito', admGraus: '120' },
        { articulacao: 'Quadril', movimento: 'Flexão', lado: 'esq', admGraus: '90' },
        { articulacao: 'Tornozelo', movimento: 'Dorsiflexão', lado: 'esquerdo', admGraus: '15' },
        { articulacao: 'Coluna Lombar', movimento: 'Flexão', lado: 'bilat', admGraus: '40' },
      ] as unknown as FisioData['goniometria'],
    });
    expect(answers).toEqual({
      gonio_ombro_flexao_d: 150,
      gonio_joelho_flexao_d: 120,
      gonio_quadril_flexao_e: 90,
      gonio_tornozelo_dorsiflexao_e: 15,
      gonio_coluna_lombar_flexao_d: 40,
      gonio_coluna_lombar_flexao_e: 40,
    });
  });

  it('parses numeric and suffixed degrees and rejects fractional, empty or malformed ones', () => {
    const one = (admGraus: unknown) =>
      fisioDataToAssessmentAnswers({
        goniometria: [
          { articulacao: 'Ombro', movimento: 'Flexão', lado: 'D', admGraus },
          { articulacao: 'Joelho', movimento: 'Flexão', lado: 'E', admGraus },
        ] as unknown as FisioData['goniometria'],
      });
    expect(one(10)).toEqual({ gonio_ombro_flexao_d: 10, gonio_joelho_flexao_e: 10 });
    expect(one('150,0')).toEqual({ gonio_ombro_flexao_d: 150, gonio_joelho_flexao_e: 150 });
    expect(one('150 deg')).toEqual({ gonio_ombro_flexao_d: 150, gonio_joelho_flexao_e: 150 });
    expect(one('150º')).toEqual({ gonio_ombro_flexao_d: 150, gonio_joelho_flexao_e: 150 });
    expect(one('150 degrees')).toEqual({ gonio_ombro_flexao_d: 150, gonio_joelho_flexao_e: 150 });
    expect(one(NaN)).toEqual({});
    expect(one(Infinity)).toEqual({});
    expect(one('150,5')).toEqual({});
    expect(one('°')).toEqual({});
    expect(one(' graus')).toEqual({});
    expect(one('1e2')).toEqual({});
    // comportamento herdado: '°' é removido antes do parse, então "150°150" vira 150150
    expect(one('150°150')).toEqual({ gonio_ombro_flexao_d: 150150, gonio_joelho_flexao_e: 150150 });
  });

  it('accepts signed integer strings, normalizes -0 to 0 and rejects unsafe integers', () => {
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: '+3' as unknown as number })).toEqual({ sessao_atual: 3 });
    const negativeZero = fisioDataToAssessmentAnswers({ objetivoCurto: 'x', evaDor: '-0' as unknown as number });
    expect(Object.is(negativeZero.eva_dor, -0)).toBe(false);
    expect(negativeZero.eva_dor).toBe(0);
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: '99999999999999999999' as unknown as number })).toEqual({});
    expect(fisioDataToAssessmentAnswers({ sessaoAtual: Number.MAX_SAFE_INTEGER + 1 })).toEqual({});
  });

  it('ignores non-string objetivoCurto and non-array collection fields', () => {
    expect(fisioDataToAssessmentAnswers({ objetivoCurto: 123 as unknown as string })).toEqual({});
    expect(
      fisioDataToAssessmentAnswers({
        goniometria: {} as unknown as FisioData['goniometria'],
        forcaMrc: 'x' as unknown as FisioData['forcaMrc'],
        testesEspeciais: 1 as unknown as FisioData['testesEspeciais'],
        condutas: null as unknown as FisioData['condutas'],
      }),
    ).toEqual({});
  });

  it('handles forcaMrc invalid items and string grades', () => {
    const answers = fisioDataToAssessmentAnswers({
      forcaMrc: [
        null,
        7,
        'texto',
        { grupo: 'Deltóide', lado: 'X' as unknown as 'D', grau: 4 },
        { grupo: 'Bíceps', lado: 'D', grau: '4' as unknown as number },
        { grupo: 'Tríceps', lado: 'D', grau: 6 },
      ] as unknown as FisioData['forcaMrc'],
    });
    expect(answers).toEqual({ forca_mrc_d: 'Bíceps: 4/5' });
  });

  it('handles testesEspeciais invalid items and lets the last duplicate win', () => {
    const answers = fisioDataToAssessmentAnswers({
      testesEspeciais: [
        null,
        { nome: 'Neer', resultado: 'Positivo', lado: 'D' },
        { nome: 'Neer', resultado: 'Negativo', lado: 'E' },
        { nome: 42, resultado: 'Positivo', lado: 'D' },
        { nome: 'Lachman', resultado: 1, lado: 'D' },
      ] as unknown as FisioData['testesEspeciais'],
    });
    expect(answers).toEqual({ teste_neer: 'Negativo' });
  });

  it('ignores non-string condutas and goniometria items without articulacao', () => {
    const answers = fisioDataToAssessmentAnswers({
      condutas: ['Cinesioterapia', 5, null, 'Inexistente'] as unknown as string[],
      goniometria: [{ movimento: 'Flexão', lado: 'D', admGraus: '150' }, { articulacao: 'Ombro', lado: 'D', admGraus: '150' }] as unknown as FisioData['goniometria'],
    });
    expect(answers).toEqual({ condutas: ['Cinesioterapia'] });
  });

  it('describes all six MRC grades in the helpText of both forca_mrc fields', () => {
    const schema = buildFisioAssessmentTemplateSchema();
    const forca = allComponents(schema).filter((c) => c.key.startsWith('forca_mrc_'));
    expect(forca).toHaveLength(2);
    for (const component of forca) {
      for (const grade of FISIO_MRC_GRADES) {
        expect(component.helpText).toContain(`${grade.grau} = ${grade.rotulo.toLocaleLowerCase('pt-BR')}`);
      }
    }
  });

  it('exports the exact test outcomes list', () => {
    expect(Array.from(FISIO_TESTE_RESULTADOS)).toEqual(['Negativo', 'Positivo', 'Inconclusivo']);
  });

  it('does not mutate its input', () => {
    const input = COMPLETE_FISIO_DATA;
    const before = JSON.stringify(input);
    fisioDataToAssessmentAnswers(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});
