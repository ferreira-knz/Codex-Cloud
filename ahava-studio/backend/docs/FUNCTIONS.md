# Functions — Ahava Studio

Backend 100% Supabase (Edge Functions Deno + Postgres RPC/triggers + pg_cron). O painel Lovable só chama RPCs (com JWT do Gestor) e as Edge Functions marcadas como "usuário logado"; todas as chaves (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `IMOVIEW_API_KEY`) ficam no Vault/env das Edge Functions. Isso substitui o Playwright e a pasta local `C:\Users\Ahava\AHAVA_Studio\Fotos`.

Convenções de autenticação:
- **webhook (secret token)**: valida header `X-Telegram-Bot-Api-Secret-Token`.
- **interna (service_role)**: só aceita `Authorization: Bearer <service_role>` (chamada por cron, `job-dispatcher` ou outra function).
- **usuário logado**: JWT válido + `is_staff()`.
- **owner**: JWT + `is_owner()`.

Padrão de resposta de erro: `{ ok: false, error: string, code: string }`.

---

## Edge Functions

### telegram-webhook
**Propósito:** receber cada update da Telegram Bot API e transformá-lo em mensagens, lotes e fotos na ordem original.

**Implementação inicial (18/12/2026):** implantada; estado e limites em
`docs/FASE2.md`. A Edge Function delega a persistência à RPC interna
`ingest_telegram_update(p_update jsonb)`, SECURITY INVOKER, com EXECUTE somente
para service_role. A RPC é transacional e usa lock por conversa/remetente/tópico.
Fechamento e download foram acrescentados na etapa seguinte, descrita em
`docs/FASE2.md`. Resposta automática ao corretor e extração por IA ainda não
estão implementadas. Foto inicialmente recebida é referência em `photos` com
status `pending_download`, até conclusão verificada do downloader.
- **Auth:** webhook com secret token (`TELEGRAM_WEBHOOK_SECRET`); rejeita 401 se divergente.
- **Input:** objeto `Update` do Telegram: `{ update_id, message: { message_id, chat:{id}, from:{id, username}, date, text?, caption?, photo?: PhotoSize[], document?, media_group_id? } }`.
- **Output:** `200 { ok: true }` sempre que processado (inclusive duplicado), para o Telegram não reenviar.
- **Regras:**
  1. Idempotência por `telegram_update_id` (UNIQUE): se já existe, retorna 200 sem efeito.
  2. Identifica corretor por `from.id` em `brokers` (inativo/desconhecido → grava mensagem, cria lote em `pending_identification` + exceção `missing_property_code` com nota "remetente não cadastrado").
  3. Grava `telegram_messages` com `raw_payload` e `sent_at = date`.
  4. Extrai código do imóvel de `text`/`caption` via regex configurável; se ambíguo, fallback **Claude Haiku 4.5** (rápido/barato) retornando `{ code | null, confidence }`.
  5. Agrupamento: mesma `media_group_id` → mesmo lote; mensagem com código novo no chat abre novo lote (fecha o anterior com `closed_at`), garantindo que fotos de imóveis diferentes nunca se misturem; foto sem código entra no lote aberto do chat.
  6. Para foto: usa o maior `PhotoSize`; cria `photos` com `sequence_number` = próximo do lote (ordem de `message_id`), `display_order` igual; `unique(batch_id, telegram_file_unique_id)` descarta repetidas.
  7. Incrementa `expected_photo_count`.
  8. Mensagem de texto respondendo a pedido de `telegram-reply-broker` com código → chama `assign_property_code` como service.

### batch-closer
**Propósito:** fechar lotes sem novas fotos há `app_settings.batch_close_minutes` e decidir se avançam ou viram pendência.
**Implementado:** RPC interna `close_due_batches(integer)`, chamada pela Edge
Function e cron a cada dois minutos. Vínculo de imóvel só ocorre com conta
padrão inequívoca; ausência de conta não bloqueia salvar os originais.
- **Auth:** interna (pg_cron a cada 2 min).
- **Input:** `{}`.
- **Output:** `{ closed: int, pending_identification: int, ambiguous: int }`.
- **Regras:**
  - Seleciona `photo_batches` com `status='received'`, `closed_at is null` e última foto mais antiga que a janela.
  - Sem código → `advance_batch_status(..., 'pending_identification')`, exceção `missing_property_code`, chama `telegram-reply-broker`.
  - Mais de um código detectado no lote → `ambiguous_batch` (não avança).
  - Com código único → vincula/cria `properties` (conta Imoview `is_default`), seta `closed_at` e `enqueue_job(batch,'download')` por foto.

