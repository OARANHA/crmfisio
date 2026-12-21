import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  buildClinicPixCharge,
  loadClinicPixSettings,
  pixTxidForTransaction,
  type ClinicPixSettings,
} from '../lib/clinicPix';
import { fmtBRL, type FinancialTransaction } from '../lib/types';
import { Btn, Modal } from '../lib/ui';

type ChargeResult = ReturnType<typeof buildClinicPixCharge>;

export function PixChargeModal({
  transaction,
  patientName,
  onClose,
}: {
  transaction: FinancialTransaction;
  patientName?: string | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ClinicPixSettings | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setSettings(await loadClinicPixSettings());
    } catch (error) {
      console.error('[MedicsPro] configuração de Pix:', error);
      setSettings(null);
      setLoadError('Não foi possível carregar a configuração de Pix da clínica.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const charge = useMemo<{ result: ChargeResult | null; error: string | null }>(() => {
    if (!settings) return { result: null, error: null };
    try {
      return {
        result: buildClinicPixCharge(settings, {
          amountCents: transaction.valor,
          txid: pixTxidForTransaction(transaction.id),
          description: transaction.descricao,
        }),
        error: null,
      };
    } catch (error) {
      return {
        result: null,
        error: error instanceof Error ? error.message : 'Não foi possível gerar o código Pix.',
      };
    }
  }, [settings, transaction]);

  const copyPayload = async () => {
    if (!charge.result) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard indisponível');
      await navigator.clipboard.writeText(charge.result.payload);
      setCopyState('copied');
    } catch (error) {
      console.error('[MedicsPro] copiar código Pix:', error);
      setCopyState('failed');
    }
  };

  return (
    <Modal open onClose={onClose} title="Cobrar via Pix">
      <div className="space-y-4">
        <div className="border border-line bg-deep p-3">
          <p className="font-semibold text-[13px]">{transaction.descricao}</p>
          {patientName && <p className="font-mono text-[10.5px] text-fog mt-0.5">{patientName}</p>}
          <p className="font-mono text-[12px] text-mint mt-1">{fmtBRL(transaction.valor)}</p>
        </div>

        {loading && <p className="text-[12px] text-fog">Carregando configuração de Pix…</p>}

        {!loading && loadError && (
          <div className="rounded-xl border border-pulse/30 bg-pulse/[0.05] px-3 py-2.5 text-[11.5px] text-pulse">
            <p>{loadError}</p>
            <div className="mt-2"><Btn variant="ghost" onClick={() => void load()}>Tentar novamente</Btn></div>
          </div>
        )}

        {!loading && !loadError && !settings && (
          <p className="rounded-xl border border-amber/35 bg-amber/[0.06] px-3 py-2.5 text-[11.5px] text-amber">
            A clínica ainda não tem chave Pix configurada. Um owner ou admin precisa cadastrar em Configurações &gt; Geral &gt; Recebimento via Pix.
          </p>
        )}

        {!loading && !loadError && settings && charge.error && (
          <p role="alert" className="rounded-xl border border-pulse/30 bg-pulse/[0.05] px-3 py-2.5 text-[11.5px] text-pulse">{charge.error}</p>
        )}

        {!loading && !loadError && settings && charge.result && (
          <>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <p className="font-mono uppercase tracking-[0.1em] text-[9.5px] text-fog">Recebedor</p>
                <p className="font-semibold text-paper">{settings.merchantName}</p>
              </div>
              <div>
                <p className="font-mono uppercase tracking-[0.1em] text-[9.5px] text-fog">Cidade</p>
                <p className="font-semibold text-paper">{settings.merchantCity}</p>
              </div>
              <div className="col-span-2">
                <p className="font-mono uppercase tracking-[0.1em] text-[9.5px] text-fog">Chave Pix</p>
                <p className="break-all font-mono text-fog">{settings.pixKey}</p>
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11.5px] font-semibold text-fog">Pix copia-e-cola</p>
              <textarea
                aria-label="Código Pix copia-e-cola"
                readOnly
                value={charge.result.payload}
                rows={4}
                onFocus={(event) => event.currentTarget.select()}
                className="w-full resize-none rounded-xl border border-line bg-deep px-3 py-2 font-mono text-[11px] leading-relaxed text-paper break-all"
              />
              <p className="mt-1.5 text-[10.5px] text-fog">Identificador da cobrança: <span className="font-mono">{charge.result.txid}</span></p>
            </div>

            {copyState === 'copied' && <p role="status" className="text-[11.5px] text-mint">Código Pix copiado.</p>}
            {copyState === 'failed' && <p role="alert" className="text-[11.5px] text-amber">Não foi possível copiar automaticamente. Selecione o código acima e copie.</p>}

            <p className="text-[11.5px] leading-relaxed text-fog">
              Código estático com o valor exato desta cobrança. O MedicsPro não consulta o banco nem confirma o pagamento sozinho: confira o recebimento e depois use “Baixar”.
            </p>

            <div className="flex flex-wrap justify-end gap-2">
              <Btn variant="ghost" onClick={onClose}>Fechar</Btn>
              <Btn onClick={() => void copyPayload()}>Copiar código Pix</Btn>
            </div>
          </>
        )}

        {!loading && !loadError && !settings && (
          <div className="flex justify-end"><Btn variant="ghost" onClick={onClose}>Fechar</Btn></div>
        )}
      </div>
    </Modal>
  );
}
