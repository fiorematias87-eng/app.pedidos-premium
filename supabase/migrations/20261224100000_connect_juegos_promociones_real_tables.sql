create table if not exists public.promos_fijas (
  id bigint generated always as identity primary key,
  nombre varchar(100) not null,
  descripcion text not null,
  precio numeric(10, 2) not null,
  fecha_inicio date not null,
  fecha_fin date not null,
  activa boolean default true,
  fecha_creacion timestamptz default now()
);

create table if not exists public.promos_fijas_productos (
  id bigint generated always as identity primary key,
  promo_id bigint not null references public.promos_fijas(id) on delete cascade,
  producto_id text not null,
  cantidad int default 1
);

create table if not exists public.combos_sugeridos (
  id bigint generated always as identity primary key,
  nombre varchar(100) not null,
  descripcion text not null,
  precio numeric(10, 2) not null,
  producto_disparador text not null,
  fecha_inicio date not null,
  fecha_fin date not null,
  activa boolean default true,
  fecha_creacion timestamptz default now()
);

create table if not exists public.combos_sugeridos_productos (
  id bigint generated always as identity primary key,
  combo_id bigint not null references public.combos_sugeridos(id) on delete cascade,
  producto_id text not null,
  cantidad int default 1
);

create table if not exists public.juegos_promociones_config (
  id bigint generated always as identity primary key,
  seccion_nombre varchar(100) default 'Juegos y Promociones',
  pestana_puntos_activa boolean default true,
  pestana_promos_activa boolean default true,
  pestana_invitados_activa boolean default true,
  fecha_actualizacion timestamptz default now()
);

create table if not exists public.invitaciones (
  id bigint generated always as identity primary key,
  codigo_invitador varchar(20) not null,
  telefono_invitador text not null,
  telefono_invitado text null,
  usuario_invitador_id bigint null,
  usuario_invitado_id bigint null,
  primer_pedido_realizado boolean default false,
  puntos_entregados boolean default false,
  puntos_cantidad int default 15,
  fecha_invitacion timestamptz default now(),
  fecha_primer_pedido timestamptz null
);

create table if not exists public.historial_puntos (
  id bigint generated always as identity primary key,
  telefono_cliente text not null,
  usuario_id bigint null,
  puntos int not null,
  motivo varchar(200) not null,
  invitacion_id bigint null references public.invitaciones(id) on delete set null,
  fecha timestamptz default now()
);

insert into public.promos_fijas (nombre, descripcion, precio, fecha_inicio, fecha_fin, activa)
select seed.nombre, seed.descripcion, seed.precio, date '2026-12-23', date '2026-12-31', true
from (values
  ('PROMO 1', '2 Muzza + 1/2 Docena Empanadas (Carne o Pollo)', 29000::numeric),
  ('PROMO 2', '3 Muzza', 27500::numeric),
  ('PROMO 3', '1 Especial + 1 Muzza c/ Huevo + 1 Napo', 41500::numeric),
  ('PROMO 4', '1 Napo Especial + 1 Muzza', 24000::numeric),
  ('PROMO 5', '1 Roquefort + 1 Muzza', 23500::numeric)
) as seed(nombre, descripcion, precio)
where not exists (
  select 1
  from public.promos_fijas existing
  where existing.nombre = seed.nombre
);

alter table public.invitaciones
  alter column usuario_invitador_id drop not null,
  alter column usuario_invitado_id drop not null;

alter table public.historial_puntos
  alter column usuario_id drop not null;

do $$
begin
  if exists (
    select 1
    from public.invitaciones
    where telefono_invitado is null
    group by codigo_invitador
    having count(*) > 1
  ) then
    raise exception 'Hay códigos de invitación con más de una fila pendiente; corregí esos duplicados antes de aplicar esta migración.';
  end if;

  if exists (
    select 1
    from public.invitaciones
    where telefono_invitado is null
    group by telefono_invitador
    having count(*) > 1
  ) then
    raise exception 'Hay invitadores con más de una fila pendiente; corregí esos duplicados antes de aplicar esta migración.';
  end if;

  if exists (
    select 1
    from public.invitaciones
    where telefono_invitado is not null and primer_pedido_realizado
    group by regexp_replace(telefono_invitado, '[^0-9]', '', 'g')
    having count(*) > 1
  ) then
    raise exception 'Hay teléfonos invitados repetidos; revisá esos registros antes de aplicar esta migración.';
  end if;
end;
$$;

create unique index if not exists invitaciones_codigo_pendiente_uq
  on public.invitaciones (codigo_invitador)
  where telefono_invitado is null;

create unique index if not exists invitaciones_invitador_pendiente_uq
  on public.invitaciones (telefono_invitador)
  where telefono_invitado is null;