### photo-downloader
**Propósito:** baixar cada foto do Telegram para `photos-original` preservando o original.
**Implementado:** RPCs `claim_download_job`, `complete_download_job` e
`fail_download_job` controlam leases, retentativas e conclusão. Preserva formato
JPEG/PNG/WebP e confere SHA-256 por readback privado. A decodificação completa
é feita pelo `batch-integrity-check`, também já implementado.
- **Auth:** interna (job `download`).
- **Input:** `{ job_id, batch_id, photo_id }`.
- **Output:** `{ ok, photo_id, original_path, sha256, size }`.
- **Regras:** `getFile` → download → upload em `photos-original/{property_code}/{batch_id}/original/{sequence_number}.jpg` (sem upsert; original nunca sobrescrito, exceto foto marcada `corrupted`, gravada como nova versão `{n}_r{attempt}.jpg`). Calcula sha256, tamanho; incrementa `download_attempts`; status `downloaded`. Quando todas as fotos do lote estão `downloaded` → `advance_batch_status('downloaded')` e `enqueue_job('verify')`. Falha → job `failed` com backoff (run_after +2^n min).

### batch-integrity-check
**Propósito:** garantir que o lote está completo e todas as imagens abrem antes da edição.
**Implementado em 18/12/2026:** decodificação integral JPEG/PNG/WebP com
ImageScript 4.4.2, sem aplicar orientação/perfil/gain map nem regravar bytes.
RPCs internas `claim_preparation_job`, `complete_integrity_job` e
`fail_preparation_job` controlam leases, conjunto exato das fotos, retentativas
e conclusão. Duplicatas são excluídas do fluxo por metadados, preservando linhas
de auditoria e objetos originais. Reparo salva outra versão e não sobrescreve
a anterior. Detalhes e limites em `docs/FASE2.md`.
- **Auth:** interna (job `verify`).
- **Input:** `{ job_id, batch_id }`.
- **Output:** `{ ok, total, valid, corrupted: uuid[], duplicates: uuid[] }`.
- **Regras:** decodifica cabeçalho (dimensões > 0) de cada original; grava width/height. Corrompida → status `corrupted`, novo job `download` se `download_attempts < max_retries`; senão exceção `unrecoverable_photo` (identifica a foto). Mesmo sha256 em duas fotos → mantém a de menor `sequence_number`, remove duplicata. Total válido ≠ `expected_photo_count` → aguarda/pendência. Tudo ok → `advance_batch_status('awaiting_edit')`, `enqueue_job('package')` e um job `edit` por foto.

### batch-zip-builder
**Propósito:** gerar `original.zip` e `edited.zip` mantendo a sequência.
**Implementação atual:** somente `original.zip`. ZIP streaming com fflate
0.8.4, sem recompressão dos arquivos e com nomes/ordem determinísticos. Readback
confere entradas, SHA-256, tamanho, CRC32 e diretório central; conclusão via
`complete_package_job`. O pacote editado depende da futura etapa de edição.
- **Auth:** interna (job `package`).
- **Input:** `{ job_id, batch_id, kind: 'original' | 'edited' }`.
- **Output:** `{ ok, zip_path, files: int }`.
- **Regras:** arquivos nomeados `001.jpg, 002.jpg...` por `sequence_number` (original) ou `display_order` (editado); grava em `batch-zips/{property_code}/{batch_id}/{kind}.zip`; atualiza `original_zip_path`/`edited_zip_path`. Não altera status.

