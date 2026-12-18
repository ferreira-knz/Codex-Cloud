# PRS — Ahava Studio

Especificação de requisitos de sistema do Ahava Studio, evolução do app atual (Playwright + Supabase só para login + status apenas na tela do computador) para uma estrutura 100% automática: Telegram Bot API → Supabase → edição por IA → API do Imoview.

**Requisitos funcionais inferidos (referência de rastreio):**
- RF-01: Receber fotos dos corretores pelo Telegram e identificar o remetente.
- RF-02: Identificar o código do imóvel a partir da mensagem.
- RF-03: Separar lotes de imóveis diferentes na mesma conversa.
- RF-04: Baixar as fotos na ordem original e organizar por código.
- RF-05: Verificar integridade e completude do lote (rebaixar corrompidas).
- RF-06: Preparar o pacote (ZIP) preservando originais separados.
- RF-07: Editar fotos automaticamente pelo padrão aprovado (bagunça, iluminação, cores).
- RF-08: Validar o lote editado (quantidade, ordem, sem repetidas).
- RF-09: Definir/aprovar capa.
- RF-10: Enviar fotos ao Imoview na conta e imóvel corretos.
- RF-11: Confirmar o resultado no Imoview e tratar falha de capa.
- RF-12: Exibir etapa atual de cada imóvel (Recebido → Confirmado) com histórico.
- RF-13: Registrar e resolver exceções pelo Gestor.
- RF-14: Notificar o Gestor.
- RF-15: Controle de acesso por login.
- RF-16: Gerenciar padrão de edição, corretores e configurações.

## 1. Requisitos de sistema

**RS-01:** A Edge Function `telegram-webhook` deve rejeitar com HTTP 401 qualquer requisição cujo header `X-Telegram-Bot-Api-Secret-Token` difira de `TELEGRAM_WEBHOOK_SECRET`.
Rastreia: RF-01

**RS-02:** `telegram-webhook` deve ser idempotente: um `telegram_update_id` já existente em `telegram_messages` não pode gerar nova linha nem nova foto (constraint UNIQUE) e deve responder 200.
Rastreia: RF-01

**RS-03:** Mensagens de `telegram_user_id` não cadastrado/ativo em `brokers` devem ser gravadas com `broker_id` nulo e gerar resposta ao remetente informando que não está autorizado, sem criar lote.
Rastreia: RF-01

**RS-04:** O código do imóvel deve ser extraído por regex configurável; se a regex não encontrar, chamar Claude Haiku 4.5 com saída JSON `{code, confidence}`; confiança < 0.8 é tratada como código ausente.
Rastreia: RF-02

**RS-05:** `batch-closer` deve fechar lotes sem novas fotos há `app_settings.batch_close_minutes`; lote sem código vai para `pending_identification` e cria exceção `missing_property_code` em até 2 min após o fechamento.
Rastreia: RF-02, RF-13

**RS-06:** Fotos com códigos diferentes no mesmo chat devem gerar `photo_batches` distintos; se o limite entre lotes for indeterminável, o lote recebe exceção `ambiguous_batch` e não avança.
Rastreia: RF-03

**RS-07:** A RPC `split_batch` deve mover as fotos informadas para um novo lote do código indicado em uma única transação, renumerando `sequence_number` preservando a ordem relativa.
Rastreia: RF-03, RF-13

**RS-08:** `photo-downloader` deve baixar via `getFile` em ordem de `sequence_number`, salvar em `photos-original/{property_code}/{batch_id}/original/{seq}.jpg` e gravar `original_sha256`.
Rastreia: RF-04

**RS-09:** A constraint `unique(batch_id, telegram_file_unique_id)` deve impedir fotos repetidas no mesmo lote.
Rastreia: RF-04, RF-08

**RS-10:** `batch-integrity-check` deve decodificar cada imagem (dimensões > 0); falha marca `corrupted`, rebaixa até `max_retries` e depois cria `unrecoverable_photo`. O lote só vai para `awaiting_edit` se todas estiverem `downloaded` e a contagem = `expected_photo_count`.
Rastreia: RF-05

**RS-11:** A policy de Storage deve negar UPDATE/DELETE em `photos-original` para qualquer papel, inclusive pelo frontend.
Rastreia: RF-06

