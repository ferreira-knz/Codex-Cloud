# Fase 1 — Instalação e validação

Este roteiro complementa `PLANO.md`. Preparação local não equivale a instalação
no Supabase nem a telas publicadas no Lovable. Marcar as tarefas do plano somente
após validar o resultado no projeto conectado.

## Pré-requisitos

- Identificar o projeto Lovable e o projeto Supabase de destino.
- Verificar se as 13 tabelas já existem antes de executar o schema. Em banco
  existente, revisar diferenças e preparar uma migração; não reaplicar o arquivo
  de instalação nem apagar tabelas existentes.
- Confirmar se o Supabase atende outros aplicativos antes de alterar configurações
  globais de Auth. Desativar cadastro público afeta o projeto inteiro.
- Auditar policies preexistentes de `storage.objects` em projeto compartilhado:
  policies permissivas podem conceder acesso mesmo com a nova policy restrita.

## Banco, Storage e acesso

Executar `db/schemas.sql` inteiro, uma única vez, em projeto sem as tabelas do
Studio. A transação deve terminar com sucesso antes de considerar o banco criado.
Verificar 13 tabelas, RLS em todas, três buckets privados e o singleton de
`app_settings`. Não criar novas tabelas pelo Lovable.

Em Auth, desativar cadastro público e configurar URL do aplicativo e URLs de
redirecionamento de login/recuperação. Convidar os usuários pelo fluxo administrativo
do Supabase. O perfil de convidado começa como `manager`. A promoção do primeiro
`owner` deve ser feita por administrador confiável no projeto de destino, conferindo
o UUID e o email do usuário. Nunca aceitar papel enviado pelo navegador ou por
`user_metadata`. Não converter automaticamente usuários preexistentes de outro app
em membros do Studio.

Cadastrar em Edge Functions → Secrets, sem copiar valores para documentos ou
frontend: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`,
`IMOVIEW_API_KEY`. A verificação deve registrar apenas presença dos nomes.

## Prompt de construção no Lovable

Anexar os documentos do pacote e o schema atualizado ao projeto e usar:

> Construa apenas a fase 1 do Ahava Studio. Leia SKILL.md antes de README.md;
> consulte docs/ESTRUTURA.md, docs/PAGINAS.md, docs/PRS.md e docs/DEPARA.md.
> Use React + Tailwind + shadcn/ui e o Supabase conectado. O banco é a fonte
> canônica em db/schemas.sql: não gere tabelas, não altere RLS e não use outro
> backend. Implemente /login com email/senha, link mágico sem criar usuário
> (shouldCreateUser: false), recuperação de senha e conclusão segura do convite
> e da recuperação. Exija sessão e perfil do Studio nas rotas protegidas;
> autenticação sem perfil não concede acesso. Use a sessão para carregar profiles,
> nunca confie em papel guardado no navegador. Trate sessão expirada e faça logout.
> Após login, abra /painel com layout base, indicando que o kanban pertence à fase 2.
> Menu: Painel, Imóveis, Pendências, Padrão de edição, Corretores, Histórico,
> Configurações e Sair. Destinos de fases futuras devem indicar indisponibilidade,
> sem dados fictícios nem botões que aparentem funcionar.
>
> Implemente /corretores conforme docs/PAGINAS.md: listar, pesquisar, cadastrar e
> editar nome, telegram_user_id, telegram_username e is_active; ativar/desativar;
> exclusão apenas owner. Trate ID como string decimal para preservar bigint,
> valide entrada e rejeite duplicatas com mensagem em português. Mostre contagem
> real de lotes e remetentes não reconhecidos a partir de telegram_messages;
> antes da integração Telegram, essas listas ficam vazias.
>
> Implemente /configuracoes: singleton app_settings, contas imoview_accounts,
> perfil e telegram_chat_id. Owner edita configurações e contas; manager vê em
> leitura e edita apenas nome, senha e chat próprio. Usuários/papéis apenas para
> owner. Chaves de API nunca aparecem em formulário, bundle, logs ou respostas.
> api_key_secret_name é só referência ao secret. Validar URL HTTPS de API.
> Testar conexão Imoview depende de backend da fase 2: deixar desabilitado com
> explicação, sem simular sucesso. Não inventar RPCs nem invocar funções ausentes.
> RLS é a autoridade de permissões, incluindo chamadas diretas à API.
>
> Inclua estados loading, vazio, erro e nova tentativa em todas as telas.
> Interface em português brasileiro, responsiva e acessível, com campos
> rotulados. Sem credenciais privadas no cliente. Valide login, convite,
> recuperação, restrições de manager/owner, cadastro de corretor e persistência
> das configurações. Informe testes executados e dependências ainda pendentes.

## Aceite remoto

Configuração observada em 17/12/2026 no projeto `fotqaelmrdtuiqwosbea`:
cadastro público desativado e salvo no Dashboard; Site URL apontando para
`https://id-preview--d5d9b31d-8e86-4c03-9be5-441648f09ef7.lovable.app`.
Redirects de preview permitidos somente nos hosts deste projeto
(`id-preview--d5d9b31d-8e86-4c03-9be5-441648f09ef7.lovable.app/**` e
`d5d9b31d-8e86-4c03-9be5-441648f09ef7.lovableproject.com/**`).
Na publicação, configurar também o domínio definitivo. Recebimento real de
convite foi observado no navegador do usuário. Em 18/12/2026, a sessão real
do dono foi confirmada na prévia; a senha é controlada pelo usuário.

