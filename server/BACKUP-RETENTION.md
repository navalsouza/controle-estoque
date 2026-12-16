# V16.4 — Retenção de backups R2 (simulação)
A rotina é exclusivamente de leitura: usa bucket.list paginado e não contém operação de escrita/exclusão. O backup horário original permanece inalterado, inclusive sua deduplicação por dia e hash. Uma execução horária sem alteração pode não criar arquivo novo.

## Política proposta
- Todas as cópias reconhecidas existentes das últimas 48 horas.
- A mais recente por dia UTC dentro de 30 dias corridos.
- A mais recente por semana UTC (segunda-feira) dentro de 12 semanas corridas.
- A mais recente por mês UTC, considerando o mês corrente e os onze anteriores.
- Pelo menos três cópias reconhecidas mais recentes, mesmo fora das janelas; se houver menos, preservar todas.
- Arquivos manuais fora do prefixo automático não são analisados. Dentro do prefixo, nomes desconhecidos, metadados inconsistentes, datas futuras e marca protected=true são preservados.
- O resultado é uma classificação por metadados, não uma verificação da integridade do conteúdo ou garantia de restauração. As categorias se sobrepõem; não somar contagens por janela.
- Limite de 20 páginas de 500 objetos, até 10.000. Inventário truncado, cursor repetido ou registros duplicados invalidam toda a simulação. Não assumir inventário completo durante gravações concorrentes.

## Implantação
Após testes, implantar Worker e Pages compatíveis, sem migração D1. A consulta administrativa requer ENABLE_PRODUCTION_RETENTION_PREVIEW=true e a binding STOCK_BACKUPS existente. A ativação só permite leitura; não instalar regra de ciclo de vida R2 nem rotina de exclusão.

Antes de considerar qualquer exclusão futura: conferir inventário real, validar conteúdo e SHA-256 dos pontos de recuperação, repetir restauração isolada, preservar cópias manuais/externas, estabelecer plano explícito e obter autorização específica. Não excluir automaticamente nesta versão.
