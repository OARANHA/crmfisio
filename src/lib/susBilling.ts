import { supabase } from './supabaseClient';
import { normalizeCns } from './cns';
import {
  BpaSerializationError,
  calculateAge,
  encodeBpaText,
  serializeBpaIRecord,
  serializeMultipleProfessionalFile,
  type BpaFileResult,
  type BpaFileItem,
  type BpaRecordValues,
  type BpaSettings,
} from './bpaSerializer';
import type { Role } from './types';

// ---------------------------------------------------------------------------
// SUS / BPA-I: tipos de dominio e regras puras (testaveis sem Supabase).
// O arquivo e gerado localmente pelo serializador portado do Pulso (MIT);
// o MedicsPro nao transmite nada ao SUS.
// ---------------------------------------------------------------------------

export type SusBillingRole = Extract<Role, 'owner' | 'admin' | 'financeiro'>;

export type ClinicSusSettings = {
  clinicId: string;
  cnes: string;
  responsibleName: string;
  responsibleAcronym: string;
  responsibleDocument: string;
  destinationName: string;
  destinationIndicator: 'M' | 'E';
  systemVersion: string;
  updatedAt: string | null;
};

export type ClinicSusSettingsInput = Omit<ClinicSusSettings, 'clinicId' | 'updatedAt'>;

export type SusProfessionalSettings = {
  id: string;
  clinicId: string;
  profileId: string;
  cns: string;
  cbo: string;
  team: string | null;
  updatedAt: string | null;
};

export type SusProfessionalInput = Pick<SusProfessionalSettings, 'cns' | 'cbo' | 'team'>;

export type PatientSusProfile = {
  patientId: string;
  clinicId: string;
  cns: string | null;
  sexo: 'M' | 'F' | null;
  municipioResidencia: string | null;
  racaCor: string | null;
  etnia: string | null;
  nacionalidade: string | null;
  cep: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  updatedAt: string | null;
};

export type PatientSusProfileInput = Omit<PatientSusProfile, 'patientId' | 'clinicId' | 'updatedAt'>;

