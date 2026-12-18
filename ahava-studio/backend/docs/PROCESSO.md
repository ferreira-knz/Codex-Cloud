# Processo do Aplicativo — Ahava Studio

## 1. Visão geral
O **Ahava Studio** é o painel de controle da imobiliária Ahava para transformar as fotos de imóveis recebidas pelo Telegram em lotes organizados, editados e publicados no imóvel correto no Imoview. Hoje o trabalho é quase todo manual: você recebe as fotos (feitas por você ou pelos corretores), baixa, compacta, envia prompts de edição um a um e publica no CRM, e o andamento de cada imóvel fica apenas na tela do aplicativo no seu computador, sem registro permanente. Como você indicou que quer **evoluir o app para uma nova estrutura** e deixá-lo **100% automático**, o Ahava Studio passa a conduzir sozinho todas as etapas — Recebido → Baixado → Aguardando edição → Editado → Pronto para envio → Enviado → Confirmado — deixando para você apenas as decisões que realmente exigem uma pessoa: código do imóvel quando não estiver claro, separação de lote ambíguo, aprovação do padrão de edição e da capa, e exceções.

## 2. Papéis de usuário
- **Dono/Gestor (você)**: acompanha o status de cada imóvel, informa ou confirma códigos, define o padrão de edição e a capa, e resolve as exceções sinalizadas.
- **Corretor**: envia as fotos dos imóveis pelo Telegram, indicando (quando possível) o código do imóvel.
- **Automação do Ahava Studio (agente operacional)**: recebe, separa, baixa, confere, prepara, edita, publica no Imoview e registra o resultado de cada lote, sem intervenção manual no caminho normal.

## 3. Processo passo a passo por papel

### Corretor
1. Fotografa o imóvel.
2. Abre a conversa com o Ahava Studio no Telegram e envia as fotos na ordem desejada.
3. Informa o código do imóvel na mensagem (ex.: antes ou junto com as fotos).
4. Se enviar fotos de mais de um imóvel na mesma conversa, envia cada grupo acompanhado do seu código.
5. Caso o Ahava Studio peça esclarecimento (código ausente ou lote confuso), responde quando acionado.

### Automação do Ahava Studio
1. **Recebido**: detecta as novas fotos chegando no Telegram, identifica quem enviou e lê o código do imóvel na mensagem.
2. Separa as fotos em lotes por imóvel, sem misturar, quando a mesma conversa contém mais de um imóvel.
3. Se não conseguir identificar o código ou o limite entre lotes, coloca o lote em **Pendência de identificação** e avisa o Gestor.
4. **Baixado**: baixa todas as fotos na ordem original de envio e organiza por código do imóvel, guardando os originais separados.
5. Confere se todas as imagens abrem e se o lote está completo; se houver arquivo corrompido, identifica qual é e tenta baixá-lo novamente antes de prosseguir.
6. **Aguardando edição**: monta o pacote do imóvel mantendo a sequência e preservando os originais.
7. Aplica o padrão de edição aprovado — remoção de bagunça, correção de iluminação e correção de cores — sem alterar características reais do imóvel.
8. **Editado**: salva o lote editado no código correspondente, separado dos originais, e confere: mesma quantidade e ordem, nenhuma foto faltando, repetida ou de outro imóvel, todos os arquivos abrindo.
9. Se alguma foto editada falhar ou vier corrompida, refaz a edição daquela foto antes de continuar.
10. **Pronto para envio**: confirma a capa (aprovada pelo Gestor ou definida pela regra padrão).
11. **Enviado**: acessa a conta correta da imobiliária no Imoview, localiza o imóvel pelo código e envia as fotos editadas na ordem definida, incluindo a capa.
12. **Confirmado**: verifica se as fotos ficaram salvas no imóvel e se a capa foi aplicada; registra o resultado no histórico do imóvel.
13. Se a confirmação da capa falhar, tenta salvar novamente, segue para os próximos imóveis e deixa a pendência registrada, sem marcar a capa como confirmada.
14. Notifica o Gestor sobre lotes concluídos e pendências abertas.

### Dono/Gestor (você)
1. Entra no Ahava Studio com seu login.
2. Na primeira configuração, define e aprova o padrão de edição (remoção de bagunça, iluminação, cores) e a regra de escolha da capa.
3. Acompanha no painel em qual etapa está cada imóvel (Recebido → Confirmado).
4. Recebe avisos de exceção: código não identificado, lote ambíguo, foto irrecuperável, falha de envio ou capa não confirmada.
5. Resolve a exceção: informa o código, indica quais fotos pertencem a qual imóvel, escolhe outra capa ou autoriza nova tentativa.
6. Quando quiser, revisa as fotos editadas lado a lado com as originais e aprova ou troca a capa.
7. Consulta o histórico de imóveis já publicados e as pendências em aberto.

## 4. Regras de negócio
- Toda foto deve estar vinculada a um código de imóvel: sem código identificado, o lote não avança e vira pendência para o Gestor.
- Fotos de imóveis diferentes na mesma conversa devem ser separadas em lotes distintos: nunca se mistura fotos de imóveis.
- A ordem original de envio deve ser mantida em todas as etapas: o lote publicado segue a mesma sequência recebida (salvo ajuste do Gestor).
- As fotos originais são sempre preservadas e mantidas separadas das editadas: nenhuma edição sobrescreve o original.
- O lote só avança para edição após todas as imagens abrirem e o lote estar completo: arquivo corrompido gera nova tentativa de download antes de continuar.
- A edição segue apenas o padrão aprovado (remoção de bagunça, correção de iluminação e de cores): é proibido alterar características reais do imóvel.
- O lote editado deve ter a mesma quantidade e ordem do original, sem repetidas ou fotos de outro imóvel: divergência bloqueia o envio.
- O envio ao Imoview só ocorre na conta correta e no imóvel localizado pelo código: código inexistente no Imoview gera pendência.
- A capa deve ser enviada junto com as fotos: sem capa definida, o lote não fica "Pronto para envio".
- Se a confirmação da capa falhar: tenta salvar, segue para os próximos imóveis e registra pendência, nunca informando que a capa foi confirmada.
- Um imóvel só é marcado como "Confirmado" após a verificação de que as fotos ficaram salvas no Imoview.
- Cada imóvel deve exibir sempre sua etapa atual e o histórico de mudanças: o andamento não pode depender apenas da tela do computador.
- Apenas usuários com login acessam o painel do Ahava Studio.

## 5. Suposições assumidas
- SUPOSIÇÃO: o código do imóvel será informado pelo corretor no texto da mensagem do Telegram; hoje você indicou que o envio é manual, então a extração automática depende desse hábito.
- SUPOSIÇÃO: a capa padrão será a primeira foto do lote, a menos que o Gestor escolha outra.
- SUPOSIÇÃO: a edição roda sem aprovação prévia foto a foto (você pediu 100% automático); a revisão do Gestor é opcional.
- SUPOSIÇÃO: existe uma única conta da imobiliária no Imoview; se houver mais de uma, será preciso definir qual conta vale para cada imóvel.
- SUPOSIÇÃO: corretores não acessam o painel; interagem apenas pelo Telegram.
- SUPOSIÇÃO: novas tentativas automáticas (download, edição, envio) são limitadas a algumas vezes antes de virar pendência para o Gestor.
- SUPOSIÇÃO: o Gestor recebe os avisos de exceção pelo próprio Telegram e no painel.
- SUPOSIÇÃO: a cópia local na pasta do computador deixa de ser obrigatória, com os arquivos passando a ficar guardados de forma centralizada, já que você optou por evoluir o app para uma nova estrutura.