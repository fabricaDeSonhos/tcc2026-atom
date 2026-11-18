# Correções e conferência final — ATOM (Etapa B)

Revisão de 17 de novembro de 2026. A base anterior e o diagnóstico estão preservados em `monografia-antes.pdf`, `DIAGNOSTICO.md` e `auditoria-antes.json`. O documento final é `../monografia/monografia.pdf`.

## O que mudou

| Achado | Ação realizada | Situação |
| --- | --- | --- |
| D01 | Incluídas as nove imagens necessárias à recompilação, recuperadas dos materiais autorais; fontes editáveis preservados. | Corrigido; compilação executada neste checkout. |
| D02 | Acrescentada interpretação às três subseções de classes e aos dois processos; substituídos posicionamentos flutuantes por leitura em ordem; reduzido texto novo que deixava páginas quase vazias. | Corrigido; fonte e ordem efetiva do PDF conferidas. |
| D03 | Chamada explícita antes da tabela de quórum e do C4; interpretação dos tamanhos de cluster após a tabela. | Corrigido. |
| D04 | Separadas centralização lógica, dependência crítica e redundância física; reforçada a definição inicial e inserida citação direta curta verificada na p. 2 de Thampi (2009). | Corrigido, sem caracterizar toda centralização como inadequada. |
| D05 | Um SVG canônico gera um PNG horizontal compartilhado; mesma imagem no LaTeX e no HTML dos slides; removidas versões antigas do C4 não utilizadas. | Corrigido; página 46 do PDF em paisagem e igualdade de pixels verificada. |
| D06 | Incluída seção de disponibilização e reprodutibilidade, distinguindo entrega consolidada, procedimentos do backend, repositório ATOM Docs e sua hospedagem pública. | Corrigido; URLs reais verificadas. |
| D07 | Incluída declaração na metodologia, descrevendo os usos informados pelo autor e o apoio desta revisão; mantida responsabilidade acadêmica humana. | Redação inserida; forma institucional e nomes das ferramentas anteriores ainda dependem de validação. |
| D08 | Não se inventou página para a epígrafe escolhida pelo autor. | Conferência com a edição citada permanece pendente. |
| D09 | Não se preencheram banca nem ficha catalográfica por suposição. | Pendência do autor/orientador/biblioteca. |
| D10 | Objetivos dos slides alinhados ao objetivo e aos quatro objetivos específicos atuais da monografia; retirada a ideia de validação integrada já concluída. | Corrigido; redação acadêmica final permanece sob responsabilidade do autor. |
| D11 | Ajustadas transições após PageTree, propriedades e tabela de persistência; removida repetição localizada na discussão da ISO/IEC 25010. | Corrigido; mudanças editoriais pontuais. |
| D12 | Workflow ganhou verificação prévia, mensagem acionável e bootstrap opcional via `PAGES_ENABLEMENT_TOKEN`; publicação continua usando só `_site/`. | Código corrigido; ativação do Pages no repositório ainda precisa ser confirmada pelo proprietário. |
| D13 (conferência externa) | A tese Ahlström (2025) foi mantida na comparação de adaptações SQLite, mas retirada do apoio específico à classificação CP. O próprio resumo da tese adota outra classificação; Raft e a documentação rqlite sustentam a afirmação delimitada. | Corrigido sem alterar resultados experimentais. |
| D14 (metadados) | Corrigido título de Verdi para incluir “formally”, acrescentados DOI e pp. 357–368; completadas pp. 171–173 de Różańska/Kritikos, DOI de Zhao e URL primária da tese Aalto. | Conferido por registros de editora/Crossref e repositório institucional. |

## Citações depois das correções

**74 comandos**, **87 menções a chaves**, **30 entradas bibliográficas utilizadas**. Há **14 comandos narrativos e 60 parentéticos**. O corpo contém **uma citação direta e 73 indiretas**; a epígrafe direta pré-textual permanece separada dessas contagens. Dois dos comandos estão nos créditos de figuras/tabelas; 72 estão na prosa. Esses eixos não são mutuamente excludentes.

