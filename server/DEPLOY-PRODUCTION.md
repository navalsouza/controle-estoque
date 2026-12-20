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
Ativar o backup no painel e autorizar a mesma conta administrativa. A ativação explícita permite criar a primeira cópia. A preferência fica salva por conta e dispositivo. O automático verifica a cada cinco minutos apenas enquanto a página está aberta, visível e autenticada; não é um agendamento permanente. Reabrir com uma autorização expirada exige clicar em Reconectar Drive. Nenhum token do Drive é salvo no navegador. Estoque e fotos têm cadeias independentes. Os backups automáticos no Drive ainda não incluem cadastro de usuários. Use também o botão Baixar recuperação completa, que exporta estoque, usuários e fotografias em uma única leitura D1. Guarde o arquivo em local privado. Não substituir ou excluir arquivos antigos. Conferir integridade e testar recuperação em banco separado. Nenhum botão de restauração destrutiva deve ser disponibilizado.

## 6. Ensaio de recuperação local
Em um computador confiável com Node.js 22 atualizado, a partir do repositório:
```sh
node server/restore-recovery.mjs backup-completo.json recuperacao.sqlite
```
A ferramenta valida SHA-256, recria as tabelas e proteções, restaura registros e confere novamente o hash e a integridade SQLite. Recusa qualquer arquivo de destino existente. O banco gerado é marcado como recovery e não pode ser usado diretamente pelo Worker de produção. Não enviar o arquivo ou seu conteúdo ao GitHub. Excluir as cópias de teste quando não forem necessárias, conforme a política de retenção.
O ensaio local não substitui a recuperação e validação em D1 separado. Não restaurar sobre o banco ativo. O teste automatizado usa exclusivamente dados fictícios.

## 7. Backup automático complementar em R2 (opcional)
- Criar bucket privado dedicado `controle-estoque-backups-producao`, classe Standard, sem domínio público nem r2.dev. Conferir custos e limites do plano antes de ativar R2; não é obrigatório para o aplicativo.
- Após testes aprovados, implantar o Worker unificado atualizado, mantendo todas as variáveis de operação atuais. Associar somente ao Worker de produção o bucket por `STOCK_BACKUPS`. Não compartilhar a associação com previews.
- Adicionar `ENABLE_PRODUCTION_AUTO_BACKUP=true` exclusivamente em produção e um Cron Trigger `0 * * * *` (UTC). Sem essa variável exatamente true a rotina não grava nada. Não existe rota HTTP para disparar ou ler o backup.
- Cada execução lê estoque, contas e fotos num batch D1, valida e gera envelope compatível com restauração local. O objeto usa data UTC e hash SHA-256; criação condicional impede sobrescrita. A leitura posterior confere o conteúdo. Nenhuma exclusão automática. Não escrever dados de produção em logs ou no GitHub.
- Conferir execução real em Observability (stock-auto-backup saved/unchanged), objeto privado e restauração local de um arquivo baixado. O limite de CPU de Cron no Workers Free pode impedir a execução; se falhar, desativar a variável e manter os backups existentes até decidir alternativa. Monitorar tamanho, consumo e retenção; não configurar cobrança adicional, expiração ou upgrade sem aprovação do responsável.
- Desativação: definir a variável como false e remover o cron se desejado. Não apagar o bucket nem modificar estoque. R2 e D1 compartilham o provedor; manter também as cópias externas no Drive e as recuperações completas locais.

## 8. Ensaio D1 em banco vazio e separado
- Criar um banco novo chamado `controle-estoque-recuperacao`, sem associação a nenhum Worker. Nunca usar o banco de produção nem o de homologação. Conferir nome e ID antes de qualquer importação.
- Baixar um envelope de recuperação completa privado (R2 ou aplicativo). Em computador confiável, com Node.js 22 atualizado e este repositório, gerar arquivo local exclusivo:
```sh
node server/recovery-d1-export.mjs backup.json recuperacao.sql
```
- O gerador usa a restauração local validada e divide os valores grandes em comandos abaixo de 100 KB. O primeiro comando cria stock_environment sem IF NOT EXISTS; falha se a estrutura já existir. O marcador recovery é incompatível com o Worker de produção. Não remover essas proteções. Não enviar o SQL ou backup ao GitHub.
- Após aprovação dos testes e confirmação do banco vazio, usar a CLI autenticada localmente (sem compartilhar tokens):
```sh
npx wrangler d1 execute controle-estoque-recuperacao --remote --file=recuperacao.sql
```
- Conferir marcador, revisão, contagens, saldos e permissões no destino. Para validação integral, consultar os registros de destino e comparar com o envelope original, não apenas a contagem. Não associar o banco recuperado ao Worker de produção. Se houver falha parcial, não repetir sobre o mesmo banco: investigar e criar outro destino vazio. A exportação SQL testada em SQLite não comprova importação no D1 remoto.

### 8.1 Conferência integral após importação
No PowerShell local, na pasta do repositório e com o Wrangler autenticado:
```powershell
$q = node server/recovery-d1-verify.mjs --query
# Windows PowerShell 5.1: configure a codificação antes de capturar stdout.
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $utf8
$OutputEncoding = $utf8
$resposta = wrangler.cmd d1 execute controle-estoque-recuperacao --remote --json --command "$q"
if ($LASTEXITCODE -ne 0) { throw "Falha na consulta D1." }
[System.IO.File]::WriteAllText((Join-Path (Get-Location).Path "leitura-d1.json"), ($resposta -join "`n"), $utf8)
node server/recovery-d1-verify.mjs backup.json leitura-d1.json
```
Use o mesmo envelope da importação e confirme o ID do banco de recuperação antes da leitura. A consulta só usa SELECT. O verificador reconstrói o envelope com estoque, usuários e fotos na ordem original, valida seu conteúdo e exige igualdade do SHA-256 original. Resultado esperado: integrity=ok, environment=recovery. Se a CLI retornar uma resposta incompleta ou exceder limites, não considere a recuperação aprovada. Os arquivos JSON e SQL contêm dados privados; mantenha-os fora do repositório e de pastas compartilhadas. O teste automatizado simula o formato JSON do Wrangler; a execução no serviço remoto continua necessária para cada novo ensaio. Em 16/12/2026, a restauração de um backup R2 em D1 remoto separado foi validada por igualdade SHA-256 após ajustar a codificação UTF-8 do PowerShell 5.1. O ensaio continha o histórico migrado e os usuários, mas não eventos operacionais posteriores à migração nem fotos personalizadas. Uma divergência de hash deve impedir a aprovação; não repetir importação nem alterar dados antes de investigar a codificação e o conteúdo.
