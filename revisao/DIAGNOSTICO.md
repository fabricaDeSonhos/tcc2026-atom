# Diagnóstico adversarial — ATOM (Etapa A)

Base examinada: commit `97b2a37`, fontes atuais e PDF de 59 páginas. Contagens realizadas antes de alterar o texto. Este relatório registra achados, não presume aprovação institucional nem transforma planos em resultados.

## Achados e encaminhamentos

| ID | Gravidade | Localização na base | Evidência | Correção recomendada | Validação manual |
| --- | --- | --- | --- | --- | --- |
| D01 | crítica (reprodutibilidade) | cap_6.tex:35,48,70,85,102,116,195,348,357 | Nove figuras dependem de `../../assets/`, ausente no repositório publicado. O PDF existente abre, mas o checkout não recompila sozinho. | Incluir imagens e fontes autorais necessárias; compilar a partir deste checkout. | Conferir todas as páginas após compilação. |
| D02 | moderada | cap_6.tex:73,88,105,351,360; PDF pp. 36–39 e 53–54 | Três subseções e os dois processos terminam em figuras sem parágrafo posterior. Os dois `[p]` flutuam para páginas exclusivas e encerram o capítulo. | Acrescentar interpretação específica de cada diagrama; controlar posicionamento e reservar espaço ao texto. | Inspecionar ordem efetiva e página de encerramento. |
| D03 | moderada | cap_4.tex, tab:quorum; cap_6.tex:191, fig:c4-atom | Tabela de quórum e C4 não têm chamada explícita antes da apresentação. | Introduzir no texto e interpretar linhas/componentes depois. | Conferir figuras e tabela no PDF. |
| D04 | moderada | cap_4.tex:9–10 e seção Resiliência | Centralização é associada genericamente a ponto único de falha; falta distinguir concentração lógica de ausência de redundância física. Definição inicial de sistema distribuído fica sem fonte local. | Delimitar a hipótese de componente crítico sem alternativa; reforçar com fonte acadêmica verificável e citação direta curta com página, se confirmada. | Confirmar original, autoria, ano e página; não generalizar o exemplo. |
| D05 | moderada | slides/slides.md, bloco ATOM_C4; cap_6.tex:195 | C4 mantido em Mermaid no slide e PNG externo no LaTeX. Composição vertical e fontes de imagem independentes. | Um PNG horizontal compartilhado, derivado de fonte vetorial única, usado pelos dois. Manter componentes e conexões. | Legibilidade, mesmas imagens e significado das setas; Raft não é serviço central adicional. |
| D06 | moderada | cap_5.tex; cap_6.tex:217–225 | O pacote npm aparece, mas faltam endereços da entrega consolidada, dos fontes e do ATOM Docs, com distinção entre repositório e hospedagem. | Incluir subseção de rastreabilidade/reprodutibilidade após metodologia, com URLs verificadas. | Confirmar acesso público; não declarar o novo Pages online antes de habilitar. |
| D07 | moderada | cap_5.tex; main.tex | Não existe declaração de IA. Anexo cita apoio a cenários de sobrecarga; metodologia exclui testes de carga e estresse apresentados. | Registrar uso efetivo e responsabilidade do autor; confirmar ferramentas e distinguir preparação de execução. Propor seção metodológica, sem nova contracapa. | Autor confirma ferramentas/usos; orientador/colegiado confirma forma exigida pelo curso. |
| D08 | moderada | main.tex, epígrafe Clarke1973 | Citação direta traduzida sem indicação de página; edição não disponível para confronto integral nesta cópia. | Não inventar página. Preservar frase autoral escolhida e registrar pendência de conferência com a edição de 1973, ou retirada pelo autor. | Original, tradução e página pelo autor/orientador. |
| D09 | moderada (finalização) | main.tex:60–62; pretextual.tex:51–65; PDF pp. 3–4 | Nomes/titulações da banca são placeholders; ficha catalográfica contém instruções do modelo. | Registrar pendência sem preencher nomes nem declarar aprovação real. | Autor, orientador e biblioteca. |
| D10 | moderada | slides/slides.md, Objetivo geral e Objetivos específicos | Slide afirma “desenvolver e validar” e inclui “avaliar a resiliência”, enquanto o objetivo geral revisado delimita investigação experimental local; objetivos específicos do documento são quatro e os slides têm cinco. | Alinhar resumo oral ao escopo e aos objetivos atuais, sem alterar resultados. | Autor confirma redação final do objetivo previamente revisado. |
| D11 | leve/editorial | cap_6.tex:53 e 185; cap_4.tex, ISO/IEC | Alguns parágrafos posteriores mudam de assunto ou retomam formulações gerais; repetição “vincula cada decisão... relacionar decisões” não agrega argumento. | Interpretar relações dos diagramas e limites da tabela de persistência; reduzir redundância localizada. | Revisão final do autor. |
| D12 | impeditiva operacional | .github/workflows/pages.yml; Settings do GitHub | Pages não configurado. A conta conectada tem Write, não Admin. `enablement: true` com GITHUB_TOKEN não habilita Pages; a própria action exige outro token para bootstrap. | Habilitação pelo proprietário em Source=GitHub Actions; admitir bootstrap opcional com token administrativo já autorizado e guardado em secret, sem expor credenciais. Melhorar diagnóstico da workflow. | Proprietário habilita Pages; depois acompanhar deploy até URL pública. |

