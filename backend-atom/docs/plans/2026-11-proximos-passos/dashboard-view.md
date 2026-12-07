# Database view Dashboard

## Primeira entrega

O `dashboard` usa os registros e propriedades da base aberta. A própria view guarda seus filtros e a configuração de cada widget. Quem pode editar a view adiciona, move, redimensiona e configura widgets. Leitores abrem o layout salvo e recebem resultados calculados para o conjunto de linhas que podem ler.

Na leitura, priorizar os dados e o título de cada widget, com superfícies discretas e respiro entre gráficos. Exibir alças e controles de configuração somente no modo de edição.

| Configuração | Primeira versão |
| --- | --- |
| Visualização | Indicador, barras e linha. Registros `[…]` mostram a lista paginada e `[0]` abre a primeira correspondência na ordem escolhida. |
| Métrica | Contar páginas ou valores preenchidos, soma, média, mediana, mínimo e máximo. O picker inclui propriedades comuns, Fórmula e Resumo (`extract_as`). |
| Agrupamento | Barras por propriedade de seleção e linha por propriedade de data. |
| Comparativo por widget | Período anterior com a mesma quantidade de dias, segmentos A/B com condições próprias, ou outra propriedade para métricas. |
| Layout | Espaços definidos por breakpoint no desktop/tablet e empilhamento no mobile. Controles no editor permitem reordenar sem arrastar. |

O comparativo de período usa a propriedade de data selecionada e o fuso salvo no Dashboard. O widget aplica as condições comuns aos dois lados. Indicadores exibem valor atual, referência, diferença absoluta e percentual quando a referência é diferente de zero. Uma contagem vazia vale zero. Agregações sem valores exibem **Sem dados**.

## Integração

1. **Layout.** Usar React Grid Layout v2 para posicionamento, drag e resize. Persistir `dashboard: { version: 1, widgets, layouts }` no snapshot da view via patch dedicado ao campo, com IDs estáveis e posições por breakpoint. Salvar após aplicar a edição, validando tamanho, limites, IDs duplicados e widgets ausentes no servidor. Usar edição com revisão do snapshot para evitar sobrescritas concorrentes. Manter a rolagem da página no mobile. [Demo do React Grid Layout](https://react-grid-layout.github.io/react-grid-layout/) · [API e integração](https://github.com/react-grid-layout/react-grid-layout)
2. **Gráficos.** Prototipar Recharts com contêiner responsivo, montagem sob demanda e cores do tema. Mapear séries para os tokens da organização, incluindo `--primary` e a escala `--brand-*`, e usar os tokens de texto, superfície e borda do sistema. Além da cor, diferenciar séries por legenda, estilo de traço ou rótulo. Exibir um resumo textual dos valores principais. [Recharts ResponsiveContainer](https://recharts.github.io/en-US/api/ResponsiveContainer/)
3. **Agregações.** `POST /api/v1/pages/:id/views/:viewId/dashboard/query` calcula os widgets da configuração salva, combinando filtros da view, conditions por widget e guardas de acesso. A consulta usa a base inteira em lotes e reutiliza a avaliação de Fórmula e Resumo. A view aceita até oito widgets e até 50 pontos por série. [Contrato das views do Cubs](../../INTEGRACAO.md)
4. **Compatibilidade.** Atualizar seletores desktop/mobile, parser e defaults, permissões de leitura/escrita da view e payload de atualização. Começar nas páginas autenticadas. Mostrar configuração a revisar se uma coluna do widget for removida ou mudar de tipo. Cruzar múltiplas bases em etapa posterior, com joins, permissões e custo de consulta definidos.

## Aceite

- Criar uma view, salvar posições e dois comparativos independentes e verificar o layout depois de recarregar, em claro, escuro e com marca da organização.
- Comparar os valores com dados esperados de uma base maior que uma página de resultados, com datas nos limites do período, referência zero e colunas nulas.
- Confirmar que dois leitores com acessos diferentes veem os totais correspondentes. Testar redimensionamento, ordem mobile, reordenação por teclado, edição concorrente e remoção da propriedade usada.

Na prévia de aparência, o seed prepara **Barbearia → Operação da Barbearia → Estoque → Dashboard** com três produtos fictícios. Os widgets mostram 27 unidades disponíveis, mediana 10, 72 entradas × 45 saídas e Pomada modeladora como prioridade de reposição.
