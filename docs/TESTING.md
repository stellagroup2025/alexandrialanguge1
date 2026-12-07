# Pruebas

## Resumen (última ejecución: 7 de diciembre de 2026)

| Tipo | Comando | Resultado |
| --- | --- | --- |
| Unitarias (Vitest) | `npm test` | 154/154 |
| Base de datos (pgTAP) | `npm run test:db` | 158/158 |
| Extremo a extremo (Playwright) | `npm run test:e2e` | 24/24 |
| Tipos | `npm run typecheck` | Sólo fallan 6 errores previos en `components/loading-indicator.tsx` (no usado) |
| Lint del panel | `npm run lint:panel` | Sin errores ni avisos |
| Lint completo | `npm run lint` | 17 errores y 4 avisos, todos en archivos públicos previos |
| Build | `npm run build` | Correcto (Next.js 15.5.29) |
| Regresión web pública | Comparación de HTML (ver abajo) | Título, texto, metadatos y enlaces idénticos |

Tras actualizar Next.js a 15.5.29 se comparó el HTML del build de producción con el de `main`
(15.2.4): `/`, `/about` y `/cursos` idénticos; `/contacto` sólo con el campo anti-bots y el aviso
de privacidad. En desarrollo (no en producción) Next 15.5 envía el título y los metadatos al final
del HTML (metadatos en streaming); es normal.

## Unitarias — `tests/unit`

- `dates.test.ts`: conversión hora local → UTC en invierno, verano y los dos días de cambio de hora;
  ida y vuelta; día de 23 h; aritmética de fechas; "hoy" en Madrid vs UTC.
- `money-whatsapp-csv.test.ts`: análisis de importes (`20,5`, `1.234,56`, `1,234.56`, rechazo de
  ambiguos como `12,345`), formato, normalización de teléfonos, enlaces `wa.me`, plantillas, CSV
  (inyección de fórmulas, BOM), periodos de informes.
- `lesson-logic.test.ts`: opción de cobro precargada y estados de cobro/clase.
- `security.test.ts`: los registros no llevan emails, teléfonos ni valores de Postgres (sin
  confundir fechas o ids); modo de verificación (obligatoria por defecto, sólo para la cuenta maestra; si no se puede
  comprobar el rol, se exige); qué pantalla toca
  según el nivel de la sesión; redirecciones sólo dentro del panel.
- `video.test.ts`: cifrado de tokens (ida y vuelta, manipulación, clave equivocada); variables que
  faltan; OAuth de Zoom y Google con respuestas simuladas (cabeceras, permiso retirado →
  reconectar, se conserva el refresh token); firma HMAC del webhook de Zoom (correcta, secreto o
  cuerpo cambiados, más de 5 min), reto de validación, lectura de entradas/salidas y anfitriona;
  participantes de Meet; minutos de asistencia (solapes, ventana ±30 min, anfitriona excluida,
  «No se conectó» sólo con datos de toda la clase).
- `calendar-import.test.ts`: lectura de un `.ics` como el de Google (líneas partidas, escapes,
  alarmas, zonas, UTC, días enteros); nombre del alumno a partir del título; series semanales y
  quincenales (desde la próxima clase, sin perder la semana; `COUNT` y `UNTIL`), clases quitadas
  (`EXDATE`) y movidas (`RECURRENCE-ID`), email del invitado y enlace de Zoom; qué no se importa.
- `google-calendar.test.ts`: permiso pedido; eventos a partir de las clases (título, hora, enlace,
  aviso, id fijo válido para Google, sin notas ni importes, canceladas fuera, grupo = un evento,
  calendario de la profesora o el principal); plan de cambios (nada si está igual, crear, borrar,
  mover de calendario, no tocar cuentas que necesitan reconectar); API simulada (PUT→POST, carrera
  409, calendario borrado, permiso retirado, límite de peticiones, casilla de Calendar sin marcar).
