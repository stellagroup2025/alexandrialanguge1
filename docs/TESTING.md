# Pruebas

## Resumen (última ejecución: 5 de diciembre de 2026)

| Tipo | Comando | Resultado |
| --- | --- | --- |
| Unitarias (Vitest) | `npm test` | 72/72 |
| Base de datos (pgTAP) | `npm run test:db` | 57/57 |
| Extremo a extremo (Playwright) | `npm run test:e2e` | 16/16 |
| Tipos | `npm run typecheck` | Sólo fallan 6 errores previos en `components/loading-indicator.tsx` (no usado) |
| Lint del panel | `npm run lint:panel` | Sin errores ni avisos |
| Lint completo | `npm run lint` | 17 errores y 4 avisos, todos en archivos públicos previos |
| Build | `npm run build` | Correcto |
| Regresión web pública | Comparación de HTML (ver abajo) | Título, texto, metadatos y enlaces idénticos |

## Unitarias — `tests/unit`

- `dates.test.ts`: conversión hora local → UTC en invierno, verano y los dos días de cambio de hora;
  ida y vuelta; día de 23 h; aritmética de fechas; "hoy" en Madrid vs UTC.
- `money-whatsapp-csv.test.ts`: análisis de importes (`20,5`, `1.234,56`, `1,234.56`, rechazo de
  ambiguos como `12,345`), formato, normalización de teléfonos, enlaces `wa.me`, plantillas, CSV
  (inyección de fórmulas, BOM), periodos de informes.
- `lesson-logic.test.ts`: opción de cobro precargada y estados de cobro/clase.
- `video.test.ts`: cifrado de tokens (ida y vuelta, manipulación, clave equivocada); variables que
  faltan; OAuth de Zoom y Google con respuestas simuladas (cabeceras, permiso retirado →
  reconectar, se conserva el refresh token); firma HMAC del webhook de Zoom (correcta, secreto o
  cuerpo cambiados, más de 5 min), reto de validación, lectura de entradas/salidas y anfitriona;
  participantes de Meet; minutos de asistencia (solapes, ventana ±30 min, anfitriona excluida,
  «No se conectó» sólo con datos de toda la clase).

## Base de datos — `supabase/tests/*.sql`

`video_test.sql`: la profesora ve su conexión y la asistencia; los tokens son ilegibles desde el
cliente; el cliente no puede inventar asistencias, desconectar ni cambiar la cuenta; otro espacio
y anónimos no ven nada.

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
- `web-publica.spec.ts`: las 4 páginas públicas responden, sin noindex ni enlaces al panel.
- `videollamada.spec.ts` (**Zoom simulado**): el webhook responde al reto de Zoom y rechaza firmas
  falsas; eventos firmados de entrada/salida en la sala de Ana → la clase muestra
  «Se conectó · 45 min»; de reuniones ajenas no se guarda nada. Se salta si faltan en
  `.env.local` las variables de prueba (ver `INTEGRATIONS.md` → Simulación).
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

- **Zoom y Google Meet reales**: no hay cuenta de la profesora todavía. Probado sólo con eventos y
  respuestas simuladas; ver la comprobación final en `INTEGRATIONS.md`.
- Pruebas e2e de cobros parciales, bonos y devoluciones desde la interfaz (sí cubiertas en pgTAP).
- Accesibilidad automatizada (axe).
- Recuperación de contraseña por email (depende de SMTP; en local se ve en Mailpit, puerto 54424).
