# DE-PARA — Ahava Studio

Matriz de rastreabilidade entre banco (Supabase), Edge Functions/RPCs e páginas do painel Lovable. Nomes idênticos aos de docs/ESTRUTURA.md.

Fundação: `handle_invited_user` liga convites de `auth.users` a `profiles`;
`protect_profile_identity` protege ID e papel em `profiles`; ambos dão suporte
a `/login` e `/configuracoes`. `log_stage_change` registra INSERT e mudanças
efetivas de status em `photo_batches`. Na fase 1, escrita direta do cliente em
`properties`, `photo_batches` e `photos` é bloqueada; operações da fase 2 devem
passar pelas RPCs validadas. O singleton de `app_settings` é criado na instalação
(a coluna `id` é UUID; `singleton = 1` identifica a linha única).

## 1. Tabela (DB) → Functions/Endpoints → Páginas

| Tabela | Functions/Endpoints que a tocam | Páginas que a usam | Observação |
|---|---|---|---|
| profiles | manager-notifier (lê telegram_chat_id), activate_editing_standard (approved_by), resolve_exception (resolved_by), log_stage_change (actor_user_id), is_staff()/is_owner() | /login, /configuracoes | Só Gestor convidado; INSERT via service_role |
| brokers | telegram-webhook (identifica remetente), telegram-reply-broker | /corretores, /historico (filtro) | Corretor não tem login; chave telegram_user_id |
| imoview_accounts | imoview-uploader, imoview-confirmer, imoview-property-lookup, assign_property_code, split_batch | /configuracoes | Chave fica no Vault (IMOVIEW_API_KEY), nunca exposta |
| properties | assign_property_code, split_batch, advance_batch_status, imoview-property-lookup, imoview-uploader, imoview-confirmer, get_dashboard_counts | /painel, /imoveis, /imoveis/:property_code, /historico | current_stage sincronizado por advance_batch_status |
| telegram_messages | telegram-webhook (insert), batch-closer (processed) | /imoveis/:property_code (auditoria opcional) | Idempotência por telegram_update_id; sem DELETE |
| photo_batches | telegram-webhook, batch-closer, photo-downloader, batch-integrity-check, batch-zip-builder, photo-editor, edited-batch-validator, imoview-uploader, imoview-confirmer, assign_property_code, split_batch, set_batch_cover, retry_batch_step, advance_batch_status, log_stage_change, get_dashboard_counts | /painel, /lotes/:batch_id, /imoveis/:property_code, /pendencias, /pendencias/:exception_id/separar-lote | Unidade do fluxo Recebido → Confirmado |
| photos | telegram-webhook, photo-downloader, batch-integrity-check, batch-zip-builder, photo-editor, edited-batch-validator, imoview-uploader, split_batch, set_batch_cover, reorder_batch_photos | /lotes/:batch_id, /pendencias/:exception_id/separar-lote, /padrao-edicao (foto de teste) | unique(batch_id, telegram_file_unique_id) evita repetidas |
| editing_standards | photo-editor, activate_editing_standard | /padrao-edicao | Remoção de bagunça, iluminação, cores; um único ativo |
| processing_jobs | job-dispatcher, enqueue_job, retry_batch_step, assign_property_code, photo-downloader, batch-integrity-check, batch-zip-builder, photo-editor, imoview-uploader, imoview-confirmer | /lotes/:batch_id (status de reprocesso) | Fila com FOR UPDATE SKIP LOCKED |
| batch_exceptions | batch-closer, batch-integrity-check, photo-editor, edited-batch-validator, imoview-uploader, imoview-confirmer, manager-notifier, resolve_exception, assign_property_code, split_batch, get_dashboard_counts | /pendencias, /pendencias/:exception_id/separar-lote, /painel (contador) | Inclui cover_not_confirmed sem marcar capa |
| stage_history | log_stage_change (trigger), advance_batch_status | /imoveis/:property_code, /lotes/:batch_id | Imutável; insert só via trigger |
| imoview_sync_logs | imoview-uploader, imoview-confirmer, imoview-property-lookup | /imoveis/:property_code | Auditoria de lookup/upload_photo/set_cover/verify |
| app_settings | batch-closer (batch_close_minutes), batch-integrity-check / photo-editor / job-dispatcher (max_retries), edited-batch-validator (default_cover_rule), manager-notifier (notify_manager_telegram) | /configuracoes | Linha única id=1; UPDATE só owner |

## 2. Function/Endpoint → Tabelas → Páginas