### photo-editor
**Propósito:** aplicar o padrão de edição ativo a uma foto via OpenAI Images, sem tocar no original.
- **Auth:** interna (job `edit`, uma foto por invocação).
- **Input:** `{ job_id, batch_id, photo_id }`.
- **Output:** `{ ok, photo_id, edited_path }`.
- **Regras:** exige `editing_standards` com `is_active=true` e `approved_at` não nulo (senão exceção `edit_failed` "padrão não aprovado"). Prompt = `prompt` + cláusulas fixas: remover bagunça (se `remove_clutter`), corrigir iluminação, corrigir cores, e **proibição explícita** de alterar paredes, janelas, móveis fixos, metragem, vista ou acabamentos. Salva em `photos-edited/.../{sequence_number}.jpg` (upsert permitido). Verifica se o resultado decodifica e mantém proporção; falha → `edit_attempts++`, re-enfileira; esgotado → status `edit_failed` + exceção `edit_failed`. Status `editing` → `edited`. Ao último `edited` do lote → `advance_batch_status('edited')` e invoca `edited-batch-validator`.

### edited-batch-validator
**Propósito:** conferir o lote editado e deixá-lo pronto para envio.
- **Auth:** interna (chamada por `photo-editor` quando todas as fotos estão `edited`).
- **Input:** `{ batch_id }`.
- **Output:** `{ ok, ready: boolean, issues: string[] }`.
- **Regras:** quantidade editada = original válido; cada foto tem `edited_path` que abre; `display_order` contínuo sem duplicados; nenhuma foto de outro `batch_id`. Divergência → exceção `count_mismatch` e bloqueia. Sem `cover_photo_id` → aplica regra `first_photo` (`cover_source='default_first'`). Ok → `enqueue_job('package', kind edited)`, `advance_batch_status('ready_to_send')`, `enqueue_job('upload')`.

### imoview-uploader
**Propósito:** publicar as fotos editadas no imóvel correto do Imoview via API oficial (substitui o Playwright).
- **Auth:** interna (job `upload`).
- **Input:** `{ job_id, batch_id }`.
- **Output:** `{ ok, uploaded: int, cover_set: boolean }`.
- **Regras:** só roda com status `ready_to_send` e capa definida. Usa a conta `properties.imoview_account_id` (chave lida do Vault por `api_key_secret_name`). Lookup por código; não encontrado → `property_not_found_imoview` e para. Envia em `display_order`, grava `imoview_photo_id` e `imoview_sync_logs` (`upload_photo`) por foto; pula fotos já com `imoview_photo_id` (retomada idempotente). Define capa (`set_cover`). Erro → retry até `max_retries`, depois `upload_failed`. Sucesso → `advance_batch_status('sent')` e `enqueue_job('confirm')` com run_after +1 min.

### imoview-confirmer
**Propósito:** verificar no Imoview se as fotos e a capa ficaram salvas e registrar o resultado.
- **Auth:** interna (job `confirm`).
- **Input:** `{ job_id, batch_id }`.
- **Output:** `{ ok, photos_confirmed: boolean, cover_confirmed: boolean }`.
- **Regras:** consulta fotos do imóvel (`verify`); todos os `imoview_photo_id` presentes → `advance_batch_status('confirmed')`, `properties.last_confirmed_at=now()`. Faltando foto → re-enfileira `upload` (não confirma). Capa não confirmada → tenta `set_cover` uma vez, se falhar mantém `cover_confirmed=false`, abre `cover_not_confirmed` e **segue para o próximo job** (o lote pode ficar `confirmed` para fotos, mas nunca informa capa confirmada). Capa ok → `cover_confirmed=true`.

### job-dispatcher
**Propósito:** orquestrar a fila `processing_jobs`.
**Implementação atual:** visita download, integridade e ZIP, uma chamada por
estágio em cada execução. Antes de chamar verifica se há tempo suficiente para
o orçamento do estágio; se faltar, ele aguarda a próxima execução. Limite total
110 segundos, relay 120 segundos e chamada pg_net 125 segundos. Edição, upload
e confirmação não são executados nesta entrega.
- **Auth:** interna (pg_cron a cada 1 min).
- **Input:** `{ limit?: int }` (default 20).
- **Output:** `{ dispatched: int, failed: int }`.
- **Regras:** reivindica jobs via RPC `claim_jobs` (extensão, abaixo) com `FOR UPDATE SKIP LOCKED`, marca `running`, mapeia `job_type` → function (download→photo-downloader, verify→batch-integrity-check, edit→photo-editor, package→batch-zip-builder, upload→imoview-uploader, confirm→imoview-confirmer). Concorrência máx. de edição limitada (ex.: 4) para respeitar rate limit da OpenAI. Jobs `running` há > 10 min voltam a `queued`.

