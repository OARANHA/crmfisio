// Portado do Pulso (MIT) — https://github.com/matheusmongarde/pulse @ 5a2eb1a51e3129d3589fdf70174ee0a5bc698edc, arquivo server/ics.mjs. Reimplementado em TypeScript para o MedicsPro; ver THIRD_PARTY_NOTICES.md.
//
// Adaptacoes desta porte (alem do tipo):
// 1. `Buffer.byteLength(ch, "utf8")` virou `TextEncoder` (UTF-8) — a dobra de linha continua
//    identica: limite de 75 octetos na primeira linha e 74 nas continuacoes, com "\r\n ".
// 2. Marca: UID fallback passou de "pulso-<ts>@pulso.clinic" para "medicspro-<ts>@medicspro.app"
//    e PRODID de "-//Pulso//Agenda Clinica//PT-BR" para "-//MedicsPro//Agenda Clinica//PT-BR".
//    Todo o restante (escape, UTC, VALARM, status, organizer) e identico ao original.

const utf8 = new TextEncoder();

function utf8ByteLength(value: string): number {
  return utf8.encode(value).length;
}

export function escapeIcsText(value: unknown): string {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\\n")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function formatUtcTimestamp(dateInput: Date | string | number): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Data invalida para geracao de ICS: ${dateInput}`);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    "T" +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z"
  );
}

/**
 * Dobra linhas acima de 75 octetos conforme RFC 5545 secao 3.1.
 */
export function foldIcsLine(line: string): string {
  const bytes = utf8.encode(line);
  if (bytes.length <= 75) return line;
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const ch of line) {
    const chBytes = utf8ByteLength(ch);
    const limit = chunks.length === 0 ? 75 : 74;
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks.join("\r\n ");
}

export type AppointmentIcsInput = {
  uid?: string;
  title?: string;
  description?: string;
  location?: string;
  startsAt: Date | string | number;
  endsAt: Date | string | number;
  organizerName?: string;
  organizerEmail?: string;
  url?: string;
  status?: string;
};

export function generateAppointmentIcs({
  uid,
  title,
  description = "",
  location = "",
  startsAt,
  endsAt,
  organizerName = "",
  organizerEmail = "",
  url = "",
  status = "CONFIRMED",
}: AppointmentIcsInput): string {
  const safeUid = String(uid || `medicspro-${Date.now()}@medicspro.app`).replace(/\s+/g, "");
  const nowUtc = formatUtcTimestamp(new Date());
  const startUtc = formatUtcTimestamp(startsAt);
  const endUtc = formatUtcTimestamp(endsAt);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MedicsPro//Agenda Clinica//PT-BR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${safeUid}`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${startUtc}`,
    `DTEND:${endUtc}`,
    `SUMMARY:${escapeIcsText(title || "Consulta Medica")}`,
  ];

  if (description) {
    lines.push(`DESCRIPTION:${escapeIcsText(description)}`);
  }
  if (location) {
    lines.push(`LOCATION:${escapeIcsText(location)}`);
  }
  if (url) {
    lines.push(`URL:${String(url).trim()}`);
  }
  if (organizerEmail) {
    const cn = organizerName ? `;CN=${escapeIcsText(organizerName)}` : "";
    lines.push(`ORGANIZER${cn}:mailto:${String(organizerEmail).trim()}`);
  }

  lines.push(
    `STATUS:${status}`,
    "BEGIN:VALARM",
    "TRIGGER:-P1D",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText("Lembrete: sua consulta e amanha - " + (title || "Consulta"))}`,
    "END:VALARM",
    "BEGIN:VALARM",
    "TRIGGER:-PT2H",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText("Sua consulta comeca em 2 horas - " + (title || "Consulta"))}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  );

  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
