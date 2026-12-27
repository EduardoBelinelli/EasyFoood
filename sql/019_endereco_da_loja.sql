-- 019_endereco_da_loja.sql: o CEP e as partes do endereço da loja.
-- Rode no SQL Editor do Supabase, depois do 018_quem_usa_cupom.sql e ANTES de abrir o
-- sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 001 de novo precisa rodar este depois. O 001 tira a permissão de
-- salvar o CEP e as partes do endereço.

begin;

-- A coluna endereco continua sendo o texto que todo o sistema mostra. Estas guardam as
-- partes dele. Vazias: a loja não tem endereço, ou ele é de antes do CEP.
alter table public.lojas
  add column if not exists cep text not null default '', -- só os 8 números
  add column if not exists endereco_rua text not null default '',
  add column if not exists endereco_numero text not null default '',
  add column if not exists endereco_bairro text not null default '',
  add column if not exists endereco_cidade text not null default '',
  add column if not exists endereco_estado text not null default ''; -- a sigla, como SP

-- Os mesmos limites de src/lib/cep.ts e src/lib/dados-loja.ts.
alter table public.lojas drop constraint if exists lojas_cep_check;
alter table public.lojas add constraint lojas_cep_check check (
  cep ~ '^([0-9]{8})?$'
  and char_length(endereco_rua) <= 120
  and char_length(endereco_numero) <= 20
  and char_length(endereco_bairro) <= 60
  and char_length(endereco_cidade) <= 60
  and endereco_estado ~ '^([A-Z]{2})?$'
);

-- Quem pode mexer em cada linha continua igual: só o dono, na própria loja.
grant
  insert (
    cep, endereco_rua, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado
  ),
  update (
    cep, endereco_rua, endereco_numero, endereco_bairro, endereco_cidade, endereco_estado
  )
  on table public.lojas to authenticated;

commit;
