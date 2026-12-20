alter table public.productos
  add column if not exists variantes jsonb not null default '[]'::jsonb;
