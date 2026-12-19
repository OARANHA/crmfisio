// Conteúdo clínico portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivos
// src/lib/especialidades.ts (bloco FisioData / FISIO_CONDUTAS / FISIO_GONIOMETRIA_PRESETS / FISIO_TESTES_PRESETS)
// e src/components/especialidades/FisioPanel.tsx (apenas o significado clínico dos campos: EVA 0–10, lado D/E/Bilateral,
// resultado Negativo/Positivo/Inconclusivo, grau MRC 0–5). Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.
//
// O que este módulo é: um módulo PURO que descreve o conteúdo de fisioterapia do Pulso no formato do
// Assessment Engine canônico do MedicsPro (AssessmentTemplateSchema) e converte o shape legado do Pulso
// (FisioData) para as respostas (answers) desse schema. NÃO copia UI: o FisioPanel do Pulso não vira tela.
// NÃO cria tabela, RPC nem migração: quem persiste é o engine existente (assessment_templates / versões / answers).
//
// Decisões de design do schema (revisáveis pelo lead):
// - Nenhum componente tem `required: true`: o template é de preenchimento parcial na sessão.
// - Goniometria: o Pulso guardava uma lista de medidas com lado; aqui cada preset vira DOIS campos inteiros
//   (direito e esquerdo) com chave estável `gonio_<slug>_d` / `gonio_<slug>_e`, porque o engine não tem
//   componente "par D/E". Itens fora dos 9 presets do Pulso não têm chave: são ignorados na conversão.
// - Força muscular: no Pulso o grupo era texto livre; aqui vira `long_text` por lado (`forca_mrc_d` / `_e`)
//   no formato "Grupo: grau/5; ..." — não inventamos lista fechada de grupos musculares.
// - Testes especiais: `single_choice` com as três opções do Pulso (Negativo/Positivo/Inconclusivo). O lado
//   avaliado e o campo `obs` do Pulso não têm campo equivalente no schema e são descartados na conversão
//   (documentado em fisioDataToAssessmentAnswers); não criamos chaves fora do schema.
// - `FISIO_ASSESSMENT_TEMPLATE_META.specialty` é METADADO DE RELEVÂNCIA (recomendação de uso por profissão/
//   especialidade), NÃO é ACL nem autorização. Regra do engine: ENGINE != AUTHORIZATION != RELEVANCE — o
//   Assessment Engine não decide quem pode usar o template; quem decide é a camada de autorização.

import type { AssessmentComponent, AssessmentSection, AssessmentTemplateSchema } from './assessmentEngine';

// ---------------- Tipos legados do Pulso (mesmo shape de src/lib/especialidades.ts) ----------------

export type FisioLado = 'D' | 'E' | 'Bilateral';

export type TesteEspecialResultado = 'Positivo' | 'Negativo' | 'Inconclusivo';

export interface GoniometriaItem {
  articulacao: string;
  movimento: string;
  lado: FisioLado;
  admGraus: string;
  referencia: string;
}

export interface ForcaMrcItem {
  grupo: string;
  lado: FisioLado;
  grau: number;
}

export interface TesteEspecialItem {
  nome: string;
  resultado: TesteEspecialResultado;
  lado: FisioLado;
  obs?: string;
}

export interface FisioData {
  sessaoAtual?: number;
  totalSessoes?: number;
  objetivoCurto?: string;
  evaDor?: number | null;
  goniometria?: GoniometriaItem[];
  forcaMrc?: ForcaMrcItem[];
  testesEspeciais?: TesteEspecialItem[];
  condutas?: string[];
}

// ---------------- Dados clínicos do Pulso (textos originais, acentuação mantida) ----------------

export const FISIO_CONDUTAS: readonly string[] = [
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
];

// Escala Medical Research Council (MRC) 0–5. As legendas descritivas abaixo são terminologia clínica
// padrão redigidas neste porte; o painel do Pulso exibe apenas "Grau n/5" (FisioPanel.tsx:209-210).
export const FISIO_MRC_GRADES: ReadonlyArray<{ grau: number; rotulo: string }> = [
  { grau: 0, rotulo: 'Sem contração' },
  { grau: 1, rotulo: 'Traço / fasciculação' },
  { grau: 2, rotulo: 'Movimento ativo sem gravidade' },
  { grau: 3, rotulo: 'Contração ativa contra gravidade' },
  { grau: 4, rotulo: 'Contra gravidade e resistência parcial' },
  { grau: 5, rotulo: 'Força normal' },
];

export type FisioGoniometriaPreset = { articulacao: string; movimento: string; referencia: string };

