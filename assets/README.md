# Figuras compartilhadas

`atom-c4-horizontal.svg` é a fonte única do C4 horizontal. Para gerar a imagem:

```sh
npm ci
npm run build:c4
```

O resultado `atom-c4-horizontal.png` é referenciado **diretamente** pelo LaTeX
e pelo Markdown dos slides. Não redesenhe o C4 em um segundo bloco Mermaid.
A montagem do Pages copia esse mesmo PNG para `assets/` no site.

A disposição horizontal conserva o usuário, os dois grupos de campus, os
contêineres de frontend, backend e rqlite, os acessos HTTPS, as chamadas API,
o acesso SQL e a relação de consenso/replicação Raft da representação anterior.
O rótulo Raft identifica a comunicação entre réplicas; não é um serviço central.
Os papéis de líder e seguidor podem mudar. Os dois campi são um recorte da
topologia, enquanto o experimento de consenso usa três votantes.

As demais imagens e seus fontes `.mmd`/`.svg` foram recuperados dos materiais
autorais da monografia para permitir recompilar o repositório isoladamente.
Os dois processos BPM são fluxogramas conceituais, sem afirmar conformidade
com BPMN 2.0 ou equivalência completa à implementação.
