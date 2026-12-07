---
marp: true
lang: pt-BR
paginate: true
math: katex
transition: overlap
style: |
  @font-face {
    font-family: 'Noto Sans';
    src: url('./NotoSans-VariableFont_wdth,wght.ttf');
    font-style: normal;
  }

  :root {
    --background: #f7f7f7;
    --primary: rgb(116, 10, 255);
    --gradient-soft: rgb(220, 196, 252);
    --highlight: #ffe58a;
  }

  * {
    color: #272727 !important;
  }

  *:not(.katex, .katex *) {
    font-family: 'Noto Sans', sans-serif;
  }
  
  section {
    background: linear-gradient(
      45deg,
      var(--background) 20%,
      var(--gradient-soft)
    );
  }

  h1, h2, h3 {
    font-weight: 800;
    color: #171717;
  }

  h1 { font-size: 2rem; }
  h2 { font-size: 1.5rem; }
  h3 { font-size: 1.3rem; }

  strong, b { color: var(--primary) !important; }

  mark {
    color: inherit;
    background: linear-gradient(
      transparent 20%,
      var(--highlight) 20% 92%,
      transparent 92%
    );
    padding: 0.02em 0.12em;
    border-radius: 0.12em;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }

  header, footer {
    left: 24px;
    right: 24px;
    width: auto;
    text-align: center;
  }
  header {
    font-size: .8rem;
    font-weight: 600;
    color: #373737 !important;
  }
  footer {
    font-size: 1.2rem;
  }

  section.cover footer {
    left: 80px;
    right: 80px;
    bottom: 32px;
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr) 220px;
    gap: 20px;
    align-items: center;
  }

  section.cover footer .ifc-logo {
    display: block;
    width: 220px;
    height: auto;
    background: transparent;
    filter: contrast(0) brightness(2) invert(1);
  }

  /* Capa final com QR codes dos três campi */
  section.cover.final-qr > h3 {
    position: absolute;
    top: 48px;
    left: 80px;
    right: 80px;
    margin: 0;
    font-size: 1.15rem;
  }
  section.cover.final-qr .qr-row {
    position: absolute;
    top: 200px;
    left: 80px;
    right: 80px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 40px;
    justify-items: center;
  }
  section.cover.final-qr .qr-row figure { margin: 0; text-align: center; }
  section.cover.final-qr .qr-row img {
    display: block;
    width: 230px;
    height: 230px;
    margin: 0 auto;
    border: 3px solid var(--primary);
    border-radius: 14px;
    box-shadow: 0 10px 28px rgba(116, 10, 255, 0.22);
    background: #fff;
  }
  section.cover.final-qr .qr-row figcaption {
    margin-top: 0.5em;
    font-size: 0.75rem;
    line-height: 1.35;
  }
  section.cover.final-qr .qr-row figcaption strong,
  section.cover.final-qr .qr-row figcaption span { display: block; }
  section.cover.final-qr .qr-row figcaption span { font-size: 0.8em; }

  .c4-shared { display: block; width: 100%; height: auto; max-height: 450px; object-fit: contain; }

  /* Reserva espaço para cabeçalho e numeração */
  section.diagram-full {
    padding: 0 !important;
  }

  section.diagram-full .diagram-projector {
    position: absolute;
    inset: 76px 32px 44px;
    width: auto !important;
    height: auto !important;
    margin: 0 !important;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  section.diagram-full .diagram-projector > svg {
    display: block;
    width: 100% !important;
    height: 100% !important;
    max-width: none !important;
    max-height: none !important;
  }

  /* Nós brancos: retângulos com cantos arredondados */
  section.diagram-full .node rect {
    fill: rgba(255, 255, 255, 0.82) !important;
    stroke: #ffffff !important;
    stroke-width: 1.5px !important;
    rx: 10px;
    ry: 10px;
    filter: drop-shadow(0px 3px 4px rgb(40 30 80 / 12%));
  }

  section.diagram-full .node text {
    fill: #272727 !important;
    font-family: 'Noto Sans', sans-serif !important;
    font-weight: 600 !important;
  }

  /* Cardinalidade: mesmo formato, roxo sólido */
  section.diagram-full .edge-label rect {
    fill: var(--primary) !important;
    stroke: var(--primary) !important;
    stroke-width: 1.5px !important;
    rx: 6px;
    ry: 6px;
    filter: drop-shadow(0px 2px 3px rgb(70 20 140 / 18%));
  }

  section.diagram-full .edge-label text {
    fill: #ffffff !important;
    font-family: 'Noto Sans', sans-serif !important;
    font-weight: 700 !important;
  }

  section.diagram-full .edge {
    stroke: #66517e !important;
    stroke-width: 1.5px !important;
  }

  /* Slides de quórum e dimensionamento: mesmo fundo e alinhamento do restante */
  section.raft-math .math-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px;
    margin-top: 20px;
  }
  section.raft-math .math-columns > div,
  section.raft-math .math-main {
    background: rgba(255, 255, 255, 0.7);
    border-radius: 16px;
    padding: 16px 24px;
    box-shadow: 0 6px 18px rgba(116, 10, 255, 0.10);
  }
  section.raft-math .math-main {
    border-left: 6px solid var(--primary);
    border-radius: 0 16px 16px 0;
    padding: 4px 24px;
  }
  section.raft-math .math-columns h2 { font-size: 1rem; margin: 0 0 0.4em; }
  section.raft-math .math-columns p { margin: 0.3em 0 0; }
  section.raft-math .katex-display { margin: 0.25em 0; }
  section.raft-math .math-ref {
    margin: 0.9em 0 0;
    font-size: 0.75rem;
  }

  section.overview .columns {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 40px;
  }

  section.overview .columns h2 { font-size: 1.15rem; }
  section.overview .columns p,
  section.overview .columns ul {
    font-size: 0.9rem;
    line-height: 1.7;
  }

  section.overview .columns ul {
    margin: 0;
    padding-left: 1.1em;
  }

  section.overview .columns p,
  section.overview .columns li {
    text-align: justify;
    hyphens: manual;
  }

  section.overview .columns li { margin: 0; }
  section.overview .columns li + li { margin-top: 0.2em; }

  /* Variante para colunas com itens longos (slide Desenvolvimento) */
  section.overview.dense > h1 { margin-bottom: 0.2em; }
  section.overview.dense .columns ul {
    font-size: 0.76rem;
    line-height: 1.4;
  }
  section.overview.dense .columns li {
    text-align: left;
    hyphens: none;
  }
  section.overview.dense .columns li + li { margin-top: 0.4em; }

  section.architecture-c4 > h1 {
    position: absolute;
    top: 40px;
    left: 80px;
    margin: 0;
    font-size: 1.5rem;
  }

  section.architecture-c4 .diagram-projector { inset: 106px 48px 76px; }

  section.architecture-c4 .subgraph > rect {
    fill: rgba(255, 255, 255, 0.22);
    stroke: #9b83ba;
    stroke-dasharray: 6 4;
    rx: 8px;
    ry: 8px;
  }

  section.architecture-c4 .subgraph > rect + rect {
    fill: #e4d5f7;
    stroke: none;
  }

  section.architecture-c4 .node[data-id="RAFT"] rect {
    fill: transparent !important;
    stroke: none !important;
    filter: none !important;
  }

  section.architecture-c4 .node[data-shape="cylinder"] rect {
    stroke: none !important;
    filter: none !important;
    rx: 0;
    ry: 0;
  }

  section.architecture-c4 .node[data-shape="cylinder"] ellipse {
    fill: #ffffff;
    stroke: #bbaacc;
  }

  section.architecture-c4 .architecture-caption {
    position: absolute;
    bottom: 24px;
    left: 80px;
    right: 80px;
    margin: 0;
    text-align: center;
    font-size: 22px;
  }

  section.with-source footer {
    left: 80px;
    right: 80px;
    bottom: 24px;
    text-align: left;
    font-size: 17px;
  }

  section.with-source footer a { text-decoration: underline; }

  section.architecture-c4.with-source .diagram-projector {
    bottom: 104px;
  }

  section.architecture-c4.with-source .architecture-caption {
    bottom: 51px;
  }

  /* Figura do protocolo Raft em destaque (mesma da monografia) */
  section.raft-protocol > h1 {
    position: absolute;
    top: 36px;
    left: 80px;
    right: 80px;
    margin: 0;
    font-size: 1.45rem;
  }

  section.raft-protocol .diagram-projector { inset: 104px 80px 70px; }

  section.raft-protocol .raft-protocol-img {
    display: block;
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    background: #fff;
    padding: 14px;
    border: 3px solid var(--primary);
    border-radius: 16px;
    box-shadow: 0 10px 28px rgba(116, 10, 255, 0.22);
    box-sizing: border-box;
  }

  section.raft-consensus > h1 {
    position: absolute;
    top: 64px;
    left: 80px;
    margin: 0;
  }

  section.raft-consensus .raftscope-frame {
    position: absolute;
    top: 147px;
    left: 80px;
    width: 1120px;
    height: 428px;
    border: 0;
  }

  section.raft-consensus .raft-caption {
    position: absolute;
    bottom: 64px;
    left: 80px;
    right: 80px;
    margin: 0;
    font-size: 24px;
  }

  section.pagetree-zoom > h1 {
    position: absolute;
    top: 90px;
    left: 80px;
    margin: 0;
  }

  section.pagetree-zoom .diagram-projector {
    inset: 168px 48px 104px;
  }

  section.pagetree-zoom .diagram-caption {
    position: absolute;
    bottom: 48px;
    left: 80px;
    right: 80px;
    margin: 0;
    text-align: center;
    font-size: 0.9rem;
  }

  /* Um workspace por campus: mesmo diagrama em três colunas */
  section.workspace-campi > h1 {
    position: absolute;
    top: 48px;
    left: 80px;
    margin: 0;
  }

  section.workspace-campi .campi-columns {
    position: absolute;
    inset: 136px 48px 112px;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 28px;
  }

  section.workspace-campi .campi-columns > div { min-height: 0; }

  section.workspace-campi .diagram-projector {
    position: static;
    height: 100% !important;
  }

  section.workspace-campi .diagram-caption {
    position: absolute;
    bottom: 48px;
    left: 80px;
    right: 80px;
    margin: 0;
    text-align: center;
    font-size: 0.9rem;
  }

  /* Tabela de sistemas internos: título e texto compactos */
  section.systems-table > h1 { font-size: 1.55rem; margin-bottom: 0.5em; }
  section.systems-table table { font-size: 0.72rem; }
  section.systems-table th,
  section.systems-table td { padding: 0.45em 0.8em; }

  /* Citação em destaque na Justificativa */
  section.justificativa blockquote {
    margin: 1em 0 0;
    padding: 0.7em 1em;
    border-left: 6px solid var(--primary);
    border-radius: 0 12px 12px 0;
    background: rgba(255, 255, 255, 0.7);
    font-size: 0.95em;
    font-style: italic;
  }

  /* Paralelo com os vínculos do SIGAA */
  section.sigaa-parallel > h1 {
    position: absolute;
    top: 40px;
    left: 80px;
    right: 80px;
    margin: 0;
  }
  section.sigaa-parallel .sigaa-grid {
    position: absolute;
    inset: 130px 80px 80px;
    display: grid;
    grid-template-columns: 1.6fr 1fr;
    gap: 32px;
    align-items: center;
  }
  section.sigaa-parallel .shot { margin: 0; }
  section.sigaa-parallel .shot img {
    display: block;
    width: 100%;
    border: 3px solid var(--primary);
    border-radius: 12px;
    box-shadow: 0 10px 28px rgba(116, 10, 255, 0.22);
    background: #fff;
  }
  section.sigaa-parallel .shot figcaption {
    margin-top: 0.5em;
    font-size: 0.6rem;
    text-align: center;
  }
  section.sigaa-parallel .sigaa-side ul {
    margin: 1.2em 0 0;
    padding-left: 1.1em;
    font-size: 0.8rem;
    line-height: 1.5;
  }
  section.sigaa-parallel .sigaa-side li + li { margin-top: 0.5em; }

  section.references { font-size: 20px; }
  section.references h1 { font-size: 58px; }
  section.references header { font-size: 23.2px; }
  section.references p { margin: 0.65em 0; line-height: 1.45; }

  section.conclusions { font-size: 26px; }
  section.conclusions ul { line-height: 1.45; }
  section.conclusions h2 {
    font-size: 1.25rem;
    margin-top: 20px;
    margin-bottom: 12px;
  }
