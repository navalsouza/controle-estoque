# V16.3 — Web Push: integração em etapas

Status: cadastro, interface e rotina de entrega implementados em ramificação isolada. Testes da entrega e dos provedores reais ainda necessários. Não habilitar produção antes das verificações.

## Contrato de segurança
- Consentimento por dispositivo mediante ação explícita; nunca solicitar permissão automaticamente.
- Inscrição autenticada vinculada ao administrador ativo. Na primeira fase, somente administradores.
- Chave pública VAPID fornecida por consulta autenticada; chave privada e contato operacional configurados em secrets/variáveis do Worker, nunca no GitHub, Pages, backups de estoque ou logs.
- Endpoint da inscrição tratado como credencial privada. Restringir HTTPS, host e formato por provedor; proibir redirecionamentos. Não aceitar URL livre em operações de envio.
- Mensagens genéricas sem payload, sem nome, produto, quantidade, custo ou identificação pessoal; abrir apenas rota local fixa e exigir login para consultar.
- Armazenamento de inscrições em tabela própria, sem reescrever stock_state, usuários, fotos ou histórico. Limite de inscrições por conta; não transferir inscrições entre contas.
- Revogar inscrição neste dispositivo ao sair explicitamente, e disponibilizar botão de desativação e revogação de outros dispositivos. Expiração limitada e revalidação de autorização antes de cada envio. A falha de revogação deve ser sinalizada; nunca afirmar revogação não confirmada.
- Não usar push em substituição ao backup nem confundir aceitação HTTP com entrega ao dispositivo.
- Testar provedores reais somente após autorização e em dispositivo inscrito. Compatibilidade de mensagens sem payload deve ser confirmada; se necessário, implementar criptografia RFC 8291 antes da ativação desse provedor.

## Entrega e implantação
- Cursor individual baseado nos eventos persistidos de entrada e saída; mudança cadastral, consulta, replay e histórico anterior à autorização não geram avisos.
- Cron separado de cinco minutos (`*/5 * * * *`); manter o cron de backup original (`0 * * * *`). Máximo de cinco dispositivos processados por execução, com seleção por último processamento. Avisos agrupados por intervalo, não instantâneos.
- A reivindicação do cursor é atômica e antecede o envio. A tentativa é no máximo uma por intervalo de eventos. Falhas de rede/HTTP não são repetidas; avisos podem ser perdidos, mas o histórico continua intacto. Não há garantia de entrega. Um aviso já em trânsito não pode ser recolhido pela revogação.
- `server/push-schema.sql` é migração aditiva ainda não aplicada. Confirmar ausência de tabela anterior antes de aplicar; CREATE IF NOT EXISTS não adiciona colunas a tabelas antigas.
- Manter `ENABLE_PRODUCTION_PUSH_REGISTRATION` e `ENABLE_PRODUCTION_PUSH_DELIVERY` desativadas inicialmente. Configurar `PUSH_VAPID_PUBLIC_KEY`, secret `PUSH_VAPID_PRIVATE_JWK` e `PUSH_VAPID_SUBJECT` em ambiente isolado. Não registrar segredos.
- `PUSH_DELIVERY_GENERATION`: identificador não secreto de 8–64 caracteres (letras, números, hífen, sublinhado). Trocar a cada ativação, restauração do estoque ou rotação de chaves para estabelecer novo ponto inicial sem avisos históricos. Primeira execução de cada dispositivo em nova geração somente estabelece baseline.
- Primeiro habilitar cadastro, validar autorização e revogação, depois entrega em ambiente de teste. Não reutilizar credenciais/inscrições reais. Verificar suporte do provedor a mensagem sem payload. Só habilitar produção após testes reais autorizados; não criar movimentações fictícias no estoque real.
- Inscrições expiradas não recebem avisos e podem ser revogadas na interface; respostas 404/410 removem inscrições inválidas. Nenhum endpoint consta no backup de estoque. Dispositivos podem precisar de novo opt-in após recuperação.

## Referências
- https://www.rfc-editor.org/rfc/rfc8292.html
- https://www.rfc-editor.org/info/rfc8030/
- https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
