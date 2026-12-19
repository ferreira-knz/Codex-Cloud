# Continuidade — Ahava Studio
Este arquivo resume o chat local para retomada no Codex Cloud. Não é uma transcrição integral.
Idioma do usuário: português brasileiro. Data da transferência: 18/12/2026.

## Pedido atual
Continuar fase 2: painel de lotes e /lotes/:batch_id com fotos e ZIP; usar lote02816. IA deve continuar DESATIVADA. Não aprovar regras, não cadastrar OpenAI, não chamar IA nem publicar site. Avisar ao concluir cada tarefa.
Usuário decidiu resolver créditos Lovable depois e pediu levar este chat ao Cloud.

## Fontes e arquitetura
Ler primeiro backend/SKILL.md, depois backend/README.md, docs/PLANO.md, PAGINAS.md e ESTRUTURA.md. Backend Supabase, frontend Lovable React/TanStack/Tailwind/shadcn. Banco canônico backend/db/schemas.sql. Não substituir stack, não expor segredos.
Supabase projeto fotqaelmrdtuiqwosbea.
Lovable projeto d5d9b31d-8e86-4c03-9be5-441648f09ef7.
Editor https://lovable.dev/projects/d5d9b31d-8e86-4c03-9be5-441648f09ef7
Prévia atual https://preview--ahava-studio-welcome.lovable.app
Origem id-preview antiga apresentou build desatualizado. Nenhuma publicação.

## Concluído e validado
Fase1: 13tabelas RLS, storage privado, login convite owner/manager, corretores e configurações. Segredos operacionais Telegram e Imoview cadastrados; valores não lidos. OpenAI deliberadamente ausente.
Fase2: webhook Telegram, fechamento automático, download de originais, verificação integral e deduplicação, ZIP.
Padrão de edição: tela concluída; save+update+reload reais com conta dono. Regras mantidas rascunho. RPCsave valida conteúdo e força ai_model disabled; versões aprovadas imutáveis. RPCactivate recebe standard_id e expected_updated_at bruto e rejeita versão alterada com40001; UI exige nova revisão, sem retry.
Última base frontend Lovable: 138testes reportados,7cenários simulados,buildlint passaram; revisão independente semHIGH/CRITICAL. Não confundir com arquivos novos de painel NÃO TESTADOS.

## Dados reais preservados
Lote02816 UUID7e7b269b-cb90-4a21-a240-2f22777e0462: awaiting_edit; property_idNULL, usar detected_property_code como fallback string preservando zero.
3JPEG originais, sequence_number/display_order1,2,3.
ZIP bucket privado batch-zips caminho02816/7e7b269b-cb90-4a21-a240-2f22777e0462/original.zip,264990bytes,001.jpg002.jpg003.jpg.
original_zip_sha256 691c51a373be99daa02f2f2185d20b541b25e664025e3c7b27eeee7a953f00ba.
Rascunho1cf8c872-58ef-40f5-bbf9-cae285351bec “Padrão Ahava — rascunho para revisão”:396caracteres; flags3true;is_activefalse;approved_by/atNULL;ai_modeldisabled.
Zerojobsedit,zero padrões aprovados na última consulta.

## Backend novo já aplicado
phase2_dashboard_counts_realtime: get_dashboard_counts() SECURITY INVOKER exige is_staff(), anonrevoked, retorna {total_batches,by_status:{9estados},open_exceptions}. Realownerquery:total1,awaiting_edit1,open0.
Realtime publication:photo_batches,photos,batch_exceptions,stage_history.
SQLem backend/db/phase2-dashboard.sql e canônico. Teste específico passou. Suíte completa posterior falhou em PGlite em ambiente com disco quase cheio; NÃO declarar72testespassaram.

## Frontend novo LOCAL, ainda NÃO sincronizado
frontend/src/lib/data/batches.ts
frontend/src/hooks/use-batch-updates.ts
frontend/src/routes/_authenticated/painel.tsx
frontend/src/routes/_authenticated/lotes.$batch_id.tsx
frontend/src/test/batches.test.ts
Implementação preliminar: kanban9estados,paginação20,filtroscódigo/corretor/data/pendências,contadoresglobaisRPC,Realtimecleanup. Detalhe fotos24/página,ordem,originais/editadas URLsprivadas300s,histórico/pendências20,ZIPsobdemanda. IAoffsem mutations.
DEPENDÊNCIAS NÃO INSTALADAS. TESTES/LINT/BUILD NÃO EXECUTADOS destas mudanças. Não alegar conclusão.
Primeiros componentes escritos antes dos testes; testes posteriores antes de novosfiltros. Não alegar TDDcompleto.
Revisar: tipagem/schemaZod completos nas listas/detalhe, FKjoins, paginação, signedURLbatchbinding, corretoreslimite100avisar/acomodar, cardsminiaturas/baixadas/capa, ZIP linkexpirado remover ou renovar, formatter, routeTreegerado pelo build. MediaonError foi corrigido para manualretrysemloop, verificar.
Não editar arquivos gerados manualmente. Não ativar retry/upload/ordem/capa sem RPCs seguras implementadas.

## Bloqueios e retomada
Lovable zero créditos e sem Git conectado; usuário disse vai repor mas depois resolveu adiar.
C:~60MB livres; npm install --ignore-scripts falhou ENOSPC; Windows/PowerShell/browser começaram falhar. Usuário disse liberaria2GB mas não confirmou feito.
Não apagar arquivos/caches do usuário. Cloud deve conseguir instalar deps fora Windows e concluir testes.
O repo Codex-Cloud existia privado e vazio. Ambiente salvo Codex-Cloud apareceu runnablefalse. Upload de contexto/código não equivale a iniciar tarefa Cloud.
Para prosseguir: revisarfontes, instalar deps, completarfunções, testar unidade/integração/E2E e cobertura80%novonegócio,buildlint,revisão segurança; sincronizarLovable somente quando viável; aceite real owner no02816 fotos/ZIP sem tocar pipeline.
Nenhuma senha, chave secreta, foto ou URL assinada deve ser adicionada ao Git.

## Retomada Cloud — frontend validado localmente
Execução real em `/workspace/ahava-work`, branch main; contexto lido antes das mudanças.
Verificação: 158 testes aprovados, build e TypeScript aprovados, lint zero erros
(seis avisos preexistentes). Correções de contratos Zod, corretores paginados,
prévias privadas, contagem de baixadas e expiração do ZIP. Relatório e limites em
`frontend/docs/VERIFICACAO-PAINEL-CLOUD.md`.
Aceite autenticado do dono e E2E real ainda pendentes; não marcar fase concluída.
Alterações locais, sem push/publicação. IA continua desativada; lote 02816 e
uploadImoview não foram alterados.

Código agora preservado no GitHub na branch `work/ahava-painel-cloud`, primeiro
commit `463c4ae326d5600c189453160bda59481b11dd613b74f8735dbffd586deff146`.
Servidor iniciado em 3000; HTTP Preview ainda não configurado. Dono informou
reposição de créditos Lovable; sem conector e sem sessão de editor verificada aqui.