type GoniometriaPresetDef = FisioGoniometriaPreset & { slug: string };

// Ordem = ordem do schema. `slug` é ASCII, minúsculo, com "_" e entra na chave do componente
// (`gonio_<slug>_d` / `gonio_<slug>_e`). Nunca mude um slug: é a chave estável das respostas já salvas.
const GONIOMETRIA_PRESET_DEFS: readonly GoniometriaPresetDef[] = [
  { articulacao: 'Ombro', movimento: 'Flexão', referencia: '0–180°', slug: 'gonio_ombro_flexao' },
  { articulacao: 'Ombro', movimento: 'Abdução', referencia: '0–180°', slug: 'gonio_ombro_abducao' },
  { articulacao: 'Ombro', movimento: 'Rotação Externa', referencia: '0–90°', slug: 'gonio_ombro_rotacao_externa' },
  { articulacao: 'Joelho', movimento: 'Flexão', referencia: '0–140°', slug: 'gonio_joelho_flexao' },
  { articulacao: 'Joelho', movimento: 'Extensão', referencia: '0°', slug: 'gonio_joelho_extensao' },
  { articulacao: 'Quadril', movimento: 'Flexão', referencia: '0–125°', slug: 'gonio_quadril_flexao' },
  { articulacao: 'Tornozelo', movimento: 'Dorsiflexão', referencia: '0–20°', slug: 'gonio_tornozelo_dorsiflexao' },
  { articulacao: 'Coluna Cervical', movimento: 'Rotação', referencia: '0–80°', slug: 'gonio_coluna_cervical_rotacao' },
  { articulacao: 'Coluna Lombar', movimento: 'Flexão', referencia: '0–60°', slug: 'gonio_coluna_lombar_flexao' },
];

export const FISIO_GONIOMETRIA_PRESETS: readonly FisioGoniometriaPreset[] = GONIOMETRIA_PRESET_DEFS.map(
  ({ articulacao, movimento, referencia }) => ({ articulacao, movimento, referencia }),
);

type TestePresetDef = { nome: string; slug: string; aliases?: readonly string[] };

// Ordem = ordem do schema. `aliases` só existe onde o próprio nome do Pulso traz uma alternativa
// ("FABER / Patrick"): o profissional pode registrar o teste por qualquer um dos nomes.
const TESTE_PRESET_DEFS: readonly TestePresetDef[] = [
  { nome: 'Lasègue', slug: 'teste_lasegue' },
  { nome: 'Neer', slug: 'teste_neer' },
  { nome: 'Hawkins-Kennedy', slug: 'teste_hawkins_kennedy' },
  { nome: 'Lachman', slug: 'teste_lachman' },
  { nome: 'McMurray', slug: 'teste_mcmurray' },
  { nome: 'Gaveta Anterior', slug: 'teste_gaveta_anterior' },
  { nome: 'Phalen', slug: 'teste_phalen' },
  { nome: 'Tinel', slug: 'teste_tinel' },
  { nome: 'Spurling', slug: 'teste_spurling' },
  { nome: 'FABER / Patrick', slug: 'teste_faber_patrick', aliases: ['FABER', 'Patrick'] },
];

export const FISIO_TESTES_PRESETS: readonly string[] = TESTE_PRESET_DEFS.map((def) => def.nome);

export const FISIO_TESTE_RESULTADOS: readonly TesteEspecialResultado[] = ['Negativo', 'Positivo', 'Inconclusivo'];

export const FISIO_ASSESSMENT_TEMPLATE_META = {
  name: 'Avaliação e sessão de Fisioterapia',
  description:
    'Registro estruturado de avaliação e sessão de fisioterapia: dor (EVA), amplitude de movimento, força muscular (MRC), testes ortopédicos especiais e condutas. Não produz score, classificação nem conduta automática.',
  // Metadado de RELEVÂNCIA (para quem o template é recomendado), não de autorização/ACL:
  // ENGINE != AUTHORIZATION != RELEVANCE — a autorização é da camada de capabilities/RLS.
  specialty: 'fisioterapia',
} as const;

// ---------------- Normalização de texto para casar com os presets ----------------

/** Sem acento, minúsculo, sequências de não-alfanuméricos viram espaço simples. */
function normalizeKeyText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const GONIO_SLUG_BY_NORMALIZED = new Map<string, string>(
  GONIOMETRIA_PRESET_DEFS.map((def) => [
    normalizeKeyText(`${def.articulacao} ${def.movimento}`),
    def.slug,
  ]),
);