export type SusProcedure = {
  id: string;
  clinicId: string;
  code: string;
  name: string;
  defaultQuantity: number;
  defaultCarater: string | null;
  defaultServico: string | null;
  defaultClassificacao: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SusProcedureInput = Pick<SusProcedure, 'code' | 'name' | 'defaultQuantity' | 'defaultCarater' | 'defaultServico' | 'defaultClassificacao' | 'active'>;

export type SusBpaRecordStatus = 'rascunho' | 'exportado' | 'cancelado';

export type SusBpaRecord = {
  id: string;
  clinicId: string;
  patientId: string;
  professionalId: string;
  procedureId: string | null;
  attendanceDate: string;
  procedureCode: string;
  procedureName: string;
  quantity: number;
  cid: string | null;
  caraterAtendimento: string | null;
  numeroAutorizacao: string | null;
  servico: string | null;
  classificacao: string | null;
  status: SusBpaRecordStatus;
  exportId: string | null;
  exportedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SusBpaRecordInput = {
  patientId: string;
  professionalId: string;
  procedureId: string | null;
  attendanceDate: string;
  procedureCode: string;
  procedureName: string;
  quantity: number;
  cid: string | null;
  caraterAtendimento: string | null;
  numeroAutorizacao: string | null;
  servico: string | null;
  classificacao: string | null;
};

export type SusBpaExport = {
  id: string;
  clinicId: string;
  competence: string;
  version: number;
  fileName: string;
  recordCount: number;
  sheetCount: number;
  control: string;
  createdAt: string;
};

export type SusBpaExportContent = {
  id: string;
  fileName: string;
  content: string;
};

export type SusBpaIssue = {
  recordId?: string;
  patientName?: string;
  field: string;
  message: string;
};

export type SusBpaExportPatient = {
  id: string;
  nome: string;
  nascimento?: string | null;
  cpf?: string | null;
  telefone?: string | null;
  email?: string | null;
  addressLine?: string | null;
  anonimizado?: boolean | null;
};

export type SusBpaExportInput = {
  competence: string;
  settings: ClinicSusSettings | null;
  records: SusBpaRecord[];
  patients: SusBpaExportPatient[];
  patientSusProfiles: PatientSusProfile[];
  professionals: SusProfessionalSettings[];
};

export type SusBpaExportBuild = {
  issues: SusBpaIssue[];
  file: BpaFileResult | null;
};

type ClinicSusSettingsRow = {
  clinic_id: string;
  cnes: string;
  responsible_name: string;
  responsible_acronym: string;
  responsible_document: string;
  destination_name: string;
  destination_indicator: 'M' | 'E';
  system_version: string;
  updated_at: string | null;
};

type SusProfessionalRow = {
  id: string;
  clinic_id: string;
  profile_id: string;
  cns: string;
  cbo: string;
  team: string | null;
  updated_at: string | null;
};

type PatientSusProfileRow = {
  patient_id: string;
  clinic_id: string;
  cns: string | null;
  sexo: 'M' | 'F' | null;
  municipio_residencia: string | null;
  raca_cor: string | null;
  etnia: string | null;
  nacionalidade: string | null;
  cep: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  updated_at: string | null;
};

type SusProcedureRow = {
  id: string;
  clinic_id: string;
  code: string;
  name: string;
  default_quantity: number;
  default_carater: string | null;
  default_servico: string | null;
  default_classificacao: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

type SusBpaRecordRow = {
  id: string;
  clinic_id: string;
  patient_id: string;
  professional_id: string;
  procedure_id: string | null;
  attendance_date: string;
  procedure_code: string;
  procedure_name: string;
  quantity: number;
  cid: string | null;
  carater_atendimento: string | null;
  numero_autorizacao: string | null;
  servico: string | null;
  classificacao: string | null;
  status: SusBpaRecordStatus;
  export_id: string | null;
  exported_at: string | null;
  created_at: string;
  updated_at: string;
};

type SusBpaExportRow = {
  id: string;
  clinic_id: string;
  competence: string;
  version: number;
  file_name: string;
  record_count: number;
  sheet_count: number;
  control: string;
  created_at: string;
};

const SETTINGS_COLUMNS = 'clinic_id,cnes,responsible_name,responsible_acronym,responsible_document,destination_name,destination_indicator,system_version,updated_at';
const PROFESSIONAL_COLUMNS = 'id,clinic_id,profile_id,cns,cbo,team,updated_at';
const PATIENT_SUS_COLUMNS = 'patient_id,clinic_id,cns,sexo,municipio_residencia,raca_cor,etnia,nacionalidade,cep,numero,complemento,bairro,updated_at';
const PROCEDURE_COLUMNS = 'id,clinic_id,code,name,default_quantity,default_carater,default_servico,default_classificacao,active,created_at,updated_at';
const RECORD_COLUMNS = 'id,clinic_id,patient_id,professional_id,procedure_id,attendance_date,procedure_code,procedure_name,quantity,cid,carater_atendimento,numero_autorizacao,servico,classificacao,status,export_id,exported_at,created_at,updated_at';
const EXPORT_COLUMNS = 'id,clinic_id,competence,version,file_name,record_count,sheet_count,control,created_at';

// ------------------------------- mappers ----------------------------------

export function mapClinicSusSettings(row: ClinicSusSettingsRow): ClinicSusSettings {
  return {
    clinicId: row.clinic_id,
    cnes: row.cnes,
    responsibleName: row.responsible_name,
    responsibleAcronym: row.responsible_acronym,
    responsibleDocument: row.responsible_document,
    destinationName: row.destination_name,
    destinationIndicator: row.destination_indicator,
    systemVersion: row.system_version,
    updatedAt: row.updated_at ?? null,
  };
}

export function mapSusProfessional(row: SusProfessionalRow): SusProfessionalSettings {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    profileId: row.profile_id,
    cns: row.cns,
    cbo: row.cbo,
    team: row.team,
    updatedAt: row.updated_at ?? null,
  };
}

export function mapPatientSusProfile(row: PatientSusProfileRow): PatientSusProfile {
  return {
    patientId: row.patient_id,
    clinicId: row.clinic_id,
    cns: row.cns,
    sexo: row.sexo,
    municipioResidencia: row.municipio_residencia,
    racaCor: row.raca_cor,
    etnia: row.etnia,
    nacionalidade: row.nacionalidade,
    cep: row.cep,
    numero: row.numero,
    complemento: row.complemento,
    bairro: row.bairro,
    updatedAt: row.updated_at ?? null,
  };
}

export function mapSusProcedure(row: SusProcedureRow): SusProcedure {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    code: row.code,
    name: row.name,
    defaultQuantity: row.default_quantity,
    defaultCarater: row.default_carater,
    defaultServico: row.default_servico,
    defaultClassificacao: row.default_classificacao,
    active: row.active,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSusBpaRecord(row: SusBpaRecordRow): SusBpaRecord {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    patientId: row.patient_id,
    professionalId: row.professional_id,
    procedureId: row.procedure_id,
    attendanceDate: row.attendance_date,
    procedureCode: row.procedure_code,
    procedureName: row.procedure_name,
    quantity: row.quantity,
    cid: row.cid,
    caraterAtendimento: row.carater_atendimento,
    numeroAutorizacao: row.numero_autorizacao,
    servico: row.servico,
    classificacao: row.classificacao,
    status: row.status,
    exportId: row.export_id,
    exportedAt: row.exported_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapSusBpaExport(row: SusBpaExportRow): SusBpaExport {
  return {
    id: row.id,
    clinicId: row.clinic_id,
    competence: row.competence,
    version: row.version,
    fileName: row.file_name,
    recordCount: row.record_count,
    sheetCount: row.sheet_count,
    control: row.control,
    createdAt: row.created_at,
  };
}

// --------------------------- normalizacao pura -----------------------------

export function onlySusDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function isLatin1BpaText(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code > 255) return false;
  }
  return true;
}

function trimText(value: unknown): string {
  return String(value ?? '').trim().normalize('NFC');
}

function requiredLatin(value: unknown, maxLength: number, emptyMessage: string, label: string): string {
  const text = trimText(value);
  if (!text) throw new Error(emptyMessage);
  if (text.length > maxLength) throw new Error(label + ' deve ter no máximo ' + maxLength + ' caracteres.');
  if (!isLatin1BpaText(text)) throw new Error(label + ' contém caractere que o BPA não aceita.');
  return text;
}

function optionalDigits(value: unknown, length: number, label: string): string | null {
  const raw = trimText(value);
  if (!raw) return null;
  const digits = onlySusDigits(raw);
  if (!new RegExp('^[0-9]{' + length + '}$').test(digits) || !/^[0-9.\-\s]+$/.test(raw)) {
    throw new Error(label + ' deve ter ' + length + ' dígitos.');
  }
  return digits;
}

export function isValidCpfSus(value: string): boolean {
  const digits = onlySusDigits(value);
  if (!/^[0-9]{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const checkDigit = (length: number): number => {
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(digits[index]) * (length + 1 - index);
    }
    const remainder = (sum * 10) % 11;
    return remainder === 10 ? 0 : remainder;
  };
  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10]);
}

export function isValidCnsSus(value: string): boolean {
  const digits = onlySusDigits(value);
  if (!/^[0-9]{15}$/.test(digits) || /^(\d)\1{14}$/.test(digits)) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    sum += Number(digits[index]) * (15 - index);
  }
  return sum % 11 === 0;
}

