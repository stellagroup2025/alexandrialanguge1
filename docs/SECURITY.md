# Seguridad y privacidad

## Acceso

- Sólo email + contraseña (Supabase Auth). **Registro público desactivado** (`enable_signup = false`
  en `supabase/config.toml`; en producción hay que desactivarlo también en el panel de Supabase:
  Authentication → Sign In / Providers → "Allow new users to sign up" desactivado).
- Las cuentas se crean con `scripts/create-admin.mjs` (clave de servicio, en local).
- Contraseña mínima de 10 caracteres; cambio de contraseña con reautenticación
  (`secure_password_change`).
- Recuperación por email con enlace a `/admin/auth/callback` → `/admin/restablecer`.
- Tras iniciar sesión sólo se redirige a rutas internas de `/admin` (`safeNext`), evitando
  redirecciones abiertas.

## Autorización (tres capas)

Ver `ARCHITECTURE.md`. Resumen: middleware → `requireAdmin()` y `runAction()` en el servidor →
RLS y funciones `SECURITY DEFINER` en Postgres. Las tablas de dinero, auditoría, claves de
idempotencia, tokens y miembros no se pueden escribir directamente desde el cliente.
Probado con pgTAP: inserciones directas denegadas, aislamiento entre espacios de trabajo y
usuario anónimo sin acceso.

## Claves

| Clave | Dónde | Exposición |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | App (navegador y servidor) | Públicas por diseño; la seguridad la da RLS |
| `SUPABASE_SERVICE_ROLE_KEY` | `scripts/create-admin.mjs` y, **sólo si se usan Zoom/Meet**, el servidor (Vercel) | **Nunca** en el navegador, en Git ni con prefijo `NEXT_PUBLIC_`. En la app sólo la usa `lib/supabase/admin.ts` (`server-only`) |
| `VIDEO_TOKEN_KEY` | Servidor | Cifra los tokens OAuth de Zoom/Google (AES-256-GCM) |
| `ZOOM_*`, `GOOGLE_*` | Servidor | Secretos de las apps OAuth de la profesora; el del webhook verifica la firma de Zoom |

`.env*` está en `.gitignore` (salvo `.env.example`, sin secretos).

## Videollamadas (Zoom / Google Meet)

- **Única excepción a «nada de `service_role` en la app»**: `lib/supabase/admin.ts`, usado sólo
  por el webhook de Zoom (llega sin sesión) y para leer/guardar tokens. Cada uso filtra por un
  `workspace_id` ya verificado (sesión de la profesora o cuenta de Zoom conectada).
- **Tokens OAuth cifrados** con AES-256-GCM antes de guardarse en `video_credentials`. Esa tabla
  tiene RLS sin políticas: ni anónimos ni la propia profesora pueden leerla desde el navegador.
- **OAuth con `state`** en cookie `httpOnly` de un solo uso (10 min) contra CSRF. Permisos
  mínimos: Google sólo ve las reuniones de las salas creadas por la app.
- **Webhook de Zoom**: se rechaza (401) sin firma HMAC válida o con más de 5 minutos de
  antigüedad (evita reenvíos). Sólo se guardan eventos de salas de alumnos.
- **Desconectar** revoca el permiso en Zoom/Google (si se puede) y borra tokens y conexión.
- **Privacidad**: se guarda entrada/salida y nombre visible; sin emails, grabaciones ni contenido.
  Hay que **informar a los alumnos** de que se registra la conexión a la clase y decidir cuánto
  tiempo se conserva (hoy no se borra sola; ver `ROADMAP.md`).

## Cabeceras y SEO

En todo `/admin`: `X-Robots-Tag: noindex, nofollow`, `Cache-Control: private, no-store`,
`Referrer-Policy: same-origin`, `X-Frame-Options: DENY`, metadatos `robots: noindex` y
`Disallow: /admin` en `robots.txt`. Nota: `robots.txt` revela que existe `/admin`; no es un
secreto y la protección no depende de ocultarlo.

## Datos en el dispositivo

- La sesión va en cookies gestionadas por `@supabase/ssr`. No se guardan datos de alumnos ni de
  dinero en `localStorage`.
- No hay service worker: nada de datos personales o económicos en caché offline. Sin conexión, el
  panel lo avisa con un banner; las operaciones que se intenten fallan con un mensaje de error y no
  se guardan (no hay cola offline).

## Auditoría

`audit_logs` registra altas/cambios de alumnos, clases y ajustes (trigger) y todas las operaciones
de dinero (desde las funciones), con usuario y fecha. Los cobros y cargos no se borran: se anulan.

## Exportación CSV

Las celdas que empiezan por `=`, `+`, `-`, `@`, tabulador o retorno se neutralizan para evitar
inyección de fórmulas al abrir el archivo en Excel. La descarga requiere sesión.

## Privacidad (RGPD) — lo que falta decidir

El sistema **no hace a nadie cumplir automáticamente** el RGPD. Antes de usarlo con datos reales:

- Elegir la región del proyecto de Supabase dentro de la UE y revisar el acuerdo de encargo de
  tratamiento (DPA) de Supabase y de Vercel.
- Informar a alumnos (y tutores legales de menores) de qué datos se guardan y para qué; revisar la
  política de privacidad de la web.
- Guardar sólo lo necesario (las notas de clase no deberían incluir datos sensibles).
- Definir cuánto tiempo se conservan los datos de alumnos archivados y cómo se atienden las
  peticiones de acceso o supresión (hoy los alumnos no se borran desde el panel, sólo se archivan).
- Las copias de seguridad dependen del plan de Supabase (ver `DEPLOYMENT.md`).

## Formulario de contacto público

Hoy no envía nada y escribe los datos en la consola del navegador (ver `EXISTING_PROJECT.md`).
No es un problema de seguridad del servidor, pero sí de producto: los contactos se pierden.
