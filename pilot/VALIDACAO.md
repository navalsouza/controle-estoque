# Piloto administrativo

Testes em navegador e Drive simulados: bloqueio antes de conexão, importação, primeiro backup, retirada FIFO, agendamento automático, segunda versão, restauração com cópia anterior, desconexão, rejeição de conta diferente e ausência de token persistido. Todos passaram.

O arquivo config.js está desativado. O build público continua restrito à prévia fictícia. Este piloto não é controle de acesso multiusuário: o estado é local no navegador e o vínculo de conta não substitui autorização no servidor. Não liberar a funcionários ou usar em dispositivo compartilhado. Antes de produção, validar permissões, origem OAuth, acesso individual, sincronização real e transição do histórico.

Nenhum dado real foi publicado nem alterado.