---

<!-- _header: Bacharelado em Ciência da Computação | Instituto Federal Catarinense Campus Blumenau -->
<!-- _class: cover -->

### **ATOM**: DESENVOLVIMENTO DE UMA ARQUITETURA DISTRIBUÍDA TOLERANTE A FALTAS COMO BASE DO DESENVOLVIMENTO DE SOFTWARE NA FÁBRICA DE SOFTWARE DO IFC CAMPUS BLUMENAU

<!-- _footer: <img class="ifc-logo" src="./ifc-logo.png" alt="Instituto Federal Catarinense — Campus Blumenau"><span>Helder Martins Dos Santos<br>Orientador: Dr. Hylson Vescovi Netto</span> -->

---

# Sumário

1. Introdução
2. Desenvolvimento
3. Considerações finais
4. Referências

<!-- Fonte: Slides___Cub_s.pdf, slide 2. -->

---

# Introdução

- **Contexto:** com a digitalização, os campi organizam e gerem suas informações em sistemas digitais, e a infraestrutura digital tornou-se essencial às atividades da instituição.
- **Problema:** a centralização cria pontos únicos de falha e dependência de conectividade. [2]
- **Desafio:** manter a integridade dos dados e a continuidade dos serviços em ambientes multicampi.
- **Proposta:** a arquitetura **ATOM**, com Raft e rqlite, aplicada ao **Cub's** como prova de conceito. [1, 5]

