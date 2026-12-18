# Carteira — finanças pessoais + divisão de faturas

App que roda no navegador (PC Windows/Linux e celular), **sem instalar nada**, funciona **offline**
e guarda os dados **criptografados no próprio aparelho** (AES‑256, chave derivada da sua senha).

## O que faz

- **Lançamentos**: receitas e despesas, com vencimento, categoria, "pago/recebido" e repetição mensal.
- **Contas a pagar**: no Resumo, tudo o que está em aberto (despesas e faturas), com atrasados destacados.
- **Faturas de cartão**: importe a fatura em **PDF, foto, CSV ou OFX**. O app mostra uma tabela para
  conferir antes de importar (pagamentos e estornos vêm desmarcados).
- **Cupom na rua**: botão **📷 Cupom** (sempre visível) → foto + valor. O cupom fica em "Cupons para conferir"
  e é **vinculado sozinho** à compra de mesmo valor (até 3 dias de diferença) quando você importar a fatura.
- **Atribuir cada compra** a você e/ou a outras pessoas (toque nos nomes; mais de um nome = divide igual).
  Compras importadas entram como **"a atribuir"**; use "Atribuir as que faltam a…" para fechar a fatura rápido.
  Reimportar o mesmo arquivo não duplica: itens já importados vêm desmarcados.
- **Cupom/NF por compra** (opcional): **Dividir** → **Câmera** ou **Foto, PDF ou XML** (PDF da DANFE ou **XML da NF‑e** —
  o XML é o mais preciso). O app lê os produtos, e você marca quem participa de cada um.
  O que não for detalhado vai para o "restante", com as pessoas que você escolher.
- **Cobranças**: saldo de cada pessoa, mensagem pronta (com os itens) para **WhatsApp**/copiar,
  e registro de pagamentos (parciais ou totais).
- **Senha + tela de abertura**: bloqueia sozinho após 5 min em segundo plano.

> ⚠️ **Não existe recuperação de senha.** Se esquecer, os dados deste aparelho ficam ilegíveis.
> Exporte o arquivo de sincronização de vez em quando: ele também serve de backup.

## Como usar

### No PC (portátil)
Copie a pasta para onde quiser (até um pendrive) e abra **`index.html`** no Chrome, Edge ou Firefox.
Os dados ficam salvos no navegador daquele PC.

### No celular (precisa de HTTPS — GitHub Pages)
1. Crie um repositório no GitHub e envie **todos os arquivos desta pasta**.
2. Em *Settings → Pages*, escolha *Deploy from a branch* → `main` → `/ (root)`.
3. Abra o endereço `https://SEU-USUARIO.github.io/NOME-DO-REPO/` no celular e use
   **"Adicionar à tela inicial" / "Instalar app"**. Depois disso, funciona offline.

No GitHub fica público **só o código**. Seus dados nunca saem do aparelho, a não ser pelo arquivo
de sincronização, que é criptografado com a sua senha.

## Sincronizar PC ⇄ celular (Ajustes → Sincronização)

1. No aparelho onde você fez as alterações (ex.: celular, na rua): **Exportar** → envie o arquivo
   para o outro aparelho (WhatsApp, e‑mail, Drive, cabo…).
2. No outro aparelho (ex.: PC): **Importar e mesclar** → escolha o arquivo → digite a senha
   do aparelho que exportou.
3. Para o celular receber o que mudou no PC, faça o caminho inverso.

A mesclagem é registro a registro: **vale a edição mais recente** de cada item, e nada é duplicado.
Você pode importar o mesmo arquivo mais de uma vez sem problema. Desmarque "incluir fotos"
para gerar um arquivo bem menor (os anexos então ficam só no aparelho onde foram tirados).

## Dicas de importação
- **Fatura**: se o banco oferecer **OFX ou CSV**, prefira esses formatos: são mais confiáveis que PDF ou foto.
- **Cupom**: foto de frente, bem iluminada e sem dobras. Confira sempre os valores lidos.
- A leitura de PDF/foto baixa bibliotecas na **primeira vez** (precisa de internet). Depois ficam em cache.

## Arquivos
`index.html` (tela) · `app.js` (lógica) · `styles.css` · `sw.js` (modo offline) · `manifest.webmanifest` e `icons/` (instalação como app).