## Citações: unidade e limites da contagem

Foram encontrados **68 comandos** de citação no corpo, **80 menções a chaves**, **14 comandos narrativos** e **54 parentéticos**. A leitura não encontrou citação direta no corpo inicial: são indiretas. Há uma citação direta traduzida na epígrafe, fora do corpo e fora da distribuição por páginas textuais. Esses eixos são independentes: uma citação direta pode ser narrativa ou parentética.

As 27 entradas bibliográficas são utilizadas; nenhuma chave citada está ausente, duplicada ou sem correspondência no `.bib`. Isso não certifica, isoladamente, existência, completude ou fidelidade de cada obra. Identificadores internos `SternMuindi2024` e `Zhao2009` têm datas nominais diferentes dos anos 2017 e 2007 já registrados corretamente nos campos bibliográficos; não são, por si só, erros de referência impressa.

| Capítulo | Comandos | Menções a chaves | Narrativos | Parentéticos |
| --- | ---: | ---: | ---: | ---: |
| cap_1.tex | 6 | 9 | 0 | 6 |
| cap_2.tex | 0 | 0 | 0 | 0 |
| cap_3.tex | 4 | 7 | 0 | 4 |
| cap_4.tex | 37 | 42 | 6 | 31 |
| cap_5.tex | 1 | 1 | 1 | 0 |
| cap_6.tex | 16 | 17 | 3 | 13 |
| cap_7.tex | 4 | 4 | 4 | 0 |

Há três construções `Segundo \textcite`, duas `Conforme ... \textcite` e nenhuma `De acordo com ... \textcite` no corpo. Não há evidência de abuso global dessas fórmulas; variação estilística pontual é opcional. A maior concentração no capítulo 4 é compatível com sua função teórica. A ausência de fontes nos objetivos e em descrições do software autoral não deve gerar inserções artificiais.

### Por seção

Contagens incluem subseções contidas no intervalo: totais hierárquicos **não devem ser somados entre níveis**. Arquivos e linhas correspondem à base anterior às correções.

