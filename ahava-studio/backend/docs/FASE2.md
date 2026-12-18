# Fase 2 — Recepção pelo Telegram

## Escopo desta entrega

Etapas implementadas: webhook autenticado, registro atômico de mensagens,
separação inicial de lotes, fechamento automático e download de originais para
Storage privado, integridade por decodificação integral e ZIP de originais.
Edição, publicação e novas telas do painel continuam nas etapas seguintes.
`pending_download` não significa arquivo salvo no bucket.

## Integridade e ZIP — aceite de 18/12/2026

Migrações: `db/phase2-integrity.sql` e `db/phase2-integrity-repair.sql`, incluídas
no schema completo para instalação nova. No banco existente foram aplicadas
como migração, sem reaplicar a fundação.

`batch-integrity-check` abre cada imagem JPEG/PNG/WebP por inteiro usando
ImageScript 4.4.2 e confere pixels, dimensões, hash, tamanho e conjunto exato
das fotos do lote. A orientação EXIF, o perfil de cor e gain maps não são
aplicados: o objetivo é verificar, sem transformar ou substituir o original.
WebP também exige comprimento RIFF consistente para rejeitar cauda truncada.

Duplicatas por SHA-256 mantêm o primeiro `sequence_number`; as demais recebem
`duplicate_of_photo_id`, preservando o arquivo original e a linha de auditoria.
`received_photo_count` guarda a contagem recebida e `expected_photo_count` passa
a representar as fotos únicas do fluxo. Não há exclusão de objeto original.

Imagem corrompida recebe `corrupted`. Se ainda houver tentativas de download,
o lote retorna a `received` e o job existente é reenfileirado com backoff.
O downloader grava uma nova versão `{sequence}_r{attempt}.ext`, conservando o
objeto anterior. Após o reparo, uma nova verificação fica garantida, mesmo se
falhas transitórias já consumiram seu orçamento técnico; o limite absoluto
de recuperação continua nos jobs de download. Esgotamento gera exceção e falha
do lote, sem liberação indevida para edição.

A conclusão verificada muda o lote para `awaiting_edit` e cria o job `package`.
Nenhum job de edição é executado ou criado automaticamente nesta entrega.
`batch-zip-builder` monta somente `original.zip`, usando fflate 0.8.4,
ZipPassThrough e upload por ReadableStream. Guarda um original de cada vez,
não o lote e o pacote inteiro na memória. Nomes são `001.ext`, `002.ext` etc.,
na ordem original, preservando o formato e os bytes. Datas ZIP são fixas para
retomadas determinísticas. A gravação é sem upsert; pacote existente só é
aceito após conferir todas as entradas contra o manifesto esperado.

O ZIP salvo é lido como stream e suas entradas são verificadas por SHA-256,
tamanho e ordem; CRC32, tamanhos do diretório central e limites do arquivo
também são conferidos. O hash do pacote e o manifesto por entrada ficam em
`photo_batches`. As RPCs internas exigem lease vigente, dados coerentes com
o snapshot e EXECUTE exclusivo de `service_role`.

### Resultado real do lote 02816

- Lote: `7e7b269b-cb90-4a21-a240-2f22777e0462`.
- Integridade concluída às 15:44:50 UTC de 18/12/2026: três imagens aprovadas,
  três únicas, nenhuma corrompida e nenhuma exceção aberta.
- Estado final: `awaiting_edit` (Aguardando edição).
- Pacote privado: `batch-zips/02816/7e7b269b-cb90-4a21-a240-2f22777e0462/original.zip`.
- ZIP: 264.990 bytes, entradas `001.jpg`, `002.jpg`, `003.jpg`.
- Cada entrada mantém o tamanho e SHA-256 do original conferido anteriormente.
- SHA-256 do ZIP: `691c51a373be99daa02f2f2185d20b541b25e664025e3c7b27eeee7a953f00ba`.
- Jobs `verify` e `package`: `done`, primeira tentativa, sem erro.
- Novo ciclo do dispatcher não duplicou jobs nem pacote; existe um objeto ZIP.
- Bucket `batch-zips` permanece privado. Não houve edição nem envio ao Imoview.

### Validação e limites

70 testes locais aprovados com `npm test`, incluindo PostgreSQL embutido e
decodificadores/ZIP reais. A consolidação do schema inicialmente fez um teste
reaplicar a migração; o fixture foi corrigido para instalar o schema completo
uma única vez. A regressão da última recuperação com falha transitória foi
observada falhando antes da correção e passou depois.

