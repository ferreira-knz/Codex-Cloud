# Ahava Studio

## Sobre o projeto
O **Ahava Studio** é a evolução do aplicativo da imobiliária Ahava que transforma as fotos de imóveis recebidas pelo Telegram (feitas pelo dono ou enviadas pelos corretores) em lotes organizados, editados por IA e publicados no imóvel correto do Imoview. A versão atual dependia do computador local (pasta `C:\Users\Ahava\AHAVA_Studio\Fotos`), de prompts manuais no ChatGPT, do Playwright simulando cliques no navegador e de um status que existia só na tela. A nova estrutura deixa o fluxo **100% automático**: a Telegram Bot API recebe as fotos, o Supabase guarda lotes, arquivos e histórico, a edição segue regras fixas (remoção de bagunça, correção de iluminação e de cores) via API da OpenAI, e o envio usa a **API oficial do Imoview**, incluindo a capa. Cada imóvel aparece no painel com sua etapa: **Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado**. O dono só informa o código quando ele não estiver claro, aprova o padrão de edição e a capa e resolve as exceções. Se a capa não for confirmada, o sistema registra a pendência e segue para os próximos imóveis, sem marcá-la como confirmada.

**Stack:** painel feito no Lovable (React + Tailwind + shadcn/ui) e backend Supabase (Postgres com RLS, Auth, Storage, Edge Functions, Realtime e pg_cron). O caminho Lovable foi escolhido porque o dono construiu e mantém o app sozinho, sem time de TI.

## Antes de tudo
> ⚠️ **LEIA `SKILL.md` ANTES DE ESCREVER QUALQUER CÓDIGO OU CRIAR QUALQUER TABELA.**
>
> O `SKILL.md` é o guia operacional deste sistema. Ele define a ordem de construção, as convenções de nomes, as regras de segurança (as chaves `TELEGRAM_BOT_TOKEN`, `OPENAI_API_KEY` e `IMOVIEW_API_KEY` ficam apenas nas Edge Functions) e as regras de negócio que não podem ser quebradas. Exemplos: preservar as fotos originais, nunca misturar lotes de imóveis diferentes e nunca marcar a capa como confirmada sem a confirmação real do Imoview. Depois dele, consulte os demais documentos conforme o mapa abaixo.

## Mapa de arquivos
| Arquivo | O que contém | Quando consultar |
|---|---|---|
| `SKILL.md` | Guia operacional: ordem de build, convenções e regras invioláveis | **Primeiro**, e sempre que houver dúvida de abordagem |
| `docs/PROCESSO.md` | Fluxo de ponta a ponta, do Telegram ao Imoview, com as 7 etapas de status e o tratamento de exceções | Ao implementar transições de etapa e regras de exceção |
| `docs/ESTRUTURA.md` | Nomes canônicos de tabelas, buckets, functions e rotas | Antes de nomear qualquer coisa, para manter a consistência |
| `docs/PRD.md` | Contexto, objetivos, personas (Dono, Gestor, Corretor) e escopo | Para entender o porquê de cada funcionalidade |
| `docs/PRS.md` | Requisitos funcionais (RF-01…) e não funcionais rastreáveis | Ao validar se uma entrega cumpre o requisito |
| `db/schemas.sql` | As 13 tabelas, enums, RLS, triggers e buckets (`photos-original`, `photos-edited`, `batch-zips`) | Na Fase 1, para rodar no SQL Editor, e ao consultar colunas |
| `docs/PLANO.md` | Fases Fundação → Construção → Polimento, com os entregáveis | Para saber o que construir agora e o que fica para depois |
| `docs/FUNCTIONS.md` | Edge Functions (telegram-webhook, edição via OpenAI, envio ao Imoview, notificador), RPCs e jobs do cron | Ao escrever lógica de backend e integrações |
| `docs/PAGINAS.md` | Rotas do painel (/login, quadro de imóveis, exceções, padrão de edição, /configuracoes) | Ao gerar telas no Lovable |
| `docs/DEPARA.md` | Matriz que liga tabela, function e página | Ao alterar algo, para saber o que mais é afetado |

## Primeiros passos no Lovable
1. **Crie o projeto** no Lovable com o nome `Ahava Studio`. O plano Free atende o início; o Pro custa R$95/mês, se precisar.
2. **Conecte o Supabase** pela integração nativa do Lovable. Use o projeto que já faz o login do app atual ou crie um novo. O plano Free basta para começar; o Pro custa R$125/mês, para quando o Storage de fotos passar de 500MB.
3. **Rode o banco:** abra o SQL Editor do Supabase, cole todo o conteúdo de `db/schemas.sql` e execute. Confira se as 13 tabelas e os 3 buckets foram criados.
4. **Cadastre os secrets** em Edge Functions → Secrets: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY` e `IMOVIEW_API_KEY`.
5. **Cole o prompt inicial** no Lovable:
   > "Construa o painel do Ahava Studio. Leia primeiro SKILL.md e depois docs/ESTRUTURA.md, docs/PAGINAS.md e docs/FUNCTIONS.md. O banco já existe (db/schemas.sql). Não crie tabelas novas. Comece pela Fase 1 de docs/PLANO.md: login com Supabase Auth e um quadro de imóveis por etapa (Recebido → Confirmado), com atualização via Realtime."
6. Avance fase a fase pelo `docs/PLANO.md`. Ao final, registre o webhook do bot do Telegram apontando para a Edge Function `telegram-webhook`.

## Primeiros passos no Claude Code
1. **Inicie o repositório:** `mkdir ahava-studio && cd ahava-studio && git init`. Copie todo o pacote para a raiz (`SKILL.md`, `docs/`, `db/`).
2. **Instale e configure o Supabase CLI:** `npm i -g supabase`, depois `supabase login` e `supabase link --project-ref <ref>`.
3. **Configure as credenciais:** crie um `.env.local` com `SUPABASE_URL` e `SUPABASE_ANON_KEY` e não o versione. Cadastre as chaves secretas com `supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... OPENAI_API_KEY=... IMOVIEW_API_KEY=...`.
4. **Rode o banco:** `supabase db execute -f db/schemas.sql`. Se preferir, copie o arquivo para uma migration e rode `supabase db push`.
5. **Aponte o Claude Code para o SKILL.md:** rode `claude` na raiz e use como primeira instrução:
   > "Leia SKILL.md inteiro antes de qualquer ação. Depois leia docs/ESTRUTURA.md e docs/PLANO.md e implemente a Fase 1, respeitando os nomes canônicos."
6. Implemente as Edge Functions de `docs/FUNCTIONS.md` e publique com `supabase functions deploy <nome>`. Use `docs/DEPARA.md` para validar o impacto de cada mudança.