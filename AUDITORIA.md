## Alcance

Esto es una auditoría estática del repositorio: no consulté la base Supabase activa ni los logs del proyecto. Por eso puedo verificar qué hace el código y qué policies define la migración, pero no confirmar qué migraciones se aplicaron en producción ni cuál fue la respuesta concreta de Supabase. No modifiqué archivos ni generé SQL.

## 1. Mapa de la sección

**Admin**
- [AdminPanel.tsx](/workspaces/app.pedidos-premium/src/pages/AdminPanel.tsx) contiene la sección “Juegos y Promociones”: los controles del juego de puntos y la configuración de pestañas.
- [JuegosPromocionesConfigManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/JuegosPromocionesConfigManager.tsx) edita el nombre de la sección y qué pestañas se ven.
- [PromotionManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/PromotionManager.tsx) administra las promos fijas.
- [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx) administra el combo que se recomienda dentro del carrito.
- El mismo [AdminPanel.tsx](/workspaces/app.pedidos-premium/src/pages/AdminPanel.tsx) guarda los ajustes del juego de puntos y acredita puntos cuando corresponde.

**App del cliente**
- La ruta `/` muestra [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). Ahí se cargan promociones, combo del carrito, pestañas, puntos e invitaciones.
- [routes/index.tsx](/workspaces/app.pedidos-premium/src/routes/index.tsx) conecta `/` con `HomeCliente` y `/admin` con `AdminPanel`.
- [ClientApp.tsx](/workspaces/app.pedidos-premium/src/pages/ClientApp.tsx) existe, pero no es la pantalla conectada a `/` en las rutas actuales.

## 2. Mapa de tablas

Las columnas de las tablas nuevas aparecen definidas en [20261224100000_connect_juegos_promociones_real_tables.sql](/workspaces/app.pedidos-premium/supabase/migrations/20261224100000_connect_juegos_promociones_real_tables.sql). Importante: se usa `CREATE TABLE IF NOT EXISTS`; si esas tablas ya existían, esa instrucción no las transforma ni garantiza que tengan esas columnas.

