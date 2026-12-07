# Empacotamento de sistemas como templates

## Primeira entrega

Criar um serviço de backend para selecionar uma ou mais páginas raiz de um sistema, fechar a árvore e suas dependências, gerar um pacote versionado e instalá-lo em uma página ou workspace de destino. Começar com comando interno e um kit real da `demo-templates`. Os scripts `kit.mts`, `catalogo.mts` e `operacoes.mts` demonstram a criação de páginas, views, colunas, relações e flows. Usá-los como casos para validar o serviço. O modelo padrão de página da base continua a atender a criação de registros individuais.

## Fluxo no backend

1. **Selecionar e inspecionar.** Receber raízes, opções de inclusão de dados de exemplo e contexto autenticado. Conferir autorização de leitura/exportação em cada item e descobrir dependências em documentos, views, colunas, opções, valores, relações e fórmulas. Deduplicar quando as raízes se sobrepuserem. Oferecer dry run com a árvore, contagens e referências com ação necessária, sem expor informações de páginas inacessíveis.
2. **Empacotar.** Gerar um manifesto com `schemaVersion`, metadados da versão, raízes e recursos tipados por IDs locais ao pacote. O padrão é levar estrutura, blocos revisados, views suportadas, propriedades, opções, filtros, fórmulas e relações internas. Dados de exemplo entram por seleção explícita e revisão. Excluir credenciais, destinatários reais, IDs de usuários, compartilhamentos, sessões, histórico, comentários, notificações e publicações. Anexos e outros recursos sem suporte geram aviso ou bloqueiam a publicação quando forem necessários. Recursos dependentes de terceiros podem virar parâmetros de instalação quando houver suporte com validação.
3. **Remapear e instalar.** Validar o manifesto e a permissão de criar no destino. Gerar novos ULIDs e mapear páginas, arestas, views, colunas, opções e blocos antes de escrever vínculos. Reescrever relações, fórmulas, filtros, referências de blocos e aliases conforme seus contratos. Detectar referências externas obrigatórias e pedir vínculo autorizado no destino ou interromper a validação. Instalar atomicamente no MVP, com tamanho máximo para o pacote, chave de idempotência e resultado com novas raízes. Manter flows e publicações desativados até configuração e ativação no destino.
4. **Versionar para a loja.** Salvar a versão validada como rascunho imutável e apontar a ficha do catálogo para uma versão publicada. Uma nova edição cria nova versão. A tela posterior usa os mesmos serviços para selecionar páginas, revisar estrutura, simular instalação, publicar e instalar. Definir quem pode submeter, revisar e publicar na loja. Guardar versão e origem da instalação sem acoplar a cópia ao sistema original.

## Aceite

- Empacotar um kit com duas bases ligadas, propriedades, uma fórmula e uma view com filtros. Instalar em duas workspaces com IDs novos, relações e filtros funcionais e valores de exemplo somente quando selecionados.
- Conferir que páginas sem acesso, dados reais e segredos ficam fora do pacote. Uma dependência obrigatória sem resolução bloqueia a prévia de instalação com indicação de onde ajustar.
- Uma falha no meio da gravação deixa o destino consistente. Repetir a mesma requisição retorna a instalação existente. Atualizar o template cria uma nova versão publicável e instalações anteriores preservam a versão que receberam.