Handlers de integridade, ZIP, downloader, dispatcher, relay e helper de
autenticação: 100% linhas, 89,36% ramificações e 96,67% funções nos testes
executados. Não representa cobertura SQL, biblioteca externa ou aplicação
inteira. A revisão independente encontrou o orçamento de verificação que
poderia prender um lote; a correção garante tentativa após reparo bem-sucedido.

Limites operacionais: até 100 fotos, 20 MiB por original, 12 milhões de pixels
por imagem na decodificação e 256 MiB no pacote. Checker tem prazo de 30 segundos
e ZIP 45 segundos. O dispatcher reserva tempo antes de reivindicar cada estágio,
com orçamento total de 110 segundos, relay 120 segundos e pg_net 125 segundos.
Lote acima desses limites falha e entra em retentativa/pendência, nunca avança
com verificação parcial. Ainda não há checkpoint de decodificação por foto.
Limites da plataforma conferidos na documentação atual do Supabase, em
`https://supabase.com/docs/guides/functions/limits`.

## Segurança e instalação

- `telegram-webhook` valida `X-Telegram-Bot-Api-Secret-Token` antes de ler o corpo.
  A verificação JWT da plataforma é desativada somente para aceitar o webhook
  externo; a autenticação por segredo permanece obrigatória.
- Segredos vêm do ambiente das Edge Functions. Nenhum token é devolvido ou
  incluído no frontend. O corpo tem limite de 256 KiB e chamadas ao banco têm
  prazo máximo; erro de persistência retorna 503 para permitir reenvio.
- `ingest_telegram_update(jsonb)` é SECURITY INVOKER e somente `service_role`
  pode executá-la. A transação grava mensagem, lote, foto e exceção juntos.
- Não reaplicar `db/schemas.sql` em banco existente. A atualização desta entrega
  está em `db/phase2-telegram.sql`; o schema completo inclui essa atualização
  para instalações novas.
- O registro do Telegram usa uma função de configuração temporária, com
  autenticação própria de uso operacional, destino e nome do bot fixos. Após
  configurar e testar, seu endpoint deve ser substituído por resposta 410.
  Não deixar capacidade de reconfiguração ativa.
- O registro preserva mensagens pendentes (`drop_pending_updates=false`), aceita
  somente updates `message` e limita a conexão de entrega a uma por vez.

## Regras da recepção

- Identifica o remetente por `from.id`, isolando chat, remetente e tópico.
- Uma atualização repetida não recria mensagem nem foto. Arquivos repetidos
  no mesmo lote são descartados por `file_unique_id`.
- Álbuns usam `media_group_id`. Código explícito diferente em outro envio cria
  lote separado; contradição dentro do mesmo álbum gera pendência.
- Código pode vir como `Imóvel 12345`, `Código: 12345`, `Ref: 12345` ou uma
  mensagem contendo somente o número. Códigos reconhecidos contêm dígitos.
  Não há extração por IA nem adivinhação quando o texto é insuficiente.
- Um código textual pode contextualizar o próximo álbum dentro da janela,
  sendo consumido para impedir reutilização indevida por álbuns posteriores.
- A maior versão de `photo` é selecionada. Documentos com MIME `image/*`
  também são registrados. Outros arquivos não entram como fotos.
- A ordem é calculada por `message_id`, mesmo com entrega invertida. Lotes com
  `intake_finalized_at` preenchido não recebem novas fotos nem renumeração;
  mensagens tardias do mesmo álbum vão para outro lote em pendência.

## Fechamento e originais — implementação de 18/12/2026

- Migração operacional: `db/phase2-downloads.sql`, seguida de
  `db/phase2-intake-freeze.sql`; o schema de instalação nova contém ambas.
- `batch-closer` é chamado a cada dois minutos. A janela é lida de
  `app_settings.batch_close_minutes` e conta desde a última atividade recebida
  ou enviada do lote (o horário mais recente). Contextos sem fotos não ocupam
  a fila de candidatos, e a condição é revalidada após adquirir o lock.
- Sem código, corretor ativo ou com exceção aberta, não há download automático.
  O lote fica em pendência. Fechar lote válido grava `intake_finalized_at` e
  cria um job idempotente por foto.
- Se houver exatamente uma conta Imoview padrão, o imóvel é vinculado nessa
  conta. Sem uma conta padrão inequívoca, `property_id` continua nulo; o código
  detectado permite preservar os originais sem escolher uma conta arbitrária.
