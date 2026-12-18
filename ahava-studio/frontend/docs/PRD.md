# PRD — Ahava Studio

## 1. Contexto
A imobiliária Ahava recebe fotos de imóveis pelo Telegram (feitas pelo dono ou enviadas pelos corretores) e precisa publicá-las editadas no imóvel correto no Imoview. Hoje o Ahava Studio roda no computador do dono: o download, a compactação, a edição (prompts manuais no ChatGPT) e o envio (via Playwright simulando o navegador) são quase todos manuais, e o status de cada imóvel existe apenas na interface local. O dono decidiu evoluir o app para uma nova estrutura (painel Lovable + Supabase) e torná-lo 100% automático, usando a Bot API do Telegram, a API oficial do Imoview e edição por IA com regras fixas.

## 2. Problema
- Cada imóvel exige baixar, organizar em C:\Users\Ahava\AHAVA_Studio\Fotos, compactar, conferir, editar e enviar manualmente.
- A edição é feita "manualmente com prompts" no ChatGPT, embora o padrão seja fixo (remoção de bagunças, iluminação e cores).
- O envio ao Imoview depende do Playwright e do navegador logado, frágil para automação total, mesmo havendo API oficial disponível.
- O andamento fica "apenas na interface do aplicativo dentro do computador": sem histórico, sem rastreabilidade e sem visibilidade fora da máquina.
- Risco de misturar fotos de imóveis diferentes na mesma conversa, perder ordem, publicar arquivos corrompidos ou informar capa confirmada sem estar.

## 3. Objetivos
1. Levar um lote do Telegram até "Confirmado" no Imoview sem intervenção humana no caminho normal (meta: ≥85% dos lotes).
2. Reduzir o tempo do dono por imóvel de minutos de trabalho manual para apenas decisões de exceção (meta: <2 min por imóvel com exceção).
3. Zero publicações com fotos de outro imóvel, repetidas ou fora de ordem.
4. 100% dos imóveis com etapa atual e histórico persistidos no Supabase, acessíveis de qualquer dispositivo.
5. Substituir integralmente o Playwright pela API oficial do Imoview.

## 4. Personas
**Davi — Dono/Gestor da Ahava**
- Papel: acompanha o painel, informa códigos, aprova padrão de edição e capa, resolve exceções.
- Dor: passa tempo baixando, compactando, editando com prompts e enviando cada imóvel manualmente.
- Objetivo: só intervir quando uma decisão realmente for dele.
- Citação: "Gostaria de deixar ele 100% automático."

**Marcos — Corretor**
- Papel: fotografa imóveis e envia as fotos pelo Telegram com o código.
- Dor: não sabe se as fotos já foram publicadas e às vezes envia lotes de imóveis diferentes na mesma conversa.
- Objetivo: enviar as fotos e ter o imóvel publicado sem retrabalho.
- Citação: "Mando as fotos com o código e quero ver o imóvel no ar."

**Automação do Ahava Studio — agente operacional**
- Papel: recebe, separa, baixa, confere, edita, publica e confirma cada lote.
- Dor (operacional): entradas ambíguas, arquivos corrompidos e falhas de API.
- Objetivo: conduzir cada imóvel por Recebido → Confirmado com registro de cada etapa.
- Citação (regra do dono): "Se a confirmação da capa falhar, tentar salvar e seguir para os próximos imóveis, deixando a pendência registrada."

## 5. Requisitos funcionais
**Corretor (Telegram)**
- RF-01: O sistema deve permitir que o Corretor envie fotos de um imóvel ao bot do Ahava Studio no Telegram, na ordem desejada.
- RF-02: O sistema deve permitir que o Corretor informe o código do imóvel no texto da mensagem, antes ou junto com as fotos.
- RF-03: O sistema deve permitir que o Corretor envie fotos de mais de um imóvel na mesma conversa, cada grupo com seu código.
- RF-04: O sistema deve permitir que o Corretor responda a pedidos de esclarecimento do bot (código ausente ou lote confuso).