- `email.test.ts`: enlaces de Gmail y `mailto:` con asunto y texto codificados; nombre del servicio
  de videollamada y enlace corto sin contraseña.

## Base de datos — `supabase/tests/*.sql`

`security_test.sql`: con un factor verificado y sesión sólo con contraseña (`aal1`) no se ven
alumnos, academia ni pagos y no se pueden registrar pagos; con `aal2` sí; otra usuaria sin factor
sigue entrando; el historial guarda «(cambiado)» sin el teléfono y ningún registro contiene datos
personales; borrar datos sólo de archivados, conserva cargos y pagos, es idempotente y anónimo no
puede.

`roles_test.sql`: el profesor sólo ve a su alumna y sus clases, cargos, pagos y saldos; no ve
contactos de la web, historial ni el equipo; no puede cobrar, poner clases ni registrar mensajes de
alumnos ajenos, ni borrar datos personales, ni cambiar ajustes; las mensualidades y el resumen de
dinero sólo incluyen lo suyo; lo que crea queda a su nombre y no puede pasarlo a otro. La gerente
ve todo, gestiona ajustes y reasigna alumnos, pero no crea perfiles, no cambia roles ni toca la
cuenta maestra; puede quitar y devolver el acceso a un profesor (sin acceso no ve ni cobra nada).
La cuenta maestra ve todo, sólo añade cuentas que existen, no mezcla academias, no crea más
cuentas maestras y puede quitar el acceso a la gerente.

`contact_test.sql`: un anónimo puede enviar el formulario pero no leer, cambiar, borrar ni
insertar directamente en `leads`, ni ver a qué academia llegan; se guarda en la academia
configurada como «nuevo»; validación de nombre, email, teléfono y longitud del mensaje; límite de
3 por hora por email (sin distinguir mayúsculas) y por conexión.

`video_test.sql`: la profesora ve su conexión y la asistencia; los tokens son ilegibles desde el
cliente; el cliente no puede inventar asistencias, desconectar ni cambiar la cuenta; otro espacio
y anónimos no ven nada.

`calendar_test.sql`: sin Google Calendar conectado no se marca nada; mover, cancelar o cambiar el
nombre del alumno marca la copia pendiente (también si lo hace un profesor), las notas y el nivel
no; cada uno ve sólo su conexión y la gerencia todas; tokens, eventos copiados y estado ilegibles;
el cliente no crea ni cambia conexiones ni llama a la función interna; otro espacio y anónimos no
ven nada.

`finance_test.sql`:

Requiere `supabase start`. Cubre: finalizar con Bizum, repetición idempotente, doble
finalización, deuda pendiente, pago parcial, pago adelantado y crédito, "ya pagado", consumo de
bono y error sin sesiones (con vuelta atrás), mensualidad, reabrir, anular pago, devolución sólo
con crédito, ajustes, invariantes de repartos, inserción directa denegada, clase realizada no
editable, aislamiento entre espacios, anónimo sin acceso y recurrencia que cruza el cambio de hora
(cinco lunes a las 18:00 alrededor del 28/03/2027).

## Extremo a extremo — `tests/e2e`

Usa el Chrome instalado (`channel: 'chrome'`), el servidor de desarrollo en el puerto 3100
(`NEXT_DIST_DIR=.next-panel`, lo arranca Playwright si no está) y el Supabase local.

```bash
supabase start
supabase db reset      # datos ficticios del seed en estado inicial (la prueba finaliza una clase)
npm run test:e2e
```

- `acceso.spec.ts`: rutas protegidas, cabeceras noindex/no-store, `robots.txt`, CSV sin sesión,
  credenciales incorrectas, un enlace a un panel sobrevive al login, rutas antiguas → panel.
- `finalizar.spec.ts`: tocar la clase de hoy en el calendario → Finalizar con Bizum → el bloque
  pasa a "✓ Cobrada"; tocar un hueco libre abre "Nueva clase" con esa hora.
