-- Maria Caru: controle de disponibilidade dos produtos do cardápio
-- Execute uma única vez no Supabase > SQL Editor.
create table if not exists public.produtos_disponibilidade (
  produto text primary key,
  disponivel boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.produtos_disponibilidade enable row level security;

drop policy if exists "Publico pode consultar disponibilidade" on public.produtos_disponibilidade;
create policy "Publico pode consultar disponibilidade"
on public.produtos_disponibilidade for select to anon, authenticated
using (true);

drop policy if exists "Gestor pode gerenciar disponibilidade" on public.produtos_disponibilidade;
create policy "Gestor pode gerenciar disponibilidade"
on public.produtos_disponibilidade for all to authenticated
using ((auth.jwt() ->> 'email') = 'mariacaruloja@gmail.com')
with check ((auth.jwt() ->> 'email') = 'mariacaruloja@gmail.com');

grant select on public.produtos_disponibilidade to anon, authenticated;
grant insert, update, delete on public.produtos_disponibilidade to authenticated;
