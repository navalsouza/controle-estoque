# Autorização do Estoque — API de preparação

**Não implantada.** O piloto administrativo continua em modo conferência e não deve ser distribuído aos funcionários. O build Pages não inclui a pasta server. A API proposta é um Worker separado, desligado por padrão.

## Componentes
- google-identity.js verifica token de identidade Google (RS256, chaves públicas Google, emissor, audiência, validade, identificador e e-mail verificado). Não aceita token de acesso ao Drive como identificação.
- policy.js aplica cadastro ativo e permissões no servidor; compras implica estoque. Nome, papel e finalidade fornecidos pelo cliente não autorizam operações.
- service.js filtra produtos, histórico e reembolsos, reserva backup completo ao administrador e aplica entradas/retiradas FIFO. Compra em lote é aplicada integralmente antes da gravação. O histórico de não administradores é limitado ao ator vinculado.
- schema.sql e d1-store.js preparam banco D1 privado, revisão de estado e atualização condicional que verifica também a revisão do usuário. Identificador e nome de usuário vinculados são imutáveis; inativar, não excluir. Vincular ator legado somente após verificação pelo administrador.
- worker.mjs é a entrada de staging. Exige ENABLE_STOCK_API=true, STOCK_DB, GOOGLE_CLIENT_ID e APP_ORIGIN. Nenhum banco, ID de usuário, senha ou dado real foi configurado.
- service.test.js: testes de simulação aprovados para 12 verificações, incluindo concorrência, repetição idempotente, perfis inativos, filtragem, finalidade e ator definidos no servidor. Isso não certifica a infraestrutura D1 nem autenticação Google ao vivo.

## Antes de liberar
1. Criar banco D1 dedicado e Worker de homologação com domínio e binding privados. Aplicar schema.sql. Configurar OAuth de identidade e origem de homologação, com a API desligada até inicialização.
2. Importar uma cópia validada do backup administrativo, por procedimento privado, nunca pelo repositório. Não usar dados reais na homologação inicial. Vincular primeiro administrador por sub Google verificado e comprovar correspondência dos atores legados; senhas antigas não serão migradas.
3. Testar ID tokens válidos/inválidos com WebCrypto real, rejeição de audiência, expiração, revogação/inativação e limite de requisições. Testar concorrência e transações com D1 real. Configurar rate limiting. O armazenamento atual é um snapshot em uma linha, limitado a 1,8 MB; migrar para tabelas por evento antes de atingir o limite.
4. Implementar interface de login individual, administração segura de usuários, edição de produtos existentes, relatórios, correções/auditoria, e exportação/sincronização administrativa para o Drive e Central. O serviço ainda não implementa todas essas rotas.
5. Validar permissões reais com contas separadas, recuperação, consistência e integração. Fazer transição única da fonte de verdade (não operar simultaneamente o piloto local e o banco D1). Não liberar operação real até aprovação.

A API não está habilitada nem conectada ao histórico atual. O sistema antigo permanece referência.

## Atualização V6 — 08/12/2026

A captura do usuário confirma Worker, D1 e verificação de identidade Google V5 em ambiente real. V6 foi enviada ao GitHub: ENABLE_STOCK_API=false permanece; ENABLE_STAGING_API=true habilita apenas o fluxo separado de homologação com identidade verificada, cadastro inicial por SQL privado executado pelo proprietário e dados fictícios restritos. Nenhum administrador foi vinculado automaticamente. O primeiro administrador deve abrir /homologacao/, autenticar, copiar o SQL gerado e executar no console do banco dedicado. Depois atualizar cadastro, inicializar a base fictícia e testar retiradas. 13 verificações simuladas de staging aprovadas; 7 verificações simuladas da ponte de backup aprovadas. A ponte não foi incluída no build público nem conectada ao Drive. A migração real, autorização de contas distintas, concorrência real D1, integração operacional, política de limites e demais rotas continuam pendentes. O histórico real não deve entrar nesse banco de homologação.
