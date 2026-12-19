import { describe, expect, it } from 'vitest';
import { scoreNews2, type News2Input, type News2Result } from './news2';

const BASE: News2Input = {
  respiratoryRate: 16,
  oxygenSaturation: 97,
  saturationScale: 1,
  oxygenStatus: 'air',
  systolicBloodPressure: 120,
  pulse: 70,
  temperature: 37,
  consciousness: 'alert',
};

const ALL_MISSING = [
  'frequência respiratória',
  'SpO₂',
  'pressão sistólica',
  'pulso',
  'temperatura',
  'consciência',
  'suporte de oxigênio',
];

function scoreWith(overrides: Record<string, unknown>, field: keyof News2Result['scores']): number | undefined {
  const result = scoreNews2({ ...BASE, ...overrides });
  return result.scores[field];
}

describe('scoreNews2 — baseline', () => {
  it('scores a completely normal patient as 0 and complete', () => {
    const result: News2Result = scoreNews2(BASE);
    expect(result.complete).toBe(true);
    expect(result.total).toBe(0);
    expect(result.missing).toEqual([]);
    expect(result.anyThree).toBe(false);
    expect(result.scores).toEqual({
      respiratoryRate: 0,
      oxygenSaturation: 0,
      systolicBloodPressure: 0,
      pulse: 0,
      temperature: 0,
      consciousness: 0,
      oxygenTherapy: 0,
    });
  });

  it('does not mutate the input object', () => {
    const input: Record<string, unknown> = { ...BASE };
    const snapshot = JSON.stringify(input);
    scoreNews2(input);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
});

describe('scoreNews2 — respiratory rate', () => {
  it.each([
    [8, 3],
    [9, 1],
    [11, 1],
    [12, 0],
    [20, 0],
    [21, 2],
    [24, 2],
    [25, 3],
  ])('RR %i scores %i', (value, expected) => {
    expect(scoreWith({ respiratoryRate: value }, 'respiratoryRate')).toBe(expected);
  });
});

describe('scoreNews2 — SpO₂ Escala 1', () => {
  it.each([
    [91, 3],
    [92, 2],
    [93, 2],
    [94, 1],
    [95, 1],
    [96, 0],
    [100, 0],
    [90, 3],
  ])('SpO₂ %i scores %i', (value, expected) => {
    expect(scoreWith({ oxygenSaturation: value }, 'oxygenSaturation')).toBe(expected);
  });
});

describe('scoreNews2 — SpO₂ Escala 2', () => {
  it.each([
    [84, 2],
    [86, 1],
    [88, 0],
    [93, 0],
    [83, 3],
    [85, 2],
    [87, 1],
    [92, 0],
  ])('Escala 2 on air: SpO₂ %i scores %i', (value, expected) => {
    expect(scoreWith({ saturationScale: 2, oxygenStatus: 'air', oxygenSaturation: value }, 'oxygenSaturation')).toBe(expected);
  });

  it.each([
    [93, 1],
    [94, 1],
    [95, 2],
    [96, 2],
    [97, 3],
    [92, 0],
    [87, 1],
    [85, 2],
  ])('Escala 2 on oxygen: SpO₂ %i scores %i', (value, expected) => {
    expect(
      scoreWith({ saturationScale: 2, oxygenStatus: 'oxygen', oxygenSaturation: value }, 'oxygenSaturation'),
    ).toBe(expected);
  });

  it('still uses Escala 1 when saturationScale is absent or invalid', () => {
    expect(scoreWith({ saturationScale: undefined, oxygenSaturation: 91 }, 'oxygenSaturation')).toBe(3);
    expect(scoreWith({ saturationScale: 3, oxygenSaturation: 91 }, 'oxygenSaturation')).toBe(3);
  });
});

describe('scoreNews2 — systolic blood pressure', () => {
  it.each([
    [90, 3],
    [100, 2],
    [110, 1],
    [111, 0],
    [219, 0],
    [220, 3],
  ])('SBP %i scores %i', (value, expected) => {
    expect(scoreWith({ systolicBloodPressure: value }, 'systolicBloodPressure')).toBe(expected);
  });
});

describe('scoreNews2 — pulse', () => {
  it.each([
    [40, 3],
    [41, 1],
    [50, 1],
    [51, 0],
    [90, 0],
    [91, 1],
    [110, 1],
    [111, 2],
    [130, 2],
    [131, 3],
  ])('pulse %i scores %i', (value, expected) => {
    expect(scoreWith({ pulse: value }, 'pulse')).toBe(expected);
  });
});

describe('scoreNews2 — temperature', () => {
  it.each([
    [35, 3],
    [35.1, 1],
    [36, 1],
    [36.1, 0],
    [38, 0],
    [38.1, 1],
    [39, 1],
    [39.1, 2],
  ])('temperature %s scores %i', (value, expected) => {
    expect(scoreWith({ temperature: value }, 'temperature')).toBe(expected);
  });

  it('rounds to one decimal place before scoring', () => {
    expect(scoreWith({ temperature: 35.04 }, 'temperature')).toBe(3);
    expect(scoreWith({ temperature: 36.04 }, 'temperature')).toBe(1);
    expect(scoreWith({ temperature: 38.04 }, 'temperature')).toBe(0);
  });
});

describe('scoreNews2 — consciousness', () => {
  it('scores alert as 0 and cvpu as 3', () => {
    expect(scoreWith({ consciousness: 'alert' }, 'consciousness')).toBe(0);
    expect(scoreWith({ consciousness: 'cvpu' }, 'consciousness')).toBe(3);
  });

  it('marks consciousness as missing for an unknown value', () => {
    const result = scoreNews2({ ...BASE, consciousness: 'sedado' as unknown as News2Input['consciousness'] });
    expect(result.scores.consciousness).toBeUndefined();
    expect(result.missing).toEqual(['consciência']);
    expect(result.complete).toBe(false);
    expect(result.total).toBeNull();
  });
});

describe('scoreNews2 — oxygen therapy', () => {
  it('adds oxygenTherapy 2 when the patient is on oxygen', () => {
    const result = scoreNews2({ ...BASE, oxygenStatus: 'oxygen' });
    expect(result.scores.oxygenTherapy).toBe(2);
    expect(result.total).toBe(2);
    expect(result.complete).toBe(true);
  });

  it('keeps oxygenTherapy even when SpO₂ is missing', () => {
    const onAir = scoreNews2({ ...BASE, oxygenSaturation: null });
    expect(onAir.scores.oxygenTherapy).toBe(0);
    expect(onAir.missing).toEqual(['SpO₂']);
    expect(onAir.complete).toBe(false);
    expect(onAir.total).toBeNull();

    const onOxygen = scoreNews2({ ...BASE, oxygenSaturation: null, oxygenStatus: 'oxygen' });
    expect(onOxygen.scores.oxygenTherapy).toBe(2);
    expect(onOxygen.missing).toEqual(['SpO₂']);
    expect(onOxygen.total).toBeNull();
  });
});

describe('scoreNews2 — missing and invalid values', () => {
  it('reports a single missing consciousness and null total', () => {
    const result = scoreNews2({ ...BASE, consciousness: null });
    expect(result).toEqual({
      complete: false,
      total: null,
      missing: ['consciência'],
      scores: {
        respiratoryRate: 0,
        oxygenSaturation: 0,
        systolicBloodPressure: 0,
        pulse: 0,
        temperature: 0,
        oxygenTherapy: 0,
      },
      anyThree: false,
    });
  });

  it('reports every parameter as missing for an empty object', () => {
    const result = scoreNews2({});
    expect(result.complete).toBe(false);
    expect(result.total).toBeNull();
    expect(result.missing).toEqual(ALL_MISSING);
    expect(result.scores).toEqual({});
    expect(result.anyThree).toBe(false);
  });

  it('reports every parameter as missing for null, undefined and non-object input', () => {
    for (const input of [null, undefined, 42, 'texto']) {
      const result = scoreNews2(input);
      expect(result.missing).toEqual(ALL_MISSING);
      expect(result.total).toBeNull();
      expect(result.complete).toBe(false);
    }
  });

  it('treats out-of-range SpO₂ and negative respiratory rate as missing', () => {
    expect(scoreNews2({ ...BASE, oxygenSaturation: 101 }).missing).toEqual(['SpO₂']);
    expect(scoreNews2({ ...BASE, oxygenSaturation: -1 }).missing).toEqual(['SpO₂']);
    expect(scoreNews2({ ...BASE, respiratoryRate: -1 }).missing).toEqual(['frequência respiratória']);
    expect(scoreNews2({ ...BASE, systolicBloodPressure: -1 }).missing).toEqual(['pressão sistólica']);
    expect(scoreNews2({ ...BASE, pulse: -1 }).missing).toEqual(['pulso']);
  });

  it('treats NaN, Infinity and numeric strings as missing', () => {
    expect(scoreNews2({ ...BASE, respiratoryRate: Number.NaN }).missing).toEqual(['frequência respiratória']);
    expect(scoreNews2({ ...BASE, pulse: Number.POSITIVE_INFINITY }).missing).toEqual(['pulso']);
    expect(scoreNews2({ ...BASE, temperature: '37' as unknown as number }).missing).toEqual(['temperatura']);
  });

  it('marks SpO₂ missing when oxygenStatus is absent or unknown', () => {
    const result = scoreNews2({ ...BASE, oxygenStatus: null });
    expect(result.missing).toEqual(['SpO₂', 'suporte de oxigênio']);
    expect(result.scores.oxygenTherapy).toBeUndefined();
    expect(scoreNews2({ ...BASE, oxygenStatus: 'unknown' }).missing).toEqual(['SpO₂', 'suporte de oxigênio']);
  });
});

describe('scoreNews2 — anyThree and totals', () => {
  it('sets anyThree when any parameter scores 3, complete or not', () => {
    expect(scoreNews2({ ...BASE, respiratoryRate: 8 }).anyThree).toBe(true);
    expect(scoreNews2({ ...BASE, systolicBloodPressure: 90 }).anyThree).toBe(true);

    const incomplete = scoreNews2({ ...BASE, pulse: 131, temperature: null });
    expect(incomplete.complete).toBe(false);
    expect(incomplete.total).toBeNull();
    expect(incomplete.anyThree).toBe(true);
    expect(incomplete.scores.pulse).toBe(3);
  });

  it('keeps anyThree false when the highest score is 2', () => {
    const result = scoreNews2({ ...BASE, pulse: 111, respiratoryRate: 22 });
    expect(result.anyThree).toBe(false);
    expect(result.total).toBe(4);
  });

  it('sums all seven parameters when complete', () => {
    const result = scoreNews2({
      respiratoryRate: 25,
      oxygenSaturation: 93,
      saturationScale: 2,
      oxygenStatus: 'oxygen',
      systolicBloodPressure: 100,
      pulse: 125,
      temperature: 39.5,
      consciousness: 'cvpu',
    });
    expect(result.complete).toBe(true);
    expect(result.scores).toEqual({
      respiratoryRate: 3,
      oxygenSaturation: 1,
      systolicBloodPressure: 2,
      pulse: 2,
      temperature: 2,
      consciousness: 3,
      oxygenTherapy: 2,
    });
    expect(result.total).toBe(15);
    expect(result.anyThree).toBe(true);
    expect(result.missing).toEqual([]);
  });
});