export function normalizeIbgeMunicipality(value: unknown): string | null {
  const raw = trimText(value);
  if (!raw) return null;
  if (!/^[0-9\s]+$/.test(raw)) throw new Error('Município IBGE deve conter somente números.');
  let digits = onlySusDigits(raw);
  if (digits.length === 6) return digits;
  if (digits.length === 7) {
    const base = digits.slice(0, 6);
    const digitSum = (numberValue: number) => Math.floor(numberValue / 10) + (numberValue % 10);
    let sum = 0;
    for (let index = 0; index < 6; index += 1) {
      const digit = Number(base[index]);
      sum += index % 2 === 0 ? digit : digitSum(digit * 2);
    }
    if ((10 - (sum % 10)) % 10 === Number(digits[6])) return base;
  }
  throw new Error('Município IBGE inválido: informe os 6 dígitos do código IBGE.');
}

function normalizeSusSex(value: unknown): 'M' | 'F' | null {
  const raw = trimText(value).toUpperCase();
  if (!raw) return null;
  if (raw === 'M' || raw === 'MASCULINO') return 'M';
  if (raw === 'F' || raw === 'FEMININO') return 'F';
  throw new Error('Sexo do paciente deve ser M ou F.');
}

function normalizeSusRace(value: unknown): string | null {
  const raw = trimText(value);
  if (!raw) return null;
  if (/^[0-9]{1,2}$/.test(raw)) {
    const padded = raw.padStart(2, '0');
    if (['01', '02', '03', '04', '05'].includes(padded)) return padded;
  }
  const label = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const map: Record<string, string> = { BRANCA: '01', PRETA: '02', PARDA: '03', AMARELA: '04', INDIGENA: '05' };
  if (map[label]) return map[label];
  throw new Error('Raça/cor inválida: use 01 Branca, 02 Preta, 03 Parda, 04 Amarela ou 05 Indígena.');
}

export function normalizeClinicSusSettingsInput(input: ClinicSusSettingsInput): ClinicSusSettingsInput {
  const cnes = onlySusDigits(input.cnes);
  if (!/^[0-9]{7}$/.test(cnes)) throw new Error('CNES da clínica deve ter 7 dígitos.');
  const responsibleName = requiredLatin(input.responsibleName, 30, 'Informe o órgão responsável pela remessa.', 'Órgão responsável');
  const responsibleAcronym = trimText(input.responsibleAcronym).toUpperCase();
  if (!responsibleAcronym) throw new Error('Informe a sigla do responsável.');
  if (responsibleAcronym.length > 6) throw new Error('Sigla do responsável deve ter no máximo 6 caracteres.');
  if (!isLatin1BpaText(responsibleAcronym)) throw new Error('Sigla do responsável contém caractere que o BPA não aceita.');
  const responsibleDocument = onlySusDigits(input.responsibleDocument);
  if (!/^[0-9]{11}$/.test(responsibleDocument) && !/^[0-9]{14}$/.test(responsibleDocument)) {
    throw new Error('CPF ou CNPJ do responsável deve ter 11 ou 14 dígitos.');
  }
  const destinationName = requiredLatin(input.destinationName, 40, 'Informe o órgão de destino da remessa.', 'Órgão de destino');
  const destinationIndicator = trimText(input.destinationIndicator).toUpperCase();
  if (destinationIndicator !== 'M' && destinationIndicator !== 'E') throw new Error('Gestão do destino deve ser Municipal (M) ou Estadual (E).');
  const systemVersion = trimText(input.systemVersion || 'MEDICSPRO');
  if (!/^[A-Za-z0-9]{1,10}$/.test(systemVersion)) throw new Error('Versão do sistema deve ter de 1 a 10 letras ou números.');
  return {
    cnes,
    responsibleName,
    responsibleAcronym,
    responsibleDocument,
    destinationName,
    destinationIndicator: destinationIndicator as 'M' | 'E',
    systemVersion,
  };
}

