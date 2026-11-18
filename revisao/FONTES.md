# Fontes consultadas e limites de verificação

Consulta em 17 de novembro de 2026. Uma resposta HTTP 200 confirma acesso, não fidelidade de toda afirmação. Registros de editores confirmam metadados, sem substituir leitura integral. Não se declarou inexistência por bloqueio de acesso.

## Fundamentação nova

- Sabu M. Thampi, **Introduction to Distributed Systems** (2009), preprint arXiv:0911.4395: [registro e autoria](https://arxiv.org/abs/0911.4395), [PDF original, p. 2](https://arxiv.org/pdf/0911.4395). A redação original da citação curta foi conferida antes da inserção. O preprint é apresentado como tal, sem atribuir revisão por pares não demonstrada. Sua descrição de dependência concentrada foi contextualizada, não generalizada para todas as arquiteturas centralizadas.
- [Raft, Ongaro/Ousterhout](https://raft.github.io/raft.pdf) e [consistência de leitura rqlite](https://rqlite.io/docs/api/read-consistency/) sustentam as distinções entre coordenação por maioria e leitura local. A fonte Ahlström é pertinente à comparação de adaptações SQLite, mas foi retirada da classificação específica CP, por falta de correspondência com a classificação de seu próprio resumo.

## Metadados e existência das referências

| Referências | Evidência consultada | Resultado e limite |
| --- | --- | --- |
| Mezni2018; Rozanska2019; SilveiraNeto2025; GilbertLynch2012; Brewer2000; Zhao2009; wilcox2015verdi | Metadados depositados por editores no Crossref; URLs e dados em `fontes-verificadas.json`. | Autoria, títulos, anos e paginação comparados. Verdi, Różańska/Kritikos e Zhao tiveram complementos/correções verificáveis. Não houve substituição de resultados. |
| Ongaro2014 | [USENIX](https://www.usenix.org/conference/atc14/technical-sessions/presentation/ongaro) e versão estendida no site Raft. | Artigo, autoria e referencial confirmados. A citação direta acrescentada não usa paginação de versões diferentes do Raft. |
| SternMuindi2024 (chave interna) | [PDF da Stanford](https://www.scs.stanford.edu/17au-cs244b/labs/projects/muindi_stern.pdf). | Relatório de 2017; esse ano já constava do campo bibliográfico. O número da chave não determina o ano impresso. |
| Ahlstrom2025 | [Repositório Aalto](https://aaltodoc.aalto.fi/bitstreams/e3df40d2-a6e3-4a6a-8341-d10837b2f834/download). | Autoria/título/ano confirmados no documento institucional; URL incluída. A tentativa por urllib falhou na validação de certificado e foi registrada; o conteúdo foi consultado pela fonte indexada institucional. |
| Wazlawick2021 | [Editora GEN/LTC](https://www.grupogen.com.br/metodologia-de-pesquisa-para-ciencia-da-computacao). | Terceira edição de 2021 e ISBN 9788595151093 confirmados. A data de lançamento comercial em 2020 não justifica trocar automaticamente o ano editorial indicado pela editora. |
| maziero2019sistemas | [Página do autor na UFPR](https://wiki.inf.ufpr.br/maziero/doku.php?id=socm%3Astart) e dados da edição 2019. | Título, autor e ISBN correspondem à edição. Não se trocou a edição citada por outra versão do site. |
| Sutherland2014 | Amostra do livro já disponível entre os materiais do autor, ficha catalográfica na p. 4. | Jeff Sutherland; tradução Natalie Gerhardt; LeYa, São Paulo, 2014; ISBN 978-85-441-0087-5. O nome do arquivo da amostra usa outro ISBN; a ficha confirma o registro citado. Não se publicou a amostra de terceiros neste repositório. |
| Martinelli2009 | Cópia fornecida entre os materiais de referência; capa com autoria/título e ISBN 978-85-387-0478-2. | Existência confirmada; metadados editoriais preexistentes preservados. Não se atribuiu uma nova página de citação direta ao livro. |
| Clarke1973 | [Registro da edição digitalizada no Google Books](https://books.google.com/books/about/Profiles_of_the_Future.html?id=sMU7AQAAIAAJ). | Obra, edição/ano/editora/ISBN identificados. Isso não confirma a página exata nem a tradução da epígrafe; permanece pendência manual. |
| RqliteApi; RqliteQueuedWrites; RqlitePerformance; RqliteGuidelines; RqliteReadConsistency | Documentação primária do rqlite, endereços do `.bib`. | Páginas acessíveis; leitura de consistência confrontada com as distinções já presentes. Não se certificaram todos os fluxos da aplicação. |
| RqliteStore1033 | [Fonte versionada](https://github.com/rqlite/rqlite/blob/v10.3.3/store/store.go); consulta Git da tag `v10.3.3` (4cde28430cfd0de30b4989e912c5f6408abc1881). | Tag existe. HTTP 503 durante verificação do endereço de código é falha de acesso, não inexistência da versão. |
| DockerContainers; CloudflareTunnel; CloudflareMesh; HttpSemantics2022 | Documentação dos responsáveis e RFC 9110. | Endereços respondem; Mesh distingue comunicação privada bidirecional de publicação via Tunnel. Não houve nova implantação de serviços. |
| CubsRqliteClient | Registro npm; metadados do pacote e fonte local 1.1.0. | Pacote publicado confirmado independentemente do bloqueio HTTP 403 da página web do npm. |
| ISO25010 | Endereço do catálogo ISO da versão 2023 já citada. | Acesso HTTP 403 nesta sessão; não se afirmou leitura do texto integral pago nem certificação de conformidade do produto. Deve-se conferir o padrão adotado com o material licenciado, se exigido pela banca. |
| Thampi2009 | Registro e PDF primários arXiv. | Nova fonte, com página de citação verificada. |
| AtomCodigo2026; AtomDocs2026 | Repositórios GitHub públicos e hospedagem ATOM Docs. | URLs respondem. A hospedagem do novo TCC permanece distinta da hospedagem ATOM Docs já existente. |

## Norma institucional para IA

[Regulamento de TCC do BCC Blumenau](https://bcc.blumenau.ifc.edu.br/wp-content/blogs.dir/14/files/sites/144/2023/06/Regulamento-TCC-2022-BCC-IFCBnu-aprovado-NDE-e-colegiado.pdf), aprovado em 2023, seis páginas: leitura integral realizada. O art. 13 trata da organização do trabalho, reflexão própria e padrões de apresentação; o art. 24 reserva decisões sobre casos omissos à coordenação/colegiado. O texto consultado não determina um modelo/local específico para a declaração de IA. Isso não prova ausência de orientações mais recentes ou complementares.

A [página de TCC da biblioteca](https://biblioteca.ifc.edu.br/tcc/) apresentou falha de certificado/timeout nas tentativas de consulta. A página de outro programa que menciona modelo de declaração também não pôde ser lida integralmente; mesmo acessível, não seria aplicada automaticamente ao BCC. Não foi criada contracapa nem declarada aprovação institucional. A seção metodológica inserida precisa de anuência do orientador/curso quanto à forma final.

## Ativação do GitHub Pages

A [definição oficial de configure-pages@v5](https://github.com/actions/configure-pages/blob/v5/action.yml) declara que ativação automática requer token diferente do `GITHUB_TOKEN`. A [API de Pages](https://docs.github.com/en/rest/pages/pages#create-a-github-pages-site) exige permissão administrativa/gerenciamento de Pages para criar o site. `pages: write` e `id-token: write` do job não concedem administração ao usuário conectado.

O fluxo mantém a publicação normal com o token padrão e admite bootstrap apenas se um administrador fornecer o secret `PAGES_ENABLEMENT_TOKEN` com os direitos necessários. Nenhuma credencial foi criada, gravada nos fontes ou exposta. A alternativa mais simples continua sendo habilitar o Pages neste repositório com uma conta autorizada.
