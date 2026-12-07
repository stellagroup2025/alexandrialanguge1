# Hoja de ruta

## Hecho (fases 0–5 y parte de 6–7)

- [x] Fase 0 — Auditoría (`EXISTING_PROJECT.md`) y rama `feature/panel-admin`.
- [x] Fase 1 — Supabase: esquema, RLS, funciones transaccionales, seed ficticio, pgTAP.
- [x] Fase 2 — Acceso, layout del panel, noindex, navegación escritorio/móvil.
- [x] Fase 3 — Hoy, agenda (día/semana/mes/lista/pendientes), recurrencias, finalizar clase.
- [x] Fase 4 — Alumnos (alta con horario, ficha, archivar), cobros, bonos, ajustes, devoluciones.
- [x] Fase 5 — Cobros por periodo, mensualidades, deudores, CSV, plantillas y registro de WhatsApp.
- [x] Fase 6 (parcial) — Manifest instalable (sin service worker, por decisión).
- [x] Rediseño: una sola pantalla (calendario) con paneles encima, a petición de la propietaria.
- [x] Fase 7 (parcial) — Vitest, Playwright, pgTAP, ESLint del panel, build, documentación.
- [x] Seguridad antes de datos reales: verificación en dos pasos exigida en la base de datos,
      registros e historial sin datos personales, borrado de datos de un alumno.
- [x] Zoom / Google Meet preparados: sala fija por alumno y asistencia en la clase (falta conectar
      la cuenta de la profesora; ver `INTEGRATIONS.md`).
- [x] Google Calendar preparado: las clases se copian a un calendario «Clases» de cada profesora,
      con aviso (falta conectar la cuenta real; ver `INTEGRATIONS.md`).

## Pendiente

### Prioridad alta (antes de usarlo con datos reales)

- [ ] Crear el proyecto de Supabase en la UE, aplicar migraciones y crear la cuenta (requiere
      autorización y decisión de plan; ver `DEPLOYMENT.md`).
- [ ] SMTP propio para los emails de recuperación.
- [ ] Cabeceras extra en `/admin` (HSTS, Content-Security-Policy): comprobar al desplegar cuáles
      pone ya Vercel.
- [ ] Decidir cuánto tiempo se guarda el historial y los alumnos archivados, y automatizar el borrado.
- [ ] Revisión de privacidad (ver `SECURITY.md` → RGPD).
- [x] Formulario de contacto público conectado a `leads` (validación, límites, anti-bots).
- [x] Aviso de privacidad básico junto al formulario de contacto.
- [ ] Revisión legal del aviso y página de política de privacidad completa (nueva URL pública: requiere aprobación).
- [ ] Aviso por email cuando llega un contacto (requiere contratar un servicio de correo).

### Producto

- [x] Contactos de la web en el panel: nuevo → contactado → alumno (o archivado/borrado).
- [ ] Importación de alumnos por CSV (con vista previa y saldo inicial `opening_balance`).
- [ ] Día de vencimiento de mensualidades configurable (hoy vencen el día 1).
- [ ] Informes: evolución mensual de ingresos y horas, por alumno.
- [ ] Recordatorios en lote ("enviar recordatorio a todas las clases de mañana").
- [ ] Al archivar un alumno, ofrecer cancelar también sus clases sueltas futuras.

### Integraciones

- [ ] Conectar la cuenta real de Zoom o Google de la profesora y hacer la comprobación final
      (`INTEGRATIONS.md`). Zoom requiere el panel desplegado; Google Calendar se puede probar en local.
- [ ] Borrar la asistencia antigua (p. ej. a los 12 meses) y avisar a los alumnos de que se
      registra la conexión (decisión de privacidad pendiente).

- [ ] Enlaces de confirmación `/confirmar/[token]` (tabla preparada; token de un solo uso,
      caducidad, sin login).
- [ ] Exportar a calendario (ICS) para quien no use Google.
- [ ] API oficial de WhatsApp Business para recordatorios automáticos (coste por conversación).
- [ ] Portal de alumnos `/alumnos` y reservas `/reservar` (requieren cuentas de alumno o enlaces
      firmados, y decisiones de producto).
- [ ] Clases en grupo: tabla `lesson_participants` (hoy una clase = un alumno).

### Deuda técnica previa del proyecto

- [ ] Corregir los errores de ESLint y TypeScript de la web pública y quitar
      `ignoreBuildErrors`/`ignoreDuringBuilds` de `next.config.mjs`.
- [ ] Eliminar `components/loading-indicator.tsx` (no se usa y no compila con App Router).
- [ ] Dejar un solo lockfile (npm) y revisar `vercel.json`.
- [ ] Actualizar `react-day-picker` para resolver el conflicto con `date-fns` 4 y quitar `.npmrc`.
- [ ] Revisar licencias de las imágenes de stock.