**Automação**
- RF-05: O sistema deve permitir que a Automação receba as fotos via webhook da Bot API, identifique o corretor remetente e registre cada mensagem com idempotência.
- RF-06: O sistema deve permitir que a Automação extraia o código do imóvel do texto (regex com fallback Claude Haiku 4.5).
- RF-07: O sistema deve permitir que a Automação separe fotos em lotes distintos por imóvel, sem misturar, fechando o lote após a janela configurada sem novas fotos.
- RF-08: O sistema deve permitir que a Automação coloque em "Pendência de identificação" lotes sem código ou ambíguos e avise o Gestor e o Corretor.
- RF-09: O sistema deve permitir que a Automação baixe todas as fotos na ordem original e as salve no Storage organizadas por código, com originais em bucket separado e nunca sobrescritos.
- RF-10: O sistema deve permitir que a Automação verifique se todas as imagens abrem, se o lote está completo e sem duplicadas, refazendo o download de arquivos corrompidos até o limite de tentativas.
- RF-11: O sistema deve permitir que a Automação monte o ZIP original do imóvel mantendo a sequência e mova o lote para "Aguardando edição".
- RF-12: O sistema deve permitir que a Automação aplique, via OpenAI Images, o padrão de edição ativo (remoção de bagunça, iluminação e cores) sem alterar características reais do imóvel.
- RF-13: O sistema deve permitir que a Automação salve as fotos editadas separadas dos originais e refaça a edição de fotos que falharem ou vierem corrompidas.
- RF-14: O sistema deve permitir que a Automação valide o lote editado (mesma quantidade e ordem, sem repetidas ou de outro imóvel, arquivos abrindo), bloqueando o envio em caso de divergência.
- RF-15: O sistema deve permitir que a Automação defina a capa (escolhida pelo Gestor ou primeira foto por padrão) e mova o lote para "Pronto para envio".
- RF-16: O sistema deve permitir que a Automação localize o imóvel pelo código na conta correta via API do Imoview, gerando pendência se não existir.
- RF-17: O sistema deve permitir que a Automação envie as fotos editadas ao Imoview na ordem definida, incluindo a capa, e marque "Enviado".
- RF-18: O sistema deve permitir que a Automação confirme via API que as fotos ficaram salvas e marque "Confirmado".
- RF-19: O sistema deve permitir que a Automação, ao falhar a confirmação da capa, tente salvar novamente, siga para os próximos imóveis e registre pendência sem marcar a capa como confirmada.
- RF-20: O sistema deve permitir que a Automação registre cada mudança de etapa e cada chamada ao Imoview em histórico imutável.
- RF-21: O sistema deve permitir que a Automação notifique o Gestor pelo Telegram sobre lotes concluídos e pendências abertas.

**Gestor (painel Lovable)**
- RF-22: O sistema deve permitir que o Gestor entre no painel com email/senha ou magic link (sem cadastro público).
- RF-23: O sistema deve permitir que o Gestor crie, teste em foto de exemplo e aprove o padrão de edição ativo.
- RF-24: O sistema deve permitir que o Gestor configure a regra de capa, a janela de fechamento de lote, o limite de tentativas, a conta Imoview e as notificações.
- RF-25: O sistema deve permitir que o Gestor acompanhe em tempo real, em quadro por etapa, onde está cada imóvel (Recebido → Confirmado).
- RF-26: O sistema deve permitir que o Gestor informe o código de um lote pendente.
- RF-27: O sistema deve permitir que o Gestor separe fotos de um lote ambíguo atribuindo-as a outro código.
- RF-28: O sistema deve permitir que o Gestor revise originais e editadas lado a lado, reordene fotos e escolha ou troque a capa.
- RF-29: O sistema deve permitir que o Gestor autorize nova tentativa de uma etapa ou resolva/descarte uma exceção com nota.
- RF-30: O sistema deve permitir que o Gestor cadastre corretores e seus IDs de Telegram.
- RF-31: O sistema deve permitir que o Gestor consulte o histórico de imóveis publicados e as pendências abertas, com filtros por período e corretor.

## 6. Requisitos não-funcionais
- **Performance:** foto registrada em até 5 s após o webhook; lote de até 40 fotos concluído (download→confirmação) em até 30 min no caminho normal; painel atualizado via Realtime em até 3 s.
- **Disponibilidade:** operação 100% em nuvem (Supabase Edge Functions + pg_cron), sem depender do computador do dono nem de navegador logado; fila de jobs com retentativas e `FOR UPDATE SKIP LOCKED`.
- **Confiabilidade:** idempotência por `telegram_update_id` e `file_unique_id`; originais imutáveis; nenhum estado "Confirmado" sem verificação na API.
- **Segurança:** RLS em todas as tabelas; buckets privados com signed URLs; chaves (Telegram, OpenAI, Imoview) só em Vault/env das Edge Functions; webhook validado por secret token.
- **LGPD:** dados pessoais limitados a nomes e IDs de Telegram de corretores e do gestor; fotos podem conter pessoas/documentos — a edição deve remover objetos pessoais visíveis como "bagunça"; acesso restrito a usuários autenticados; ZIPs apagados após 90 dias; logs de auditoria preservados.
- **Custos:** Lovable Pro R$95/mês; Supabase Pro R$125/mês (Storage de originais + editadas excede 500MB do Free); OpenAI por uso; Claude Haiku 4.5 ~US$0.80/Mtok in, US$4/Mtok out.

## 7. Métricas de sucesso
1. ≥85% dos lotes chegam a "Confirmado" sem nenhuma ação do Gestor.
2. 0 ocorrências de fotos de outro imóvel ou repetidas publicadas no Imoview por mês.
3. ≥90% dos códigos de imóvel extraídos automaticamente das mensagens dos corretores.
4. Tempo mediano Recebido → Confirmado ≤ 30 min.
5. 100% das falhas de capa registradas como pendência (nenhuma capa marcada como confirmada indevidamente).

## 8. Fora de escopo
- Acesso de corretores ao painel (interagem só pelo Telegram).
- Outros canais de entrada além do Telegram (WhatsApp, email, upload manual em massa).
- Publicação em portais ou CRMs além do Imoview.
- Edições que alterem características do imóvel (virtual staging, troca de móveis, céu artificial).
- Aprovação obrigatória foto a foto antes do envio (revisão do Gestor é opcional).
- Gestão de múltiplas imobiliárias/contas Imoview simultâneas além da estrutura preparada.
- Manutenção da cópia local em C:\Users\Ahava\AHAVA_Studio\Fotos e do Playwright.
- Edição de vídeos ou tours 360°.