const TESTE_SLUG_BY_NORMALIZED = new Map<string, string>();
for (const def of TESTE_PRESET_DEFS) {
  TESTE_SLUG_BY_NORMALIZED.set(normalizeKeyText(def.nome), def.slug);
  for (const alias of def.aliases ?? []) {
    const aliasKey = normalizeKeyText(alias);
    if (!TESTE_SLUG_BY_NORMALIZED.has(aliasKey)) TESTE_SLUG_BY_NORMALIZED.set(aliasKey, def.slug);
  }
}

const CONDUTA_CANONICAL_BY_NORMALIZED = new Map<string, string>(
  FISIO_CONDUTAS.map((conduta) => [normalizeKeyText(conduta), conduta]),
);

const RESULTADO_CANONICAL_BY_NORMALIZED = new Map<string, TesteEspecialResultado>(
  FISIO_TESTE_RESULTADOS.map((resultado) => [normalizeKeyText(resultado), resultado]),
);

const MRC_LABEL_BY_GRADE = new Map<number, string>(FISIO_MRC_GRADES.map((item) => [item.grau, item.rotulo]));

// ---------------- Builder do schema do Assessment Engine ----------------

function mrcScaleHelpText(): string {
  const grades = FISIO_MRC_GRADES.map((item) => `${item.grau} = ${item.rotulo.toLocaleLowerCase('pt-BR')}`).join('; ');
  return `Escala MRC 0–5: ${grades}. Registre um grupo por linha ou separados por ponto e vírgula no formato "Grupo: grau/5" (ex.: Quadríceps: 4/5).`;
}

/**
 * Devolve um AssessmentTemplateSchema NOVO a cada chamada (o chamador pode mutar o resultado sem afetar
 * as constantes do módulo nem chamadas seguintes). Determinístico: mesma estrutura e mesma ordem sempre.
 */
export function buildFisioAssessmentTemplateSchema(): AssessmentTemplateSchema {
  const sessaoPlano: AssessmentSection = {
    key: 'sessao_plano',
    title: 'Sessão e plano',
    description: 'Número da sessão, tamanho do plano ou pacote e meta funcional de curto prazo.',
    components: [
      { key: 'sessao_atual', type: 'integer', label: 'Sessão atual' },
      { key: 'total_sessoes', type: 'integer', label: 'Total do plano / pacote' },
      { key: 'objetivo_curto', type: 'short_text', label: 'Meta funcional de curto prazo' },
    ],
  };

  const dor: AssessmentSection = {
    key: 'dor',
    title: 'Dor (EVA)',
    description: 'Escala Visual Analógica de dor, de 0 a 10.',
    components: [
      {
        key: 'eva_dor',
        type: 'scale',
        label: 'Intensidade da dor (EVA 0–10)',
        config: { min: 0, max: 10 },
        helpText:
          '0 = sem dor; 10 = pior dor imaginável. Em dor ≥ 7, o conteúdo clínico original sugere priorizar modulação analgésica antes de progredir carga — é orientação editorial do template, não regra do engine, e não gera score.',
      },
    ],
  };

  const goniometriaComponents: AssessmentComponent[] = [];
  for (const preset of GONIOMETRIA_PRESET_DEFS) {
    goniometriaComponents.push(
      {
        key: `${preset.slug}_d`,
        type: 'integer',
        label: `${preset.articulacao} — ${preset.movimento} (direito)`,
        helpText: `Referência: ${preset.referencia}`,
      },
      {
        key: `${preset.slug}_e`,
        type: 'integer',
        label: `${preset.articulacao} — ${preset.movimento} (esquerdo)`,
        helpText: `Referência: ${preset.referencia}`,
      },
    );
  }
  const goniometria: AssessmentSection = {
    key: 'goniometria',
    title: 'Goniometria (ADM em graus)',
    description: 'Amplitude de movimento em graus, por lado. Somente os movimentos dos presets são capturados neste template.',
    components: goniometriaComponents,
  };

  const forcaMrc: AssessmentSection = {
    key: 'forca_mrc',
    title: 'Força muscular (MRC 0–5)',
    description: 'Força muscular pela escala MRC 0–5, em texto por lado (grupo muscular e grau).',
    components: [
      {
        key: 'forca_mrc_d',
        type: 'long_text',
        label: 'Força muscular — lado direito (grupo e grau MRC)',
        helpText: mrcScaleHelpText(),
      },
      {
        key: 'forca_mrc_e',
        type: 'long_text',
        label: 'Força muscular — lado esquerdo (grupo e grau MRC)',
        helpText: mrcScaleHelpText(),
      },
    ],
  };

  const testesEspeciais: AssessmentSection = {
    key: 'testes_especiais',
    title: 'Testes ortopédicos especiais',
    description: 'Resultado de cada teste. O lado avaliado e observações não são capturados neste template.',
    components: TESTE_PRESET_DEFS.map((def) => ({
      key: def.slug,
      type: 'single_choice' as const,
      label: def.nome,
      config: { options: [...FISIO_TESTE_RESULTADOS] },
    })),
  };

  const condutas: AssessmentSection = {
    key: 'condutas',
    title: 'Condutas da sessão',
    description: 'Condutas aplicadas na sessão (múltipla escolha).',
    components: [
      {
        key: 'condutas',
        type: 'multiple_choice',
        label: 'Condutas aplicadas na sessão',
        config: { options: [...FISIO_CONDUTAS] },
      },
    ],
  };

  return { sections: [sessaoPlano, dor, goniometria, forcaMrc, testesEspeciais, condutas] };
}

