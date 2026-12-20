import { describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient', () => ({ supabase: {} }));

import { buildClinicPixCharge, normalizeClinicPixInput, pixTxidForTransaction } from './clinicPix';
import { verifyPixPayload } from './pix';

describe('clinicPix: normalização da configuração', () => {
  it('normaliza CPF mascarado e detecta o tipo', () => {
    expect(normalizeClinicPixInput({
      pixKey: '123.456.789-09',
      keyType: 'auto',
      merchantName: 'Clínica São José',
      merchantCity: 'São Paulo',
    })).toEqual({
      pixKey: '12345678909',
      keyType: 'cpf',
      merchantName: 'CLINICA SAO JOSE',
      merchantCity: 'SAO PAULO',
    });
  });

  it('normaliza telefone com máscara para E.164 com +55', () => {
    expect(normalizeClinicPixInput({
      pixKey: '(11) 99999-8888',
      keyType: 'auto',
      merchantName: 'Clínica A',
      merchantCity: 'Campinas',
    })).toMatchObject({ pixKey: '+5511999998888', keyType: 'telefone' });
  });

  it('respeita o tipo escolhido quando o número é ambíguo', () => {
    expect(normalizeClinicPixInput({
      pixKey: '11999998888',
      keyType: 'telefone',
      merchantName: 'Clínica A',
      merchantCity: 'Campinas',
    })).toMatchObject({ pixKey: '+5511999998888', keyType: 'telefone' });
  });

  it('normaliza CNPJ, e-mail e chave aleatória', () => {
    expect(normalizeClinicPixInput({ pixKey: '12.345.678/0001-95', keyType: 'auto', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toMatchObject({ pixKey: '12345678000195', keyType: 'cnpj' });
    expect(normalizeClinicPixInput({ pixKey: 'Contato@Clinica.COM.BR', keyType: 'auto', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toMatchObject({ pixKey: 'contato@clinica.com.br', keyType: 'email' });
    expect(normalizeClinicPixInput({ pixKey: 'e2e1c0de-0000-4000-8000-000000000001', keyType: 'auto', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toMatchObject({ pixKey: 'e2e1c0de-0000-4000-8000-000000000001', keyType: 'aleatoria' });
  });

  it('limita nome e cidade aos tamanhos do BR Code', () => {
    const out = normalizeClinicPixInput({
      pixKey: 'contato@clinica.com.br',
      keyType: 'email',
      merchantName: 'Clínica Brasileira de Fisioterapia e Reabilitação Integrada',
      merchantCity: 'São José dos Campos',
    });
    expect(out.merchantName.length).toBeLessThanOrEqual(25);
    expect(out.merchantCity).toBe('SAO JOSE DOS CA');
    expect(out.merchantCity.length).toBeLessThanOrEqual(15);
  });

  it('rejeita chave inválida, campos vazios e e-mail com espaço', () => {
    expect(() => normalizeClinicPixInput({ pixKey: '123', keyType: 'cpf', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toThrow('CPF invalida');
    expect(() => normalizeClinicPixInput({ pixKey: '', keyType: 'auto', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toThrow('Chave Pix obrigatoria');
    expect(() => normalizeClinicPixInput({ pixKey: 'a@b.com', keyType: 'email', merchantName: '   ', merchantCity: 'Rio' }))
      .toThrow('Informe o nome do recebedor.');
    expect(() => normalizeClinicPixInput({ pixKey: 'a@b.com', keyType: 'email', merchantName: 'Clínica A', merchantCity: '   ' }))
      .toThrow('Informe a cidade do recebedor.');
    expect(() => normalizeClinicPixInput({ pixKey: 'a b@c.com', keyType: 'email', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toThrow('Chave Pix e-mail inválida.');
    expect(() => normalizeClinicPixInput({ pixKey: 'chave com espaco', keyType: 'auto', merchantName: 'Clínica A', merchantCity: 'Rio' }))
      .toThrow('Chave Pix aleatória inválida.');
  });
});

describe('clinicPix: cobrança BR Code', () => {
  const settings = {
    pixKey: '12345678909',
    keyType: 'cpf' as const,
    merchantName: 'CLINICA SAO JOSE',
    merchantCity: 'SAO PAULO',
  };
  const txId = '550e8400-e29b-41d4-a716-446655440000';

  it('gera payload válido com valor exato em centavos e txid determinístico', () => {
    const txid = pixTxidForTransaction(txId);
    expect(txid).toBe('MED550E8400E29B41D4A71644');
    expect(txid).toHaveLength(25);

    const first = buildClinicPixCharge(settings, { amountCents: 25050, txid, description: 'Sessão de fisioterapia' });
    const second = buildClinicPixCharge(settings, { amountCents: 25050, txid, description: 'Sessão de fisioterapia' });

    expect(verifyPixPayload(first.payload)).toBe(true);
    expect(first.amountCents).toBe(25050);
    expect(first.txid).toBe(txid);
    expect(first.payload).toContain('5406250.50');
    expect(first.payload).toContain('MED550E8400E29B41D4A71644');
    expect(first.payload).toBe(second.payload);
  });

  it('arredonda centavos e recusa valor zero ou negativo', () => {
    const out = buildClinicPixCharge(settings, { amountCents: 19999.6, txid: 'MEDTESTE' });
    expect(out.amountCents).toBe(20000);
    expect(verifyPixPayload(out.payload)).toBe(true);
    expect(() => buildClinicPixCharge(settings, { amountCents: 0, txid: 'MEDTESTE' })).toThrow('maior que zero');
    expect(() => buildClinicPixCharge(settings, { amountCents: -1, txid: 'MEDTESTE' })).toThrow('maior que zero');
  });

  it('não quebra com descrição longa (BR Code limita o campo 26-02)', () => {
    const out = buildClinicPixCharge(settings, {
      amountCents: 5000,
      txid: 'MEDTESTE',
      description: 'Descrição muito longa '.repeat(10),
    });
    expect(verifyPixPayload(out.payload)).toBe(true);
  });
});
