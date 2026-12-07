-- Maria Caru | Catálogo central de produtos (etapa 1)
-- Execute no Supabase SQL Editor. Esta migração NÃO altera nem apaga pedidos,
-- horários ou a tabela de disponibilidade já existente.
-- A etapa de integração do site/painel será feita em arquivos separados.

create table if not exists public.menu_products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  category text not null check (category in ('pratos','marmitas','bebidas')),
  image_path text,
  price_mode text not null default 'single' check (price_mode in ('single','sizes')),
  price_single numeric(10,2),
  prices jsonb not null default '{}'::jsonb,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_products_prices_object check (jsonb_typeof(prices) = 'object'),
  constraint menu_products_valid_price check (
    (price_mode = 'single' and price_single is not null and price_single >= 0)
    or
    (price_mode = 'sizes' and prices ? 'P' and prices ? 'M' and prices ? 'G')
  )
);

create index if not exists menu_products_active_order_idx
  on public.menu_products (active, sort_order, name);

alter table public.menu_products enable row level security;

drop policy if exists "Public can read active Maria Caru products" on public.menu_products;
create policy "Public can read active Maria Caru products"
  on public.menu_products for select to anon, authenticated
  using (active = true or lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com');

drop policy if exists "Maria Caru manager manages products" on public.menu_products;
create policy "Maria Caru manager manages products"
  on public.menu_products for all to authenticated
  using (lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com')
  with check (lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com');

grant select on public.menu_products to anon, authenticated;
grant insert, update, delete on public.menu_products to authenticated;

-- Cadastro inicial: somente os produtos que constam no cardápio público atual.
-- ON CONFLICT preserva alterações feitas posteriormente no painel.
insert into public.menu_products
  (slug, name, description, category, image_path, price_mode, price_single, prices, active, sort_order)
values
  ('parmegiana-de-frango', 'Parmegiana de frango', 'Tradicional e cheia de sabor.', 'pratos', 'images/Parmegiana.png', 'sizes', null, '{"P":18,"M":22,"G":35}'::jsonb, true, 10),
  ('panqueca-de-frango', 'Panqueca de frango', 'Clássica e irresistível.', 'pratos', 'images/Panqueca Frango.png', 'sizes', null, '{"P":18,"M":22,"G":35}'::jsonb, true, 20),
  ('panqueca-de-carne', 'Panqueca de carne', 'Um clássico irresistível.', 'pratos', 'images/panqueca.png', 'sizes', null, '{"P":18,"M":22,"G":35}'::jsonb, true, 30),
  ('marmita-calabresa-acebolada', 'Marmita de calabresa acebolada', 'Uma opção caseira e bem servida.', 'marmitas', 'images/calabresa.png', 'single', 12, '{}'::jsonb, true, 40),
  ('marmita-file-frango', 'Marmita de filé de frango', 'Uma opção leve e saborosa.', 'marmitas', 'images/file-frango.png', 'single', 12, '{}'::jsonb, true, 50),
  ('marmita-omelete', 'Marmita de omelete', 'Simples, gostosa e preparada na hora.', 'marmitas', 'images/omelete.png', 'single', 12, '{}'::jsonb, true, 60),
  ('suco-abacaxi', 'Suco de abacaxi', 'Feito na hora com fruta selecionada.', 'bebidas', null, 'single', 6, '{}'::jsonb, true, 70),
  ('refrigerantes', 'Refrigerantes', 'Informe o sabor desejado.', 'bebidas', null, 'single', 6, '{}'::jsonb, true, 80)
on conflict (slug) do nothing;

-- Bucket público para leitura das fotos. Upload/alteração/exclusão somente pelo gestor.
insert into storage.buckets (id, name, public)
values ('menu-products', 'menu-products', true)
on conflict (id) do update set public = true;

drop policy if exists "Public reads Maria Caru product photos" on storage.objects;
create policy "Public reads Maria Caru product photos"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'menu-products');

drop policy if exists "Maria Caru manager uploads product photos" on storage.objects;
create policy "Maria Caru manager uploads product photos"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'menu-products' and lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com');

drop policy if exists "Maria Caru manager updates product photos" on storage.objects;
create policy "Maria Caru manager updates product photos"
  on storage.objects for update to authenticated
  using (bucket_id = 'menu-products' and lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com')
  with check (bucket_id = 'menu-products' and lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com');

drop policy if exists "Maria Caru manager deletes product photos" on storage.objects;
create policy "Maria Caru manager deletes product photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'menu-products' and lower(coalesce(auth.jwt() ->> 'email','')) = 'mariacaruloja@gmail.com');


-- Disponibilidade por produto/variante (inclui produtos criados futuramente)
create table if not exists public.menu_product_availability (
  product_id uuid not null references public.menu_products(id) on delete cascade,
  variant text not null check (variant in ('unico','P','M','G')),
  available boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key(product_id,variant)
);
alter table public.menu_product_availability enable row level security;
drop policy if exists "Public reads active product availability" on public.menu_product_availability;
create policy "Public reads active product availability" on public.menu_product_availability for select to anon,authenticated using (exists(select 1 from public.menu_products p where p.id=product_id and p.active=true) or lower(coalesce(auth.jwt()->>'email',''))='mariacaruloja@gmail.com');
drop policy if exists "Manager manages product availability" on public.menu_product_availability;
create policy "Manager manages product availability" on public.menu_product_availability for all to authenticated using (lower(coalesce(auth.jwt()->>'email',''))='mariacaruloja@gmail.com') with check (lower(coalesce(auth.jwt()->>'email',''))='mariacaruloja@gmail.com');
grant select on public.menu_product_availability to anon,authenticated;
grant insert,update,delete on public.menu_product_availability to authenticated;
insert into public.menu_product_availability(product_id,variant,available)
select p.id,v.variant,true from public.menu_products p cross join lateral unnest(case when p.price_mode='sizes' then array['P','M','G']::text[] else array['unico']::text[] end) v(variant)
on conflict(product_id,variant) do nothing;

-- Validação complementar para pedidos feitos pelo cardápio dinâmico.
-- Preserva o bypass presencial já validado pelo administrador e a validação legada.
create or replace function public.validar_pedido_maria_caru()
returns trigger language plpgsql security definer set search_path=public as $$
declare cfg public.configuracao_loja%rowtype; local_now timestamp; day_key text; faixa jsonb; start_time time; end_time time; item jsonb; pid uuid; variant_key text; p public.menu_products%rowtype; is_available boolean;
begin
  if coalesce(new.status,'')='presencial' and lower(coalesce(auth.jwt()->>'email',''))='mariacaruloja@gmail.com' then return new; end if;
  select * into cfg from public.configuracao_loja where id=true;
  if not found then raise exception 'A loja ainda não foi configurada.'; end if;
  if cfg.fechamento_manual then raise exception 'A Maria Caru está temporariamente fechada.'; end if;
  local_now:=now() at time zone 'America/Sao_Paulo'; day_key:=extract(dow from local_now)::int::text; faixa:=cfg.horarios->day_key;
  if faixa is null or coalesce((faixa->>'aberto')::boolean,false)=false then raise exception 'A Maria Caru está fechada neste dia.'; end if;
  start_time:=(faixa->>'inicio')::time; end_time:=(faixa->>'fim')::time;
  if local_now::time<start_time or local_now::time>=end_time then raise exception 'Estamos fora do horário de funcionamento.'; end if;
  if jsonb_typeof(new.itens)='array' then
    for item in select value from jsonb_array_elements(new.itens) loop
      if nullif(item->>'produto_id','') is not null then
        begin pid:=(item->>'produto_id')::uuid; exception when others then raise exception 'Produto inválido no pedido. Atualize o cardápio.'; end;
        variant_key:=coalesce(nullif(item->>'variante',''),'unico');
        select * into p from public.menu_products where id=pid and active=true;
        if not found then raise exception 'Um produto do pedido não está mais disponível.'; end if;
        if (p.price_mode='single' and variant_key<>'unico') or (p.price_mode='sizes' and variant_key not in ('P','M','G')) then raise exception 'Variação inválida para o produto %.',p.name; end if;
        select available into is_available from public.menu_product_availability where product_id=pid and variant=variant_key;
        if is_available is distinct from true then raise exception 'O produto % está esgotado ou indisponível.',p.name; end if;
        if p.price_mode='single' and round(p.price_single,2)<>round((item->>'preco_unitario')::numeric,2) then raise exception 'O preço de % foi atualizado. Atualize o cardápio.',p.name; end if;
        if p.price_mode='sizes' and round((p.prices->>variant_key)::numeric,2)<>round((item->>'preco_unitario')::numeric,2) then raise exception 'O preço de % foi atualizado. Atualize o cardápio.',p.name; end if;
      else
        -- Compatibilidade com versões antigas do site que ainda enviem itens sem UUID.
        if lower(trim(coalesce(item->>'nome',''))) in ('marmita de calabresa acebolada','marmita de filé de frango','marmita de file de frango','marmita de omelete','suco de abacaxi') or lower(trim(coalesce(item->>'nome',''))) like 'refrigerante%' then
          variant_key:=case lower(trim(coalesce(item->>'nome',''))) when 'marmita de calabresa acebolada' then 'calabresa-unico' when 'marmita de filé de frango' then 'file-frango-unico' when 'marmita de file de frango' then 'file-frango-unico' when 'marmita de omelete' then 'omelete-unico' when 'suco de abacaxi' then 'suco-abacaxi-unico' else 'refrigerantes-unico' end;
          if exists(select 1 from public.produtos_disponibilidade_v2 d where d.chave=variant_key and d.disponivel=false) then raise exception 'O item % está esgotado.',item->>'nome'; end if;
        end if;
      end if;
    end loop;
  end if;
  return new;
end; $$;
drop trigger if exists trg_validar_pedido_maria_caru on public.pedidos;
create trigger trg_validar_pedido_maria_caru before insert on public.pedidos for each row execute function public.validar_pedido_maria_caru();
