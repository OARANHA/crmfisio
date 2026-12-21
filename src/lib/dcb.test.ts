import { describe, expect, it } from 'vitest';
import {
  DCB_CATALOG,
  PRESCRIPTION_TYPES,
  PRESCRIPTION_TYPE_META,
  evaluateControlledPrescription,
  searchDcbCatalog,
  type DcbCatalogItem,
  type PrescriptionContext,
  type PrescriptionEvaluation,
  type PrescriptionType,
} from './dcb';

const FULL_CONTEXT: PrescriptionContext = {
  patientAddress: 'Rua das Flores, 100',
  signerRegistry: 'CRM-SP 123456',
  clinicAddress: 'Av. Paulista, 1000',
};

const codes = (items: readonly DcbCatalogItem[]): string[] => items.map((item) => item.dcbCode);

describe('dcb catalog', () => {
  it('keeps the 39 item catalog in the original order', () => {
    expect(DCB_CATALOG).toHaveLength(39);
    expect(DCB_CATALOG[0]).toMatchObject({ dcbCode: '02799', dcbName: 'Dipirona monoidratada' });
    expect(DCB_CATALOG[1]).toMatchObject({ dcbCode: '06827', dcbName: 'Paracetamol' });
    expect(DCB_CATALOG[DCB_CATALOG.length - 1]).toMatchObject({ dcbCode: '06694', dcbName: 'Cloridrato de oxicodona' });
    expect(new Set(codes(DCB_CATALOG)).size).toBe(39);
  });

  it('locks the full regulatory catalog content in order', () => {
    expect(
      DCB_CATALOG.map(
        (i) =>
          `${i.dcbCode}|${i.dcbName}|${i.prescriptionType}|${i.anvisaList}|${i.synonyms.join(',')}|${i.defaultConcentration}|${i.defaultForm}|${i.defaultRoute}`,
      ),
    ).toMatchInlineSnapshot(`
      [
        "02799|Dipirona monoidratada|simples|MIP / Simples|dipirona,novalgina,metamizol,dorflex|500 mg|Comprimido|Oral",
        "06827|Paracetamol|simples|MIP / Simples|tylenol,acetaminofeno|500 mg|Comprimido|Oral",
        "04579|Ibuprofeno|simples|Tarja Vermelha|advil,alivium|600 mg|Comprimido|Oral",
        "00147|Ácido acetilsalicílico|simples|MIP / Simples|aas,aspirina,somalgin|100 mg|Comprimido|Oral",
        "02678|Diclofenaco sódico|simples|Tarja Vermelha|voltaren,cataflam|50 mg|Comprimido|Oral",
        "05327|Losartana potássica|simples|Tarja Vermelha|cozaar,aradois|50 mg|Comprimido|Oral",
        "03382|Maleato de enalapril|simples|Tarja Vermelha|enalapril,renitec|10 mg|Comprimido|Oral",
        "00789|Besilato de anlodipino|simples|Tarja Vermelha|anlodipino,norvasc|5 mg|Comprimido|Oral",
        "01032|Atenolol|simples|Tarja Vermelha|atenol|50 mg|Comprimido|Oral",
        "00908|Atorvastatina cálcica|simples|Tarja Vermelha|lipitor,citalor|20 mg|Comprimido|Oral",
        "05768|Cloridrato de metformina|simples|Tarja Vermelha|metformina,glifage|850 mg|Comprimido|Oral",
        "06629|Omeprazol|simples|Tarja Vermelha|losec,peprazol|20 mg|Cápsula|Oral",
        "04917|Levotiroxina sódica|simples|Tarja Vermelha|puran t4,euthyrox,synthroid|50 mcg|Comprimido|Oral",
        "00936|Cloridrato de amiodarona|simples|Tarja Vermelha|amiodarona,ancoron,atlansil|200 mg|Comprimido|Oral",
        "07685|Rivaroxabana|simples|Tarja Vermelha|xarelto|20 mg|Comprimido|Oral",
        "08989|Varfarina sódica|simples|Tarja Vermelha|marevan,coumadin|5 mg|Comprimido|Oral",
        "00733|Amoxicilina|antimicrobiano|Antimicrobiano (RDC 471/2021)|amoxil,clavulin|500 mg|Cápsula|Oral",
        "00734|Amoxicilina + clavulanato de potássio|antimicrobiano|Antimicrobiano (RDC 471/2021)|clavulin,amoxicilina clavulanato|875 mg + 125 mg|Comprimido|Oral",
        "00994|Azitromicina di-hidratada|antimicrobiano|Antimicrobiano (RDC 471/2021)|azitromicina,astro,zitromax|500 mg|Comprimido|Oral",
        "02057|Cloridrato de ciprofloxacino|antimicrobiano|Antimicrobiano (RDC 471/2021)|ciprofloxacino,cipro|500 mg|Comprimido|Oral",
        "01881|Cefalexina|antimicrobiano|Antimicrobiano (RDC 471/2021)|keflex|500 mg|Cápsula|Oral",
        "08190|Sulfametoxazol + trimetoprima|antimicrobiano|Antimicrobiano (RDC 471/2021)|bactrim,sulfa|800 mg + 160 mg|Comprimido|Oral",
        "07921|Cloridrato de sertralina|controle_especial_c1|C1 (Port. 344/98)|sertralina,zoloft,assert|50 mg|Comprimido|Oral",
        "04133|Cloridrato de fluoxetina|controle_especial_c1|C1 (Port. 344/98)|fluoxetina,prozac,daforin|20 mg|Cápsula|Oral",
        "03472|Oxalato de escitalopram|controle_especial_c1|C1 (Port. 344/98)|escitalopram,lexapro,exodus|10 mg|Comprimido|Oral",
        "01715|Carbamazepina|controle_especial_c1|C1 (Port. 344/98)|tegretol|200 mg|Comprimido|Oral",
        "07323|Pregabalina|controle_especial_c1|C1 (Port. 344/98)|lyrica,prebictal|75 mg|Cápsula|Oral",
        "08771|Cloridrato de tramadol|controle_especial_c1|A2 / C1 até 100 mg (Port. 344/98)|tramadol,tramal|50 mg|Cápsula|Oral",
        "02247|Fosfato de codeína|controle_especial_c1|A2 / C1 até 100 mg (Port. 344/98)|codeina,paco,tylex|30 mg|Comprimido|Oral",
        "04422|Haloperidol|controle_especial_c1|C1 (Port. 344/98)|haldol|5 mg|Comprimido|Oral",
        "02581|Clonazepam|notificacao_b|B1 (Port. 344/98)|rivotril|2 mg|Comprimido|Oral",
        "00563|Alprazolam|notificacao_b|B1 (Port. 344/98)|frontal,apraz|0,5 mg|Comprimido|Oral",
        "03234|Diazepam|notificacao_b|B1 (Port. 344/98)|valium,dienpax|10 mg|Comprimido|Oral",
        "01511|Bromazepam|notificacao_b|B1 (Port. 344/98)|lexotan,somalium|3 mg|Comprimido|Oral",
        "09281|Hemitartarato de zolpidem|notificacao_b|B1 (Port. 344/98 — RDC 871/2024)|zolpidem,stilnox,patz|10 mg|Comprimido|Oral",
        "05793|Cloridrato de metilfenidato|notificacao_a|A3 (Port. 344/98)|metilfenidato,ritalina,concerta|10 mg|Comprimido|Oral",
        "05226|Dimesilato de lisdexanfetamina|notificacao_a|A3 (Port. 344/98)|lisdexanfetamina,venvanse,juneve|30 mg|Cápsula|Oral",
        "05917|Sulfato de morfina|notificacao_a|A1 (Port. 344/98)|morfina,dimorf|10 mg|Comprimido|Oral",
        "06694|Cloridrato de oxicodona|notificacao_a|A1 (Port. 344/98)|oxicodona,oxycontin,oxypynal|10 mg|Comprimido|Oral",
      ]
    `);
  });

  it('declares the five prescription types and their metadata', () => {
    expect(Array.from(PRESCRIPTION_TYPES)).toEqual([
      'simples',
      'antimicrobiano',
      'controle_especial_c1',
      'notificacao_b',
      'notificacao_a',
    ]);
    for (const type of PRESCRIPTION_TYPES) {
      expect(PRESCRIPTION_TYPE_META[type].code).toBe(type);
      expect(PRESCRIPTION_TYPE_META[type].label.length).toBeGreaterThan(0);
      expect(PRESCRIPTION_TYPE_META[type].legalBasis.length).toBeGreaterThan(0);
    }
  });

  it('pins label, legalBasis and colorBand of each type verbatim', () => {
    expect(PRESCRIPTION_TYPE_META).toEqual({
      simples: {
        code: 'simples',
        label: 'Receita Simples',
        copies: 1,
        validityDays: null,
        requiresNotificationNumber: false,
        requiresBuyerBlock: false,
        colorBand: 'none',
        legalBasis: 'Prescrição ambulatorial comum (1 via).',
      },
      antimicrobiano: {
        code: 'antimicrobiano',
        label: 'Receita de Antimicrobiano (2 vias)',
        copies: 2,
        validityDays: 10,
        requiresNotificationNumber: false,
        requiresBuyerBlock: true,
        colorBand: 'none',
        legalBasis:
          'RDC ANVISA nº 471/2021 — validade de 10 dias a partir da emissão, 2 vias (1ª Retenção Farmácia / 2ª Paciente).',
      },
      controle_especial_c1: {
        code: 'controle_especial_c1',
        label: 'Receita de Controle Especial — Lista C1 (2 vias)',
        copies: 2,
        validityDays: 30,
        requiresNotificationNumber: false,
        requiresBuyerBlock: true,
        colorBand: 'c1',
        legalBasis:
          'Portaria SVS/MS nº 344/1998 (Lista C1) — validade de 30 dias, 2 vias (1ª Retenção Farmácia / 2ª Orientação ao Paciente).',
      },
      notificacao_b: {
        code: 'notificacao_b',
        label: 'Notificação de Receita B (Azul — Psicotrópicos)',
        copies: 1,
        validityDays: 30,
        requiresNotificationNumber: true,
        requiresBuyerBlock: true,
        colorBand: 'blue',
        legalBasis:
          'Portaria SVS/MS nº 344/1998 (Listas B1/B2) — validade de 30 dias. Requer numeração autorizada pela Vigilância Sanitária.',
      },
      notificacao_a: {
        code: 'notificacao_a',
        label: 'Notificação de Receita A (Amarela — Entorpecentes)',
        copies: 1,
        validityDays: 30,
        requiresNotificationNumber: true,
        requiresBuyerBlock: true,
        colorBand: 'yellow',
        legalBasis:
          'Portaria SVS/MS nº 344/1998 (Listas A1/A2/A3) — validade de 30 dias. Requer numeração autorizada pela Vigilância Sanitária.',
      },
    });
  });

  it('keeps the regulatory numbers of each type', () => {
    expect(PRESCRIPTION_TYPE_META.simples).toMatchObject({
      copies: 1, validityDays: null, requiresNotificationNumber: false, requiresBuyerBlock: false, colorBand: 'none',
    });
    expect(PRESCRIPTION_TYPE_META.antimicrobiano).toMatchObject({
      copies: 2, validityDays: 10, requiresNotificationNumber: false, requiresBuyerBlock: true, colorBand: 'none',
    });
    expect(PRESCRIPTION_TYPE_META.controle_especial_c1).toMatchObject({
      copies: 2, validityDays: 30, requiresNotificationNumber: false, requiresBuyerBlock: true, colorBand: 'c1',
    });
    expect(PRESCRIPTION_TYPE_META.notificacao_b).toMatchObject({
      copies: 1, validityDays: 30, requiresNotificationNumber: true, requiresBuyerBlock: true, colorBand: 'blue',
    });
    expect(PRESCRIPTION_TYPE_META.notificacao_a).toMatchObject({
      copies: 1, validityDays: 30, requiresNotificationNumber: true, requiresBuyerBlock: true, colorBand: 'yellow',
    });
  });

  it('only uses known prescription types in the catalog', () => {
    for (const item of DCB_CATALOG) {
      expect(PRESCRIPTION_TYPES.has(item.prescriptionType)).toBe(true);
      expect(item.synonyms.length).toBeGreaterThan(0);
      expect(item.defaultConcentration.length).toBeGreaterThan(0);
    }
  });
});

