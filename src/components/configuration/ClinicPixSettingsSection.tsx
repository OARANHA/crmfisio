import { useCallback, useEffect, useState } from 'react';
import {
  loadClinicPixSettings,
  saveClinicPixSettings,
  type ClinicPixKeyTypeChoice,
} from '../../lib/clinicPix';
import { sanitizeAscii } from '../../lib/pix';
import { useToast } from '../../lib/toastContext';
import { Btn, Field, Input, Select } from '../../lib/ui';

const KEY_TYPE_OPTIONS: Array<{ value: ClinicPixKeyTypeChoice; label: string }> = [
  { value: 'auto', label: 'Detectar automaticamente' },
  { value: 'cpf', label: 'CPF' },
  { value: 'cnpj', label: 'CNPJ' },
  { value: 'email', label: 'E-mail' },
  { value: 'telefone', label: 'Telefone' },
  { value: 'aleatoria', label: 'Chave aleatória' },
];

export function ClinicPixSettingsSection({
  clinicId,
  clinicName,
  canManage,
}: {
  clinicId: string;
  clinicName: string;
  canManage: boolean;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [hasSaved, setHasSaved] = useState(false);
  const [pixKey, setPixKey] = useState('');
  const [keyTypeChoice, setKeyTypeChoice] = useState<ClinicPixKeyTypeChoice>('auto');
  const [merchantName, setMerchantName] = useState('');
  const [merchantCity, setMerchantCity] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const settings = await loadClinicPixSettings();
      if (settings) {
        setPixKey(settings.pixKey);
        setKeyTypeChoice(settings.keyType);
        setMerchantName(settings.merchantName);
        setMerchantCity(settings.merchantCity);
        setHasSaved(true);
      } else {
        setPixKey('');
        setKeyTypeChoice('auto');
        setMerchantName(sanitizeAscii(clinicName, 25, '').toUpperCase());
        setMerchantCity('');
        setHasSaved(false);
      }
      setSaveError(null);
    } catch (error) {
      console.error('[MedicsPro] configuração de Pix:', error);
      setLoadError('Não foi possível carregar a configuração de Pix. Confirme se a migração de Pix foi aplicada.');
    } finally {
      setLoading(false);
    }
  }, [clinicName]);

  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!canManage || !clinicId) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveClinicPixSettings(clinicId, {
        pixKey,
        keyType: keyTypeChoice,
        merchantName,
        merchantCity,
      });
      setPixKey(saved.pixKey);
      setKeyTypeChoice(saved.keyType);
      setMerchantName(saved.merchantName);
      setMerchantCity(saved.merchantCity);
      setHasSaved(true);
      toast('Configuração de Pix salva.');
    } catch (error) {
      console.error('[MedicsPro] salvar Pix:', error);
      const raw = error instanceof Error ? error.message : '';
      const friendly = /^(Chave Pix|Informe|Não foi possível)/.test(raw)
        ? raw
        : 'Não foi possível salvar a configuração de Pix.';
      setSaveError(friendly);
      toast(friendly, 'warn');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[20px] border border-line bg-panel p-5 md:p-6" aria-labelledby="clinic-pix-title">
      <div className="mb-5 border-b border-line/60 pb-4">
        <h3 id="clinic-pix-title" className="font-display text-[17px] font-semibold">Recebimento via Pix</h3>
        <p className="mt-1 text-[11.5px] text-fog">Dados usados para gerar o código Pix copia-e-cola nas cobranças do Financeiro. O MedicsPro não movimenta o valor; a baixa continua manual.</p>
      </div>

      {loading && <p className="text-[12px] text-fog">Carregando configuração de Pix…</p>}

      {!loading && loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-pulse/30 bg-pulse/[0.05] px-4 py-3 text-[11.5px] text-pulse">
          <span>{loadError}</span>
          <Btn variant="ghost" onClick={() => void load()}>Tentar novamente</Btn>
        </div>
      )}

      {!loading && !loadError && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <Field label="Chave Pix" hint="Pode colar com máscara; o sistema normaliza antes de salvar.">
                <Input aria-label="Chave Pix" value={pixKey} disabled={!canManage} onChange={(event) => setPixKey(event.target.value)} placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" />
              </Field>
            </div>
            <Field label="Tipo da chave">
              <Select aria-label="Tipo da chave Pix" value={keyTypeChoice} disabled={!canManage} onChange={(event) => setKeyTypeChoice(event.target.value as ClinicPixKeyTypeChoice)}>
                {KEY_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </Select>
            </Field>
            <Field label="Nome do recebedor" hint="Até 25 caracteres, sem acentos; aparece no app do banco do paciente.">
              <Input aria-label="Nome do recebedor" value={merchantName} disabled={!canManage} maxLength={25} onChange={(event) => setMerchantName(event.target.value)} placeholder="Ex.: CLINICA SAO JOSE" />
            </Field>
            <Field label="Cidade do recebedor" hint="Até 15 caracteres, sem acentos.">
              <Input aria-label="Cidade do recebedor" value={merchantCity} disabled={!canManage} maxLength={15} onChange={(event) => setMerchantCity(event.target.value)} placeholder="Ex.: SAO PAULO" />
            </Field>
          </div>

          {saveError && <p role="alert" className="mt-3 rounded-[12px] border border-pulse/30 bg-pulse/[0.05] px-3 py-2 text-[11.5px] text-pulse">{saveError}</p>}
          {!hasSaved && !saveError && <p className="mt-3 text-[11px] text-fog">Ainda não configurado. A cobrança Pix ficará indisponível no Financeiro até salvar uma chave.</p>}

          {canManage && (
            <div className="mt-5 flex justify-end">
              <Btn onClick={() => void save()} disabled={saving || !clinicId}>{saving ? 'Salvando…' : 'Salvar Pix'}</Btn>
            </div>
          )}
        </>
      )}
    </section>
  );
}
