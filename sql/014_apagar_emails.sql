-- ===========================================================================
--  SÓ RODE DEPOIS DE ENTRAR NO PAINEL COM O LOGIN NOVO.
--  APAGA OS E-MAILS DE VEZ.
-- ===========================================================================
--
-- 014_apagar_emails.sql: apaga os e-mails dos logins do painel.
-- Rode no SQL Editor do Supabase, depois do 013_login_loja.sql e de completar todos os
-- logins com "npm run logins". Se faltar algo em um login só, para com um aviso e nada
-- muda. Pode ser rodado mais de uma vez.
--
-- Não encerra sessões, não muda senhas e não mexe no papel, no usuário nem no dono de
-- cada loja.

begin;

-- Ninguém cria nem muda login entre a conferência e o fim.
lock table auth.users, auth.identities, public.funcionarios
  in share row exclusive mode;

-- ---------------------------------------------------------------------------
-- 1. CONFERÊNCIA
-- ---------------------------------------------------------------------------

do $$
declare
  v_logins integer;
  v_funcionarios integer;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'funcionarios'
      and column_name = 'telefone'
  ) then
    raise exception 'Rode antes o sql/013_login_loja.sql. Nada foi apagado.';
  end if;

  -- O "is not true" conta também o que está vazio (nulo).
  select count(*) into v_logins
  from auth.users u
  where (
    u.phone ~ '^55[1-9]{2}[0-9]{8,9}$'
    and u.phone_confirmed_at is not null
    and btrim(u.raw_app_meta_data ->> 'usuario') <> ''
    and u.encrypted_password <> ''
    and exists (
      select 1 from auth.identities i
      where i.user_id = u.id and i.provider = 'phone'
    )
  ) is not true;

  select count(*) into v_funcionarios
  from public.funcionarios
  where telefone is null;

  if v_logins > 0 or v_funcionarios > 0 then
    raise exception
      'Ainda falta completar: % login(s) e % funcionário(s). Rode "npm run logins" (opção 1; para login sem senha, opção 3) e tente de novo. Nada foi apagado.',
      v_logins, v_funcionarios;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. LOGINS
-- ---------------------------------------------------------------------------

-- Os textos vazios ('') são de propósito: nestas colunas o Supabase não aceita nulo.
update auth.users
set
  email = null,
  email_confirmed_at = null,
  confirmation_token = '',
  confirmation_sent_at = null,
  recovery_token = '',
  recovery_sent_at = null,
  email_change = '',
  email_change_token_new = '',
  email_change_token_current = '',
  email_change_sent_at = null,
  email_change_confirm_status = 0,
  raw_user_meta_data = raw_user_meta_data - 'email' - 'email_verified',
  raw_app_meta_data =
    raw_app_meta_data || '{"provider": "phone", "providers": ["phone"]}'::jsonb;

delete from auth.identities where provider = 'email';

update auth.identities
set identity_data = identity_data - 'email' - 'email_verified'
where identity_data ?| array['email', 'email_verified'];

-- Códigos de e-mail que ainda estavam esperando. O endereço fica guardado junto.
delete from auth.one_time_tokens
where token_type::text in (
  'confirmation_token',
  'recovery_token',
  'email_change_token_new',
  'email_change_token_current'
);

-- ---------------------------------------------------------------------------
-- 3. FUNCIONÁRIOS
-- ---------------------------------------------------------------------------

alter table public.funcionarios
  drop column if exists email,
  alter column telefone set not null;

commit;