| Local | Seção | Comandos no intervalo |
| --- | --- | ---: |
| monografia\document\capitulos\cap_1.tex:1 | chapter — Introdução | 6 |
| monografia\document\capitulos\cap_2.tex:1 | chapter — Objetivos | 0 |
| monografia\document\capitulos\cap_2.tex:5 | section — Objetivo Geral | 0 |
| monografia\document\capitulos\cap_2.tex:8 | section — Objetivos Específicos | 0 |
| monografia\document\capitulos\cap_3.tex:1 | chapter — JUSTIFICATIVA | 4 |
| monografia\document\capitulos\cap_4.tex:1 | chapter — FUNDAMENTAÇÃO TEÓRICA | 37 |
| monografia\document\capitulos\cap_4.tex:7 | section — SISTEMAS DISTRIBUÍDOS E TOLERÂNCIA A FALTAS | 28 |
| monografia\document\capitulos\cap_4.tex:14 | subsection — O TEOREMA CAP E A CONSISTÊNCIA DE DADOS | 3 |
| monografia\document\capitulos\cap_4.tex:20 | subsection — ALGORITMOS DE CONSENSO: O PROTOCOLO RAFT | 9 |
| monografia\document\capitulos\cap_4.tex:54 | subsection — Quórum e dimensionamento do cluster | 5 |
| monografia\document\capitulos\cap_4.tex:99 | subsection — O TEOREMA CAP E A ADAPTAÇÃO PARA A BORDA | 2 |
| monografia\document\capitulos\cap_4.tex:103 | subsection — RESILIÊNCIA E REPLICAÇÃO DE ESTADO | 8 |
| monografia\document\capitulos\cap_4.tex:115 | subsubsection — Papel do log, compactação e recuperação por snapshots | 4 |
| monografia\document\capitulos\cap_4.tex:130 | subsubsection — Limites de progresso e impasses de coordenação | 1 |
| monografia\document\capitulos\cap_4.tex:137 | subsection — Sistemas de Arquivos Hierárquicos e Estruturação de Dados em Árvore | 1 |
| monografia\document\capitulos\cap_4.tex:149 | section — Infraestrutura e a ``Nuvem Incerta'' | 5 |
| monografia\document\capitulos\cap_4.tex:155 | subsection — A Nuvem Incerta e a Necessidade da Borda (\textit{Edge}) | 1 |
| monografia\document\capitulos\cap_4.tex:163 | subsection — Portabilidade de Nós e Independência de Provedor | 3 |
| monografia\document\capitulos\cap_4.tex:173 | section — PADRÕES DE QUALIDADE E MANUTENIBILIDADE | 4 |
| monografia\document\capitulos\cap_4.tex:177 | subsection — A NORMA ISO/IEC 25010 | 2 |
| monografia\document\capitulos\cap_4.tex:192 | subsection — GESTÃO ÁGIL E A QUALIDADE DE SOFTWARE APLICADA | 1 |
| monografia\document\capitulos\cap_5.tex:1 | chapter — METODOLOGIA | 1 |
| monografia\document\capitulos\cap_5.tex:15 | section — Delimitação do Projeto (Não-Objetivos) | 0 |
| monografia\document\capitulos\cap_6.tex:1 | chapter — DESENVOLVIMENTO E VALIDAÇÃO DO PROJETO | 16 |
| monografia\document\capitulos\cap_6.tex:9 | section — JUSTIFICATIVA DO ARTEFATO DE DESENVOLVIMENTO | 0 |
| monografia\document\capitulos\cap_6.tex:23 | section — DESCRIÇÃO DA FERRAMENTA | 0 |
| monografia\document\capitulos\cap_6.tex:59 | subsection — Composição recursiva da PageTree | 0 |
| monografia\document\capitulos\cap_6.tex:75 | subsection — Organizações, workspaces e vínculos de usuários | 0 |
| monografia\document\capitulos\cap_6.tex:90 | subsection — Área pessoal, página de entrada e acesso às páginas | 0 |
| monografia\document\capitulos\cap_6.tex:107 | subsection — Caso de uso: organizar e visualizar informações de um projeto | 0 |
| monografia\document\capitulos\cap_6.tex:153 | section — ARQUITETURA ATOM | 0 |
| monografia\document\capitulos\cap_6.tex:202 | section — AMBIENTE DE EXECUÇÃO E IMPLANTAÇÃO EXPERIMENTAL | 5 |
| monografia\document\capitulos\cap_6.tex:205 | subsection — Docker, contêineres e requisitos de execução | 1 |
| monografia\document\capitulos\cap_6.tex:215 | subsection — Integração da aplicação com o rqlite | 2 |
| monografia\document\capitulos\cap_6.tex:221 | subsection — Testes em rede local | 0 |
| monografia\document\capitulos\cap_6.tex:229 | subsection — Simulação dos centros de dados dos campi | 2 |
| monografia\document\capitulos\cap_6.tex:244 | section — CENÁRIOS DE TESTE E SIMULAÇÃO DE RESILIÊNCIA | 2 |
| monografia\document\capitulos\cap_6.tex:256 | section — PLANEJAMENTO DE RECUPERAÇÃO E REMANEJAMENTO DOS NÓS | 9 |
| monografia\document\capitulos\cap_6.tex:259 | subsection — Origens das interrupções e domínios de falha | 0 |
| monografia\document\capitulos\cap_6.tex:285 | subsection — Retorno, substituição e reconfiguração de participantes | 5 |
| monografia\document\capitulos\cap_6.tex:299 | subsection — Isolamento prolongado e custo de transferência do estado | 0 |
| monografia\document\capitulos\cap_6.tex:314 | subsection — Requisições pendentes, nós indisponíveis e repetição de operações | 4 |
| monografia\document\capitulos\cap_6.tex:331 | subsection — Ensaios adicionais de recuperação | 0 |
| monografia\document\capitulos\cap_6.tex:339 | section — PROCESSOS DE USO E COORDENAÇÃO ENTRE CAMPI | 0 |
| monografia\document\capitulos\cap_7.tex:1 | chapter — CONSIDERAÇÕES FINAIS | 4 |

