# Mensageria para Flows, Inbox e alertas

## Primeira entrega

Padronizar o envio no backend por `messaging.send(request)`. A ação da Flow escolhe o canal, resolve destinatários e macros e pede o envio. O serviço valida o contrato, aplica a política do canal e decide onde registrar a entrega. Usar Strategy para selecionar a implementação por canal. Migrar uma Flow com e-mail e alerta e um lembrete com Inbox, aproveitando a fila e o worker existentes. A integração externa com WhatsApp entra em etapa posterior.

## Contrato e operação

Cada pedido leva origem (`flowRunId`, regra de lembrete ou outro evento), `workspaceId`, recurso opcional, destinatário, payload do canal e chave de idempotência por evento, ação, canal e destinatário. Usar união discriminada para validar de acordo com o canal e envelopes persistidos com versão. Os emissores recebem o contexto do backend autenticado e as permissões são conferidas na origem e na execução quando aplicável.

| Canal | Entrada específica | Estratégia |
| --- | --- | --- |
| `email` | E-mail do destinatário, assunto, conteúdo HTML/texto ou modelo, anexos autorizados quando aplicável | Fila `notification_deliveries` e adaptador SMTP atual. |
| `inbox` | `userId`, tipo de notificação, dados de apresentação e referência ao recurso quando houver | Persistir em `notifications` com categoria `inbox`. |
| `alert` | `userId`, tipo de alerta, dados de apresentação e referência ao recurso quando houver | Persistir em `notifications` com categoria `alerts`. Compartilha o repositório do Inbox. |
| `whatsapp` | Destino normalizado, referência da conexão, nome, idioma e variáveis do template aprovado | Fila de entregas e Strategy para a Cloud API, na etapa posterior. |

O contrato de uma estratégia é `Sender<K>.send(request: SendRequest<K>): Promise<SendResult>`. O resultado do serviço indica registro interno, enfileiramento ou rejeição com motivo. O estado de entrega externa evolui a partir da confirmação do adaptador e dos eventos do provedor. Para Inbox e alerta, guardar o estado de leitura no registro interno.

1. Reusar [`notification-repository`](../../../src/repositories/notification-repository.ts) e [`notification-worker`](../../../src/services/notifications/notification-worker.ts). Preservar os formatos SMTP antigos na leitura da fila e as notificações já existentes. Nos Flows e formulários, enfileirar entregas ou inserir Inbox/alerta na mesma transação da ação que as originou. O worker faz I/O externo depois do commit, com claim atômico, retentativa com backoff e limite de tentativas.
2. Usar deduplicação no banco para várias instâncias e registrar falhas por canal. Distinguir `pending`, `accepted`, `delivered` quando disponível, `failed` e `unknown` para aceitação incerta. Após timeout ambíguo, conciliar antes de reenviar quando o provedor permitir. SMTP pode repetir após queda entre o envio e a gravação local. Sanitizar logs, preservando IDs, latência, categoria e códigos de erro operacionais.
3. Validar que falha de e-mail preserva o registro de Inbox/alerta, que repetir a mesma execução não cria novos registros e que dois workers não assumem a mesma tentativa. Um canal desabilitado precisa produzir um resultado explícito. Cada canal aplica suas regras de destinatário e preferência.

## WhatsApp Cloud API — etapa posterior

### Configuração para enviar de verdade

