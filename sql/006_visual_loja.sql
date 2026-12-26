-- 006_visual_loja.sql: banner, logo e cor do cardápio de cada loja.
-- Rode no SQL Editor do Supabase, depois do 005_entrega_bairros.sql e ANTES de abrir
-- o sistema com o código novo. Pode ser rodado mais de uma vez: não apaga dados.
--
-- ATENÇÃO: quem rodar o 001 de novo precisa rodar o 005 e este depois. O 001 tira a
-- permissão de salvar o pedido mínimo, as imagens e a cor.

begin;

-- As imagens ficam no bucket "produtos", na pasta {loja_id}, que o 002 já protege.
alter table public.lojas add column if not exists logo_caminho text;
alter table public.lojas add column if not exists banner_caminho text;

-- Os mesmos nomes de src/lib/aparencia.ts.
alter table public.lojas
  add column if not exists cor text not null default 'laranja'
  constraint lojas_cor_check check (
    cor in (
      'vermelho', 'laranja', 'mostarda', 'verde', 'azul', 'roxo', 'rosa', 'marrom', 'preto'
    )
  );

grant insert (logo_caminho, banner_caminho, cor), update (logo_caminho, banner_caminho, cor)
  on table public.lojas to authenticated;

commit;
