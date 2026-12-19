import { describe, expect, it } from 'vitest';
import { escapeIcsText, foldIcsLine, formatUtcTimestamp, generateAppointmentIcs } from './ics';

const STARTS_AT = new Date('2026-12-19T13:30:00.000Z');
const ENDS_AT = new Date('2026-12-19T14:00:00.000Z');

/** Desfaz a dobra RFC 5545 para inspecionar o conteudo logico das linhas. */
function unfold(ics: string): string[] {
  return ics.replace(/\r\n /g, '').split('\r\n');
}

describe('escapeIcsText', () => {
  it('escapes backslash, semicolon, comma and line breaks', () => {
    expect(escapeIcsText('a\\b;c,d')).toBe('a\\\\b\\;c\\,d');
    expect(escapeIcsText('linha1\r\nlinha2')).toBe('linha1\\nlinha2');
    expect(escapeIcsText('linha1\nlinha2')).toBe('linha1\\nlinha2');
    expect(escapeIcsText('linha1\rlinha2')).toBe('linha1\\nlinha2');
  });

  it('returns an empty string for nullish input', () => {
    expect(escapeIcsText(null)).toBe('');
    expect(escapeIcsText(undefined)).toBe('');
    expect(escapeIcsText('')).toBe('');
  });
});

describe('formatUtcTimestamp', () => {
  it('formats a date as UTC basic format with trailing Z', () => {
    expect(formatUtcTimestamp(STARTS_AT)).toBe('20261219T133000Z');
  });

  it('converts a timezone-offset string to UTC', () => {
    expect(formatUtcTimestamp('2026-12-19T10:30:00-03:00')).toBe('20261219T133000Z');
  });

  it('throws for an invalid date', () => {
    expect(() => formatUtcTimestamp('nao-e-data')).toThrow('Data invalida para geracao de ICS: nao-e-data');
  });
});

describe('foldIcsLine', () => {
  it('keeps short lines untouched', () => {
    expect(foldIcsLine('SUMMARY:Consulta')).toBe('SUMMARY:Consulta');
  });

  it('folds at 75 octets on the first line and 74 on continuations', () => {
    const folded = foldIcsLine('X'.repeat(200));
    const chunks = folded.split('\r\n ');
    expect(chunks[0].length).toBe(75);
    expect(chunks[1].length).toBe(74);
    expect(chunks[2].length).toBe(51);
    expect(folded.replace(/\r\n /g, '')).toBe('X'.repeat(200));
  });

  it('never splits a multi-byte character across chunks', () => {
    const folded = foldIcsLine(`DESCRIPTION:${'é'.repeat(50)}`);
    const chunks = folded.split('\r\n ');
    for (const chunk of chunks) {
      expect(chunk).not.toContain('\uFFFD');
      expect(new TextEncoder().encode(chunk).length).toBeLessThanOrEqual(75);
    }
    expect(chunks.join('')).toBe(`DESCRIPTION:${'é'.repeat(50)}`);
  });

  it('never splits a 4-byte character (surrogate pair) across chunks', () => {
    const input = 'x'.repeat(74) + '😀' + 'y'.repeat(3);
    const folded = foldIcsLine(input);
    const chunks = folded.split('\r\n ');
    for (const chunk of chunks) {
      expect(new TextEncoder().encode(chunk).length).toBeLessThanOrEqual(75);
      expect(chunk).not.toContain('\uFFFD');
    }
    expect(chunks[0]).toBe('x'.repeat(74));
    expect(chunks[1].startsWith('😀')).toBe(true);
    expect(chunks.join('')).toBe(input);
  });

  it('does not fold a line with exactly 75 octets', () => {
    expect(foldIcsLine('Y'.repeat(75))).toBe('Y'.repeat(75));
    expect(foldIcsLine('Y'.repeat(76))).toContain('\r\n ');
  });
});