Não foram encontradas chaves indefinidas, duplicadas ou entradas sem utilização. As três novas referências identificam a fonte acadêmica acrescentada, o repositório consolidado e o ATOM Docs. Não foram criados autores, citações, páginas ou resultados experimentais.

| Capítulo | Comandos | Menções a chaves | Narrativos | Parentéticos |
| --- | ---: | ---: | ---: | ---: |
| cap_1.tex | 6 | 9 | 0 | 6 |
| cap_2.tex | 0 | 0 | 0 | 0 |
| cap_3.tex | 4 | 7 | 0 | 4 |
| cap_4.tex | 41 | 47 | 6 | 35 |
| cap_5.tex | 3 | 3 | 1 | 2 |
| cap_6.tex | 16 | 17 | 3 | 13 |
| cap_7.tex | 4 | 4 | 4 | 0 |

Ongaro/Ousterhout é a fonte mais recorrente (25 menções a chaves), coerentemente com o objeto central do trabalho. Seguem as diretrizes rqlite (9) e consistência de leitura (7). As menções cobrem proposições distintas sobre quórum, eleição, logs, snapshots e leituras. Não se acrescentaram referências para preencher páginas nem se suprimiu uma atribuição necessária apenas para variar o autor citado.

Os inventários JSON contêm localização de cada comando e totais por capítulo, seção e página. Totais de seção incluem seus descendentes e não devem ser somados entre níveis. O primeiro inventário foi preservado; a versão atual do script também classifica contexto de crédito visual e natureza direta/indireta, conferidos na leitura.

### Distribuição por página do PDF final

São páginas físicas do arquivo, a partir de 1, e não a numeração impressa. Pré-textuais e referências estão excluídas. A estimativa por página agrupa os links de autor e ano por chave e proximidade vertical; pode unir ocorrências próximas e não equivale à contagem de comandos. A triagem distingue páginas predominantemente visuais, com critérios e limites explicitados em `auditoria-depois.json`. Páginas de descrição do software, objetivos ou decisões autorais não exigem artificialmente uma fonte externa.

| Página PDF | Palavras extraídas | Menções estimadas | Tratamento |
| --- | ---: | ---: | --- |
| 16 | 461 | 6 | textual |
| 17 | 423 | 3 | textual |
| 18 | 316 | 0 | sem citação: descrição/objetivos autorais |
| 19 | 446 | 7 | textual |
| 20 | 438 | 3 | textual |
| 21 | 412 | 7 | textual |
| 22 | 185 | 3 | textual |
| 23 | 235 | 5 | textual |
| 24 | 330 | 4 | textual |
| 25 | 447 | 7 | textual |
| 26 | 486 | 6 | textual |
| 27 | 436 | 3 | textual |
| 28 | 387 | 2 | textual |
| 29 | 443 | 3 | textual |
| 30 | 388 | 3 | textual |
| 31 | 208 | 1 | textual |
| 32 | 368 | 1 | textual |
| 33 | 335 | 2 | textual |
| 34 | 429 | 0 | sem citação: descrição/objetivos autorais |
| 35 | 206 | 0 | sem citação: descrição/objetivos autorais |
| 36 | 181 | 0 | sem citação: descrição/objetivos autorais |
| 37 | 199 | 0 | sem citação: descrição/objetivos autorais |
| 38 | 203 | 0 | sem citação: descrição/objetivos autorais |
| 39 | 180 | 0 | sem citação: descrição/objetivos autorais |
| 40 | 134 | 0 | visual: excluída da triagem |
| 41 | 154 | 0 | visual: excluída da triagem |
| 42 | 208 | 0 | sem citação: descrição/objetivos autorais |
| 43 | 438 | 0 | sem citação: descrição/objetivos autorais |
| 44 | 333 | 0 | sem citação: descrição/objetivos autorais |
| 45 | 323 | 0 | sem citação: descrição/objetivos autorais |
| 46 | 92 | 0 | visual: excluída da triagem |
| 47 | 443 | 2 | textual |
| 48 | 443 | 3 | textual |
| 49 | 481 | 4 | textual |
| 50 | 240 | 4 | textual |
| 51 | 393 | 2 | textual |
| 52 | 453 | 3 | textual |
| 53 | 494 | 3 | textual |
| 54 | 447 | 1 | textual |
| 55 | 140 | 0 | visual: excluída da triagem |
| 56 | 153 | 0 | visual: excluída da triagem |
| 57 | 482 | 3 | textual |
| 58 | 493 | 1 | textual |

