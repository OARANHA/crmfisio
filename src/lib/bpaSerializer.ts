// Portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/bpa-serializer.mjs. Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.

/**
 * Gerador do arquivo BPA-I (BPA Magnético / SIA-SUS).
 *
 * Cópia fiel das regras do projeto bpa_automatico (src/lib/bpa-serializer.ts e
 * bpa-file.ts), que gera arquivos aceitos na importação do BPA Magnético.
 * Mudar uma regra aqui é mudar o arquivo que a prefeitura recebe: altere só
 * junto com o bpa_automatico.
 *
 * Registro BPA-I: 350 posições. Cabeçalho: 130. Linhas com CRLF, texto Latin-1.
 */

export const BPA_RECORD_LENGTH = 350;
export const BPA_HEADER_LENGTH = 130;
export const BPA_CRLF = "\r\n";
export const BPA_TEXT_ENCODING = "latin1";
export const BPA_ORIGIN = "BPA";
/** Posições por folha (01 a 99), como no bpa_automatico. */
export const BPA_SHEET_SIZE = 99;

/** Localização de um campo nos erros de validação. */
export type BpaFieldLocation = {
  field: string;
  recordLabel?: string;
};

export type BpaNumericPadding = "ZERO_LEFT" | "SPACE_RIGHT" | "EXACT";

/** Valores de um atendimento normalizados para o BPA (chave = nome do campo). */
export type BpaRecordValues = {
  data_atendimento: string | null;
  data_nascimento?: string | null;
  cns?: string | null;
  cpf?: string | null;
  codigo_procedimento?: string | null;
  sexo?: string | null;
  municipio_residencia?: string | null;
  cid?: string | null;
  quantidade?: string | null;
  carater_atendimento?: string | null;
  numero_autorizacao?: string | null;
  nome?: string | null;
  raca_cor?: string | null;
  etnia?: string | null;
  nacionalidade?: string | null;
  servico?: string | null;
  classificacao?: string | null;
  cnpj?: string | null;
  cep?: string | null;
  codigo_logradouro?: string | null;
  endereco?: string | null;
  complemento?: string | null;
  numero?: string | null;
  bairro?: string | null;
  telefone?: string | null;
  email?: string | null;
  situacao_rua?: string | null;
};

/** Registro do atendimento como vem do lote (antes de receber folha e sequência). */
export type BpaRecordInput = {
  id: string;
  sourceRow: number;
  values: BpaRecordValues;
};

export type BpaSheetSequence = {
  sheetNumber: number;
  sequence: number;
};

export type BpaPositionedRecord = BpaRecordInput & BpaSheetSequence;

/** Produção do profissional que assina a linha BPA-I. */
export type BpaProduction = {
  cnes: string;
  competenceYear: number;
  competenceMonth: number;
  cnsProfessional: string;
  cbo: string;
  team: string;
};

export type BpaSettings = {
  responsibleName: string;
  responsibleAcronym: string;
  responsibleDocument: string;
  destinationName: string;
  destinationIndicator: string;
  systemVersion: string;
};

export type BpaHeaderInput = {
  competenceYear: number;
  competenceMonth: number;
  recordCount: number;
  sheetCount: number;
  control: string;
  settings: BpaSettings;
};

export type BpaProfessional = {
  key: string;
  cns: string;
  cbo: string;
  cnes: string;
  team: string;
};

export type BpaFileItem = {
  professional: BpaProfessional;
  record: BpaRecordInput;
};

export type BpaFileInput = {
  competenceYear: number;
  competenceMonth: number;
  items: readonly BpaFileItem[];
  settings: BpaSettings;
};

export type BpaPlacement = {
  id: string;
  sheetNumber: number;
  sequence: number;
};

export type BpaFileResult = {
  content: string;
  bytes: Uint8Array;
  fileName: string;
  recordCount: number;
  sheetCount: number;
  control: string;
  placement: BpaPlacement[];
};

export class BpaSerializationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BpaSerializationError";
  }
}

export function writeBlank(length: number): string {
  if (!Number.isInteger(length) || length < 0) throw new BpaSerializationError("A largura do campo deve ser um inteiro não negativo.");
  return " ".repeat(length);
}

export function writeAlpha(value: string | null | undefined, length: number, location: BpaFieldLocation): string {
  if (value === null || value === undefined || value === "") return writeBlank(length);
  assertSingleByteText(value, location);
  assertMaximumLength(value, length, location);
  return value.padEnd(length, " ");
}

export function fixedText(value: string, length: number, location: BpaFieldLocation): string {
  return writeAlpha(value.normalize("NFC").slice(0, length), length, location);
}