Login/layout implementados no Lovable em
`https://lovable.dev/projects/d5d9b31d-8e86-4c03-9be5-441648f09ef7`:
`/login`, `/auth/callback`, `/definir-senha`, proteção de rotas por sessão e
perfil, acesso negado sem perfil, logout e menu responsivo. Lovable reportou
16 testes automáticos e build aprovados; cenários positivos de sessão foram
simulados. Codex verificou na prévia externa o redirecionamento sem sessão em
`/corretores` e `/configuracoes` e o alerta de credenciais inválidas.

Convite do primeiro dono enviado com autorização explícita do usuário; papel
`owner` validado no banco. Testes reais de banco em transações revertidas
confirmaram leitura de perfil/configurações e cadastro/edição de corretor pelo
dono, bloqueio de ID Telegram duplicado, bloqueio de configuração global e de
autopromoção pelo gestor. Nenhum registro desses testes foi persistido.

Retomada concluída: `/corretores` e `/configuracoes` implementadas e salvas.
Configurações inclui regras de automação, contas Imoview, perfil/chat próprio,
solicitação de recuperação de senha e lista de usuários/papéis somente para
dono. Gestor não altera configurações globais. Formulários validam inteiros,
bigint e URL HTTPS sem credenciais; salvamento exige linha retornada.
O teste de conexão Imoview depende da fase 2 e permanece desabilitado.

O relatório final do Lovable registra 100 testes aprovados em 10 arquivos,
build aprovado e lint sem erros (seis avisos de Fast Refresh do template).
Cobertura de todos os arquivos em `src/lib/auth`, `src/lib/data`,
`src/lib/validation` e `src/lib/supabase.ts`: instruções 99,67%, ramificações
96,91%, funções 100% e linhas 100%. A configuração mantém limites de 80%.
Rotas, componentes e hooks não integram esses percentuais; os formulários têm
testes de integração próprios com respostas simuladas.

Relatório: `.lovable/reports/phase1-verification.md` no projeto Lovable.
Snapshot para revisão independente em
`work/ahava-studio-lovable-settings-final`, na raiz do workspace. Revisão
independente não encontrou achados HIGH/CRITICAL. O aceite real autenticado
foi concluído em 18/12/2026, conforme registro abaixo; recuperação de senha
não foi disparada nesse aceite. Nenhuma publicação foi realizada.
Antes do pipeline da fase 2, garantir escolha não ambígua de conta padrão:
o formulário e o schema atuais permitem várias contas `is_default=true`.

## Histórico da verificação de acesso e segredos no Dashboard

