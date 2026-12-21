import { describe, expect, it } from 'vitest';
import {
  BPA_CRLF,
  BPA_HEADER_LENGTH,
  BPA_ORIGIN,
  BPA_RECORD_LENGTH,
  BPA_SHEET_SIZE,
  BPA_TEXT_ENCODING,
  BpaSerializationError,
  calculateAge,
  calculateControlField,
  encodeBpaText,
  fixedText,
  formatCompetence,
  parseNormalizedDate,
  serializeBpaIRecord,
  serializeMultipleProfessionalFile,
  serializeRemittanceHeader,
  sheetSequence,
  writeAlpha,
  writeBlank,
  writeNumeric,
  type BpaFileInput,
  type BpaFileItem,
  type BpaProfessional,
  type BpaRecordValues,
  type BpaSettings,
} from './bpaSerializer';

const SETTINGS: BpaSettings = {
  responsibleName: 'Dra. Helena Vilar',
  responsibleAcronym: 'HVL',
  responsibleDocument: '12345678909',
  destinationName: 'Secretaria Municipal de Saude',
  destinationIndicator: 'M',
  systemVersion: 'MEDICSPRO',
};

const PROFESSIONAL: BpaProfessional = {
  key: 'p1',
  cns: '700000000000001',
  cbo: '225125',
  cnes: '1234567',
  team: '0000000001',
};

const BASE_VALUES: BpaRecordValues = {
  data_atendimento: '2026-12-10',
  data_nascimento: '1985-04-20',
  cns: '700000000000002',
  cpf: null,
  codigo_procedimento: '301010002',
  sexo: 'F',
  municipio_residencia: '355030',
  cid: 'M54',
  quantidade: '1',
  carater_atendimento: '01',
  numero_autorizacao: '',
  nome: 'Maria da Silva',
  raca_cor: '01',
  etnia: '0000',
  nacionalidade: '010',
  servico: '128',
  classificacao: '001',
  cnpj: null,
  cep: null,
  codigo_logradouro: null,
  endereco: null,
  complemento: null,
  numero: null,
  bairro: null,
  telefone: null,
  email: null,
  situacao_rua: null,
};

// Vetores confirmados byte a byte contra o Pulso em https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/bpa-serializer.mjs.
const GOLDEN_HEADER =
  '01#BPA#2026120000010000011218Dra. Helena Vilar             HVL   00012345678909Secretaria Municipal de Saude           MMEDICSPRO ';
const GOLDEN_RECORD =
  '03123456720261270000000000000122512520261210001010301010002700000000000002F355030M54 04100000101             BPAMaria da Silva                19850420010000010128001                                                                                                                                                                   0000000001            ';

function singleFile(overrides: Partial<BpaRecordValues> = {}, items?: BpaFileItem[]): ReturnType<typeof serializeMultipleProfessionalFile> {
  const input: BpaFileInput = {
    competenceYear: 2026,
    competenceMonth: 12,
    settings: SETTINGS,
    items: items ?? [{ professional: PROFESSIONAL, record: { id: 'r1', sourceRow: 2, values: { ...BASE_VALUES, ...overrides } } }],
  };
  return serializeMultipleProfessionalFile(input);
}

function singleRecord(overrides: Partial<BpaRecordValues> = {}): string {
  return singleFile(overrides).content.split(BPA_CRLF)[1];
}

describe('bpaSerializer constants', () => {
  it('keeps the fixed layout contract', () => {
    expect(BPA_RECORD_LENGTH).toBe(350);
    expect(BPA_HEADER_LENGTH).toBe(130);
    expect(BPA_CRLF).toBe('\r\n');
    expect(BPA_TEXT_ENCODING).toBe('latin1');
    expect(BPA_ORIGIN).toBe('BPA');
    expect(BPA_SHEET_SIZE).toBe(99);
  });
});