/** padding: "ZERO_LEFT" | "SPACE_RIGHT" | "EXACT" */
export function writeNumeric(value: string | number | null | undefined, length: number, padding: BpaNumericPadding, location: BpaFieldLocation): string {
  if (value === null || value === undefined || value === "") return writeBlank(length);
  const text = String(value);
  if (!/^[0-9]+$/.test(text)) throw fieldError(location, `deve conter somente números; tamanho encontrado ${text.length}, tamanho permitido ${length}`);
  assertMaximumLength(text, length, location);
  if (padding === "EXACT" && text.length !== length) throw fieldError(location, `possui tamanho ${text.length}; tamanho exigido ${length}`);
  return padding === "ZERO_LEFT" ? text.padStart(length, "0") : text.padEnd(length, " ");
}

export function calculateAge(birthDate: string, attendanceDate: string): number {
  const birth = parseNormalizedDate(birthDate, { field: "prd-dtnasc" });
  const attendance = parseNormalizedDate(attendanceDate, { field: "prd-dtaten" });
  let age = attendance.year - birth.year;
  if (attendance.month < birth.month || (attendance.month === birth.month && attendance.day < birth.day)) age -= 1;
  if (age < 0) throw new BpaSerializationError("A data de nascimento é posterior à data de atendimento.");
  return age;
}

export function calculateControlField(records: readonly BpaRecordInput[]): string {
  let remainder = 0;
  for (const record of records) {
    const label = recordLabel(record);
    const procedure = requiredInteger(record.values.codigo_procedimento, 10, { field: "prd-pa", recordLabel: label });
    const quantity = requiredInteger(record.values.quantidade, 6, { field: "prd-qt", recordLabel: label });
    remainder = (remainder + (procedure % 1111) + (quantity % 1111)) % 1111;
  }
  return String(1111 + remainder).padStart(4, "0");
}

/**
 * production: { cnes, competenceYear, competenceMonth, cnsProfessional, cbo, team }
 * record: { id, sourceRow, sheetNumber, sequence, values: { chave: texto|null } }
 */
export function serializeBpaIRecord(production: BpaProduction, record: BpaPositionedRecord): string {
  const values = record.values;
  const label = recordLabel(record);
  const attendanceDate = requiredDate(values.data_atendimento, { field: "prd-dtaten", recordLabel: label });
  const birthDate = optionalDate(values.data_nascimento, { field: "prd-dtnasc", recordLabel: label });
  const age = birthDate ? calculateAge(birthDate, attendanceDate) : null;
  const patientCns = values.cns || null;
  const patientCpf = patientCns ? null : values.cpf || null;

  const fields = [
    writeNumeric("03", 2, "EXACT", { field: "prd-ident", recordLabel: label }),
    writeNumeric(production.cnes, 7, "ZERO_LEFT", { field: "prd-cnes", recordLabel: label }),
    writeNumeric(formatCompetence(production.competenceYear, production.competenceMonth), 6, "EXACT", { field: "prd-cmp", recordLabel: label }),
    writeNumeric(production.cnsProfessional, 15, "EXACT", { field: "prd_cnsmed", recordLabel: label }),
    writeAlpha(production.cbo, 6, { field: "prd_cbo", recordLabel: label }),
    writeNumeric(dateDigits(attendanceDate), 8, "EXACT", { field: "prd_dtaten", recordLabel: label }),
    writeNumeric(record.sheetNumber, 3, "ZERO_LEFT", { field: "prd-flh", recordLabel: label }),
    writeNumeric(record.sequence, 2, "ZERO_LEFT", { field: "prd-seq", recordLabel: label }),
    writeNumeric(values.codigo_procedimento, 10, "ZERO_LEFT", { field: "prd-pa", recordLabel: label }),
    writeNumeric(patientCns, 15, "EXACT", { field: "prd-cnspac", recordLabel: label }),
    writeAlpha(values.sexo, 1, { field: "prd-sexo", recordLabel: label }),
    writeNumeric(values.municipio_residencia, 6, "EXACT", { field: "prd-ibge", recordLabel: label }),
    writeAlpha(values.cid, 4, { field: "prd-cid", recordLabel: label }),
    writeNumeric(age, 3, "ZERO_LEFT", { field: "prd-ldade", recordLabel: label }),
    writeNumeric(values.quantidade, 6, "ZERO_LEFT", { field: "prd-qt", recordLabel: label }),
    writeNumeric(values.carater_atendimento, 2, "ZERO_LEFT", { field: "prd-caten", recordLabel: label }),
    writeAlpha(values.numero_autorizacao, 13, { field: "prd-naut", recordLabel: label }),
    writeAlpha(BPA_ORIGIN, 3, { field: "prd-org", recordLabel: label }),
    writeAlpha(values.nome?.slice(0, 30), 30, { field: "prd-nmpac", recordLabel: label }),
    writeNumeric(birthDate ? dateDigits(birthDate) : null, 8, "EXACT", { field: "prd-dtnasc", recordLabel: label }),
    writeNumeric(values.raca_cor, 2, "ZERO_LEFT", { field: "prd-raca", recordLabel: label }),
    writeNumeric(values.etnia, 4, "EXACT", { field: "prd-etnia", recordLabel: label }),
    writeNumeric(values.nacionalidade, 3, "EXACT", { field: "prd-nac", recordLabel: label }),
    writeNumeric(values.servico, 3, "EXACT", { field: "prd_srv", recordLabel: label }),
    writeNumeric(values.classificacao, 3, "EXACT", { field: "prd_clf", recordLabel: label }),
    writeBlank(8),
    writeBlank(4),
    writeNumeric(values.cnpj, 14, "EXACT", { field: "prd_cnpj", recordLabel: label }),
    writeNumeric(values.cep, 8, "EXACT", { field: "prd_cep_pcnte", recordLabel: label }),
    writeNumeric(values.codigo_logradouro, 3, "EXACT", { field: "prd_lograd_pcnte", recordLabel: label }),
    writeAlpha(values.endereco?.slice(0, 30), 30, { field: "prd_end_pcnte", recordLabel: label }),
    writeAlpha(values.complemento, 10, { field: "prd_compl_pcnte", recordLabel: label }),
    writeAlpha(values.numero, 5, { field: "prd_num_pcnte", recordLabel: label }),
    writeAlpha(values.bairro, 30, { field: "prd_bairro_pcnte", recordLabel: label }),
    writeNumeric(values.telefone, 11, "SPACE_RIGHT", { field: "prd_ddtel_pcnte", recordLabel: label }),
    writeAlpha(values.email, 40, { field: "prd_email_pcnte", recordLabel: label }),
    writeNumeric(production.team, 10, "ZERO_LEFT", { field: "prd_ine", recordLabel: label }),
    writeNumeric(patientCpf, 11, "EXACT", { field: "prd_cpf_pcnte", recordLabel: label }),
    writeAlpha(values.situacao_rua, 1, { field: "prd_situacao_rua", recordLabel: label }),
  ];

  return assertLineLength(fields.join(""), BPA_RECORD_LENGTH, `Registro BPA-I ${label}`);
}

