# Páginas do Frontend — Ahava Studio

Painel gerado no **Lovable (React + Tailwind + shadcn/ui)** sobre **Supabase**. Escolhido porque você evoluiu o app sozinho, sem time de TI, e pediu para levá-lo a uma nova estrutura 100% automática: o Lovable entrega o painel mais rápido, e toda a automação (Telegram, edição por IA, Imoview) roda em Edge Functions + Cron. Corretores **não** acessam o painel (interagem só pelo Telegram); a Automação atua no backend. Os papéis com acesso são **Dono (owner)** e **Gestor (manager)**, ambos usuários convidados no Supabase Auth.

---

### Login
- **Rota:** `/login`
- **Propósito:** autenticar o Dono/Gestor no Ahava Studio, substituindo o login atual via Supabase + Cloudflare.
- **Seções da tela:**
  - Logo e nome "Ahava Studio".
  - Formulário email + senha.
  - Aba/link "Entrar com link mágico" (envio por email).
  - Link "Esqueci minha senha".
  - Aviso: "Acesso apenas para usuários convidados" (cadastro público desativado).
- **Estados:**
  - Vazio: formulário em branco, botão Entrar desabilitado até preencher.
  - Carregando: botão com spinner "Entrando...".
  - Erro: alerta "Email ou senha inválidos" ou "Usuário não convidado"; para magic link, "Não foi possível enviar o link".
  - Sucesso magic link: "Verifique seu email".
- **Permissões:** pública. Usuário já logado é redirecionado para `/painel`.

### Painel (Kanban de etapas)
- **Rota:** `/painel`
- **Propósito:** mostrar em tempo real em qual etapa está cada imóvel, de Recebido até Confirmado, para você parar de acompanhar pela tela local do computador.
- **Seções da tela:**
  - Cabeçalho com contadores (`get_dashboard_counts`): total por etapa e badge vermelho de pendências abertas (link para `/pendencias`).
  - Kanban com 7 colunas: Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado.
  - Coluna extra destacada "Pendente de identificação / Falha" para lotes sem código ou com erro.
  - Card de lote: código do imóvel, miniatura da capa, corretor, nº de fotos (baixadas/esperadas), tempo na etapa, ícone de alerta se `cover_confirmed = false` ou exceção aberta.
  - Filtros rápidos: corretor, período, "só com pendência".
  - Atualização via Supabase Realtime em `photo_batches` (cards se movem sozinhos).
- **Estados:**
  - Vazio: "Nenhum lote ainda. Envie fotos ao bot do Ahava Studio no Telegram com o código do imóvel na mensagem."
  - Carregando: skeleton das 7 colunas com cards cinza.
  - Erro: banner "Não foi possível carregar os lotes" + botão Tentar novamente; se o Realtime cair, aviso "Atualização automática pausada".
- **Permissões:** Dono e Gestor, visão idêntica. Somente leitura (ações ficam em `/lotes/:batch_id` e `/pendencias`).

### Imóveis
- **Rota:** `/imoveis`
- **Propósito:** listar todos os imóveis pelo código do Imoview com etapa atual e última confirmação.
- **Seções da tela:**
  - Busca por código ou título.
  - Filtros: etapa (`current_stage`), capa confirmada sim/não, conta Imoview.
  - Tabela: código, título, etapa (badge colorido), capa confirmada (✓/⚠), última confirmação (`last_confirmed_at`), atualizado em.
  - Paginação ordenada por `updated_at desc`.
- **Estados:**
  - Vazio: "Nenhum imóvel registrado ainda. Eles aparecem automaticamente quando um lote é identificado."
  - Carregando: skeleton de linhas.
  - Erro: alerta com Tentar novamente.
  - Busca sem resultado: "Nenhum imóvel com o código informado."
- **Permissões:** Dono e Gestor. Apenas o Dono vê o botão de excluir imóvel (RLS `is_owner()`).

### Detalhe do Imóvel
- **Rota:** `/imoveis/:property_code`
- **Propósito:** reunir tudo de um imóvel: lotes, histórico de etapas e resultados das chamadas ao Imoview.
- **Seções da tela:**
  - Cabeçalho: código, título, id no Imoview, etapa atual, status da capa ("Capa confirmada" ou "Capa NÃO confirmada" — nunca exibe confirmada se falhou).
  - Lista de lotes: data, corretor, nº de fotos, status, link para `/lotes/:batch_id`.
  - Linha do tempo (`stage_history`): de → para, ator (automação/gestor), nota, horário.
  - Logs do Imoview (`imoview_sync_logs`): operação (lookup, upload_photo, set_cover, verify), sucesso, HTTP, resposta expansível.
  - Pendências abertas do imóvel com atalho para resolver.
