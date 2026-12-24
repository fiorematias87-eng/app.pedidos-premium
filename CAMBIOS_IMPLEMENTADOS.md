Hecho. Los tres cambios quedaron implementados:

- Los dos gestores muestran `message`, `code` y `details` del error. Editar una promo ahora valida las filas devueltas por el `UPDATE`; si no devuelve ninguna, muestra: “UPDATE no tocó ninguna fila, posible problema de RLS o id”.
- Admin y cliente consultan el combo por `Mila,Muzza`, ordenan por fecha descendente y desempatan por ID descendente, limitando a una fila. Al guardar, el admin elimina los duplicados anteriores.
- Los selectores del admin filtran productos disponibles igual que el cliente. La lista de postres usa esta regex exacta: `/postre|flan|helado|bud[ií]n|torta|brownie|mousse|chocotorta|tiramis[uú]/i` —postre, flan, helado, budín/budin, torta, brownie, mousse, chocotorta y tiramisú/tiramisu—. Si falta Coca o Postre elegible, muestra el aviso solicitado.

**Archivos tocados en esta tarea:**
- [PromotionManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/PromotionManager.tsx)
- [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx)
- [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx)
- [20261224120000_unique_combo_sugerido_por_disparador.sql](/workspaces/app.pedidos-premium/supabase/migrations/20261224120000_unique_combo_sugerido_por_disparador.sql) —creada, **no ejecutada**; conserva el combo más reciente, elimina duplicados y agrega unicidad.

**Verificación:** `npm run build` pasó. `npx tsc --noEmit` reportó errores en archivos ajenos a estos cambios (`DeliveryPanel.tsx`, `api.ts` y `delivery.ts`). `AUDITORIA.md` sigue intacto de la tarea anterior.
