with ranked_combos as (
  select
    id,
    row_number() over (
      partition by producto_disparador
      order by fecha_creacion desc nulls last, id desc
    ) as duplicate_rank
  from public.combos_sugeridos
)
delete from public.combos_sugeridos as combo
using ranked_combos
where combo.id = ranked_combos.id
  and ranked_combos.duplicate_rank > 1;

create unique index if not exists combos_sugeridos_producto_disparador_uq
  on public.combos_sugeridos (producto_disparador);