### Por página do PDF inicial

Páginas físicas do PDF, numeradas a partir de 1. Pré-textuais (1–15) e referências (57–59) foram excluídas. Menções por página são **estimativas a partir dos links bibliográficos do PDF**, agrupando autor/ano próximos da mesma chave; não equivalem ao número de comandos LaTeX. Páginas predominantemente visuais são marcadas e excluídas da triagem. A classificação tem margem nos casos mistos e foi confrontada com as miniaturas renderizadas. Não existe meta de citação por página.

| Página PDF | Palavras extraídas | Menções estimadas | Tratamento |
| --- | ---: | ---: | --- |
| 16 | 461 | 6 | textual |
| 17 | 423 | 3 | textual |
| 18 | 275 | 0 | triagem sem citação |
| 19 | 447 | 7 | textual |
| 20 | 445 | 2 | textual |
| 21 | 468 | 7 | textual |
| 22 | 182 | 3 | textual |
| 23 | 367 | 6 | textual |
| 24 | 378 | 5 | textual |
| 25 | 491 | 6 | textual |
| 26 | 426 | 3 | textual |
| 27 | 420 | 1 | textual |
| 28 | 428 | 3 | textual |
| 29 | 372 | 5 | textual |
| 30 | 358 | 1 | textual |
| 31 | 374 | 1 | textual |
| 32 | 429 | 0 | triagem sem citação |
| 33 | 206 | 0 | triagem sem citação |
| 34 | 145 | 0 | excluída: predomínio visual |
| 35 | 194 | 0 | triagem sem citação |
| 36 | 189 | 0 | triagem sem citação |
| 37 | 149 | 0 | excluída: predomínio visual |
| 38 | 177 | 0 | triagem sem citação |
| 39 | 109 | 0 | excluída: predomínio visual |
| 40 | 227 | 0 | triagem sem citação |
| 41 | 406 | 0 | triagem sem citação |
| 42 | 379 | 0 | triagem sem citação |
| 43 | 164 | 0 | triagem sem citação |
| 44 | 120 | 0 | excluída: predomínio visual |
| 45 | 443 | 2 | textual |
| 46 | 443 | 3 | textual |
| 47 | 481 | 4 | textual |
| 48 | 425 | 5 | textual |
| 49 | 429 | 3 | textual |
| 50 | 408 | 1 | textual |
| 51 | 489 | 4 | textual |
| 52 | 409 | 0 | triagem sem citação |
| 53 | 26 | 0 | excluída: predomínio visual |
| 54 | 27 | 0 | excluída: predomínio visual |
| 55 | 482 | 3 | textual |
| 56 | 493 | 1 | textual |

