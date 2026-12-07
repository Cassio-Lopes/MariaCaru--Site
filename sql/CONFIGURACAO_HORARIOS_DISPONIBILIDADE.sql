-- Maria Caru | suporte às tabelas de horário e disponibilidade
-- Execute no Supabase SQL Editor com uma conta proprietária do projeto.
-- Não apaga pedidos nem remove tabelas antigas.

create table if not exists public.configuracao_loja (
  id boolean primary key default true check (id = true),
  fechamento_manual boolean not null default false,
  horarios jsonb not null default '{}'::jsonb,
  atualizado_em timestamptz not null default now()
);

insert into public.configuracao_loja (id, fechamento_manual, horarios)
values (
  true,
  false,
  '{
    "0":{"aberto":false,"inicio":"11:00","fim":"15:00"},
    "1":{"aberto":true,"inicio":"11:00","fim":"15:00"},
    "2":{"aberto":true,"inicio":"11:00","fim":"15:00"},
    "3":{"aberto":true,"inicio":"11:00","fim":"15:00"},
    "4":{"aberto":true,"inicio":"11:00","fim":"15:00"},
    "5":{"aberto":true,"inicio":"11:00","fim":"15:00"},
    "6":{"aberto":true,"inicio":"11:00","fim":"15:00"}
  }'::jsonb
)
on conflict (id) do nothing;

create table if not exists public.produtos_disponibilidade_v2 (
  chave text primary key,
  disponivel boolean not null default true,
  atualizado_em timestamptz not null default now()
);

alter table public.configuracao_loja enable row level security;
alter table public.produtos_disponibilidade_v2 enable row level security;

drop policy if exists "Publico pode consultar configuracao da loja" on public.configuracao_loja;
create policy "Publico pode consultar configuracao da loja"
on public.configuracao_loja for select
to anon, authenticated
using (true);

drop policy if exists "Administrador gerencia configuracao da loja" on public.configuracao_loja;
create policy "Administrador gerencia configuracao da loja"
on public.configuracao_loja for all
to authenticated
using (auth.jwt() ->> 'email' = 'mariacaruloja@gmail.com')
with check (auth.jwt() ->> 'email' = 'mariacaruloja@gmail.com');

drop policy if exists "Publico pode consultar disponibilidade" on public.produtos_disponibilidade_v2;
create policy "Publico pode consultar disponibilidade"
on public.produtos_disponibilidade_v2 for select
to anon, authenticated
using (true);

drop policy if exists "Administrador gerencia disponibilidade" on public.produtos_disponibilidade_v2;
create policy "Administrador gerencia disponibilidade"
on public.produtos_disponibilidade_v2 for all
to authenticated
using (auth.jwt() ->> 'email' = 'mariacaruloja@gmail.com')
with check (auth.jwt() ->> 'email' = 'mariacaruloja@gmail.com');

grant select on public.configuracao_loja to anon, authenticated;
grant select on public.produtos_disponibilidade_v2 to anon, authenticated;
grant insert, update, delete on public.configuracao_loja to authenticated;
grant insert, update, delete on public.produtos_disponibilidade_v2 to authenticated;
