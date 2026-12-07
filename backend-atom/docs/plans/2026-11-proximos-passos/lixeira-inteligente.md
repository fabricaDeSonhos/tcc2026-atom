# Lixeira inteligente

## Primeira entrega

Criar uma lixeira por workspace para páginas e registros removidos, com quem removeu, data, local original quando autorizado, efeito sobre descendentes e ação de restaurar. Dar acesso de restauração ao autor da remoção enquanto mantiver as permissões exigidas no destino, e aos administradores autorizados no escopo. A API registra o autor pela sessão e controla listagem, destino e restauração.

O backend já marca `deleted_at`, inclusive em remoções em lote do Grid. Aproveitar a exclusão lógica e registrar o destino original e a operação que removeu cada item. Tratar registros legados com metadados de remoção desconhecidos e manter a restauração disponível quando o vínculo original e as permissões puderem ser validados. Começar com retenção proposta de 30 dias para novas remoções, exibindo a data limite. Ativar expurgo automático somente após ensaiar o job com contagens e validar recuperação para a coorte nova. Registros legados precisam de uma política de retenção explícita antes de entrar nesse job.

## Regras de recuperação

1. **Remoção.** Gravar o tombstone e os metadados da operação na mesma transação. Consolidar os caminhos de remoção individual e em lote. Preservar os vínculos necessários à restauração e invalidar as consultas de páginas, busca e views após o commit. Aplicar a política de ramo em todas as superfícies, incluindo leitura direta e publicações de páginas/formulários. O MVP oculta descendentes de um pai removido enquanto o ramo estiver na lixeira.
2. **Restauração no local.** Revalidar o pai, o escopo e as permissões no momento da escrita. Restaurar a página ou o registro com a sua estrutura e anexos. Restaurar com o pai os descendentes ocultados pela mesma operação ou apenas pela remoção do ancestral. Exclusões independentes continuam registradas. Em conflito de slug, gerar um slug livre e informar o novo caminho. Links públicos e automações que tiverem sido desativados pela remoção exigem reativação explícita.
3. **Pai indisponível.** Oferecer restaurar o ancestral ou escolher outro pai autorizado na mesma workspace para páginas comuns, preservando a árvore e impedindo ciclos. Para registros, a primeira entrega exige recuperar o pai original, porque as propriedades e relações dependem da base. Exibir o motivo e as ações disponíveis na lixeira.
4. **Expurgo.** Fazer dry run com contagens e então expurgar em lotes pequenos, com auditoria e tarefa idempotente. Bloquear corrida entre expurgo e restauração na transação. Reconciliar anexos com o [plano de storage](blob-storage-freemium.md), mantendo objetos enquanto houver referência ativa ou recuperável. Especificar o comportamento de relações que apontam para itens removidos e preservar as referências recuperáveis até a expurgação.

## Aceite

- Remover e restaurar uma página com subpáginas e um registro com valores e anexos. Uma subpágina removida independentemente permanece na lixeira após a recuperação do pai.
- Verificar conflito de nome, pai indisponível, remoção em lote, registros legados, perda de permissão e acesso por link compartilhado, inclusive publicação de página ou formulário.
- Simular restauração e expurgo simultâneos. Obter um resultado consistente, com uma operação vencedora e os blobs ainda necessários preservados.