- **Estados:**
  - Vazio: imóvel sem lotes → "Nenhum lote para este imóvel"; sem logs → "Ainda não enviado ao Imoview".
  - Carregando: skeleton do cabeçalho e abas.
  - Erro: código inexistente → "Imóvel não encontrado" com voltar para `/imoveis`; falha de rede → Tentar novamente.
- **Permissões:** Dono e Gestor. Dono vê ação de excluir; logs com resposta bruta visíveis a ambos.

### Detalhe do Lote
- **Rota:** `/lotes/:batch_id`
- **Propósito:** conferir fotos originais e editadas lado a lado, ajustar ordem, escolher a capa e reenviar uma etapa.
- **Seções da tela:**
  - Cabeçalho: código do imóvel, corretor, status, barra de progresso das 7 etapas, padrão de edição usado, links para `original.zip` / `edited.zip` (signed URLs).
  - Grade comparativa: original × editada por foto, com nº de sequência, status (`downloaded`, `corrupted`, `edit_failed`...), erro e tentativas.
  - Reordenação por arrastar (`reorder_batch_photos`) com botão Salvar ordem.
  - Seletor de capa (estrela na foto) → `set_batch_cover`; indica se capa é padrão (1ª foto) ou escolha do Gestor.
  - Painel de ações: "Tentar novamente" por etapa (download, edição, envio, confirmação) via `retry_batch_step`.
  - Lista de pendências deste lote.
- **Estados:**
  - Vazio: lote sem fotos baixadas → "Fotos ainda sendo baixadas do Telegram"; sem editadas → placeholder "Aguardando edição" na coluna direita.
  - Carregando: miniaturas em skeleton; fotos carregam progressivamente.
  - Erro: foto corrompida com marcação vermelha; falha ao salvar ordem/capa → toast de erro e reversão; lote inexistente → "Lote não encontrado".
- **Permissões:** Dono e Gestor podem reordenar, escolher capa e reenviar etapas. Ações de ordem/capa ficam bloqueadas após status `sent` (exibe aviso). Só Dono vê Excluir lote.

### Pendências
- **Rota:** `/pendencias`
- **Propósito:** fila das exceções que realmente precisam de decisão sua, com ação direta.
- **Seções da tela:**
  - Abas: Abertas | Resolvidas | Descartadas.
  - Filtro por tipo: código ausente, lote ambíguo, foto irrecuperável, falha de edição, imóvel não encontrado no Imoview, falha de envio, capa não confirmada, quantidade divergente.
  - Card por pendência: tipo, mensagem, lote/imóvel, miniaturas, data, se já notificado no Telegram.
  - Ações contextuais:
    - Código ausente → campo "Informar código" com validação em tempo real (`imoview-property-lookup`) → `assign_property_code`.
    - Lote ambíguo → botão "Separar lote" (abre `/pendencias/:exception_id/separar-lote`).
    - Capa não confirmada → "Trocar capa" ou "Tentar novamente".
    - Falhas → "Autorizar nova tentativa".
    - Todas → "Resolver com nota" / "Descartar" (`resolve_exception`).
- **Estados:**
  - Vazio: "Nenhuma pendência. A automação está rodando sem precisar de você."
  - Carregando: skeleton de cards.
  - Erro: alerta geral; erro de ação (ex.: código não existe no Imoview) aparece inline no card.
- **Permissões:** Dono e Gestor podem resolver. Atualiza via Realtime.

### Separar Lote
- **Rota:** `/pendencias/:exception_id/separar-lote`
- **Propósito:** dividir fotos de imóveis diferentes enviadas na mesma conversa, sem misturar.
- **Seções da tela:**
  - Resumo da pendência e mensagem original do corretor.
  - Grade de fotos em ordem de envio com checkbox (seleção múltipla e por intervalo).
  - Campo "Código do imóvel destino" com validação no Imoview.
  - Prévia: "X fotos irão para o imóvel Y; Z permanecem no lote atual".
  - Botões Confirmar separação (`split_batch`) e Cancelar.
