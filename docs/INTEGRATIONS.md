# Integraciones

## Supabase (activa)

Base de datos, autenticación y RLS. Clientes en `lib/supabase/`:
`server.ts` (Server Components y Actions, cookies), `client.ts` (navegador, sólo login y
recuperación), `middleware.ts` (refresco de sesión).

## WhatsApp mediante `wa.me` (activa)

- `lib/admin/whatsapp.ts`: normaliza el teléfono a E.164, rellena la plantilla y construye
  `https://wa.me/<número>?text=<texto codificado>`.
- Plantillas editables en Ajustes. Variables: `{nombre}`, `{fecha}`, `{hora}`, `{duracion}`, `{importe}`,
  `{saldo}`, `{detalle}` (líneas con lo pendiente), `{enlace}`, `{sesiones}`, `{clases}`. Las variables
  sin valor se eliminan del texto; una línea que sólo tenía una variable vacía desaparece.
- Al abrir WhatsApp se guarda un registro con estado **abierto**. Sólo pasa a **enviado** si la
  profesora lo marca. El panel no puede saber si el mensaje se envió.
- No se usa ninguna automatización no oficial de WhatsApp Web.

**Futuro**: la API oficial de WhatsApp Business (Meta Cloud API) permitiría recordatorios
automáticos y estados reales (`delivered`, `read`; ya existen en `message_status`). Requiere
cuenta de Meta Business verificada, plantillas aprobadas y tiene coste por conversación.

## Email con Gmail mediante enlaces (activa)

El botón «Mensaje» (en la clase y en el alumno) tiene dos pestañas: WhatsApp y Email. Email usa
las mismas plantillas, con el nombre de la plantilla como asunto, y abre **Gmail** en el navegador
(`mail.google.com/mail/?view=cm…`) o la app de correo del dispositivo (`mailto:`) con el mensaje
escrito. Lo envía la profesora desde su propio correo: el panel no envía correos y no puede saber si
se envió (`lib/admin/email.ts`). Como con WhatsApp, queda en el historial como **abierto** (canal
`email_link`). Enviar correos automáticos requeriría permisos
especiales de Google o un servicio de correo (contratarlo requiere autorización).

## Google Calendar: importar alumnos y clases (activa)

Alumnos → «Importar de Google Calendar» (`?panel=importar`). La profesora exporta su calendario
(Google Calendar → Configuración → Importar y exportar → Exportar, un `.zip`) y lo sube:

- **El archivo se lee en el navegador** (`lib/admin/ics.ts`, sin librerías; el `.zip` se abre con
  `DecompressionStream`). No se sube ni se guarda: al servidor sólo llega lo que se confirma.
- **Agrupa por persona** según el título del evento («Clase con Ana López - inglés» → Ana López;
  las palabras que están en casi todos los títulos, como el nombre de la profesora, se quitan) y
  propone como clases lo que se repite o aparece varias veces; lo demás queda aparte sin marcar
  (`lib/admin/calendar-import.ts`).
- **Enseña todo lo que trae cada evento**: títulos, calendario de origen, horario y cambios,
  enlace de Zoom/Meet, invitados (con nombre) y notas. Se guarda en el alumno: nombre y apellidos
  (del invitado si coinciden con el título), email (si hay un solo invitado; si hay varios, se
  elige), enlace de videollamada, nivel (si el título dice B2, C1…) y las notas del evento en sus
  notas privadas. La profesora queda fuera de los invitados (organizadora o presente en casi todos).
- **Sólo de hoy en adelante.** Las series semanales y quincenales pasan a horarios fijos desde la
  próxima clase; las clases quitadas o movidas de la serie se respetan (dentro de las 12 semanas
  que se generan). Lo pasado, los días enteros, lo cancelado y lo que se repite de otra forma
  (cada mes…) no se importa y se dice cuántos hay.
- **Se puede repetir sin duplicar**: reconoce al alumno por su enlace de videollamada, su email o
  su nombre; no vuelve a crear horarios ni clases que ya existen y **completa lo que le falte**
  (apellidos, email, enlace, nivel, notas) sin cambiar lo que ya tiene
  (`app/admin/actions/import.ts`, por tandas de 5).
- Los alumnos nuevos pagan por clase al precio indicado y, si importa la gerente, quedan a su
  nombre (la cuenta maestra elige profesor/a).

Después, **manda el panel**: las clases se crean y mueven aquí, y el panel las copia en Google
Calendar (siguiente apartado).

## Google Calendar: copiar las clases (preparada; falta conectar la cuenta)

