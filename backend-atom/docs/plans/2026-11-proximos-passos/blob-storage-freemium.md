# BlobStorage para produção e prévia freemium

## Primeira entrega

Adicionar um driver S3 compatível ao [`BlobStorage`](../../../src/services/storage/blob-storage.ts), que já oferece `put`, `get` e `delete` e usa disco local. Validar com o logo da organização, consumidor atual, preservando a URL e a autorização controladas pela API. Usar buckets privados Cloudflare R2 Standard separados por ambiente e credenciais de acesso limitadas a cada bucket. O disco local continua como driver de desenvolvimento.

Para a primeira turma freemium, liberar anexos pequenos em um ponto do produto depois de validar o driver com os logos. Sugestão inicial de 50 workspaces, 100 MB por workspace e 10 MB por arquivo, com teto global de 5 GB para anexos do piloto. São limites configuráveis propostos. Contabilizar blobs prontos, itens na lixeira e reservas de uploads pendentes. Manter margem para logos, cópias temporárias e uso compartilhado na conta.

## Custo do piloto

Em 17 de novembro de 2026, o R2 Standard inclui 10 GB-mês, 1 milhão de operações classe A e 10 milhões classe B por mês. O excedente custa US$ 0,015 por GB-mês, US$ 4,50 por milhão classe A e US$ 0,36 por milhão classe B. O egress direto do R2 para a internet é gratuito. Os limites de franquia são de faturamento, com arredondamento da Cloudflare, e o serviço pede uma assinatura R2. [Preços do R2](https://developers.cloudflare.com/r2/pricing/) · [Ativação](https://developers.cloudflare.com/r2/get-started/)

Exemplo de dimensionamento para a turma acima, com 5 GB-mês armazenados, 10 mil operações A e 100 mil B na conta durante um mês. O R2 fica dentro da franquia se houver saldo considerando o restante da conta. Medir PUT, HEAD e GET, acompanhar bytes do bucket e pausar novas inscrições ou uploads quando o orçamento de uso chegar ao limite configurado. A quota do app deve incluir o custo de arquivos pendentes e órfãos até a limpeza.

## Fluxo de arquivos

1. **Upload inicial pela API.** O backend valida permissão no recurso, tipo real de arquivo, tamanho e quota. Reservar bytes atomicamente no banco, gerar chave por escopo com ID opaco, transmitir com limite de tamanho e gravar estado `pending` → `ready`. Apresentar todo arquivo como download por padrão, com tipos de imagem reconhecidos para preview. Adotar streaming para anexos conforme o contrato evoluir, mantendo buffers somente nos consumidores pequenos existentes. Repetições do mesmo upload usam o mesmo identificador de operação.
2. **Download.** Autorizar com base no vínculo do arquivo ao recurso. Usar resposta da API quando for necessário negar imediatamente após mudanças de acesso. Para anexos elegíveis a acesso temporário, redirecionar para GET pré-assinado de curta duração, como 60 segundos. A URL vale para quem a possuir até expirar. [URLs pré-assinadas no R2](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
3. **Reconciliação e remoção.** Limpar reservas expiradas e objetos pendentes por tarefa idempotente. Só excluir o objeto após a última referência ativa ou recuperável sair, com confirmação do banco antes da deleção física e retentativa em caso de falha. Usar política de ciclo de vida para prefixos exclusivamente temporários. [Ciclo de vida de objetos](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
4. **Upload direto quando o tráfego justificar.** Reservar quota, usar chave temporária e assinar PUT curto com restrições aplicáveis. Na confirmação, verificar tamanho, tipo/conteúdo e propriedade antes de promover o blob a uma chave final que o cliente não pode sobrescrever. Até confirmar, ele fica indisponível para leitura normal. Definir CORS do bucket para as origens do app e medir o custo de HEAD e de cópias. [URLs pré-assinadas no R2](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)

## Migração e aceite

- Inventariar referências a logos e copiar os blobs existentes para o R2 com as mesmas chaves. Comparar contagem e integridade. Durante o corte, pausar brevemente a escrita de logos para copiar o delta final e trocar o driver. Validar leitura, criação, troca e remoção pelo mesmo endpoint. Manter cópia ou procedimento de recópia para rollback, incluindo objetos escritos após o corte.
- Simular falta de permissão, armazenamento cheio, duas reservas concorrentes, falha entre gravação do objeto e confirmação no banco, restauração de item da lixeira e falha do provedor durante a expurgação. Verificar métricas de uso, capacidade de recuperar arquivos com os metadados do banco e reversão do driver antes de abrir o piloto.
