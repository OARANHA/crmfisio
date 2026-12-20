import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../../lib/useAuth';
import { useToast } from '../../lib/toastContext';
import { usePatients } from '../../lib/patientContext';
import { useClinicDirectory } from '../../lib/clinicDirectoryContext';
import { canManageSusBilling } from '../../lib/permissions';
import type { Patient, Role, User } from '../../lib/types';
import {
  bpaFileBytes,
  buildBpaExport,
  competenceFromMonth,
  deleteSusBpaRecord,
  loadClinicSusSettings,
  loadPatientSusProfiles,
  loadSusBpaExportContent,
  loadSusBpaExports,
  loadSusBpaRecordsForCompetence,
  loadSusProcedures,
  loadSusProfessionals,
  registerSusBpaExport,
  saveClinicSusSettings,
  savePatientSusProfile,
  saveSusBpaRecord,
  saveSusProcedure,
  saveSusProfessional,
  type ClinicSusSettings,
  type PatientSusProfile,
  type SusBpaExport,
  type SusBpaIssue,
  type SusBpaRecord,
  type SusProcedure,
  type SusProfessionalSettings,
} from '../../lib/susBilling';
import { Btn, Card, CardHead, Chip, Field, Input, Modal, Select } from '../../lib/ui';

type SusTab = 'producao' | 'pacientes' | 'profissionais' | 'procedimentos' | 'configuracao' | 'exportacoes';

const TABS: Array<{ key: SusTab; label: string }> = [
  { key: 'producao', label: 'Produção' },
  { key: 'exportacoes', label: 'Exportar BPA' },
  { key: 'pacientes', label: 'Pacientes SUS' },
  { key: 'profissionais', label: 'Profissionais' },
  { key: 'procedimentos', label: 'Procedimentos' },
  { key: 'configuracao', label: 'Dados da clínica' },
];

function triggerBrowserDownload(fileName: string, bytes: Uint8Array): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  if (typeof window !== 'undefined') window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function displayCompetence(competence: string): string {
  if (!/^[0-9]{6}$/.test(competence)) return competence;
  return competence.slice(4, 6) + '/' + competence.slice(0, 4);
}

function formatProcedureCode(code: string): string {
  if (!/^[0-9]{10}$/.test(code)) return code;
  return code.slice(0, 2) + '.' + code.slice(2, 4) + '.' + code.slice(4, 6) + '.' + code.slice(6, 9) + '-' + code.slice(9);
}

function procedureToInput(procedure: SusProcedure) {
  return {
    code: procedure.code,
    name: procedure.name,
    defaultQuantity: procedure.defaultQuantity,
    defaultCarater: procedure.defaultCarater,
    defaultServico: procedure.defaultServico,
    defaultClassificacao: procedure.defaultClassificacao,
    active: procedure.active,
  };
}

function friendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : '';
  if (!raw) return fallback;
  if (/^(CNES|Informe|Sigla|CPF ou CNPJ|Órgão|Gestão|Versão|CNS|CBO|INE|Município|Sexo|Raça|Etiqueta|Etnia|Nacionalidade|CEP|Número|Complemento|Bairro|Código SIGTAP|Nome do procedimento|Quantidade|Data do atendimento|CID|Paciente|Profissional|Selecione|Já existe|Acesso|Não foi possível)/.test(raw)) return raw;
  if (/duplicate key|uq_sus_bpa_records_active_item/i.test(raw)) return 'Já existe um registro para este paciente, profissional, procedimento e data. Ajuste a quantidade no lançamento existente.';
  if (/row-level security|permission denied|insufficient_privilege/i.test(raw)) return 'Seu perfil não tem permissão para esta operação no SUS/BPA.';
  return fallback;
}

