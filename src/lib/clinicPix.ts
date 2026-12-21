import { supabase } from './supabaseClient';
import {
  generatePixPayload,
  normalizePixKey,
  sanitizeAscii,
  verifyPixPayload,
  type PixKeyType,
  type PixPayloadResult,
} from './pix';

export type ClinicPixKeyTypeChoice = PixKeyType | 'auto';

export type ClinicPixSettings = {
  clinicId: string;
  pixKey: string;
  keyType: PixKeyType;
  merchantName: string;
  merchantCity: string;
  updatedAt: string | null;
};

export type ClinicPixSettingsInput = {
  pixKey: string;
  keyType?: ClinicPixKeyTypeChoice;
  merchantName: string;
  merchantCity: string;
};

type ClinicPixSettingsRow = {
  clinic_id: string;
  pix_key: string;
  key_type: PixKeyType;
  merchant_name: string;
  merchant_city: string;
  updated_at: string | null;
};

const SETTINGS_COLUMNS = 'clinic_id,pix_key,key_type,merchant_name,merchant_city,updated_at';

export function mapClinicPixSettings(row: ClinicPixSettingsRow): ClinicPixSettings {
  return {
    clinicId: row.clinic_id,
    pixKey: row.pix_key,
    keyType: row.key_type,
    merchantName: row.merchant_name,
    merchantCity: row.merchant_city,
    updatedAt: row.updated_at ?? null,
  };
}

/**
 * Normaliza a chave com as mesmas regras do BR Code e os campos do recebedor.
 * O backend (clinic_pix_settings CHECKs) repete essas garantias.
 */
export function normalizeClinicPixInput(input: ClinicPixSettingsInput): {
  pixKey: string;
  keyType: PixKeyType;
  merchantName: string;
  merchantCity: string;
} {
  const keyTypeHint = input.keyType && input.keyType !== 'auto' ? input.keyType : undefined;
  const normalized = normalizePixKey(input.pixKey, keyTypeHint);
  if (normalized.keyType === 'email' && !/^[^@\s]+@[^@\s]+$/.test(normalized.key)) {
    throw new Error('Chave Pix e-mail inválida.');
  }
  if (normalized.keyType === 'aleatoria' && /\s/.test(normalized.key)) {
    throw new Error('Chave Pix aleatória inválida.');
  }

  const merchantName = sanitizeAscii(input.merchantName, 25, '').toUpperCase();
  const merchantCity = sanitizeAscii(input.merchantCity, 15, '').toUpperCase();
  if (!merchantName) throw new Error('Informe o nome do recebedor.');
  if (!merchantCity) throw new Error('Informe a cidade do recebedor.');

  return {
    pixKey: normalized.key,
    keyType: normalized.keyType,
    merchantName,
    merchantCity,
  };
}

/** Le a configuracao Pix da clinica ativa (a RLS limita a linha a clinica do usuario). */
export async function loadClinicPixSettings(): Promise<ClinicPixSettings | null> {
  const { data, error } = await supabase
    .from('clinic_pix_settings')
    .select(SETTINGS_COLUMNS)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return mapClinicPixSettings(data as unknown as ClinicPixSettingsRow);
}

/** Salva a configuracao Pix da clinica (owner/admin pela RLS). */
export async function saveClinicPixSettings(
  clinicId: string,
  input: ClinicPixSettingsInput,
): Promise<ClinicPixSettings> {
  const normalized = normalizeClinicPixInput(input);
  const { data, error } = await supabase
    .from('clinic_pix_settings')
    .upsert({
      clinic_id: clinicId,
      pix_key: normalized.pixKey,
      key_type: normalized.keyType,
      merchant_name: normalized.merchantName,
      merchant_city: normalized.merchantCity,
    }, { onConflict: 'clinic_id' })
    .select(SETTINGS_COLUMNS)
    .single();
  if (error) throw error;
  if (!data) throw new Error('Não foi possível salvar a configuração de Pix.');
  return mapClinicPixSettings(data as unknown as ClinicPixSettingsRow);
}

/** txid deterministico por lancamento: o mesmo codigo Pix e reproduzido apos recarregar a pagina. */
export function pixTxidForTransaction(transactionId: string): string {
  const clean = String(transactionId || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!clean) return 'MEDPIX';
  return ('MED' + clean).slice(0, 25);
}

/** Monta o BR Code estatico de uma cobranca com valor exato (em centavos, como em FinancialTransaction.valor). */
export function buildClinicPixCharge(
  settings: Pick<ClinicPixSettings, 'pixKey' | 'keyType' | 'merchantName' | 'merchantCity'>,
  charge: { amountCents: number; txid?: string; description?: string },
): PixPayloadResult {
  const amountCents = Math.round(Number(charge.amountCents));
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    throw new Error('O valor da cobrança Pix precisa ser maior que zero.');
  }
  const cleanTxid = charge.txid ? charge.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) : '';
  const result = generatePixPayload({
    key: settings.pixKey,
    keyType: settings.keyType,
    merchantName: settings.merchantName,
    merchantCity: settings.merchantCity,
    amountCents,
    txid: cleanTxid || undefined,
    description: charge.description ?? '',
  });
  if (!verifyPixPayload(result.payload)) {
    throw new Error('Não foi possível validar o código Pix gerado.');
  }
  return result;
}
