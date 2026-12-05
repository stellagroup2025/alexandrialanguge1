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
| `SUPABASE_SERVICE_ROLE_KEY` | Sólo `scripts/create-admin.mjs`, en el equipo de quien administra | **Nunca** en el navegador, en Git ni con prefijo `NEXT_PUBLIC_`. No hace falta en Vercel |

`.env*` está en `.gitignore` (salvo `.env.example`, sin secretos).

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
