# Arquitectura

## Una sola aplicación

El panel vive dentro de la misma app Next.js que la web pública, bajo `/admin`. No hay un segundo
proyecto ni un segundo despliegue. La web pública no importa nada del panel.

```
app/
  (páginas públicas sin cambios)
  robots.ts                      ← Disallow /admin
  admin/
    layout.tsx                   ← noindex, manifest, tema .admin-root, Toaster
    admin.css                    ← variables de tema del panel
    login/ recuperar/ restablecer/ auth/callback/   ← acceso (públicas dentro de /admin)
    manifest.webmanifest/route.ts
    (panel)/                     ← grupo protegido: requireAdmin + AdminShell
      page.tsx                   ← LA pantalla: calendario + avisos + panel según la URL
      cobros/exportar/route.ts   ← CSV
      agenda/ alumnos/ alumnos/[id]/ cobros/ ajustes/   ← sólo redirigen a su panel
    actions/                     ← Server Actions ('use server')
components/admin/                ← componentes del panel (calendar.tsx, lesson-card.tsx, diálogos…)
components/admin/panels/         ← paneles de servidor que se abren sobre el calendario
lib/admin/                       ← lógica pura (fechas, dinero, WhatsApp, CSV) y consultas
lib/supabase/                    ← clientes de Supabase (servidor, navegador, middleware) y tipos
middleware.ts                    ← sólo /admin
supabase/                        ← config local, migraciones, seed y pruebas pgTAP
tests/unit, tests/e2e            ← Vitest y Playwright
```

## Capas de seguridad (de fuera a dentro)

1. **Middleware** (`middleware.ts` → `lib/supabase/middleware.ts`): sólo se ejecuta en `/admin`.
   Refresca la sesión, redirige a `/admin/login?next=…` si no hay usuario y añade cabeceras
   `X-Robots-Tag: noindex`, `Cache-Control: private, no-store`, `X-Frame-Options: DENY`.
2. **Servidor**: cada página del grupo `(panel)` llama a `requireAdmin()` (`lib/admin/context.ts`),
   que verifica el usuario con `auth.getUser()` y su pertenencia a un espacio de trabajo. Cada
   Server Action pasa por `runAction()` (`app/admin/actions/shared.ts`): valida la entrada con Zod,
   vuelve a comprobar la sesión y traduce los errores de base de datos a mensajes claros.
3. **Base de datos**: RLS en todas las tablas por pertenencia al espacio de trabajo. Las tablas de
   dinero son de sólo lectura para el cliente; sólo se escriben mediante funciones
   `SECURITY DEFINER` que comprueban la pertenencia, bloquean al alumno (`FOR UPDATE`), aplican
   claves de idempotencia y dejan rastro en `audit_logs`.

La seguridad real está en la capa 3: aunque alguien llamara a la API de Supabase directamente con
una sesión válida, no podría crear un pago incoherente ni ver datos de otro espacio.

## Flujo de una acción (ejemplo: finalizar clase)

```
FinishLessonDialog (cliente)
  → genera una clave de idempotencia al abrir el diálogo
  → finishLessonAction (Server Action, Zod)
    → supabase.rpc('finish_lesson', …)       ← transacción única en Postgres
        bloquea alumno y clase, comprueba estado,
        crea cargo / pago / consumo de bono, reparte pagos (FIFO),
        guarda la respuesta con la clave de idempotencia
  → revalidatePath('/admin', 'layout')
  → toast con el resultado; si se repite el envío, devuelve la misma respuesta
```

## Una pantalla con paneles

`app/admin/(panel)/page.tsx` siempre pinta el calendario (`components/admin/calendar.tsx`) y, si la
URL lo pide, un panel encima: `?alumno=<id>`, `?panel=alumnos|cobros|ajustes|pendientes|contactos|importar`. Los
paneles son componentes de servidor (consultan Supabase directamente) envueltos en `PanelSheet`
(cliente), que al cerrarse vuelve a la URL del calendario conservando vista y fecha (`v`, `d`).
Los enlaces se construyen con `lib/admin/panel-href.ts` / `usePanelLinks()`. Con más de una persona
dando clases, la cuenta maestra y la gerente filtran el calendario por profesor (`?prof=<id>`, se
conserva al abrir paneles). El equipo se gestiona en Ajustes → Equipo; los profesores sólo ven
Ajustes → Cuenta (ver «Equipo y roles» en `SECURITY.md`).

## Decisiones clave

| Decisión | Motivo |
| --- | --- |
| Supabase (Postgres + Auth + RLS) | Pedido en el encargo; transacciones reales y seguridad en la base de datos |
| Server Actions en vez de rutas API | Menos código, validación y autorización en el servidor, sin exponer claves |
| Sin `service_role` en la app (con una excepción) | La app usa la clave pública y la sesión del usuario. Excepción: `lib/supabase/admin.ts` (`server-only`) sólo para Zoom/Meet y Google Calendar: el webhook de Zoom, que llega sin sesión, los tokens cifrados y la copia de clases a Google. También la usa `scripts/create-admin.mjs` en local |
| Videollamadas por proveedor | `lib/integrations/*`: módulos puros (`config`, `crypto`, `zoom`, `google`, `attendance`, probados con Vitest) y de servidor (`store`, `service`). Rutas `app/admin/integraciones/[provider]/{conectar,callback}` y `app/api/integraciones/zoom/webhook` |
| Copia a Google Calendar | `lib/integrations/google-calendar.ts` (puro: eventos, plan de cambios, API) y `calendar-sync.ts` (servidor). Triggers marcan `calendar_sync_state`; se copia con `after()` tras cada acción y al abrir el calendario. Rutas `app/admin/integraciones/calendario/{conectar,callback}` |
| Clases recurrentes materializadas | Cada clase es una fila editable; la serie genera filas hasta un horizonte (84 días) de forma idempotente (`unique(series_id, original_start)`) |
| Horas locales + zona horaria | Las series guardan hora local y `Europe/Madrid`; Postgres convierte a UTC día a día, así el cambio de hora no mueve las clases |
| Utilidades de fecha propias (`Intl`) | Sin dependencia nueva; `date-fns` 4 ya está, pero la conversión de zonas necesita `Intl` |
| Dinero en céntimos enteros | Sin errores de coma flotante; el texto escrito se analiza como cadena |
| Sin service worker | Para no guardar en caché del dispositivo datos personales ni económicos. Sólo manifest (instalable) |
| Tema del panel con `.admin-root` y `body:has(.admin-root)` | Los diálogos se montan en un portal fuera del árbol; así heredan el tema sin tocar los estilos públicos |
| `NEXT_DIST_DIR` opcional | Permite un segundo servidor de desarrollo en la misma carpeta sin pisar `.next` |
| Una sola pantalla (calendario) y paneles por URL | Petición expresa: control simple desde una interfaz tipo calendario. Paneles por URL para que "atrás" los cierre y se puedan recargar |
| Clases individuales (un alumno por clase) | El negocio es de clases particulares. Las clases en grupo quedan en el roadmap (`lesson_participants`) |
