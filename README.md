# Lanchonete

Sistema para lanchonetes de bairro: o restaurante monta o cardápio e recebe pedidos num painel, e o cliente pede e paga por um link no celular.

Já está pronto:

- **Usuário master:** é quem cuida do sistema. Em `/master`, ele cria a conta de cada lanchonete (a loja e o login do dono), muda o endereço do cardápio, troca a senha do dono e abre o painel de qualquer loja, para fazer tudo o que o dono faz.
- **Painel do restaurante:** login, dados da loja, banner, logo e cor do cardápio, bairros de entrega com a taxa de cada um, pedido mínimo, entregadores, cupons de desconto, cadastro do cardápio, com fotos, adicionais e opções (como bacon, ponto da carne e tamanho, cada um com foto e descrição, se quiser), e pedidos pagos chegando ao vivo, com aviso sonoro. A entrega tem a etapa **Saiu para entrega**, o entregador escolhido fica gravado no pedido, e a corrida pode ser mandada a ele pelo WhatsApp. O **Dashboard** mostra os pedidos e o dinheiro de hoje, dos últimos 7 dias ou do mês, com as taxas de entrega separadas. O dono pode cadastrar **1 funcionário**, com login próprio, que cuida dos pedidos e do cardápio, mas não vê o Dashboard nem os dados da loja. O endereço da loja é informado pelo CEP. Em **Perfil**, cada um vê o próprio nome de usuário, o telefone e a loja que acessa.
- **Tela do cliente:** cardápio em `/loja/{endereço da loja}`, com o visual de cada loja, busca de produtos, escolha de adicionais e opções, carrinho, entrega por bairro ou retirada, cupom de desconto, pedido e acompanhamento. Os cupons ativos aparecem em **Cupons**. O cliente compra sem conta ou cria uma em **Perfil**, com nome de usuário, telefone e senha. Na conta, ele diz como quer ser chamado, uma vez só, e guarda até 5 endereços favoritos, para não digitar de novo. Num endereço novo, o CEP preenche a rua e o bairro. Ele vê os pedidos em **Meus pedidos** e, com conta, pode pedir de novo. Sem conta, os pedidos ficam guardados no navegador por 12 horas. Na tela do pedido, dá para mandar o comprovante para o WhatsApp da loja.

