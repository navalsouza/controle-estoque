# Canal privado SIA
Implementação inicial para desacoplar o envio da Central da leitura no Personal. Não está implantada.
- Isolar os resumos em um novo D1 (`SIA_DB`). `STOCK_ACCOUNTS` é usado apenas para SELECT no cadastro de produção; nenhum lançamento ou registro nessa base é alterado.
- Implementar primeiro em ambiente isolado, com contas e resumos fictícios. Não usar a base real para a homologação. A ativação exige configuração explícita e não deve mudar o Worker de Estoque.
- A Central só pode enviar e o Personal só pode consultar. Ambos precisam autenticar com Google, na audiência já configurada para cada app. A chave privada do dado é o identificador verificado da conta e a competência; consultas anônimas não são oferecidas. Não registrar dados ou credenciais em logs.
- Um resumo igual não altera a cópia publicada, mas avança o controle de ordem para não aceitar uma mudança antiga atrasada. Nenhum lançamento pessoal é produzido por este canal.
- Pendências para ligar os aplicativos: publicar os resumos a partir de fontes autenticadas, exibir no Personal sem escrita nos lançamentos e testar revogação e atraso. Para atualizar com todos os aplicativos fechados, o produtor também precisa rodar no servidor, com autorização privada para as fontes (em especial a planilha da Barraca). O canal isolado por si só não torna esse passo possível.
