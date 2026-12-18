# Estrutura Técnica — Ahava Studio

**Caminho de build: Lovable + Supabase.** Você evoluiu o app sozinho (Playwright + Supabase só para login) e pediu para evoluí-lo "dentro de uma nova estrutura" e deixá-lo 100% automático; não há time de TI citado. Por isso o painel será gerado no Lovable (React + Tailwind + shadcn/ui) e toda a automação (Telegram, edição por IA, Imoview) roda em Supabase Edge Functions + Cron, eliminando o Playwright e a dependência do seu computador (a pasta C:\Users\Ahava\AHAVA_Studio\Fotos é substituída pelo Supabase Storage).

## 1. Modelo de dados

Enum `property_stage`: `received`, `downloaded`, `awaiting_edit`, `edited`, `ready_to_send`, `sent`, `confirmed`.
Enum `batch_status`: igual a `property_stage` + `pending_identification`, `failed`.
Enum `photo_status`: `pending_download`, `downloaded`, `corrupted`, `editing`, `edited`, `edit_failed`, `uploaded`.
Enum `exception_type`: `missing_property_code`, `ambiguous_batch`, `unrecoverable_photo`, `edit_failed`, `property_not_found_imoview`, `upload_failed`, `cover_not_confirmed`, `count_mismatch`.
Enum `user_role`: `owner`, `manager`.

### profiles
Perfil de quem acessa o painel (Gestor).
- id uuid PK FK → auth.users(id) on delete cascade
- full_name text NOT NULL
- role user_role NOT NULL default 'manager'
- telegram_chat_id bigint (para receber avisos de exceção)
- created_at timestamptz NOT NULL default now()

### brokers
Corretores que enviam fotos pelo Telegram (não acessam o painel).
- id uuid PK default gen_random_uuid()
- full_name text NOT NULL
- telegram_user_id bigint NOT NULL UNIQUE
- telegram_username text
- is_active boolean NOT NULL default true
- created_at timestamptz NOT NULL default now()
- Índice: unique(telegram_user_id)

### imoview_accounts
Conta(s) da imobiliária no Imoview (suposição: uma só, preparado para várias).
- id uuid PK default gen_random_uuid()
- name text NOT NULL
- api_base_url text NOT NULL
- api_key_secret_name text NOT NULL (nome do segredo no Vault, nunca a chave em texto)
- is_default boolean NOT NULL default false
- created_at timestamptz NOT NULL default now()

### properties
Imóvel identificado pelo código do Imoview, com etapa atual.
- id uuid PK default gen_random_uuid()
- property_code text NOT NULL
- imoview_account_id uuid NOT NULL FK → imoview_accounts(id)
- imoview_property_id text (id interno retornado pela API)
- title text
- current_stage property_stage NOT NULL default 'received'
- cover_confirmed boolean NOT NULL default false
- last_confirmed_at timestamptz
- created_at / updated_at timestamptz NOT NULL default now()
- Índices: unique(imoview_account_id, property_code); (current_stage); (updated_at desc)

### telegram_messages
Registro bruto de cada mensagem recebida via webhook (auditoria e ordem original).
- batch_id uuid FK → photo_batches(id), adicionado na recepção da fase 2; vincula mensagem ao lote sem inferir pelo chat.
- id uuid PK default gen_random_uuid()
- telegram_update_id bigint NOT NULL UNIQUE (idempotência)
- telegram_message_id bigint NOT NULL
- telegram_chat_id bigint NOT NULL
- broker_id uuid FK → brokers(id)
- media_group_id text
- message_text text
- detected_property_code text
- has_photo boolean NOT NULL default false
- sent_at timestamptz NOT NULL
- processed boolean NOT NULL default false
- raw_payload jsonb NOT NULL
- Índices: (telegram_chat_id, sent_at); (broker_id); (media_group_id); (processed) where processed = false