### manager-notifier
**Propósito:** avisar o Gestor pelo Telegram sobre pendências e lotes concluídos.
- **Auth:** interna (cron 5 min) ou chamada direta de outras functions.
- **Input:** `{ exception_id?: uuid }` (direto) ou `{}` (varredura).
- **Output:** `{ sent: int }`.
- **Regras:** respeita `notify_manager_telegram`; envia para `profiles.telegram_chat_id`; exceções `open` com `notified_at is null` → mensagem com tipo, código do imóvel e link `/pendencias`; seta `notified_at`. Resumo de lotes `confirmed` desde o último envio. Críticas (`upload_failed`, `unrecoverable_photo`, `cover_not_confirmed`) são enviadas na hora.

### telegram-reply-broker
**Propósito:** pedir ao corretor o código do imóvel ou esclarecimento de lote no próprio chat.
- **Auth:** interna (chamada por `batch-closer`).
- **Input:** `{ batch_id, reason: 'missing_code' | 'ambiguous' }`.
- **Output:** `{ ok, message_id }`.
- **Regras:** `sendMessage` com `reply_markup: force_reply` citando quantidade de fotos e horário; no máximo 1 pedido por lote a cada 30 min; resposta é tratada pelo `telegram-webhook`.

### imoview-property-lookup
**Propósito:** validar no painel um código de imóvel antes de atribuí-lo.
- **Auth:** usuário logado.
- **Input:** `{ property_code: string, imoview_account_id?: uuid }`.
- **Output:** `{ found: boolean, imoview_property_id?, title?, address? }`.
- **Regras:** sanitiza código; usa conta default se omitida; grava `imoview_sync_logs` (`lookup`) quando houver lote associado; nunca retorna a chave.

---

## Postgres Functions (RPC/triggers)

Todas as RPCs de Gestor são `security definer`, iniciam com `if not is_staff() then raise exception 'forbidden'` e definem `search_path = public`.

### is_staff() / is_owner()
- **Tipo:** função auxiliar (RLS).
- **Output:** boolean. `is_staff`: `auth.uid()` existe em `profiles`; `is_owner`: role = 'owner'.
- **Dispara:** avaliada nas policies.

### assign_property_code(batch_id uuid, property_code text)
- **Tipo:** RPC (Gestor) — também usada pelo webhook como service.
- **Output:** `{ property_id uuid, batch_status }`.
- **Regras:** lote deve estar `pending_identification` ou `received`; normaliza código (trim/upper); upsert em `properties` na conta default; seta `property_id`, `detected_property_code`, `closed_at`; resolve exceções `missing_property_code` abertas do lote; `advance_batch_status('received')` e `enqueue_job('download')` por foto pendente.
- **Dispara:** HTTP via RPC (tela /pendencias).

### split_batch(batch_id uuid, photo_ids uuid[], property_code text)
- **Tipo:** RPC (Gestor).
- **Output:** `{ new_batch_id uuid }`.
- **Regras:** todas as `photo_ids` devem pertencer ao lote; não permite esvaziar o lote original; cria novo `photo_batches` (mesmo broker/chat), move fotos renumerando `sequence_number`/`display_order` preservando a ordem relativa; recalcula `expected_photo_count` de ambos; atribui código via `assign_property_code`; se o original ficar homogêneo, resolve `ambiguous_batch`. Lotes já `sent`+ não podem ser separados.
- **Dispara:** RPC (/pendencias/:id/separar-lote).

### set_batch_cover(batch_id uuid, photo_id uuid)
- **Tipo:** RPC (Gestor).
- **Regras:** foto do mesmo lote e não `edit_failed`; `cover_source='manager_choice'`, `cover_confirmed` do imóvel volta a false. Se o lote já está `sent/confirmed`, enfileira `upload` (só re-aplica capa) e resolve `cover_not_confirmed` após confirmação.
- **Dispara:** RPC (/lotes/:id).

