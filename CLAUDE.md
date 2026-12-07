# CLAUDE.md

Guía para agentes que trabajen en este repositorio. Responde siempre en español.

## Qué es

Next.js 15 (App Router) con dos partes en la misma app:
- **Web pública** (`app/page.tsx`, `app/about`, `app/cursos`, `app/contacto`, `components/header.tsx`…).
  **No cambiar su diseño, textos, URLs, SEO ni formularios sin aprobación explícita.**
- **Panel privado** en `/admin` (`app/admin`, `components/admin`, `lib/admin`, `lib/supabase`) sobre
  Supabase. Ver `docs/ARCHITECTURE.md`.

## Comandos

```bash
npm test               # Vitest (tests/unit)
npm run test:db        # pgTAP (supabase/tests) — requiere `supabase start`
npm run test:e2e       # Playwright — requiere `supabase db reset` antes
npm run typecheck      # los 6 errores de components/loading-indicator.tsx son previos
npm run lint:panel     # debe quedar limpio; `npm run lint` tiene errores previos de la web pública
npm run db:types       # tras cambiar migraciones
```

Supabase local usa los puertos **544xx** (API 54421, DB 54422, Studio 54423, Mailpit 54424) para no
chocar con otros proyectos. Instalar con npm (`.npmrc` tiene `legacy-peer-deps`).

## Reglas del panel

- **Una sola pantalla**: todo se controla desde el calendario (`/admin`). Nada de pantallas nuevas
  al mismo nivel: lo nuevo va como acción en la clase/hueco o como panel por URL
  (`components/admin/panels/`, `lib/admin/panel-href.ts`).
- **Dinero**: siempre en céntimos enteros (`lib/admin/money.ts`). Nunca un booleano `paid`.
  Nunca borrar cargos ni pagos: anular con motivo. Toda escritura de dinero va por una función
  `SECURITY DEFINER` en `supabase/migrations/*_functions.sql` (bloqueo del alumno, pertenencia,
  idempotencia, auditoría). Las tablas de dinero son de sólo lectura para `authenticated`.
- **Fechas**: guardar en UTC; series con hora local + zona. Usar `lib/admin/dates.ts`
  (`zonedToUtc`, `todayIso(tz)`…). Nunca `new Date().toISOString().slice(0,10)` para "hoy".
- **Server Actions**: en `app/admin/actions/*.ts` con `runAction(schema, input, fn)`. En un archivo
  `'use server'` todo lo exportado es un endpoint público: las utilidades internas van en
  `lib/admin` con `import 'server-only'`.
- Las páginas no pueden exportar nada más que lo que permite Next (default, `metadata`, etc.).
- No ocultar errores: devolver `{ ok: false, error }` con un mensaje en español (`lib/admin/errors.ts`).
- Estados con texto + color (verde hecho, ámbar pendiente, rojo error, gris secundario).
- Nada de `service_role` en la app, salvo `lib/supabase/admin.ts` para Zoom/Meet y Google Calendar
  (webhook, tokens cifrados y copia de clases), filtrando siempre por un `workspace_id` ya verificado. Nada de datos sensibles en
  `localStorage`. Sin service worker.
- Zoom/Meet (`lib/integrations`): sin variables de entorno quedan "sin configurar" y el panel
  funciona igual. La asistencia sólo informa: nunca finaliza ni cobra. Ver `docs/INTEGRATIONS.md`.
- Google Calendar: sólo del panel a Google (calendario «Clases», permiso `calendar.app.created`).
  Un trigger marca `calendar_sync_state` al cambiar lo que se ve en Google: si una columna nueva de
  `lessons`/`students` sale en el evento, añadirla a esos triggers.
- WhatsApp sólo por `wa.me`; "abierto" no es "enviado".
- Verificación en dos pasos: la exige `private.is_member` en la base de datos (aal2). No crear
  accesos a datos que no pasen por `is_member`/RLS. En el panel sólo es obligatoria para la cuenta
  maestra (rol `owner`); las profesoras (`admin`), opcional. En local `ADMIN_MFA=opcional`.
- Equipo: `owner` (cuenta maestra, no da clases), `manager` (gerente) y `teacher` (sólo sus alumnos,
  `students.teacher_id`). La visibilidad la decide la base de datos (`private.sees_all`,
  `private.can_access_student`); en el servidor, `ctx.seesAll`/`ctx.isOwner` y `managerOnly`/`ownerOnly`
  en las acciones. Ver «Equipo y roles» en `docs/SECURITY.md`.
- Datos personales: nunca en registros (`console.*` con `redactForLog`) ni en el historial. Al
  añadir una columna personal a `students`/`lessons`, añadirla a `private.personal_columns` y a
  `erase_student_personal_data` (migración nueva).
- Nuevas migraciones: archivo nuevo en `supabase/migrations/` (no editar las ya aplicadas en
  producción), RLS en toda tabla nueva y pruebas pgTAP si toca dinero.

## Seguridad y datos

- No usar datos personales reales en desarrollo; el seed es ficticio.
- No desplegar, no crear proyectos de Supabase/Vercel ni cambiar configuración de producción sin
  autorización.
- No subir `.env.local` ni claves. `.env.example` sin secretos.

## Pruebas e2e

La salida de Playwright va a la carpeta temporal del sistema: escribirla dentro del proyecto hace
que el servidor de desarrollo recompile sin parar (Tailwind vigila la raíz).