### photo_batches
Lote de fotos de um imóvel (unidade que percorre o fluxo).
- integrity_verified_at timestamptz: conclusão da verificação integral.
- received_photo_count integer: quantidade recebida antes de excluir duplicatas do fluxo.
- original_zip_sha256 text, original_zip_size_bytes bigint e original_zip_manifest jsonb: auditoria do ZIP salvo e de cada entrada.
- intake_finalized_at timestamptz: fechamento definitivo da entrada antes de enfileirar downloads; impede anexação e renumeração posteriores.
- telegram_user_id bigint: remetente, separado do ID da conversa.
- telegram_topic_id bigint NOT NULL default 0: isolamento de tópicos.
- media_group_id text: identidade do álbum de origem.
- id uuid PK default gen_random_uuid()
- property_id uuid FK → properties(id) (nulo enquanto pendente de identificação)
- broker_id uuid FK → brokers(id)
- telegram_chat_id bigint NOT NULL
- detected_property_code text
- status batch_status NOT NULL default 'received'
- expected_photo_count int NOT NULL default 0
- cover_photo_id uuid FK → photos(id) (adicionada após criação de photos)
- cover_source text NOT NULL default 'default_first' check in ('default_first','manager_choice')
- editing_standard_id uuid FK → editing_standards(id)
- original_zip_path text (Storage)
- edited_zip_path text
- retry_count int NOT NULL default 0
- closed_at timestamptz (fim da janela de recebimento)
- created_at / updated_at timestamptz NOT NULL default now()
- Índices: (property_id); (broker_id); (status); (telegram_chat_id, created_at); (editing_standard_id)

### photos
- integrity_verified_at timestamptz: pixels decodificados e bytes conferidos.
- duplicate_of_photo_id uuid FK → photos(id): referência à primeira foto de mesmo SHA no lote; originais e sequência histórica são preservados.
Cada foto do lote, com original e editada separadas.
- id uuid PK default gen_random_uuid()
- batch_id uuid NOT NULL FK → photo_batches(id) on delete cascade
- telegram_message_id uuid FK → telegram_messages(id)
- telegram_file_id text NOT NULL
- telegram_file_unique_id text NOT NULL
- sequence_number int NOT NULL (ordem original)
- display_order int NOT NULL (ordem final, ajustável pelo Gestor)
- original_path text (bucket `photos-original`)
- edited_path text (bucket `photos-edited`)
- original_sha256 text
- width int, height int, file_size_bytes bigint
- status photo_status NOT NULL default 'pending_download'
- download_attempts int NOT NULL default 0
- edit_attempts int NOT NULL default 0
- imoview_photo_id text
- last_error text
- created_at / updated_at timestamptz NOT NULL default now()
- Índices: unique(batch_id, sequence_number); unique(batch_id, telegram_file_unique_id) (evita repetidas); (batch_id, display_order); (status)

### editing_standards
Padrão de edição aprovado (remoção de bagunça, iluminação, cores).
- id uuid PK default gen_random_uuid()
- name text NOT NULL
- prompt text NOT NULL
- remove_clutter boolean NOT NULL default true
- fix_lighting boolean NOT NULL default true
- fix_colors boolean NOT NULL default true
- ai_model text NOT NULL default 'gpt-image'
- is_active boolean NOT NULL default false
- approved_by uuid FK → profiles(id)
- approved_at timestamptz
- created_at timestamptz NOT NULL default now()
- Índices: unique parcial (is_active) where is_active = true; (approved_by)

### processing_jobs
- lease_token uuid e locked_at timestamptz: adicionados na etapa de download; identificam a reivindicação corrente e rejeitam conclusões de trabalhadores antigos.
Fila de trabalho para as Edge Functions (download, edição, envio, confirmação).
- id uuid PK default gen_random_uuid()
- batch_id uuid NOT NULL FK → photo_batches(id) on delete cascade
- photo_id uuid FK → photos(id)
- job_type text NOT NULL check in ('download','verify','edit','package','upload','confirm')
- status text NOT NULL default 'queued' check in ('queued','running','done','failed')
- attempts int NOT NULL default 0
- max_attempts int NOT NULL default 3
- run_after timestamptz NOT NULL default now()
- last_error text
- created_at / updated_at timestamptz NOT NULL default now()
- Índices: (status, run_after); (batch_id); (photo_id); (job_type)

