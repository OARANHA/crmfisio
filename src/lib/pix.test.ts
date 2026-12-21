import { describe, expect, it, vi } from 'vitest';
import {
  crc16ccitt,
  detectPixKeyType,
  generatePixPayload,
  makePixTxid,
  normalizePixKey,
  sanitizeAscii,
  tlv,
  verifyPixPayload,
} from './pix';

// Vetores confirmados byte a byte contra o Pulso em https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/pix.mjs (marcas MEDICSPRO/MEDPIX aplicadas).
const GOLDEN_PAYLOAD_EMAIL =
  '00020126640014br.gov.bcb.pix0124clinica@medicspro.com.br0214Sinal consulta5204000053039865406150.005802BR5917CLINICA MEDICSPRO6009SAO PAULO62210517MEDPIX202612190016304E38A';

const GOLDEN_PAYLOAD_PHONE =
  '00020126360014br.gov.bcb.pix0114+55119999988885204000053039865802BR5916CLINICA SAO JOSE6014BELO HORIZONTE62170513medpix2026abc63041FEC';

/** Le os campos de primeiro nivel de um payload EMVCo (id de 2 digitos + tamanho de 2 digitos). */
function topLevelFields(payload: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let index = 0;
  while (index + 4 <= payload.length) {
    const id = payload.slice(index, index + 2);
    const length = Number(payload.slice(index + 2, index + 4));
    if (!Number.isInteger(length) || length < 0) break;
    fields[id] = payload.slice(index + 4, index + 4 + length);
    index += 4 + length;
  }
  return fields;
}

describe('sanitizeAscii', () => {
  it('removes accents, collapses whitespace and truncates to maxLen', () => {
    expect(sanitizeAscii('  Clínica São José — Unidade 2 ', 25)).toBe('Clinica Sao Jose Unidade ');
  });

  it('uses the fallback when nothing survives sanitization', () => {
    expect(sanitizeAscii('###', 25, 'MEDICSPRO')).toBe('MEDICSPRO');
    expect(sanitizeAscii('', 25)).toBe('');
    expect(sanitizeAscii(null, 25, 'X')).toBe('X');
  });

  it('keeps only the BACEN-safe alphabet', () => {
    expect(sanitizeAscii('Açúcar & Cia. (Filial)')).toBe('Acucar Cia. Filial');
  });

  it('keeps allowed punctuation and slash characters', () => {
    expect(sanitizeAscii('Clinica/Odonto - Unid. 2', 40)).toBe('Clinica/Odonto - Unid. 2');
    // 24 caracteres: cabe no limite default de 25 sem corte.
    expect(sanitizeAscii('Clinica/Odonto - Unid. 2')).toBe('Clinica/Odonto - Unid. 2');
    // "@" e permitido no alfabeto, mas o corte em 25 caracteres deixa o espaco final.
    expect(sanitizeAscii('Clinica/Odonto - Unid. 2 @medicspro')).toBe('Clinica/Odonto - Unid. 2 ');
  });
});

describe('detectPixKeyType', () => {
  it('detects cpf, cnpj, email, telefone and aleatoria', () => {
    expect(detectPixKeyType('123.456.789-09')).toBe('cpf');
    expect(detectPixKeyType('12.345.678/0001-95')).toBe('cnpj');
    expect(detectPixKeyType('Clinica@MedicsPro.com.br')).toBe('email');
    expect(detectPixKeyType('(11) 99999-8888')).toBe('telefone');
    expect(detectPixKeyType('1133334444')).toBe('telefone');
    expect(detectPixKeyType('+55 11 99999-8888')).toBe('telefone');
  });

  it('treats random keys and empty input as aleatoria', () => {
    expect(detectPixKeyType('123e4567-e89b-12d3-a456-426614174000')).toBe('aleatoria');
    expect(detectPixKeyType('')).toBe('aleatoria');
    expect(detectPixKeyType(null)).toBe('aleatoria');
    expect(detectPixKeyType('qualquer-coisa-sem-formato')).toBe('aleatoria');
  });

  it('distinguishes an 11-digit phone number in parentheses from a bare cpf', () => {
    expect(detectPixKeyType('(11) 99999-8888')).toBe('telefone');
    expect(detectPixKeyType('11999998888')).toBe('cpf');
  });
});

