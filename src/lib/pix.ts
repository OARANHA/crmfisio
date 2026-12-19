// Portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/pix.mjs. Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.
//
// Adaptacoes desta porte (alem do tipo):
// 1. `generatePixQr` NAO foi portado: dependia do pacote npm `qrcode`, que nao e dependencia do MedicsPro.
//    O payload BR Code abaixo e o mesmo; a renderizacao do QR fica fora desta camada.
// 2. `Buffer.byteLength(str, "utf8")` virou `TextEncoder` (UTF-8) e `crypto.randomBytes(5)` virou
//    `globalThis.crypto.getRandomValues` (Web Crypto), para rodar no browser sem polyfill.
// 3. Marca: o prefixo default do txid passou de "PLS" para "MEDPIX" e o nome do recebedor default
//    de "PULSO CLINICA" para "MEDICSPRO". Todas as regras de negocio, limites e mensagens de erro
//    em pt-BR (sem acento) sao identicas as do original.

const utf8 = new TextEncoder();

/** Tamanho em bytes UTF-8 de um texto (equivalente a Buffer.byteLength(str, "utf8")). */
function utf8ByteLength(value: string): number {
  return utf8.encode(value).length;
}

/**
 * Remove acentos e normaliza para ASCII seguro no padrao BACEN EMVCo.
 */
export function sanitizeAscii(value: unknown, maxLen = 25, fallback = ""): string {
  const cleaned = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 @._\-\/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const out = cleaned || fallback;
  return out.slice(0, maxLen);
}

export type PixKeyType = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";

export type NormalizedPixKey = {
  key: string;
  keyType: PixKeyType;
};

const PIX_KEY_TYPES: readonly PixKeyType[] = ["cpf", "cnpj", "email", "telefone", "aleatoria"];

function isPixKeyType(value: unknown): value is PixKeyType {
  return typeof value === "string" && (PIX_KEY_TYPES as readonly string[]).includes(value);
}

/**
 * Detecta o tipo da chave Pix a partir do valor informado.
 */
export function detectPixKeyType(rawKey: unknown): PixKeyType {
  const value = String(rawKey || "").trim();
  if (!value) return "aleatoria";
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    return "aleatoria";
  }
  if (value.includes("@")) return "email";
  if (value.startsWith("+")) return "telefone";
  const digits = value.replace(/\D/g, "");
  if (digits.length === 14) return "cnpj";
  if (digits.length === 11) {
    if (/[()\s]/.test(value) && digits[2] === "9") return "telefone";
    return "cpf";
  }
  if (digits.length === 10) return "telefone";
  return "aleatoria";
}

/**
 * Normaliza a chave Pix para o formato exigido pelo BACEN no campo 26-01.
 */
export function normalizePixKey(rawKey: unknown, keyTypeHint?: unknown): NormalizedPixKey {
  const value = String(rawKey || "").trim();
  if (!value) {
    throw new Error("Chave Pix obrigatoria para gerar BR Code.");
  }
  const keyType: PixKeyType = isPixKeyType(keyTypeHint) ? keyTypeHint : detectPixKeyType(value);

  if (keyType === "email") {
    return { key: value.toLowerCase().slice(0, 77), keyType };
  }
  if (keyType === "cpf") {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 11) {
      throw new Error("Chave Pix CPF invalida: informe 11 digitos.");
    }
    return { key: digits, keyType };
  }
  if (keyType === "cnpj") {
    const digits = value.replace(/\D/g, "");
    if (digits.length !== 14) {
      throw new Error("Chave Pix CNPJ invalida: informe 14 digitos.");
    }
    return { key: digits, keyType };
  }
  if (keyType === "telefone") {
    const digits = value.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13) {
      throw new Error("Chave Pix telefone invalida.");
    }
    const withCountry = digits.startsWith("55") && digits.length >= 12 ? digits : "55" + digits;
    return { key: "+" + withCountry, keyType };
  }
  return { key: value.slice(0, 77), keyType: "aleatoria" };
}

/**
 * Gera um txid alfanumerico valido (ate 25 caracteres) no padrao BACEN.
 */
