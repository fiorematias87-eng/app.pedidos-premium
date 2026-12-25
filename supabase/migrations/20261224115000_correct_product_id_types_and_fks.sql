do $$
declare
  v_table_name text;
  v_column_type text;
  v_row_count bigint;
begin
  foreach v_table_name in array array[
    'promos_fijas_productos',
    'combos_sugeridos_productos'
  ] loop
    execute format('lock table public.%I in access exclusive mode', v_table_name);

    select pg_catalog.format_type(a.atttypid, a.atttypmod)
    into v_column_type
    from pg_catalog.pg_attribute as a
    where a.attrelid = format('public.%I', v_table_name)::regclass
      and a.attname = 'producto_id'
      and a.attnum > 0
      and not a.attisdropped;

    if v_column_type = 'bigint' then
      execute format('select count(*) from public.%I', v_table_name)
      into v_row_count;

      if v_row_count > 0 then
        raise exception 'No se convierte %.producto_id: hay % filas. Revisar y migrar esos datos antes.',
          v_table_name, v_row_count
          using errcode = '55000';
      end if;

      execute format(
        'alter table public.%I alter column producto_id type uuid using producto_id::text::uuid',
        v_table_name
      );
    elsif v_column_type is distinct from 'uuid' then
      raise exception 'Tipo inesperado para %.producto_id: %. Se esperaba bigint o uuid.',
        v_table_name, coalesce(v_column_type, 'columna inexistente')
        using errcode = '55000';
    end if;
  end loop;
end
$$;

do $$
declare
  v_table_name text;
  v_constraint_name text;
  v_child_relation regclass;
  v_child_attnum smallint;
  v_product_attnum smallint;
  v_has_orphans boolean;
  v_has_non_cascade_fk boolean;
  v_has_cascade_fk boolean;
begin
  select a.attnum
  into v_product_attnum
  from pg_catalog.pg_attribute as a
  where a.attrelid = 'public.productos'::regclass
    and a.attname = 'id'
    and a.attnum > 0
    and not a.attisdropped;

  if v_product_attnum is null then
    raise exception 'No se encontró public.productos.id.'
      using errcode = '55000';
  end if;

  foreach v_table_name in array array[
    'promos_fijas_productos',
    'combos_sugeridos_productos'
  ] loop
    v_child_relation := to_regclass(format('public.%I', v_table_name));

    select a.attnum
    into v_child_attnum
    from pg_catalog.pg_attribute as a
    where a.attrelid = v_child_relation
      and a.attname = 'producto_id'
      and a.attnum > 0
      and not a.attisdropped;

    if v_child_attnum is null then
      raise exception 'No se encontró public.%.producto_id.', v_table_name
        using errcode = '55000';
    end if;

    execute format(
      'select exists (
         select 1
         from public.%1$I as link
         left join public.productos as product on product.id = link.producto_id
         where link.producto_id is not null and product.id is null
       )',
      v_table_name
    )
    into v_has_orphans;

    if v_has_orphans then
      raise exception 'No se agrega la FK a public.%: hay producto_id sin producto correspondiente.',
        v_table_name
        using errcode = '23503';
    end if;

    select exists (
      select 1
      from pg_catalog.pg_constraint as c
      where c.conrelid = v_child_relation
        and c.contype = 'f'
        and c.confrelid = 'public.productos'::regclass
        and c.conkey = array[v_child_attnum]::smallint[]
        and c.confkey = array[v_product_attnum]::smallint[]
        and c.confdeltype <> 'c'
    )
    into v_has_non_cascade_fk;

    if v_has_non_cascade_fk then
      raise exception 'Ya existe una FK para public.%.producto_id a productos.id sin ON DELETE CASCADE; requiere revisión.',
        v_table_name
        using errcode = '55000';
    end if;

    select exists (
      select 1
      from pg_catalog.pg_constraint as c
      where c.conrelid = v_child_relation
        and c.contype = 'f'
        and c.confrelid = 'public.productos'::regclass
        and c.conkey = array[v_child_attnum]::smallint[]
        and c.confkey = array[v_product_attnum]::smallint[]
        and c.confdeltype = 'c'
    )
    into v_has_cascade_fk;

    if not v_has_cascade_fk then
      v_constraint_name := v_table_name || '_producto_id_fkey';
      execute format(
        'alter table public.%I add constraint %I foreign key (producto_id) references public.productos(id) on delete cascade',
        v_table_name,
        v_constraint_name
      );
    end if;
  end loop;
end
$$;

do $$
declare
  v_table_name text;
  v_column_name text;
  v_index_name text;
  v_relation regclass;
  v_column_attnum smallint;
begin
  for v_table_name, v_column_name, v_index_name in
    select *
    from (values
      ('promos_fijas_productos', 'producto_id', 'promos_fijas_productos_producto_id_idx'),
      ('promos_fijas_productos', 'promo_id', 'promos_fijas_productos_promo_id_idx'),
      ('combos_sugeridos_productos', 'producto_id', 'combos_sugeridos_productos_producto_id_idx'),
      ('combos_sugeridos_productos', 'combo_id', 'combos_sugeridos_productos_combo_id_idx')
    ) as requested_indexes(table_name, column_name, index_name)
  loop
    v_relation := to_regclass(format('public.%I', v_table_name));

    select a.attnum
    into v_column_attnum
    from pg_catalog.pg_attribute as a
    where a.attrelid = v_relation
      and a.attname = v_column_name
      and a.attnum > 0
      and not a.attisdropped;

    if v_column_attnum is null then
      raise exception 'No se encontró public.%.%.', v_table_name, v_column_name
        using errcode = '55000';
    end if;

    if not exists (
      select 1
      from pg_catalog.pg_index as i
      join pg_catalog.pg_class as index_relation on index_relation.oid = i.indexrelid
      join pg_catalog.pg_am as access_method on access_method.oid = index_relation.relam
      where i.indrelid = v_relation
        and i.indisvalid
        and i.indisready
        and i.indpred is null
        and i.indnkeyatts > 0
        and i.indkey[0] = v_column_attnum
        and access_method.amname = 'btree'
    ) then
      execute format(
        'create index if not exists %I on public.%I (%I)',
        v_index_name,
        v_table_name,
        v_column_name
      );
    end if;
  end loop;
end
$$;
