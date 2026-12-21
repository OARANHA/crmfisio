# SUS / BPA-I V1 — decisão, modelo e revisão adversarial

**Status:** IMPLEMENTADO / EM PRODUÇÃO desde 2026-12-21 (PR #566 mergeado como `main@1391b4ea`; código `1d6056c` com correção de grants `0f465ea` e fatia original `d9b7a7c`; smoke visual autenticado e conferência na prefeitura/SIA pendentes).
**Escopo:** faturamento ambulatorial pelo BPA Magnético (BPA-I) para clínicas que faturam pelo SUS, usando o serializador portado do Pulso (MIT) em `src/lib/bpaSerializer.ts`.

## Problema e decisão

O MedicsPro não modelava os dados que o BPA-I exige: CNES da clínica, CNS/CBO/INE do profissional, CNS/sexo/município IBGE/raça-cor do paciente, código SIGTAP do procedimento e o cabeçalho da remessa. A decisão foi criar tabelas dedicadas complementares ao cadastro canônico, sem alterar `patients` nem `profiles` e sem tocar no chassi clínico.

- `patients` continua sendo a fonte de nome, nascimento, CPF, telefone, e-mail e endereço.
- `profiles` continua sendo a fonte do profissional, papel e vínculo com a clínica.
- O catálogo local de procedimentos (SIGTAP) é da clínica: não é a tabela oficial completa e não valida glosa, teto, CBO compatível ou valor.
- O MedicsPro não transmite nada ao SUS/SIA. O arquivo Latin-1 é baixado pelo navegador para importação na prefeitura, como no fluxo do BPA Magnético.

## Modelo de dados (migração `20261220_clinic_sus_bpa_v1.sql`)

| Tabela | Conteúdo | RLS e integridade |
|---|---|---|
| `clinic_sus_settings` | Uma linha por clínica: CNES (7), órgão responsável (até 30), sigla (até 6), CPF/CNPJ do responsável (11/14), órgão de destino (até 40), gestão M/E e versão do sistema (até 10). | SELECT/INSERT/UPDATE/DELETE somente owner/admin/financeiro da própria clínica; CHECKs de formato. |
| `clinic_sus_professionals` | CNS (15), CBO (6) e INE/equipe opcional (10) por profissional da clínica. | Billing lê/escreve; profissional lê somente a própria linha; trigger garante que o perfil é da mesma clínica. |
| `patient_sus_profiles` | CNS opcional, sexo M/F, município IBGE (6), raça/cor (01–05), etnia (4), nacionalidade (3), CEP (8), número, complemento e bairro. | Somente owner/admin/financeiro; trigger garante paciente da mesma clínica. |
| `clinic_sus_procedures` | Catálogo local por clínica: código SIGTAP (10), nome, quantidade padrão, caráter (2), serviço (3), classificação (3) e ativo. | Somente owner/admin/financeiro; único por clínica + código. |
| `sus_bpa_records` | Produção em rascunho: paciente, profissional, procedimento, data, quantidade, CID, caráter, serviço, classificação, autorização, status e vínculo ao lote. | Billing lê e escreve apenas rascunhos da própria clínica; triggers garantem refs da mesma clínica; índice único parcial impede duplicar paciente + profissional + procedimento + dia (exceto cancelado). Exportado não pode ser editado nem apagado por `authenticated`. |
| `sus_bpa_exports` | Lote congelado: competência AAAAMM, versão por competência, nome do arquivo, conteúdo BPA, contagem de registros/folhas e dígito de controle. | Somente leitura para billing; escrita apenas pela RPC `register_sus_bpa_export` (SECURITY DEFINER, search_path fixo). |

### RPC de fechamento

`register_sus_bpa_export(p_competence, p_file_name, p_content, p_record_count, p_sheet_count, p_control, p_record_ids)`:

1. exige perfil ativo owner/admin/financeiro;
2. valida competência, metadados e lista de ids sem duplicatas;
3. adquire lock da competência/clínica e trava as linhas dos registros;
4. confirma que todos os ids são rascunhos da mesma clínica e competência;
5. calcula a próxima versão, grava o lote e marca os registros como `exportado` na mesma transação;
6. se qualquer contagem divergir, a transação inteira é revertida: não sobra lote órfão nem registro parcialmente travado.

## Fluxo visível

**Financeiro → SUS / BPA** (aba visível apenas para owner, admin e financeiro):

1. **Dados da clínica:** CNES, órgão responsável, sigla, CPF/CNPJ, órgão de destino, gestão e versão do sistema.
2. **Profissionais:** CNS, CBO e INE opcional para cada profissional clínico ativo.
3. **Procedimentos:** catálogo local SIGTAP com padrões de quantidade, caráter, serviço e classificação.
4. **Pacientes SUS:** complementa o cadastro do paciente com CNS, sexo, município IBGE, raça/cor, etnia, nacionalidade, CEP, número, complemento e bairro.
5. **Produção:** lançamentos por competência; ao escolher o procedimento, os padrões são preenchidos e ajustáveis; rascunhos podem ser editados/excluídos; exportados ficam travados.
6. **Exportar BPA:** valida todos os rascunhos da competência, lista pendências por paciente e só libera o botão quando não há pendência. Em seguida registra o lote, baixa o arquivo e exibe o histórico de lotes para reimpressão.

## Mapeamento dos campos do BPA-I

- **Cabeçalho:** `clinic_sus_settings`.
- **Profissional:** `clinic_sus_professionals` (CNS, CBO, INE) + CNES da clínica.
- **Paciente:** nome, nascimento, CPF, telefone, e-mail e endereço de `patients`; CNS, sexo, IBGE, raça/cor, etnia, nacionalidade, CEP, número, complemento e bairro de `patient_sus_profiles`.
- **Registro:** data, procedimento, quantidade, CID, caráter, serviço, classificação e autorização de `sus_bpa_records`.
- Campos opcionais sem fonte no MedicsPro (CNPJ do paciente, código de logradouro, situação de rua) saem vazios, como o serializador já previa. O CPF só vai no arquivo quando não há CNS, conforme o layout BPA-I.

## Regras de validação e anti-glosa local

- CNES: 7 dígitos; CNS do profissional/paciente: 15 dígitos com dígito verificador (módulo 11); CPF: 11 dígitos com dígito verificador.
- IBGE: aceita 6 dígitos ou 7 com dígito verificador, normalizando para 6.
- Sexo M/F obrigatório no paciente; município IBGE obrigatório; CNS ou CPF válido obrigatório; nascimento coerente com a data do atendimento.
- Procedimento sempre normalizado para 10 dígitos; quantidade entre 1 e 999.999; campos numéricos opcionais validados por tamanho; texto do arquivo precisa caber em Latin-1.
- Duplicidade do mesmo paciente + profissional + procedimento + dia é bloqueada no banco e também acusada na validação de exportação.
- Exportação sem rascunhos, com configuração incompleta ou com pendência em qualquer registro não gera arquivo.

## Revisão adversarial (cenários e respostas)

| Cenário de falha/abuso | Resposta implementada |
|---|---|
| Clínica A tenta ler/alterar dados SUS da clínica B | RLS por `current_clinic_id()` em todas as tabelas; triggers de tenant em profissional, paciente SUS e produção; caso RLS cobre leitura, update, insert e RPC com id de outra clínica. |
| Recepção ou profissional tenta operar faturamento | Nenhuma policy/escrita para esses papéis; profissional só lê a própria linha SUS; recepção não lê nada; aba oculta no Financeiro; RPC exige owner/admin/financeiro. |
| Duplo faturamento do mesmo atendimento | Índice único parcial por paciente/profissional/procedimento/dia; validação de duplicidade na exportação; quantidade única cobre repetições legítimas. |
| Editar/apagar registro depois de exportado | RLS de UPDATE/DELETE exige `status = 'rascunho'`; check de estado impede `export_id` em rascunho; RPC é a única via de travamento; conteúdo do lote fica congelado em `sus_bpa_exports`. |
| Exportar duas vezes o mesmo rascunho ou registrar lote parcial | RPC trava linhas, valida todos os ids como rascunhos da mesma competência/clínica, conta linhas atualizadas e reverte tudo se divergir; versão incrementada com advisory lock por clínica+competência. |
| Registro com paciente/profissional/procedimento de outra clínica ou paciente anonimizado | Trigger de refs + WITH CHECK da RLS em INSERT/UPDATE; paciente excluído/anonimizado não entra em novo rascunho. |
| Dados incompletos gerarem arquivo silenciosamente inválido | Validação por registro antes do serializer, exigindo CNS ou CPF válido, sexo, município e nascimento; serializer ainda roda em cada linha e no arquivo completo antes de registrar o lote. |
| CNS/CPF/IBGE inválidos persistidos por chamada direta | Checks de formato no banco (CNS 15, CBO 6, IBGE 6, raça 01–05 etc.) + validação de dígito verificador no app e testes dedicados. |
| Falha de rede/transação no meio do fechamento | Conteúdo e metadados são gerados no cliente; o registro do lote e o travamento dos rascunhos acontecem numa única RPC transacional; se falhar, nada é baixado. |
| Supabase real concede privilégios default a `anon`/`authenticated` em tabelas e funções novas | A migration revoga de `PUBLIC`, `anon` e `authenticated` antes dos grants explícitos (correção `0f465ea`): `sus_bpa_exports` fica só com `SELECT` para `authenticated`, a RPC não é executável por `anon` e os helpers de trigger não ficam expostos. O verifier foi executado também em stack Supabase real. |
| Importação errada de procedimento/CBO/valor SIGTAP | Fora do escopo desta V1: o catálogo é local e não valida a tabela SIGTAP oficial, CBO compatível, teto ou glosa. O arquivo pode ser glosado pela prefeitura; a tela deixa isso explícito. |

## Limites explícitos desta V1

- Não integra SIA/SUS, não transmite arquivo e não confirma processamento na prefeitura.
- Não importa a tabela SIGTAP oficial, não calcula valor, teto ou glosa e não valida compatibilidade CBO × procedimento.
- Não gera produção automaticamente a partir de agenda/evoluções; o lançamento é manual nesta fatia.
- Um arquivo por clínica/competência; múltiplos CNES/prefeituras e contratos ficam para evolução futura.
- Lote exportado não tem cancelamento/retificação nesta V1; novos atendimentos podem gerar novas versões.
- A troca de dados com o SUS e a conferência do layout pela secretaria local continuam sendo responsabilidade da clínica.

## Validação

- `npx vitest run`: 140 arquivos verdes (inclui `susBilling.test.ts` com 13 testes e `SusBillingPanel.test.tsx` com 4 testes, além de `permissions.test.ts`).
- `npx tsc --noEmit`, `npm run lint` e `npm run build`: verdes.
- Replay PostgreSQL 16 do zero em container descartável: 174/174 migrações, `VERIFY_20261220_CLINIC_SUS_BPA_V1.sql` e `tests/sql/clinic_sus_bpa_v1_rls_cases.sql` passando, além dos verifiers/casos anteriores.
- Smoke em stack Supabase real local (Postgres 15, GoTrue, PostgREST, Kong e Storage; schema e 174 migrações aplicados do zero) em 2026-12-21:
  - `VERIFY_20261220_CLINIC_SUS_BPA_V1.sql` passou; antes da correção `0f465ea` o verifier acusou escrita direta em `sus_bpa_exports` e `EXECUTE` de `anon` na RPC, privilégios herdados dos defaults do Supabase que o shim de replay não emula.
  - Fluxo completo pela UI em Chrome headless: criação de paciente, dados da clínica, profissional, procedimento, perfil SUS do paciente, rascunho de atendimento, exportação de `BPA-202612.txt` (484 bytes; linhas de 130 e 350 posições) e reimpressão idêntica (mesmo MD5). Registro exportado ficou travado na tela e no banco.
  - RLS/RPC via PostgREST: `anon` recebeu `permission denied` nas tabelas e na RPC; owner não conseguiu inserir/editar/apagar lote diretamente nem alterar/apagar registro exportado; profissional viu apenas a própria linha SUS e não conseguiu inserir produção.
- O replay com shim não reproduz os privilégios default do Supabase; por isso a validação em stack Supabase real (ou produção) é obrigatória antes do rollout. Em 2026-12-21 o rollout de produção aplicou as 4 migrações e passou os 4 verifiers; o smoke técnico de produção confirmou tabelas e RPC no PostgREST com `anon` bloqueado (42501), bundle novo com os marcadores de Pix/SUS e rotas públicas HTTP 200. O smoke visual autenticado e a importação do arquivo na prefeitura/SIA seguem não executados.

## Produção

**Estado:** IMPLEMENTADO / EM PRODUÇÃO desde 2026-12-21 (rollout técnico validado; smoke visual autenticado e conferência na prefeitura/SIA pendentes).

**Rollout executado em 2026-12-21 (UTC):** backup lógico do banco antes das mudanças (`medicspro_pre_rollout_20261221T042331Z.dump`, 3,0 MB, 2294 entradas, sha256 `1a51bbd41be65a3618fa298f8deaaea990ff18be8fa2fa139524f18a3d16d067`), guardado em `/opt/supabase-medicspro/docker/volumes/db/data/rollout-backups/` no host. Migrations aplicadas na ordem, cada uma com COMMIT: `20261219_set_updated_at_helper_reconciliation.sql`, `20261220_medicspro_fisio_assessment_v1.sql`, `20261220_clinic_pix_settings_v1.sql` e `20261220_clinic_sus_bpa_v1.sql`. Verifiers de produção: `VERIFY SET_UPDATED_AT HELPER RECONCILIATION OK`, `MEDICSPRO FISIO ASSESSMENT V1 VERIFY PASSED`, `MEDICSPRO CLINIC PIX SETTINGS V1 VERIFY PASSED` e `MEDICSPRO CLINIC SUS BPA V1 VERIFY PASSED`. Catálogo real: 84 tabelas em `public` (eram 77), 6 tabelas SUS + `clinic_pix_settings`, RPC `register_sus_bpa_export(text,text,text,integer,integer,text,uuid[])` presente; PostgREST reconhece as 7 tabelas e a RPC, e `anon` recebe `permission denied` (42501) em todas. Merge squash `main@1391b4ea8b4ef1bf2c50de0230454e3680a7a7d9`; o auto-update GitOps do Portainer (stack 73) reconstruiu e subiu `crmfisio-crmfisio-1` em 04:29:28Z (restarts 0, OOM false); bundle ativo `assets/index-mSk9Xg2Q.js` contém o chunk `FinanceiroOperational` com os marcadores de SUS/BPA; rotas públicas retornaram HTTP 200.

**Pendências:** smoke visual autenticado (configurar clínica/profissional/procedimento/paciente, lançar rascunho, exportar e baixar novamente o lote) e conferência do arquivo BPA pela secretaria/prefeitura antes de transmitir. O MedicsPro não transmite nada ao SUS.
