# Painel e lote — validação Cloud

Execução de desenvolvimento realizada em `/workspace/ahava-work`, repositório
`ferreira-knz/Codex-Cloud`, branch `main`, base
`2ef398942fe03224b27c149855f7955a2c9b83d24b99efc44ec44c2761ed2e76`.
Ambiente executável: `ccarenv_b64_Y2NhcmVudl84YjUzNzIzNzlmNzQ4MTkxYTAyMmU3ZGM5YzgyZGIyYg`.
O nome Default não foi confirmado pelo serviço de status. Não é apenas configuração.
O checkout inicial estava vazio e em SHA-1; o remoto conectado usa SHA-256.
Foi criado um checkout compatível, preservando o inicial.

## Mudanças (RF-06, RF-12, RF-15)

- Validação Zod de lotes, fotos, contadores e histórico; seleção explícita de colunas.
- Paginação e filtros preservam códigos como 02816; corretores carregam em páginas de 100.
- Cards mostram corretor, contagem de originais baixados e primeira miniatura privada.
- Código canônico do imóvel tem preferência; código detectado é fallback.
- Detalhe compara originais/editadas; confirmação de capa vem do imóvel vinculado.
- Fotos continuam em buckets privados com signed URLs de 300 segundos e renovação.
- ZIP preparado sob demanda; link retirado após 240 segundos, inclusive ao remontar do cache.
- Falha da imagem exige tentativa manual, sem loop imediato.
- Árvore de rotas atualizada pelo build, sem edição manual.
- Lockfile npm registrado para reproduzir a instalação usada nesta execução.

## Verificação executada

- `npm install --ignore-scripts --cache /workspace/npm-cache --no-audit --no-fund`: aprovado.
- `npm test -- --coverage`: 16 arquivos, 158 testes aprovados.
- `batches.ts`: 100% instruções/linhas/funções, 86,07% ramificações.
- Cobertura global dos módulos configurados: 99,77% instruções, 95,16% ramificações,
  100% funções e linhas. Não representa cobertura global de rotas e componentes.
- `npm run build`: aprovado (cliente, SSR e Nitro).
- `npx tsc --noEmit`: aprovado.
- `npm run lint`: zero erros; seis avisos Fast Refresh preexistentes em componentes do template.
- `git diff --check`: aprovado.

Testes de interface usam React Testing Library/jsdom com consultas simuladas.
Verificam navegação do card, filtros, paginação, originais, ZIP sob demanda,
expiração, erro de imagem e lote inexistente. Não são E2E em navegador real.

## Revisão e limites

Revisão manual nesta execução: consultas são somente leitura; somente a RPC
`get_dashboard_counts` é chamada pelas novas telas. Assinatura restringe bucket
aos três privados e valida vínculo do caminho com o UUID do lote. Acesso continua
sob layout autenticado com sessão e perfil owner/manager; não houve alteração de RLS.
Não houve revisão por um agente independente.

Aceite autenticado com o dono NÃO realizado neste Cloud. Joins PostgREST, Realtime,
renderização responsiva real, abertura das três fotos e download/readback do ZIP
02816 ainda precisam ser exercitados contra o Supabase com uma sessão válida.
O hash e tamanho históricos do ZIP não foram revalidados nesta execução.

A miniatura do card é a primeira original por display_order, ainda não o seletor
de capa. O ZIP editado e ações de ordem/capa/retry permanecem fora desta entrega.
A etapa completa não deve ser marcada como aceita antes do teste real.

Nenhuma alteração no banco, lote 02816 ou uploadImoview. Nenhuma chave OpenAI,
chamada de edição/imagem, aprovação de padrão, sincronização Lovable ou publicação.

## Persistência e prévia após retomada

Código e testes enviados à branch privada `work/ahava-painel-cloud`; primeiro
commit `463c4ae326d5600c189453160bda59481b11dd613b74f8735dbffd586deff146`, confirmado
por `git ls-remote`. Main não foi alterada.
Servidor Vite iniciado em processo separado, porta 3000, bind 0.0.0.0.
`/login` respondeu HTTP 200 tanto por loopback quanto pelo IP atual da máquina.
O ambiente oferece apenas portal SSH, sem HTTP Preview. Falta adicionar 3000 em
Edit Environment → HTTP Previews → Apply to this chat para obter a URL privada.
O launcher de retomada automática não está disponível; após suspender/reiniciar
a máquina, iniciar novamente com `npm run dev -- --host 0.0.0.0 --port 3000 --strictPort`.
Sem conector Lovable neste chat. Chrome Cloud não disponibilizou janela após
tentativa de inicialização; sessão do dono e créditos Lovable não foram
verificados aqui. A informação de reposição dos créditos foi fornecida pelo dono.