export function normalizeSusProfessionalInput(input: SusProfessionalInput): SusProfessionalInput {
  const cns = onlySusDigits(input.cns);
  if (!isValidCnsSus(cns)) throw new Error('CNS do profissional inválido: confira os 15 dígitos e o dígito verificador.');
  const cbo = onlySusDigits(input.cbo);
  if (!/^[0-9]{6}$/.test(cbo)) throw new Error('CBO do profissional deve ter 6 dígitos.');
  const rawTeam = trimText(input.team);
  let team: string | null = null;
  if (rawTeam) {
    const digits = onlySusDigits(rawTeam);
    if (!/^[0-9]{10}$/.test(digits) || !/^[0-9.\-\s]+$/.test(rawTeam)) throw new Error('INE da equipe deve ter 10 dígitos ou ficar vazio.');
    team = digits;
  }
  return { cns, cbo, team };
}

export function normalizePatientSusProfileInput(input: PatientSusProfileInput): PatientSusProfileInput {
  const rawCns = trimText(input.cns);
  let cns: string | null = null;
  if (rawCns) {
    const normalized = normalizeCns(rawCns);
    if (!normalized || !isValidCnsSus(normalized)) throw new Error('CNS do paciente inválido: confira os 15 dígitos e o dígito verificador.');
    cns = normalized;
  }
  const sexo = normalizeSusSex(input.sexo);
  const municipioResidencia = input.municipioResidencia ? normalizeIbgeMunicipality(input.municipioResidencia) : null;
  const racaCor = normalizeSusRace(input.racaCor);
  const etnia = optionalDigits(input.etnia, 4, 'Etnia');
  const nacionalidade = optionalDigits(input.nacionalidade, 3, 'Nacionalidade');
  const cep = optionalDigits(input.cep, 8, 'CEP');
  const numeroRaw = trimText(input.numero);
  const complementoRaw = trimText(input.complemento);
  const bairroRaw = trimText(input.bairro);
  if (numeroRaw.length > 5) throw new Error('Número do endereço deve ter no máximo 5 caracteres.');
  if (complementoRaw.length > 10) throw new Error('Complemento deve ter no máximo 10 caracteres.');
  if (bairroRaw.length > 30) throw new Error('Bairro deve ter no máximo 30 caracteres.');
  for (const [label, value] of [['Número', numeroRaw], ['Complemento', complementoRaw], ['Bairro', bairroRaw]] as const) {
    if (value && !isLatin1BpaText(value)) throw new Error(label + ' contém caractere que o BPA não aceita.');
  }
  return {
    cns,
    sexo,
    municipioResidencia,
    racaCor,
    etnia,
    nacionalidade,
    cep,
    numero: numeroRaw || null,
    complemento: complementoRaw || null,
    bairro: bairroRaw || null,
  };
}

export function normalizeSusProcedureCode(value: unknown): string {
  const raw = trimText(value);
  if (!raw) throw new Error('Informe o código SIGTAP do procedimento.');
  if (!/^[0-9.\-\s]+$/.test(raw)) throw new Error('Código SIGTAP deve conter somente números.');
  const digits = onlySusDigits(raw);
  if (!digits || digits.length > 10) throw new Error('Código SIGTAP deve ter até 10 dígitos.');
  return digits.padStart(10, '0');
}

export function normalizeSusProcedureInput(input: SusProcedureInput): SusProcedureInput {
  const code = normalizeSusProcedureCode(input.code);
  const name = trimText(input.name);
  if (!name) throw new Error('Informe o nome do procedimento.');
  if (name.length > 120) throw new Error('Nome do procedimento deve ter no máximo 120 caracteres.');
  if (!isLatin1BpaText(name)) throw new Error('Nome do procedimento contém caractere que o BPA não aceita.');
  const defaultQuantity = Number(input.defaultQuantity);
  if (!Number.isInteger(defaultQuantity) || defaultQuantity < 1 || defaultQuantity > 999999) {
    throw new Error('Quantidade padrão deve ser um número inteiro entre 1 e 999999.');
  }
  return {
    code,
    name,
    defaultQuantity,
    defaultCarater: optionalDigits(input.defaultCarater, 2, 'Caráter do atendimento'),
    defaultServico: optionalDigits(input.defaultServico, 3, 'Serviço'),
    defaultClassificacao: optionalDigits(input.defaultClassificacao, 3, 'Classificação'),
    active: Boolean(input.active),
  };
}

