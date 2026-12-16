# V16.3 — Web Push: integração em etapas

Status: fundação de transporte e service worker em homologação. Não implantar este módulo como funcionalidade completa.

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

## Próximos passos
1. Implementar cadastro, consulta e revogação de inscrições com testes de acesso e limites, incluindo a remoção de inscrição inválida/expirada.
2. Criar mecanismo de fila ou cursor monotônico baseado em eventos de entrada/saída realmente confirmados (não na revisão geral). Desduplicar envios e evitar avisos históricos ao ativar.
3. Configurar rotina de entrega com lote limitado, expiração, retry controlado e rechecagem de perfil. Isolar falhas do push das gravações do estoque e dos backups. Não registrar endpoint ou chaves em logs.
4. Adicionar controles de opt-in na interface, preservar comportamento offline atual e testar logout/troca de conta.
5. Implantar schema adicional de forma não destrutiva, configurar secrets, validar em homologação, testar Android/Windows/iOS compatíveis e só depois habilitar produção.

## Referências
- https://www.rfc-editor.org/rfc/rfc8292.html
- https://www.rfc-editor.org/info/rfc8030/
- https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe
- https://developers.cloudflare.com/workers/runtime-apis/web-crypto/