- `job-dispatcher` roda a cada minuto e visita download, integridade e ZIP,
  uma chamada por estágio com tempo suficiente. Não consome edição ou envio.
- `photo-downloader` reivindica uma foto por transação, com token de lease.
  Chamadas concorrentes não reivindicam o mesmo job; leases vencidas recebem
  nova tentativa com backoff. Conclusões com token antigo são rejeitadas.
- `max_retries` é interpretado como retentativas após a primeira tentativa:
  `max_attempts=1+max_retries`. Esgotamento gera `unrecoverable_photo` e falha
  do lote, sem informar download concluído.
- Download usa getFile e origem fixa Telegram, rejeita caminhos inseguros e
  redirecionamentos, limita cada arquivo a 20 MiB e aceita JPEG, PNG e WebP.
  Preserva bytes e formato, sem conversão ou edição.
- Caminho: `photos-original/{codigo}/{batch_id}/original/{sequencia}.{ext}`.
  Não há upsert. Em retomada após upload, objeto existente só é aceito se o
  SHA-256 e tamanho forem idênticos; arquivo divergente não é sobrescrito.
- O arquivo é lido de volta do Storage privado e seu hash conferido antes de
  persistir caminho, tamanho e dimensões. O lote só muda para `downloaded`
  quando todas as fotos esperadas estiverem baixadas. O job `verify` aciona
  a conferência integral implementada nesta entrega.
- Assinatura e dimensões no downloader são validações básicas. A conferência
  completa, duplicidade por hash e ZIP são executados pelos estágios seguintes
  do dispatcher, já implementados.
- Os endpoints internos exigem JWT na plataforma e comparação exata com a
  chave service_role no handler. Nenhuma permissão de escrita foi concedida
  ao cliente. O cron chama o relay `download-cron` usando HMAC com ação fixa
  (`close`/`dispatch`) e validade curta. A chave derivada fica no Vault e no
  cálculo server-side; a fila HTTP nunca recebe chave administrativa ou chave
  persistente. A chave é derivada por SHA-256 de um domínio fixo e do segredo
  do webhook, sem revelar o segredo original.
- Cron e pg_net: `db/phase2-automation.sql`. Essa configuração de infraestrutura
  é separada dos testes locais de schema, que usam PostgreSQL embutido.
  Após instalar, remover a RPC temporária `configure_download_automation` e
  substituir `download-bootstrap` por resposta 410.

Validação local desta etapa: 56 testes aprovados. Handlers de fechamento,
dispatcher, downloader, relay e bootstrap: 100% linhas/funções e 91,50% ramificações;
essa cobertura não mede SQL nem o runtime remoto. Revisão independente incluiu
correção de starvation por contextos vazios antigos. Teste real e confirmação
dos agendamentos registrados abaixo após execução.

O comando `npm test` usa `--test-concurrency=1` para evitar três instâncias
PostgreSQL/WASM concorrentes excedendo a memória disponível no Windows.
Uma execução concorrente falhou na alocação de memória; a suíte completa
sequencial terminou com 56 aprovações, sem falhas de comportamento.

### Aceite real com lote 02816

Em 18/12/2026, o cron fechou automaticamente o lote
`7e7b269b-cb90-4a21-a240-2f22777e0462` às 13:26:01 UTC, após a janela de dez
minutos da última atividade recebida às 13:15:00 UTC. O dispatcher concluiu os
três jobs de download, todos na primeira tentativa, e o lote passou a
`downloaded`. Os objetos estão no bucket privado `photos-original`:

| Sequência | Arquivo dentro de `02816/{batch_id}/original/` | Bytes | Dimensões |
|---|---|---:|---|
| 1 | `1.jpg` | 63.694 | 720 × 1280 |
| 2 | `2.jpg` | 107.004 | 1280 × 720 |
| 3 | `3.jpg` | 93.952 | 720 × 1280 |

Readback independente dos três objetos confirmou SHA-256 e tamanho iguais aos
metadados persistidos. Uma nova execução não criou downloads nem objetos
duplicados. Naquele aceite o job `verify` ficou `queued`; a entrega de integridade
e ZIP descrita no início deste documento concluiu esse job. Não houve edição
ou envio ao Imoview.