function normalizeDateInput(value: unknown): string {
  const raw = trimText(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) throw new Error('Data do atendimento inválida.');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) {
    throw new Error('Data do atendimento inválida.');
  }
  return raw;
}

export function normalizeSusBpaRecordInput(input: SusBpaRecordInput): SusBpaRecordInput {
  if (!trimText(input.patientId)) throw new Error('Selecione o paciente.');
  if (!trimText(input.professionalId)) throw new Error('Selecione o profissional.');
  const attendanceDate = normalizeDateInput(input.attendanceDate);
  const procedureCode = normalizeSusProcedureCode(input.procedureCode);
  const procedureName = trimText(input.procedureName);
  if (!procedureName) throw new Error('Informe o procedimento.');
  if (procedureName.length > 120) throw new Error('Nome do procedimento deve ter no máximo 120 caracteres.');
  if (!isLatin1BpaText(procedureName)) throw new Error('Nome do procedimento contém caractere que o BPA não aceita.');
  const quantity = Number(input.quantity);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999999) {
    throw new Error('Quantidade deve ser um número inteiro entre 1 e 999999.');
  }
  const rawCid = trimText(input.cid).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (trimText(input.cid) && !/^[A-Z0-9]{3,4}$/.test(rawCid)) throw new Error('CID deve ter 3 ou 4 letras/números (ex.: M54).');
  const numeroAutorizacao = trimText(input.numeroAutorizacao);
  if (numeroAutorizacao.length > 13) throw new Error('Número de autorização deve ter no máximo 13 caracteres.');
  if (numeroAutorizacao && !isLatin1BpaText(numeroAutorizacao)) throw new Error('Número de autorização contém caractere que o BPA não aceita.');
  return {
    patientId: trimText(input.patientId),
    professionalId: trimText(input.professionalId),
    procedureId: input.procedureId ? trimText(input.procedureId) : null,
    attendanceDate,
    procedureCode,
    procedureName,
    quantity,
    cid: rawCid || null,
    caraterAtendimento: optionalDigits(input.caraterAtendimento, 2, 'Caráter do atendimento'),
    numeroAutorizacao: numeroAutorizacao || null,
    servico: optionalDigits(input.servico, 3, 'Serviço'),
    classificacao: optionalDigits(input.classificacao, 3, 'Classificação'),
  };
}

export function competenceFromMonth(monthValue: string): string {
  const raw = trimText(monthValue);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) throw new Error('Competência inválida: use o formato AAAA-MM.');
  return raw.replace('-', '');
}

export function competenceRange(competence: string): { startDate: string; endDateExclusive: string; year: number; month: number } {
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(competence)) throw new Error('Competência inválida.');
  const year = Number(competence.slice(0, 4));
  const month = Number(competence.slice(4));
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    startDate: year + '-' + String(month).padStart(2, '0') + '-01',
    endDateExclusive: nextYear + '-' + String(nextMonth).padStart(2, '0') + '-01',
    year,
    month,
  };
}

function sanitizeOptionalLatin(value: unknown, maxLength: number): string | null {
  const text = trimText(value);
  if (!text || !isLatin1BpaText(text)) return null;
  return text.slice(0, maxLength);
}

function normalizeBpaPhone(value: unknown): string | null {
  const raw = trimText(value);
  if (!raw || !/^[0-9\s().+\-]+$/.test(raw)) return null;
  let digits = onlySusDigits(raw);
  if (/^55[0-9]{10,11}$/.test(digits)) digits = digits.slice(2);
  return digits.length > 0 && digits.length <= 11 ? digits : null;
}

/**
 * Valida a competencia inteira e monta o BPA-I usando o serializador portado.
 * Retorna todas as pendencias por registro para a tela corrigir antes de exportar.
 */