<!-- Fontes: Slides___Cub_s.pdf, slide 3; TCC/document/capitulos/cap_1.tex. A sigla da arquitetura foi padronizada para ATOM conforme solicitado. -->

---

# Objetivo geral

Desenvolver e investigar experimentalmente uma **arquitetura distribuída e multi-tenant**, fundamentada em **Raft e rqlite**, para examinar as condições de tolerância a faltas e continuidade no meio acadêmico.

A avaliação abrange **ensaios locais e verificações de acesso documentados**, com o Cub's como prova de conceito. A validação integrada multicampi permanece como etapa futura.

---

# Objetivos específicos

- Projetar a infraestrutura distribuída da **ATOM**, explicitando as condições de acesso e quórum.
- Modelar o isolamento lógico dos contextos por **workspace** sobre a base replicada.
- Entregar um **projeto de referência** com o Cub's como prova de conceito para adaptações futuras.
- Integrar fluxos de **gestão de tarefas e acesso à informação** ao artefato.

---

<!-- _class: justificativa -->

# Justificativa

- A dependência de um servidor central pode interromper as atividades de vários campi.
- Instituição ter poder de <mark>controle e autonomia de seus dados e infraestrutura</mark>. [6]
- A fragmentação das ferramentas de gestão dificulta a organização do trabalho na **Fábrica de Software**. [7]