| Tabla | Qué guarda y columnas definidas | Código que la lee/escribe |
|---|---|---|
| `promos_fijas` | Promo: `id`, `nombre`, `descripcion`, `precio`, `fecha_inicio`, `fecha_fin`, `activa`, `fecha_creacion`. | Admin lee, crea, actualiza y elimina en [PromotionManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/PromotionManager.tsx). Cliente lee las activas en [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `promos_fijas_productos` | Productos asociados: `id`, `promo_id`, `producto_id`, `cantidad`. `promo_id` referencia a `promos_fijas.id`; al borrar la promo, la migración declara borrado en cascada. | Admin carga las asociaciones, y al guardar reemplaza las filas asociadas. Cliente también las lee, pero al mostrar/agregar la promo al carrito usa el nombre, la descripción y el precio de la promo, no esas asociaciones. |
| `combos_sugeridos` | Cabecera del combo: `id`, `nombre`, `descripcion`, `precio`, `producto_disparador`, `fecha_inicio`, `fecha_fin`, `activa`, `fecha_creacion`. | Admin carga el combo más nuevo para el disparador `Mila,Muzza` y lo guarda con `upsert`, en [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx). Cliente lee combos activos con ese disparador en [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `combos_sugeridos_productos` | Productos asociados: `id`, `combo_id`, `producto_id`, `cantidad`. `combo_id` referencia a `combos_sugeridos.id`. | Admin guarda y limpia asociaciones en [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx). Cliente lee los productos asociados en [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `juegos_promociones_config` | Pestañas y título: `id`, `seccion_nombre`, `pestana_puntos_activa`, `pestana_promos_activa`, `pestana_invitados_activa`, `fecha_actualizacion`. | Admin lee/guarda en [JuegosPromocionesConfigManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/JuegosPromocionesConfigManager.tsx); cliente lee y aplica la configuración en [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `tienda_config` | Ajustes del juego de puntos usados aquí: `id`, `puntos_juego_activo`, `puntos_requeridos`, `puntos_premio_producto_id` y `updated_at`. | Admin actualiza esos ajustes en [AdminPanel.tsx](/workspaces/app.pedidos-premium/src/pages/AdminPanel.tsx); cliente los usa en [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `historial_puntos` | Historial: `id`, `telefono_cliente`, `usuario_id`, `puntos`, `motivo`, `invitacion_id`, `fecha`. | Admin inserta puntos al completar pedidos en [AdminPanel.tsx](/workspaces/app.pedidos-premium/src/pages/AdminPanel.tsx). Cliente consulta el saldo; los RPC de canje e invitaciones también escriben aquí, desde [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `invitaciones` | Invitaciones y estado: `id`, `codigo_invitador`, `telefono_invitador`, `telefono_invitado`, `usuario_invitador_id`, `usuario_invitado_id`, `primer_pedido_realizado`, `puntos_entregados`, `puntos_cantidad`, `fecha_invitacion`, `fecha_primer_pedido`. | Los RPC de invitaciones leen/escriben esta tabla; el cliente los llama desde [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx). |
| `productos` | El flujo usa `id`, `nombre`, `descripcion`, `precio` y `disponible` para elegir y mostrar productos. | Los dos gestores reciben productos del admin; el cliente consulta el menú y resuelve los IDs de las asociaciones por nombre. |
| `pedidos` | Para invitaciones, la función SQL consulta `id`, `cliente_telefono` y `created_at`. | Lo consulta la lógica de invitaciones definida en la migración citada arriba. |

**¿Hay duplicadas o viejas?** No encontré referencias actuales a nombres alternativos de tablas de promos o combos. Dos migraciones anteriores están explícitamente retiradas y son no-op: [20261223120000_add_promotions_and_referrals.sql](/workspaces/app.pedidos-premium/supabase/migrations/20261223120000_add_promotions_and_referrals.sql) y [20261223181500_add_cart_suggested_combo.sql](/workspaces/app.pedidos-premium/supabase/migrations/20261223181500_add_cart_suggested_combo.sql). No son tablas viejas activas según el código.

Sí hay **dos lugares distintos para ajustes relacionados con Juegos**: `tienda_config` configura puntos y premio; `juegos_promociones_config` configura el título y las pestañas. Son responsabilidades distintas, no una duplicación evidente. En cambio, la tabla de combos **permite filas múltiples para el mismo disparador**: la migración no define unicidad para `producto_disparador`.

## 3. Por qué puede fallar editar una promo

El flujo del lápiz es:

1. Al cargar el gestor, [PromotionManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/PromotionManager.tsx) consulta las promos, las filas de `promos_fijas_productos` y los nombres de productos. Combina las asociaciones en memoria.
2. El lápiz llama a `editPromotion(promotion)`. **No vuelve a consultar Supabase**: copia a un formulario la promo que ya está cargada, incluyendo su `id` y los productos asociados.
3. Al guardar, si ese `id` existe, el código hace `UPDATE promos_fijas ... WHERE id = promotionId`; no hace `INSERT`. Después borra las asociaciones anteriores de ese `promo_id` e inserta las nuevas. El alta, en cambio, sí hace `INSERT`.
4. Si falla una operación, el `catch` registra el objeto de error con `console.error`, pero al usuario solo le muestra “No se pudo guardar la promoción.”. Está en [PromotionManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/PromotionManager.tsx), en el manejo del guardado y su `catch`.

**No veo en el código que el lápiz pierda o cambie el ID**, ni que el guardado de edición esté haciendo un alta accidental. Tampoco puedo decir cuál fue el **error exacto** de Supabase: no hay respuesta de la base ni log de ejecución en el repositorio. El detalle se conserva en la consola del navegador si se inspecciona allí; se pierde en el mensaje visible de la interfaz.

Hay una fragilidad adicional: el `UPDATE` de la promo no pide la fila afectada ni comprueba que realmente se actualizó. Si una policy de RLS deja pasar cero filas, ese llamado puede no informar un error aunque no haya actualizado nada. Esto es una posibilidad dependiente de las policies desplegadas, no prueba de que sea lo que ocurrió.

También hay una incertidumbre estructural: las migraciones crean las tablas “si no existen”, pero no verifican que una tabla previa tenga la estructura esperada. Si la base activa ya tenía otra definición, el código podría estar hablando con una tabla cuyo esquema no coincide con lo que asume el gestor.

## 4. Por qué puede no aparecer la recomendación del carrito

**Qué guarda el admin:** [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx) guarda en `combos_sugeridos` el nombre, descripción, precio calculado sumando los dos productos elegidos, el disparador fijo `Mila,Muzza`, las fechas y el estado. Luego guarda en `combos_sugeridos_productos` los IDs elegidos y cantidad `1`.

**Qué lee el cliente:** [HomeCliente.tsx](/workspaces/app.pedidos-premium/src/pages/HomeCliente.tsx) consulta esas mismas dos tablas y esas mismas columnas de asociación. No encontré una discrepancia de nombre de tabla entre lo que guarda el admin y lo que lee el cliente.

Pero el cliente aplica condiciones más estrictas que el admin:

- Solo busca combos `activa = true` con disparador exactamente `Mila,Muzza`.
- Solo muestra uno dentro de sus fechas.
- Solo muestra la sugerencia si el carrito contiene algo cuyo nombre o descripción incluye “mila”, “muzza” o “muzzarella”.
- Busca dentro de los productos asociados uno cuyo **nombre** contenga “coca” y otro cuyo nombre coincida con una lista fija de postres.
- El admin permite elegir dos productos distintos, pero no valida que sus nombres cumplan esas reglas del cliente.

Además, la selección de fila puede divergir: el admin carga la fila más nueva para ese disparador aunque esté inactiva o fuera de fecha; el cliente busca entre las activas y toma la primera que esté vigente. Como no hay unicidad por disparador, puede haber varios combos y el admin y el cliente no necesariamente están editando/mostrando la misma fila. También el cliente no usa el precio guardado del combo para el carrito: agrega los dos productos individualmente al precio normal del menú.

**Error exacto al guardar:** tampoco se puede recuperar del código. El `catch` de [CartComboManager.tsx](/workspaces/app.pedidos-premium/src/components/admin/CartComboManager.tsx) registra el error en consola pero muestra un mensaje genérico. El `upsert` principal y el de productos están en ese mismo archivo; el código fuente no contiene una respuesta de Supabase de una ejecución real.

**Causa comprobable en el código:** guardar en las tablas correctas no basta para que se muestre. La visibilidad depende de disparador, fechas, estado, contenido del carrito y nombres de producto; además, si hay filas duplicadas, la selección del admin y del cliente puede apuntar a registros distintos. Eso explica cómo puede “guardarse” sin verse, pero no identifica el error exacto que ocurrió en la base.

## 5. Policies y permisos

La migración [20261224110000_admin_juegos_promociones_policies.sql](/workspaces/app.pedidos-premium/supabase/migrations/20261224110000_admin_juegos_promociones_policies.sql) habilita RLS y concede `SELECT`, `INSERT`, `UPDATE` y `DELETE` a `anon` y `authenticated` para las cinco tablas principales: `juegos_promociones_config`, ambas de promos y ambas de combos. También crea una policy `FOR ALL` con `USING (true)` y `WITH CHECK (true)`.

- Si esa migración está aplicada, **no parece haber una policy que bloquee esas operaciones** para esos roles.
- Esa policy no distingue administradores de clientes: concede escritura amplia también al rol anónimo. Es un problema de permisos, aunque no prueba la causa del fallo reportado.
- La migración no define policies para `invitaciones` ni `historial_puntos`. Las funciones RPC están otorgadas a `anon` y `authenticated`, pero los accesos directos del cliente al historial y del admin al insertar puntos dependen de las policies efectivas de esas tablas.
- La configuración de puntos usa `tienda_config`; esa tabla tiene RLS habilitado en una migración anterior, pero en las migraciones versionadas consultadas no encontré policies para ella. Su acceso depende de configuración externa o previa.
- No puedo confirmar qué de esto está vigente en la base real sin inspeccionar el proyecto Supabase y su historial de migraciones.

## 6. Conclusión

**El problema de fondo, en tres frases:** El código de edición de promos sí carga el ID original y usa `UPDATE`, pero oculta el detalle del error en la interfaz y no comprueba que el UPDATE afectó una fila. El combo se guarda y se lee desde las tablas esperadas, pero admin y cliente seleccionan las filas con criterios distintos y el cliente además exige fechas, estado, disparador, carrito y nombres de productos compatibles. Sin el esquema, las policies aplicadas y el error real de Supabase no se puede atribuir con certeza el fallo a una única causa de base de datos.

**Qué sobra o está duplicado:** No hay evidencia en el código de tablas alternativas antiguas que se estén pisando. Las dos migraciones retiradas son archivos históricos no-op; no conviene borrar a ciegas migraciones que quizá ya se aplicaron. Lo que sí puede estar duplicado son **filas** de combos para el mismo disparador, porque el esquema no lo impide.

**Plan limpio, sin parchear a ciegas:**
1. Comparar el esquema real y el historial de migraciones aplicadas con las columnas esperadas por el código.
2. Capturar el error completo de Supabase al editar y al guardar combo; distinguir error de permiso, columna/esquema o datos.
3. Revisar si hay combos repetidos y acordar una única regla de selección para admin y cliente.
4. Definir qué tipos de productos admite un combo para que el admin y la pantalla del cliente validen lo mismo.
5. Revisar por separado policies de lectura y escritura; restringir la escritura administrativa en vez de dejarla abierta al rol anónimo.
6. Recién después decidir qué datos o migraciones requieren limpieza, sin borrar tablas ni registros hasta confirmar dependencias.
