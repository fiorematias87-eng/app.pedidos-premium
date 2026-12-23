create table if not exists public.promociones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  descripcion text not null default '',
  precio_promocional numeric not null check (precio_promocional >= 0),
  fecha_inicio date not null,
  fecha_fin date not null,
  activa boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio)
);

create table if not exists public.promocion_productos (
  promocion_id uuid not null references public.promociones(id) on delete cascade,
  producto_id uuid not null references public.productos(id) on delete restrict,
  cantidad integer not null default 1 check (cantidad > 0),
  primary key (promocion_id, producto_id)
);

alter table public.pedidos
  add column if not exists codigo_referido text;

create index if not exists pedidos_cliente_telefono_idx
  on public.pedidos (cliente_telefono);

create table if not exists public.puntos_clientes (
  id uuid primary key default gen_random_uuid(),
  telefono text,
  cliente_telefono text,
  puntos integer not null default 0
);

alter table public.puntos_clientes
  add column if not exists telefono text,
  add column if not exists cliente_telefono text,
  add column if not exists puntos integer not null default 0;

update public.puntos_clientes
set telefono = coalesce(nullif(telefono, ''), cliente_telefono),
    cliente_telefono = coalesce(nullif(cliente_telefono, ''), telefono)
where telefono is null or telefono = '' or cliente_telefono is null or cliente_telefono = '';