export function SusBillingPanel() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const { patients } = usePatients();
  const { users } = useClinicDirectory();
  const clinicId = profile?.clinic_id ?? '';
  const role = profile?.role as Role | undefined;
  const canManage = canManageSusBilling(role);

  const [tab, setTab] = useState<SusTab>('producao');
  const [loadingBase, setLoadingBase] = useState(true);
  const [baseError, setBaseError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ClinicSusSettings | null>(null);
  const [professionals, setProfessionals] = useState<SusProfessionalSettings[]>([]);
  const [patientSus, setPatientSus] = useState<PatientSusProfile[]>([]);
  const [procedures, setProcedures] = useState<SusProcedure[]>([]);
  const [exports, setExports] = useState<SusBpaExport[]>([]);
  const [records, setRecords] = useState<SusBpaRecord[]>([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState<string | null>(null);
  const [competenceMonth, setCompetenceMonth] = useState(() => format(new Date(), 'yyyy-MM'));
  const [patientSearch, setPatientSearch] = useState('');

  const [patientModal, setPatientModal] = useState<Patient | 'closed' | null>(null);
  const [professionalModal, setProfessionalModal] = useState<User | null>(null);
  const [procedureModal, setProcedureModal] = useState<SusProcedure | 'new' | null>(null);
  const [recordModal, setRecordModal] = useState<SusBpaRecord | 'new' | null>(null);
  const [exporting, setExporting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const competence = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(competenceMonth) ? competenceFromMonth(competenceMonth) : '';

  const loadBase = useCallback(async () => {
    setLoadingBase(true);
    setBaseError(null);
    try {
      const [nextSettings, nextProfessionals, nextPatientSus, nextProcedures, nextExports] = await Promise.all([
        loadClinicSusSettings(),
        loadSusProfessionals(),
        loadPatientSusProfiles(),
        loadSusProcedures(),
        loadSusBpaExports(),
      ]);
      setSettings(nextSettings);
      setProfessionals(nextProfessionals);
      setPatientSus(nextPatientSus);
      setProcedures(nextProcedures);
      setExports(nextExports);
    } catch (error) {
      console.error('[MedicsPro] SUS/BPA:', error);
      setBaseError('Não foi possível carregar o módulo SUS/BPA. Confirme se a migração de faturamento SUS foi aplicada.');
    } finally {
      setLoadingBase(false);
    }
  }, []);

  const loadRecords = useCallback(async () => {
    if (!competence) {
      setRecords([]);
      return;
    }
    setRecordsLoading(true);
    setRecordsError(null);
    try {
      setRecords(await loadSusBpaRecordsForCompetence(competence));
    } catch (error) {
      console.error('[MedicsPro] SUS/BPA produção:', error);
      setRecordsError('Não foi possível carregar a produção desta competência.');
      setRecords([]);
    } finally {
      setRecordsLoading(false);
    }
  }, [competence]);

  useEffect(() => { if (canManage) void loadBase(); }, [canManage, loadBase]);
  useEffect(() => { if (canManage) void loadRecords(); }, [canManage, loadRecords]);

  const billableProfessionals = useMemo(
    () => users.filter((user) => user.ativo && (user.role === 'professional' || Boolean(user.professionalType))),
    [users],
  );
  const activeProcedures = useMemo(() => procedures.filter((procedure) => procedure.active), [procedures]);
  const patientSusById = useMemo(() => new Map(patientSus.map((item) => [item.patientId, item])), [patientSus]);
  const professionalById = useMemo(() => new Map(professionals.map((item) => [item.profileId, item])), [professionals]);
  const patientsById = useMemo(() => new Map(patients.map((patient) => [patient.id, patient])), [patients]);
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);

  const selectablePatients = useMemo(() => patients.filter((patient) => !patient.anonimizado), [patients]);

  const visiblePatients = useMemo(() => {
    const term = patientSearch.trim().toLowerCase();
    return patients
      .filter((patient) => !patient.anonimizado && patient.status !== 'inativo')
      .filter((patient) => !term || patient.nome.toLowerCase().includes(term) || (patient.cpf ?? '').includes(term))
      .slice(0, 80);
  }, [patients, patientSearch]);

  const drafts = records.filter((record) => record.status === 'rascunho');
  const exportedRecords = records.filter((record) => record.status === 'exportado');
  const exportValidation = useMemo(() => buildBpaExport({
    competence: competence || '000000',
    settings,
    records,
    patients,
    patientSusProfiles: patientSus,
    professionals,
  }), [competence, settings, records, patients, patientSus, professionals]);

  const issuesByRecord = useMemo(() => {
    const map = new Map<string, SusBpaIssue[]>();
    for (const issue of exportValidation.issues) {
      if (!issue.recordId) continue;
      const list = map.get(issue.recordId) ?? [];
      list.push(issue);
      map.set(issue.recordId, list);
    }
    return map;
  }, [exportValidation.issues]);

  const retryBase = () => { void loadBase(); void loadRecords(); };

  const removeRecord = async (record: SusBpaRecord) => {
    if (record.status !== 'rascunho') return;
    setBusyId(record.id);
    try {
      await deleteSusBpaRecord(record.id);
      toast('Rascunho BPA excluído.');
      await loadRecords();
    } catch (error) {
      console.error('[MedicsPro] excluir rascunho BPA:', error);
      toast(friendlyError(error, 'Não foi possível excluir o rascunho BPA.'), 'warn');
    } finally {
      setBusyId(null);
    }
  };

  const toggleProcedure = async (procedure: SusProcedure) => {
    if (!clinicId) return;
    setBusyId(procedure.id);
    try {
      const saved = await saveSusProcedure(clinicId, { ...procedureToInput(procedure), active: !procedure.active }, procedure.id);
      setProcedures((current) => current.map((item) => item.id === saved.id ? saved : item).sort((a, b) => a.name.localeCompare(b.name)));
      toast(saved.active ? 'Procedimento ativado.' : 'Procedimento inativado.');
    } catch (error) {
      console.error('[MedicsPro] alternar procedimento SUS:', error);
      toast(friendlyError(error, 'Não foi possível alterar o procedimento.'), 'warn');
    } finally {
      setBusyId(null);
    }
  };

  const handleExport = async () => {
    if (!clinicId || !exportValidation.file || exportValidation.issues.length > 0) return;
    const file = exportValidation.file;
    const recordIds = drafts.map((record) => record.id);
    setExporting(true);
    try {
      await registerSusBpaExport({
        competence,
        fileName: file.fileName,
        content: file.content,
        recordCount: file.recordCount,
        sheetCount: file.sheetCount,
        control: file.control,
        recordIds,
      });
      triggerBrowserDownload(file.fileName, file.bytes);
      toast('Lote BPA exportado: ' + file.recordCount + ' registro(s) em ' + file.sheetCount + ' folha(s).');
      await Promise.all([loadBase(), loadRecords()]);
    } catch (error) {
      console.error('[MedicsPro] exportar BPA:', error);
      toast(friendlyError(error, 'Não foi possível registrar o lote BPA. Nada foi baixado.'), 'warn');
    } finally {
      setExporting(false);
    }
  };

  const downloadExistingExport = async (item: SusBpaExport) => {
    setBusyId(item.id);
    try {
      const stored = await loadSusBpaExportContent(item.id);
      triggerBrowserDownload(stored.fileName, bpaFileBytes(stored.content));
      toast('Arquivo BPA ' + displayCompetence(item.competence) + ' v' + item.version + ' baixado.');
    } catch (error) {
      console.error('[MedicsPro] baixar exportação BPA:', error);
      toast('Não foi possível baixar o lote BPA.', 'warn');
    } finally {
      setBusyId(null);
    }
  };

  if (!canManage) {
    return (
      <Card className="p-5">
        <p className="text-[13px] text-fog">O faturamento SUS/BPA está disponível para owner, admin e financeiro.</p>
      </Card>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="sus-billing-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="sus-billing-title" className="font-display text-[20px] font-bold tracking-tight">SUS / BPA-I</h2>
          <p className="mt-1 text-[12px] leading-relaxed text-fog">
            Faturamento ambulatorial pelo BPA Magnético. O MedicsPro monta o arquivo localmente para você importar na prefeitura; nenhum dado é transmitido ao SUS por aqui.
          </p>
        </div>
        <Chip className="border-aqua/40 text-aqua">Uso restrito a owner, admin e financeiro</Chip>
      </div>

      {loadingBase && <Card className="p-5 text-[12px] text-fog">Carregando configuração SUS/BPA…</Card>}

      {!loadingBase && baseError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-pulse/30 p-5 text-[12px] text-pulse">
          <span>{baseError}</span>
          <Btn variant="ghost" onClick={retryBase}>Tentar novamente</Btn>
        </Card>
      )}

      {!loadingBase && !baseError && (
        <>
          <div className="grid gap-px bg-line border border-line sm:grid-cols-2 xl:grid-cols-4">
            <div className="bg-panel px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-fog">Dados da clínica</p>
              <p className={'mt-1 font-display text-[14px] font-semibold ' + (settings ? 'text-mint' : 'text-amber')}>{settings ? 'Configurado' : 'Pendente'}</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-fog">{settings ? 'CNES ' + settings.cnes : 'Informe CNES e órgão de destino'}</p>
            </div>
            <div className="bg-panel px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-fog">Profissionais SUS</p>
              <p className="mt-1 font-display text-[14px] font-semibold text-paper">{professionals.length} de {billableProfessionals.length} habilitados</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-fog">CNS, CBO e INE opcional</p>
            </div>
            <div className="bg-panel px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-fog">Procedimentos</p>
              <p className="mt-1 font-display text-[14px] font-semibold text-paper">{activeProcedures.length} ativo(s)</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-fog">{procedures.length} cadastrado(s) no catálogo local</p>
            </div>
            <div className="bg-panel px-4 py-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-fog">Produção de {competence ? displayCompetence(competence) : '—'}</p>
              <p className="mt-1 font-display text-[14px] font-semibold text-paper">{drafts.length} rascunho(s) · {exportedRecords.length} exportado(s)</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-fog">Exportado fica travado para auditoria</p>
            </div>
          </div>

          <div className="flex overflow-x-auto border-b border-line" role="tablist" aria-label="Seções do faturamento SUS">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                onClick={() => setTab(item.key)}
                className={'whitespace-nowrap border-b-2 px-4 py-2 font-display text-[13px] font-semibold transition-colors ' + (tab === item.key ? 'border-mint text-mint' : 'border-transparent text-fog hover:text-paper')}
              >
                {item.label}
              </button>
            ))}
          </div>

          {tab === 'configuracao' && (
            <SusSettingsForm clinicId={clinicId} settings={settings} onSaved={(saved) => { setSettings(saved); toast('Dados SUS da clínica salvos.'); }} />
          )}

          {tab === 'profissionais' && (
            <Card>
              <CardHead title="Profissionais habilitados ao BPA-I" sub="CNS, CBO e INE (equipe) usados em cada linha do arquivo" />
              <ul className="divide-y divide-line/70">
                {billableProfessionals.length === 0 && <li className="px-5 py-6 text-[12px] text-fog">Nenhum profissional clínico ativo encontrado nesta clínica.</li>}
                {billableProfessionals.map((user) => {
                  const sus = professionalById.get(user.id);
                  return (
                    <li key={user.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-[13.5px] font-semibold">{user.nome}</p>
                        <p className="mt-0.5 font-mono text-[10.5px] text-fog">
                          {sus ? 'CNS ' + sus.cns + ' · CBO ' + sus.cbo + (sus.team ? ' · INE ' + sus.team : ' · sem INE') : 'Dados SUS ainda não preenchidos'}
                        </p>
                      </div>
                      <Chip className={sus ? 'border-mint/40 text-mint' : 'border-amber/45 text-amber'}>{sus ? 'habilitado' : 'pendente'}</Chip>
                      <Btn variant="subtle" className="!px-3 !py-1.5 !text-[11px]" onClick={() => setProfessionalModal(user)}>Editar dados SUS</Btn>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {tab === 'pacientes' && (
            <Card>
              <CardHead
                title="Pacientes — dados SUS"
                sub="Complementa o cadastro do paciente com CNS, sexo, município IBGE e raça/cor"
                right={<Input aria-label="Buscar paciente para dados SUS" value={patientSearch} onChange={(event) => setPatientSearch(event.target.value)} placeholder="Buscar por nome ou CPF" className="!w-64" />}
              />
              <div className="max-h-[520px] overflow-auto">
                <table className="w-full min-w-[760px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-deep font-mono text-[10px] uppercase tracking-[0.1em] text-fog">
                      <th className="px-4 py-2.5 text-left font-medium">Paciente</th>
                      <th className="px-4 py-2.5 text-left font-medium">CPF</th>
                      <th className="px-4 py-2.5 text-left font-medium">CNS</th>
                      <th className="px-4 py-2.5 text-left font-medium">Sexo / IBGE</th>
                      <th className="px-4 py-2.5 text-left font-medium">Raça/cor</th>
                      <th className="px-4 py-2.5 text-right font-medium">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiblePatients.length === 0 && <tr><td colSpan={6} className="px-4 py-6 text-[12px] text-fog">Nenhum paciente encontrado.</td></tr>}
                    {visiblePatients.map((patient) => {
                      const sus = patientSusById.get(patient.id);
                      const ready = Boolean(sus?.sexo && sus?.municipioResidencia && (sus.cns || patient.cpf));
                      return (
                        <tr key={patient.id} className="border-b border-line/60 last:border-0 hover:bg-raise/40">
                          <td className="px-4 py-3 font-semibold">{patient.nome}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-fog">{patient.cpf || '—'}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-fog">{sus?.cns || '—'}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-fog">{sus?.sexo || '—'} · {sus?.municipioResidencia || '—'}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-fog">{sus?.racaCor || '—'}</td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Chip className={ready ? 'border-mint/40 text-mint' : 'border-amber/45 text-amber'}>{ready ? 'pronto' : 'pendente'}</Chip>
                              <Btn variant="subtle" className="!px-2.5 !py-1 !text-[11px]" onClick={() => setPatientModal(patient)}>Dados SUS</Btn>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'procedimentos' && (
            <Card>
              <CardHead
                title="Catálogo local de procedimentos SIGTAP"
                sub="Código, nome e valores padrão usados ao lançar a produção; não substitui a tabela oficial"
                right={<Btn onClick={() => setProcedureModal('new')}>Novo procedimento</Btn>}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-deep font-mono text-[10px] uppercase tracking-[0.1em] text-fog">
                      <th className="px-4 py-2.5 text-left font-medium">Código</th>
                      <th className="px-4 py-2.5 text-left font-medium">Procedimento</th>
                      <th className="px-4 py-2.5 text-left font-medium">Padrões</th>
                      <th className="px-4 py-2.5 text-left font-medium">Situação</th>
                      <th className="px-4 py-2.5 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {procedures.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-[12px] text-fog">Nenhum procedimento cadastrado. Cadastre os códigos que a clínica fatura no SUS.</td></tr>}
                    {procedures.map((procedure) => (
                      <tr key={procedure.id} className="border-b border-line/60 last:border-0 hover:bg-raise/40">
                        <td className="px-4 py-3 font-mono text-[11.5px]">{formatProcedureCode(procedure.code)}</td>
                        <td className="px-4 py-3 font-semibold">{procedure.name}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-fog">
                          qtd {procedure.defaultQuantity}
                          {procedure.defaultCarater ? ' · caráter ' + procedure.defaultCarater : ''}
                          {procedure.defaultServico ? ' · serviço ' + procedure.defaultServico : ''}
                          {procedure.defaultClassificacao ? ' · classificação ' + procedure.defaultClassificacao : ''}
                        </td>
                        <td className="px-4 py-3"><Chip className={procedure.active ? 'border-mint/40 text-mint' : 'border-line text-fog'}>{procedure.active ? 'ativo' : 'inativo'}</Chip></td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1.5">
                            <Btn variant="subtle" className="!px-2.5 !py-1 !text-[11px]" onClick={() => setProcedureModal(procedure)}>Editar</Btn>
                            <Btn variant="ghost" className="!px-2.5 !py-1 !text-[11px]" disabled={busyId === procedure.id} onClick={() => void toggleProcedure(procedure)}>{procedure.active ? 'Inativar' : 'Ativar'}</Btn>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {tab === 'producao' && (
            <Card>
              <CardHead
                title="Produção BPA por competência"
                sub="Cada lançamento vira uma linha do arquivo; o mesmo paciente/procedimento/dia não pode ser duplicado"
                right={
                  <div className="flex flex-wrap items-center gap-2">
                    <Input aria-label="Competência da produção SUS" type="month" value={competenceMonth} onChange={(event) => setCompetenceMonth(event.target.value)} className="!w-40" />
                    <Btn onClick={() => setRecordModal('new')} disabled={!selectablePatients.length || !billableProfessionals.length || !activeProcedures.length}>Novo atendimento</Btn>
                  </div>
                }
              />
              {(!settings || !selectablePatients.length || !billableProfessionals.length || !activeProcedures.length) && (
                <div className="mx-5 mt-4 rounded-[12px] border border-amber/35 bg-amber/[0.06] px-4 py-3 text-[11.5px] text-amber">
                  Antes de lançar, complete: {!settings ? 'Dados da clínica; ' : ''}{!selectablePatients.length ? 'Pacientes; ' : ''}{!billableProfessionals.length ? 'Profissionais; ' : ''}{!activeProcedures.length ? 'Procedimentos; ' : ''}o botão Novo atendimento libera quando houver paciente, profissional e procedimento ativo.
                </div>
              )}
              {recordsError && <p className="mx-5 mt-3 text-[11.5px] text-pulse">{recordsError}</p>}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-line bg-deep font-mono text-[10px] uppercase tracking-[0.1em] text-fog">
                      <th className="px-4 py-2.5 text-left font-medium">Data</th>
                      <th className="px-4 py-2.5 text-left font-medium">Paciente</th>
                      <th className="px-4 py-2.5 text-left font-medium">Profissional</th>
                      <th className="px-4 py-2.5 text-left font-medium">Procedimento</th>
                      <th className="px-4 py-2.5 text-right font-medium">Qtd</th>
                      <th className="px-4 py-2.5 text-left font-medium">Situação</th>
                      <th className="px-4 py-2.5 text-right font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recordsLoading && <tr><td colSpan={7} className="px-4 py-6 text-[12px] text-fog">Carregando produção…</td></tr>}
                    {!recordsLoading && records.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-[12px] text-fog">Nenhum atendimento lançado nesta competência.</td></tr>}
                    {!recordsLoading && records.map((record) => {
                      const patient = patientsById.get(record.patientId);
                      const professional = usersById.get(record.professionalId);
                      const issues = issuesByRecord.get(record.id) ?? [];
                      const isDraft = record.status === 'rascunho';
                      return (
                        <tr key={record.id} className="border-b border-line/60 last:border-0 hover:bg-raise/40">
                          <td className="px-4 py-3 font-mono text-[11.5px] text-fog">{format(new Date(record.attendanceDate + 'T12:00:00'), 'dd/MM/yyyy')}</td>
                          <td className="px-4 py-3 font-semibold">{patient?.nome ?? 'Paciente indisponível'}</td>
                          <td className="px-4 py-3">{professional?.nome ?? 'Profissional indisponível'}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{record.procedureName}</p>
                            <p className="font-mono text-[10.5px] text-fog">{formatProcedureCode(record.procedureCode)}</p>
                            {isDraft && issues.length > 0 && <p className="mt-1 text-[10.5px] text-amber">{issues[0].message}</p>}
                          </td>
                          <td className="px-4 py-3 text-right font-mono">{record.quantity}</td>
                          <td className="px-4 py-3">
                            <Chip className={record.status === 'exportado' ? 'border-aqua/40 text-aqua' : record.status === 'cancelado' ? 'border-line text-fog' : 'border-amber/45 text-amber'}>
                              {record.status === 'exportado' ? 'exportado' : record.status === 'cancelado' ? 'cancelado' : 'rascunho'}
                            </Chip>
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isDraft ? (
                              <div className="inline-flex gap-1.5">
                                <Btn variant="subtle" className="!px-2.5 !py-1 !text-[11px]" onClick={() => setRecordModal(record)}>Editar</Btn>
                                <Btn variant="ghost" className="!px-2.5 !py-1 !text-[11px]" disabled={busyId === record.id} onClick={() => void removeRecord(record)}>Excluir</Btn>
                              </div>
                            ) : <span className="font-mono text-[10.5px] text-fog/70">travado</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 px-5 py-3 text-[11.5px] text-fog">
                <span>{drafts.length} rascunho(s) e {exportedRecords.length} exportado(s) em {competence ? displayCompetence(competence) : '—'}.</span>
                <Btn variant="subtle" onClick={() => setTab('exportacoes')}>Revisar e exportar BPA</Btn>
              </div>
            </Card>
          )}

          {tab === 'exportacoes' && (
            <div className="space-y-4">
              <Card>
                <CardHead
                  title={'Fechar e exportar BPA — ' + (competence ? displayCompetence(competence) : 'competência inválida')}
                  sub="O lote congela os rascunhos da competência; depois de exportado eles ficam travados para edição"
                />
                <div className="space-y-4 px-5 pb-5">
                  <p className="text-[11.5px] leading-relaxed text-fog">
                    O arquivo sai no layout BPA Magnético: Latin-1, cabeçalho de 130 posições, linhas de 350 posições e CRLF. Importe na prefeitura como de costume. O MedicsPro não transmite o arquivo nem confirma processamento no SIA.
                  </p>
                  {exportValidation.issues.length > 0 ? (
                    <div className="rounded-[12px] border border-amber/35 bg-amber/[0.06] px-4 py-3">
                      <p className="text-[12px] font-semibold text-amber">Pendências antes de gerar o arquivo ({exportValidation.issues.length})</p>
                      <ul className="mt-2 space-y-1 text-[11.5px] text-paper">
                        {exportValidation.issues.slice(0, 20).map((issue, index) => (
                          <li key={issue.recordId ? issue.recordId + '-' + issue.field + '-' + index : issue.field + '-' + index}>
                            {issue.patientName ? issue.patientName + ': ' : ''}{issue.message}
                          </li>
                        ))}
                        {exportValidation.issues.length > 20 && <li>e mais {exportValidation.issues.length - 20} pendência(s)…</li>}
                      </ul>
                    </div>
                  ) : (
                    <div className="rounded-[12px] border border-mint/35 bg-mint/[0.05] px-4 py-3 text-[11.5px] text-mint">
                      {exportValidation.file
                        ? 'Tudo pronto: ' + exportValidation.file.recordCount + ' registro(s), ' + exportValidation.file.sheetCount + ' folha(s), controle ' + exportValidation.file.control + '.'
                        : 'Ainda não há arquivo gerado.'}
                    </div>
                  )}
                  <div className="flex justify-end">
                    <Btn onClick={() => void handleExport()} disabled={exporting || exportValidation.issues.length > 0 || !exportValidation.file}>
                      {exporting ? 'Exportando…' : 'Gerar e exportar BPA'}
                    </Btn>
                  </div>
                </div>
              </Card>

              <Card>
                <CardHead title="Lotes exportados" sub="Arquivos congelados para reimpressão; o conteúdo não muda depois do fechamento" />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-[12.5px]">
                    <thead>
                      <tr className="border-b border-line bg-deep font-mono text-[10px] uppercase tracking-[0.1em] text-fog">
                        <th className="px-4 py-2.5 text-left font-medium">Competência</th>
                        <th className="px-4 py-2.5 text-left font-medium">Versão</th>
                        <th className="px-4 py-2.5 text-left font-medium">Gerado em</th>
                        <th className="px-4 py-2.5 text-right font-medium">Registros</th>
                        <th className="px-4 py-2.5 text-right font-medium">Folhas</th>
                        <th className="px-4 py-2.5 text-left font-medium">Controle</th>
                        <th className="px-4 py-2.5 text-right font-medium">Arquivo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exports.length === 0 && <tr><td colSpan={7} className="px-4 py-6 text-[12px] text-fog">Nenhum lote BPA exportado ainda.</td></tr>}
                      {exports.map((item) => (
                        <tr key={item.id} className="border-b border-line/60 last:border-0 hover:bg-raise/40">
                          <td className="px-4 py-3 font-semibold">{displayCompetence(item.competence)}</td>
                          <td className="px-4 py-3 font-mono text-[11.5px]">v{item.version}</td>
                          <td className="px-4 py-3 font-mono text-[11px] text-fog">{format(new Date(item.createdAt), 'dd/MM/yyyy HH:mm')}</td>
                          <td className="px-4 py-3 text-right font-mono">{item.recordCount}</td>
                          <td className="px-4 py-3 text-right font-mono">{item.sheetCount}</td>
                          <td className="px-4 py-3 font-mono text-[11.5px]">{item.control}</td>
                          <td className="px-4 py-3 text-right">
                            <Btn variant="subtle" className="!px-2.5 !py-1 !text-[11px]" disabled={busyId === item.id} onClick={() => void downloadExistingExport(item)}>Baixar novamente</Btn>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}

          {tab === 'pacientes' && patientModal && patientModal !== 'closed' && (
            <PatientSusModal
              patient={patientModal}
              initial={patientSusById.get(patientModal.id) ?? null}
              clinicId={clinicId}
              onClose={() => setPatientModal(null)}
              onSaved={(saved) => {
                setPatientSus((current) => [...current.filter((item) => item.patientId !== saved.patientId), saved]);
                setPatientModal(null);
                toast('Dados SUS do paciente salvos.');
              }}
            />
          )}

          {tab === 'profissionais' && professionalModal && (
            <ProfessionalSusModal
              user={professionalModal}
              initial={professionalById.get(professionalModal.id) ?? null}
              clinicId={clinicId}
              onClose={() => setProfessionalModal(null)}
              onSaved={(saved) => {
                setProfessionals((current) => [...current.filter((item) => item.profileId !== saved.profileId), saved]);
                setProfessionalModal(null);
                toast('Dados SUS do profissional salvos.');
              }}
            />
          )}

          {tab === 'procedimentos' && procedureModal && (
            <ProcedureModal
              initial={procedureModal === 'new' ? null : procedureModal}
              clinicId={clinicId}
              onClose={() => setProcedureModal(null)}
              onSaved={(saved) => {
                setProcedures((current) => [...current.filter((item) => item.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));
                setProcedureModal(null);
                toast(procedureModal === 'new' ? 'Procedimento SUS cadastrado.' : 'Procedimento SUS atualizado.');
              }}
            />
          )}

          {tab === 'producao' && recordModal && (
            <RecordModal
              initial={recordModal === 'new' ? null : recordModal}
              clinicId={clinicId}
              patients={selectablePatients}
              billableProfessionals={billableProfessionals}
              procedures={procedures}
              onClose={() => setRecordModal(null)}
              onSaved={() => {
                setRecordModal(null);
                toast(recordModal === 'new' ? 'Atendimento BPA salvo como rascunho.' : 'Rascunho BPA atualizado.');
                void loadRecords();
              }}
            />
          )}
        </>
      )}
    </section>
  );
}

function SusSettingsForm({ clinicId, settings, onSaved }: { clinicId: string; settings: ClinicSusSettings | null; onSaved: (settings: ClinicSusSettings) => void }) {
  const { toast } = useToast();
  const [cnes, setCnes] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [responsibleAcronym, setResponsibleAcronym] = useState('');
  const [responsibleDocument, setResponsibleDocument] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [destinationIndicator, setDestinationIndicator] = useState<'M' | 'E'>('M');
  const [systemVersion, setSystemVersion] = useState('MEDICSPRO');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setCnes(settings?.cnes ?? '');
    setResponsibleName(settings?.responsibleName ?? '');
    setResponsibleAcronym(settings?.responsibleAcronym ?? '');
    setResponsibleDocument(settings?.responsibleDocument ?? '');
    setDestinationName(settings?.destinationName ?? '');
    setDestinationIndicator(settings?.destinationIndicator ?? 'M');
    setSystemVersion(settings?.systemVersion ?? 'MEDICSPRO');
    setSaveError(null);
  }, [settings]);

  const save = async () => {
    if (!clinicId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveClinicSusSettings(clinicId, {
        cnes,
        responsibleName,
        responsibleAcronym,
        responsibleDocument,
        destinationName,
        destinationIndicator,
        systemVersion,
      });
      onSaved(saved);
    } catch (error) {
      console.error('[MedicsPro] salvar SUS clínica:', error);
      const message = friendlyError(error, 'Não foi possível salvar os dados SUS da clínica.');
      setSaveError(message);
      toast(message, 'warn');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHead title="Dados da remessa BPA" sub="Vão no cabeçalho do arquivo e em todas as linhas (CNES); confira com a secretaria de saúde do seu município" />
      <div className="space-y-4 px-5 pb-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="CNES da clínica" hint="7 dígitos do Cadastro Nacional de Estabelecimentos de Saúde.">
            <Input aria-label="CNES da clínica" inputMode="numeric" value={cnes} onChange={(event) => setCnes(event.target.value)} placeholder="Ex.: 1234567" />
          </Field>
          <Field label="Órgão responsável (até 30)" hint="Nome do órgão/setor responsável pela remessa, como sai no cabeçalho.">
            <Input aria-label="Órgão responsável" value={responsibleName} maxLength={30} onChange={(event) => setResponsibleName(event.target.value)} placeholder="Ex.: Dra. Helena Vilar" />
          </Field>
          <Field label="Sigla (até 6)">
            <Input aria-label="Sigla do responsável" value={responsibleAcronym} maxLength={6} onChange={(event) => setResponsibleAcronym(event.target.value)} placeholder="Ex.: HVL" />
          </Field>
          <Field label="CPF ou CNPJ do responsável" hint="Somente números; 11 ou 14 dígitos.">
            <Input aria-label="CPF ou CNPJ do responsável" inputMode="numeric" value={responsibleDocument} maxLength={18} onChange={(event) => setResponsibleDocument(event.target.value)} placeholder="Somente números" />
          </Field>
          <Field label="Órgão de destino (até 40)" hint="Secretaria de saúde que recebe o BPA.">
            <Input aria-label="Órgão de destino" value={destinationName} maxLength={40} onChange={(event) => setDestinationName(event.target.value)} placeholder="Ex.: SECRETARIA MUNICIPAL DE SAUDE" />
          </Field>
          <Field label="Gestão do destino">
            <Select aria-label="Gestão do destino" value={destinationIndicator} onChange={(event) => setDestinationIndicator(event.target.value as 'M' | 'E')}>
              <option value="M">Municipal</option>
              <option value="E">Estadual</option>
            </Select>
          </Field>
          <Field label="Versão do sistema (até 10)" hint="Identifica o sistema gerador no cabeçalho; letras e números.">
            <Input aria-label="Versão do sistema" value={systemVersion} maxLength={10} onChange={(event) => setSystemVersion(event.target.value)} placeholder="MEDICSPRO" />
          </Field>
        </div>
        {saveError && <p role="alert" className="rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{saveError}</p>}
        <div className="flex justify-end">
          <Btn onClick={() => void save()} disabled={saving || !clinicId}>{saving ? 'Salvando…' : 'Salvar dados SUS'}</Btn>
        </div>
      </div>
    </Card>
  );
}

function PatientSusModal({ patient, initial, clinicId, onClose, onSaved }: { patient: Patient; initial: PatientSusProfile | null; clinicId: string; onClose: () => void; onSaved: (saved: PatientSusProfile) => void }) {
  const [cns, setCns] = useState(initial?.cns ?? '');
  const [sexo, setSexo] = useState(initial?.sexo ?? '');
  const [municipio, setMunicipio] = useState(initial?.municipioResidencia ?? '');
  const [racaCor, setRacaCor] = useState(initial?.racaCor ?? '');
  const [etnia, setEtnia] = useState(initial?.etnia ?? '');
  const [nacionalidade, setNacionalidade] = useState(initial?.nacionalidade ?? '');
  const [cep, setCep] = useState(initial?.cep ?? '');
  const [numero, setNumero] = useState(initial?.numero ?? '');
  const [complemento, setComplemento] = useState(initial?.complemento ?? '');
  const [bairro, setBairro] = useState(initial?.bairro ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await savePatientSusProfile(clinicId, patient.id, {
        cns: cns || null,
        sexo: sexo ? sexo as 'M' | 'F' : null,
        municipioResidencia: municipio || null,
        racaCor: racaCor || null,
        etnia: etnia || null,
        nacionalidade: nacionalidade || null,
        cep: cep || null,
        numero: numero || null,
        complemento: complemento || null,
        bairro: bairro || null,
      });
      onSaved(saved);
    } catch (caught) {
      const message = friendlyError(caught, 'Não foi possível salvar os dados SUS do paciente.');
      setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={'Dados SUS — ' + patient.nome} wide>
      <div className="space-y-4">
        <p className="text-[11.5px] leading-relaxed text-fog">
          Nome, nascimento, CPF, telefone, e-mail e endereço vêm do cadastro do paciente. Preencha o que o BPA exige e que o MedicsPro ainda não guarda.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="CNS do paciente" hint="15 dígitos; se vazio, o BPA usa o CPF do cadastro.">
            <Input aria-label="CNS do paciente" inputMode="numeric" value={cns} onChange={(event) => setCns(event.target.value)} placeholder="Opcional" />
          </Field>
          <Field label="Sexo">
            <Select aria-label="Sexo do paciente SUS" value={sexo} onChange={(event) => setSexo(event.target.value)}>
              <option value="">Selecione…</option>
              <option value="F">F — Feminino</option>
              <option value="M">M — Masculino</option>
            </Select>
          </Field>
          <Field label="Município IBGE" hint="6 dígitos do código IBGE do município de residência.">
            <Input aria-label="Município IBGE do paciente" inputMode="numeric" value={municipio} onChange={(event) => setMunicipio(event.target.value)} placeholder="Ex.: 355030" />
          </Field>
          <Field label="Raça/cor">
            <Select aria-label="Raça/cor do paciente" value={racaCor} onChange={(event) => setRacaCor(event.target.value)}>
              <option value="">Não informado</option>
              <option value="01">01 — Branca</option>
              <option value="02">02 — Preta</option>
              <option value="03">03 — Parda</option>
              <option value="04">04 — Amarela</option>
              <option value="05">05 — Indígena</option>
            </Select>
          </Field>
          <Field label="Etnia (opcional)">
            <Input aria-label="Etnia do paciente" inputMode="numeric" value={etnia} onChange={(event) => setEtnia(event.target.value)} placeholder="4 dígitos" />
          </Field>
          <Field label="Nacionalidade (opcional)">
            <Input aria-label="Nacionalidade do paciente" inputMode="numeric" value={nacionalidade} onChange={(event) => setNacionalidade(event.target.value)} placeholder="Ex.: 010" />
          </Field>
          <Field label="CEP (opcional)">
            <Input aria-label="CEP do paciente SUS" inputMode="numeric" value={cep} onChange={(event) => setCep(event.target.value)} placeholder="8 dígitos" />
          </Field>
          <Field label="Número do endereço (opcional)">
            <Input aria-label="Número do endereço do paciente" value={numero} maxLength={5} onChange={(event) => setNumero(event.target.value)} />
          </Field>
          <Field label="Complemento (opcional)">
            <Input aria-label="Complemento do endereço do paciente" value={complemento} maxLength={10} onChange={(event) => setComplemento(event.target.value)} />
          </Field>
          <Field label="Bairro (opcional)">
            <Input aria-label="Bairro do paciente" value={bairro} maxLength={30} onChange={(event) => setBairro(event.target.value)} />
          </Field>
        </div>
        {error && <p role="alert" className="rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{error}</p>}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Cancelar</Btn>
          <Btn onClick={() => void save()} disabled={saving}>{saving ? 'Salvando…' : 'Salvar dados SUS'}</Btn>
        </div>
      </div>
    </Modal>
  );
}

function ProfessionalSusModal({ user, initial, clinicId, onClose, onSaved }: { user: User; initial: SusProfessionalSettings | null; clinicId: string; onClose: () => void; onSaved: (saved: SusProfessionalSettings) => void }) {
  const [cns, setCns] = useState(initial?.cns ?? '');
  const [cbo, setCbo] = useState(initial?.cbo ?? '');
  const [team, setTeam] = useState(initial?.team ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSusProfessional(clinicId, user.id, { cns, cbo, team: team || null });
      onSaved(saved);
    } catch (caught) {
      setError(friendlyError(caught, 'Não foi possível salvar os dados SUS do profissional.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={'Dados SUS — ' + user.nome}>
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="CNS do profissional" hint="15 dígitos com dígito verificador válido.">
            <Input aria-label="CNS do profissional SUS" inputMode="numeric" value={cns} onChange={(event) => setCns(event.target.value)} placeholder="15 dígitos" />
          </Field>
          <Field label="CBO" hint="6 dígitos da ocupação do profissional no CBO.">
            <Input aria-label="CBO do profissional SUS" inputMode="numeric" value={cbo} onChange={(event) => setCbo(event.target.value)} placeholder="Ex.: 225125" />
          </Field>
          <Field label="INE da equipe (opcional)" hint="10 dígitos; deixe vazio quando o atendimento não for por equipe.">
            <Input aria-label="INE da equipe do profissional" inputMode="numeric" value={team} onChange={(event) => setTeam(event.target.value)} placeholder="10 dígitos" />
          </Field>
        </div>
        {error && <p role="alert" className="rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{error}</p>}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Cancelar</Btn>
          <Btn onClick={() => void save()} disabled={saving}>{saving ? 'Salvando…' : 'Salvar dados SUS'}</Btn>
        </div>
      </div>
    </Modal>
  );
}

function ProcedureModal({ initial, clinicId, onClose, onSaved }: { initial: SusProcedure | null; clinicId: string; onClose: () => void; onSaved: (saved: SusProcedure) => void }) {
  const [code, setCode] = useState(initial?.code ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [defaultQuantity, setDefaultQuantity] = useState(String(initial?.defaultQuantity ?? 1));
  const [defaultCarater, setDefaultCarater] = useState(initial?.defaultCarater ?? '');
  const [defaultServico, setDefaultServico] = useState(initial?.defaultServico ?? '');
  const [defaultClassificacao, setDefaultClassificacao] = useState(initial?.defaultClassificacao ?? '');
  const [active, setActive] = useState(initial?.active ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSusProcedure(clinicId, {
        code,
        name,
        defaultQuantity: Number(defaultQuantity),
        defaultCarater: defaultCarater || null,
        defaultServico: defaultServico || null,
        defaultClassificacao: defaultClassificacao || null,
        active,
      }, initial?.id ?? null);
      onSaved(saved);
    } catch (caught) {
      setError(friendlyError(caught, 'Não foi possível salvar o procedimento SUS.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={initial ? 'Editar procedimento SUS' : 'Novo procedimento SUS'} wide>
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Código SIGTAP" hint="Até 10 dígitos; o sistema completa zeros à esquerda quando necessário.">
            <Input aria-label="Código SIGTAP" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Ex.: 0301010002" />
          </Field>
          <Field label="Nome do procedimento">
            <Input aria-label="Nome do procedimento SUS" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Consulta de fisioterapia" />
          </Field>
          <Field label="Quantidade padrão">
            <Input aria-label="Quantidade padrão do procedimento" type="number" min="1" value={defaultQuantity} onChange={(event) => setDefaultQuantity(event.target.value)} />
          </Field>
          <Field label="Caráter do atendimento (opcional)" hint="2 dígitos, conforme a regra do procedimento na sua secretaria.">
            <Input aria-label="Caráter padrão do procedimento" inputMode="numeric" value={defaultCarater} onChange={(event) => setDefaultCarater(event.target.value)} placeholder="Ex.: 01" />
          </Field>
          <Field label="Serviço (opcional)" hint="3 dígitos.">
            <Input aria-label="Serviço padrão do procedimento" inputMode="numeric" value={defaultServico} onChange={(event) => setDefaultServico(event.target.value)} placeholder="Ex.: 128" />
          </Field>
          <Field label="Classificação (opcional)" hint="3 dígitos.">
            <Input aria-label="Classificação padrão do procedimento" inputMode="numeric" value={defaultClassificacao} onChange={(event) => setDefaultClassificacao(event.target.value)} placeholder="Ex.: 001" />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-fog">
          <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} /> Procedimento ativo para novos lançamentos
        </label>
        {error && <p role="alert" className="rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{error}</p>}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Cancelar</Btn>
          <Btn onClick={() => void save()} disabled={saving}>{saving ? 'Salvando…' : 'Salvar procedimento'}</Btn>
        </div>
      </div>
    </Modal>
  );
}

function RecordModal({
  initial,
  clinicId,
  patients,
  billableProfessionals,
  procedures,
  onClose,
  onSaved,
}: {
  initial: SusBpaRecord | null;
  clinicId: string;
  patients: Patient[];
  billableProfessionals: User[];
  procedures: SusProcedure[];
  onClose: () => void;
  onSaved: (saved: SusBpaRecord) => void;
}) {
  const [patientId, setPatientId] = useState(initial?.patientId ?? '');
  const [professionalId, setProfessionalId] = useState(initial?.professionalId ?? '');
  const [procedureId, setProcedureId] = useState(initial?.procedureId ?? '');
  const [attendanceDate, setAttendanceDate] = useState(initial?.attendanceDate ?? format(new Date(), 'yyyy-MM-dd'));
  const [quantity, setQuantity] = useState(String(initial?.quantity ?? 1));
  const [cid, setCid] = useState(initial?.cid ?? '');
  const [carater, setCarater] = useState(initial?.caraterAtendimento ?? '');
  const [servico, setServico] = useState(initial?.servico ?? '');
  const [classificacao, setClassificacao] = useState(initial?.classificacao ?? '');
  const [autorizacao, setAutorizacao] = useState(initial?.numeroAutorizacao ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const procedureOptions = procedures.filter((procedure) => procedure.active || procedure.id === initial?.procedureId);
  const patientOptions = useMemo(() => {
    if (!initial || patients.some((patient) => patient.id === initial.patientId)) return patients;
    return patients;
  }, [initial, patients]);

  const onProcedureChange = (nextId: string) => {
    setProcedureId(nextId);
    const procedure = procedures.find((item) => item.id === nextId);
    if (!procedure) return;
    setQuantity(String(procedure.defaultQuantity));
    setCarater(procedure.defaultCarater ?? '');
    setServico(procedure.defaultServico ?? '');
    setClassificacao(procedure.defaultClassificacao ?? '');
  };

  const save = async () => {
    const procedure = procedures.find((item) => item.id === procedureId);
    if (!procedure) {
      setError('Selecione o procedimento do catálogo SUS.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSusBpaRecord(clinicId, {
        patientId,
        professionalId,
        procedureId: procedure.id,
        attendanceDate,
        procedureCode: procedure.code,
        procedureName: procedure.name,
        quantity: Number(quantity),
        cid: cid || null,
        caraterAtendimento: carater || null,
        numeroAutorizacao: autorizacao || null,
        servico: servico || null,
        classificacao: classificacao || null,
      }, initial?.id ?? null);
      onSaved(saved);
    } catch (caught) {
      setError(friendlyError(caught, 'Não foi possível salvar o atendimento BPA.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={initial ? 'Editar atendimento BPA' : 'Novo atendimento BPA'} wide>
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Data do atendimento">
            <Input aria-label="Data do atendimento SUS" type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} />
          </Field>
          <Field label="Paciente">
            <Select aria-label="Paciente do atendimento SUS" value={patientId} onChange={(event) => setPatientId(event.target.value)}>
              <option value="">Selecione…</option>
              {patientOptions.map((patient) => <option key={patient.id} value={patient.id}>{patient.nome}</option>)}
            </Select>
          </Field>
          <Field label="Profissional">
            <Select aria-label="Profissional do atendimento SUS" value={professionalId} onChange={(event) => setProfessionalId(event.target.value)}>
              <option value="">Selecione…</option>
              {billableProfessionals.map((user) => <option key={user.id} value={user.id}>{user.nome}</option>)}
            </Select>
          </Field>
          <Field label="Procedimento SUS">
            <Select aria-label="Procedimento do atendimento SUS" value={procedureId} onChange={(event) => onProcedureChange(event.target.value)}>
              <option value="">Selecione…</option>
              {procedureOptions.map((procedure) => <option key={procedure.id} value={procedure.id}>{formatProcedureCode(procedure.code)} — {procedure.name}</option>)}
            </Select>
          </Field>
          <Field label="Quantidade">
            <Input aria-label="Quantidade do atendimento SUS" type="number" min="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
          </Field>
          <Field label="CID (opcional)">
            <Input aria-label="CID do atendimento SUS" value={cid} maxLength={4} onChange={(event) => setCid(event.target.value.toUpperCase())} placeholder="Ex.: M54" />
          </Field>
          <Field label="Caráter do atendimento (opcional)">
            <Input aria-label="Caráter do atendimento SUS" value={carater} maxLength={2} onChange={(event) => setCarater(event.target.value)} placeholder="2 dígitos" />
          </Field>
          <Field label="Serviço (opcional)">
            <Input aria-label="Serviço do atendimento SUS" value={servico} maxLength={3} onChange={(event) => setServico(event.target.value)} placeholder="3 dígitos" />
          </Field>
          <Field label="Classificação (opcional)">
            <Input aria-label="Classificação do atendimento SUS" value={classificacao} maxLength={3} onChange={(event) => setClassificacao(event.target.value)} placeholder="3 dígitos" />
          </Field>
          <Field label="Nº de autorização (opcional)">
            <Input aria-label="Número de autorização do atendimento SUS" value={autorizacao} maxLength={13} onChange={(event) => setAutorizacao(event.target.value)} />
          </Field>
        </div>
        {error && <p role="alert" className="rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{error}</p>}
        {!initial && <p className="text-[11px] text-fog">Ao selecionar um procedimento, quantidade, caráter, serviço e classificação são preenchidos com os padrões do catálogo; você pode ajustar antes de salvar.</p>}
        <div className="flex justify-end gap-2">
          <Btn variant="ghost" onClick={onClose}>Cancelar</Btn>
          <Btn onClick={() => void save()} disabled={saving || !patientId || !professionalId || !procedureId || !attendanceDate}>{saving ? 'Salvando…' : 'Salvar rascunho BPA'}</Btn>
        </div>
      </div>
    </Modal>
  );
}
