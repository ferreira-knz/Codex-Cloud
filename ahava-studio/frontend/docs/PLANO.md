# Plano de Desenvolvimento — Ahava Studio

**Caminho de build: Lovable + Supabase.** Você evoluiu o app sozinho e pediu uma nova estrutura 100% automática, sem time de TI. O painel é gerado no Lovable e toda a automação (Telegram Bot API, edição via OpenAI, API do Imoview substituindo o Playwright) roda em Supabase Edge Functions + Cron. A pasta C:\Users\Ahava\AHAVA_Studio\Fotos é substituída pelos buckets `photos-original`, `photos-edited` e `batch-zips`.

Ordem: fundação → construção → polimento.

## Fase 1 — Fundação
**Entregável:** projeto no Lovable conectado ao Supabase, banco criado com RLS, buckets privados, login do Gestor e layout base com menu.

**Tabelas:** todas de db/schemas.sql (`profiles`, `brokers`, `imoview_accounts`, `properties`, `telegram_messages`, `photo_batches`, `photos`, `editing_standards`, `processing_jobs`, `batch_exceptions`, `stage_history`, `imoview_sync_logs`, `app_settings`).
**Páginas:** /login, layout com menu, /corretores, /configuracoes.
**Segredos:** TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, OPENAI_API_KEY, IMOVIEW_API_KEY.

- [ ] Criar projeto no Lovable e conectar ao Supabase
- [ ] Rodar db/schemas.sql (tabelas, enums, RLS, RPCs, trigger log_stage_change)
- [ ] Criar buckets privados e cadastrar segredos
- [ ] Login do Gestor (cadastro público desativado) e layout base
- [ ] Telas /corretores e /configuracoes

## Fase 2 — Construção
**Entregável:** fluxo completo Recebido → Confirmado automático: Telegram → download/integridade → ZIP → edição IA → validação → Imoview → confirmação, com painel e pendências.

**Functions:** telegram-webhook, batch-closer, telegram-reply-broker, job-dispatcher, photo-downloader, batch-integrity-check, batch-zip-builder, photo-editor, edited-batch-validator, imoview-property-lookup, imoview-uploader, imoview-confirmer.
**RPCs:** assign_property_code, split_batch, set_batch_cover, reorder_batch_photos, retry_batch_step, resolve_exception, activate_editing_standard, advance_batch_status, get_dashboard_counts.
**Páginas:** /padrao-edicao, /painel, /lotes/:batch_id, /pendencias, /pendencias/:exception_id/separar-lote.

- [ ] Recepção pelo Telegram e fechamento/separação de lotes
- [ ] Fila de jobs, download e conferência de integridade + ZIP
- [ ] Padrão de edição e edição automática por IA
- [ ] Envio e confirmação no Imoview (regra da capa não confirmada)
- [ ] Painel kanban, detalhe do lote e central de pendências

## Fase 3 — Polimento e lançamento
**Entregável:** app estável, notificações, histórico, telas com estados vazio/erro/loading, responsivo e publicado.

**Functions/Cron:** manager-notifier (5 min), limpeza de batch-zips (+90 dias).
**Páginas:** /imoveis, /imoveis/:property_code, /historico, revisão geral.

- [ ] Avisos ao Gestor pelo Telegram
- [ ] Telas de imóveis e histórico
- [ ] Estados vazio/erro/loading e responsividade
- [ ] Teste ponta a ponta com imóvel real e publicação