export function buildBpaExport(input: SusBpaExportInput): SusBpaExportBuild {
  const issues: SusBpaIssue[] = [];
  let year = 0;
  let month = 0;
  try {
    const range = competenceRange(input.competence);
    year = range.year;
    month = range.month;
  } catch (error) {
    issues.push({ field: 'competence', message: error instanceof Error ? error.message : 'Competência inválida.' });
  }

  let clinicSettings: ClinicSusSettingsInput | null = null;
  let settings: BpaSettings | null = null;
  if (!input.settings) {
    issues.push({ field: 'settings', message: 'Configure os dados da clínica (CNES, órgão responsável, destino e versão) antes de exportar.' });
  } else {
    try {
      const normalized = normalizeClinicSusSettingsInput(input.settings);
      clinicSettings = normalized;
      settings = {
        responsibleName: normalized.responsibleName,
        responsibleAcronym: normalized.responsibleAcronym,
        responsibleDocument: normalized.responsibleDocument,
        destinationName: normalized.destinationName,
        destinationIndicator: normalized.destinationIndicator,
        systemVersion: normalized.systemVersion,
      };
    } catch (error) {
      issues.push({ field: 'settings', message: error instanceof Error ? error.message : 'Dados da clínica inválidos.' });
    }
  }

  const drafts = input.records.filter((record) => record.status === 'rascunho');
  if (!drafts.length) {
    issues.push({ field: 'records', message: 'Não há registros em rascunho nesta competência para exportar.' });
  }

  const patientById = new Map(input.patients.map((patient) => [patient.id, patient]));
  const patientSusById = new Map(input.patientSusProfiles.map((profile) => [profile.patientId, profile]));
  const professionalById = new Map(input.professionals.map((professional) => [professional.profileId, professional]));
  const seenKeys = new Map<string, SusBpaRecord[]>();

  const items: BpaFileItem[] = [];
  for (const [index, record] of drafts.entries()) {
    const patient = patientById.get(record.patientId);
    const patientSus = patientSusById.get(record.patientId);
    const professional = professionalById.get(record.professionalId);
    const patientLabel = patient?.nome ?? 'Paciente não encontrado';
    const recordIssues: SusBpaIssue[] = [];
    const addIssue = (field: string, message: string) => {
      recordIssues.push({ recordId: record.id, patientName: patientLabel, field, message });
    };

    const duplicateKey = [record.patientId, record.professionalId, record.procedureCode, record.attendanceDate].join('|');
    const duplicates = seenKeys.get(duplicateKey) ?? [];
    duplicates.push(record);
    seenKeys.set(duplicateKey, duplicates);

    if (!patient) addIssue('patient', 'Paciente do registro não está disponível no cadastro da clínica.');
    if (patient?.anonimizado) addIssue('patient', 'Paciente anonimizado não pode ser faturado no BPA.');
    if (!professional) addIssue('professional', 'Profissional sem cadastro SUS (CNS/CBO) nesta clínica.');

    let cnsPaciente: string | null = null;
    let cpfPaciente: string | null = null;
    if (patientSus?.cns) {
      if (isValidCnsSus(patientSus.cns)) cnsPaciente = patientSus.cns;
      else addIssue('patientCns', 'CNS do paciente inválido.');
    }
    if (!cnsPaciente && patient) {
      const rawCpf = onlySusDigits(patient.cpf);
      if (rawCpf && isValidCpfSus(rawCpf)) cpfPaciente = rawCpf;
      else addIssue('patientDocument', 'Paciente sem CNS válido e sem CPF válido para o BPA.');
    }
    if (patient && !patient.nascimento) addIssue('birthDate', 'Data de nascimento do paciente não cadastrada.');
    if (patient?.nascimento) {
      try {
        const age = calculateAge(patient.nascimento, record.attendanceDate);
        if (age > 999) addIssue('birthDate', 'Idade do paciente excede o limite do BPA.');
      } catch {
        addIssue('birthDate', 'Data de nascimento do paciente inválida para a data do atendimento.');
      }
    }
    if (!patientSus?.sexo) addIssue('sexo', 'Sexo do paciente não informado nos dados SUS (M ou F).');
    if (!patientSus?.municipioResidencia) addIssue('municipio', 'Município IBGE do paciente não informado nos dados SUS.');

    if (professional) {
      if (!isValidCnsSus(professional.cns)) addIssue('professionalCns', 'CNS do profissional inválido.');
      if (!/^[0-9]{6}$/.test(professional.cbo)) addIssue('professionalCbo', 'CBO do profissional inválido.');
      if (professional.team && !/^[0-9]{10}$/.test(professional.team)) addIssue('professionalTeam', 'INE da equipe do profissional deve ter 10 dígitos.');
    }

    const values: BpaRecordValues = {
      data_atendimento: record.attendanceDate,
      data_nascimento: patient?.nascimento ?? null,
      cns: cnsPaciente,
      cpf: cnsPaciente ? null : cpfPaciente,
      codigo_procedimento: record.procedureCode,
      sexo: patientSus?.sexo ?? null,
      municipio_residencia: patientSus?.municipioResidencia ?? null,
      cid: record.cid,
      quantidade: String(record.quantity),
      carater_atendimento: record.caraterAtendimento,
      numero_autorizacao: record.numeroAutorizacao,
      nome: patient?.nome ?? null,
      raca_cor: patientSus?.racaCor ?? null,
      etnia: patientSus?.etnia ?? null,
      nacionalidade: patientSus?.nacionalidade ?? null,
      servico: record.servico,
      classificacao: record.classificacao,
      cnpj: null,
      cep: patientSus?.cep ?? null,
      codigo_logradouro: null,
      endereco: sanitizeOptionalLatin(patient?.addressLine, 30),
      complemento: sanitizeOptionalLatin(patientSus?.complemento, 10),
      numero: sanitizeOptionalLatin(patientSus?.numero, 5),
      bairro: sanitizeOptionalLatin(patientSus?.bairro, 30),
      telefone: normalizeBpaPhone(patient?.telefone),
      email: sanitizeOptionalLatin(patient?.email, 40),
      situacao_rua: null,
    };

    if (!recordIssues.length && settings && clinicSettings && professional) {
      try {
        serializeBpaIRecord({
          cnes: clinicSettings.cnes,
          competenceYear: year,
          competenceMonth: month,
          cnsProfessional: professional.cns,
          cbo: professional.cbo,
          team: professional.team ?? '',
        }, {
          id: record.id,
          sourceRow: index + 2,
          sheetNumber: 1,
          sequence: 1,
          values,
        });
      } catch (error) {
        if (error instanceof BpaSerializationError) addIssue('record', error.message);
        else addIssue('record', 'Registro inválido para o BPA.');
      }
    }

    issues.push(...recordIssues);
    if (settings && clinicSettings && professional) {
      items.push({
        professional: {
          key: record.professionalId,
          cns: professional.cns,
          cbo: professional.cbo,
          cnes: clinicSettings.cnes,
          team: professional.team ?? '',
        },
        record: { id: record.id, sourceRow: index + 2, values },
      });
    }
  }

  for (const duplicateGroup of seenKeys.values()) {
    if (duplicateGroup.length < 2) continue;
    for (const record of duplicateGroup) {
      issues.push({
        recordId: record.id,
        field: 'duplicate',
        message: 'Já existe outro registro para o mesmo paciente, profissional, procedimento e data. Ajuste a quantidade em vez de duplicar.',
      });
    }
  }

  if (issues.length > 0 || !settings || !clinicSettings || !items.length) {
    return { issues, file: null };
  }

  try {
    const file = serializeMultipleProfessionalFile({
      competenceYear: year,
      competenceMonth: month,
      items,
      settings,
    });
    return { issues: [], file };
  } catch (error) {
    return {
      issues: [{ field: 'file', message: error instanceof BpaSerializationError ? error.message : 'Não foi possível gerar o arquivo BPA.' }],
      file: null,
    };
  }
}

