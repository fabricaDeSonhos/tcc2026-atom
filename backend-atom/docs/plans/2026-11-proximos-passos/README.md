# Próximos passos do Cubs

Proposta de execução · 17 de novembro de 2026

A ordem combina alcance para os usuários, contribuição para a prévia freemium e esforço relativo. O esforço considera frontend, backend, permissões e operação. Os recortes abaixo são as primeiras entregas de cada frente.

| Prioridade | Frente | Utilidade | Esforço | Primeira entrega e motivo da posição |
| --- | --- | --- | --- | --- |
| 1 | [Busca no topo](busca-no-topo.md) | Muito alta | Baixo a médio | Abrir páginas, registros e views por nome, com escopo da tela e da workspace. Aproveita a barra existente e reduz a navegação diária. |
| 2 | [Database view Dashboard](dashboard-view.md) | Alta para acompanhamento | Alto | Configurar indicadores e gráficos comparativos da própria base, com interface minimalista. É a próxima entrega de produto depois da busca. |
| 3 | [BlobStorage para o freemium](blob-storage-freemium.md) | Muito alta para a prévia | Médio | Adotar storage privado com o logo como primeiro consumidor e validar limites de uso. É o marco de infraestrutura para abrir anexos no piloto. |
| 4 | [Lixeira inteligente](lixeira-inteligente.md) | Alta | Médio | Recuperar páginas e registros removidos pela UI. Aproveita a exclusão lógica e reduz o custo de erros durante o piloto. |
| 5 | [Mensageria](mensageria.md) | Alta para automações | Médio | Migrar um Flow para um contrato único de envio, usando e-mail, Inbox e alertas existentes. Abre caminho para novos canais sem bloquear o piloto. |
| 6 | [Empacotamento de templates](empacotamento-de-templates.md) | Alta para adoção e catálogo | Alto | Empacotar e instalar um kit internamente. O esforço cresce com o remapeamento de referências e a revisão do conteúdo que pode ir para a loja. |

## Marcos de execução

1. **Navegação e análise.** Entregar a busca e em seguida implementar o Dashboard com uma base por view.
2. **Prévia freemium.** Liberar anexos para a primeira turma quando uploads, quotas, recuperação e acesso entre workspaces estiverem validados. Entregar a restauração junto da prévia ou antes de ampliar a turma.
3. **Automação.** Migrar um Flow real para mensageria. A etapa de WhatsApp depende dos testes com a Meta, de um modelo aprovado e de orçamento próprio. O [plano de mensageria](mensageria.md#whatsapp-cloud-api--etapa-posterior) registra os parâmetros e os requisitos de operação.
4. **Catálogo reutilizável.** Instalar o mesmo template em duas workspaces com dados e permissões distintos. Depois, usar o serviço de empacotamento para a tela de criação, revisão e publicação na loja.

A busca e a lixeira compartilham a regra de visibilidade de páginas removidas. Dashboard e busca podem evoluir independentemente. Se os templates passarem a incluir dashboards ou anexos, acrescentar os remapeamentos no manifesto antes de aceitar esses recursos na loja.
