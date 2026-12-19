// Portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/cns.mjs. Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.
//
// Porte sem mudanca de comportamento: mesma regra de aceitacao (15 digitos, nao todos zero),
// mesmo retorno para nao-string (null), string vazia ("") e invalido (null).
// O Pulso nao tinha teste para este modulo; a suite em cns.test.ts foi escrita no MedicsPro.

/**
 * Normaliza o formato do CNS para integracoes. Verifica apenas 15 digitos;
 * a existencia e validade cadastral precisam ser confirmadas no CADSUS.
 *
 * Retorna:
 * - `null` se o valor nao for string;
 * - `""` se a string ficar vazia apos remover espacos, pontos e hifens;
 * - o CNS limpo (15 digitos, nao todos "0") se valido;
 * - `null` caso contrario.
 */
export function normalizeCns(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cns = value.trim().replace(/[ .-]/g, "");
  if (!cns) return "";
  return /^\d{15}$/.test(cns) && !/^0+$/.test(cns) ? cns : null;
}