La profesora crea, mueve o cancela clases en el panel y aparecen solas en su Google Calendar (móvil,
reloj, ordenador) con un aviso antes de cada una. Usa el mismo proyecto de Google que Meet.

- **Un calendario aparte, «Clases»**, que el panel crea en su Google. Permiso
  `calendar.app.created`: el panel sólo puede tocar los calendarios que crea él; no ve ni cambia el
  resto de su agenda. Desconectar borra ese calendario (es una copia) y retira el permiso.
- **Sólo del panel a Google.** Lo que se cambie en Google no vuelve al panel (y si se cambia un
  evento copiado, la siguiente copia lo deja como en el panel).
- **De hoy en adelante** (unos 6 meses). Lo pasado no se toca. Las canceladas se quitan de Google;
  una clase de grupo es un solo evento («Clase de grupo · Ana, Luis y Marta»).
- **Qué lleva cada evento**: «Clase · Nombre Apellidos» (y el tipo si no es «Individual»), la hora,
  el enlace de videollamada y un enlace al día en el panel. **Ni notas privadas ni importes.** Los
  alumnos no reciben invitaciones ni correos de Google.
- **Aviso**: cada persona elige en Ajustes → Google Calendar cuántos minutos antes (o sin aviso); se
  aplica a todas sus clases copiadas.
- **Cada miembro del equipo conecta su Google.** Las clases de un alumno van al Google de su
  profesor/a (`students.teacher_id`); si no lo ha conectado (o no tiene), al **calendario
  principal**: el de la primera cuenta maestra o gerente que lo conectó. A un profesor nunca le
  llegan clases de alumnos que no son suyos.

Cómo funciona por dentro (`lib/integrations/google-calendar.ts`, puro y probado; `calendar-sync.ts`,
servidor):

- Unos triggers en `lessons`, `students` y `settings` marcan la academia como «pendiente de copiar»
  (`calendar_sync_state`) cuando cambia algo que se ve en Google (hora, estado, alumno, grupo, tipo,
  enlace, nombre, profesor). Así se cubren todos los caminos: acciones, horarios fijos, importación.
- Después de cada acción y al abrir el calendario (con `after()`, sin hacer esperar), el servidor
  compara las clases con lo copiado (`calendar_events`: clave, id del evento y una huella del
  contenido, sin datos personales) y sólo llama a Google para lo que cambió. Sin cambios, repasa
  cada 30 minutos. Una sola copia a la vez por academia; si se pasa de tiempo, sigue en la próxima.
- Cada evento tiene un id fijo derivado de la clase: repetir una copia nunca duplica eventos.
- Si borran el calendario «Clases» en Google, se crea otro y se vuelve a copiar. Si el permiso
  caduca, aparece «Google Calendar: necesita reconectar» en el calendario de esa persona.
- Al borrar los datos personales de un alumno se quitan de Google todos los eventos de sus clases.

### Conectar Google Calendar (una vez por persona)

En el proyecto de Google Cloud de Meet (ver más abajo; si aún no existe, crearlo igual):

1. *APIs y servicios* → *Biblioteca* → activar **Google Calendar API**.
2. *Pantalla de consentimiento de OAuth* → añadir el permiso
   `https://www.googleapis.com/auth/calendar.app.created`.
3. *Credenciales* → el mismo *ID de cliente de OAuth* → añadir la URI de redirección
   `https://<dominio>/admin/integraciones/calendario/callback` (y, para probar en local,
   `http://localhost:3000/admin/integraciones/calendario/callback`).