// ---------------- Conversão FisioData (Pulso) -> answers do schema ----------------

export type FisioAssessmentAnswers = Record<string, unknown>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Inteiro estrito a partir de number inteiro ou string de inteiro com sinal opcional ("7", "+7", "-3"); qualquer outra coisa -> null. */
function parseIntegerLike(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) return null;
    return value === 0 ? 0 : value;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim();
    if (!/^[+-]?\d+$/.test(cleaned)) return null;
    const parsed = Number(cleaned);
    if (!Number.isSafeInteger(parsed)) return null;
    return parsed === 0 ? 0 : parsed;
  }
  return null;
}

/**
 * Graus de ADM: aceita 150, "150", "150°", "150 º", "150 graus", "150,0"; exige inteiro.
 * Decisão do lead: medida fracionária é ignorada (ex.: "150,5") e não há faixa clínica mínima/máxima
 * imposta nesta camada — o engine só armazena o inteiro; a plausibilidade clínica é do profissional.
 */
function parseDegrees(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && Number.isInteger(value) ? value : null;
  }
  if (typeof value !== 'string') return null;
  const cleaned = value
    .trim()
    .replace(/[°º]/g, '')
    .replace(/\s*(graus?|degrees?|deg)\s*$/i, '')
    .trim()
    .replace(',', '.');
  if (!cleaned || !/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && Number.isInteger(parsed) ? parsed : null;
}

function normalizeLado(value: unknown): FisioLado | null {
  const key = normalizeKeyText(value);
  if (key === 'd' || key === 'dir' || key === 'direito') return 'D';
  if (key === 'e' || key === 'esq' || key === 'esquerdo') return 'E';
  if (key === 'bilateral' || key === 'bilat') return 'Bilateral';
  return null;
}

function canonicalTesteResultado(value: unknown): TesteEspecialResultado | null {
  if (typeof value !== 'string') return null;
  return RESULTADO_CANONICAL_BY_NORMALIZED.get(normalizeKeyText(value)) ?? null;
}

/**
 * Converte o FisioData legado do Pulso para as chaves de `buildFisioAssessmentTemplateSchema()`.
 *
 * Regras (todas documentadas aqui para revisão):
 * - Entrada nula, não-objeto ou array -> `{}`. Chaves sem valor útil nunca são emitidas
 *   (sem `undefined`/`null`; listas vazias são omitidas).
 * - `sessaoAtual` / `totalSessoes`: inteiros >= 1 viram `sessao_atual` / `total_sessoes` (0 e negativos sao omitidos).
 * - `objetivoCurto`: string não vazia (trim) vira `objetivo_curto`.
 * - `evaDor`: inteiro de 0 a 10 vira `eva_dor` (0 é um valor válido e É emitido); fora da faixa ou fracionário é ignorado.
 * - `goniometria`: cada item cujo `(articulacao, movimento)` casa com um preset (sem acento, sem diferenciar
 *   maiúsculas, tolerando espaços/pontuação) e cujo `admGraus` é inteiro parseável ("150", "150°") vira
 *   `gonio_<slug>_d` (lado D), `gonio_<slug>_e` (lado E) ou ambos (Bilateral). Itens fora dos presets são
 *   IGNORADOS (não inventamos chave). Se houver mais de um item para a mesma chave, o último vence.
 * - `forcaMrc`: agrupa por lado em texto "Grupo: grau/5; ..." preservando a ordem original
 *   (`forca_mrc_d` / `forca_mrc_e`; Bilateral alimenta os dois lados). Grau precisa ser inteiro de 0 a 5;
 *   grupo vazio ou grau inválido -> item ignorado.
 * - `testesEspeciais`: nome que casa com preset (sem acento/maiúsculas; "FABER", "Patrick" e "FABER / Patrick"
 *   apontam para `teste_faber_patrick`) vira `teste_<slug>` com `resultado` canonicalizado
 *   (Negativo/Positivo/Inconclusivo). O campo `obs` e o `lado` do Pulso NÃO têm campo no schema e são
 *   descartados (perda consciente: single_choice só aceita uma das três opções). Resultado ou nome
 *   desconhecido -> item ignorado; duplicados -> o último vence.
 * - `condutas`: mantém apenas as que existem em FISIO_CONDUTAS (casa sem acento/maiúsculas e emite o texto
 *   canônico), sem duplicatas, na ordem original. Lista vazia após o filtro é omitida.
 */