describe('searchDcbCatalog', () => {
  it('finds Dipirona by the commercial synonym', () => {
    const result = searchDcbCatalog('dipirona');
    expect(result).toHaveLength(1);
    expect(result[0].dcbCode).toBe('02799');
    expect(result[0].dcbName).toBe('Dipirona monoidratada');
  });

  it('finds Paracetamol by the brand name Tylenol', () => {
    const result = searchDcbCatalog('tylenol');
    expect(result.map((item) => item.dcbCode)).toEqual(['06827']);
    expect(result[0].dcbName).toBe('Paracetamol');
  });

  it('returns an empty list for unknown terms', () => {
    expect(searchDcbCatalog('xyznaoexiste')).toEqual([]);
  });

  it('returns the first items when the query is empty and respects the limit', () => {
    expect(searchDcbCatalog('', 5)).toHaveLength(5);
    expect(codes(searchDcbCatalog('', 5))).toEqual(['02799', '06827', '04579', '00147', '02678']);
    expect(searchDcbCatalog('', 0)).toHaveLength(15);
    expect(searchDcbCatalog('', -1)).toHaveLength(1);
    expect(searchDcbCatalog('', 999)).toHaveLength(39);
  });

  it('is case, accent and whitespace insensitive', () => {
    expect(codes(searchDcbCatalog('  ÁCIDO  '))).toEqual(['00147']);
    expect(codes(searchDcbCatalog('acido'))).toEqual(['00147']);
    expect(codes(searchDcbCatalog('DIPIRONA'))).toEqual(['02799']);
  });

  it('finds by the DCB code', () => {
    expect(codes(searchDcbCatalog('02799'))).toEqual(['02799']);
    expect(codes(searchDcbCatalog('02581'))).toEqual(['02581']);
  });

  it('ranks exact matches before partial matches', () => {
    const result = searchDcbCatalog('a');
    expect(result).toHaveLength(15);
    expect(codes(result)[0]).toBe('00147');
  });

  it('does not match terms that only exist inside a word', () => {
    expect(searchDcbCatalog('pira')).toEqual([]);
  });
});