// ------------------------------ acesso a dados -----------------------------

export async function loadClinicSusSettings(): Promise<ClinicSusSettings | null> {
  const { data, error } = await supabase.from('clinic_sus_settings').select(SETTINGS_COLUMNS).limit(1).maybeSingle();
  if (error) throw error;
  return data ? mapClinicSusSettings(data as unknown as ClinicSusSettingsRow) : null;
}

export async function saveClinicSusSettings(clinicId: string, input: ClinicSusSettingsInput): Promise<ClinicSusSettings> {
  const normalized = normalizeClinicSusSettingsInput(input);
  const { data, error } = await supabase.from('clinic_sus_settings').upsert({
    clinic_id: clinicId,
    cnes: normalized.cnes,
    responsible_name: normalized.responsibleName,
    responsible_acronym: normalized.responsibleAcronym,
    responsible_document: normalized.responsibleDocument,
    destination_name: normalized.destinationName,
    destination_indicator: normalized.destinationIndicator,
    system_version: normalized.systemVersion,
  }, { onConflict: 'clinic_id' }).select(SETTINGS_COLUMNS).single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar os dados SUS da clínica.');
  return mapClinicSusSettings(data as unknown as ClinicSusSettingsRow);
}

export async function loadSusProfessionals(): Promise<SusProfessionalSettings[]> {
  const { data, error } = await supabase.from('clinic_sus_professionals').select(PROFESSIONAL_COLUMNS).order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as SusProfessionalRow[]).map(mapSusProfessional);
}

export async function saveSusProfessional(clinicId: string, profileId: string, input: SusProfessionalInput): Promise<SusProfessionalSettings> {
  const normalized = normalizeSusProfessionalInput(input);
  const { data, error } = await supabase.from('clinic_sus_professionals').upsert({
    clinic_id: clinicId,
    profile_id: profileId,
    cns: normalized.cns,
    cbo: normalized.cbo,
    team: normalized.team,
  }, { onConflict: 'clinic_id,profile_id' }).select(PROFESSIONAL_COLUMNS).single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar os dados SUS do profissional.');
  return mapSusProfessional(data as unknown as SusProfessionalRow);
}

export async function loadPatientSusProfiles(): Promise<PatientSusProfile[]> {
  const { data, error } = await supabase.from('patient_sus_profiles').select(PATIENT_SUS_COLUMNS).order('created_at', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as PatientSusProfileRow[]).map(mapPatientSusProfile);
}

export async function savePatientSusProfile(clinicId: string, patientId: string, input: PatientSusProfileInput): Promise<PatientSusProfile> {
  const normalized = normalizePatientSusProfileInput(input);
  const { data, error } = await supabase.from('patient_sus_profiles').upsert({
    patient_id: patientId,
    clinic_id: clinicId,
    cns: normalized.cns,
    sexo: normalized.sexo,
    municipio_residencia: normalized.municipioResidencia,
    raca_cor: normalized.racaCor,
    etnia: normalized.etnia,
    nacionalidade: normalized.nacionalidade,
    cep: normalized.cep,
    numero: normalized.numero,
    complemento: normalized.complemento,
    bairro: normalized.bairro,
  }, { onConflict: 'patient_id' }).select(PATIENT_SUS_COLUMNS).single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar os dados SUS do paciente.');
  return mapPatientSusProfile(data as unknown as PatientSusProfileRow);
}