**RS-12:** `batch-zip-builder` deve gerar `original.zip` com arquivos nomeados `001.jpg, 002.jpg...` na ordem de `sequence_number`.
Rastreia: RF-06

**RS-13:** `photo-editor` deve processar uma foto por invocação usando o `editing_standards` com `is_active = true`; sem padrão ativo, o job falha com erro e o lote não avança.
Rastreia: RF-07, RF-16

**RS-14:** Foto editada deve ser salva somente em `photos-edited`; falha na edição gera nova tentativa até `max_attempts` e depois exceção `edit_failed`.
Rastreia: RF-07

**RS-15:** `edited-batch-validator` deve bloquear o avanço (exceção `count_mismatch`) se a quantidade de fotos editadas diferir das originais ou se alguma não abrir.
Rastreia: RF-08

**RS-16:** Lote só pode entrar em `ready_to_send` com `cover_photo_id` não nulo; sem escolha do Gestor, aplicar a regra `first_photo`.
Rastreia: RF-09

**RS-17:** `set_batch_cover` deve rejeitar `photo_id` que não pertença ao lote informado.
Rastreia: RF-09

**RS-18:** `imoview-uploader` deve consultar o imóvel pelo código na `imoview_accounts` vinculada; resposta vazia gera `property_not_found_imoview` e nenhum upload é feito.
Rastreia: RF-10

**RS-19:** O upload deve seguir `display_order` crescente e registrar cada chamada em `imoview_sync_logs` com `http_status`.
Rastreia: RF-10

**RS-20:** `imoview-confirmer` só pode marcar `confirmed` após verificar via API que o número de fotos no imóvel ≥ fotos enviadas.
Rastreia: RF-11

**RS-21:** Se a capa não for confirmada, o sistema deve tentar `set_cover` mais uma vez, manter `cover_confirmed = false`, criar exceção `cover_not_confirmed` e liberar o próximo job da fila sem bloquear.
Rastreia: RF-11, RF-13

**RS-22:** Toda mudança em `photo_batches.status` deve gerar linha em `stage_history` via trigger e sincronizar `properties.current_stage`.
Rastreia: RF-12

**RS-23:** O `/painel` deve refletir mudanças de etapa via Realtime em até 5 s sem recarregar a página.
Rastreia: RF-12

**RS-24:** `job-dispatcher` deve selecionar jobs com `FOR UPDATE SKIP LOCKED`, evitando que o mesmo job seja processado duas vezes.
Rastreia: RF-04, RF-07, RF-10

**RS-25:** `manager-notifier` deve enviar ao `profiles.telegram_chat_id` cada exceção aberta com `notified_at` nulo e preencher `notified_at` após sucesso.
Rastreia: RF-14

**RS-26:** Cadastro público deve estar desativado no Supabase Auth; usuários sem linha em `profiles` não obtêm dados (RLS `is_staff()`).
Rastreia: RF-15

**RS-27:** `activate_editing_standard` deve desativar o padrão anterior e registrar `approved_by`/`approved_at` atomicamente (índice parcial único em `is_active`).
Rastreia: RF-16

## 2. Arquitetura

```
[Corretores] --fotos+código--> [Telegram Bot API]
                                    | webhook
                                    v
+------------------- SUPABASE --------------------+
| Edge: telegram-webhook -> telegram_messages      |
|        batch-closer (cron 2min)                  |
| processing_jobs <- job-dispatcher (cron 1min)    |
|   download -> verify -> package -> edit ->       |
|   validate -> upload -> confirm                  |
| Postgres (RLS) | Storage (original/edited/zips)  |
| Realtime -> painel | manager-notifier (cron 5min)|
+--------------------------------------------------+
     |            |               |
     v            v               v
 [OpenAI     [Claude Haiku   [API Imoview]
  Images]     4.5 código]

[Gestor] <-> [Painel Lovable (React)] <-> Supabase (Auth + RPCs + Realtime)
```

- **Frontend:** painel Lovable (kanban por etapa, lotes, pendências, padrão de edição). Só lê dados e chama RPCs; nunca acessa chaves.
- **Backend:** Supabase concentra estado (antes só na tela do PC), arquivos (antes em C:\Users\Ahava\AHAVA_Studio\Fotos) e toda a orquestração via fila `processing_jobs`.
- **Integrações:** Telegram (entrada e avisos), OpenAI (edição), Claude Haiku (extração de código), API Imoview (substitui o Playwright).