describe('bpaSerializer primitives', () => {
  it('writes blanks and rejects invalid widths', () => {
    expect(writeBlank(4)).toBe('    ');
    expect(writeBlank(0)).toBe('');
    expect(() => writeBlank(-1)).toThrow(BpaSerializationError);
    expect(() => writeBlank(1.5)).toThrow('A largura do campo deve ser um inteiro não negativo.');
  });

  it('treats null, undefined and empty as blank', () => {
    expect(writeAlpha(null, 5, { field: 'x' })).toBe('     ');
    expect(writeAlpha(undefined, 5, { field: 'x' })).toBe('     ');
    expect(writeAlpha('', 5, { field: 'x' })).toBe('     ');
  });

  it('pads alpha to the right and rejects overflow', () => {
    expect(writeAlpha('AB', 5, { field: 'x' })).toBe('AB   ');
    expect(() => writeAlpha('abcdef', 5, { field: 'x' })).toThrow('Campo x possui tamanho 6; tamanho permitido 5.');
  });

  it('accepts Latin-1 accented text and rejects characters outside Latin-1', () => {
    // ç (U+00E7) e ã (U+00E3) cabem em Latin-1: não são erro.
    expect(writeAlpha('Ação', 10, { field: 'x' })).toBe('Ação      ');
    // Fora de Latin-1: letras gregas e acentos combinantes (texto em NFD).
    expect(() => writeAlpha('Ω', 10, { field: 'x' })).toThrow('Campo x contém caractere incompatível com a codificação Latin-1 do BPA.');
    expect(() => writeAlpha('A\u0301', 10, { field: 'x' })).toThrow(BpaSerializationError);
    expect(() => writeAlpha('linha\nquebrada', 30, { field: 'x' })).toThrow(BpaSerializationError);
  });

  it('normalizes and truncates fixed text', () => {
    expect(fixedText('Secretaria Municipal de Saude Extra', 30, { field: 'x' })).toBe('Secretaria Municipal de Saude ');
    expect(fixedText('De\u0301cio', 10, { field: 'x' })).toBe('Décio     ');
  });

  it('writes numeric fields with the three paddings', () => {
    expect(writeNumeric('12', 5, 'ZERO_LEFT', { field: 'x' })).toBe('00012');
    expect(writeNumeric(7, 3, 'SPACE_RIGHT', { field: 'x' })).toBe('7  ');
    expect(writeNumeric('123', 3, 'EXACT', { field: 'x' })).toBe('123');
    expect(writeNumeric('', 6, 'ZERO_LEFT', { field: 'x' })).toBe('      ');
    expect(writeNumeric(null, 6, 'ZERO_LEFT', { field: 'x' })).toBe('      ');
  });

  it('rejects non numeric, overlong and wrong sized EXACT values', () => {
    expect(() => writeNumeric('12a', 3, 'ZERO_LEFT', { field: 'x' })).toThrow('Campo x deve conter somente números; tamanho encontrado 3, tamanho permitido 3.');
    expect(() => writeNumeric('1234567', 6, 'ZERO_LEFT', { field: 'x' })).toThrow('Campo x possui tamanho 7; tamanho permitido 6.');
    expect(() => writeNumeric('12', 3, 'EXACT', { field: 'x' })).toThrow('Campo x possui tamanho 2; tamanho exigido 3.');
    expect(() => writeNumeric('1234', 3, 'EXACT', { field: 'x' })).toThrow('tamanho permitido 3');
  });

  it('encodes text as Latin-1 bytes and refuses anything wider', () => {
    expect(Array.from(encodeBpaText('Ação'))).toEqual([65, 231, 227, 111]);
    expect(encodeBpaText('')).toHaveLength(0);
    expect(() => encodeBpaText('Ω')).toThrow('O arquivo contém caractere incompatível com a codificação Latin-1 do BPA.');
    expect(BpaSerializationError).toBeInstanceOf(Function);
    expect(new BpaSerializationError('x').name).toBe('BpaSerializationError');
  });
});

