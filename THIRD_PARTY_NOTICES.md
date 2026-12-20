# Third-Party Notices

## Trechos portados do projeto Pulso (MIT)

Este repositório incorpora **reimplementações em TypeScript** de módulos puros do projeto
**Pulso**, distribuído sob a licença MIT. Os arquivos abaixo mantêm, no topo de cada um, um
cabeçalho de atribuição apontando para o arquivo de origem e para a licença.

### Origem

| Campo | Valor |
| --- | --- |
| Projeto | Pulso ("Sistema para clínicas") |
| Repositório | <https://github.com/matheusmongarde/pulse> |
| Commit portado | `5a2eb1a51e3129d3589fdf70174ee0a5bc698edc` |
| Licença | MIT |
| Copyright | `Copyright (c) 2026 Pulso Open-Source` |
| Data do porte | 2026-12-19 |

### Licença MIT do Pulso (texto integral)

```text
MIT License

Copyright (c) 2026 Pulso Open-Source

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Mapa de arquivos portados

| Arquivo no Pulso | Arquivo no MedicsPro | Tipo | Adaptações |
| --- | --- | --- | --- |
| `server/pix.mjs` | `src/lib/pix.ts` | Reimplementação TS | `Buffer.byteLength`/`Buffer.from` → `TextEncoder` (UTF-8); `crypto.randomBytes(5)` → `globalThis.crypto.getRandomValues` (Web Crypto); **`generatePixQr` não portado** (dependia do pacote npm `qrcode`, que não é dependência do MedicsPro — a renderização do QR fica fora desta camada); marca: prefixo default do txid `PLS` → `MEDPIX` e fallback do nome do recebedor `PULSO CLINICA` → `MEDICSPRO`. Regras de negócio, limites e mensagens de erro em pt-BR preservados. |
| `server/ics.mjs` | `src/lib/ics.ts` | Reimplementação TS | `Buffer.byteLength` → `TextEncoder` (dobra de linha 75/74 octetos idêntica); marca: UID fallback `pulso-…@pulso.clinic` → `medicspro-…@medicspro.app` e PRODID `-//Pulso//Agenda Clinica//PT-BR` → `-//MedicsPro//Agenda Clinica//PT-BR`. |
| `server/cns.mjs` | `src/lib/cns.ts` | Porte literal + tipos | Sem mudança de comportamento; apenas tipagem e JSDoc do contrato de retorno. |
| `src/lib/news2.mjs` | `src/lib/news2.ts` | Porte fiel + tipos | Mesmas tabelas (Escala 1 e Escala 2, ar vs. oxigênio), rótulos e ordem de `missing`; entrada aceita `unknown`/parcial como no original. |
| `server/bpa-serializer.mjs` | `src/lib/bpaSerializer.ts` | Reimplementação TS | `Buffer.from(content, 'latin1')` → laço de code points com validação `≤ 255` devolvendo `Uint8Array` (byte a byte equivalente ao `Buffer` latin1; **não** usa `TextEncoder`); `String.prototype.replaceAll` (ES2021, indisponível com o `lib: ES2020` do `tsconfig.json` do MedicsPro) → `replace(/-/g, "")` em `dateDigits` — única mudança de código, com comentário no local; demais regras do layout BPA-I (350/130 caracteres, CRLF, 99 registros por folha, dígito de controle mod 1111) preservadas. |
| `server/bpa.mjs` (regras puras de normalização/validação do BPA-I: CNS, CPF, IBGE, sexo, raça/cor, telefone, código SIGTAP, competência e configuração da remessa) | `src/lib/susBilling.ts` | Reimplementação TS parcial e adaptada | Apenas as regras de validação/normalização foram reimplementadas para o modelo multi-tenant do MedicsPro (Supabase/RLS); não foram portados SQLite, rotas Express, integração SIA, importação SIGTAP/glosa, contratos de prefeitura nem UI do Pulso. Os dados passam a viver em tabelas próprias do MedicsPro. |
| `server/dcb.mjs` | `src/lib/dcb.ts` | Porte fiel + tipos | Catálogo DCB/ANVISA inicial e regras de classificação regulatória (Portaria SVS/MS 344/1998, RDC ANVISA 471/2021) preservados; apenas tipagem TS. Módulo puro e autocontido (sem imports; ainda não conectado ao fluxo de prescrição). |
| `src/lib/especialidades.ts` (bloco `FisioData` / `FISIO_CONDUTAS` / `FISIO_GONIOMETRIA_PRESETS` / `FISIO_TESTES_PRESETS`) e `src/components/especialidades/FisioPanel.tsx` (apenas o significado clínico dos campos: EVA 0–10, lados D/E/Bilateral, resultado Negativo/Positivo/Inconclusivo, escala MRC 0–5) | `src/lib/fisioAssessmentTemplate.ts` | Conteúdo clínico reimplementado como schema do Assessment Engine | Sem UI: o `FisioPanel` não foi portado como tela. O conteúdo (12 condutas, 9 presets de goniometria, 10 testes especiais, escala MRC 0–5) foi convertido em um `AssessmentTemplateSchema` válido do engine do MedicsPro (`sections`/`components`), com chaves estáveis em slug ASCII e uma função de conversão `FisioData → answers`. |