Consulta posterior à entrega das telas: a página Edge Functions → Secrets do
projeto `fotqaelmrdtuiqwosbea` exibiu “No custom secrets created”. Portanto,
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY` e
`IMOVIEW_API_KEY` estavam ausentes. Foram preparados apenas os quatro nomes
no formulário, sem valores e sem salvar. Cadastro real depende do usuário
preencher as credenciais diretamente no painel.

O aplicativo estava sem sessão. Uma tentativa de link mágico para o email
autorizado do dono foi recusada com mensagem de muitas tentativas; não houve
reenvio automático. A tela de entrada ficou preparada para ação manual do
usuário. Não foi validado login positivo nem persistência pela interface.
Consulta de metadados no banco confirmou que o email do dono está confirmado,
há registro de entrada anterior e o perfil permanece `owner`; isso não prova
uma sessão ativa na prévia nem o aceite da interface.
Continuar após o usuário entrar e salvar os segredos; verificar somente nomes
e presença, sem copiar valores para chat ou arquivos.

Decisão posterior do dono: adiar `OPENAI_API_KEY`; não exigir esse cadastro
para fechar a fundação com a edição por IA explicitamente pendente.
Após o dono informar que salvou as três chaves, leitura da lista de segredos
do Dashboard confirmou `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` e
`IMOVIEW_API_KEY` presentes; `OPENAI_API_KEY` ausente conforme combinado.
A confirmação cobre presença por nome; validade de credenciais e permissões
dos provedores dependem dos testes das integrações da fase 2.
Naquela verificação o aplicativo estava sem sessão; essa pendência foi
resolvida no aceite de 18/12/2026 registrado abaixo.
Não foram consultados valores, copiados tokens ou salvas credenciais pelo agente.

- Login de convidado funciona; cadastro público não cria usuário.
- Usuário sem perfil não abre o painel nem lê dados do Studio.
- Manager não promove a si mesmo nem altera configuração global via API.
- Owner salva configurações e elas persistem após recarregar a página.
- Cadastro de corretor persiste; ID duplicado apresenta erro compreensível.
- Buckets são privados; staff lê por URL assinada, sem escrita pelo frontend.
- Criação e mudança real de etapa registram histórico; update sem mudança não duplica.
- Operações do pipeline permanecem no backend, sem confirmação manual pelo cliente.

Testes locais do SQL usam PostgreSQL embutido com contratos mínimos de Auth e
Storage. Eles não substituem o aceite no Supabase, o envio de emails nem testes
das telas geradas no Lovable.

## Aceite autenticado final — 18/12/2026

Fase 1 concluída, com `OPENAI_API_KEY` adiada por decisão explícita do dono.
A prévia atual foi aberta pelo link “Abrir pré-visualização” do Lovable, usando
a sessão existente de Italo Ferreira, identificado como Dono.

- Configurações carregou regras, perfil, contas e lista de usuários reais.
- Janela de fechamento: 10 → 11 minutos; retorno “Regras salvas.” e valor 11
  confirmado após recarregar a página.
- Restauração: 11 → 10 minutos; retorno “Regras salvas.” e valor 10 confirmado
  após novo recarregamento. Tentativas 3, primeira foto como capa e avisos
  habilitados foram mantidos.
- Perfil: salvamento dos dados existentes retornou “Perfil salvo.”; não houve
  alteração de nome, chat ID, senha ou papel.
- Corretores: lista real vazia e remetentes não reconhecidos vazios carregaram;
  enviar formulário vazio exibiu “Informe o nome.” e “Informe o ID do Telegram.”
  O formulário foi cancelado sem criar registros fictícios. CRUD real de
  corretor continua coberto pelos testes transacionais revertidos no banco,
  sem alegar cadastro positivo de corretor pela interface neste aceite.
- Nenhuma recuperação de senha ou publicação foi disparada. Contas Imoview
  ainda vazias; o teste de conexão permanece desabilitado até a fase 2.

As três chaves operacionais já foram confirmadas por nome no Dashboard;
nenhum valor foi lido. A validade nos provedores será testada na fase 2.