/** settings: { responsibleName, responsibleAcronym, responsibleDocument, destinationName, destinationIndicator, systemVersion } */
export function serializeRemittanceHeader(input: BpaHeaderInput): string {
  const fields = [
    writeNumeric("01", 2, "EXACT", { field: "cbc-hdr" }),
    writeAlpha("#BPA#", 5, { field: "cbc-marcador" }),
    writeNumeric(formatCompetence(input.competenceYear, input.competenceMonth), 6, "EXACT", { field: "cbc-mvm" }),
    writeNumeric(input.recordCount, 6, "ZERO_LEFT", { field: "cbc-lin" }),
    writeNumeric(input.sheetCount, 6, "ZERO_LEFT", { field: "cbc-flh" }),
    writeNumeric(input.control, 4, "EXACT", { field: "cbc-smt-vrf" }),
    fixedText(input.settings.responsibleName, 30, { field: "cbc-rsp" }),
    writeAlpha(input.settings.responsibleAcronym, 6, { field: "cbc-sgl" }),
    writeNumeric(input.settings.responsibleDocument, 14, "ZERO_LEFT", { field: "cbc-cgccpf" }),
    writeAlpha(input.settings.destinationName, 40, { field: "cbc-dst" }),
    writeAlpha(input.settings.destinationIndicator, 1, { field: "cbc-dst-in" }),
    writeAlpha(input.settings.systemVersion, 10, { field: "cbc_versao" }),
  ];
  return assertLineLength(fields.join(""), BPA_HEADER_LENGTH, "Cabeçalho da remessa BPA");
}

/** Folha e sequência da posição N (1, 2, 3...) dentro do profissional. */
export function sheetSequence(position: number): BpaSheetSequence {
  if (!Number.isInteger(position) || position < 1) throw new Error("A posição do registro deve começar em 1.");
  return { sheetNumber: Math.floor((position - 1) / BPA_SHEET_SIZE) + 1, sequence: ((position - 1) % BPA_SHEET_SIZE) + 1 };
}

/**
 * Arquivo com vários profissionais (bpa-file.ts, multipleFile): cada
 * profissional numera as próprias folhas a partir de 001, e as linhas saem
 * ordenadas por CNS do profissional, folha e sequência.
 *
 * items: [{ professional: { key, cns, cbo, cnes, team }, record: { id, sourceRow, values } }]
 * na ordem de atendimento; folha e sequência são distribuídas aqui.
 */