| Parâmetro | Origem e uso |
| --- | --- |
| Meta App e portfólio empresarial | Criar o app com o caso de uso WhatsApp e conectar os ativos no painel da Meta. Começar com número e destinatário de teste e depois registrar/verificar o número comercial do piloto. |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número remetente registrado na Meta, usado no caminho do POST. |
| `WHATSAPP_MESSAGING_ACCOUNT_ID` | ID da conta de mensageria (`waba_id` na API), usado para templates, faturamento e webhooks. |
| `WHATSAPP_ACCESS_TOKEN` e `WHATSAPP_GRAPH_API_VERSION` | Token de usuário de sistema com `whatsapp_business_messaging` para enviar e acesso ao ativo. Para administrar templates e contas, verificar também `whatsapp_business_management` e `business_management` conforme a operação. Fixar uma versão suportada da Graph API na configuração e guardar o token em secret do servidor. |
| Número do destinatário e opt-in | Armazenar o telefone no formato internacional E.164, com origem, escopo e data do opt-in e registro de revogação. Revalidar no momento do envio e honrar opt-out. |
| Template aprovado | Nome, idioma, componentes e parâmetros com a forma aprovada pela Meta. Para o piloto, usar um caso transacional, como atualizar o status de uma solicitação, e solicitar a categoria Utility. |
| `WHATSAPP_APP_SECRET` e `WHATSAPP_WEBHOOK_VERIFY_TOKEN` | Validar o desafio do webhook HTTPS com o verify token e a assinatura `X-Hub-Signature-256` com o app secret e o corpo original. Inscrever a conta no campo `messages`. |
| Pagamento e limite do piloto | Configurar faturamento na conta da Meta. Medir eventos cobrados e limitar volume por organização e no total antes de enviar. |

[Configuração da Cloud API](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started/) · [Política de mensagens e opt-in](https://whatsappbusiness.com/policy/) · [Verificação de webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/) · [Templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview/)

Enviar `POST https://graph.facebook.com/{version}/{phone_number_id}/messages` com `Authorization: Bearer <token>` e `Content-Type: application/json`. Exemplo com um parâmetro posicional no corpo de um template hipotético aprovado em `pt_BR`. [Payload de template da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview/#positional-parameters)

```json
{
  "messaging_product": "whatsapp",
  "recipient_type": "individual",
  "to": "+5511999999999",
  "type": "template",
  "template": {
    "name": "atualizacao_de_solicitacao",
    "language": { "code": "pt_BR" },
    "components": [
      { "type": "body", "parameters": [{ "type": "text", "text": "REQ-104" }] }
    ]
  }
}
```

Registrar `messages[0].id` (`wamid`) ao aceitar o envio e processar webhooks de envio, entrega, leitura e falha com deduplicação e tratamento de ordem. Fora da janela de atendimento de 24 horas, usar template aprovado. Texto livre (`type: "text"`, `text.body`) cabe na janela aberta por interação elegível do destinatário. [Janela de atendimento](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages/#customer-service-windows) · [Status de entrega](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status/)

### A API é cobrada?

**Sim.** A cobrança da Meta incide sobre as mensagens entregues elegíveis, conforme categoria e mercado do telefone destinatário. Para o piloto, orçar cada entrega transacional proativa como Utility na tabela do Brasil (`+55`) e na moeda da conta (BRL ou outra configurada). A documentação técnica vigente em 17 de novembro de 2026 informa que, desde 1º de outubro, Utility voltou a ser cobrada também dentro da janela de atendimento. A franquia mensal dos primeiros 1.000 envios entregues por número comercial é da categoria Service. A Meta também documenta uma janela gratuita de entrada para casos específicos, como conversa iniciada por anúncio qualificado. [Tarifas e categorias da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/) · [Atualização de outubro de 2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/#effective-october-1-2026)

Para projetar o custo, multiplicar o volume mensal estimado de entregas cobradas pela tarifa da categoria. Somar eventuais taxas de um intermediário se a integração usar um. Usar `pricing` dos webhooks e o faturamento da Meta para conferir o piloto e fixar o teto antes de habilitar envios para usuários. [Tabelas oficiais por moeda](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/#rate-cards-and-volume-tiers)

Começar com um número comercial do Cubs para mensagens de um único caso de uso e uma lista de destinatários com opt-in. Se organizações precisarem enviar em nome próprio, tratar isso como uma etapa de produto com Embedded Signup, credenciais limitadas por organização, webhook associado à conta correta e faturamento definido por conta. [Onboarding de organizações pela Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/overview/)