describe('normalizePixKey', () => {
  it('returns digits for cpf', () => {
    expect(normalizePixKey('123.456.789-09')).toEqual({ key: '12345678909', keyType: 'cpf' });
  });

  it('returns digits for cnpj', () => {
    expect(normalizePixKey('12.345.678/0001-95')).toEqual({ key: '12345678000195', keyType: 'cnpj' });
  });

  it('lowercases email keys', () => {
    const result = normalizePixKey('Clinica@MedicsPro.com.br');
    expect(result.key).toBe('clinica@medicspro.com.br');
    expect(result.keyType).toBe('email');
  });

  it('normalizes phone numbers to E.164 with +55', () => {
    expect(normalizePixKey('(11) 99999-8888')).toEqual({ key: '+5511999998888', keyType: 'telefone' });
    expect(normalizePixKey('1133334444')).toEqual({ key: '+551133334444', keyType: 'telefone' });
    expect(normalizePixKey('+55 11 99999-8888')).toEqual({ key: '+5511999998888', keyType: 'telefone' });
  });

  it('honours an explicit keyType hint', () => {
    expect(normalizePixKey('12345678909', 'cpf')).toEqual({ key: '12345678909', keyType: 'cpf' });
    expect(normalizePixKey('algo', 'aleatoria')).toEqual({ key: 'algo', keyType: 'aleatoria' });
  });

  it('rejects an empty key', () => {
    expect(() => normalizePixKey('   ')).toThrow('Chave Pix obrigatoria para gerar BR Code.');
    expect(() => normalizePixKey(null)).toThrow('Chave Pix obrigatoria para gerar BR Code.');
  });

  it('rejects malformed cpf and cnpj lengths', () => {
    expect(() => normalizePixKey('123.456.789-0', 'cpf')).toThrow('Chave Pix CPF invalida: informe 11 digitos.');
    expect(() => normalizePixKey('12.345.678/0001-9', 'cnpj')).toThrow('Chave Pix CNPJ invalida: informe 14 digitos.');
  });

  it('rejects out-of-range phone numbers', () => {
    expect(() => normalizePixKey('11 9999-888', 'telefone')).toThrow('Chave Pix telefone invalida.');
    expect(() => normalizePixKey('+55 11 99999-8888 9999', 'telefone')).toThrow('Chave Pix telefone invalida.');
  });

  it('treats an unknown hint as auto-detection', () => {
    expect(normalizePixKey('123.456.789-09', 'inexistente')).toEqual({ key: '12345678909', keyType: 'cpf' });
  });

  it('truncates oversized email and aleatoria keys to 77 characters', () => {
    const longEmail = `${'a'.repeat(90)}@medicspro.com.br`;
    expect(normalizePixKey(longEmail).key.length).toBe(77);
    expect(normalizePixKey('z'.repeat(120), 'aleatoria').key.length).toBe(77);
  });
});

