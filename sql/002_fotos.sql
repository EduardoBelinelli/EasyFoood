-- 002_fotos.sql: lugar das fotos dos produtos.
-- Rode no SQL Editor do Supabase, depois do 001_base.sql.
-- Pode ser rodado mais de uma vez: não apaga fotos.

begin;

-- Público: qualquer pessoa com o endereço vê a foto. Enviar, trocar e apagar
-- dependem das regras abaixo. Limite de 2 MB por foto.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'produtos', 'produtos', true, 2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Cada restaurante só mexe na pasta com o id da própria loja:
-- {loja_id}/{nome aleatório}. A tabela lojas já mostra só a loja de quem está
-- logado; o dono_id fica aqui também para a regra não depender disso.

-- O Supabase precisa desta para trocar e apagar. Não libera a lista ao público.
drop policy if exists produtos_fotos_ler on storage.objects;
create policy produtos_fotos_ler on storage.objects
  for select to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.lojas where dono_id = (select auth.uid())
    )
  );

drop policy if exists produtos_fotos_enviar on storage.objects;
create policy produtos_fotos_enviar on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.lojas where dono_id = (select auth.uid())
    )
  );

drop policy if exists produtos_fotos_trocar on storage.objects;
create policy produtos_fotos_trocar on storage.objects
  for update to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.lojas where dono_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.lojas where dono_id = (select auth.uid())
    )
  );

drop policy if exists produtos_fotos_apagar on storage.objects;
create policy produtos_fotos_apagar on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'produtos'
    and (storage.foldername(name))[1] in (
      select id::text from public.lojas where dono_id = (select auth.uid())
    )
  );

commit;
