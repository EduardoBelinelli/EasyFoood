-- 012_login_cliente.sql: a conta do cliente passa a ter nome de usuário e senha.
-- Rode no SQL Editor do Supabase, depois do 011_funcionario.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados e não
-- troca a sessão de quem já tem conta.
--
-- As contas que já existem continuam, com os pedidos delas, mas só voltam a abrir
-- depois que a pessoa criar o usuário e a senha em Perfil.

begin;

-- ---------------------------------------------------------------------------
-- 1. CONTAS
-- ---------------------------------------------------------------------------

alter table public.clientes
  add column if not exists usuario text, -- como a pessoa escreveu; pode se repetir
  add column if not exists senha_hash text, -- nunca a senha: só o resultado do scrypt
  -- O que o cookie guarda. O servidor sorteia outro quando a conta recebe a senha.
  add column if not exists sessao uuid not null default gen_random_uuid(),
  add column if not exists tentativas integer not null default 0,
  add column if not exists bloqueado_ate timestamptz;

-- As contas antigas ficam sem os dois até a pessoa criar a senha.
alter table public.clientes drop constraint if exists clientes_login_check;
alter table public.clientes add constraint clientes_login_check
  check ((usuario is null) = (senha_hash is null));

create unique index if not exists clientes_sessao_key on public.clientes (sessao);

-- ---------------------------------------------------------------------------
-- 2. TENTATIVAS DE ENTRAR
-- ---------------------------------------------------------------------------

-- Conta a tentativa ANTES de o servidor conferir a senha. É um update só: tentativas
-- ao mesmo tempo passam uma de cada vez, e nenhuma escapa do limite. A quinta já
-- deixa a conta bloqueada; se ela estiver certa, o servidor zera tudo.
-- Devolve a conta para conferir, {"bloqueada": true}, ou nulo se não existe conta com
-- senha. Durante o bloqueio nada muda, então insistir não aumenta o prazo.
create or replace function public.tentar_entrar(p_loja_id uuid, p_telefone text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_conta record;
begin
  update public.clientes
    set
      -- Bloqueio que já passou: recomeça do zero, e esta é a primeira.
      tentativas = case when bloqueado_ate is null then tentativas + 1 else 1 end,
      bloqueado_ate = case
        when bloqueado_ate is null and tentativas + 1 >= 5
          then now() + interval '15 minutes'
      end
    where loja_id = p_loja_id
      and telefone = p_telefone
      and senha_hash is not null
      and (bloqueado_ate is null or bloqueado_ate <= now())
    returning id, usuario, senha_hash, sessao into v_conta;
  if found then
    return to_jsonb(v_conta);
  end if;

  if exists (
    select 1 from public.clientes
      where loja_id = p_loja_id and telefone = p_telefone and senha_hash is not null
  ) then
    return jsonb_build_object('bloqueada', true);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. SEGURANÇA
-- ---------------------------------------------------------------------------

-- As permissões de clientes não mudam (007): só o nosso servidor acessa.
revoke all on function public.tentar_entrar(uuid, text)
  from public, anon, authenticated;
grant execute on function public.tentar_entrar(uuid, text) to service_role;

commit;