### batch_exceptions
Pendências que exigem decisão do Gestor.
- id uuid PK default gen_random_uuid()
- batch_id uuid NOT NULL FK → photo_batches(id) on delete cascade
- photo_id uuid FK → photos(id)
- exception_type exception_type NOT NULL
- message text NOT NULL
- status text NOT NULL default 'open' check in ('open','resolved','dismissed')
- resolution_note text
- resolved_by uuid FK → profiles(id)
- resolved_at timestamptz
- notified_at timestamptz
- created_at timestamptz NOT NULL default now()
- Índices: (batch_id); (status, created_at desc); (exception_type); (photo_id); (resolved_by)

### stage_history
Histórico imutável de mudanças de etapa.
- id uuid PK default gen_random_uuid()
- batch_id uuid NOT NULL FK → photo_batches(id) on delete cascade
- property_id uuid FK → properties(id)
- from_status batch_status
- to_status batch_status NOT NULL
- actor text NOT NULL check in ('automation','manager')
- actor_user_id uuid FK → profiles(id)
- note text
- created_at timestamptz NOT NULL default now()
- Índices: (batch_id, created_at); (property_id, created_at desc); (actor_user_id)

### imoview_sync_logs
Resultado de cada chamada à API do Imoview (upload, capa, confirmação).
- id uuid PK default gen_random_uuid()
- batch_id uuid NOT NULL FK → photo_batches(id) on delete cascade
- property_id uuid NOT NULL FK → properties(id)
- operation text NOT NULL check in ('lookup','upload_photo','set_cover','verify')
- success boolean NOT NULL
- http_status int
- response jsonb
- created_at timestamptz NOT NULL default now()
- Índices: (batch_id); (property_id, created_at desc); (success)

### app_settings
Configurações globais (linha única).
- id int PK default 1 check (id = 1)
- batch_close_minutes int NOT NULL default 10 (janela sem novas fotos para fechar lote)
- max_retries int NOT NULL default 3
- default_cover_rule text NOT NULL default 'first_photo'
- notify_manager_telegram boolean NOT NULL default true
- updated_at timestamptz NOT NULL default now()

**Storage buckets (privados):** `photos-original` (`{property_code}/{batch_id}/original/{sequence_number}.jpg`), `photos-edited` (`{property_code}/{batch_id}/edited/{sequence_number}.jpg`), `batch-zips` (`{property_code}/{batch_id}/original.zip` e `edited.zip`).

## 2. RLS e autenticação

**Autenticação:** Supabase Auth com email + senha (mantém o login que você já usa) e magic link opcional. Cadastro público desativado: só usuários convidados (Gestor) acessam. O Cloudflare deixa de ser necessário para o login. Corretores não têm conta: são identificados por `telegram_user_id` na tabela `brokers`.

Função auxiliar `is_staff()` (security definer): retorna true se `auth.uid()` existe em `profiles`. `is_owner()`: role = 'owner'.

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| profiles | próprio registro ou is_owner() | só service_role (convite) | próprio registro (sem mudar role); owner altera role | is_owner() |
| brokers | is_staff() | is_staff() | is_staff() | is_owner() |
| imoview_accounts | is_staff() (sem segredos) | is_owner() | is_owner() | is_owner() |
| properties | is_staff() | is_staff() e service_role | is_staff() e service_role | is_owner() |
| telegram_messages | is_staff() | só service_role (webhook) | só service_role | ninguém (auditoria) |
| photo_batches | is_staff() | service_role | is_staff() (código, capa, ordem) e service_role | is_owner() |
| photos | is_staff() | service_role | is_staff() (display_order) e service_role | is_owner() |
| editing_standards | is_staff() | is_staff() | is_staff() | is_owner() se não ativo |
| processing_jobs | is_staff() | service_role e RPCs security definer | service_role | service_role |
| batch_exceptions | is_staff() | service_role | is_staff() (resolver) e service_role | ninguém |
| stage_history | is_staff() | só via função `log_stage_change` (trigger) | ninguém | ninguém |
| imoview_sync_logs | is_staff() | service_role | ninguém | ninguém |
| app_settings | is_staff() | — | is_owner() | — |