## 3. Stack tecnológica

- **Backend (não negociável):** Supabase — Postgres com RLS, Auth (email+senha que você já usa, magic link opcional), Storage privado, Edge Functions Deno, Realtime, pg_cron. Substitui também o Cloudflare no login.
- **Frontend: Lovable + Supabase.** Você construiu e mantém o app sozinho e não citou time de TI; pediu para evoluí-lo "dentro de uma nova estrutura". O Lovable gera React + Tailwind + shadcn/ui com integração nativa ao Supabase, permitindo ajustar o painel por linguagem natural.
- **IA:** OpenAI Images (edição com as regras fixas: remoção de bagunça, iluminação e cores, automatizando os prompts manuais do ChatGPT) — pago por imagem; Claude Haiku 4.5 (~US$0.80/Mtok in, US$4/Mtok out) para extrair códigos.
- **Automação:** só Edge Functions + Cron; Make não é necessário. Playwright é aposentado em favor da API oficial do Imoview.
- **Custos:** Lovable Pro R$95/mês; Supabase Pro R$125/mês (originais + editadas estouram rápido os 500MB do Free). Telegram Bot API gratuita.

## 4. Segurança

- **Autenticação:** Supabase Auth, sem signup público; Gestor convidado. Corretores não têm conta — identificados por `telegram_user_id` em `brokers`.
- **RLS (todas as tabelas habilitadas):**
  - `profiles`: lê/edita o próprio; owner gerencia roles.
  - `brokers`, `properties`, `editing_standards`: CRUD para `is_staff()`, DELETE só owner.
  - `telegram_messages`, `imoview_sync_logs`, `stage_history`: SELECT staff; escrita só service_role/trigger; sem DELETE (auditoria).
  - `photo_batches`, `photos`: INSERT service_role; UPDATE staff restrito a código, capa e ordem via RPCs security definer.
  - `processing_jobs`: escrita só service_role/RPC.
  - `batch_exceptions`: staff resolve; sem DELETE.
  - `imoview_accounts`: guarda apenas o nome do segredo, nunca a chave.
  - `app_settings`: UPDATE só owner.
- **Storage:** buckets privados, acesso via signed URLs curtas (≤ 1h); originais imutáveis.
- **Segredos:** `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `IMOVIEW_API_KEY` em env das Edge Functions/Vault; nunca hardcoded nem no bundle do Lovable.
- **LGPD:** fotos podem conter pessoas, documentos ou objetos pessoais dos proprietários; edição remove bagunça e o acesso é restrito ao Gestor. Dados de corretores (nome, id Telegram) com base legal de execução contratual. `raw_payload` do Telegram retido por 180 dias; ZIPs apagados após 90 dias. Prompts enviados a OpenAI/Anthropic sem dados pessoais além das imagens.

## 5. Performance

- **Volume esperado (suposição):** imobiliária de pequeno/médio porte — ~5 a 20 imóveis/semana, 20–40 fotos por lote, ~3 MB por foto → ~1–2 GB/mês somando originais + editadas, justificando Supabase Pro (100 GB).
- **Índices críticos:** `processing_jobs(status, run_after)`; `telegram_messages(telegram_update_id)` UNIQUE; `photos(batch_id, sequence_number)` e `(batch_id, telegram_file_unique_id)` UNIQUE; `photo_batches(status)`; `properties(imoview_account_id, property_code)` UNIQUE; `batch_exceptions(status, created_at desc)`.
- **Limites conhecidos:**
  - Edge Functions: timeout ~60s de wall-clock e memória limitada → edição e upload processam **uma foto por invocação**; ZIP gerado em streaming.
  - Telegram `getFile`: arquivos até 20 MB via Bot API; fotos comprimidas pelo Telegram (recomendar envio como "arquivo" para qualidade máxima).
  - Webhook do Telegram deve responder rápido: gravar e enfileirar, sem processamento pesado.
  - OpenAI Images: latência de 10–40s por imagem e rate limits → concorrência máxima configurável (ex.: 3 edições simultâneas).
  - API Imoview: respeitar rate limit desconhecido com backoff exponencial (`run_after`).
- **Meta:** lote de 30 fotos de Recebido a Confirmado em < 30 min sem exceções; painel carregando em < 2 s via `get_dashboard_counts()`.