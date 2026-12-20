import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  FISIO_ASSESSMENT_TEMPLATE_META,
  buildFisioAssessmentTemplateSchema,
} from './fisioAssessmentTemplate';

const migration = readFileSync(
  new URL('../../supabase-migrations/20261220_medicspro_fisio_assessment_v1.sql', import.meta.url),
  'utf8',
);

function extractSeededSchema() {
  const match = migration.match(/\$fisio_v1_schema\$([\s\S]*?)\$fisio_v1_schema\$::jsonb/);
  if (!match) throw new Error('Literal $fisio_v1_schema$ ausente na migracao.');
  return JSON.parse(match[1] ?? '');
}

describe('MedicsPro x Pulso: template padrao de Fisioterapia (v1)', () => {
  it('semeia exatamente o schema produzido pelo builder do porte', () => {
    expect(extractSeededSchema()).toEqual(buildFisioAssessmentTemplateSchema());
  });

  it('usa os metadados do modulo portado e mantem 6 secoes / 35 componentes', () => {
    expect(migration).toContain(FISIO_ASSESSMENT_TEMPLATE_META.name);
    expect(migration).toContain(FISIO_ASSESSMENT_TEMPLATE_META.description);
    expect(migration).toContain("'" + FISIO_ASSESSMENT_TEMPLATE_META.specialty + "'");
    const built = buildFisioAssessmentTemplateSchema();
    expect(built.sections.map((section) => section.key)).toEqual([
      'sessao_plano',
      'dor',
      'goniometria',
      'forca_mrc',
      'testes_especiais',
      'condutas',
    ]);
    expect(built.sections.reduce((total, section) => total + section.components.length, 0)).toBe(35);
  });

  it('e platform-owned, publicado, idempotente e nao altera os modelos existentes', () => {
    expect(migration).toContain('10000000-0000-4000-8000-000000000005');
    expect(migration).toContain('11000000-0000-4000-8000-000000000005');
    expect(migration).toContain("'platform'");
    expect(migration).toContain("'active'");
    expect(migration).toContain('ON CONFLICT (id) DO NOTHING');
    expect(migration).toContain('published_at');
    expect(migration).not.toMatch(/UPDATE\s+public\.assessment_template|DELETE\s+FROM\s+public\.assessment_template/i);
  });
});
