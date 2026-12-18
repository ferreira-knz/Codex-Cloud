# SKILL.md — Ahava Studio

Guia operacional para a IA de desenvolvimento (Lovable) construir o Ahava Studio: Telegram Bot API → Supabase → edição por IA (OpenAI) → API oficial do Imoview, com status por imóvel em Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado. Estas regras valem para este projeto e prevalecem sobre conselhos genéricos.

## Convenções

- **Caminho de build: Lovable + Supabase** (ver docs/PLANO.md e docs/PAGINAS.md). Motivo: o dono evoluiu o app sozinho, sem time de TI, e pediu uma nova estrutura 100% automática. O painel é React + Tailwind + shadcn/ui gerado pelo Lovable. Não migre para Next.js, Vue ou Angular.
- **Backend sempre Supabase.**
  - Postgres com RLS.
  - Auth: usuários convidados, papéis `owner` e `manager`.
  - Storage: buckets `photos-original`, `photos-edited` e `batch-zips`, que substituem a pasta `C:\Users\Ahava\AHAVA_Studio\Fotos`.
  - Edge Functions (Deno) para Telegram, OpenAI e Imoview.
  - Realtime para o status dos lotes no painel.
  - pg_cron para filas, retentativas e reconciliação.
- **Banco:** inglês, snake_case, tabelas no plural, exatamente as 13 tabelas de db/schemas.sql: `profiles`, `brokers`, `imoview_accounts`, `properties`, `telegram_messages`, `editing_standards`, `photo_batches`, `photos`, `processing_jobs`, `batch_exceptions`, `stage_history`, `imoview_sync_logs`, `app_settings`. Toda tabela tem `id`, `created_at`, `updated_at` e RLS.
- **Rotas e Edge Functions:** kebab-case (ex.: `/login`, `/configuracoes`, `telegram-webhook`, `manager-notifier`).
- **RPCs:** snake_case (ex.: `activate_editing_standard`, `resolve_exception`, `log_stage_change`, `is_staff()`, `is_owner()`).
- **Segredos:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY` e `IMOVIEW_API_KEY` ficam apenas no Vault/env das Edge Functions. O frontend nunca os vê.
- **Autenticação das functions** (conforme docs/FUNCTIONS.md):
  - webhook: valida o header `X-Telegram-Bot-Api-Secret-Token`;
  - interna: exige `service_role`;
  - usuário logado: exige JWT de Gestor.
- **Automação:** Edge Functions + Cron. Make só se for estritamente necessário. Nunca N8N ou Zapier.
- **Idioma:** interface do painel em português brasileiro.

## Ordem de implementação recomendada

**Fase 1 — Fundação (docs/PLANO.md)**
1. Conectar o projeto Lovable ao Supabase.
2. Rodar `db/schemas.sql` inteiro no SQL Editor: enums, 13 tabelas, RLS, `is_staff()`, `is_owner()` e triggers de `updated_at` e `stage_history`.
3. Criar os buckets privados `photos-original`, `photos-edited` e `batch-zips`, com policies restritas a staff.
4. Configurar Auth só por convite (sem signup público) e o trigger de `profiles`. Construir `/login`.

**Fase 2 — Construção**
5. Páginas na ordem de docs/PAGINAS.md: painel de lotes por etapa (Realtime), detalhe do imóvel/lote com fotos originais × editadas, exceções, padrões de edição, corretores, contas Imoview e configurações.
6. RPCs do painel: `activate_editing_standard`, `resolve_exception`, `log_stage_change` e as demais de docs/FUNCTIONS.md.
7. `telegram-webhook`: grava `telegram_messages`, identifica o broker, extrai o código do imóvel, separa lotes da mesma conversa (por código/janela de tempo) e cria `photo_batches` em **Recebido**.
8. Download pelo Telegram (`getFile`) para `photos-original`, preservando `sequence` na ordem de envio, com verificação de integridade (abre? tamanho > 0? hash para descartar duplicatas). Lote passa a **Baixado**.
9. Montagem do ZIP em `batch-zips` e edição via OpenAI usando o `editing_standards` ativo: remoção de bagunça, correção de iluminação e cores, sem alterar características reais. Saída em `photos-edited`, mesma ordem. Transições: **Aguardando edição → Editado**.
10. Conferência do lote editado: contagem igual à original, nenhum corrompido, sem repetidas. Arquivo corrompido gera nova tentativa ou novo download; se falhar, cria `batch_exceptions`. Lote aprovado vai para **Pronto para envio**.

**Fase 3 — Integrações e polimento**
11. Upload pela API oficial do Imoview (substitui o Playwright): conta correta de `imoview_accounts`, imóvel por código, fotos em ordem, definição de capa e log em `imoview_sync_logs`. Status **Enviado → Confirmado**.
12. pg_cron para jobs pendentes em `processing_jobs`, retentativa com backoff e reconciliação de capa.
13. `manager-notifier`: avisa o gestor no Telegram (`profiles.telegram_chat_id`) quando houver exceção que exija decisão.
14. Polimento: estados vazio, loading e erro; filtros; métricas por etapa.

## Como usar cada documento durante o desenvolvimento

- **docs/PRD.md:** no início de cada fase e quando houver dúvida de escopo ("isso é pedido do dono?"). Define o objetivo 100% automático e o papel do dono: informar código, indicar lote, aprovar padrão e capa, resolver exceções.
- **docs/PRS.md:** antes de implementar qualquer function ou tela, localize o RF correspondente (RF-01 recebimento, RF-02 código, RF-03 separação de lotes, RF-04 download ordenado…) e garanta os critérios de aceite. Cite o RF no commit/prompt.
- **db/schemas.sql:** antes de qualquer query, insert ou tela, confira nomes exatos de colunas, enums de etapa e policies. Rode-o como fonte única. Mudança de schema é feita como migração editando este arquivo, nunca "de cabeça".
- **docs/PLANO.md:** para saber em que fase você está e qual é o entregável. Não avance de fase sem fechar o entregável atual.
- **docs/FUNCTIONS.md:** antes de codar cada Edge Function, RPC ou cron, releia a seção dela: entrada, saída, tipo de autenticação, tabelas tocadas e tratamento de erro.
- **docs/PAGINAS.md:** antes de gerar cada página no Lovable, releia rota, papéis com acesso, componentes, dados e estados. Lembre que corretores não acessam o painel.
- **docs/DEPARA.md:** antes de criar tabela, coluna, function ou página nova, confira aqui para não duplicar. Depois de criar, verifique se o mapeamento tabela → function → página continua batendo.
- **docs/ESTRUTURA.md:** referência de nomes canônicos e pastas. Em conflito de nomes, ele vence.
- **docs/PROCESSO.md:** antes de implementar qualquer transição de etapa ou exceção, confira a regra de negócio. Exemplo: falha na confirmação da capa → salvar, seguir para os próximos imóveis, registrar pendência e nunca marcar a capa como confirmada.

## Gates de qualidade

**Banco e segurança**
- [ ] Toda tabela e bucket novo tem RLS/policy usando `is_staff()`/`is_owner()`. Nenhum acesso `anon`.
- [ ] Nomes de tabelas, colunas, functions e rotas batem com docs/DEPARA.md e db/schemas.sql.
- [ ] Nenhuma chave de API no código do frontend.
- [ ] Webhook do Telegram rejeita requisições sem o secret token correto.

**Pipeline de fotos**
- [ ] Ordem original preservada em todas as etapas: `photos.sequence` igual entre original e editada.
- [ ] Originais nunca sobrescritas: `photos-original` e `photos-edited` são separados.
- [ ] Lote não avança com foto corrompida, faltante, repetida ou de outro imóvel. Nesses casos é criada `batch_exceptions`.
- [ ] Fotos de dois imóveis na mesma conversa geram lotes distintos (testar com caso real misto).
- [ ] Código do imóvel não identificado gera exceção pedindo ao dono, nunca um palpite silencioso.

**Transições e Imoview**
- [ ] Toda mudança de etapa registra `stage_history` e segue exatamente Recebido → … → Confirmado.
- [ ] Edição respeita o `editing_standards` ativo e aprovado e não altera características reais do imóvel.
- [ ] Upload ao Imoview usa a conta correta e a API oficial, e loga em `imoview_sync_logs`.
- [ ] Capa só aparece como "confirmada" após retorno positivo da API. Falha gera pendência e o fluxo segue para os próximos imóveis.
- [ ] Jobs são idempotentes: reprocessar não duplica fotos no Storage nem no Imoview.

**Painel**
- [ ] Toda página tem estados vazio, loading e erro, e atualiza via Realtime.

## O que NÃO fazer

**Stack e infraestrutura**
- Não usar outro banco (Firebase, MongoDB etc.) nem guardar status só na interface ou no computador, como era antes. Tudo persiste no Supabase.
- Não manter o Playwright nem automação de navegador para o Imoview. Use a API oficial.
- Não salvar arquivos em `C:\Users\Ahava\...` nem em disco local. Use os buckets do Storage.
- Não usar N8N ou Zapier.
- Não trocar o Lovable por outro framework de frontend.

**Banco e segurança**
- Não inventar tabelas fora de db/schemas.sql nem renomear colunas sem atualizar DEPARA e ESTRUTURA.
- Não pular RLS "por enquanto".
- Não expor tokens do Telegram, da OpenAI ou do Imoview ao cliente.

**Papéis**
- Não dar acesso ao painel para corretores. Eles atuam só pelo Telegram.
- Não misturar os papéis `owner` e `manager` definidos em docs/PROCESSO.md.

**Pipeline**
- Não deixar a IA de edição remover ou adicionar elementos estruturais, mudar ambientes ou "melhorar" o imóvel além de bagunça, iluminação e cor.
- Não sobrescrever nem apagar fotos originais.
- Não marcar capa ou lote como Confirmado sem retorno real da API do Imoview.
- Não bloquear a fila inteira por falha de um imóvel. Registre a exceção e siga.
- Não adivinhar código de imóvel nem juntar lotes duvidosos. Gere exceção para decisão do dono.