export function makePixTxid(prefix = "MEDPIX"): string {
  const cleanPrefix =
    String(prefix || "MEDPIX")
      .replace(/[^A-Za-z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6) || "MEDPIX";
  const ts = Date.now().toString(36).toUpperCase();
  const random = new Uint8Array(5);
  globalThis.crypto.getRandomValues(random);
  const rnd = Array.from(random, (byte) => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
  return (cleanPrefix + ts + rnd).slice(0, 25);
}

/**
 * Monta um campo TLV (Tag-Length-Value) EMVCo.
 */
export function tlv(id: string, value: string): string {
  const str = String(value);
  const byteLen = utf8ByteLength(str);
  if (byteLen > 99) {
    throw new Error(`Campo EMVCo ${id} excede 99 bytes (${byteLen}).`);
  }
  return `${id}${String(byteLen).padStart(2, "0")}${str}`;
}

/**
 * Calcula o CRC16-CCITT (polinomio 0x1021, inicial 0xFFFF) exigido pelo BACEN.
 */
export function crc16ccitt(payload: unknown): string {
  let crc = 0xffff;
  const bytes = utf8.encode(String(payload));
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i] << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Valida a integridade CRC16 e estrutura basica de um payload Pix Copia e Cola.
 */
export function verifyPixPayload(payload: unknown): boolean {
  const str = String(payload || "").trim();
  if (str.length < 30 || !str.startsWith("000201")) return false;
  const crcTagIdx = str.lastIndexOf("6304");
  if (crcTagIdx === -1 || crcTagIdx !== str.length - 8) return false;
  const bodyWithTag = str.slice(0, crcTagIdx + 4);
  const providedCrc = str.slice(crcTagIdx + 4).toUpperCase();
  return crc16ccitt(bodyWithTag) === providedCrc;
}

export type GeneratePixPayloadInput = {
  key: string;
  keyType?: PixKeyType | string;
  merchantName?: string;
  merchantCity?: string;
  amountCents?: number;
  txid?: string;
  description?: string;
};

export type PixPayloadResult = {
  payload: string;
  txid: string;
  normalizedKey: string;
  keyType: PixKeyType;
  amountCents: number;
  merchantName: string;
  merchantCity: string;
};

/**
 * Gera o BR Code Pix estatico (EMVCo + CRC16-CCITT) de forma sincrona.
 */
export function generatePixPayload({
  key,
  keyType,
  merchantName,
  merchantCity,
  amountCents = 0,
  txid,
  description = "",
}: GeneratePixPayloadInput): PixPayloadResult {
  const normalized = normalizePixKey(key, keyType);
  const safeTxid = txid
    ? String(txid).replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***"
    : makePixTxid("MEDPIX");

  const guiField = tlv("00", "br.gov.bcb.pix");
  const keyField = tlv("01", normalized.key);

  let descField = "";
  if (description) {
    const overhead = utf8ByteLength(guiField + keyField) + 4;
    const maxDesc = Math.max(0, 99 - overhead);
    const cleanDesc = sanitizeAscii(description, maxDesc, "");
    if (cleanDesc) {
      descField = tlv("02", cleanDesc);
    }
  }

  const merchantAccountInfo = tlv("26", guiField + keyField + descField);
  const name = sanitizeAscii(merchantName, 25, "MEDICSPRO").toUpperCase();
  const city = sanitizeAscii(merchantCity, 15, "SAO PAULO").toUpperCase();
  const cents = Math.max(0, Math.round(Number(amountCents) || 0));

  const parts = [tlv("00", "01"), merchantAccountInfo, tlv("52", "0000"), tlv("53", "986")];

  if (cents > 0) {
    parts.push(tlv("54", (cents / 100).toFixed(2)));
  }

  parts.push(tlv("58", "BR"), tlv("59", name), tlv("60", city), tlv("62", tlv("05", safeTxid)));

  const withoutCrc = parts.join("") + "6304";
  const crc = crc16ccitt(withoutCrc);
  const payload = withoutCrc + crc;

  return {
    payload,
    txid: safeTxid,
    normalizedKey: normalized.key,
    keyType: normalized.keyType,
    amountCents: cents,
    merchantName: name,
    merchantCity: city,
  };
}
