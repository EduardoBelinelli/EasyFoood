-- 013_login_loja.sql: o funcionário passa a ter telefone, para o login sem e-mail.
-- Rode no SQL Editor do Supabase, depois do 012_login_cliente.sql e ANTES de rodar
-- "npm run logins". Não apaga nada e pode ser rodado mais de uma vez, inclusive depois
-- do 014.
--
-- ATENÇÃO: quem rodar o 011 de novo precisa rodar este depois. O 011 tira a permissão
-- dada aqui.

begin;

-- Só números, com DDD e sem o 55. Ainda pode ficar vazio: quem já estava cadastrado só
-- ganha o telefone quando você rodar "npm run logins".
alter table public.funcionarios add column if not exists telefone text;

alter table public.funcionarios
  drop constraint if exists funcionarios_telefone_check,
  drop constraint if exists funcionarios_telefone_key;
alter table public.funcionarios
  add constraint funcionarios_telefone_check check (telefone ~ '^[0-9]{10,11}$'),
  add constraint funcionarios_telefone_key unique (telefone);

-- Os cadastros novos já vêm sem e-mail. Depois do 014, esta coluna não existe mais.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'funcionarios'
      and column_name = 'email'
  ) then
    alter table public.funcionarios alter column email drop not null;
  end if;
end;
$$;

-- O programa de logins corrige só estas duas colunas, com a chave secreta.
grant update (nome, telefone) on table public.funcionarios to service_role;

commit;