Cron ativo: fechamento a cada dois minutos e dispatcher a cada minuto. Retornos
reais registraram HTTP 200, `closed=1` e `completed=3`; o relay HMAC também foi
validado usando os comandos exatos do cron, com HTTP 200 após o reforço.
O bootstrap foi substituído pela versão 3, HTTP 410 verificado; a RPC temporária
de configuração foi removida. A cópia temporária da service_role no Vault foi
substituída pela chave derivada de escopo restrito, sem leitura dos valores.

As ACLs internas do pg_net são gerenciadas por `supabase_admin`; a tentativa de
revogação pelo papel postgres não removeu o grant herdado de PUBLIC. Por isso a
solução final não depende dessa revogação: cabeçalhos da fila levam somente
assinaturas transitórias, sem segredo persistente nem dados de fotos. Uma
assinatura capturada pode ser repetida dentro de sua janela (90 segundos no
passado e dez no futuro), sem trocar a ação assinada; idempotência e leases
protegem a execução. O schema net não é exposto pela Data API do aplicativo.

### Divergência resolvida nesta etapa

`PRS.md` RS-03 descrevia remetente desconhecido/inativo sem lote, enquanto
`FUNCTIONS.md` especifica lote em `pending_identification` com exceção. Esta
entrega segue `FUNCTIONS.md`: preserva a mensagem e as referências em quarentena,
sem download, criação de imóvel ou avanço do pipeline. O caso exige decisão
administrativa; cadastrar o remetente não libera retroativamente o lote.

## Validação

Testes Node cobrem autenticação, corpo malformado, limites, falhas do provedor e
registro sem exposição de segredos. Testes de integração com PostgreSQL
embutido cobrem idempotência, maior imagem, ordem invertida, isolamento,
duplicidade, contexto, janela, quarentena e permissões. Testes no Supabase
devem usar transação revertida, sem registros fictícios permanentes.

## Estado remoto

Em 18/12/2026, a migração `phase2_telegram_reception` foi aplicada ao projeto
`fotqaelmrdtuiqwosbea` e `telegram-webhook` foi publicado (versão 1). O bot
`ahava_studio_fotos_bot` confirmou o endereço:
`https://fotqaelmrdtuiqwosbea.supabase.co/functions/v1/telegram-webhook`.

`getWebhookInfo` retornou zero mensagens pendentes, sem erro de entrega.
O teste HTTP retornou 405 para GET, 401 sem segredo e com segredo inválido,
e 200 com segredo válido para update ignorado, sem criar dados fictícios.
Teste transacional real confirmou extração de código acentuado, foto,
contagem e idempotência; rollback confirmado sem mensagem de teste restante.
Permissão EXECUTE confirmada: anon=false, authenticated=false, service_role=true.
O controlador temporário foi substituído pela versão 2, sem capacidade de
configuração, e sua resposta HTTP 410 foi verificada externamente.

36 testes locais passaram. Cobertura dos dois handlers JavaScript: 100% linhas,
100% funções e 97,99% ramificações; essa medição não cobre o SQL nem o runtime
Deno implantado. A revisão independente não encontrou HIGH/CRITICAL após as
correções de contexto antigo, janela e regex. Os advisors do Supabase retornaram
avisos preexistentes para os helpers intencionais `is_staff`/`is_owner` e para
proteção de senhas vazadas desativada; sem erro de segurança novo reportado.

Primeiro aceite de recepção em 18/12/2026: três fotos enviadas em álbum chegaram ao
mesmo lote `7e7b269b-cb90-4a21-a240-2f22777e0462`, com código `02816`
(zero inicial preservado), status `received`, contagem esperada e efetiva de
três fotos e nenhuma exceção aberta. As mensagens Telegram 5, 6 e 7 correspondem
às sequências e ordens de exibição 1, 2 e 3. A legenda `código:02816` estava
somente na primeira foto; as demais herdaram o lote do mesmo álbum. O remetente
foi vinculado a um corretor ativo. O comando `/start` foi auditado separadamente,
sem criar lote vazio. Todas as mensagens recebidas estão marcadas como
processadas pela recepção. Naquele aceite, as fotos ainda estavam
`pending_download`, sem `original_path`. Esse estado foi superado pelo teste
de fechamento e download descrito acima: as três estão agora `downloaded`.

## Padrão de edição — configuração sem IA

Migração `phase2-editing-standards.sql` aplicada no Supabase e incorporada a
`db/schemas.sql`. Rascunhos são salvos por `save_editing_standard`; aprovação usa
`activate_editing_standard(standard_id, expected_updated_at)` com a revisão bruta.
Versões aprovadas são imutáveis. Owner e manager podem configurar padrões;
usuários sem perfil e anônimos não podem alterar. O modelo é sempre `disabled`.
Aprovar regras não cria jobs nem chama provedores de IA.