describe('bpaSerializer dates and competence', () => {
  it('parses the internal date format', () => {
    expect(parseNormalizedDate('2026-12-10', { field: 'x' })).toEqual({ year: 2026, month: 12, day: 10 });
    expect(parseNormalizedDate('2028-02-29', { field: 'x' })).toEqual({ year: 2028, month: 2, day: 29 });
  });

  it('rejects invalid dates, wrong formats and non leap 29/02', () => {
    expect(() => parseNormalizedDate('2026-02-30', { field: 'x' })).toThrow('Campo x contém uma data inválida.');
    expect(() => parseNormalizedDate('2027-02-29', { field: 'x' })).toThrow('Campo x contém uma data inválida.');
    expect(() => parseNormalizedDate('30/02/2026', { field: 'x' })).toThrow('Campo x deve estar no formato interno AAAA-MM-DD.');
    expect(() => parseNormalizedDate('2026-2-3', { field: 'x' })).toThrow('Campo x deve estar no formato interno AAAA-MM-DD.');
  });

  it('computes age with birthday not yet reached', () => {
    expect(calculateAge('1985-04-20', '2026-12-10')).toBe(41);
    expect(calculateAge('1985-12-11', '2026-12-10')).toBe(40);
    expect(calculateAge('1985-12-10', '2026-12-10')).toBe(41);
    expect(calculateAge('2026-12-10', '2026-12-10')).toBe(0);
  });

  it('computes age across leap day births', () => {
    expect(calculateAge('2000-02-29', '2026-02-28')).toBe(25);
    expect(calculateAge('2000-02-29', '2026-03-01')).toBe(26);
  });

  it('refuses birth after attendance', () => {
    expect(() => calculateAge('2026-12-11', '2026-12-10')).toThrow('A data de nascimento é posterior à data de atendimento.');
    expect(() => calculateAge('2027-01-01', '2026-12-10')).toThrow(BpaSerializationError);
  });

  it('formats the competence and validates its range', () => {
    expect(formatCompetence(2026, 12)).toBe('202612');
    expect(formatCompetence(2000, 1)).toBe('200001');
    expect(formatCompetence(9999, 12)).toBe('999912');
    expect(() => formatCompetence(2026, 13)).toThrow('A competência da produção é inválida.');
    expect(() => formatCompetence(2026, 0)).toThrow('A competência da produção é inválida.');
    expect(() => formatCompetence(1999, 1)).toThrow('A competência da produção é inválida.');
    expect(() => formatCompetence(10000, 1)).toThrow('A competência da produção é inválida.');
    expect(() => formatCompetence(2026, 1.5)).toThrow('A competência da produção é inválida.');
  });

  it('distributes sheet and sequence within a professional', () => {
    expect(sheetSequence(1)).toEqual({ sheetNumber: 1, sequence: 1 });
    expect(sheetSequence(99)).toEqual({ sheetNumber: 1, sequence: 99 });
    expect(sheetSequence(100)).toEqual({ sheetNumber: 2, sequence: 1 });
    expect(sheetSequence(198)).toEqual({ sheetNumber: 2, sequence: 99 });
    expect(sheetSequence(199)).toEqual({ sheetNumber: 3, sequence: 1 });
    expect(() => sheetSequence(0)).toThrow('A posição do registro deve começar em 1.');
    expect(() => sheetSequence(-1)).toThrow('A posição do registro deve começar em 1.');
  });
});

describe('bpaSerializer control field', () => {
  const record = (id: string, sourceRow: number, quantidade: string) => ({
    id,
    sourceRow,
    values: { ...BASE_VALUES, quantidade },
  });

  it('sums PA and QT mod 1111 into 1111 + remainder', () => {
    // 301010002 % 1111 = 106; 1 % 1111 = 1 → resto 107 → 1218
    expect(calculateControlField([record('a', 2, '1')])).toBe('1218');
    // dois registros iguais: 107 + 107 = 214 → 1325
    expect(calculateControlField([record('a', 2, '1'), record('b', 3, '1')])).toBe('1325');
    // quantidades 1 e 4: 107 + 110 = 217 → 1328
    expect(calculateControlField([record('a', 2, '1'), record('b', 3, '4')])).toBe('1328');
  });

  it('wraps around 1111 (remainder 0 → 1111)', () => {
    const wrap = [
      { id: 'a', sourceRow: 2, values: { ...BASE_VALUES, codigo_procedimento: '1111', quantidade: '1' } },
    ];
    // 1111 % 1111 = 0; 1 % 1111 = 1 → resto 1 → 1112
    expect(calculateControlField(wrap)).toBe('1112');
  });

  it('requires numeric procedure and quantity within their widths', () => {
    expect(() => calculateControlField([{ id: 'a', sourceRow: 2, values: { ...BASE_VALUES, codigo_procedimento: '30101000A' } }]))
      .toThrow('Campo prd-pa do registro da linha 2 (a) é obrigatório e deve conter somente números.');
    expect(() => calculateControlField([{ id: 'a', sourceRow: 2, values: { ...BASE_VALUES, quantidade: '1234567' } }]))
      .toThrow('Campo prd-qt do registro da linha 2 (a) possui tamanho 7; tamanho permitido 6.');
  });
});

