#!/usr/bin/env bash
# MEDICSPRO — prova de replay de schema a partir de zero.
#
# Aplica, num banco DESCARTÁVEL e vazio:
#   1. tests/sql/replay_shim.sql        (papéis/schemas mínimos do Supabase, storage.foldername fiel -> text[])
#   2. supabase-schema.sql
#   3. cada migração listada em supabase-migrations/REPLAY_ORDER.txt, em ordem, com ON_ERROR_STOP=1
#   4. supabase-verifiers/VERIFY_20261219_SET_UPDATED_AT_HELPER_RECONCILIATION.sql
#   5. supabase-verifiers/VERIFY_20261220_MEDICSPRO_FISIO_ASSESSMENT_V1.sql (template padrao de Fisioterapia)
#   6. supabase-verifiers/VERIFY_20261220_CLINIC_PIX_SETTINGS_V1.sql (Pix estatico da clinica)
#   7. tests/sql/clinic_pix_settings_v1_rls_cases.sql (RLS do Pix estatico; rollback)
#   8. supabase-verifiers/VERIFY_20261220_CLINIC_SUS_BPA_V1.sql (SUS / BPA-I)
#   9. tests/sql/clinic_sus_bpa_v1_rls_cases.sql (RLS/constraints/RPC do SUS / BPA-I; rollback)
#
# Também falha se surgir uma migração nova (não-VERIFY) fora do manifesto e fora
# da lista de exclusões intencionais — assim o manifesto não fica obsoleto em silêncio.
set -euo pipefail

: "${PGHOST:=localhost}"
: "${PGPORT:=5432}"
: "${PGUSER:=postgres}"
: "${PGDATABASE:=medicspro_replay_from_zero}"
export PGHOST PGPORT PGUSER PGDATABASE

if [[ "$PGDATABASE" != "medicspro_replay_from_zero" ]]; then
  echo "Refusing to run replay-from-zero outside medicspro_replay_from_zero" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PSQL=(psql -v ON_ERROR_STOP=1 -X -q)

# Exclusões intencionais — espelhar aqui e no cabeçalho de REPLAY_ORDER.txt.
EXCLUDED=(
  "20260903_beta_session_packages.sql"
  "REPAIR_20260910_APPOINTMENT_DE857836_AFTER_400.sql"
  "AUDIT_PILOT_FINANCIAL_CONSISTENCY.sql"
  "README.md"
  "REPLAY_ORDER.txt"
)

# 0) O manifesto precisa cobrir exatamente as migrações DDL do diretório.
MANIFEST="$ROOT/supabase-migrations/REPLAY_ORDER.txt"
mapfile -t ORDER < <(grep -vE '^\s*(--|#|$)' "$MANIFEST")
if [[ ${#ORDER[@]} -eq 0 ]]; then
  echo "Empty replay manifest: $MANIFEST" >&2
  exit 1
fi

is_excluded() {
  local f="$1" e
  for e in "${EXCLUDED[@]}"; do
    [[ "$f" == "$e" ]] && return 0
  done
  return 1
}

missing=0
for path in "$ROOT"/supabase-migrations/*; do
  f="$(basename "$path")"
  [[ "$f" == VERIFY_* ]] && continue
  [[ -d "$path" ]] && continue
  if is_excluded "$f"; then
    continue
  fi
  if ! grep -qxF "$f" "$MANIFEST"; then
    echo "MIGRATION_MISSING_FROM_REPLAY_MANIFEST: $f" >&2
    missing=1
  fi
done
if [[ "$missing" -ne 0 ]]; then
  exit 1
fi

# 1) Shim + schema.
"${PSQL[@]}" -f "$ROOT/tests/sql/replay_shim.sql"
"${PSQL[@]}" -f "$ROOT/supabase-schema.sql"

# 2) Migrações na ordem canônica.
applied=0
for f in "${ORDER[@]}"; do
  if [[ ! -f "$ROOT/supabase-migrations/$f" ]]; then
    echo "MISSING_MIGRATION_FILE: $f" >&2
    exit 1
  fi
  "${PSQL[@]}" -f "$ROOT/supabase-migrations/$f"
  applied=$((applied + 1))
done
echo "replay-from-zero: $applied migrations applied in a single pass"

# 3) Verificadores de catálogo que dependem do replay completo.
"${PSQL[@]}" -f "$ROOT/supabase-verifiers/VERIFY_20261219_SET_UPDATED_AT_HELPER_RECONCILIATION.sql"
"${PSQL[@]}" -f "$ROOT/supabase-verifiers/VERIFY_20261220_MEDICSPRO_FISIO_ASSESSMENT_V1.sql"
"${PSQL[@]}" -f "$ROOT/supabase-verifiers/VERIFY_20261220_CLINIC_PIX_SETTINGS_V1.sql"

# 3b) Prova comportamental de RLS/constraints do Pix (transacao descartavel).
"${PSQL[@]}" -f "$ROOT/tests/sql/clinic_pix_settings_v1_rls_cases.sql"

# 3c) Prova comportamental de RLS/constraints/RPC do SUS / BPA-I (transacao descartavel).
"${PSQL[@]}" -f "$ROOT/supabase-verifiers/VERIFY_20261220_CLINIC_SUS_BPA_V1.sql"
"${PSQL[@]}" -f "$ROOT/tests/sql/clinic_sus_bpa_v1_rls_cases.sql"

# 4) Prova mínima de que o schema chegou íntegro (não é verifier de domínio).
"${PSQL[@]}" -tA <<'SQL'
DO $$
DECLARE
  v_tables integer;
BEGIN
  SELECT count(*) INTO v_tables
  FROM information_schema.tables
  WHERE table_schema = 'public' AND table_type = 'BASE TABLE';
  IF v_tables < 60 THEN
    RAISE EXCEPTION 'replay_schema_too_few_tables:%', v_tables;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'clinical_encounter_records'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'clinic_opening_hours'
  ) THEN
    RAISE EXCEPTION 'replay_expected_tables_missing';
  END IF;
  IF to_regprocedure('public.set_updated_at()') IS NULL THEN
    RAISE EXCEPTION 'replay_missing_set_updated_at';
  END IF;
  IF to_regprocedure('public.is_valid_iana_timezone(text)') IS NULL THEN
    RAISE EXCEPTION 'replay_missing_is_valid_iana_timezone';
  END IF;
END $$;
SQL

echo "replay-from-zero: PostgreSQL replay proof passed"
