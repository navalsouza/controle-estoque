# Implantação de produção — ordem obrigatória
## 1. Identificar o banco
No D1 controle-estoque-producao (não homologação), executar:
```sql
CREATE TABLE IF NOT EXISTS stock_environment (
 id INTEGER PRIMARY KEY CHECK(id=1),
 environment TEXT NOT NULL CHECK(environment='production')
);
INSERT INTO stock_environment(id,environment) VALUES(1,'production') ON CONFLICT(id) DO NOTHING;
SELECT id,environment FROM stock_environment;
```
Resultado esperado: 1, production. Conferir também stock_state, stock_users e stock_photo_events. Não importar dados neste momento.
## 2. Worker
Somente no Worker controle-estoque-api-producao, conferir binding STOCK_DB apontando para controle-estoque-producao. Copiar integralmente server/production-dashboard.mjs para o editor e implantar. Não alterar Worker de homologação. Não habilitar banco real em previews. O arquivo unificado é gerado a partir dos módulos e verificado no GitHub Actions.
Variáveis de texto inicialmente: ENABLE_PRODUCTION_SETUP=true, ENABLE_PRODUCTION_IMPORT=false, ENABLE_STOCK_API=false. Não colocar tokens OAuth em variáveis ou no código público.
Acessar /health. Esperado: status ok, mode production, database connected, operations disabled.
## 3. Preparação
Abrir https://controle-estoque-2u3.pages.dev/production/. Entrar com a conta administrativa. Gerar SQL de primeiro administrador com o nome exatamente correspondente ao histórico; executar somente no console privado de produção. Não divulgar identificadores ou SQL em capturas.
Conferir exportação JSON das quatro abas sem gravar. A data de transição deve ser posterior aos registros históricos e corresponder à data atual em São Paulo. Se houver lançamentos na origem na mesma data, planejar transição em data posterior; não alterar as datas originais.
Comparar todos os saldos, custos, contagens, reembolsos e avisos com a origem. Preservar exportação original fora do sistema. Importação só depois da autorização e interrupção de lançamentos na origem. Não contornar bloqueio de lotes órfãos.
## 4. Importar e validar
Após conferência, habilitar ENABLE_PRODUCTION_IMPORT=true mantendo ENABLE_STOCK_API=false. Repetir conferência e confirmar a importação uma única vez. Conferir estado e revisão no console privado. Voltar ENABLE_PRODUCTION_IMPORT=false.
## 5. Liberação e continuidade
Antes de liberar, validar restauração em banco separado, autenticação de administrador e funcionário, permissões e cópias de segurança. Confirmar plano de contingência e verificar lacunas de relatórios legados e gerenciamento de identidades.
Só após aprovação, habilitar ENABLE_STOCK_API=true e manter ENABLE_PRODUCTION_IMPORT=false. Desativar ENABLE_PRODUCTION_SETUP quando não for mais necessário. A interface de produção está em /production/stock.html.
Conectar o Drive pela mesma conta administrativa. Fazer o primeiro envio manual. O automático verifica a cada cinco minutos apenas enquanto a página está aberta, visível e autenticada; não é um agendamento permanente. Estoque e fotos têm cadeias independentes. Os backups automáticos no Drive ainda não incluem cadastro de usuários. Use também o botão Baixar recuperação completa, que exporta estoque, usuários e fotografias em uma única leitura D1. Guarde o arquivo em local privado. Não substituir ou excluir arquivos antigos. Conferir integridade e testar recuperação em banco separado. Nenhum botão de restauração destrutiva deve ser disponibilizado.

## 6. Ensaio de recuperação local
Em um computador confiável com Node.js 22 atualizado, a partir do repositório:
```sh
node server/restore-recovery.mjs backup-completo.json recuperacao.sqlite
```
A ferramenta valida SHA-256, recria as tabelas e proteções, restaura registros e confere novamente o hash e a integridade SQLite. Recusa qualquer arquivo de destino existente. O banco gerado é marcado como recovery e não pode ser usado diretamente pelo Worker de produção. Não enviar o arquivo ou seu conteúdo ao GitHub. Excluir as cópias de teste quando não forem necessárias, conforme a política de retenção.
O ensaio local não substitui a recuperação e validação em D1 separado. Não restaurar sobre o banco ativo. O teste automatizado usa exclusivamente dados fictícios.