describe('makePixTxid', () => {
  it('produces an alphanumeric txid of at most 25 characters with the MEDPIX prefix', () => {
    const txid = makePixTxid();
    expect(txid).toMatch(/^[A-Z0-9]{1,25}$/);
    expect(txid.startsWith('MEDPIX')).toBe(true);
    expect(txid.length).toBeLessThanOrEqual(25);
  });

  it('sanitizes a custom prefix and truncates it to 6 characters', () => {
    expect(makePixTxid('me-d!pix2026').startsWith('MEDPIX')).toBe(true);
    expect(makePixTxid('me-d!pix2026').length).toBeLessThanOrEqual(25);
  });

  it('falls back to the MEDPIX prefix when the prefix has no alphanumeric character', () => {
    expect(makePixTxid('  ').startsWith('MEDPIX')).toBe(true);
    expect(makePixTxid('!!!').startsWith('MEDPIX')).toBe(true);
    expect(makePixTxid('').startsWith('MEDPIX')).toBe(true);
  });

  it('uses Web Crypto getRandomValues so it runs without the node crypto module', () => {
    const spy = vi.spyOn(globalThis.crypto, 'getRandomValues');
    try {
      const txid = makePixTxid('MEDPIX');
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).toBeInstanceOf(Uint8Array);
      expect((spy.mock.calls[0][0] as Uint8Array).length).toBe(5);
      expect(txid.startsWith('MEDPIX')).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('tlv', () => {
  it('encodes tag, two-digit length and value', () => {
    expect(tlv('00', '01')).toBe('000201');
    expect(tlv('05', '***')).toBe('0503***');
  });

  it('measures the length in UTF-8 bytes, not UTF-16 code units', () => {
    expect(tlv('59', 'AÇÃO')).toBe('5906AÇÃO');
  });

  it('throws when the value exceeds 99 bytes', () => {
    expect(() => tlv('26', 'x'.repeat(100))).toThrow('Campo EMVCo 26 excede 99 bytes (100).');
  });

  it('accepts exactly 99 bytes', () => {
    expect(tlv('26', 'x'.repeat(99))).toBe(`2699${'x'.repeat(99)}`);
  });
});

describe('crc16ccitt', () => {
  it('matches the standard check vector', () => {
    expect(crc16ccitt('123456789')).toBe('29B1');
  });

  it('differs for a one-character change', () => {
    expect(crc16ccitt('000201')).toBe('89B9');
    expect(crc16ccitt('000201')).not.toBe(crc16ccitt('000202'));
  });
});

describe('verifyPixPayload', () => {
  it('accepts the golden payloads', () => {
    expect(verifyPixPayload(GOLDEN_PAYLOAD_EMAIL)).toBe(true);
    expect(verifyPixPayload(GOLDEN_PAYLOAD_PHONE)).toBe(true);
  });

  it('rejects a payload with the last character changed', () => {
    const tampered = GOLDEN_PAYLOAD_EMAIL.slice(0, -1) + 'B';
    expect(verifyPixPayload(tampered)).toBe(false);
  });

  it('rejects payloads that are too short or do not start with 000201', () => {
    expect(verifyPixPayload('')).toBe(false);
    expect(verifyPixPayload('000201')).toBe(false);
    expect(verifyPixPayload('999999' + 'x'.repeat(40))).toBe(false);
    expect(verifyPixPayload(null)).toBe(false);
  });

  it('rejects a payload whose trailing CRC tag is not 6304', () => {
    const withoutTag = GOLDEN_PAYLOAD_EMAIL.replace('6304', '6305');
    expect(verifyPixPayload(withoutTag)).toBe(false);
  });
});

describe('generatePixPayload', () => {
  it('reproduces the golden payload for an email key with amount and description', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      amountCents: 15000,
      txid: 'MEDPIX20261219001',
      description: 'Sinal consulta',
    });
    expect(result.payload).toBe(GOLDEN_PAYLOAD_EMAIL);
    expect(result.txid).toBe('MEDPIX20261219001');
    expect(result.keyType).toBe('email');
    expect(result.merchantName).toBe('CLINICA MEDICSPRO');
    expect(result.merchantCity).toBe('SAO PAULO');
    expect(verifyPixPayload(result.payload)).toBe(true);
  });

  it('reproduces the golden payload for a phone key without amount or description', () => {
    const result = generatePixPayload({
      key: '+55 11 99999-8888',
      merchantName: 'Clínica São José',
      merchantCity: 'Belo Horizonte',
      amountCents: 0,
      txid: 'medpix2026abc',
      description: '',
    });
    expect(result.payload).toBe(GOLDEN_PAYLOAD_PHONE);
    expect(result.keyType).toBe('telefone');
    expect(result.normalizedKey).toBe('+5511999998888');
    expect(result.amountCents).toBe(0);
  });

  it('omits tag 54 when the amount is zero and includes it with cents otherwise', () => {
    const withoutAmount = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      amountCents: 0,
      txid: 'MEDPIX20261219002',
    });
    expect(topLevelFields(withoutAmount.payload)['54']).toBeUndefined();
    expect(verifyPixPayload(withoutAmount.payload)).toBe(true);

    const withAmount = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      amountCents: 123456,
      txid: 'MEDPIX20261219003',
    });
    expect(topLevelFields(withAmount.payload)['54']).toBe('1234.56');
    expect(withAmount.amountCents).toBe(123456);
    expect(verifyPixPayload(withAmount.payload)).toBe(true);
  });

  it('cleans an invalid txid to [A-Za-z0-9]', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      txid: 'med-pix/2026 12@#',
    });
    expect(result.txid).toBe('medpix202612');
    expect(result.txid).toMatch(/^[A-Za-z0-9]+$/);
  });

  it('truncates a custom txid to 25 characters', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      txid: 'T'.repeat(30),
    });
    expect(result.txid).toBe('T'.repeat(25));
    expect(result.txid.length).toBe(25);
  });

  it('falls back to *** when the txid has no alphanumeric character', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      txid: '---///',
    });
    expect(result.txid).toBe('***');
    expect(topLevelFields(result.payload)['62']).toBe('0503***');
  });

  it('generates a valid MEDPIX txid when none is supplied', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
    });
    expect(result.txid).toMatch(/^[A-Z0-9]{1,25}$/);
    expect(result.txid.startsWith('MEDPIX')).toBe(true);
    expect(verifyPixPayload(result.payload)).toBe(true);
  });

  it('uppercases merchant fields and applies MEDICSPRO as the name fallback', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: '',
      merchantCity: '',
    });
    expect(result.merchantName).toBe('MEDICSPRO');
    expect(result.merchantCity).toBe('SAO PAULO');
    expect(topLevelFields(result.payload)['59']).toBe('MEDICSPRO');
  });

  it('propagates the key validation error for an empty key', () => {
    expect(() =>
      generatePixPayload({
        key: '',
        merchantName: 'Clinica MedicsPro',
        merchantCity: 'Sao Paulo',
      }),
    ).toThrow('Chave Pix obrigatoria para gerar BR Code.');
  });

  it('truncates the description to the room left inside the 99-byte tag 26', () => {
    const result = generatePixPayload({
      key: 'clinica@medicspro.com.br',
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      txid: 'MEDPIX20261219004',
      description: 'a'.repeat(80),
    });
    const accountInfo = topLevelFields(result.payload)['26'];
    expect(accountInfo).toContain('br.gov.bcb.pix');
    // 18 bytes de GUI + 28 de chave + 4 de cabecalho do campo 02 deixam 49 bytes para a descricao.
    expect(accountInfo).toContain('0249' + 'a'.repeat(49));
    expect(accountInfo.length).toBe(99);
    expect(verifyPixPayload(result.payload)).toBe(true);
  });

  it('drops the description when a maximum-length email key leaves no room for it', () => {
    const longEmail = `${'a'.repeat(60)}@medicspro.com.br`.slice(0, 77);
    const result = generatePixPayload({
      key: longEmail,
      merchantName: 'Clinica MedicsPro',
      merchantCity: 'Sao Paulo',
      txid: 'MEDPIX20261219005',
      description: 'Sinal',
    });
    const accountInfo = topLevelFields(result.payload)['26'];
    expect(accountInfo).toContain('br.gov.bcb.pix');
    expect(accountInfo).not.toContain('Sinal');
    expect(verifyPixPayload(result.payload)).toBe(true);
  });
});