create unique index if not exists invitaciones_telefono_invitado_uq
  on public.invitaciones ((regexp_replace(telefono_invitado, '[^0-9]', '', 'g')))
  where telefono_invitado is not null and primer_pedido_realizado;

create or replace function public.get_or_create_invite_code(
  p_telefono_invitador text,
  p_nombre text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := regexp_replace(coalesce(p_telefono_invitador, ''), '[^0-9]', '', 'g');
  v_name text := regexp_replace(
    translate(upper(coalesce(p_nombre, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'),
    '[^A-Z0-9]',
    '',
    'g'
  );
  v_existing_code text;
  v_base_code text;
  v_code text;
  v_suffix integer := 0;
begin
  if length(v_phone) < 8 then
    raise exception 'Ingresá un teléfono válido para obtener tu código de invitación.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('invite-phone:' || v_phone, 0));

  if not exists (
    select 1
    from public.pedidos
    where regexp_replace(coalesce(cliente_telefono, ''), '[^0-9]', '', 'g') = v_phone
  ) then
    raise exception 'El código de invitación estará disponible después de tu primer pedido.';
  end if;

  select codigo_invitador
  into v_existing_code
  from public.invitaciones
  where telefono_invitador = v_phone
  order by id
  limit 1;

  if v_existing_code is not null then
    return v_existing_code;
  end if;

  v_base_code := left(coalesce(nullif(v_name, ''), 'CLIENTE'), 12) || right(v_phone, 4);
  v_code := v_base_code;

  loop
    perform pg_advisory_xact_lock(hashtextextended('invite-code:' || v_code, 0));
    exit when not exists (
      select 1
      from public.invitaciones
      where codigo_invitador = v_code
    );
    v_suffix := v_suffix + 1;
    if v_suffix > 9999 then
      raise exception 'No se pudo generar un código de invitación único.';
    end if;
    v_code := left(v_base_code, greatest(length(v_base_code) - 4, 1))
      || lpad(v_suffix::text, 4, '0')
      || right(v_base_code, 4);
  end loop;

  insert into public.invitaciones (
    codigo_invitador,
    telefono_invitador,
    telefono_invitado,
    primer_pedido_realizado,
    puntos_entregados,
    puntos_cantidad
  )
  values (v_code, v_phone, null, false, false, 15);

  return v_code;
end;
$$;

create or replace function public.get_invite_stats(p_telefono_invitador text)
returns table (codigo text, amigos_invitados bigint, puntos_ganados bigint)
language sql
security definer
set search_path = public, pg_temp
as $$
  with customer_phone as (
    select regexp_replace(coalesce(p_telefono_invitador, ''), '[^0-9]', '', 'g') as value
  ),
  code_row as (
    select i.codigo_invitador
    from public.invitaciones i, customer_phone p
    where i.telefono_invitador = p.value
    order by i.id
    limit 1
  )
  select
    code_row.codigo_invitador,
    count(i.id) filter (where i.primer_pedido_realizado and i.telefono_invitado is not null),
    coalesce(sum(h.puntos) filter (where h.motivo = 'Invitación de un amigo'), 0)
  from customer_phone p
  left join public.invitaciones i
    on i.telefono_invitador = p.value
  left join public.historial_puntos h
    on h.telefono_cliente = p.value
   and h.invitacion_id = i.id
   and h.motivo = 'Invitación de un amigo'
  left join code_row on true
  group by code_row.codigo_invitador;
$$;

create or replace function public.process_invitation_first_order(
  p_codigo_invitador text,
  p_telefono_invitado text,
  p_pedido_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_code text := upper(trim(coalesce(p_codigo_invitador, '')));
  v_invited_phone text := regexp_replace(coalesce(p_telefono_invitado, ''), '[^0-9]', '', 'g');
  v_inviter_phone text;
  v_invitation_id bigint;
  v_points integer := 15;
  v_order_created_at timestamptz;
begin
  if v_code = '' or length(v_invited_phone) < 8 then
    return false;
  end if;

  select i.telefono_invitador
  into v_inviter_phone
  from public.invitaciones i
  where i.codigo_invitador = v_code
  order by i.id
  limit 1;

  if v_inviter_phone is null then
    return false;
  end if;
  v_inviter_phone := regexp_replace(v_inviter_phone, '[^0-9]', '', 'g');

  if v_inviter_phone < v_invited_phone then
    perform pg_advisory_xact_lock(hashtextextended('invite-phone:' || v_inviter_phone, 0));
    perform pg_advisory_xact_lock(hashtextextended('invite-phone:' || v_invited_phone, 0));
  else
    perform pg_advisory_xact_lock(hashtextextended('invite-phone:' || v_invited_phone, 0));
    perform pg_advisory_xact_lock(hashtextextended('invite-phone:' || v_inviter_phone, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('invite-code:' || v_code, 0));

  select p.created_at
  into v_order_created_at
  from public.pedidos p
  where p.id = p_pedido_id
    and regexp_replace(coalesce(p.cliente_telefono, ''), '[^0-9]', '', 'g') = v_invited_phone;

  if not found then
    raise exception 'No se encontró el pedido asociado al teléfono invitado.';
  end if;

  if exists (
    select 1
    from public.pedidos p
    where regexp_replace(coalesce(p.cliente_telefono, ''), '[^0-9]', '', 'g') = v_invited_phone
      and (p.created_at, p.id) < (v_order_created_at, p_pedido_id)
  ) then
    return false;
  end if;

  if exists (
    select 1
    from public.invitaciones i
    where regexp_replace(coalesce(i.telefono_invitado, ''), '[^0-9]', '', 'g') = v_invited_phone
      and i.primer_pedido_realizado
  ) then
    return false;
  end if;

  select i.id, i.telefono_invitador, coalesce(i.puntos_cantidad, 15)
  into v_invitation_id, v_inviter_phone, v_points
  from public.invitaciones i
  where i.codigo_invitador = v_code
    and i.telefono_invitado is null
  order by i.id
  limit 1
  for update;

  if not found then
    select i.telefono_invitador
    into v_inviter_phone
    from public.invitaciones i
    where i.codigo_invitador = v_code
    order by i.id
    limit 1;

    if v_inviter_phone is null then
      return false;
    end if;

    insert into public.invitaciones (
      codigo_invitador,
      telefono_invitador,
      telefono_invitado,
      primer_pedido_realizado,
      puntos_entregados,
      puntos_cantidad
    )
    values (v_code, v_inviter_phone, null, false, false, 15)
    returning id into v_invitation_id;
    v_points := 15;
  end if;

  if regexp_replace(v_inviter_phone, '[^0-9]', '', 'g') = v_invited_phone then
    return false;
  end if;

  update public.invitaciones
  set telefono_invitado = v_invited_phone,
      primer_pedido_realizado = true,
      puntos_entregados = true,
      fecha_primer_pedido = v_order_created_at
  where id = v_invitation_id;

  insert into public.historial_puntos (telefono_cliente, puntos, motivo, invitacion_id)
  values
    (regexp_replace(v_inviter_phone, '[^0-9]', '', 'g'), v_points, 'Invitación de un amigo', v_invitation_id),
    (v_invited_phone, v_points, 'Puntos por primer pedido invitado', v_invitation_id);

  insert into public.invitaciones (
    codigo_invitador,
    telefono_invitador,
    telefono_invitado,
    primer_pedido_realizado,
    puntos_entregados,
    puntos_cantidad
  )
  values (v_code, v_inviter_phone, null, false, false, 15);

  return true;
end;
$$;

create or replace function public.redeem_customer_points(
  p_telefono_cliente text,
  p_puntos integer
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_phone text := regexp_replace(coalesce(p_telefono_cliente, ''), '[^0-9]', '', 'g');
  v_balance integer;
begin
  if length(v_phone) < 8 or p_puntos is null or p_puntos <= 0 then
    raise exception 'El teléfono o la cantidad de puntos no son válidos.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('points-phone:' || v_phone, 0));

  select coalesce(sum(puntos), 0)::integer
  into v_balance
  from public.historial_puntos
  where regexp_replace(telefono_cliente, '[^0-9]', '', 'g') = v_phone;

  if v_balance < p_puntos then
    raise exception 'No hay puntos suficientes para este canje.';
  end if;

  insert into public.historial_puntos (telefono_cliente, puntos, motivo)
  values (v_phone, -p_puntos, 'Canje de premio');

  return v_balance - p_puntos;
end;
$$;

revoke all on function public.get_or_create_invite_code(text, text) from public;
revoke all on function public.get_invite_stats(text) from public;
revoke all on function public.process_invitation_first_order(text, text, uuid) from public;
revoke all on function public.redeem_customer_points(text, integer) from public;

grant execute on function public.get_or_create_invite_code(text, text) to anon, authenticated;
grant execute on function public.get_invite_stats(text) to anon, authenticated;
grant execute on function public.process_invitation_first_order(text, text, uuid) to anon, authenticated;
grant execute on function public.redeem_customer_points(text, integer) to anon, authenticated;

do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array[
      'promos_fijas',
      'promos_fijas_productos',
      'combos_sugeridos',
      'combos_sugeridos_productos',
      'juegos_promociones_config',
      'invitaciones',
      'historial_puntos'
    ] loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end;
$$;