| Function/Endpoint | Tabelas que toca | Página(s) que chama | Observação |
|---|---|---|---|
| telegram-webhook | telegram_messages, brokers, photo_batches, photos | — (webhook Telegram) | Regex + fallback Claude Haiku 4.5 para property_code |
| batch-closer | photo_batches, telegram_messages, batch_exceptions, processing_jobs, app_settings | — (cron 2 min) | Gera missing_property_code / ambiguous_batch; chama telegram-reply-broker |
| photo-downloader | photos, photo_batches, processing_jobs | — (job download) | Salva em bucket photos-original |
| batch-integrity-check | photos, photo_batches, batch_exceptions, processing_jobs, app_settings | — (job verify) | Corrompida → redownload; depois unrecoverable_photo |
| batch-zip-builder | photo_batches, photos, processing_jobs | — (job package) | original.zip / edited.zip em batch-zips |
| photo-editor | photos, editing_standards, batch_exceptions, processing_jobs, app_settings | /padrao-edicao (teste em foto exemplo) | OpenAI Images; grava em photos-edited, nunca no original |
| edited-batch-validator | photos, photo_batches, batch_exceptions, app_settings | — (todas fotos edited) | count_mismatch bloqueia envio; define capa padrão |
| imoview-uploader | properties, imoview_accounts, photo_batches, photos, batch_exceptions, imoview_sync_logs, processing_jobs | — (job upload) | Substitui Playwright; property_not_found_imoview |
| imoview-confirmer | properties, photo_batches, batch_exceptions, imoview_sync_logs, imoview_accounts | — (job confirm) | cover_confirmed=false + pendência se capa falhar |
| job-dispatcher | processing_jobs, app_settings | — (cron 1 min) | Invoca a function por job_type |
| manager-notifier | batch_exceptions, profiles, app_settings, photo_batches | — (cron 5 min) | Avisa Gestor via Telegram; marca notified_at |
| telegram-reply-broker | brokers, photo_batches | — (chamada por batch-closer) | Pede código ao corretor |
| imoview-property-lookup | imoview_accounts, properties, imoview_sync_logs | /pendencias, /pendencias/:exception_id/separar-lote, /lotes/:batch_id | Valida código antes de assign_property_code |
| assign_property_code | photo_batches, properties, batch_exceptions, processing_jobs, imoview_accounts | /pendencias, /lotes/:batch_id | Enfileira download |
| split_batch | photo_batches, photos, properties, batch_exceptions | /pendencias/:exception_id/separar-lote | Resolve ambiguous_batch |
| set_batch_cover | photo_batches, photos | /lotes/:batch_id, /pendencias | cover_source='manager_choice' |
| reorder_batch_photos | photos | /lotes/:batch_id | Ajusta display_order |
| retry_batch_step | processing_jobs, photo_batches | /lotes/:batch_id, /pendencias | Autoriza nova tentativa |
| resolve_exception | batch_exceptions, profiles | /pendencias | resolved_by / resolved_at |
| activate_editing_standard | editing_standards, profiles | /padrao-edicao | Registra aprovação |
| enqueue_job | processing_jobs | — (interna) | Usada pelas RPCs e functions |
| advance_batch_status | photo_batches, properties, stage_history | — (interna) | Sincroniza current_stage |
| log_stage_change | stage_history, photo_batches | — (trigger) | Histórico imutável |
| get_dashboard_counts | photo_batches, properties, batch_exceptions | /painel | Contagem por etapa + pendências |
| Realtime (photo_batches, batch_exceptions) | photo_batches, batch_exceptions | /painel, /pendencias | Atualização ao vivo do kanban |
| Supabase Auth | profiles | /login | Email+senha / magic link; sem cadastro público |
| Cron limpeza batch-zips | photo_batches (zip paths) | — (diário) | Remove ZIPs +90 dias |

**Checagem de órfãos:** todas as 13 tabelas têm ao menos uma function e uma página; /imoveis e /historico leem properties/photo_batches via select direto com RLS is_staff().
# Recepção implementada na fase 2

Integridade/ZIP implementados: `batch-integrity-check` →
`claim_preparation_job('verify')` / `complete_integrity_job` →
`photos.integrity_verified_at`, exclusão lógica de duplicatas e lote
`awaiting_edit`; `batch-zip-builder` → `claim_preparation_job('package')` /
`complete_package_job` → `batch-zips` e metadados/manifesto de `photo_batches`.
Recuperação mantém o original antigo e salva `{sequence}_r{attempt}.ext`.
Todas essas RPCs são internas, com EXECUTE somente service_role.

Fechamento e originais: `batch-closer` → `close_due_batches` → lotes finalizados
e jobs de download; `job-dispatcher` → `photo-downloader` →
`claim_download_job` / `complete_download_job` / `fail_download_job` →
`photos-original`, metadados de `photos`, jobs e histórico de etapa. RPCs
somente service_role. Cron usa assinatura transitória no relay `download-cron`,
com chave derivada no Vault; a chave administrativa só circula dentro das
Edge Functions. Nenhum segredo é exposto no painel. `verify` fica enfileirado
até a implementação da integridade completa.

`telegram-webhook` → RPC interna `ingest_telegram_update(jsonb)` →
`telegram_messages`, `photo_batches`, `photos`, `batch_exceptions` e histórico
por trigger. Somente service_role executa a RPC; nenhum acesso adicional de
escrita foi concedido ao painel. `telegram_messages.batch_id` liga a auditoria
ao lote. `photo_batches.telegram_user_id`, `telegram_topic_id` e `media_group_id`
isolam remetentes, tópicos e álbuns. Estado e limitações: `docs/FASE2.md`.