export function serializeMultipleProfessionalFile({ competenceYear, competenceMonth, items, settings }: BpaFileInput): BpaFileResult {
  if (!items.length) throw new BpaSerializationError("Não existem registros válidos para gerar o arquivo BPA.");
  const positions = new Map<string, number>();
  const pairs = items.map(({ professional, record }) => {
    if (!professional) throw new BpaSerializationError("Existe registro válido sem profissional identificado.");
    const position = (positions.get(professional.key) || 0) + 1;
    positions.set(professional.key, position);
    const allocation = sheetSequence(position);
    if (allocation.sheetNumber > 999) throw new BpaSerializationError("Um profissional excede o limite de 999 folhas.");
    return { professional, record: { ...record, ...allocation } };
  });
  const records = pairs.map((p) => p.record);
  pairs.sort((a, b) =>
    a.professional.cns.localeCompare(b.professional.cns)
    || a.record.sheetNumber - b.record.sheetNumber
    || a.record.sequence - b.record.sequence);
  const control = calculateControlField(records);
  const sheetCount = new Set(pairs.map((item) => `${item.professional.cns}:${item.record.sheetNumber}`)).size;
  const header = serializeRemittanceHeader({ competenceYear, competenceMonth, recordCount: records.length, sheetCount, control, settings });
  const details = pairs.map((item) => serializeBpaIRecord({
    cnes: item.professional.cnes,
    competenceYear,
    competenceMonth,
    cnsProfessional: item.professional.cns,
    cbo: item.professional.cbo,
    team: item.professional.team,
  }, item.record));
  const content = [header, ...details].join(BPA_CRLF) + BPA_CRLF;
  return {
    content,
    bytes: encodeBpaText(content),
    fileName: `BPA-${formatCompetence(competenceYear, competenceMonth)}.txt`,
    recordCount: records.length,
    sheetCount,
    control,
    placement: pairs.map((item) => ({ id: item.record.id, sheetNumber: item.record.sheetNumber, sequence: item.record.sequence })),
  };
}

export function encodeBpaText(content: string): Uint8Array {
  const bytes: number[] = [];
  for (const character of content) {
    const code = character.codePointAt(0) ?? 0;
    if (code > 255) throw new BpaSerializationError("O arquivo contém caractere incompatível com a codificação Latin-1 do BPA.");
    bytes.push(code);
  }
  return Uint8Array.from(bytes);
}

export function formatCompetence(year: number, month: number): string {
  if (!Number.isInteger(year) || year < 2000 || year > 9999 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new BpaSerializationError("A competência da produção é inválida.");
  }
  return `${String(year).padStart(4, "0")}${String(month).padStart(2, "0")}`;
}

function requiredInteger(value: string | null | undefined, maxLength: number, location: BpaFieldLocation): number {
  if (!value || !/^[0-9]+$/.test(value)) throw fieldError(location, "é obrigatório e deve conter somente números");
  assertMaximumLength(value, maxLength, location);
  return Number(value);
}

function requiredDate(value: string | null | undefined, location: BpaFieldLocation): string {
  if (!value) throw fieldError(location, "é obrigatório");
  parseNormalizedDate(value, location);
  return value;
}

function optionalDate(value: string | null | undefined, location: BpaFieldLocation): string | null {
  if (!value) return null;
  parseNormalizedDate(value, location);
  return value;
}

export function parseNormalizedDate(value: string, location: BpaFieldLocation): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw fieldError(location, "deve estar no formato interno AAAA-MM-DD");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw fieldError(location, "contém uma data inválida");
  return { year, month, day };
}

function dateDigits(value: string): string {
  // Equivalente a replaceAll("-", ""), que exige lib ES2021 (o projeto compila com ES2020).
  return value.replace(/-/g, "");
}

function assertSingleByteText(value: string, location: BpaFieldLocation): void {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code > 255) throw fieldError(location, "contém caractere incompatível com a codificação Latin-1 do BPA");
  }
}

function assertMaximumLength(value: string, length: number, location: BpaFieldLocation): void {
  if (value.length > length) throw fieldError(location, `possui tamanho ${value.length}; tamanho permitido ${length}`);
}

function assertLineLength(line: string, expected: number, label: string): string {
  if (line.length !== expected) throw new BpaSerializationError(`${label} possui ${line.length} caracteres; tamanho exigido ${expected}.`);
  return line;
}

function fieldError(location: BpaFieldLocation, problem: string): BpaSerializationError {
  const record = location.recordLabel ? ` do ${location.recordLabel}` : "";
  return new BpaSerializationError(`Campo ${location.field}${record} ${problem}.`);
}

function recordLabel(record: { sourceRow: number; id: string }): string {
  return `registro da linha ${record.sourceRow} (${record.id})`;
}
