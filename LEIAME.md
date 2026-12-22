# Carteira — finanças pessoais

App que roda no navegador (PC Windows/Linux e celular), **sem instalar nada**, funciona **offline**
e guarda os dados **criptografados no próprio aparelho** (AES‑256, chave derivada da sua senha).

## O que faz

- **Visão geral** personalizável: saldo geral, receitas/despesas do mês, previsão de fim de mês, contas,
  cartões, despesas a pagar, receitas a receber, maiores gastos e limites. Botão de olho oculta os valores.
- **Lançamentos**: **Despesa**, **Receita** ou **Transferência**. Despesa é uma só: a chave **Pago**
  diz se já saiu do saldo ou se é conta a pagar. Repetir como **fixa** (todo mês) ou **parcelada** (N vezes);
  observação e tags. Busca em todos os meses, filtros (origem, tipo, categoria, situação) e seleção em lote.
- **Contas** (carteira, banco…) com saldo inicial e opção de não somar no saldo geral.
- **Pessoas**: quem te deve e a quem você deve. Numa despesa, "Alguém deve" registra a parte de outra
  pessoa (só a sua parte conta como gasto). "Emprestei" / "Recebi" movimentam a conta escolhida (ou não,
  para dívidas antigas). Cobrança pronta pelo WhatsApp com Pix. A Visão geral mostra "em mãos + a receber".
- **Cartões de crédito** com limite, dia de fechamento e vencimento: cada compra cai na fatura certa,
  parcelas se distribuem pelas faturas, pagar a fatura libera o limite. Importação de fatura em **PDF, foto, CSV ou OFX**.
- **Agenda**: calendário com compromissos, contas e faturas. Adição rápida: "Dentista sexta 14h".
- **Relatórios**: por categoria, entradas × saídas, por conta e por tag (com impressão).
- **Limite de gastos** por categoria, com barra do mês e previsão.
- **Categorias** (com subcategorias e arquivamento) e **Tags**.
- **Configurações**: preferências, sincronização, senha, alertas de vencimento, registro de atividades e dados.

## Como usar

- **Celular**: abra `https://robsontomas.github.io/carteira/` e use "Adicionar à tela inicial" / "Instalar app".
- **PC**: abra o mesmo endereço (ou o `index.html` local).

Cada navegador tem seus próprios dados. Use a **mesma senha** em todos os aparelhos.

## Sincronizar PC ⇄ celular (Configurações → Sincronização)

1. No aparelho com as alterações: **Exportar** → envie o arquivo ao outro aparelho.
2. No outro: **Importar e mesclar**. Vale a edição mais recente de cada item; nada duplica.

### Proteção contra arquivo corrompido
- O arquivo é **compactado** (gzip) e **cifrado com verificação de integridade**: se um único byte mudar
  ou o arquivo vier cortado, a importação é **recusada sem alterar nada**.
- Depois de exportar, o app **reabre o arquivo e confere** todos os registros antes de dizer que está pronto.
- Antes de cada importação o app guarda uma **cópia de segurança** local (as 3 últimas), restaurável em
  Configurações → Dados.
- Cada registro é validado antes de entrar; a gravação é atômica (tudo ou nada).

## Arquivos
`index.html` · `js/core.js` (cifra, banco, sync) · `js/data.js` (regras de negócio) · `js/ui.js` (componentes)
· `js/views.js` (telas) · `js/forms.js` (formulários) · `js/main.js` (inicialização, login) · `styles.css` · `sw.js` (offline).
