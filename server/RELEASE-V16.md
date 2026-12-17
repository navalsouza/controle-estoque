# V16.9 — roteiro de implantação coordenada

**Estado:** candidato à publicação; executar somente após a bateria de testes do commit final. Não há alteração destrutiva de esquema, nem restauração no banco real. Os testes usam dados fictícios. Este documento não confirma implantação.

## 1. Antes de publicar
- Conferir os commits de main do Estoque e da Central, os resultados da CI e os ambientes corretos. Não usar o Worker ou D1 de homologação como produção.
- Na versão atual do Estoque, exportar estoque, fotos e recuperação completa. Validar hashes e realizar restauração **isolada** pelo procedimento de recuperação existente. Conferir a versão do Drive e a última cópia automática R2. Guardar cópias locais em local privado.
- Registrar revisão, número de produtos/movimentos, valor de estoque e reembolsos pendentes, sem publicar dados privados. Registrar a versão atualmente implantada no Worker/Pages para reversão de código.
- Conferir configuração atual (sem copiar segredos para o GitHub): Worker controle-estoque-api-producao, D1 controle-estoque-producao na binding STOCK_DB, R2 privado na binding STOCK_BACKUPS. Manter autenticação e parâmetros de operação existentes.

## 2. Publicar primeiro o Worker, com novas rotinas inativas
Arquivo gerado: `server/production-dashboard.mjs`. Validar com `node server/build-production.mjs --check`. Usar exatamente a revisão aprovada; não editar o bundle isoladamente.
- Preservar ENABLE_STOCK_API e ENABLE_PRODUCTION_AUTO_BACKUP ativos se já estiverem assim; preservar cron de backup `0 * * * *`. Manter importação inicial desativada.
- Novas variáveis: ENABLE_PRODUCTION_CENTRAL_READ=false, ENABLE_PRODUCTION_RETENTION_PREVIEW=false, ENABLE_PRODUCTION_PUSH_REGISTRATION=false, ENABLE_PRODUCTION_PUSH_DELIVERY=false.
- Conferir /health (produção, banco conectado, operações habilitadas), login administrativo e perfil comum, estoque, relatórios e backup. Nenhum lançamento fictício no D1 real.
- Publicar Pages do Estoque pela revisão aprovada e conferir atualização da PWA; verificar também versão da Central. Não substituir o D1 nem alterar permissões existentes.

## 3. Ativar recursos independentes, um de cada vez
- **Retenção:** ENABLE_PRODUCTION_RETENTION_PREVIEW=true. Consultar no menu Backup; conferir que exclusões=0 e que a rotina horária continua. Não criar regra de lifecycle R2.
- **Central:** ENABLE_PRODUCTION_CENTRAL_READ=true. Conferir o cliente Google da Central e a origem HTTPS. Entrar como administrador e usar primeiro backup local da Barraca; validar revisão e valores contra o Estoque. Depois conectar Drive da mesma conta e conferir disponibilidade real dos snapshots. Escopo drive.file e appProperties privadas podem impedir acesso entre aplicativos; não ampliar escopo indiscriminadamente. Manter alternativa local. Conferir que perfil comum é recusado. As fontes são consultadas separadamente, não em uma transação única.
- **Web Push:** somente após verificar ambiente isolado e suporte real do navegador/provedor. Conferir se stock_push_devices não existe; aplicar exclusivamente server/push-schema.sql (CREATE aditivo) no ambiente correto. Se tabela já existir, inspecionar o esquema antes de prosseguir. Não importar nem substituir stock_state. Configurar VAPID pública, contato e chave privada em secret do Worker (jamais no código ou chat), e geração de entrega nova. Habilitar cadastro primeiro, mantendo entrega desativada. Conferir autorização, revogação, logout e expiração. Após validação real isolada, configurar o cron adicional `*/5 * * * *` e habilitar entrega; não remover o cron de backup. A primeira execução por geração estabelece baseline. Testar somente com movimentação legítima, nunca fabricar entrada ou saída em produção. Compatibilidade de payload vazio ainda precisa ser comprovada. Entrega agrupada e tentativa única, sem garantia.
- **Conciliação:** painel de revisão, não corrige contabilidade. Conferir comprovantes antes de confirmar fechamento. Não habilitar ajustes automáticos nem remover registros.

## 4. Critérios de aceitação e reversão
- Versão correta, login, perfis e valores comparáveis, exportações, estoque crítico, fotos, histórico, preferências, dashboard e backups preservados.
- Conferir logs do backup horário e, se habilitado, do cron de notificações. Nunca publicar tokens, endpoints de inscrição ou dados financeiros.
- Diante de falha: desligar primeiro a flag do recurso afetado. Se necessário, voltar a versão anterior do código Worker/Pages preservando o mesmo D1 e R2. A tabela adicional de inscrições pode permanecer inativa; não apagar tabelas nem restaurar snapshot antigo por padrão, pois isso pode perder movimentações legítimas posteriores.
- Após recuperação do estoque ou rotação VAPID, trocar geração antes de reativar entrega. Uma mudança real de credenciais ou permissões requer conferência do administrador.

## Referências internas
- server/WEB-PUSH-PLAN.md
- server/BACKUP-RETENTION.md
- server/push-schema.sql
- server/production-dashboard.mjs

Nenhuma etapa deste roteiro foi executada no ambiente de produção apenas pela publicação deste arquivo.