describe('evaluateControlledPrescription', () => {
  it('defaults to simple prescription with no items and no context', () => {
    const evaluation: PrescriptionEvaluation = evaluateControlledPrescription([], {});
    expect(evaluation.primaryType).toBe('simples');
    expect(evaluation.typesFound).toEqual([]);
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.warnings).toEqual([]);
    expect(evaluation.meta.code).toBe('simples');
  });

  it('treats an unknown prescription type as simple', () => {
    const evaluation = evaluateControlledPrescription([{ prescriptionType: 'banana' }]);
    expect(evaluation.primaryType).toBe('simples');
    expect(evaluation.typesFound).toEqual(['simples']);
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.warnings).toEqual([]);
  });

  it('maps an empty type to simple as well', () => {
    const evaluation = evaluateControlledPrescription([{}]);
    expect(evaluation.primaryType).toBe('simples');
    expect(evaluation.typesFound).toEqual(['simples']);
    expect(evaluation.warnings).toEqual([]);
  });

  it('requires the notification number, addresses and registry for type B', () => {
    const evaluation = evaluateControlledPrescription([{ prescriptionType: 'notificacao_b' }]);
    expect(evaluation.primaryType).toBe('notificacao_b');
    expect(evaluation.typesFound).toEqual(['notificacao_b']);
    expect(evaluation.missingFields).toEqual([
      'notificationNumber',
      'patientAddress',
      'signerRegistry',
      'clinicAddress',
    ]);
    expect(evaluation.warnings).toHaveLength(4);
    expect(evaluation.warnings[0]).toContain('Falta o número da Notificação de Receita');
    expect(evaluation.meta.copies).toBe(1);
    expect(evaluation.meta.validityDays).toBe(30);
  });

  it('satisfies a type B prescription when the notification number and context are present', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_b', notificationNumber: '123456' }],
      FULL_CONTEXT,
    );
    expect(evaluation.primaryType).toBe('notificacao_b');
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.warnings).toEqual([]);
  });

  it('ignores a blank notification number and blank context fields', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_b', notificationNumber: '   ' }],
      { patientAddress: '   ', signerRegistry: ' ', clinicAddress: '' },
    );
    expect(evaluation.missingFields).toEqual([
      'notificationNumber',
      'patientAddress',
      'signerRegistry',
      'clinicAddress',
    ]);
    expect(evaluation.warnings).toHaveLength(4);
  });

  it('only accepts the notification number of the primary type', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_b' }, { prescriptionType: 'notificacao_a', notificationNumber: 'X' }],
      FULL_CONTEXT,
    );
    expect(evaluation.primaryType).toBe('notificacao_a');
    expect(evaluation.typesFound).toEqual(['notificacao_b', 'notificacao_a']);
    // O número está na receita A, que é o tipo primário: a exigência é atendida.
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.warnings[0]).toContain('Mistura de classes controladas');
    expect(evaluation.warnings).toHaveLength(1);

    // Já o número lançado na receita B não atende à notificação A.
    const numberOnB = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_b', notificationNumber: 'X' }, { prescriptionType: 'notificacao_a' }],
      FULL_CONTEXT,
    );
    expect(numberOnB.primaryType).toBe('notificacao_a');
    expect(numberOnB.missingFields).toEqual(['notificationNumber']);
    expect(numberOnB.warnings).toHaveLength(2);
  });

  it('warns about mixing A with C1 and keeps both types', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_a' }, { prescriptionType: 'controle_especial_c1' }],
    );
    expect(evaluation.primaryType).toBe('notificacao_a');
    expect(evaluation.warnings[0]).toContain('Mistura de classes controladas');
    expect(evaluation.warnings).toHaveLength(5);
    expect(evaluation.missingFields).toEqual([
      'notificationNumber',
      'patientAddress',
      'signerRegistry',
      'clinicAddress',
    ]);
    expect(evaluation.typesFound).toHaveLength(2);
    expect(evaluation.typesFound).toContain('notificacao_a');
    expect(evaluation.typesFound).toContain('controle_especial_c1');
  });

  it('does not warn about mixing simple with C1', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'simples' }, { prescriptionType: 'controle_especial_c1' }],
    );
    expect(evaluation.primaryType).toBe('controle_especial_c1');
    expect(evaluation.warnings.some((warning) => warning.includes('Mistura'))).toBe(false);
    expect(evaluation.missingFields).toEqual(['patientAddress', 'signerRegistry', 'clinicAddress']);
  });

  it('requires two copies and 10 days validity for antimicrobials without asking a notification number', () => {
    const evaluation = evaluateControlledPrescription([{ prescriptionType: 'antimicrobiano' }]);
    expect(evaluation.primaryType).toBe('antimicrobiano');
    expect(evaluation.meta.copies).toBe(2);
    expect(evaluation.meta.validityDays).toBe(10);
    expect(evaluation.meta.requiresNotificationNumber).toBe(false);
    expect(evaluation.meta.requiresBuyerBlock).toBe(true);
    expect(evaluation.missingFields).toEqual(['patientAddress', 'signerRegistry', 'clinicAddress']);
    expect(evaluation.missingFields).not.toContain('notificationNumber');
    expect(evaluation.warnings).toHaveLength(3);
  });

  it('passes a C1 prescription when the context is complete', () => {
    const evaluation = evaluateControlledPrescription(
      [{ prescriptionType: 'controle_especial_c1' }],
      FULL_CONTEXT,
    );
    expect(evaluation.primaryType).toBe('controle_especial_c1');
    expect(evaluation.missingFields).toEqual([]);
    expect(evaluation.warnings).toEqual([]);
  });

  it('picks the highest priority type among the items', () => {
    const ordered: PrescriptionType[] = ['simples', 'antimicrobiano', 'controle_especial_c1', 'notificacao_b', 'notificacao_a'];
    for (let index = 0; index < ordered.length; index += 1) {
      const items = ordered.slice(0, index + 1).map((prescriptionType) => ({ prescriptionType }));
      const evaluation = evaluateControlledPrescription(items, FULL_CONTEXT);
      expect(evaluation.primaryType).toBe(ordered[index]);
    }
  });

  it('is not affected by the order the items are listed', () => {
    const forward = evaluateControlledPrescription(
      [{ prescriptionType: 'notificacao_a' }, { prescriptionType: 'antimicrobiano' }],
      FULL_CONTEXT,
    );
    const reversed = evaluateControlledPrescription(
      [{ prescriptionType: 'antimicrobiano' }, { prescriptionType: 'notificacao_a' }],
      FULL_CONTEXT,
    );
    expect(forward.primaryType).toBe('notificacao_a');
    expect(reversed.primaryType).toBe('notificacao_a');
    expect(forward.missingFields).toEqual(reversed.missingFields);
    expect(forward.warnings).toEqual(reversed.warnings);
  });

  it('accepts a missing context argument', () => {
    const evaluation = evaluateControlledPrescription([{ prescriptionType: 'antimicrobiano' }]);
    expect(evaluation.missingFields).toEqual(['patientAddress', 'signerRegistry', 'clinicAddress']);
  });
});