create table if not exists public.codigos_invitacion (
  cliente_telefono text primary key,
  codigo text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.referidos (
  invitado_telefono text primary key,
  invitador_telefono text not null references public.codigos_invitacion(cliente_telefono),
  codigo text not null,
  primer_pedido_id uuid not null references public.pedidos(id),
  puntos_acreditados integer not null default 15,
  created_at timestamptz not null default now()
);

create index if not exists referidos_invitador_telefono_idx
  on public.referidos (invitador_telefono);

alter table public.promociones enable row level security;
alter table public.promocion_productos enable row level security;
alter table public.codigos_invitacion enable row level security;
alter table public.referidos enable row level security;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.promociones, public.promocion_productos;
  end if;
exception
  when duplicate_object then null;
end;
$$;

drop policy if exists "Public can read active promotions" on public.promociones;
create policy "Public can read active promotions"
  on public.promociones for select
  using (activa or auth.role() = 'authenticated');

drop policy if exists "Authenticated admins manage promotions" on public.promociones;
create policy "Authenticated admins manage promotions"
  on public.promociones for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "Public can read products in active promotions" on public.promocion_productos;
create policy "Public can read products in active promotions"
  on public.promocion_productos for select
  using (
    exists (
      select 1 from public.promociones
      where promociones.id = promocion_productos.promocion_id
        and promociones.activa
    )
    or auth.role() = 'authenticated'
  );

drop policy if exists "Authenticated admins manage promotion products" on public.promocion_productos;
create policy "Authenticated admins manage promotion products"
  on public.promocion_productos for all
  to authenticated
  using (true)
  with check (true);

create or replace function public.get_or_create_invite_code(p_cliente_telefono text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefono text := regexp_replace(coalesce(p_cliente_telefono, ''), '[^0-9]', '', 'g');
  v_codigo text;
begin
  if length(v_telefono) < 8 then
    raise exception 'Se requiere un teléfono válido para crear el código';
  end if;

  insert into public.codigos_invitacion (cliente_telefono, codigo)
  values (v_telefono, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
  on conflict (cliente_telefono) do update
    set cliente_telefono = excluded.cliente_telefono
  returning codigo into v_codigo;

  return v_codigo;
end;
$$;

create or replace function public.get_invite_stats(p_cliente_telefono text)
returns table (codigo text, amigos_invitados bigint, puntos_ganados bigint)
language sql
security definer
set search_path = public
as $$
  select
    codes.codigo,
    count(referrals.invitado_telefono),
    coalesce(sum(referrals.puntos_acreditados), 0)
  from public.codigos_invitacion as codes
  left join public.referidos as referrals
    on referrals.invitador_telefono = codes.cliente_telefono
  where codes.cliente_telefono = regexp_replace(coalesce(p_cliente_telefono, ''), '[^0-9]', '', 'g')
  group by codes.codigo;
$$;

create or replace function public.acreditar_puntos_referido(p_telefono text, p_puntos integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_telefono text := regexp_replace(coalesce(p_telefono, ''), '[^0-9]', '', 'g');
  v_id public.puntos_clientes.id%type;
  v_puntos integer;
begin
  if v_telefono = '' or p_puntos <= 0 then
    return;
  end if;

  perform pg_advisory_xact_lock(hashtext(v_telefono));

  select id, puntos
  into v_id, v_puntos
  from public.puntos_clientes
  where regexp_replace(coalesce(telefono, cliente_telefono, ''), '[^0-9]', '', 'g') = v_telefono
     or regexp_replace(coalesce(cliente_telefono, telefono, ''), '[^0-9]', '', 'g') = v_telefono
  limit 1
  for update;

  if found then
    update public.puntos_clientes
    set puntos = coalesce(v_puntos, 0) + p_puntos,
        telefono = coalesce(nullif(telefono, ''), v_telefono),
        cliente_telefono = coalesce(nullif(cliente_telefono, ''), v_telefono)
    where id = v_id;
  else
    insert into public.puntos_clientes (telefono, cliente_telefono, puntos)
    values (v_telefono, v_telefono, p_puntos);
  end if;
end;
$$;

create or replace function public.acreditar_referido_en_primer_pedido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invitado text := regexp_replace(coalesce(new.cliente_telefono, ''), '[^0-9]', '', 'g');
  v_invitador text;
begin
  if coalesce(trim(new.codigo_referido), '') = '' or v_invitado = '' then
    return new;
  end if;

  if exists (
    select 1
    from public.pedidos as previous_orders
    where previous_orders.id <> new.id
      and regexp_replace(coalesce(previous_orders.cliente_telefono, ''), '[^0-9]', '', 'g') = v_invitado
  ) then
    return new;
  end if;

  select cliente_telefono
  into v_invitador
  from public.codigos_invitacion
  where codigo = upper(trim(new.codigo_referido));

  if v_invitador is null or v_invitador = v_invitado then
    return new;
  end if;

  insert into public.referidos (
    invitado_telefono,
    invitador_telefono,
    codigo,
    primer_pedido_id
  )
  values (
    v_invitado,
    v_invitador,
    upper(trim(new.codigo_referido)),
    new.id
  )
  on conflict (invitado_telefono) do nothing;

  if found then
    perform public.acreditar_puntos_referido(v_invitador, 15);
    perform public.acreditar_puntos_referido(v_invitado, 15);
  end if;

  return new;
end;
$$;

drop trigger if exists pedidos_acreditar_referido on public.pedidos;
create trigger pedidos_acreditar_referido
after insert on public.pedidos
for each row
execute function public.acreditar_referido_en_primer_pedido();

grant execute on function public.get_or_create_invite_code(text) to anon, authenticated;
grant execute on function public.get_invite_stats(text) to anon, authenticated;

insert into public.promociones (nombre, descripcion, precio_promocional, fecha_inicio, fecha_fin, activa)
values
  ('PROMO 1', '2 Muzza + 1/2 Docena Empanadas (Carne o Pollo)', 29000, '2026-12-23', '2026-12-31', true),
  ('PROMO 2', '3 Muzza', 27500, '2026-12-23', '2026-12-31', true),
  ('PROMO 3', '1 Especial + 1 Muzza c/ Huevo + 1 Napo', 41500, '2026-12-23', '2026-12-31', true),
  ('PROMO 4', '1 Napo Especial + 1 Muzza', 24000, '2026-12-23', '2026-12-31', true),
  ('PROMO 5', '1 Roquefort + 1 Muzza', 23500, '2026-12-23', '2026-12-31', true)
on conflict (nombre) do nothing;