describe('bpaSerializer record and header layout', () => {
  it('reproduces the golden header and record byte for byte', () => {
    const result = singleFile();
    expect(result.control).toBe('1218');
    expect(result.recordCount).toBe(1);
    expect(result.sheetCount).toBe(1);
    expect(result.fileName).toBe('BPA-202612.txt');
    expect(result.placement).toEqual([{ id: 'r1', sheetNumber: 1, sequence: 1 }]);
    expect(result.content).toBe(`${GOLDEN_HEADER}${BPA_CRLF}${GOLDEN_RECORD}${BPA_CRLF}`);
    expect(result.bytes).toHaveLength(484);
    expect(Array.from(result.bytes.slice(0, 4))).toEqual([48, 49, 35, 66]);
    expect(result.bytes).toBeInstanceOf(Uint8Array);
  });

  it('serializes the fields at their fixed offsets', () => {
    const record = singleRecord();
    expect(record).toHaveLength(BPA_RECORD_LENGTH);
    expect(record.slice(0, 2)).toBe('03'); // ident
    expect(record.slice(2, 9)).toBe('1234567'); // cnes
    expect(record.slice(9, 15)).toBe('202612'); // competência
    expect(record.slice(15, 30)).toBe('700000000000001'); // CNS profissional
    expect(record.slice(30, 36)).toBe('225125'); // CBO
    expect(record.slice(36, 44)).toBe('20261210'); // data de atendimento
    expect(record.slice(44, 47)).toBe('001'); // folha
    expect(record.slice(47, 49)).toBe('01'); // sequência
    expect(record.slice(49, 59)).toBe('301010002'.padStart(10, '0'));
    expect(record.slice(59, 74)).toBe('700000000000002'); // CNS do paciente
    expect(record.slice(74, 75)).toBe('F'); // sexo
    expect(record.slice(75, 81)).toBe('355030'); // município
    expect(record.slice(81, 85)).toBe('M54 '); // CID
    expect(record.slice(85, 88)).toBe('041'); // idade
    expect(record.slice(88, 94)).toBe('000001'); // quantidade
    expect(record.slice(94, 96)).toBe('01'); // caráter
    expect(record.slice(96, 109)).toBe(' '.repeat(13)); // autorização vazia
    expect(record.slice(109, 112)).toBe('BPA'); // origem
    expect(record.slice(112, 142)).toBe('Maria da Silva'.padEnd(30, ' '));
    expect(record.slice(142, 150)).toBe('19850420');
    expect(record.slice(150, 152)).toBe('01'); // raça
    expect(record.slice(152, 156)).toBe('0000'); // etnia
    expect(record.slice(156, 159)).toBe('010'); // nacionalidade
    expect(record.slice(159, 162)).toBe('128'); // serviço
    expect(record.slice(162, 165)).toBe('001'); // classificação
    expect(record.slice(165, 173)).toBe(' '.repeat(8));
    expect(record.slice(173, 177)).toBe(' '.repeat(4));
    expect(record.slice(277, 288)).toBe(' '.repeat(11)); // telefone vazio
    expect(record.slice(328, 338)).toBe('0000000001'); // equipe / INE
    expect(record.slice(338, 349)).toBe(' '.repeat(11)); // CPF vazio (CNS preenchido)
    expect(record.slice(349, 350)).toBe(' ');
  });

  it('serializes the remittance header alone', () => {
    const header = serializeRemittanceHeader({
      competenceYear: 2026,
      competenceMonth: 12,
      recordCount: 1,
      sheetCount: 1,
      control: '1218',
      settings: SETTINGS,
    });
    expect(header).toHaveLength(BPA_HEADER_LENGTH);
    expect(header).toBe(GOLDEN_HEADER);
    expect(header.slice(0, 2)).toBe('01');
    expect(header.slice(2, 7)).toBe('#BPA#');
    expect(header.slice(7, 13)).toBe('202612');
    expect(header.slice(13, 19)).toBe('000001');
    expect(header.slice(19, 25)).toBe('000001');
    expect(header.slice(25, 29)).toBe('1218');
  });

  it('fills optional patient address fields and keeps their widths', () => {
    const record = singleRecord({
      cns: null,
      cpf: '12345678909',
      data_nascimento: '2000-02-29',
      numero_autorizacao: 'AUT123',
      nome: 'Joao Pedro de Albuquerque Santos', // 31 caracteres: corta para 30
      cnpj: '12345678000199',
      cep: '01310100',
      codigo_logradouro: '001',
      endereco: 'Avenida Paulista',
      complemento: 'Apto 1',
      numero: '1000',
      bairro: 'Bela Vista',
      telefone: '11987654321',
      email: 'joao@exemplo.com',
      situacao_rua: 'N',
    });
    expect(record).toHaveLength(BPA_RECORD_LENGTH);
    expect(record.slice(59, 74)).toBe(' '.repeat(15)); // CNS vazio
    expect(record.slice(96, 109)).toBe('AUT123'.padEnd(13, ' '));
    expect(record.slice(112, 142)).toBe('Joao Pedro de Albuquerque Sant');
    expect(record.slice(142, 150)).toBe('20000229'); // nascimento em ano bissexto
    expect(record.slice(173, 177)).toBe(' '.repeat(4));
    expect(record.slice(177, 191)).toBe('12345678000199');
    expect(record.slice(191, 199)).toBe('01310100');
    expect(record.slice(199, 202)).toBe('001');
    expect(record.slice(202, 232)).toBe('Avenida Paulista'.padEnd(30, ' '));
    expect(record.slice(232, 242)).toBe('Apto 1    ');
    expect(record.slice(242, 247)).toBe('1000 ');
    expect(record.slice(247, 277)).toBe('Bela Vista'.padEnd(30, ' '));
    expect(record.slice(277, 288)).toBe('11987654321');
    expect(record.slice(288, 328)).toBe('joao@exemplo.com'.padEnd(40, ' '));
    expect(record.slice(338, 349)).toBe('12345678909');
    expect(record.slice(349, 350)).toBe('N');
  });

  it('prefers CNS over CPF when both are present', () => {
    const record = singleRecord({ cns: '700000000000002', cpf: '12345678909' });
    expect(record.slice(59, 74)).toBe('700000000000002');
    expect(record.slice(338, 349)).toBe(' '.repeat(11));
    expect(record).not.toContain('12345678909');
  });

  it('pads right-aligned phone numbers with spaces', () => {
    expect(singleRecord({ telefone: '12345' }).slice(277, 288)).toBe('12345      ');
  });

  it('leaves age and birth date blank when birth date is absent', () => {
    const record = singleRecord({ data_nascimento: null });
    expect(record.slice(85, 88)).toBe('   ');
    expect(record.slice(142, 150)).toBe(' '.repeat(8));
  });

  it('accepts Latin-1 accents in names and addresses', () => {
    const record = singleRecord({ nome: 'João Silvá', endereco: 'Rua São José' });
    expect(record.slice(112, 142)).toBe('João Silvá'.padEnd(30, ' '));
    expect(record.slice(202, 232)).toBe('Rua São José'.padEnd(30, ' '));
  });

  it('crops a 31 char name to 30 before validating', () => {
    const record = singleRecord({ nome: 'A'.repeat(31) });
    expect(record.slice(112, 142)).toBe('A'.repeat(30));
    expect(singleFile({ nome: 'A'.repeat(31) }).content.split(BPA_CRLF)[1]).toBe(record);
  });

  it('reports field errors with the record label', () => {
    expect(() => singleFile({ quantidade: '1234567' })).toThrow('Campo prd-qt do registro da linha 2 (r1) possui tamanho 7; tamanho permitido 6.');
    expect(() => singleFile({ codigo_procedimento: '30101000A' })).toThrow('Campo prd-pa do registro da linha 2 (r1) é obrigatório e deve conter somente números.');
    expect(() => singleFile({ data_atendimento: null })).toThrow('Campo prd-dtaten do registro da linha 2 (r1) é obrigatório.');
    expect(() => singleFile({ data_nascimento: '2026-02-30' })).toThrow('Campo prd-dtnasc do registro da linha 2 (r1) contém uma data inválida.');
    expect(() => singleFile({ data_nascimento: '2027-01-01' })).toThrow('A data de nascimento é posterior à data de atendimento.');
    expect(() => singleFile({ sexo: 'Fem' })).toThrow('Campo prd-sexo do registro da linha 2 (r1) possui tamanho 3; tamanho permitido 1.');
    expect(() => singleFile({ nome: 'Ω' })).toThrow('Campo prd-nmpac do registro da linha 2 (r1) contém caractere incompatível com a codificação Latin-1 do BPA.');
  });

  it('serializes a record directly with an explicit production', () => {
    const record = serializeBpaIRecord(
      { cnes: '1234567', competenceYear: 2026, competenceMonth: 12, cnsProfessional: '700000000000001', cbo: '225125', team: '0000000001' },
      { id: 'r1', sourceRow: 2, sheetNumber: 1, sequence: 1, values: BASE_VALUES },
    );
    expect(record).toBe(GOLDEN_RECORD);
  });
});

