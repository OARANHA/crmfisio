import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({ supabase: {} }));

import {
  BPA_RECORD_LENGTH,
  BPA_HEADER_LENGTH,
} from './bpaSerializer';
import {
  buildBpaExport,
  competenceFromMonth,
  competenceRange,
  isLatin1BpaText,
  isValidCnsSus,
  isValidCpfSus,
  normalizeClinicSusSettingsInput,
  normalizeIbgeMunicipality,
  normalizePatientSusProfileInput,
  normalizeSusBpaRecordInput,
  normalizeSusProcedureCode,
  normalizeSusProcedureInput,
  normalizeSusProfessionalInput,
  type ClinicSusSettings,
  type PatientSusProfile,
  type SusBpaRecord,
  type SusProfessionalSettings,
} from './susBilling';

const VALID_CNS_PROF = '700000000000005';
const VALID_CNS_PATIENT = '710000000000002';
const VALID_CPF = '52998224725';

const SETTINGS: ClinicSusSettings = {
  clinicId: 'clinic-a',
  cnes: '1234567',
  responsibleName: 'Dra. Helena Vilar',
  responsibleAcronym: 'HVL',
  responsibleDocument: '12345678909',
  destinationName: 'Secretaria Municipal de Saude',
  destinationIndicator: 'M',
  systemVersion: 'MEDICSPRO',
  updatedAt: null,
};

const PROFESSIONAL: SusProfessionalSettings = {
  id: 'sus-prof-1',
  clinicId: 'clinic-a',
  profileId: 'prof-1',
  cns: VALID_CNS_PROF,
  cbo: '225125',
  team: '0000000001',
  updatedAt: null,
};

const PATIENT = {
  id: 'patient-1',
  nome: 'Maria da Silva',
  nascimento: '1985-04-20',
  cpf: null,
  telefone: '(11) 99999-8888',
  email: 'maria@example.com',
  addressLine: 'Rua das Flores, 100',
  anonimizado: false,
};

const PATIENT_SUS: PatientSusProfile = {
  patientId: 'patient-1',
  clinicId: 'clinic-a',
  cns: VALID_CNS_PATIENT,
  sexo: 'F',
  municipioResidencia: '355030',
  racaCor: '01',
  etnia: null,
  nacionalidade: '010',
  cep: '01001000',
  numero: '100',
  complemento: null,
  bairro: 'Centro',
  updatedAt: null,
};

const RECORD: SusBpaRecord = {
  id: 'record-1',
  clinicId: 'clinic-a',
  patientId: 'patient-1',
  professionalId: 'prof-1',
  procedureId: 'proc-1',
  attendanceDate: '2026-12-10',
  procedureCode: '0301010002',
  procedureName: 'Consulta de fisioterapia',
  quantity: 1,
  cid: 'M54',
  caraterAtendimento: '01',
  numeroAutorizacao: null,
  servico: '128',
  classificacao: '001',
  status: 'rascunho',
  exportId: null,
  exportedAt: null,
  createdAt: '2026-12-10T12:00:00Z',
  updatedAt: '2026-12-10T12:00:00Z',
};

