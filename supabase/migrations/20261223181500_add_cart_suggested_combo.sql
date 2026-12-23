create table if not exists public.combo_sugerido_config (
  id text primary key,
  activa boolean not null default false,
  fecha_inicio date not null default current_date,
  fecha_fin date not null default current_date,
  coca_producto_id uuid references public.productos(id) on delete set null,
  postre_producto_id uuid references public.productos(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (fecha_fin >= fecha_inicio)
);

insert into public.combo_sugerido_config (id, activa, fecha_inicio, fecha_fin)
values ('cart', false, current_date, current_date)
on conflict (id) do nothing;

alter table public.combo_sugerido_config enable row level security;

drop policy if exists "Public can read enabled cart combo" on public.combo_sugerido_config;
create policy "Public can read enabled cart combo"
  on public.combo_sugerido_config for select
  using (activa or auth.role() = 'authenticated');

drop policy if exists "Authenticated admins manage cart combo" on public.combo_sugerido_config;
create policy "Authenticated admins manage cart combo"
  on public.combo_sugerido_config for all
  to authenticated
  using (true)
  with check (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.combo_sugerido_config;
  end if;
exception
  when duplicate_object then null;
end;
$$;
