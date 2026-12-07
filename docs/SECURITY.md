# Seguridad y privacidad

## Acceso

- Sólo email + contraseña (Supabase Auth). **Registro público desactivado** (`enable_signup = false`
  en `supabase/config.toml`; en producción hay que desactivarlo también en el panel de Supabase:
  Authentication → Sign In / Providers → "Allow new users to sign up" desactivado).
- La cuenta maestra se creó con `scripts/create-admin.mjs` (o en Supabase → Authentication → Add
  user + `bootstrap_workspace`). El resto del equipo: la cuenta maestra crea su acceso en Supabase
  → Authentication → Users → Add user (contraseña provisional, «Auto confirm user») y después lo
  añade en el panel, Ajustes → Equipo (`add_team_member`). Nadie más puede crear perfiles.
- Contraseña mínima de 10 caracteres; cambio de contraseña con reautenticación
  (`secure_password_change`).
- **Verificación en dos pasos** (código de 6 cifras de una app como Google Authenticator).
  **Obligatoria sólo para la cuenta maestra** (rol `owner` en `workspace_members`): la primera vez
  que entra, el panel le pide activarla con un QR (`/admin/verificar`); después la pide en cada
  inicio de sesión. Las profesoras (rol `admin`) entran con contraseña y pueden activarla en
  Ajustes → Cuenta si quieren; una vez activada, se les exige igual que a la maestra.
  - Decisión del responsable (diciembre de 2026): para las profesoras pesa más la facilidad de
    uso. Riesgo aceptado: con la contraseña de una profesora sin verificación se ven todos los
    datos de la academia, cobros incluidos. Contraseñas largas y distintas para cada una.
  - Se exige **en la base de datos**, no sólo en las pantallas: `private.is_member` (que usan
    todas las políticas RLS y todas las funciones de dinero) devuelve falso si la usuaria tiene
    un factor verificado y su sesión no es `aal2`. Con la contraseña robada y llamando
    directamente a la API de Supabase no se ve ningún alumno (probado en pgTAP y e2e).
  - `ADMIN_MFA=opcional` sólo para desarrollo local (nadie está obligado). Sin la variable, es
    obligatoria para la cuenta maestra.
  - Límite: antes de que la cuenta maestra la active por primera vez, basta la contraseña. Hay
    que activarla en el primer inicio de sesión (el panel no deja hacer otra cosa).
  - Las cuentas de profesoras nuevas deben tener rol `admin`, no `owner`.
  - **Móvil perdido**: no hay códigos de recuperación. Quien administra el despliegue la quita con
    `node scripts/reset-mfa.mjs <email>` (o Supabase → Authentication → Users → MFA) **después de
    confirmar por otra vía que lo pide ella**; al entrar se le pedirá activarla de nuevo.
- Recuperación por email con enlace a `/admin/auth/callback` → `/admin/restablecer` (también pide
  el código si la verificación está activada).
- Tras iniciar sesión sólo se redirige a rutas internas de `/admin` (`safeNext`), evitando
  redirecciones abiertas.

## Equipo y roles

| Rol | Quién | Ve | Puede |
| --- | --- | --- | --- |
| `owner` (cuenta maestra) | Quien administra el sistema; no da clases | Todo | Todo, y además añadir perfiles, cambiar roles y quitar el acceso a cualquiera |
| `manager` (gerente) | Da clases y lleva la academia | Todos los alumnos, clases, cobros, contactos de la web e historial | Ajustes de la academia (precios, bonos, plantillas, vacaciones, videollamadas); quitar y devolver el acceso a profesores |
| `teacher` (profesor/a) | Da clases | Sólo sus alumnos (`students.teacher_id`) y lo que cuelga de ellos: clases, cobros, bonos, mensajes | Trabajar con sus alumnos; crear alumnos (quedan a su nombre) |

- Lo decide la base de datos: `private.member_role`, `private.sees_all` y
  `private.can_access_student` en todas las políticas RLS; `private.lock_student` (que usan todas
  las funciones de dinero) comprueba el acceso al alumno. Probado en `supabase/tests/roles_test.sql`.
- Quitar el acceso (`set_member_access`) no borra nada: `workspace_members.disabled_at` hace que
  `is_member` sea falso y el panel muestre «Esta cuenta no tiene acceso al panel».
