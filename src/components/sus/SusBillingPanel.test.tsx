import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { format } from 'date-fns';

const state = vi.hoisted(() => ({
  role: 'owner' as 'owner' | 'admin' | 'financeiro' | 'recep' | 'professional',
  toast: vi.fn(),
  loadSettings: vi.fn(),
  saveSettings: vi.fn(),
  loadProfessionals: vi.fn(),
  saveProfessional: vi.fn(),
  loadPatientSus: vi.fn(),
  savePatientSus: vi.fn(),
  loadProcedures: vi.fn(),
  saveProcedure: vi.fn(),
  loadRecords: vi.fn(),
  saveRecord: vi.fn(),
  deleteRecord: vi.fn(),
  loadExports: vi.fn(),
  loadExportContent: vi.fn(),
  registerExport: vi.fn(),
}));

vi.mock('../../lib/useAuth', () => ({
  useAuth: () => ({ profile: { clinic_id: 'clinic-a', role: state.role } }),
}));

vi.mock('../../lib/toastContext', () => ({
  useToast: () => ({ toast: state.toast }),
}));

vi.mock('../../lib/patientContext', () => ({
  usePatients: () => ({ patients: [{ id: 'patient-1', nome: 'Maria da Silva', nascimento: '1985-04-20', cpf: '', telefone: '(11) 99999-8888', email: 'maria@example.com', addressLine: 'Rua das Flores, 100', status: 'ativo', anonimizado: false }] }),
}));

vi.mock('../../lib/clinicDirectoryContext', () => ({
  useClinicDirectory: () => ({ users: [{ id: 'prof-1', nome: 'Dra. Helena Vilar', role: 'professional', ativo: true, professionalType: 'Fisioterapeuta' }] }),
}));

vi.mock('../../lib/susBilling', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/susBilling')>();
  return {
    ...actual,
    loadClinicSusSettings: state.loadSettings,
    saveClinicSusSettings: state.saveSettings,
    loadSusProfessionals: state.loadProfessionals,
    saveSusProfessional: state.saveProfessional,
    loadPatientSusProfiles: state.loadPatientSus,
    savePatientSusProfile: state.savePatientSus,
    loadSusProcedures: state.loadProcedures,
    saveSusProcedure: state.saveProcedure,
    loadSusBpaRecordsForCompetence: state.loadRecords,
    saveSusBpaRecord: state.saveRecord,
    deleteSusBpaRecord: state.deleteRecord,
    loadSusBpaExports: state.loadExports,
    loadSusBpaExportContent: state.loadExportContent,
    registerSusBpaExport: state.registerExport,
  };
});

import { SusBillingPanel } from './SusBillingPanel';

const currentMonth = format(new Date(), 'yyyy-MM');
const currentCompetence = currentMonth.replace('-', '');
const currentDate = currentMonth + '-10';

const SETTINGS = {
  clinicId: 'clinic-a',
  cnes: '1234567',
  responsibleName: 'Dra. Helena Vilar',
  responsibleAcronym: 'HVL',
  responsibleDocument: '12345678909',
  destinationName: 'Secretaria Municipal de Saude',
  destinationIndicator: 'M' as const,
  systemVersion: 'MEDICSPRO',
  updatedAt: null,
};

const PROFESSIONAL = {
  id: 'sus-prof-1',
  clinicId: 'clinic-a',
  profileId: 'prof-1',
  cns: '700000000000005',
  cbo: '225125',
  team: '0000000001',
  updatedAt: null,
};

