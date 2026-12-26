# Lanchonete

Sistema para lanchonetes de bairro: o restaurante monta o cardápio e recebe pedidos num painel, e o cliente pede e paga por um link no celular.

Já está pronto:

- **Painel do restaurante:** login, dados da loja, banner, logo e cor do cardápio, bairros de entrega com a taxa de cada um, pedido mínimo, entregadores, cadastro do cardápio, com fotos, adicionais e opções (como bacon, ponto da carne e tamanho, cada um com foto e descrição, se quiser), e pedidos pagos chegando ao vivo, com aviso sonoro. A entrega tem a etapa **Saiu para entrega**, e o pedido pronto pode ser mandado a um entregador pelo WhatsApp. O **Dashboard** mostra os pedidos e o dinheiro de hoje, dos últimos 7 dias ou do mês, com as taxas de entrega separadas. O dono pode cadastrar **1 funcionário**, com login próprio, que cuida dos pedidos e do cardápio, mas não vê o Dashboard nem os dados da loja.
- **Tela do cliente:** cardápio em `/loja/{endereço da loja}`, com o visual de cada loja, busca de produtos, escolha de adicionais e opções, carrinho, entrega por bairro ou retirada, pedido e acompanhamento. O cliente compra sem conta ou cria uma em **Perfil**, com nome de usuário, telefone e senha. Ele vê os pedidos em **Meus pedidos** e, com conta, pode pedir de novo. Sem conta, os pedidos ficam guardados no navegador por 12 horas. Na tela do pedido, dá para mandar o comprovante para o WhatsApp da loja.

O sistema só abre o WhatsApp com a mensagem pronta: quem toca em enviar é a pessoa. Mandar o comprovante **não** marca o pedido como pago.

> **O número de telefone do cliente ainda não é confirmado por SMS.** Para entrar, usuário, telefone e senha precisam bater, e 5 erros seguidos bloqueiam a conta por 15 minutos. Mas, ao criar a conta, ninguém confere se o número é mesmo da pessoa. Por isso, as telas da conta nunca mostram endereço, bairro, ponto de referência nem observação.
>
> **Não há recuperação de senha:** quem esquecer a senha não consegue mais abrir aquela conta.
>
> **Contas antigas, feitas só com o telefone,** continuam com os pedidos, mas só abrem depois de receber usuário e senha em **Perfil** > **Criar conta**. Até lá, quem digitar aquele telefone primeiro fica com a conta.

Ainda não está pronto: **o pagamento é de teste, nenhum valor é cobrado**, e cancelar um pedido não devolve o valor sozinho. O botão "Simular pagamento aprovado" só aparece com o sistema ligado por `npm run dev`. No sistema publicado, a tela mostra "Pagamento indisponível no momento."

## Como ligar pela primeira vez