export async function loadSusProcedures(): Promise<SusProcedure[]> {
  const { data, error } = await supabase.from('clinic_sus_procedures').select(PROCEDURE_COLUMNS).order('name', { ascending: true });
  if (error) throw error;
  return ((data ?? []) as unknown as SusProcedureRow[]).map(mapSusProcedure);
}

export async function saveSusProcedure(clinicId: string, input: SusProcedureInput, id?: string | null): Promise<SusProcedure> {
  const normalized = normalizeSusProcedureInput(input);
  const payload = {
    clinic_id: clinicId,
    code: normalized.code,
    name: normalized.name,
    default_quantity: normalized.defaultQuantity,
    default_carater: normalized.defaultCarater,
    default_servico: normalized.defaultServico,
    default_classificacao: normalized.defaultClassificacao,
    active: normalized.active,
  };
  const query = id
    ? supabase.from('clinic_sus_procedures').update(payload).eq('id', id)
    : supabase.from('clinic_sus_procedures').insert(payload);
  const { data, error } = await query.select(PROCEDURE_COLUMNS).single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar o procedimento SUS.');
  return mapSusProcedure(data as unknown as SusProcedureRow);
}

export async function loadSusBpaRecordsForCompetence(competence: string): Promise<SusBpaRecord[]> {
  const range = competenceRange(competence);
  const { data, error } = await supabase
    .from('sus_bpa_records')
    .select(RECORD_COLUMNS)
    .gte('attendance_date', range.startDate)
    .lt('attendance_date', range.endDateExclusive)
    .order('attendance_date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as SusBpaRecordRow[]).map(mapSusBpaRecord);
}

export async function saveSusBpaRecord(clinicId: string, input: SusBpaRecordInput, id?: string | null): Promise<SusBpaRecord> {
  const normalized = normalizeSusBpaRecordInput(input);
  const payload = {
    clinic_id: clinicId,
    patient_id: normalized.patientId,
    professional_id: normalized.professionalId,
    procedure_id: normalized.procedureId,
    attendance_date: normalized.attendanceDate,
    procedure_code: normalized.procedureCode,
    procedure_name: normalized.procedureName,
    quantity: normalized.quantity,
    cid: normalized.cid,
    carater_atendimento: normalized.caraterAtendimento,
    numero_autorizacao: normalized.numeroAutorizacao,
    servico: normalized.servico,
    classificacao: normalized.classificacao,
  };
  const query = id
    ? supabase.from('sus_bpa_records').update(payload).eq('id', id)
    : supabase.from('sus_bpa_records').insert(payload);
  const { data, error } = await query.select(RECORD_COLUMNS).single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar o registro BPA.');
  return mapSusBpaRecord(data as unknown as SusBpaRecordRow);
}

export async function deleteSusBpaRecord(id: string): Promise<void> {
  const { error } = await supabase.from('sus_bpa_records').delete().eq('id', id);
  if (error) throw error;
}

export async function loadSusBpaExports(): Promise<SusBpaExport[]> {
  const { data, error } = await supabase.from('sus_bpa_exports').select(EXPORT_COLUMNS).order('created_at', { ascending: false }).limit(50);
  if (error) throw error;
  return ((data ?? []) as unknown as SusBpaExportRow[]).map(mapSusBpaExport);
}

export async function loadSusBpaExportContent(id: string): Promise<SusBpaExportContent> {
  const { data, error } = await supabase.from('sus_bpa_exports').select('id,file_name,content').eq('id', id).single();
  if (error) throw error;
  const row = data as unknown as { id: string; file_name: string; content: string } | null;
  if (!row) throw new Error('Lote BPA não encontrado.');
  return { id: row.id, fileName: row.file_name, content: row.content };
}

export async function registerSusBpaExport(input: {
  competence: string;
  fileName: string;
  content: string;
  recordCount: number;
  sheetCount: number;
  control: string;
  recordIds: string[];
}): Promise<{ exportId: string; version: number }> {
  const { data, error } = await supabase.rpc('register_sus_bpa_export', {
    p_competence: input.competence,
    p_file_name: input.fileName,
    p_content: input.content,
    p_record_count: input.recordCount,
    p_sheet_count: input.sheetCount,
    p_control: input.control,
    p_record_ids: input.recordIds,
  });
  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as { export_id?: string; version?: number } | null;
  if (!row?.export_id) throw new Error('Não foi possível registrar o lote BPA exportado.');
  return { exportId: row.export_id, version: Number(row.version ?? 1) };
}

export function bpaFileBytes(content: string): Uint8Array {
  return encodeBpaText(content);
}