Notas pontuais:

- **`generatePixQr`** não foi portado; o MedicsPro não passou a depender de `qrcode`. A geração
  do BR Code (`generatePixPayload`) e a validação (`verifyPixPayload`) estão em `src/lib/pix.ts`.
- Os arquivos de teste em `src/lib/*.test.ts` são novos, escritos no MedicsPro (o Pulso não tinha
  suíte própria para `pix`, `ics`, `cns` nem `news2`); eles exercitam os comportamentos herdados.
  Os vetores-ouro de Pix e BPA foram verificados byte a byte contra o original no commit `5a2eb1a5`
  (Pix e-mail/telefone `…E38A`/`…1FEC`; BPA header 130 e record 350 caracteres; CRC `123456789 → 29B1`).
- Atribuições de marca (`MEDPIX`, `MEDICSPRO`, `medicspro-…@medicspro.app`, `PRODID -//MedicsPro//…`)
  são alterações de rótulo visível, não de função. O formato BR Code, o CRC16-CCITT, o RFC 5545 e o
  layout BPA-I permanecem os do original.
- **Legendas da escala MRC:** o conteúdo clínico (12 condutas, 9 presets de goniometria, 10 testes,
  escala MRC 0–5, lados D/E/Bilateral, resultados Negativo/Positivo/Inconclusivo) vem do Pulso, mas as
  legendas descritivas da MRC em `FISIO_MRC_GRADES` ("Sem contração" … "Força normal") foram redigidas
  neste porte com terminologia clínica padrão — o painel do Pulso exibe apenas "Grau n/5".
- **Proveniência do serializador BPA:** o próprio cabeçalho de `server/bpa-serializer.mjs` no Pulso
  declara ser cópia fiel das regras de outro projeto, `bpa_automatico` (`src/lib/bpa-serializer.ts` e
  `bpa-file.ts`). Essa linhagem anterior não acompanha arquivo de licença no Pulso; aqui só se pode
  afirmar o que o Pulso declara (MIT) e registrar a dúvida para revisão humana antes de qualquer
  redistribuição do MedicsPro. Nada é afirmado sobre a licença do `bpa_automatico`.

## Escopo e limites

- **Somente módulos puros/TypeScript** foram portados: funções sem estado de I/O de rede ou banco
  (com exceção de `pix.ts`/`ics.ts` graças à conversão para as APIs Web padrão do browser: `TextEncoder`
  e Web Crypto). Nenhum runtime do Pulso foi incorporado: **não** há Express, SQLite (`node:sqlite`),
  `DatabaseSync`, camada de autenticação, middleware de sessão, seed de demonstração, rotas, serviços
  de WhatsApp/IA ou qualquer parte do servidor HTTP.
- **Nenhuma tabela, RPC ou migração do MedicsPro foi criada ou alterada** por este porte.
  `fisioAssessmentTemplate.ts` descreve um `AssessmentTemplateSchema` para o engine existente; a
  persistência continua sendo a do próprio MedicsPro (`assessment_templates`, versões e
  `clinical_assessments.answers`).
- **Os ativos 3D do Pulso (arquivos `.glb` — corpo, coração, vasos, arcada) NÃO foram incorporados.**
  Eles são distribuídos sob licenças **CC BY-SA** (Écorché, CC BY-SA 4.0; BodyParts3D/DBCLS, CC BY-SA 2.1 JP)
  e, se algum dia forem incorporados, exigirão atribuição própria e cumprimento do *share-alike* sobre
  as malhas derivadas. Esta nota é meramente informativa: nenhum desses arquivos está neste repositório
  por causa deste porte.
- As imagens e demais assets do Pulso (fotos, ícones, CSS) também não foram incorporados.

*Este arquivo registra o porte de trechos do Pulso (MIT). Ele não altera a licença do MedicsPro nem
concede qualquer direito sobre os ativos de terceiros de licença distinta (CC BY-SA) mencionados acima.
É um documento de registro para **revisão humana** — não constitui parecer jurídico. As dúvidas de
proveniência sinalizadas (em especial a linhagem `bpa_automatico` do serializador BPA) devem ser
avaliadas por quem tem autoridade para isso antes de qualquer redistribuição do MedicsPro.*