> Para **Zhao et al. (2009)**, replicar os serviços é o caminho para que eles <mark>continuem disponíveis mesmo quando parte da infraestrutura falha</mark>. [9]

<!-- Fontes: Slides___Cub_s.pdf, slide 6; TCC/document/capitulos/cap_3.tex. -->

---

<!-- _class: overview dense -->

# Desenvolvimento

<div class="columns">
<div>

## Fundamentação

<ul>
  <li>Sis&shy;te&shy;mas dis&shy;tri&shy;bu&shy;í&shy;dos [4]</li>
  <li>Te&shy;o&shy;re&shy;ma CAP [2]</li>
  <li>Con&shy;sen&shy;so Raft [5]</li>
  <li>Edge Com&shy;pu&shy;ting [1]</li>
  <li>Qua&shy;li&shy;da&shy;de de software [3]</li>
</ul>

</div>
<div>

## Arquitetura ATOM

<ul>
  <li>Iso&shy;la&shy;men&shy;to de con&shy;tex&shy;tos por cam&shy;pi</li>
  <li>Re&shy;pli&shy;ca&shy;ção com rqlite</li>
  <li>PageTree (Ár&shy;vo&shy;re de Pá&shy;gi&shy;nas para múl&shy;ti&shy;plos pro&shy;je&shy;tos)</li>
  <li>Por&shy;ta&shy;bi&shy;li&shy;da&shy;de [6]</li>
</ul>

</div>
<div>

## Implementação

<ul>
  <li>Ex&shy;pe&shy;ri&shy;men&shy;tos e tes&shy;tes de fa&shy;lhas com va&shy;li&shy;da&shy;ção de quó&shy;rum</li>
  <li>Uso de VPSs Azure e Cloud&shy;flare Tun&shy;nel para va&shy;li&shy;da&shy;ção de dis&shy;tri&shy;bui&shy;ção ge&shy;o&shy;grá&shy;fi&shy;ca</li>
  <li>Pro&shy;va de con&shy;cei&shy;to/pro&shy;je&shy;to tem&shy;pla&shy;te da ar&shy;qui&shy;te&shy;tu&shy;ra dis&shy;tri&shy;bu&shy;í&shy;da</li>
  <li>Fer&shy;ra&shy;men&shy;ta de ges&shy;tão de pro&shy;je&shy;tos/ta&shy;re&shy;fas para a Fá&shy;bri&shy;ca de Soft&shy;ware</li>