4. Variables: las mismas que Meet (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VIDEO_TOKEN_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`).
5. En el panel: Ajustes → **Google Calendar** → **Conectar Google Calendar** → en Google, **marcar la
   casilla de Google Calendar** y aceptar.

Coste: la API de Google Calendar es gratuita (con límites de uso muy por encima de lo que usa el
panel) y el proyecto no necesita cuenta de facturación. Igual que con Meet, hay que pasar la app a
*En producción* para que el permiso no caduque cada 7 días.

**Comprobación final con la cuenta real**: conectar, ver que aparece el calendario «Clases» con las
próximas clases; mover una clase en el panel y comprobar que se mueve en Google (en segundos);
cancelarla y ver que desaparece; cambiar el aviso y comprobar la notificación en el móvil.

## Videollamada: Zoom y Google Meet (preparada; falta conectar la cuenta de la profesora)

Sin configurar, todo funciona como antes: enlace por alumno o por defecto en Ajustes, y el botón
de la clase lo abre.

Con la integración conectada:

- **Sala fija por alumno.** En la ficha del alumno, «Crear sala de Zoom/Meet» crea una reunión
  permanente (Zoom: reunión recurrente sin hora fija; Meet: un «espacio») y guarda el enlace. En
  Ajustes se puede elegir que se cree sola al dar de alta un alumno.
- **Asistencia en la clase.** Como cada alumno tiene su sala, el panel sabe a qué clase
  corresponde cada conexión (ventana de ±30 min alrededor de la hora). La clase muestra
  «Se conectó · 45 min», «En la llamada» o «No se conectó», y el diálogo de Finalizar lo recuerda.
  **Es sólo un aviso**: nunca marca la clase ni cobra nada por sí mismo.
- **Qué se guarda** (`meeting_participations`): hora de entrada y salida y el nombre visible en la
  llamada. No se guardan emails, grabaciones, audio, chat ni nada de lo que se habla. Sólo de las
  salas de alumnos: de cualquier otra reunión de la cuenta no se guarda nada.
- **Zoom avisa al momento** (webhook firmado). **Meet no tiene webhook sencillo**: el panel
  pregunta como mucho cada 10 minutos al abrir el calendario, así que puede tardar un poco.
- Si el permiso caduca o se retira, aparece un aviso rojo en el calendario («Zoom: necesita
  reconectar») y el botón «Volver a conectar» en Ajustes.

**Importante**: nada de esto se ha probado contra Zoom ni Google reales (la cuenta disponible
durante el desarrollo no era la de la profesora). Está probado con eventos simulados firmados
igual que los de Zoom (ver `TESTING.md`) y con respuestas simuladas de las APIs. Al conectar la
cuenta real hay que hacer la comprobación final de abajo.

### Antes de empezar

- **Zoom gratis corta las reuniones a los 40 minutos**, también las de dos personas. Para clases de
  una hora hace falta Zoom Pro (o superior) en la cuenta de la profesora.
- **Google Meet con una cuenta personal gratuita** permite llamadas de dos personas largas.
- El panel tiene que estar **desplegado** (Zoom necesita una URL pública para avisar). En local
  sólo se puede probar con eventos simulados.
- Hace falta en Vercel la clave `SUPABASE_SERVICE_ROLE_KEY` (sólo servidor) y una clave de
  cifrado `VIDEO_TOKEN_KEY`. Ver `DEPLOYMENT.md` y `SECURITY.md`.

### Conectar Zoom (una vez, con la cuenta de Zoom de la profesora)

1. Entrar en <https://marketplace.zoom.us> con **su** cuenta → *Develop* → *Build App* →
   **General App** (gestionada por la usuaria, *user-managed*). No hace falta publicarla en el
   Marketplace si sólo la usa su cuenta.
2. *OAuth*: Redirect URL y lista de permitidas =
   `https://<dominio>/admin/integraciones/zoom/callback`.
3. *Scopes* (permisos): leer su usuario y crear reuniones (en el Marketplace actual aparecen como
   `user:read:user` y `meeting:write:meeting`; comprobar los nombres exactos al crearla).
4. *Access* → *Event Subscription*: activar, URL
   `https://<dominio>/api/integraciones/zoom/webhook`, y los eventos *Meeting → Participant/Host
   joined meeting* y *Participant/Host left meeting* (y *App Deauthorized* si lo ofrece). Copiar el
   **Secret Token** → `ZOOM_WEBHOOK_SECRET_TOKEN`. Pulsar *Validate* (el panel responde al reto).
5. Copiar **Client ID** y **Client Secret** → `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` en Vercel y
   volver a desplegar.
6. En el panel: Ajustes → Videollamadas → **Conectar Zoom** → aceptar en Zoom.

Las salas que crea el panel tienen sala de espera y no dejan entrar antes que la anfitriona; se
puede cambiar en Zoom en cada reunión.

### Conectar Google Meet (una vez, con la cuenta de Google de la profesora)

1. <https://console.cloud.google.com> con **su** cuenta → crear un proyecto.
2. *APIs y servicios* → *Biblioteca* → activar **Google Meet REST API**.
3. *Pantalla de consentimiento de OAuth*: tipo *Externo* (cuenta de Gmail) o *Interno* (si es una
   cuenta de Google Workspace); añadir su email como usuaria de prueba; permisos `openid`, `email`
   y `https://www.googleapis.com/auth/meetings.space.created` (crear salas y ver sólo las
   reuniones de las salas creadas por esta app).
4. *Credenciales* → *ID de cliente de OAuth* → *Aplicación web*. URI de redirección autorizada:
   `https://<dominio>/admin/integraciones/google/callback`. Copiar ID y secreto →
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` en Vercel y volver a desplegar.
5. En el panel: Ajustes → Videollamadas → **Conectar Google Meet** → aceptar.

Ojo: si la app de Google se queda en modo *Prueba* con tipo *Externo*, **Google caduca el permiso
cada 7 días** y habrá que reconectar. Pasarla a *En producción* lo evita; como sólo la usa ella,
Google mostrará al conectar un aviso de «app no verificada» que se puede aceptar. Comprobarlo en
el momento, porque Google cambia estas reglas.

### Comprobación final con la cuenta real

1. Crear la sala de un alumno de prueba (ficha → «Crear sala…») y comprobar que el enlace abre.
2. Programar una clase de prueba para dentro de unos minutos y entrar a la sala con otro
   dispositivo (como si fuera el alumno).
3. Zoom: la clase debe mostrar «En la llamada» casi al momento. Meet: al cerrar la llamada y
   volver a abrir el calendario (puede tardar unos minutos).
4. Si algo falla, el motivo aparece en Ajustes → Videollamadas y en los registros de Vercel
   (`[zoom webhook]`, `[video]`).

### Simulación sin cuenta (local)

`scripts/zoom-evento-simulado.mjs` envía eventos firmados como los de Zoom. El seed trae una
conexión de Zoom simulada (sin tokens) y la sala `80000000001` de Ana:

```bash
node scripts/zoom-evento-simulado.mjs entra 80000000001 2026-12-05T18:31:00Z
node scripts/zoom-evento-simulado.mjs sale  80000000001 2026-12-05T19:24:00Z
```

Necesita en `.env.local` valores **de prueba** de `ZOOM_*`, `VIDEO_TOKEN_KEY` y la
`SUPABASE_SERVICE_ROLE_KEY` del Supabase local (`supabase status`).

## Recobro de pagos pendientes (activa)

En Cobros → «Quién te debe», cada alumno muestra cuánto debe y cuándo se le reclamó por última vez
(«Sin reclamar», «Reclamado hace 3 días»: último mensaje con la plantilla «Pago pendiente», por
WhatsApp o email). «Reclamar a todos» recorre uno a uno a quienes tienen teléfono o email, con el
mensaje ya escrito y el detalle de lo pendiente (`{detalle}`, `loadDunning` en
`lib/admin/queries.ts`); la profesora lo abre en WhatsApp o Gmail y lo envía ella. Al finalizar una
clase cobrada en el momento o registrar un pago se ofrece la «Confirmación de cobro».

En Cobros → «Cómo paga cada alumno» se cambia modalidad, método habitual y tarifa (o mensualidad) de
todos los alumnos activos sin abrir sus fichas; cada cambio se guarda solo
(`setStudentBillingAction`). Si cambia la tarifa, o el alumno pasa a pagar por clase, se aplica
también a sus horarios y a sus próximas clases sin finalizar.

## Bizum y transferencias (manual)

Se registran a mano. **No hay detección automática**: requeriría una integración bancaria
autorizada (PSD2/agregador), que no está contratada.

## Exportación CSV (activa)

`/admin/cobros/exportar?from=AAAA-MM-DD&to=AAAA-MM-DD` (botón en Cobros): cobros y devoluciones del periodo con `;` como separador, coma decimal y BOM
UTF-8 (Excel en español lo abre bien). No es una factura.

## Formulario de contacto de la web

`/contacto` guarda cada mensaje en `leads` (función `submit_contact`, ver `SECURITY.md`). En el
calendario aparece el aviso «N contactos nuevos de la web», que abre `?panel=contactos`: mensaje,
WhatsApp (`wa.me`), email y teléfono, «Marcar contactado», «Dar de alta como alumno» (abre el
formulario de alumno relleno y enlaza el contacto), archivar y borrar. También se llega desde
Alumnos → «Contactos de la web». **No envía avisos por email**: haría falta un servicio de correo
(contratarlo requiere autorización).

## Preparadas, sin activar

| Integración | Estado |
| --- | --- |
| Enlaces de confirmación `/confirmar/[token]` | Tabla `confirmation_tokens` (sólo hash del token). Falta la ruta pública y el envío |
| Portal de alumnos `/alumnos` y reservas `/reservar` | No creadas para no añadir URLs públicas sin contenido. Ver `ROADMAP.md` |
| Exportar a ICS | No implementado (Google Calendar ya se copia; ver arriba) |
| Microsoft Teams | No implementado (mismo esquema que Zoom/Meet si hiciera falta) |