Você precisa do [Node.js](https://nodejs.org) versão 22 ou mais nova e de uma conta no [Supabase](https://supabase.com). Os nomes dos menus do Supabase estão em inglês e podem mudar um pouco com o tempo.

### 1. Criar o projeto no Supabase

1. Entre em <https://supabase.com/dashboard> e clique em **New project**.
2. Dê um nome, crie uma senha para o banco e guarde essa senha.
3. Em **Region**, escolha **South America (São Paulo)**.
4. Clique em **Create new project** e espere ficar pronto.

### 2. Criar as tabelas

Rode os doze arquivos da pasta `sql`, um de cada vez e nesta ordem:

1. `sql/001_base.sql`: tabelas e segurança.
2. `sql/002_fotos.sql`: lugar das imagens: fotos dos produtos e dos adicionais, banner e logo.
3. `sql/003_criar_pedido.sql`: criação dos pedidos.
4. `sql/004_adicionais.sql`: adicionais e opções dos produtos.
5. `sql/005_entrega_bairros.sql`: bairros de entrega e pedido mínimo.
6. `sql/006_visual_loja.sql`: banner, logo e cor do cardápio.
7. `sql/007_clientes.sql`: conta do cliente por telefone e fim do e-mail do cliente.
8. `sql/008_entregadores.sql`: etapa "Saiu para entrega" e entregadores.
9. `sql/009_foto_opcoes.sql`: foto e descrição dos adicionais e opções.
10. `sql/010_dashboard.sql`: números do Dashboard.
11. `sql/011_funcionario.sql`: funcionário com login próprio.
12. `sql/012_login_cliente.sql`: usuário e senha na conta do cliente.

Para cada um:

1. No menu do projeto, abra **SQL Editor** e comece uma consulta nova.
2. Abra o arquivo, copie tudo e cole lá.
3. Clique em **Run**. Tem que terminar sem erro.

Pode rodar de novo se precisar: eles não apagam dados. A única exceção é o `007`, que apaga de vez os e-mails dos clientes guardados em pedidos antigos.

> **Atenção:** se rodar o `001` de novo, rode o `005`, o `006` e o `007` depois. Se rodar o `003` de novo, rode o `005` e o `007` depois. Se rodar o `004` de novo, rode o `005`, o `007` e o `009` depois, nessa ordem. Se rodar o `005` de novo, rode o `007` depois. Se rodar de novo o `001`, o `002`, o `004`, o `008` ou o `010`, rode o `011` por último. Sem isso, o sistema deixa de funcionar direito.

Se você já usava o sistema, rode só os arquivos que ainda não rodou, **antes** de abrir a versão nova. Depois do `005`, cadastre os bairros em **Loja**: a entrega fica desligada até existir pelo menos um.

### 3. Desligar o cadastro aberto

1. Abra **Authentication** e depois **Sign In / Providers**.
2. Desligue **Allow new users to sign up** e salve.

Assim, só entra quem você cadastrar.

### 4. Criar o login da lanchonete

1. Abra **Authentication** e depois **Users**.
2. Clique em **Add user** e em **Create new user**.
3. Preencha o e-mail e a senha, deixe **Auto Confirm User** marcado e confirme.

Faça isso para cada lanchonete. Cada login tem uma loja só. O funcionário não é cadastrado aqui: quem cadastra é o dono, no painel, em **Loja**.

### 5. Achar as três chaves

| Nome no `.env.local` | Onde fica no Supabase |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Botão **Connect**, no topo do projeto. É parecido com `https://abcdefgh.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Settings** > **API Keys**. Começa com `sb_publishable_` |
| `SUPABASE_SECRET_KEY` | **Settings** > **API Keys**. Começa com `sb_secret_` |

> **Cuidado com a `SUPABASE_SECRET_KEY`.** Quem tem essa chave lê e altera os dados de todas as lojas.
>
> - Nunca publique, nunca mande por mensagem e nunca suba para o GitHub.
> - Ela nunca pode ir para o navegador: não coloque `NEXT_PUBLIC_` na frente do nome.
> - Se ela vazar, crie outra em **API Keys** e apague a antiga.

### 6. Preencher o `.env.local`

1. Nesta pasta, faça uma cópia do arquivo `.env.example` com o nome `.env.local`.
2. Cole cada valor depois do sinal de `=`, sem espaços, e salve.

O `.env.local` fica só no seu computador: o Git já está avisado para ignorá-lo.

### 7. Ligar

Abra o terminal nesta pasta e rode:

```bash
npm install
npm run dev
```

Abra <http://localhost:3000>, clique em **Entrar no painel** e use o login do passo 4. No primeiro acesso, o sistema pede os dados da loja.

Para desligar, aperte `Ctrl + C` no terminal.

## Se algo der errado

- **"Falta configurar o Supabase. Veja o README."**: o `.env.local` não existe ou está incompleto. Corrija, desligue e ligue de novo.
- **"E-mail ou senha incorretos."**: confira o usuário em **Authentication** > **Users**.
- **"Não consegui entrar. Tente de novo."**: confira a internet e se os valores do `.env.local` estão certos.
- **"Não consegui carregar esta página. Tente de novo."**: confira se o passo 2 terminou sem erro.

## Comandos para quem programa

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Liga o sistema no computador |
| `npm run lint` | Confere o estilo do código |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes, sem acessar o Supabase |
| `npm run build` | Monta a versão de produção |