## Figuras, tabelas e encerramentos

Foram preservadas **11 figuras e 4 tabelas**, sem retirar resultados ou processos. Todas têm identificação, título, fonte, chamada anterior e prosa posterior. A leitura das páginas renderizadas conferiu a ordem dos elementos; as explicações de algumas figuras continuam no início da página seguinte, dentro da mesma seção, antes do próximo elemento. Nenhuma seção do corpo termina diretamente em figura ou tabela. A conclusão do capítulo de desenvolvimento é discursiva.

| Elemento | Localização final | Chamada anterior | Título/fonte | Prosa posterior |
| --- | --- | --- | --- | --- |
| fig:transicao_estados | monografia\document\capitulos\cap_4.tex:27 | Sim | Sim | Sim |
| fig:protocolo-raft | monografia\document\capitulos\cap_4.tex:40 | Sim | Sim | Sim |
| tab:quorum | monografia\document\capitulos\cap_4.tex:79 | Sim | Sim | Sim |
| fig:page-tree | monografia\document\capitulos\cap_6.tex:31 | Sim | Sim | Sim |
| fig:paginas-propriedades-valores | monografia\document\capitulos\cap_6.tex:44 | Sim | Sim | Sim |
| fig:recursao-pagetree | monografia\document\capitulos\cap_6.tex:66 | Sim | Sim | Sim |
| fig:classes-contextos | monografia\document\capitulos\cap_6.tex:83 | Sim | Sim | Sim |
| fig:classes-acesso | monografia\document\capitulos\cap_6.tex:102 | Sim | Sim | Sim |
| fig:caso-uso-pagetree | monografia\document\capitulos\cap_6.tex:118 | Sim | Sim | Sim |
| tab:visualizacoes-pagetree | monografia\document\capitulos\cap_6.tex:133 | Sim | Sim | Sim |
| tab:comparativo_tecnico | monografia\document\capitulos\cap_6.tex:172 | Sim | Sim | Sim |
| fig:c4-atom | monografia\document\capitulos\cap_6.tex:200 | Sim | Sim | Sim |
| tab:falhas-recuperacao | monografia\document\capitulos\cap_6.tex:274 | Sim | Sim | Sim |
| fig:bpm-logica-cubs | monografia\document\capitulos\cap_6.tex:355 | Sim | Sim | Sim |
| fig:bpm-raft-campi | monografia\document\capitulos\cap_6.tex:368 | Sim | Sim | Sim |

O C4 preserva usuário, campi A e N, frontend, backend, serviço rqlite, chamadas API, acessos SQL/HTTPS, caminho alternativo e coordenação Raft. O novo traçado horizontal muda a disposição, sem introduzir um coordenador central. O SVG é a fonte; o PNG de alta resolução é usado diretamente nos dois documentos. A imagem extraída da página 46 do PDF tem exatamente as mesmas dimensões e pixels RGB do PNG canônico. A cópia servida ao slide usa o mesmo arquivo.

## Uso de IA e enquadramento institucional

O autor informou apoio na elaboração de scripts para simular rate limit e queda de nós, em consultas SQL complexas destinadas a manter processamento e na revisão ortográfica. A declaração descreve essas finalidades e distingue preparação/procedimentos exploratórios de uma avaliação quantitativa de carga, sem acrescentar medições. Também registra o apoio do Codex nesta revisão de consistência, nas verificações documentais e no ajuste visual. Não foram criados scripts de ataque nesta revisão; os scripts adicionados são de compilação, inventário documental e renderização de figura.