- Nadie puede cambiar ni quitar el acceso a la cuenta maestra desde el panel, ni a sí mismo.
- Lo técnico (Supabase, Vercel, variables de entorno, código) queda fuera del panel: sólo quien
  administra el sistema.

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
| `SUPABASE_SERVICE_ROLE_KEY` | `scripts/create-admin.mjs` y, **sólo si se usan Zoom/Meet/Google Calendar**, el servidor (Vercel) | **Nunca** en el navegador, en Git ni con prefijo `NEXT_PUBLIC_`. En la app sólo la usa `lib/supabase/admin.ts` (`server-only`) |
| `VIDEO_TOKEN_KEY` | Servidor | Cifra los tokens OAuth de Zoom/Google (AES-256-GCM) |
| `ADMIN_MFA` | Servidor | **No ponerla en producción** (= obligatoria para la cuenta maestra). `opcional` sólo en local |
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

## Google Calendar

- Mismo esquema que las videollamadas: tokens cifrados (`calendar_credentials`, RLS sin políticas),
  OAuth con `state`, `service_role` sólo en el servidor y filtrando por un `workspace_id` ya
  verificado. Cada persona sólo conecta, cambia o desconecta **su** Google.
- **Permiso mínimo** (`calendar.app.created`): el panel sólo puede tocar el calendario «Clases» que
  crea; no lee la agenda de la profesora.
- **Qué sale hacia Google**: nombre y apellidos del alumno, hora, tipo de clase y enlace de
  videollamada. Nunca notas, importes, teléfono ni email. Va al Google de la profesora de ese
  alumno o al calendario principal (cuenta maestra/gerencia): un profesor nunca recibe clases de
  alumnos que no son suyos.
- `calendar_events` y `calendar_sync_state` no guardan datos personales (claves, ids, fechas y una
  huella). `calendar_connections` guarda el email de la cuenta de Google del miembro; cada uno ve la
  suya y la gerencia, todas.
- Al borrar los datos personales de un alumno se borran de Google los eventos de sus clases.

## Cifrado: qué está cifrado y qué no

| Qué | Cómo |
| --- | --- |
| Todo lo que viaja (navegador ↔ Vercel ↔ Supabase, Zoom, Google) | HTTPS (TLS) |
| Base de datos y copias de seguridad en Supabase | Cifrado en disco del proveedor (AES-256) |
| Contraseñas | Hash (bcrypt) en Supabase Auth; nadie puede leerlas |
| Tokens de Zoom/Google (Meet y Calendar) | Cifrados además por la app (AES-256-GCM, `VIDEO_TOKEN_KEY`) |
| Tokens de confirmación (preparados) | Sólo se guarda su hash |
| Datos de alumnos (nombre, teléfono, notas, pagos) | **No cifrados campo a campo**, a propósito: el panel tiene que leerlos para mostrarlos y la clave estaría en el mismo servidor. Los protege el acceso: sesión + verificación en dos pasos + RLS |

## Registros del servidor

Los errores se escriben con `redactForLog` (`lib/admin/errors.ts`): sin emails, teléfonos ni
valores de la base de datos (claves duplicadas, filas que fallan, entradas no válidas). Los
registros de Vercel los ven quienes administran el despliegue y no deben contener datos de
alumnos. Lo mismo para los mensajes de error de Zoom/Google que se guardan o van en la URL.

## Historial (auditoría)

`audit_logs` guarda quién hizo qué y cuándo, **sin datos personales**: de alumnos y clases sólo
qué campos cambiaron (los personales aparecen como «(cambiado)», sin valor). La lista de campos
personales está en `private.personal_columns`: **al añadir una columna personal a `students` o
`lessons`, añadirla ahí**. Los registros antiguos se limpiaron en la migración
`20261206000002_security_hardening.sql`.

## Derecho de supresión

Ficha de un alumno **archivado** → «Más acciones» → «Borrar datos personales» (hay que escribir
BORRAR). Función `erase_student_personal_data`: borra nombre (pasa a «Alumno borrado …»),
teléfono, email, objetivos, notas, responsable de pago, enlace y sala de videollamada, notas de sus
clases, mensajes de WhatsApp registrados y conexiones a videollamadas. Conserva, sin nombre,
fechas e importes de clases, cargos y pagos. No se puede deshacer. Las copias de seguridad de
Supabase conservan los datos hasta que caducan (según el plan, días o semanas): indicarlo al
alumno si lo pregunta. Los motivos de anulación de cargos/pagos son texto libre: no escribir ahí
datos personales.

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

