# Plano de Desenvolvimento — Ahava Studio

**Caminho de build: Lovable + Supabase.** Você evoluiu o app sozinho e pediu uma nova estrutura 100% automática, sem time de TI. O painel é gerado no Lovable e toda a automação (Telegram Bot API, edição via OpenAI, API do Imoview substituindo o Playwright) roda em Supabase Edge Functions + Cron. A pasta C:\Users\Ahava\AHAVA_Studio\Fotos é substituída pelos buckets `photos-original`, `photos-edited` e `batch-zips`.

Ordem: fundação → construção → polimento.

## Fase 1 — Fundação

Banco instalado e validado no Supabase **Ahava Studio**
(`fotqaelmrdtuiqwosbea`) em 17/12/2026. As 13 tabelas têm RLS, os três buckets
são privados e os triggers foram verificados. Grants explícitos da Data API
foram aplicados. Lovable conectado ao projeto existente; login e layout
implementados. Convite do primeiro dono enviado e perfil owner validado no banco.
Aceite autenticado realizado em 18/12/2026: conta do dono reconhecida, regras
salvas e persistidas após recarregar, valor original restaurado e perfil salvo. Os três segredos
operacionais foram confirmados na lista do Dashboard, sem consultar valores;
`OPENAI_API_KEY` adiada por decisão do dono.
Roteiro em `docs/FASE1.md`.

**Entregável:** projeto no Lovable conectado ao Supabase, banco criado com RLS, buckets privados, login do Gestor e layout base com menu.

**Tabelas:** todas de db/schemas.sql (`profiles`, `brokers`, `imoview_accounts`, `properties`, `telegram_messages`, `photo_batches`, `photos`, `editing_standards`, `processing_jobs`, `batch_exceptions`, `stage_history`, `imoview_sync_logs`, `app_settings`).
**Páginas:** /login, layout com menu, /corretores, /configuracoes.
**Segredos:** TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, OPENAI_API_KEY, IMOVIEW_API_KEY.

- [x] Criar projeto no Lovable e conectar ao Supabase
- [x] Rodar db/schemas.sql (tabelas, enums, RLS, helpers e trigger log_stage_change; RPCs operacionais ficam na fase 2)
- [x] Criar buckets privados e cadastrar segredos — três operacionais confirmados; OPENAI_API_KEY adiada pelo dono

Buckets privados criados e os nomes `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_WEBHOOK_SECRET` e `IMOVIEW_API_KEY` confirmados como salvos na lista
de segredos do Supabase. A validade junto aos provedores será exercitada nas
integrações da fase 2; valores não foram abertos. Por decisão explícita do dono,
`OPENAI_API_KEY` fica adiada; edição por IA permanece indisponível até cadastro.
- [x] Login do Gestor (cadastro público desativado) e layout base — acesso real do dono confirmado em 18/12/2026
- [x] Telas /corretores e /configuracoes — implementadas e verificadas com a sessão real do dono

Corretores e Configurações concluídas após retomada da execução. Lovable
reportou 100 testes aprovados, build aprovado e lint sem erros (seis avisos
de Fast Refresh do template). Cobertura dos módulos de negócio: 99,67% de
instruções, 96,91% de ramificações, 100% de funções e linhas. Esses percentuais
não incluem rotas, componentes e hooks. Relatório no projeto Lovable:
`.lovable/reports/phase1-verification.md`. Revisão independente do snapshot
final não encontrou problemas HIGH/CRITICAL. Não houve publicação.

**Fase 1 concluída em 18/12/2026**, com a chave OpenAI adiada por decisão do dono.
No aceite real, a janela de fechamento foi alterada de 10 para 11 minutos, salva
e confirmada após recarregar; depois restaurada para 10 e novamente confirmada
após recarregar. O perfil retornou “Perfil salvo.” sem alteração dos dados.
Corretores carregou a lista vazia real e o formulário rejeitou ausência de nome
e ID Telegram. CRUD de corretor e permissões foram verificados anteriormente
em transações de banco revertidas; não foi criado corretor fictício pela UI.
Recuperação de senha não foi disparada neste aceite. Contas Imoview ainda sem
cadastro; configuração e teste da integração ficam para a fase 2.

## Fase 2 — Construção
**Entregável:** fluxo completo Recebido → Confirmado automático: Telegram → download/integridade → ZIP → edição IA → validação → Imoview → confirmação, com painel e pendências.

**Functions:** telegram-webhook, batch-closer, telegram-reply-broker, job-dispatcher, photo-downloader, batch-integrity-check, batch-zip-builder, photo-editor, edited-batch-validator, imoview-property-lookup, imoview-uploader, imoview-confirmer.
**RPCs:** assign_property_code, split_batch, set_batch_cover, reorder_batch_photos, retry_batch_step, resolve_exception, activate_editing_standard, advance_batch_status, get_dashboard_counts.
**Páginas:** /padrao-edicao, /painel, /lotes/:batch_id, /pendencias, /pendencias/:exception_id/separar-lote.

- [x] Publicar telegram-webhook, registrar o bot e validar autenticação e gravação transacional — 18/12/2026; teste real confirmou três fotos no mesmo lote do código 02816, na ordem correta e sem exceções
- [x] Fechamento automático e fila de download — cron ativo; lote 02816 fechado após a janela de dez minutos
- [x] Download dos originais para Storage privado — três fotos de 02816, ordem preservada e SHA-256 confirmado por readback
- [ ] Separação administrativa de lotes ambíguos (recepção inicial já agrupa álbuns)
- [x] Conferência integral de integridade e deduplicação por hash — lote 02816: três imagens decodificadas, nenhuma corrompida ou duplicada
- [x] ZIP dos originais no bucket privado — lote 02816: original.zip com 001.jpg, 002.jpg e 003.jpg; readback validou conteúdo, ordem, hashes, tamanhos e CRC
- [x] Padrão de edição — salvamento, atualização e persistência após reload validados com o dono; regras mantidas em rascunho, IA desativada (docs/FASE2.md)
- [ ] Edição automática por IA — desativada e adiada pelo dono; sem OPENAI_API_KEY
- [ ] Envio e confirmação no Imoview (regra da capa não confirmada)
- [ ] Garantir escolha não ambígua da conta Imoview padrão antes de ativar o pipeline (a fase 1 permite marcar mais de uma conta como padrão; não há unicidade no schema)
- [ ] Painel kanban, detalhe do lote e central de pendências

## Fase 3 — Polimento e lançamento
**Entregável:** app estável, notificações, histórico, telas com estados vazio/erro/loading, responsivo e publicado.

**Functions/Cron:** manager-notifier (5 min), limpeza de batch-zips (+90 dias).
**Páginas:** /imoveis, /imoveis/:property_code, /historico, revisão geral.

- [ ] Avisos ao Gestor pelo Telegram
- [ ] Telas de imóveis e histórico
- [ ] Estados vazio/erro/loading e responsividade
- [ ] Teste ponta a ponta com imóvel real e publicação