**Storage:** buckets privados; SELECT para is_staff() via signed URLs; INSERT/UPDATE apenas service_role (Edge Functions). Originais nunca são sobrescritos (policy bloqueia UPDATE em `photos-original`).

**Restrição da fundação:** na fase 1, o cliente não escreve em `properties`,
`photo_batches` nem `photos`. As permissões operacionais da matriz acima devem
ser oferecidas pelas RPCs validadas da fase 2, sem liberar alteração direta de
status, confirmação de capa ou caminhos de originais. Histórico não aceita
escrita do cliente.

**Triggers de identidade:** `handle_invited_user()` cria perfil `manager` somente
na criação de convite ou na primeira atribuição de `auth.users.invited_at`;
`protect_profile_identity()` impede troca de ID e alteração de papel por gestor.
Não há importação automática de usuários preexistentes. O primeiro dono é
promovido por administração confiável. Cadastro público é desativado no Auth,
fora do SQL.

**Segredos (Supabase Vault / env de Edge Functions):** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `IMOVIEW_API_KEY`.

## 3. Functions/endpoints

### Edge Functions (Deno, kebab-case)
- **telegram-webhook** — recebe updates da Bot API (valida `X-Telegram-Bot-Api-Secret-Token`), grava `telegram_messages`, extrai o código do imóvel do texto (regex + fallback Claude Haiku 4.5), agrupa por `media_group_id`/código e cria ou alimenta `photo_batches` e `photos`. Gatilho: webhook do Telegram.
- **batch-closer** — fecha lotes sem novas fotos há `batch_close_minutes`; sem código → `pending_identification` + exceção `missing_property_code`; com códigos misturados → `ambiguous_batch`. Gatilho: cron a cada 2 min.
- **photo-downloader** — baixa cada foto via `getFile` na ordem `sequence_number`, salva em `photos-original`, calcula sha256; status `downloaded`. Gatilho: job `download`.
- **batch-integrity-check** — confere se todas abrem (decodifica cabeçalho/dimensões), se o total = esperado e não há duplicadas; corrompida → novo download até `max_retries`, depois `unrecoverable_photo`. Avança para `awaiting_edit`. Gatilho: job `verify`.
- **batch-zip-builder** — gera `original.zip` (e `edited.zip` após edição) mantendo a sequência em `batch-zips`. Gatilho: job `package`.
- **photo-editor** — aplica o `editing_standards` ativo via OpenAI Images (edição), salva em `photos-edited` sem tocar no original; falha → nova tentativa ou `edit_failed`. Gatilho: job `edit` (uma foto por invocação).
- **edited-batch-validator** — confere mesma quantidade e ordem, arquivos abrindo, sem repetidas; divergência → `count_mismatch` e bloqueia envio; define capa padrão e move para `ready_to_send`. Gatilho: quando todas as fotos do lote estão `edited`.
- **imoview-uploader** — localiza o imóvel pelo código na conta correta (sem resultado → `property_not_found_imoview`), envia as fotos em `display_order`, define a capa; status `sent`. Gatilho: job `upload`.
- **imoview-confirmer** — consulta as fotos do imóvel na API; se todas salvas → `confirmed`; se capa não confirmada → tenta salvar de novo, registra `cover_not_confirmed`, mantém `cover_confirmed = false` e segue para o próximo. Gatilho: job `confirm`.
- **job-dispatcher** — pega `processing_jobs` com `status='queued'` e `run_after <= now()` (com `FOR UPDATE SKIP LOCKED`) e invoca a function correspondente. Gatilho: cron a cada 1 min.
- **manager-notifier** — envia pelo Telegram ao Gestor exceções abertas não notificadas e resumo de lotes concluídos. Gatilho: cron a cada 5 min + chamada direta em exceções críticas.
- **telegram-reply-broker** — pede esclarecimento ao corretor (código ausente) pelo próprio chat. Gatilho: chamada por batch-closer.
- **imoview-property-lookup** — busca imóvel por código para o painel (validação ao informar código). Gatilho: ação do Gestor.

