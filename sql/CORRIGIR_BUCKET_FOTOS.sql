-- Maria Caru | Correção do armazenamento de fotos
-- Execute no Supabase > SQL Editor > New query.
-- Cria (ou reativa como público) o bucket esperado pelo painel: menu-products.
-- Não apaga arquivos, produtos, pedidos nem configurações.

insert into storage.buckets (id, name, public)
values ('menu-products', 'menu-products', true)
on conflict (id) do update set public = true;

-- Leitura pública das imagens do cardápio.
drop policy if exists "Public reads Maria Caru product photos" on storage.objects;
create policy "Public reads Maria Caru product photos"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'menu-products');

-- Somente a conta gestora pode enviar, substituir ou excluir imagens.
drop policy if exists "Maria Caru manager uploads product photos" on storage.objects;
create policy "Maria Caru manager uploads product photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'menu-products'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'mariacaruloja@gmail.com'
  );

drop policy if exists "Maria Caru manager updates product photos" on storage.objects;
create policy "Maria Caru manager updates product photos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'menu-products'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'mariacaruloja@gmail.com'
  )
  with check (
    bucket_id = 'menu-products'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'mariacaruloja@gmail.com'
  );

drop policy if exists "Maria Caru manager deletes product photos" on storage.objects;
create policy "Maria Caru manager deletes product photos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'menu-products'
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'mariacaruloja@gmail.com'
  );
