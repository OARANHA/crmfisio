# Migrações do MedicsPro

Aplicar as migrações antes do frontend correspondente entrar em produção.

No servidor onde o Supabase self-hosted está rodando, a migração pode ser aplicada diretamente no container PostgreSQL:

```bash
docker exec -i supabase-db sh -lc 'PGPASSWORD="$POSTGRES_PASSWORD" psql -v ON_ERROR_STOP=1 -U postgres -d postgres' < supabase-migrations/20260831_core_rls.sql
```

`ON_ERROR_STOP=1` garante que o processo pare no primeiro erro em vez de continuar com uma migração parcial.

## Replay a partir de zero (ordem canônica)

`supabase-migrations/REPLAY_ORDER.txt` é a ordem canônica para aplicar `supabase-schema.sql` + todas as migrações DDL versionadas em um banco vazio. Ela existe porque a ordem lexicográfica dos nomes **não** é uma ordem de dependências válida (ex.: `20260911_clinic_configuration_core.sql` depende de helpers de `20260927` e da reconciliação `20261219`).

- Prova local/CI: `scripts/test-replay-from-zero.sh` (workflow `.github/workflows/replay-from-zero.yml`, PostgreSQL 16 e 17).
- O script também falha se surgir uma migração nova fora do manifesto — ao adicionar uma migração, acrescente-a ao `REPLAY_ORDER.txt` na posição em que ela aplica.
- Excluídos intencionalmente (listados no cabeçalho do manifesto): `20260903_beta_session_packages.sql` (seed de uma clínica específica), `REPAIR_20260910_APPOINTMENT_DE857836_AFTER_400.sql` (reparo operacional de um único registro), `AUDIT_PILOT_FINANCIAL_CONSISTENCY.sql` (auditoria somente-leitura, não é DDL).