describe('generateAppointmentIcs', () => {
  const base = {
    uid: 'apt_123@medicspro.app',
    title: 'Fisioterapia — Avaliação',
    description: 'Sessão com Dra. Helena; levar exames, documentos.',
    location: 'Clínica MedicsPro — Unidade Centro',
    startsAt: STARTS_AT,
    endsAt: ENDS_AT,
    organizerName: 'Clínica MedicsPro',
    organizerEmail: 'contato@medicspro.com.br',
    url: 'https://app.medicspro.com.br/agenda/apt_123',
  };

  it('emits a well-formed VCALENDAR with CRLF line endings and a trailing CRLF', () => {
    const ics = generateAppointmentIcs(base);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
  });

  it('includes the core VEVENT properties', () => {
    const lines = unfold(generateAppointmentIcs(base));
    expect(lines).toContain('VERSION:2.0');
    expect(lines).toContain('PRODID:-//MedicsPro//Agenda Clinica//PT-BR');
    expect(lines).toContain('CALSCALE:GREGORIAN');
    expect(lines).toContain('METHOD:PUBLISH');
    expect(lines).toContain('UID:apt_123@medicspro.app');
    expect(lines).toContain('DTSTART:20261219T133000Z');
    expect(lines).toContain('DTEND:20261219T140000Z');
    expect(lines).toContain('STATUS:CONFIRMED');
    expect(lines).toContain('BEGIN:VEVENT');
    expect(lines).toContain('END:VEVENT');
  });

  it('escapes the summary, description and location', () => {
    const lines = unfold(generateAppointmentIcs(base));
    expect(lines).toContain('SUMMARY:Fisioterapia — Avaliação');
    expect(lines).toContain('DESCRIPTION:Sessão com Dra. Helena\\; levar exames\\, documentos.');
    expect(lines).toContain('LOCATION:Clínica MedicsPro — Unidade Centro');
  });

  it('adds the organizer with CN and mailto', () => {
    const lines = unfold(generateAppointmentIcs(base));
    expect(lines).toContain('ORGANIZER;CN=Clínica MedicsPro:mailto:contato@medicspro.com.br');
  });

  it('omits optional properties when they are empty', () => {
    const lines = unfold(
      generateAppointmentIcs({
        uid: 'apt_1@medicspro.app',
        title: 'Consulta',
        startsAt: STARTS_AT,
        endsAt: ENDS_AT,
      }),
    );
    expect(lines.some((line) => line.startsWith('DESCRIPTION:Sessão'))).toBe(false);
    expect(lines.some((line) => line.startsWith('LOCATION:'))).toBe(false);
    expect(lines.some((line) => line.startsWith('URL:'))).toBe(false);
    expect(lines.some((line) => line.startsWith('ORGANIZER'))).toBe(false);
  });

  it('never folds a line above 75 octets', () => {
    const ics = generateAppointmentIcs({
      ...base,
      description: 'Sessão de fisioterapia com anamnese detalhada, ' + 'avaliação funcional '.repeat(20),
    });
    for (const rawLine of ics.split('\r\n')) {
      expect(new TextEncoder().encode(rawLine).length).toBeLessThanOrEqual(75);
    }
  });

  it('includes two DISPLAY VALARM blocks (1 day and 2 hours before)', () => {
    const lines = unfold(generateAppointmentIcs(base));
    expect(lines.filter((line) => line === 'BEGIN:VALARM').length).toBe(2);
    expect(lines.filter((line) => line === 'END:VALARM').length).toBe(2);
    expect(lines).toContain('TRIGGER:-P1D');
    expect(lines).toContain('TRIGGER:-PT2H');
    expect(lines.filter((line) => line === 'ACTION:DISPLAY').length).toBe(2);
    expect(lines).toContain('DESCRIPTION:Lembrete: sua consulta e amanha - Fisioterapia — Avaliação');
    expect(lines).toContain('DESCRIPTION:Sua consulta comeca em 2 horas - Fisioterapia — Avaliação');
  });

  it('starts a VALARM before the final END:VEVENT', () => {
    const lines = unfold(generateAppointmentIcs(base));
    const lastAlarmEnd = lines.lastIndexOf('END:VALARM');
    const eventEnd = lines.indexOf('END:VEVENT');
    expect(lastAlarmEnd).toBeGreaterThan(0);
    expect(eventEnd).toBeGreaterThan(lastAlarmEnd);
  });

  it('falls back to a medicspro UID and a default summary', () => {
    const ics = generateAppointmentIcs({ startsAt: STARTS_AT, endsAt: ENDS_AT });
    const lines = unfold(ics);
    const uidLine = lines.find((line) => line.startsWith('UID:'));
    expect(uidLine).toBeDefined();
    expect(uidLine).toMatch(/^UID:medicspro-\d+@medicspro\.app$/);
    expect(lines).toContain('SUMMARY:Consulta Medica');
  });

  it('strips whitespace from the UID', () => {
    const lines = unfold(generateAppointmentIcs({ ...base, uid: 'apt 123 @ medicspro.app' }));
    expect(lines).toContain('UID:apt123@medicspro.app');
  });

  it('throws when the start or end date is invalid', () => {
    expect(() =>
      generateAppointmentIcs({ ...base, startsAt: 'invalida' }),
    ).toThrow('Data invalida para geracao de ICS: invalida');
    expect(() =>
      generateAppointmentIcs({ ...base, endsAt: 'invalida' }),
    ).toThrow('Data invalida para geracao de ICS: invalida');
  });

  it('accepts a custom status', () => {
    const lines = unfold(generateAppointmentIcs({ ...base, status: 'CANCELLED' }));
    expect(lines).toContain('STATUS:CANCELLED');
  });
});