const PATIENT_SUS = {
  patientId: 'patient-1',
  clinicId: 'clinic-a',
  cns: '710000000000002',
  sexo: 'F' as const,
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

const PROCEDURE = {
  id: 'proc-1',
  clinicId: 'clinic-a',
  code: '0301010002',
  name: 'Consulta de fisioterapia',
  defaultQuantity: 1,
  defaultCarater: '01',
  defaultServico: '128',
  defaultClassificacao: '001',
  active: true,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
};

const RECORD = {
  id: 'record-1',
  clinicId: 'clinic-a',
  patientId: 'patient-1',
  professionalId: 'prof-1',
  procedureId: 'proc-1',
  attendanceDate: currentDate,
  procedureCode: '0301010002',
  procedureName: 'Consulta de fisioterapia',
  quantity: 1,
  cid: 'M54',
  caraterAtendimento: '01',
  numeroAutorizacao: null,
  servico: '128',
  classificacao: '001',
  status: 'rascunho' as const,
  exportId: null,
  exportedAt: null,
  createdAt: '2026-12-10T12:00:00Z',
  updatedAt: '2026-12-10T12:00:00Z',
};

async function renderPanel(): Promise<ReactTestRenderer> {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<SusBillingPanel />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return renderer;
}

function plainText(node: unknown): string {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  if (typeof node === 'object' && 'children' in node) return plainText((node as { children?: unknown }).children);
  return '';
}

function buttonByText(renderer: ReactTestRenderer, text: string) {
  return renderer.root.findAllByType('button').find((button) => button.children.join('') === text);
}

beforeEach(() => {
  state.role = 'owner';
  state.toast.mockClear();
  state.loadSettings.mockReset().mockResolvedValue(SETTINGS);
  state.loadProfessionals.mockReset().mockResolvedValue([PROFESSIONAL]);
  state.loadPatientSus.mockReset().mockResolvedValue([PATIENT_SUS]);
  state.loadProcedures.mockReset().mockResolvedValue([PROCEDURE]);
  state.loadRecords.mockReset().mockResolvedValue([RECORD]);
  state.loadExports.mockReset().mockResolvedValue([]);
  state.registerExport.mockReset().mockResolvedValue({ exportId: 'exp-1', version: 1 });
  state.loadExportContent.mockReset();
  state.saveSettings.mockReset();
  state.saveProfessional.mockReset();
  state.savePatientSus.mockReset();
  state.saveProcedure.mockReset();
  state.saveRecord.mockReset();
  state.deleteRecord.mockReset();
});

describe('SusBillingPanel', () => {
  it('mostra resumo, produção e configuração da clínica para owner', async () => {
    const renderer = await renderPanel();
    const rendered = plainText(renderer.toJSON());
    expect(rendered).toContain('SUS / BPA-I');
    expect(rendered).toContain('1 de 1 habilitados');
    expect(rendered).toContain('1 ativo(s)');
    expect(rendered).toContain('1 rascunho(s)');
    expect(rendered).toContain('Novo atendimento');
    expect(rendered).toContain('Consulta de fisioterapia');

    const tabButton = buttonByText(renderer, 'Dados da clínica');
    expect(tabButton).toBeTruthy();
    await act(async () => { tabButton?.props.onClick(); });
    const cnesInput = renderer.root.findByProps({ 'aria-label': 'CNES da clínica' });
    expect(cnesInput.props.value).toBe('1234567');
    expect(buttonByText(renderer, 'Salvar dados SUS')).toBeTruthy();
  });

  it('valida a competência, registra o lote e baixa o arquivo sem pendências', async () => {
    const renderer = await renderPanel();
    const exportTab = buttonByText(renderer, 'Exportar BPA');
    expect(exportTab).toBeTruthy();
    await act(async () => { exportTab?.props.onClick(); });
    expect(plainText(renderer.toJSON())).toContain('Tudo pronto: 1 registro(s)');

    const exportButton = buttonByText(renderer, 'Gerar e exportar BPA');
    expect(exportButton).toBeTruthy();
    expect(exportButton?.props.disabled).toBe(false);
    await act(async () => {
      exportButton?.props.onClick();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(state.registerExport).toHaveBeenCalledTimes(1);
    expect(state.registerExport.mock.calls[0][0]).toMatchObject({
      competence: currentCompetence,
      recordCount: 1,
      sheetCount: 1,
      recordIds: ['record-1'],
    });
    expect(String(state.registerExport.mock.calls[0][0].content)).toContain('01#BPA#' + currentCompetence);
    expect(state.toast).toHaveBeenCalledWith(expect.stringContaining('Lote BPA exportado'));
  });

  it('bloqueia recepção e profissional sem consultar dados do SUS', async () => {
    state.role = 'recep';
    const renderer = await renderPanel();
    const rendered = plainText(renderer.toJSON());
    expect(rendered).toContain('disponível para owner, admin e financeiro');
    expect(rendered).not.toContain('Novo atendimento');
    expect(state.loadSettings).not.toHaveBeenCalled();
    expect(state.loadRecords).not.toHaveBeenCalled();
  });

  it('lista pendências e desabilita exportação quando falta configuração', async () => {
    state.loadSettings.mockResolvedValue(null);
    state.loadProfessionals.mockResolvedValue([]);
    state.loadPatientSus.mockResolvedValue([]);
    const renderer = await renderPanel();
    const exportTab = buttonByText(renderer, 'Exportar BPA');
    await act(async () => { exportTab?.props.onClick(); });
    const rendered = plainText(renderer.toJSON());
    expect(rendered).toContain('Pendências antes de gerar o arquivo');
    expect(rendered).toContain('Configure os dados da clínica');
    expect(buttonByText(renderer, 'Gerar e exportar BPA')?.props.disabled).toBe(true);
  });
});