A busca do CEP usa o [ViaCEP](https://viacep.com.br), que é gratuito e não precisa de chave. Só o CEP é enviado a ele.

O sistema só abre o WhatsApp com a mensagem pronta: quem toca em enviar é a pessoa. Mandar o comprovante **não** marca o pedido como pago.

> **O número de telefone do cliente ainda não é confirmado por SMS.** Para entrar, usuário, telefone e senha precisam bater, e 5 erros seguidos bloqueiam a conta por 15 minutos. Mas, ao criar a conta, ninguém confere se o número é mesmo da pessoa. Por isso, as telas da conta nunca mostram nome, endereço, bairro, ponto de referência nem observação tirados de pedidos antigos: só o nome e os endereços que a pessoa salvou já dentro da conta.
>
> **Não há recuperação de senha:** quem esquecer a senha não consegue mais abrir aquela conta.
>
> **Contas antigas, feitas só com o telefone,** continuam com os pedidos, mas só abrem depois de receber usuário e senha em **Perfil** > **Criar conta**. Até lá, quem digitar aquele telefone primeiro fica com a conta.

Ainda não está pronto: **o pagamento é de teste, nenhum valor é cobrado**, e cancelar um pedido não devolve o valor sozinho. O botão "Simular pagamento aprovado" só aparece com o sistema ligado por `npm run dev`. No sistema publicado, a tela mostra "Pagamento indisponível no momento."

## Como ligar pela primeira vez

Você precisa do [Node.js](https://nodejs.org) versão 22.18 ou mais nova e de uma conta no [Supabase](https://supabase.com). Os nomes dos menus do Supabase estão em inglês e podem mudar um pouco com o tempo.

### 1. Criar o projeto no Supabase

1. Entre em <https://supabase.com/dashboard> e clique em **New project**.
2. Dê um nome, crie uma senha para o banco e guarde essa senha.
3. Em **Region**, escolha **South America (São Paulo)**.
4. Clique em **Create new project** e espere ficar pronto.

### 2. Criar as tabelas

Rode os vinte arquivos da pasta `sql`, um de cada vez e nesta ordem. **Se você já tem logins com e-mail, não rode o `014` agora:** siga antes a seção [Se você já usava com e-mail](#se-você-já-usava-com-e-mail).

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
13. `sql/013_login_loja.sql`: telefone do funcionário, para o login sem e-mail.
14. `sql/014_apagar_emails.sql`: apaga os e-mails dos logins do painel.
15. `sql/015_entregador_do_pedido.sql`: entregador escolhido em cada pedido.
16. `sql/016_nome_e_enderecos.sql`: nome e endereços favoritos na conta do cliente.
17. `sql/017_cupons.sql`: cupons de desconto.
18. `sql/018_quem_usa_cupom.sql`: quem pode usar cada cupom e a página Cupons do cliente.
19. `sql/019_endereco_da_loja.sql`: CEP e partes do endereço da loja.
20. `sql/020_usuario_master.sql`: usuário master, que cria as contas e abre o painel de uma loja.

Para cada um:

1. No menu do projeto, abra **SQL Editor** e comece uma consulta nova.
2. Abra o arquivo, copie tudo e cole lá.
3. Clique em **Run**. Tem que terminar sem erro.

Pode rodar de novo se precisar: eles não apagam dados. As exceções são o `007`, que apaga de vez os e-mails dos clientes guardados em pedidos antigos, e o `014`, que apaga de vez os e-mails dos logins do painel. O `014` só apaga se todos os logins já tiverem usuário, telefone e senha.

> **Atenção:** se rodar o `001` de novo, rode o `005`, o `006`, o `007` e o `019` depois. Se rodar o `003` de novo, rode o `005` e o `007` depois. Se rodar o `004` de novo, rode o `005`, o `007` e o `009` depois, nessa ordem. Se rodar o `005` de novo, rode o `007` depois. Se rodar de novo o `001`, o `002`, o `004`, o `008` ou o `010`, rode o `011` depois de todos eles. Sempre que rodar o `011`, rode o `013` em seguida. Se rodar o `001` ou o `007` de novo, rode o `015` depois. Se rodar de novo o `001`, o `003`, o `004`, o `005`, o `007`, o `010`, o `011` ou o `015`, rode o `017` depois de todos eles. Sempre que rodar o `017`, rode o `018` em seguida. Se rodar de novo o `001`, o `002`, o `004`, o `005`, o `006`, o `008`, o `010`, o `011`, o `017` ou o `019`, rode o `020` por último, depois de todos os outros. Sem isso, o sistema deixa de funcionar direito.

Se você já usava o sistema, rode só os arquivos que ainda não rodou, **antes** de abrir a versão nova. Depois do `005`, cadastre os bairros em **Loja**: a entrega fica desligada até existir pelo menos um.

### 3. Ligar o Phone e desligar o cadastro aberto

O login do painel usa nome de usuário, telefone e senha.

1. Abra **Authentication** e depois **Sign In / Providers**.
2. Desligue **Allow new users to sign up** e salve. Assim, só entra quem você cadastrar.
3. Na mesma página, abra **Phone**, ligue e salve. Se a tela exigir os dados de um serviço de SMS, escreva um texto qualquer: o sistema não envia SMS.

### 4. Achar as três chaves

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

### 5. Preencher o `.env.local`

1. Nesta pasta, faça uma cópia do arquivo `.env.example` com o nome `.env.local`.
2. Cole cada valor depois do sinal de `=`, sem espaços, e salve.

O `.env.local` fica só no seu computador: o Git já está avisado para ignorá-lo.

### 6. Criar o login master

O login master é o seu, de quem cuida do sistema. Só existe um, e ele é criado uma vez só. Abra o terminal nesta pasta e rode:

```bash
npm install
npm run logins
```

Escolha a opção **2 - Criar login master** e responda às perguntas. A senha precisa ter pelo menos 12 caracteres e não aparece enquanto é digitada. Não use o **Add user** do Supabase: ele pede e-mail e não grava o nome de usuário.

O mesmo programa troca a senha de um login, na opção **3**, inclusive a do master.

### 7. Ligar

No terminal, rode:

```bash
npm run dev
```

Abra <http://localhost:3000>, clique em **Entrar no painel** e use o login do passo 6. Ele abre a página **Lojas**, em `/master`.

Para desligar, aperte `Ctrl + C` no terminal.

### 8. Criar a conta de cada lanchonete

1. Em **Lojas**, toque em **Criar conta**.
2. Preencha o nome da lanchonete, o endereço do cardápio e o nome de usuário, o telefone e a senha do dono.
3. Passe o nome de usuário, o telefone e a senha ao dono. Ele entra em **Entrar no painel** e cai direto no painel, já com a loja.

A loja nasce fechada, sem entrega e sem produtos. O telefone, o endereço e o resto são preenchidos em **Loja**, no painel. O endereço do cardápio só muda em **Lojas**, no botão **Mudar endereço**, e o link antigo para de funcionar. Cada login tem uma loja só, e um telefone serve para um login só. O funcionário não é cadastrado aqui: quem cadastra é o dono, no painel, em **Loja**.

Um login de dono sem loja aparece no fim da página, em **Logins sem loja**, com o botão **Criar loja**.

### Abrir o painel de uma loja

Em **Lojas**, toque em **Abrir painel**. O painel é o mesmo do dono, com o nome da loja aberta e o aviso **Acesso master** no topo. Para ir a outra loja, toque em **Trocar de loja**. Fica uma loja aberta por vez em cada aparelho: se você trocar em uma aba, as outras abas do painel recarregam na loja nova, e o que estava digitado nelas e não foi salvo se perde.

**O `npm run dev` é mais lento**, porque monta cada tela na primeira vez que ela abre. Para sentir a velocidade real, rode estes dois, um depois do outro:

```bash
npm run build
npm start
```

Nesse modo, o botão "Simular pagamento aprovado" não aparece. Para testar um pedido até o fim, use o `npm run dev`.

## Se você já usava com e-mail

Siga nesta ordem. **Não rode o `014` antes de entrar com o login novo:** ele apaga os e-mails de vez.

1. Ligue o **Phone** no Supabase, como no [passo 3](#3-ligar-o-phone-e-desligar-o-cadastro-aberto).
2. Rode o `sql/013_login_loja.sql` no **SQL Editor**.
3. No terminal, rode `npm run logins` e escolha a opção **1 - Completar logins antigos**. As senhas não mudam.
4. Entre no painel com o nome de usuário, o telefone e a senha.
5. Só então rode o `sql/014_apagar_emails.sql`. Se faltar algo em algum login, ele avisa e não muda nada.
6. Por último, desligue o **Email** em **Authentication** > **Sign In / Providers**.

Quem já está com o painel aberto continua dentro.

## Se algo der errado

- **"Falta configurar o Supabase. Veja o README."**: o `.env.local` não existe ou está incompleto. Corrija, desligue e ligue de novo.
- **"Usuário, telefone ou senha incorretos."**: rode `npm run logins` e confira o usuário e o telefone na lista. Se faltar algo, use a opção 1. Se a pessoa esqueceu a senha, use a opção 3.
- **"Não consegui entrar. Tente de novo."**: confira a internet, se o **Phone** está ligado no Supabase e se os valores do `.env.local` estão certos.
- **"Não consegui carregar esta página. Tente de novo."**: confira se o passo 2 terminou sem erro.

## Comandos para quem programa

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Liga o sistema no computador |
| `npm run logins` | Lista os logins do painel, completa os antigos, cria o login master e troca senha |
| `npm run lint` | Confere o estilo do código |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Roda os testes, sem acessar o Supabase |
| `npm run build` | Monta a versão de produção |
| `npm start` | Liga a versão montada pelo `npm run build` |