describe('susBilling: validadores', () => {
  it('valida CNS e CPF com dígito verificador', () => {
    expect(isValidCnsSus(VALID_CNS_PROF)).toBe(true);
    expect(isValidCnsSus(VALID_CNS_PATIENT)).toBe(true);
    expect(isValidCnsSus('700000000000001')).toBe(false);
    expect(isValidCnsSus('000000000000000')).toBe(false);
    expect(isValidCpfSus(VALID_CPF)).toBe(true);
    expect(isValidCpfSus('529.982.247-25')).toBe(true);
    expect(isValidCpfSus('52998224724')).toBe(false);
    expect(isValidCpfSus('11111111111')).toBe(false);
  });

  it('normaliza município IBGE de 6 ou 7 dígitos', () => {
    expect(normalizeIbgeMunicipality('355030')).toBe('355030');
    expect(normalizeIbgeMunicipality('3550308')).toBe('355030');
    expect(() => normalizeIbgeMunicipality('3550309')).toThrow('Município IBGE inválido');
    expect(() => normalizeIbgeMunicipality('abc')).toThrow('somente números');
  });

  it('normaliza configuração da clínica e recusa campos fora do contrato BPA', () => {
    const out = normalizeClinicSusSettingsInput({
      ...SETTINGS,
      cnes: '12345-67',
      responsibleDocument: '123.456.789-09',
      responsibleAcronym: 'hvl',
      destinationIndicator: 'm' as unknown as 'M',
    });
    expect(out).toMatchObject({ cnes: '1234567', responsibleDocument: '12345678909', responsibleAcronym: 'HVL', destinationIndicator: 'M' });
    expect(() => normalizeClinicSusSettingsInput({ ...SETTINGS, cnes: '123' })).toThrow('7 dígitos');
    expect(() => normalizeClinicSusSettingsInput({ ...SETTINGS, destinationIndicator: 'X' as unknown as 'M' })).toThrow('Municipal');
    expect(() => normalizeClinicSusSettingsInput({ ...SETTINGS, destinationName: 'Ω' })).toThrow('não aceita');
    expect(() => normalizeClinicSusSettingsInput({ ...SETTINGS, responsibleAcronym: 'ABCDEFG' })).toThrow('máximo 6');
  });

  it('normaliza profissional SUS com CNS válido e INE opcional', () => {
    expect(normalizeSusProfessionalInput({ cns: '700.000.000.000-005', cbo: '2251-25', team: '0000000001' }))
      .toEqual({ cns: VALID_CNS_PROF, cbo: '225125', team: '0000000001' });
    expect(normalizeSusProfessionalInput({ cns: VALID_CNS_PROF, cbo: '225125', team: '' }))
      .toEqual({ cns: VALID_CNS_PROF, cbo: '225125', team: null });
    expect(() => normalizeSusProfessionalInput({ cns: '700000000000001', cbo: '225125', team: null })).toThrow('CNS do profissional inválido');
    expect(() => normalizeSusProfessionalInput({ cns: VALID_CNS_PROF, cbo: '22512', team: null })).toThrow('6 dígitos');
    expect(() => normalizeSusProfessionalInput({ cns: VALID_CNS_PROF, cbo: '225125', team: '123' })).toThrow('10 dígitos');
  });

  it('normaliza dados SUS do paciente, inclusive rótulos de raça/cor e sexo', () => {
    const out = normalizePatientSusProfileInput({
      cns: '710 0000 0000 0002',
      sexo: 'F' as const,
      municipioResidencia: '3550308',
      racaCor: 'Branca',
      etnia: '',
      nacionalidade: '010',
      cep: '01001-000',
      numero: '100',
      complemento: '',
      bairro: 'Centro',
    });
    expect(out).toMatchObject({ cns: VALID_CNS_PATIENT, sexo: 'F', municipioResidencia: '355030', racaCor: '01', cep: '01001000', etnia: null, complemento: null });
    expect(() => normalizePatientSusProfileInput({ ...out, cns: '710000000000001' })).toThrow('CNS do paciente inválido');
    expect(() => normalizePatientSusProfileInput({ ...out, sexo: 'X' as unknown as 'F' })).toThrow('M ou F');
    expect(() => normalizePatientSusProfileInput({ ...out, racaCor: '99' })).toThrow('Raça/cor inválida');
    expect(() => normalizePatientSusProfileInput({ ...out, complemento: '12345678901' })).toThrow('máximo 10');
  });

  it('normaliza código e catálogo de procedimento SIGTAP', () => {
    expect(normalizeSusProcedureCode('301.010-002')).toBe('0301010002');
    expect(normalizeSusProcedureCode('0301010002')).toBe('0301010002');
    expect(() => normalizeSusProcedureCode('ABC')).toThrow('somente números');
    const proc = normalizeSusProcedureInput({ code: '301010002', name: 'Consulta de fisioterapia', defaultQuantity: 2, defaultCarater: '01', defaultServico: '128', defaultClassificacao: '001', active: true });
    expect(proc).toMatchObject({ code: '0301010002', defaultQuantity: 2, defaultCarater: '01' });
    expect(() => normalizeSusProcedureInput({ ...proc, defaultQuantity: 0 })).toThrow('Quantidade padrão');
  });

  it('normaliza registro BPA e competência', () => {
    const out = normalizeSusBpaRecordInput({
      ...RECORD,
      attendanceDate: '2026-12-10',
      cid: 'm54',
      caraterAtendimento: '01',
      servico: '128',
      classificacao: '001',
      numeroAutorizacao: '',
    });
    expect(out).toMatchObject({ cid: 'M54', procedureCode: '0301010002', caraterAtendimento: '01', numeroAutorizacao: null });
    expect(() => normalizeSusBpaRecordInput({ ...out, attendanceDate: '2026-02-30' })).toThrow('Data do atendimento inválida');
    expect(() => normalizeSusBpaRecordInput({ ...out, cid: 'MEDIUM' })).toThrow('CID');
    expect(competenceFromMonth('2026-12')).toBe('202612');
    expect(competenceRange('202612')).toEqual({ startDate: '2026-12-01', endDateExclusive: '2027-01-01', year: 2026, month: 12 });
    expect(competenceRange('202601')).toMatchObject({ startDate: '2026-01-01', endDateExclusive: '2026-02-01' });
    expect(() => competenceFromMonth('2026-13')).toThrow('Competência inválida');
    expect(isLatin1BpaText('Ação')).toBe(true);
    expect(isLatin1BpaText('Ω')).toBe(false);
  });
});

