// Portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo src/lib/news2.mjs. Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.
//
// Porte fiel das tabelas NEWS2 do original (Escala 1 e Escala 2, ar vs oxigenio, temperatura
// arredondada a 1 casa, missing em pt-BR, total null quando incompleto, anyThree).
// A porta aceita `unknown`/parcial como o original: qualquer valor ausente ou invalido vira missing.

export type News2ParameterKey =
  | "respiratoryRate"
  | "oxygenSaturation"
  | "systolicBloodPressure"
  | "pulse"
  | "temperature"
  | "consciousness"
  | "oxygenTherapy";

export type News2Input = {
  respiratoryRate?: number | null;
  oxygenSaturation?: number | null;
  saturationScale?: 1 | 2 | null;
  oxygenStatus?: "air" | "oxygen" | null;
  systolicBloodPressure?: number | null;
  pulse?: number | null;
  temperature?: number | null;
  consciousness?: "alert" | "cvpu" | null;
};

export type News2Result = {
  complete: boolean;
  total: number | null;
  missing: string[];
  scores: Partial<Record<News2ParameterKey, number>>;
  anyThree: boolean;
};

const PARAMETER_LABELS: Record<News2ParameterKey, string> = {
  respiratoryRate: "frequência respiratória",
  oxygenSaturation: "SpO₂",
  systolicBloodPressure: "pressão sistólica",
  pulse: "pulso",
  temperature: "temperatura",
  consciousness: "consciência",
  oxygenTherapy: "suporte de oxigênio",
};

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function scoreRespiratoryRate(value: number): number {
  if (value <= 8) return 3;
  if (value <= 11) return 1;
  if (value <= 20) return 0;
  if (value <= 24) return 2;
  return 3;
}

function scoreOxygenSaturation(value: number, scale: 1 | 2, oxygenStatus: "air" | "oxygen"): number {
  if (scale === 2) {
    if (value <= 83) return 3;
    if (value <= 85) return 2;
    if (value <= 87) return 1;
    if (value <= 92) return 0;
    if (oxygenStatus === "air") return 0;
    if (value <= 94) return 1;
    if (value <= 96) return 2;
    return 3;
  }
  if (value <= 91) return 3;
  if (value <= 93) return 2;
  if (value <= 95) return 1;
  return 0;
}

function scoreSystolicBloodPressure(value: number): number {
  if (value <= 90) return 3;
  if (value <= 100) return 2;
  if (value <= 110) return 1;
  if (value <= 219) return 0;
  return 3;
}

function scorePulse(value: number): number {
  if (value <= 40) return 3;
  if (value <= 50) return 1;
  if (value <= 90) return 0;
  if (value <= 110) return 1;
  if (value <= 130) return 2;
  return 3;
}

function scoreTemperature(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  if (rounded <= 35) return 3;
  if (rounded <= 36) return 1;
  if (rounded <= 38) return 0;
  if (rounded <= 39) return 1;
  return 2;
}

/** NEWS2 chart scoring only; it does not supply a diagnosis or response protocol. */
export function scoreNews2(input: unknown): News2Result {
  const values: Record<string, unknown> = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const scale: 1 | 2 = values.saturationScale === 2 ? 2 : 1;
  const scores: Partial<Record<News2ParameterKey, number>> = {};
  const missing: string[] = [];
  const add = (key: News2ParameterKey, score: number | null) => {
    if (score == null) missing.push(PARAMETER_LABELS[key]);
    else scores[key] = score;
  };

  const oxygenStatus = values.oxygenStatus;
  const hasOxygenStatus = oxygenStatus === "air" || oxygenStatus === "oxygen";

  add(
    "respiratoryRate",
    finite(values.respiratoryRate) && values.respiratoryRate >= 0 ? scoreRespiratoryRate(values.respiratoryRate) : null,
  );
  add(
    "oxygenSaturation",
    finite(values.oxygenSaturation) &&
      values.oxygenSaturation >= 0 &&
      values.oxygenSaturation <= 100 &&
      hasOxygenStatus
      ? scoreOxygenSaturation(values.oxygenSaturation, scale, oxygenStatus)
      : null,
  );
  add(
    "systolicBloodPressure",
    finite(values.systolicBloodPressure) && values.systolicBloodPressure >= 0
      ? scoreSystolicBloodPressure(values.systolicBloodPressure)
      : null,
  );
  add("pulse", finite(values.pulse) && values.pulse >= 0 ? scorePulse(values.pulse) : null);
  add("temperature", finite(values.temperature) ? scoreTemperature(values.temperature) : null);
  add("consciousness", values.consciousness === "alert" ? 0 : values.consciousness === "cvpu" ? 3 : null);
  add("oxygenTherapy", oxygenStatus === "air" ? 0 : oxygenStatus === "oxygen" ? 2 : null);

  const complete = missing.length === 0;
  return {
    complete,
    total: complete ? Object.values(scores).reduce((sum, value) => sum + (value ?? 0), 0) : null,
    missing,
    scores,
    anyThree: Object.values(scores).some((value) => value === 3),
  };
}