</ul>

</div>
</div>

<!-- Fontes: Slides___Cub_s.pdf, slide 7; TCC/document/capitulos/cap_4.tex, cap_5.tex e cap_6.tex. -->

---

<!-- _class: diagram-full raft-consensus with-source -->

# Consenso Raft

<iframe class="raftscope-frame" src="./static/raftscope/index.html" title="RaftScope — simulação de eleição e replicação em cinco nós"></iframe>
<script src="./static/raftscope/slide.js"></script>

<p class="raft-caption">O líder replica entradas do log aos seguidores com <strong>AppendEntries</strong>. Com cinco nós votantes, pode confirmar uma entrada do termo atual após replicá-la em <mark>três nós, contando o líder</mark>.</p>

<!-- _footer: Diego Ongaro e John Ousterhout (2014) · [Artigo original, seções 5.3 e 5.4](https://raft.github.io/raft.pdf) · [RaftScope original](https://raft.github.io/raftscope/index.html) -->

---

<!-- _class: raft-math -->

# Definições

- **Cluster** é um conjunto de máquinas ligadas. No contexto da ATOM, são os nós que executam o rqlite e mantêm as réplicas do mesmo banco de dados.
- **Quórum** é a maioria dos nós votantes que precisa estar disponível para o Raft confirmar uma escrita. Um nó sozinho não consegue confirmá-la. [11]

---

<!-- _class: raft-math -->

# Nós vivos e maioria

<div class="math-columns">

<div>

## Nós que continuam ativos

**N** = total de nós votantes no cluster

**F** = nós que falharam

**N − F** = nós que continuam ativos

</div>

<div>

## Maioria necessária

Quórum exige mais da metade dos nós do cluster:

$$
N - F > \frac{N}{2}
$$

Os nós ativos também precisam se comunicar entre si.

</div>

</div>

<p class="math-ref">Fonte: [11]</p>

---

<!-- _class: raft-math -->

# Dimensionamento do cluster

<div class="math-main">

$$
N = 2F + 1
$$

</div>

<div class="math-columns">

<div>

## Nós necessários (F = 1)

$$
N = 2F + 1
$$
$$
N = 2(1) + 1
$$
$$
N = 3
$$

**Resumida:** N = 2(1) + 1 = 3

</div>

<div>

## Falhas suportadas (N = 3)

$$
3 = 2F + 1
$$
$$
3 - 1 = 2F
$$
$$
F = \frac{3 - 1}{2}
$$
$$
F = 1
$$

**Resumida:** F = (3 - 1) / 2 = 1

</div>

</div>

<p class="math-ref">Fonte: [11]</p>

<!--
- A condição de maioria é: depois das falhas, os nós vivos precisam ser mais da metade do total do cluster (N - F > N/2). O Raft requer que essa maioria esteja disponível e consiga se comunicar.
- Para tolerar F falhas, precisam sobreviver F + 1 nós. Somando os F que falham e os F + 1 que ficam, chegamos a N = 2F + 1. O +1 assegura que os sobreviventes formem maioria.
- Para encontrar F a partir de N, subtraímos 1 e dividimos por 2. Quando N é par, usamos o inteiro abaixo: F = floor((N - 1) / 2).
-->

---

<!-- _class: diagram-full architecture-c4 with-source -->

# Arquitetura distribuída do ATOM

<div class="diagram-projector"><img class="c4-shared" src="../assets/atom-c4-horizontal.png" alt="Arquitetura ATOM: usuário institucional, frontend, backend e rqlite por campus, acesso HTTPS e coordenação Raft entre os nós."></div>

<p class="architecture-caption">Se o nó acessado ficar indisponível, o usuário recorre a outro. Escritas exigem quórum no cluster.</p>

<!-- _footer: Elaborado pelo autor · Referenciais: [rqlite](https://philipotoole.com/replicating-sqlite-using-raft-consensus/) · [Raft](https://raft.github.io/raft.pdf) -->

<!-- Diagrama de contêineres simplificado conforme a referência fornecida. Os dois campi são um recorte do cluster; a ligação Raft indica o protocolo, sem representar um serviço central adicional. O acesso alternativo não pressupõe redirecionamento automático. -->

---

# Arquitetura do Artefato
## Contexto multi-tenant do ATOM

---

<!-- _class: diagram-full raft-protocol with-source -->

# Protocolo Raft

<div class="diagram-projector"><img class="raft-protocol-img" src="../monografia/document/figuras/raft-protocol.png" alt="Diagrama de sequência do Raft com três nós: no mandato 1 o líder envia AppendEntries (pulsação) aos seguidores; o nó 2 detecta a falha do líder por timeout, inicia o mandato 2 com RequestVote, recebe a maioria dos votos, torna-se líder e envia nova pulsação."></div>

<!-- _footer: Elaborado pelo autor (mesma figura da monografia) · Referencial: Diego Ongaro e John Ousterhout (2014) · [Raft](https://raft.github.io/raft.pdf) -->

---

# Modelo PageTree
## Conceitos

- **Página:** unidade estrutural comum para organizar projetos, tarefas e documentação.
- **Composição:** cada página pode conter blocos tipados e outras páginas.
- **Recursão:** uma página filha segue <mark>o mesmo modelo da página que a contém</mark>.
- **Contexto:** raiz e subpágina indicam posições na árvore; o conteúdo varia conforme os blocos e metadados.

<!-- Fontes: Slides___Cub_s.pdf, slide 10; TCC/document/capitulos/cap_6.tex, seção Descrição da ferramenta. -->

---

<!-- _class: diagram-full pagetree-zoom -->

# PageTree: recursão de páginas

```mermaid
flowchart TB
    P["Página"] -->|"0:N"| A["Página filha"]
    P -->|"0:N"| B["Página filha"]
    A -->|"0:N"| C["Página filha"]
    A -->|"0:N"| D["Página filha"]
    D -.-> E["…"]
```

<p class="diagram-caption">Cada página pode conter <mark>zero ou mais páginas</mark>, repetindo a mesma estrutura.</p>

<!-- Fontes: TCC/document/capitulos/cap_6.tex; modelo atual em cubs-backend/src/db/schemas/PageEdge.schema.ts. Zoom limitado à relação página–página. 0:N representa a quantidade de filhas por página; uma página pode ser uma folha. -->

---

<!-- _class: diagram-full -->

```mermaid
flowchart TB
    O["Proprietário"] -->|"1:N"| W["Workspace"]
    W --> R["Página de entrada"]
    R --> A["Página"]
    R --> B["Página"]
    R --> C["Página"]
    A --> D["Página filha"]
    A --> E["Página filha"]
    E --> F["Página filha"]
    F -.-> G["…"]
```

---

<!-- _class: diagram-full workspace-campi -->

# Um workspace por campus

<div class="campi-columns">
<div>

```mermaid
flowchart TB
    O["Proprietário"] -->|"1:N"| W["Workspace<br>Campus A"]
    W --> R["Página de entrada"]
    R --> A["Página"]
    R --> B["Página"]
    R --> C["Página"]
    A --> D["Página filha"]
    A --> E["Página filha"]
    E --> F["Página filha"]
    F -.-> G["…"]
```

</div>
<div>

```mermaid
flowchart TB
    O["Proprietário"] -->|"1:N"| W["Workspace<br>Campus B"]
    W --> R["Página de entrada"]
    R --> A["Página"]
    R --> B["Página"]
    R --> C["Página"]
    A --> D["Página filha"]
    A --> E["Página filha"]
    E --> F["Página filha"]
    F -.-> G["…"]
```

</div>
<div>

```mermaid
flowchart TB
    O["Proprietário"] -->|"1:N"| W["Workspace<br>Campus N"]
    W --> R["Página de entrada"]
    R --> A["Página"]
    R --> B["Página"]
    R --> C["Página"]
    A --> D["Página filha"]
    A --> E["Página filha"]
    E --> F["Página filha"]
    F -.-> G["…"]
```

</div>
</div>

<p class="diagram-caption">Cada campus é um <mark>workspace isolado</mark> na mesma base replicada.</p>

<!-- Exemplo: replica o diagrama multi-tenant do slide anterior, com um workspace por campus (Campus N representa os demais). -->

---

<!-- _class: sigaa-parallel with-source -->

# Paralelo: vínculos no SIGAA

<div class="sigaa-grid">
<figure class="shot">
  <img src="../assets/sigaa-selecao-vinculo.png" alt="Tela do SIGAA do IFC para escolher o vínculo: um vínculo discente ativo em Blumenau e outro inativo em Videira.">
  <figcaption>Seleção do vínculo para operar o sistema</figcaption>
</figure>
<div class="sigaa-side">
<figure class="shot">
  <img src="../assets/sigaa-contexto-campus.png" alt="Cabeçalho do SIGAA com o campus do vínculo em uso e o link Alterar vínculo.">
  <figcaption>Cabeçalho com o campus do vínculo em uso</figcaption>
</figure>
<ul>
  <li><strong>Vínculo</strong> &harr; <strong>workspace</strong> do campus</li>
  <li><strong>Alterar vínculo</strong> &harr; trocar o contexto de acesso</li>
</ul>
</div>
</div>

<!-- _footer: Fonte: capturas de tela do autor no SIGAA do IFC (2026) · Mesma figura da monografia -->

<!-- As capturas mostram o que a interface apresenta (identidade, vínculos, campus e estado). Não indicam como o SIGAA organiza ou armazena os dados internamente; o paralelo é apenas com a seleção de um contexto de acesso. -->

---

<!-- _class: with-source -->

# Segurança em camadas

**O stack atende aos mesmos objetivos de proteção com controles em camadas diferentes.**

| Controle | Bancos relacionais comuns | ATOM + rqlite |
| --- | --- | --- |
| **Privilégios** | MySQL e PostgreSQL aplicam `GRANT` e `REVOKE` por objeto. [13, 14] | rqlite limita operações da API (`query`, `execute`); o backend autoriza por workspace, página e ação. [10] |
| **Tráfego** | TLS protege as conexões entre componentes. | rqlite permite HTTPS na API e TLS entre nós; mTLS é opcional e precisa ser habilitado. [10] |

<!-- _footer: LGPD = Lei Geral de Proteção de Dados Pessoais (Lei 13.709/2018), art. 46: medidas de segurança da concepção à execução. [12] -->

<!-- Fontes: https://rqlite.io/docs/guides/security/; https://dev.mysql.com/doc/refman/8.4/en/grant.html; https://www.postgresql.org/docs/current/ddl-priv.html; Lei nº 13.709/2018, art. 46. MySQL/PostgreSQL têm privilégios nativos por objeto; rqlite usa permissões por operação da API, complementadas pela autorização contextual do backend ATOM. Não afirmar equivalência de granularidade nem conformidade automática com a LGPD. -->

---

<!-- _class: systems-table -->

# Exemplos de sistemas para adoção da ATOM (Dentro do Cub’s)

| Aplicação possível | Composição no Cub’s |
| --- | --- |
| **Reserva de salas e horários com professores** | Páginas de salas, docentes e horários; formulário multiusuário; aprovação com e-mail; calendário de reservas. |
| **Solicitações e tarefas internas** | Formulários multiusuário; fluxo e e-mail por processo; Kanban por estado e calendário por prazo. |
| **Kanban de Gestão de Desenvolvimento de Software** | Páginas de projetos e tarefas; quadro Kanban por estado; responsáveis e prazos; Gantt para o cronograma. |

<!-- Cenários de reserva são possibilidades de aplicação, não funcionalidades de reserva já implementadas. A monografia descreve páginas, propriedades, formulários e visualizações como base do artefato. Fluxos com e-mail podem ser configurados conforme cada sistema interno. -->

---

<!-- _class: conclusions -->

# Considerações Finais

- Arquitetura **ATOM** definida e **PageTree** formalizado e validado conceitualmente.
- Prova de conceito como modelo para futuros softwares pensados sob perspectiva multicampi.
- Cenários de teste e métricas de injeção de falhas mapeados. [8, 9]

## Próximas etapas

- Coletar, tabular e comparar os resultados em ambiente de produção cluster de Datacenters do IFC.
- Mitigar a viabilidade da **ATOM** em sistemas dos campi, como **SIRA**, **SIGAA** e **Moodle**.

<!-- Fonte: referência visual fornecida pelo autor para as considerações até o momento. SIRA, SIGAA e Moodle foram acrescentados por solicitação como estudo futuro de viabilidade; não se afirma integração já realizada nem substituição direta de seus bancos de dados. A validação conceitual do PageTree não equivale à conclusão dos experimentos de resiliência multicampi. -->

---

<!-- _class: references -->

# Referências I

[1] AHLSTRÖM, K. *Adapting SQLite to the Distributed Edge: A Comparative Study of Different Adaptations*. Aalto University, 2025.

[2] BREWER, E. A. *Towards robust distributed systems*. PODC, 2000. DOI: 10.1145/343477.343502.

[3] ISO25000. *ISO/IEC 25010*. Disponível em: https://iso25000.com/index.php/en/iso-25000-standards/iso-25010. Acesso registrado no TCC: 25 maio 2026.

[4] MAZIERO, C. A. *Sistemas Operacionais: Conceitos e Mecanismos*. Curitiba: DINF/UFPR, 2019.

---

<!-- _class: references -->

# Referências II

[5] ONGARO, D.; OUSTERHOUT, J. *In search of an understandable consensus algorithm*. USENIX ATC, p. 305–320, 2014. https://raft.github.io/raft.pdf.

[6] RÓŻAŃSKA, M.; KRITIKOS, K. *Good Bye Vendor Lock-in: Getting your Cloud Applications Multi-Cloud Ready!*. UCC Companion, 2019. DOI: 10.1145/3368235.3370267.

[7] SUTHERLAND, J. *Scrum: a arte de fazer o dobro do trabalho na metade do tempo*. São Paulo: LeYa, 2014.

[8] WILCOX, J. R. et al. *Verdi: A framework for implementing and verifying distributed systems*. PLDI, 2015.

[9] ZHAO, W. et al. *A lightweight fault tolerance framework for Web services*. ARES, 2009.

---

<!-- _class: references -->

# Referências III

[10] RQLITE. [*Security*](https://rqlite.io/docs/guides/security/). Documentação de TLS, autenticação e autorização.

[11] RQLITE. [*General guidelines*](https://rqlite.io/docs/clustering/general-guidelines/). Quórum e tolerância a falhas.

[12] BRASIL. [*Lei nº 13.709/2018 — Lei Geral de Proteção de Dados Pessoais*](https://www2.camara.leg.br/legin/fed/lei/2018/lei-13709-14-agosto-2018-787077-normaatualizada-pl.html). Art. 46. Texto atualizado, Câmara dos Deputados.

[13] MYSQL. [*GRANT Statement*](https://dev.mysql.com/doc/refman/8.4/en/grant.html). MySQL 8.4 Reference Manual.

[14] POSTGRESQL. [*Privileges*](https://www.postgresql.org/docs/current/ddl-priv.html). Documentação oficial.

[15] O’TOOLE, Philip. [*Replicating SQLite using Raft Consensus*](https://philipotoole.com/replicating-sqlite-using-raft-consensus/). 2014.

<!-- Fonte: TCC/document/pos_textual/referencias.bib e documentação consultada em 6 de novembro de 2026. Referências sem citação nos slides foram removidas e a numeração foi refeita. -->

---

<!-- _class: cover final-qr -->

### **ATOM**: DESENVOLVIMENTO DE UMA ARQUITETURA DISTRIBUÍDA TOLERANTE A FALTAS COMO BASE DO DESENVOLVIMENTO DE SOFTWARE NA FÁBRICA DE SOFTWARE DO IFC CAMPUS BLUMENAU

<div class="qr-row">
<figure>
  <img src="../assets/qr-ifc-blumenau.svg" alt="QR code para https://ifc-blumenau.cubsonline.com.br">
  <figcaption><strong>Blumenau</strong><span>ifc-blumenau.cubsonline.com.br</span></figcaption>
</figure>
<figure>
  <img src="../assets/qr-ifc-videira.svg" alt="QR code para https://ifc-videira.cubsonline.com.br">
  <figcaption><strong>Videira</strong><span>ifc-videira.cubsonline.com.br</span></figcaption>
</figure>
<figure>
  <img src="../assets/qr-ifc-riodosul.svg" alt="QR code para https://ifc-riodosul.cubsonline.com.br">
  <figcaption><strong>Rio do Sul</strong><span>ifc-riodosul.cubsonline.com.br</span></figcaption>
</figure>
</div>

<!-- _footer: <img class="ifc-logo" src="./ifc-logo.png" alt="Instituto Federal Catarinense — Campus Blumenau"><span>Helder Martins Dos Santos<br>Orientador: Dr. Hylson Vescovi Netto</span> -->

<!-- QR codes gerados por scripts/generate-qr.py (verificados por leitura de volta). Cada campus é um nó do cluster ATOM. -->