O regulamento BCC Blumenau consultado, aprovado em 2023, exige organização acadêmica, reflexão própria e observância de padrões de apresentação (art. 13). Não especifica local/modelo de declaração de IA. Seu art. 24 remete casos omissos à coordenação/colegiado. Portanto, a seção metodológica é uma escolha editorial justificada pelo efeito do apoio nos procedimentos, **não uma afirmação de conformidade institucional já aprovada**. A página central de TCC da biblioteca não pôde ser consultada com sucesso nesta sessão; não se extrapolaram normas de outro curso ou programa. URLs e limitações estão em `FONTES.md`.

O autor deve confirmar os nomes e períodos de uso das ferramentas anteriores; só o Codex desta revisão está nominalmente identificado. O orientador/curso deve validar a posição ou solicitar formulário/apêndice específico. Não foi criada contracapa ou declaração institucional fictícia.

## Verificações executadas

- pdfLaTeX, Biber e mais duas passagens de pdfLaTeX concluídos; **61 páginas**. Sem erros, citações ou referências cruzadas indefinidas. Avisos de obsolescência/idioma do modelo e ambiente MiKTeX foram mantidos como observações de ferramenta, sem defeito visual associado; um underfull da epígrafe preexistente não implica corte.
- Todas as páginas foram renderizadas e inspecionadas em folhas de contato. C4 em paisagem e referências finais foram conferidos novamente após os últimos ajustes. As páginas quase vazias geradas por quebras de texto novo foram eliminadas.
- Slides Marp recompilados: **24 slides**. C4 compartilhado carregado sem imagens quebradas. Objetivos e páginas indicadas pela verificação de dimensões conferidos no navegador; não se observou corte de conteúdo nas páginas examinadas.
- Site montado com **76 referências locais válidas**, páginas e assets retornando HTTP 200; PDF como `application/pdf` e C4 como `image/png`.
- Caminhos de frontend, backend e fontes LaTeX retornaram 404 no servidor do artefato estático: não integram o material publicado pelo Pages.
- Vinte URLs bibliográficas foram consultadas; 16 responderam HTTP 200. Os bloqueios 403, falha de certificado e 503 foram registrados, sem concluir que a obra não existe. A tag rqlite `v10.3.3` foi confirmada por Git. O pacote npm 1.1.0 tem verificação independente no registro.

Comandos, dados e hashes: `verificacao-final.json`, `auditoria-depois.json`, `enderecos-bibliograficos.json` e `fontes-verificadas.json`. O pipeline reproduzível é `npm run build:monografia`, `npm run build:slides` e `npm run build:pages`; o inventário requer Python com pypdf. Nenhum teste da aplicação ou experimento novo foi alegado a partir dessas verificações documentais.

## Pendências efetivas

1. **Publicação:** confirmar Pages habilitado em `fabricaDeSonhos/tcc2026-atom` por conta administradora e concluir uma execução de deploy. A reexecução acompanhada nesta sessão ainda respondeu `has_pages: false`/404. O build local passou; isso não é uma URL pública publicada.
2. **Autor/orientador:** validar objetivo geral e alinhamento final dos slides; informar nomes/titulações da banca e situação da folha de aprovação.
3. **Biblioteca:** substituir a ficha catalográfica de exemplo pela ficha real ou seguir a orientação institucional correspondente.
4. **Epígrafe:** conferir original, tradução e página na edição de Clarke indicada; não foi inventada uma localização.
5. **Transparência:** confirmar nomes das ferramentas anteriores e adequação do local/formato ao curso.
6. **Evidências experimentais:** resultados multicampi integrados, métricas de carga, tempos de recuperação e ensaios WAN permanecem fora dos resultados demonstrados, como já delimitado pelo trabalho.