describe('susBilling: geração do arquivo BPA-I', () => {
  const baseInput = {
    competence: '202612',
    settings: SETTINGS,
    records: [RECORD],
    patients: [PATIENT],
    patientSusProfiles: [PATIENT_SUS],
    professionals: [PROFESSIONAL],
  };

  it('gera arquivo com cabeçalho 130, registro 350, CRLF e versão do sistema', () => {
    const out = buildBpaExport(baseInput);
    expect(out.issues).toEqual([]);
    expect(out.file).not.toBeNull();
    expect(out.file?.recordCount).toBe(1);
    expect(out.file?.sheetCount).toBe(1);
    expect(out.file?.fileName).toBe('BPA-202612.txt');
    expect(out.file?.control).toMatch(/^[0-9]{4}$/);
    const lines = out.file!.content.split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveLength(BPA_HEADER_LENGTH);
    expect(lines[1]).toHaveLength(BPA_RECORD_LENGTH);
    expect(lines[0]).toContain('01#BPA#202612');
    expect(lines[0]).toContain('Dra. Helena Vilar');
    expect(lines[0]).toContain('MEDICSPRO');
    expect(lines[1]).toContain('1234567');
    expect(lines[1]).toContain(VALID_CNS_PATIENT);
    expect(lines[1]).toContain('355030');
    expect(lines[1]).toContain('Maria da Silva');
    expect(Array.from(out.file!.bytes).slice(0, 8)).toEqual(Array.from('01#BPA#2').map((c) => c.charCodeAt(0)));
  });

  it('usa CPF do paciente quando não há CNS válido e mantém nome/data do cadastro canônico', () => {
    const out = buildBpaExport({
      ...baseInput,
      patientSusProfiles: [{ ...PATIENT_SUS, cns: null }],
      patients: [{ ...PATIENT, cpf: '529.982.247-25' }],
    });
    expect(out.issues).toEqual([]);
    const lines = out.file!.content.split('\r\n');
    expect(lines[1]).toContain('52998224725');
  });

  it('lista pendências por registro em vez de gerar arquivo incompleto', () => {
    const out = buildBpaExport({
      ...baseInput,
      settings: null,
      patientSusProfiles: [],
      professionals: [],
    });
    expect(out.file).toBeNull();
    const fields = out.issues.map((issue) => issue.field);
    expect(fields).toContain('settings');
    expect(fields).toContain('professional');
    expect(fields).toContain('patientDocument');
    expect(fields).toContain('sexo');
    expect(fields).toContain('municipio');
  });

  it('recusa exportar sem rascunhos e acusa duplicidade paciente/profissional/procedimento/dia', () => {
    expect(buildBpaExport({ ...baseInput, records: [] }).issues.map((i) => i.field)).toContain('records');
    const duplicate = { ...RECORD, id: 'record-2' };
    const out = buildBpaExport({ ...baseInput, records: [RECORD, duplicate] });
    expect(out.file).toBeNull();
    expect(out.issues.filter((issue) => issue.field === 'duplicate')).toHaveLength(2);
  });

  it('ignora registros já exportados e valida sexo/município obrigatórios', () => {
    const exported = { ...RECORD, id: 'record-exported', status: 'exportado' as const, exportId: 'exp-1', exportedAt: '2026-12-11T10:00:00Z' };
    const none = buildBpaExport({ ...baseInput, records: [exported] });
    expect(none.file).toBeNull();
    expect(none.issues.map((i) => i.field)).toContain('records');
    const out = buildBpaExport({ ...baseInput, patientSusProfiles: [{ ...PATIENT_SUS, sexo: null, municipioResidencia: null }] });
    expect(out.file).toBeNull();
    expect(out.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['sexo', 'municipio']));
  });

  it('recusa paciente anonimizado e batimento de dados clínicos com pendência', () => {
    const out = buildBpaExport({ ...baseInput, patients: [{ ...PATIENT, anonimizado: true, nascimento: '2030-01-01' }] });
    expect(out.file).toBeNull();
    expect(out.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['patient', 'birthDate']));
  });
});
