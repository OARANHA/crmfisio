import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { FinancialTransaction } from '../lib/types';

const testState = vi.hoisted(() => ({ loadSettings: vi.fn() }));

vi.mock('../lib/clinicPix', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/clinicPix')>();
  return { ...actual, loadClinicPixSettings: testState.loadSettings };
});

vi.mock('../lib/ui', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/ui')>();
  return {
    ...actual,
    Modal: ({ open, title, children }: { open?: boolean; title?: string; children?: ReactNode }) => (
      open ? <div data-testid="pix-modal"><h2>{title}</h2>{children}</div> : null
    ),
  };
});

import { PixChargeModal } from './PixChargeModal';
import { verifyPixPayload } from '../lib/pix';

const transaction: FinancialTransaction = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  tipo: 'receber',
  descricao: 'Sessão de fisioterapia',
  categoria: 'Atendimento',
  valor: 25050,
  vencimento: '2026-12-20',
  status: 'pendente',
  pacienteId: 'patient-1',
  metodo: null,
  paidAt: null,
};

const settings = {
  clinicId: 'clinic-a',
  pixKey: '12345678909',
  keyType: 'cpf' as const,
  merchantName: 'CLINICA SAO JOSE',
  merchantCity: 'SAO PAULO',
  updatedAt: null,
};

let renderer: ReactTestRenderer | null = null;
let onClose: ReturnType<typeof vi.fn>;

async function renderModal(): Promise<ReactTestRenderer> {
  await act(async () => {
    renderer = create(<PixChargeModal transaction={transaction} patientName="Maria Silva" onClose={onClose} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return renderer!;
}

function buttonByText(root: ReactTestRenderer, text: string) {
  return root.root.findAllByType('button').find((button) => button.children.includes(text));
}

beforeEach(() => {
  testState.loadSettings.mockReset();
  onClose = vi.fn();
});

afterEach(() => {
  act(() => { renderer?.unmount(); });
  renderer = null;
  vi.restoreAllMocks();
});

describe('PixChargeModal', () => {
  it('gera o BR Code do valor do lançamento e copia o código Pix', async () => {
    testState.loadSettings.mockResolvedValue(settings);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    const r = await renderModal();
    const rendered = JSON.stringify(r.toJSON());

    expect(rendered).toContain('Cobrar via Pix');
    expect(rendered).toContain('Sessão de fisioterapia');
    expect(rendered).toContain('Maria Silva');
    expect(rendered).toContain('250,50');
    expect(rendered).toContain('CLINICA SAO JOSE');

    const textarea = r.root.findByProps({ 'aria-label': 'Código Pix copia-e-cola' });
    expect(textarea.props.readOnly).toBe(true);
    expect(verifyPixPayload(textarea.props.value)).toBe(true);
    expect(textarea.props.value).toContain('5406250.50');
    expect(textarea.props.value).toContain('MED550E8400E29B41D4A71644');

    const copy = buttonByText(r, 'Copiar código Pix');
    expect(copy).toBeTruthy();
    await act(async () => { await copy?.props.onClick(); });
    expect(writeText).toHaveBeenCalledWith(textarea.props.value);
    expect(JSON.stringify(r.toJSON())).toContain('Código Pix copiado.');
  });

  it('explica o que fazer quando a clínica ainda não configurou a chave', async () => {
    testState.loadSettings.mockResolvedValue(null);
    const r = await renderModal();
    const rendered = JSON.stringify(r.toJSON());

    expect(rendered).toContain('ainda não tem chave Pix configurada');
    expect(r.root.findAllByProps({ 'aria-label': 'Código Pix copia-e-cola' })).toHaveLength(0);
    expect(buttonByText(r, 'Copiar código Pix')).toBeUndefined();
    expect(buttonByText(r, 'Fechar')).toBeTruthy();
  });

  it('mostra erro de carregamento e permite tentar novamente', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    testState.loadSettings.mockRejectedValueOnce(new Error('rpc fora')).mockResolvedValueOnce(settings);
    const r = await renderModal();

    expect(JSON.stringify(r.toJSON())).toContain('Não foi possível carregar a configuração de Pix');
    const retry = buttonByText(r, 'Tentar novamente');
    expect(retry).toBeTruthy();
    await act(async () => {
      retry?.props.onClick();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(JSON.stringify(r.toJSON())).toContain('Copiar código Pix');
    expect(consoleError).toHaveBeenCalled();
  });
});
