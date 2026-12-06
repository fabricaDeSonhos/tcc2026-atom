# ATOM — TCC 2026

Trabalho de Conclusão de Curso de **Helder Martins dos Santos**, Bacharelado em
Ciência da Computação, Instituto Federal Catarinense — Campus Blumenau.
Orientação: **Prof. Dr. Hylson Vescovi Netto**.

Arquitetura distribuída tolerante a faltas para serviços institucionais em
múltiplos campi, com rqlite e consenso Raft. O software Cub's acompanha a
proposta como prova de conceito.

## Materiais publicados

Site: **https://fabricadesonhos.github.io/tcc2026-atom/**

| Recurso | Endereço |
| --- | --- |
| Apresentação HTML e simulação RaftScope | [Slides](https://fabricadesonhos.github.io/tcc2026-atom/slides/) |
| Monografia no visualizador PDF do navegador | [Monografia](https://fabricadesonhos.github.io/tcc2026-atom/monografia/) |
| Arquivo PDF direto | [monografia.pdf](https://fabricadesonhos.github.io/tcc2026-atom/monografia/monografia.pdf) |
| Pacote publicado no npm | [@cubs/rqlite-client](https://www.npmjs.com/package/@cubs/rqlite-client) |

```sh
npm install @cubs/rqlite-client
```

## Organização

| Pasta | Conteúdo |
| --- | --- |
| `frontend-atom/` | Código do frontend React/TypeScript |
| `backend-atom/` | Código da API Node.js/TypeScript e implantação |
| `rqlite-client/` | Fontes do cliente publicado como `@cubs/rqlite-client` |
| `monografia/` | PDF e fontes LaTeX da monografia |
| `slides/` | Markdown, HTML gerado, fontes e simulação RaftScope |
| `site/` | Página inicial e atalhos de navegação |
| `scripts/build-pages.mjs` | Montagem do site estático por lista explícita |

As pastas `frontend-atom/` e `backend-atom/` são os nomes dos componentes neste
repositório. Os nomes internos dos pacotes e os arquivos da aplicação foram
preservados. Consulte os respectivos READMEs para executar os serviços.

Os fontes foram copiados dos projetos locais, sem dependências instaladas,
históricos Git, credenciais locais ou builds das aplicações. `ORIGENS.json`
registra os commits de origem. A monografia inclui a revisão de trabalho atual
e seu PDF compilado; seu histórico local não foi importado.

## GitHub Pages e rotas

O Pages hospeda apenas arquivos estáticos. Não executa PHP, Node.js ou regras
de `.htaccess`. Os endereços são definidos pela estrutura de diretórios:

- `/tcc2026-atom/` abre `index.html`.
- `/tcc2026-atom/slides/` abre a apresentação HTML.
- `/tcc2026-atom/monografia/` redireciona para o PDF, que abre no navegador
  conforme as preferências do visitante.
- `/tcc2026-atom/rqlite-client/` redireciona para a página do pacote no npm.

O prefixo `/tcc2026-atom/` é necessário por se tratar de um Pages de projeto.
O GitHub normaliza endereços de diretórios sem a barra final.

A workflow `.github/workflows/pages.yml` monta `_site/` e publica **somente**
essa pasta. Os códigos de frontend, backend, cliente e LaTeX continuam
consultáveis no repositório, mas não são enviados ao site. Alterar apenas
frontend ou backend não dispara uma publicação do Pages.

### Ativação inicial

Um proprietário ou administrador deve abrir **Settings → Pages → Build and
deployment → Source** e selecionar **GitHub Actions**. Depois, executar
**Actions → Publicar materiais do ATOM → Run workflow** na branch `main`.
Os próximos envios de materiais para `main` publicam automaticamente.

Selecionar a opção deve ser feito **neste repositório**, por uma conta que possa
gerenciar Pages. As permissões `pages: write` e `id-token: write` da workflow
servem à publicação, mas o `GITHUB_TOKEN` padrão não ativa um site inexistente.
A workflow confere essa condição e escreve o endereço de configuração no resumo
da execução, antes de tentar o deploy.

Como alternativa à ativação manual, um administrador pode fornecer um token
próprio no secret `PAGES_ENABLEMENT_TOKEN`, restrito a este repositório e com
as permissões necessárias para ativar Pages. A action usa `enablement: true`
somente quando esse secret existe. Não coloque o token no YAML nem nos fontes.
Depois da ativação inicial, o secret pode ser removido e as publicações usam o
token padrão da workflow. Consulte as [permissões exigidas pela action](https://github.com/actions/configure-pages/blob/v5/action.yml).

### Preparação local

Com Node.js 24 ou mais recente, sem instalar dependências na raiz:

```sh
npm run build:pages
```

Sirva `_site/` com um servidor estático para conferir a página inicial, os
slides, a simulação e o PDF. Por exemplo, com Python instalado:

```sh
npm run preview
```

Abra http://localhost:4173/.

### Atualizar os slides

```sh
npm ci --prefix slides
npm run build:slides
npm run build:pages
```

O HTML gerado `slides/slides.html` é versionado para que a publicação do Pages
não dependa de compilar a apresentação.

### Atualizar a monografia

Compile `monografia/document/main.tex` com pdfLaTeX, Biber e mais duas passagens
de pdfLaTeX. Copie o PDF resultante para `monografia/monografia.pdf` e execute
`npm run build:pages`. Arquivos auxiliares da compilação ficam em `build/`
ou `out/`, fora do versionamento.

A forma recomendada usa Docker, com a imagem fixa `texlive/texlive:TL2025-historic`,
para que Linux, Windows e macOS compilem com a mesma versão do TeX Live
(o primeiro uso baixa cerca de 2,6 GB):

```sh
npm run build:monografia:docker
npm run build:pages
```

Com pdfLaTeX e Biber instalados localmente no PATH, também é possível usar
`npm run build:monografia`. A variável `TEXLIVE_IMAGE` permite trocar a imagem
do modo Docker; altere-a apenas de propósito e confira o PDF gerado.

O C4 usa a mesma imagem em `assets/atom-c4-horizontal.png` nos slides e na
monografia. Para alterar seu fonte SVG e regenerar a imagem, execute `npm ci`
e `npm run build:c4`. Consulte o diagnóstico e a conferência final em `revisao/`.

### Licenças

O cliente rqlite tem licença MIT em `rqlite-client/LICENSE`. As dependências
da simulação mantêm suas licenças em `slides/static/raftscope/`, e a fonte Noto
Sans mantém a licença em `slides/OFL.txt`.