- **Estados:**
  - Vazio: nenhuma foto selecionada → botão Confirmar desabilitado.
  - Carregando: skeleton da grade; durante a separação, overlay "Separando lote...".
  - Erro: pendência já resolvida → aviso e volta a `/pendencias`; código inválido → erro inline; falha do RPC → toast sem perder a seleção.
- **Permissões:** Dono e Gestor.

### Padrão de Edição
- **Rota:** `/padrao-edicao`
- **Propósito:** criar, testar e aprovar o padrão fixo de edição (remoção de bagunça, iluminação e cores) que substitui seus prompts manuais no ChatGPT.
- **Seções da tela:**
  - Card "Padrão ativo": nome, regras ligadas, aprovado por e quando.
  - Formulário: nome, toggles remover bagunça / corrigir iluminação / corrigir cores, prompt (pré-preenchido com "não alterar características reais do imóvel"), modelo.
  - Área de teste: upload ou escolha de foto existente → prévia antes/depois.
  - Lista de versões anteriores com botão Ativar (`activate_editing_standard`).
- **Estados:**
  - Vazio: "Nenhum padrão aprovado — a edição automática fica parada até você aprovar um" + modelo sugerido.
  - Carregando: skeleton; teste mostra "Editando foto de exemplo...".
  - Erro: falha no teste (OpenAI) → mensagem e Tentar novamente; erro ao ativar → toast.
- **Permissões:** Dono e Gestor criam, testam e ativam. Só Dono exclui versões inativas.

### Corretores
- **Rota:** `/corretores`
- **Propósito:** cadastrar corretores que enviam fotos pelo Telegram e vincular seu `telegram_user_id`.
- **Seções da tela:**
  - Tabela: nome, @username, telegram_user_id, ativo, nº de lotes enviados.
  - Botão "Novo corretor" (modal com nome e ID do Telegram).
  - Lista "Remetentes não reconhecidos": IDs que mandaram fotos sem cadastro, com botão Cadastrar.
  - Toggle ativar/desativar.
- **Estados:**
  - Vazio: "Nenhum corretor cadastrado. Peça para enviarem uma mensagem ao bot e cadastre a partir dos remetentes não reconhecidos."
  - Carregando: skeleton.
  - Erro: ID duplicado → "Esse Telegram já está cadastrado"; demais → toast.
- **Permissões:** Dono e Gestor cadastram e editam; só Dono exclui.

### Configurações
- **Rota:** `/configuracoes`
- **Propósito:** ajustar conta Imoview, regras de lote, tentativas, capa e notificações.
- **Seções da tela:**
  - Conta Imoview: nome, URL da API, status da conexão (botão Testar conexão); a chave fica no Vault e nunca é exibida.
  - Automação: janela de fechamento do lote (min), máximo de tentativas.
  - Capa: regra padrão (primeira foto).
  - Notificações: avisos pelo Telegram on/off e seu `telegram_chat_id`.
  - Meu perfil: nome e senha.
  - Usuários (só Dono): lista de perfis e papéis.
- **Estados:**
  - Vazio: sem conta Imoview → alerta "Configure a conta Imoview para liberar o envio automático".
  - Carregando: skeleton dos formulários.
  - Erro: teste de conexão falhou → mostra HTTP/mensagem; erro ao salvar → toast.
- **Permissões:** Dono edita tudo. Gestor vê em modo leitura (exceto seu perfil e chat_id, que pode editar); seção Usuários oculta.

### Histórico
- **Rota:** `/historico`
- **Propósito:** consultar imóveis já publicados e confirmados no Imoview.
- **Seções da tela:**
  - Filtros: período, corretor, capa confirmada.
  - Resumo: total publicado no período, nº de fotos, pendências de capa.
  - Tabela: código, corretor, fotos enviadas, data de envio, data de confirmação, capa (✓/⚠), link para detalhe.
  - Exportar CSV.
- **Estados:**
  - Vazio: "Nenhum imóvel confirmado neste período."
  - Carregando: skeleton.
  - Erro: alerta com Tentar novamente.
- **Permissões:** Dono e Gestor, visão idêntica (somente leitura).

---

## Navegação global
Menu lateral (após login): Painel, Imóveis, Pendências (badge com contador), Padrão de edição, Corretores, Histórico, Configurações, Sair. Todas as rotas exceto `/login` exigem sessão; sem sessão redirecionam para `/login`.