- `movil.spec.ts`: cabecera, tira de días y botón + visibles; ningún desbordamiento horizontal en
  las vistas y paneles.
- `equipo.spec.ts`: el profesor sólo ve a Marta y en Ajustes sólo su cuenta; la gerente ve a
  todos, ve el equipo sin «Añadir persona» y quita y devuelve el acceso al profesor (a la cuenta
  maestra no le aparece ningún botón); la cuenta maestra filtra el calendario por profesor, ve de
  quién es cada alumno y puede añadir personas.
- `web-publica.spec.ts`: las 4 páginas públicas responden, sin noindex ni enlaces al panel.
- `contacto.spec.ts`: el aviso de privacidad está junto al botón (con su email); enviar `/contacto` → «¡Mensaje enviado!» → se guarda (con resumen de IP, no
  la IP) → aviso en el calendario → panel de contactos → «Marcar contactado» → «Dar de alta como
  alumno» con los datos ya rellenos y el contacto enlazado. Un envío con el campo oculto relleno
  no se guarda. Borra lo que crea al terminar.
- `videollamada.spec.ts` (**Zoom simulado**): el webhook responde al reto de Zoom y rechaza firmas
  falsas; eventos firmados de entrada/salida en la sala de Ana → la clase muestra
  «Se conectó · 45 min»; de reuniones ajenas no se guarda nada. Se salta si faltan en
  `.env.local` las variables de prueba (ver `INTEGRATIONS.md` → Simulación).
- `seguridad.spec.ts`: activar la verificación desde Ajustes con el QR (el código se calcula como
  lo haría el móvil), la API con sólo contraseña devuelve 0 alumnos y con código sí, al volver a
  entrar se pide el código (uno incorrecto se rechaza) y se respeta el enlace de destino; borrar
  los datos de un alumno archivado (pide escribir BORRAR) sin rastro en el historial. Tarda ~1 min
  porque cada código nuevo espera al siguiente intervalo de 30 s.
- `acceso.spec.ts` también comprueba que, con sesión, `/admin/login?error=…` no rebota al panel.

`global-setup.ts` espera a que la API de Supabase responda: justo después de `supabase db reset`
tarda unos segundos en recargar el esquema. (Ese hueco destapó un bucle panel ↔ login cuando la
base de datos no responde; ahora se muestra «No se ha podido cargar el panel · Reintentar».)

**Aviso**: la salida de Playwright se guarda en la carpeta temporal del sistema. Si se guardara
dentro del proyecto, el patrón `*.{js,ts,…}` de la raíz en `tailwind.config.ts` hace que el servidor
de desarrollo recompile continuamente mientras se escriben las trazas y las navegaciones nunca
terminan.

## Regresión de la web pública

Antes de empezar se guardó el HTML de `/`, `/about`, `/cursos` y `/contacto`. Tras el build de
producción final se comparó título, texto visible, metaetiquetas y enlaces `<a>`: sin diferencias.

## Pruebas manuales hechas en el navegador

Login; calendario en semana (ordenador) y día (móvil); tocar una clase y finalizarla con Bizum;
"Ver todo sobre el alumno"; panel de cobros; tocar un hueco → "+ Nuevo alumno…" → alumno y clase
creados en ese hueco. En versiones anteriores: WhatsApp, mensualidades, CSV, ajustes.

## No cubierto todavía

- **Zoom, Google Meet y Google Calendar reales**: no hay cuenta de la profesora todavía. Probado sólo con eventos y
  respuestas simuladas; ver la comprobación final en `INTEGRATIONS.md`.
- Pruebas e2e de cobros parciales, bonos y devoluciones desde la interfaz (sí cubiertas en pgTAP).
- Accesibilidad automatizada (axe).
- Recuperación de contraseña por email (depende de SMTP; en local se ve en Mailpit, puerto 54424).