## Dependencias

Revisión con `npm audit` el 6 de diciembre de 2026. La web (también la pública de `main`) usaba
Next.js **15.2.4**, con vulnerabilidades publicadas: una **crítica de ejecución remota de código sin
autenticar** en React Server Components (GHSA-9qr9-h5gf-34mp, afecta a cualquier app con App
Router), saltos del middleware, SSRF y denegación de servicio. Se actualizó a **15.5.29** (última de
la serie 15) en esta rama y en la rama `fix/next-seguridad` (sólo ese cambio, desde `main`), y se
aplicó `npm audit fix`.

Lo que queda tras la actualización, ninguno se ejecuta al servir la web:

| Paquete | Por qué no es urgente |
| --- | --- |
| `vitest` / `tinypool` (crítico) | Sólo para ejecutar pruebas en local. Arreglo: vitest 5 (cambio de versión mayor) |
| `postcss` dentro de `next`, `glob`, `minimatch`, `sucrase` | Herramientas de compilación: requieren controlar los archivos del proyecto. Se irán con Next 16 / Tailwind 4 |
| `zod` (alto) | Memoria con colecciones enormes; Next limita el cuerpo de las acciones a 1 MB y los esquemas limitan longitudes. Arreglo: zod 4 (migración) |

Repetir `npm audit` antes de cada despliegue y actualizar Next dentro de la serie 15 cuando salga
un aviso (`npm install next@15 eslint-config-next@15`).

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
- Definir cuánto tiempo se conservan los datos de alumnos archivados. La supresión ya se puede
  hacer desde el panel (ver arriba); el acceso (darle a un alumno sus datos) se hace hoy a mano
  con el CSV y su ficha.
- Las copias de seguridad dependen del plan de Supabase (ver `DEPLOYMENT.md`).

## Formulario de contacto público

Antes no enviaba nada (los mensajes se perdían y se escribían en la consola del navegador).
Ahora:

- La Server Action `app/contacto/actions.ts` valida con Zod y llama con la clave **pública**
  (anon) a `public.submit_contact`. Es la única función que puede ejecutar un visitante: sólo
  **inserta** un contacto. El anónimo no puede leer, cambiar ni borrar `leads` (RLS + sin
  permisos), ni ver a qué academia llegan.
- La base de datos vuelve a validar (nombre, email, teléfono E.164, mensaje ≤ 4000) y limita
  los envíos: 3 por hora por email o por conexión y 30 por hora en total.
- La IP **no se guarda**: sólo un resumen SHA-256 con sal (`CONTACT_IP_SALT`) que cambia cada
  día, para el límite por conexión.
- Anti-bots: campo oculto (`empresa`) y tiempo mínimo de 2 s. A un bot se le responde «enviado»
  pero no se guarda nada.
- Los mensajes llegan a la academia indicada en `private.web_contact_target` o, si no hay
  ninguna indicada, a la única que exista (producción). Con más de una y ninguna indicada, el
  formulario muestra un error en lugar de guardar en la equivocada.
- Los errores se muestran a la persona en español; los inesperados se registran con
  `redactForLog` (sin datos personales).
- `leads` no pasa por el historial (`audit_logs`). Un contacto se puede borrar desde el panel
  (derecho de supresión); al borrar los datos de un alumno se borran también sus contactos.
- Aviso de privacidad básico bajo el botón de enviar (aprobado el 6 de diciembre de 2026):
  responsable (Alexandria Language), finalidad (responder al mensaje), base (consentimiento al
  enviarlo), sin cesión salvo obligación legal, y cómo ejercer los derechos
  (contacto@alexandrialanguage.com). **No es una política de privacidad completa ni garantiza el
  cumplimiento del RGPD**: falta que alguien con conocimientos legales lo revise y, si procede,
  una página de política de privacidad (titular con NIF y dirección, plazo de conservación,
  proveedores que alojan los datos y derecho a reclamar ante la AEPD).