describe('bpaSerializer multiple professional file', () => {
  it('refuses an empty list', () => {
    expect(() => serializeMultipleProfessionalFile({ competenceYear: 2026, competenceMonth: 12, items: [], settings: SETTINGS }))
      .toThrow('Não existem registros válidos para gerar o arquivo BPA.');
  });

  it('rolls over to a new sheet after 99 records of the same professional', () => {
    const items: BpaFileItem[] = Array.from({ length: 100 }, (_, index) => ({
      professional: PROFESSIONAL,
      record: { id: `r${index}`, sourceRow: index + 1, values: { ...BASE_VALUES, cns: '700000000000002', cpf: null } },
    }));
    const result = serializeMultipleProfessionalFile({ competenceYear: 2026, competenceMonth: 12, items, settings: SETTINGS });
    expect(result.recordCount).toBe(100);
    expect(result.sheetCount).toBe(2);
    expect(result.control).toBe('1812');
    expect(result.placement.slice(0, 2)).toEqual([
      { id: 'r0', sheetNumber: 1, sequence: 1 },
      { id: 'r1', sheetNumber: 1, sequence: 2 },
    ]);
    expect(result.placement[97]).toEqual({ id: 'r97', sheetNumber: 1, sequence: 98 });
    expect(result.placement[98]).toEqual({ id: 'r98', sheetNumber: 1, sequence: 99 });
    expect(result.placement[99]).toEqual({ id: 'r99', sheetNumber: 2, sequence: 1 });

    const lines = result.content.split(BPA_CRLF);
    expect(lines).toHaveLength(102); // cabeçalho + 100 registros + resto vazio do CRLF final
    expect(lines[101]).toBe('');
    expect(lines[1].slice(44, 49)).toBe('00101');
    expect(lines[99].slice(44, 49)).toBe('00199');
    expect(lines[100].slice(44, 49)).toBe('00201');
    expect(result.content.endsWith(BPA_CRLF)).toBe(true);
    expect(result.content.startsWith(`${serializeRemittanceHeader({
      competenceYear: 2026,
      competenceMonth: 12,
      recordCount: 100,
      sheetCount: 2,
      control: '1812',
      settings: SETTINGS,
    })}${BPA_CRLF}`)).toBe(true);
  });

  it('numbers sheets per professional and sorts by CNS, sheet and sequence', () => {
    const first: BpaProfessional = { key: 'pB', cns: '700000000000009', cbo: '225125', cnes: '1111111', team: '0000000002' };
    const second: BpaProfessional = { key: 'pA', cns: '700000000000001', cbo: '225125', cnes: '1234567', team: '0000000001' };
    const result = serializeMultipleProfessionalFile({
      competenceYear: 2026,
      competenceMonth: 12,
      settings: SETTINGS,
      items: [
        { professional: first, record: { id: 'b1', sourceRow: 1, values: BASE_VALUES } },
        { professional: second, record: { id: 'a1', sourceRow: 2, values: BASE_VALUES } },
        { professional: second, record: { id: 'a2', sourceRow: 3, values: BASE_VALUES } },
      ],
    });
    expect(result.recordCount).toBe(3);
    expect(result.sheetCount).toBe(2);
    // Cada profissional tem a própria folha 001 sequência 01, 02.
    expect(result.placement).toEqual([
      { id: 'a1', sheetNumber: 1, sequence: 1 },
      { id: 'a2', sheetNumber: 1, sequence: 2 },
      { id: 'b1', sheetNumber: 1, sequence: 1 },
    ]);
    const lines = result.content.split(BPA_CRLF);
    expect(lines[1].slice(15, 30)).toBe('700000000000001');
    expect(lines[1].slice(47, 49)).toBe('01');
    expect(lines[2].slice(15, 30)).toBe('700000000000001');
    expect(lines[2].slice(47, 49)).toBe('02');
    expect(lines[3].slice(15, 30)).toBe('700000000000009');
    expect(lines[3].slice(47, 49)).toBe('01');
    expect(lines[3].slice(2, 9)).toBe('1111111');
    expect(lines[3].slice(328, 338)).toBe('0000000002');
  });
});