### Postgres RPCs (snake_case)
- **assign_property_code(batch_id uuid, property_code text)** — Gestor informa o código; cria/vincula `properties`, resolve exceção e enfileira `download`.
- **split_batch(batch_id uuid, photo_ids uuid[], property_code text)** — separa fotos de um lote ambíguo em novo lote.
- **set_batch_cover(batch_id uuid, photo_id uuid)** — Gestor escolhe a capa (`cover_source='manager_choice'`).
- **reorder_batch_photos(batch_id uuid, ordered_photo_ids uuid[])** — ajusta `display_order`.
- **retry_batch_step(batch_id uuid, job_type text)** — autoriza nova tentativa.
- **resolve_exception(exception_id uuid, note text)** — fecha pendência.
- **activate_editing_standard(standard_id uuid)** — ativa e registra aprovação.
- **enqueue_job(batch_id uuid, job_type text, photo_id uuid default null)** — interna.
- **advance_batch_status(batch_id uuid, to_status batch_status, note text)** — muda status, sincroniza `properties.current_stage`.
- **log_stage_change()** — trigger em `photo_batches` que grava `stage_history`.
- **get_dashboard_counts()** — contagem por etapa e pendências abertas.

**Cron (pg_cron):** `job-dispatcher` (1 min), `batch-closer` (2 min), `manager-notifier` (5 min), limpeza de `batch-zips` com +90 dias (diário).

## 4. Páginas do frontend

- **/login** — login do Gestor (email/senha ou magic link).
- **/painel** — kanban/visão geral com colunas Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado, atualizado via Realtime, com contador de pendências.
- **/imoveis** — lista de imóveis por código, etapa atual e data da última confirmação, com busca e filtro.
- **/imoveis/:property_code** — detalhe do imóvel: lotes, histórico (`stage_history`) e logs do Imoview.
- **/lotes/:batch_id** — fotos originais e editadas lado a lado, reordenar, escolher capa, reenviar etapa.
- **/pendencias** — fila de `batch_exceptions` abertas com ação direta: informar código, separar lote, trocar capa, autorizar nova tentativa.
- **/pendencias/:exception_id/separar-lote** — tela para selecionar fotos e atribuir a outro código (`split_batch`).
- **/padrao-edicao** — criar, testar em uma foto de exemplo e aprovar o `editing_standards` ativo.
- **/corretores** — cadastro de corretores e seus `telegram_user_id`.
- **/configuracoes** — conta Imoview, janela de fechamento de lote, limite de tentativas, regra de capa e notificações.
- **/historico** — imóveis já publicados e confirmados, com filtro por período e corretor.

## 5. Integrações externas

Todas chamadas exclusivamente por Edge Functions; o frontend Lovable nunca vê as chaves.

- **Telegram Bot API** (você já usa a API oficial): webhook `setWebhook` → `telegram-webhook`; `getFile` para download em `photo-downloader`; `sendMessage` em `manager-notifier` e `telegram-reply-broker`. Custo zero.
- **API do Imoview** (você tem acesso e usava Playwright por não saber dela): busca do imóvel por código, upload das fotos em ordem, definição da capa e verificação em `imoview-uploader`/`imoview-confirmer`. Substitui o Playwright, que dependia do seu navegador logado e era frágil para 100% automático.
- **OpenAI Images API** (edição com o padrão fixo que você descreveu: remoção de bagunça, iluminação e cores): automatiza os prompts que hoje você faz manualmente no ChatGPT, em `photo-editor`. Pago por imagem conforme uso.
- **Anthropic Claude Haiku 4.5** (~US$0.80/Mtok in, US$4/Mtok out): fallback barato para extrair o código do imóvel de mensagens livres dos corretores e detectar lotes misturados.
- **Custos de plataforma:** Lovable Pro R$95/mês (painel com vários ajustes); Supabase Pro R$125/mês recomendado, pois o Storage de fotos originais + editadas passa rapidamente dos 500MB do Free. Make não é necessário: todas as automações rodam em Edge Functions + Cron.
