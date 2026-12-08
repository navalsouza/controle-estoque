# Implantação segura — ambiente de homologação

1. No painel Cloudflare, abrir Storage & Databases > D1 SQL Database. Criar banco novo chamado controle-estoque-homologacao. Não selecionar nem modificar bancos existentes.
2. Anotar o Database ID. Esse identificador não é senha nem token.
3. Na raiz do repositório, copiar server/wrangler.staging.example.toml para wrangler.staging.toml e substituir o marcador pelo ID conferido. A API continua desligada (ENABLE_STOCK_API=false), sem URL pública.
4. A partir de um terminal autorizado na conta Cloudflare, executar:
   npx wrangler d1 execute controle-estoque-homologacao --config wrangler.staging.toml --remote --file server/schema.sql
   Conferir a criação de stock_state e stock_users.
5. Inicializar somente com dados fictícios e contas de homologação. Não importar o histórico real nem cadastrar nomes ou senhas antigas. A API de inicialização e a vinculação individual ainda precisam ser finalizadas.
6. Implantar o Worker separado apenas depois de validar a configuração: npx wrangler deploy --config wrangler.staging.toml. O exemplo mantém API desligada e sem rota. Nunca habilitar produção antes dos testes completos em D1 real.
7. Homologar origem, identidade, permissões, concorrência, isolamento, exportação e restauração com contas distintas. Só depois planejar a transição única dos dados reais.

Referência oficial: https://developers.cloudflare.com/d1/get-started/