export function fisioDataToAssessmentAnswers(
  data: Partial<FisioData> | null | undefined,
): FisioAssessmentAnswers {
  const answers: FisioAssessmentAnswers = {};
  const raw = asRecord(data);
  if (!raw) return answers;

  const sessaoAtual = parseIntegerLike(raw.sessaoAtual);
  if (sessaoAtual !== null && sessaoAtual >= 1) answers.sessao_atual = sessaoAtual;

  const totalSessoes = parseIntegerLike(raw.totalSessoes);
  if (totalSessoes !== null && totalSessoes >= 1) answers.total_sessoes = totalSessoes;

  if (typeof raw.objetivoCurto === 'string') {
    const objetivo = raw.objetivoCurto.trim();
    if (objetivo) answers.objetivo_curto = objetivo;
  }

  const eva = parseIntegerLike(raw.evaDor);
  if (eva !== null && eva >= 0 && eva <= 10) answers.eva_dor = eva;

  if (Array.isArray(raw.goniometria)) {
    for (const item of raw.goniometria) {
      const entry = asRecord(item);
      if (!entry) continue;
      const slug = GONIO_SLUG_BY_NORMALIZED.get(
        normalizeKeyText(`${String(entry.articulacao ?? '')} ${String(entry.movimento ?? '')}`),
      );
      if (!slug) continue;
      const degrees = parseDegrees(entry.admGraus);
      if (degrees === null) continue;
      const lado = normalizeLado(entry.lado);
      if (!lado) continue;
      if (lado === 'D' || lado === 'Bilateral') answers[`${slug}_d`] = degrees;
      if (lado === 'E' || lado === 'Bilateral') answers[`${slug}_e`] = degrees;
    }
  }

  if (Array.isArray(raw.forcaMrc)) {
    const textByLado: Record<'D' | 'E', string[]> = { D: [], E: [] };
    for (const item of raw.forcaMrc) {
      const entry = asRecord(item);
      if (!entry) continue;
      const grupo = typeof entry.grupo === 'string' ? entry.grupo.trim() : '';
      if (!grupo) continue;
      const grau = parseIntegerLike(entry.grau);
      if (grau === null || !MRC_LABEL_BY_GRADE.has(grau)) continue;
      const lado = normalizeLado(entry.lado);
      if (!lado) continue;
      const line = `${grupo}: ${grau}/5`;
      if (lado === 'D' || lado === 'Bilateral') textByLado.D.push(line);
      if (lado === 'E' || lado === 'Bilateral') textByLado.E.push(line);
    }
    if (textByLado.D.length > 0) answers.forca_mrc_d = textByLado.D.join('; ');
    if (textByLado.E.length > 0) answers.forca_mrc_e = textByLado.E.join('; ');
  }

  if (Array.isArray(raw.testesEspeciais)) {
    for (const item of raw.testesEspeciais) {
      const entry = asRecord(item);
      if (!entry) continue;
      if (typeof entry.nome !== 'string') continue;
      const slug = TESTE_SLUG_BY_NORMALIZED.get(normalizeKeyText(entry.nome));
      if (!slug) continue;
      const resultado = canonicalTesteResultado(entry.resultado);
      if (!resultado) continue;
      answers[slug] = resultado;
    }
  }

  if (Array.isArray(raw.condutas)) {
    const selected: string[] = [];
    for (const item of raw.condutas) {
      if (typeof item !== 'string') continue;
      const canonical = CONDUTA_CANONICAL_BY_NORMALIZED.get(normalizeKeyText(item));
      if (!canonical) continue;
      if (!selected.includes(canonical)) selected.push(canonical);
    }
    if (selected.length > 0) answers.condutas = selected;
  }

  return answers;
}