Lovable implementou `/padrao-edicao` e reportou 136 testes, seis cenários de
navegador, build/lint aprovados e 100% de cobertura nos dois módulos novos.
Esses resultados são relatados pelo Lovable; o aceite autenticado real da nova
página ainda está pendente. Ajuste adicional solicitado: enviar
`expected_updated_at` e exigir nova revisão em conflito SQLSTATE 40001.
A confirmação desse ajuste e revisão do código final ainda são pendências.

Backend: 71 testes passaram; teste específico do schema canônico também passou.
Nenhum padrão real foi aprovado; edição por IA segue adiada pelo dono.

### Revisão final e bloqueio do aceite na UI

Export final: `work/ahava-studio-lovable-standards-final` (na raiz do workspace).
Contrato `expected_updated_at` bruto e tratamento de `40001` confirmados no código;
revisão independente sem HIGH/CRITICAL. Lovable reportou 138 testes e sete cenários
simulados, build/lint aprovados. Não confundir com aceite real de gravação.
Consulta atual ao Supabase: zero padrões, zero modelos habilitados e zero jobs edit.

A sessão real do dono está ativa em `id-preview--d5d9b31d-8e86-4c03-9be5-441648f09ef7.lovable.app`,
mas essa origem segue exibindo o placeholder antigo, inclusive após reload.
Solicitada reconstrução da prévia ao Lovable, sem publicar. Prévia atual aberta pelo
botão oficial: `https://preview--ahava-studio-welcome.lovable.app/login`;
essa origem a sessão do aplicativo ainda precisa ser autenticada pelo dono.
Salvamento e persistência na UI permanecem pendentes até esse acesso.

### Aceite real concluído — padrão de edição

A conta real do dono autenticou na prévia atual. Em `/padrao-edicao`:
- Criado pela UI o rascunho `Padrão Ahava — rascunho para revisão`.
- Salvamento retornou confirmação; reload preservou nome, prompt e três ajustes.
- Rascunho reaberto, prompt atualizado para incluir aparência natural sem
  saturação excessiva ou efeitos artificiais; novo save e reload confirmados.
- Revisão abriu com checkbox desmarcado e aprovação desabilitada; cancelada
  sem marcar a confirmação nem aprovar.
- Ação de copiar instruções apresentou confirmação; conteúdo do clipboard não
  foi confirmado nesta execução. Testar foto e antes/depois permanecem desabilitados.

Consulta independente ao Supabase confirmou ID
`1cf8c872-58ef-40f5-bbf9-cae285351bec`, prompt de 396 caracteres,
`ai_model=disabled`, `is_active=false`, `approved_by=null`, `approved_at=null`
e zero jobs `edit`. Não foi chamada IA nem enviada foto para edição.

Tela concluída na prévia `https://preview--ahava-studio-welcome.lovable.app/padrao-edicao`.
O dono revisará e aprovará as regras posteriormente. Esse aceite supera a
pendência de autenticação/salvamento registrada acima; a origem antiga id-preview
não deve ser usada para verificar esta entrega. Edição automática continua adiada.

### Painel e detalhe do lote — implementação em andamento

Backend aplicado: `db/phase2-dashboard.sql`, incorporado ao schema canônico.
`get_dashboard_counts()` é SECURITY INVOKER, exige staff e mantém RLS; retorna
total_batches, by_status (nove estados, inclusive zeros) e open_exceptions.
Realtime preparado para photo_batches, photos, batch_exceptions e stage_history.
Consulta com as permissões do dono confirmou um lote awaiting_edit e zero exceções.
Teste específico do banco passou; suíte completa posterior teve falha ambiental
em PGlite, portanto não declarar a suíte inteira aprovada nesta entrega.

Frontend em preparação no snapshot `work/ahava-studio-lovable-standards-final`.
Ainda não sincronizado ao Lovable e sem aceite real das novas telas.
Bloqueios: Lovable com zero créditos; instalação das dependências falhou ENOSPC,
C: com cerca de 60 MB livres. Dono informou que reporá créditos e liberará espaço.
Não instalar novamente antes dessa liberação. Não apagar arquivos do usuário.

Estado preservado: lote 02816, três originais, ZIP 264990 bytes, awaiting_edit,
zero jobs edit, zero padrões aprovados. Não publicar nem habilitar IA.
