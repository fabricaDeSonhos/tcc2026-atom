# Busca no topo

## Primeira entrega

Buscar por título de páginas e registros e por nome de view. Cada resultado mostra o tipo e, quando autorizado, o título do pai. A paleta fica na `Topbar` no desktop e tem um botão no topo no mobile. Ao abrir sem texto em uma página, mostra sugestões da tela atual, como a base e suas views. As setas selecionam, Enter abre, Escape fecha e o foco volta à origem. `Ctrl/Cmd+K` abre a mesma paleta.

A consulta é local à paleta. Uma futura tela de resultados pode ter seu próprio `q` compartilhável.

## Como chega o contexto

| Dado | Fonte | Uso |
| --- | --- | --- |
| `workspaceId` | `WorkspaceContext` ou workspace efetiva resolvida pela rota da página | Escopo inicial em telas de workspace. Uma página aberta por link pode pertencer a outra workspace ou ter acesso direto. |
| `pageId` | Rota autenticada, com dados do loader | Priorizar a página e parentes/filhos acessíveis. Ocultar a opção de escopo local quando a rota não representa página. |
| Página e suas views | Árvore e snapshot da página consultados pela API | Habilitar “Nesta página” e oferecer sugestões da página atual. |
| Recursos e destinos | Resultado autorizado pela API e helpers de navegação do app | Abrir a página pelo ID ou a view pelo identificador de URL já adotado no Cubs. |

O `AppLayout` usa o `WorkspaceContext`, incluindo a área pessoal, e os matches da rota para resolver a página em foco. Uma página compartilhada diretamente sem workspace resolvida abre a paleta no escopo local. A identidade da sessão vem da autenticação e a API aplica as permissões atuais aos IDs de escopo enviados. Alterar o contexto cancela a requisição anterior e invalida os resultados fora do novo escopo.

## Backend e entrega

1. `GET /api/v1/pages/search` recebe `q`, `scope`, `scopeId`, `currentPageId` e `kind`. A consulta usa `page_edges`, títulos e snapshots de views. As guardas do backend verificam acesso e exclusão lógica antes de limitar resultados.
2. O PostgreSQL prioriza título exato, prefixo e trecho, com busca insensível a acentos e proximidade da tela como desempate. A paleta aplica debounce e devolve até 24 resultados por consulta, com indicação para refinar quando houver mais correspondências. A resposta HTTP é privada e sem cache.
3. A view abre por seu `urlKey`, com suporte ao ID legado, e o registro pela rota da página. Para uma etapa posterior, considerar paginação por cursor, busca em blocos e propriedades e escopos que atravessem workspaces. Usar `EXPLAIN` com volumes representativos para decidir sobre índices adicionais.

## Aceite

- Uma consulta pela mesma palavra traz resultados coerentes na workspace ativa e em “Nesta página”, com o contexto autorizado de cada item.
- A busca encontra uma página compartilhada diretamente e preserva o sigilo do título e caminho de um ancestral privado. Uma página removida fica fora dos resultados, inclusive no cenário de remoção da página pai.
- Digitar e limpar a busca preserva filtros e histórico da rota. Navegação por teclado, mobile e troca de workspace funcionam com requisições em andamento.