### reorder_batch_photos(batch_id uuid, ordered_photo_ids uuid[])
- **Tipo:** RPC (Gestor).
- **Regras:** o array deve conter exatamente todas as fotos do lote, sem repetição; atualiza `display_order` 1..n (`sequence_number` original nunca muda); permitido até `ready_to_send`; em `sent/confirmed` exige `retry_batch_step(...,'upload')`.
- **Dispara:** RPC.

### retry_batch_step(batch_id uuid, job_type text)
- **Tipo:** RPC (Gestor).
- **Regras:** `job_type` em ('download','verify','edit','package','upload','confirm'); zera `attempts` dos jobs falhos daquele tipo ou cria novos (`edit` → um por foto `edit_failed`); incrementa `photo_batches.retry_count`; registra `stage_history` com actor `manager`.
- **Dispara:** RPC.

### resolve_exception(exception_id uuid, note text)
- **Tipo:** RPC (Gestor).
- **Regras:** só `open`; seta `resolved`, `resolution_note`, `resolved_by=auth.uid()`, `resolved_at`. `cover_not_confirmed` resolvida manualmente **não** altera `cover_confirmed` (a capa só é confirmada pela API).
- **Dispara:** RPC.

### activate_editing_standard(standard_id uuid)
- **Tipo:** RPC (Gestor).
- **Regras:** desativa o atual e ativa o novo na mesma transação (índice único parcial); grava `approved_by`, `approved_at`. Lotes já editados não são reprocessados.
- **Dispara:** RPC (/padrao-edicao).

### enqueue_job(batch_id uuid, job_type text, photo_id uuid default null)
- **Tipo:** função interna (não exposta ao client: `revoke execute from authenticated`).
- **Output:** `job_id uuid`.
- **Regras:** não duplica job `queued/running` com mesmo (batch, photo, type); `max_attempts` = `app_settings.max_retries`.
- **Dispara:** chamada por RPCs e Edge Functions.

### advance_batch_status(batch_id uuid, to_status batch_status, note text)
- **Tipo:** função interna (service_role e RPCs).
- **Regras:** valida transição na ordem Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado (retorno permitido só em retry; `pending_identification`/`failed` de qualquer etapa). `ready_to_send` exige `cover_photo_id`; `confirmed` exige log `verify` bem-sucedido. Sincroniza `properties.current_stage` (exceto estados de exceção) e `updated_at`.
- **Dispara:** chamada pelas functions.

### log_stage_change()
- **Tipo:** trigger `AFTER UPDATE OF status ON photo_batches` (e `AFTER INSERT`).
- **Regras:** insere em `stage_history` (from/to, property_id, actor = 'manager' se `auth.uid()` não nulo, senão 'automation'). Tabela imutável.
- **Dispara:** INSERT/UPDATE de `photo_batches.status`.

### get_dashboard_counts()
- **Tipo:** RPC (Gestor).
- **Output:** `{ stage: batch_status, total int }[]` + `open_exceptions int`.
- **Regras:** apenas leitura; alimenta o kanban de /painel (atualizado via Realtime em `photo_batches` e `batch_exceptions`).

### Extensões (adicionadas por este agente, não detalhadas na ESTRUTURA)
- **claim_jobs(p_limit int) → setof processing_jobs** — função interna usada por `job-dispatcher`; `UPDATE ... WHERE id IN (SELECT ... FOR UPDATE SKIP LOCKED)` marcando `running` e `attempts+1`. Necessária para a regra de não processar o mesmo lote em paralelo.
- **set_updated_at()** — trigger `BEFORE UPDATE` em `properties`, `photo_batches`, `photos`, `processing_jobs`, `app_settings`.
- **notify_critical_exception()** — trigger `AFTER INSERT ON batch_exceptions` para tipos críticos; chama `manager-notifier` via `pg_net` com `exception_id`.
- **cleanup_old_zips()** — função de cron que remove objetos de `batch-zips` e zera `*_zip_path` em lotes `confirmed` com mais de 90 dias (originais e editadas são mantidos).

### Agendamentos pg_cron
| Job | Frequência | Ação |
|---|---|---|
| job-dispatcher | `* * * * *` (1 min) | `pg_net` POST para a Edge Function |
| batch-closer | `*/2 * * * *` | POST |
| manager-notifier | `*/5 * * * *` | POST |
| cleanup_old_zips | `0 3 * * *` (diário) | função SQL |
