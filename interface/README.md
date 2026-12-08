# Interface V17.2 — migração visual (08/12/2026)

Nova rota /interface/ utiliza exclusivamente o servidor de homologação V12, mantendo /homologacao/, /pilot/ e /preview/ inalterados. Não contém credenciais antigas, não acessa a planilha original, não habilita produção.
Referências revisadas: Index(9).html V17.2 (cabeçalho, cartões, navegação inferior, categorias, pesquisa e filtros), Code(9).gs (classificarEstoque_).
Implementado: visual responsivo, categorias, pesquisa por nome/código/categoria, classificação original (incluindo limite de 130% do ideal), detalhes de estoque com valor apenas quando retornado pelo servidor, retirada fictícia de uma unidade, consultas permitidas, controles V12 em Mais. 10 verificações de classificação/pesquisa/agrupamento aprovadas; sintaxe e IDs verificados. Ainda não validado em navegador com login real.
Não equivale ao original completo: imagens 3D específicas, scanner, retirada em lote, compras com quantidade e preço variáveis, edição de cadastro, previsão e histórico de preços, relatórios detalhados, duplicidades, ajuste de integridade, auditoria e exportação XLSX estão pendentes. Nenhuma remoção de histórico. Não usar dados reais.

## Etapa 3
Recuperadas 14 imagens PNG originais, com aliases do V17.2 e ícones de fallback. Leitor de código exato e QR, entrada manual/USB/Bluetooth, câmera nativa quando suportada; QR fictício TESTE-ESTOQUE-001 vinculado apenas no cliente à fixture existente. A câmera para após uma leitura, e só confirma lançamento via carrinho. Nenhuma biblioteca externa nova, nenhum cadastro/backup alterado. 11 testes simulados de resolução e ciclo de câmera aprovados. Firefox não oferece BarcodeDetector nativo; câmera multiplataforma ainda pendente. Teste visual/real pendente.