As páginas sem citação concentram objetivos, descrição do artefato e planos autorais (pp. 18, 32–44 e 52, conforme a classificação acima). Os problemas reais de fundamentação estão nas generalizações sobre centralização e na definição inicial da seção 4.1; não em cada uma dessas páginas. Os planos de recuperação já citam Raft/rqlite quando dependem de mecanismos externos. A repetição de fontes junto a proposições diferentes sobre quórum, snapshots e leituras não foi tratada como redundância automática.

## Elementos visuais

**11 figuras e 4 tabelas**; todas têm título, identificação/numeração e fonte. Nove imagens externas ausentes; cinco figuras sem prosa posterior; dois elementos sem chamada explícita anterior. Uma legenda e uma expressão genérica não satisfazem a explicação discursiva exigida no pedido.

| Elemento | Arquivo/linha | Chamada anterior | Prosa posterior |
| --- | --- | --- | --- |
| fig:transicao_estados | monografia\document\capitulos\cap_4.tex:26 | sim | sim |
| fig:protocolo-raft | monografia\document\capitulos\cap_4.tex:39 | sim | sim |
| tab:quorum | monografia\document\capitulos\cap_4.tex:76 | não | sim |
| fig:page-tree | monografia\document\capitulos\cap_6.tex:31 | sim | sim |
| fig:paginas-propriedades-valores | monografia\document\capitulos\cap_6.tex:44 | sim | sim |
| fig:recursao-pagetree | monografia\document\capitulos\cap_6.tex:66 | sim | não |
| fig:classes-contextos | monografia\document\capitulos\cap_6.tex:81 | sim | não |
| fig:classes-acesso | monografia\document\capitulos\cap_6.tex:98 | sim | não |
| fig:caso-uso-pagetree | monografia\document\capitulos\cap_6.tex:112 | sim | sim |
| tab:visualizacoes-pagetree | monografia\document\capitulos\cap_6.tex:127 | sim | sim |
| tab:comparativo_tecnico | monografia\document\capitulos\cap_6.tex:166 | sim | sim |
| fig:c4-atom | monografia\document\capitulos\cap_6.tex:191 | não | sim |
| tab:falhas-recuperacao | monografia\document\capitulos\cap_6.tex:263 | sim | sim |
| fig:bpm-logica-cubs | monografia\document\capitulos\cap_6.tex:344 | sim | não |
| fig:bpm-raft-campi | monografia\document\capitulos\cap_6.tex:353 | sim | não |

## Consistência argumentativa e limites preservados

O resumo, a metodologia e as conclusões já delimitam ensaios de três nós no laboratório, testes LAN e publicação experimental; não demonstram operação integrada em três centros de dados. O texto distingue quórum de disponibilidade da API, leitura local de linearizabilidade, eleição de transferência de destino e timeout de escrita desfeita. Não foram encontrados resultados numéricos a “fortalecer”. Não se alterarão métricas, valores, quantidade de nós nem resultados.

As afirmações de atendimento útil à instituição e observações sobre fragmentação do Redmine são contexto do autor, sem estudo de usuários documentado. Convém qualificá-las como motivação/expectativa, sem transformar utilidade em resultado avaliado. A investigação institucional sobre declaração de IA e a auditoria externa de metadados seguem no registro de fontes. Nenhuma regra de outro campus ou programa será aplicada automaticamente ao BCC Blumenau.

## Rastreabilidade

Inventário detalhado: `auditoria-antes.json`. Script: `../scripts/audit-monograph.py` (requer pypdf). PDF original preservado: `monografia-antes.pdf`. As correções e verificações posteriores serão registradas separadamente, sem reescrever este diagnóstico.
