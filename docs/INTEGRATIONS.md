# Integraciones

## Supabase (activa)

Base de datos, autenticación y RLS. Clientes en `lib/supabase/`:
`server.ts` (Server Components y Actions, cookies), `client.ts` (navegador, sólo login y
recuperación), `middleware.ts` (refresco de sesión).

## WhatsApp mediante `wa.me` (activa)

- `lib/admin/whatsapp.ts`: normaliza el teléfono a E.164, rellena la plantilla y construye
  `https://wa.me/<número>?text=<texto codificado>`.
- Plantillas editables en Ajustes. Variables: `{nombre}`, `{fecha}`, `{hora}`, `{duracion}`, `{importe}`,
  `{saldo}`, `{enlace}`, `{sesiones}`, `{clases}`. Las variables sin valor
  se eliminan del texto.
- Al abrir WhatsApp se guarda un registro con estado **abierto**. Sólo pasa a **enviado** si la
  profesora lo marca. El panel no puede saber si el mensaje se envió.
- No se usa ninguna automatización no oficial de WhatsApp Web.

**Futuro**: la API oficial de WhatsApp Business (Meta Cloud API) permitiría recordatorios
automáticos y estados reales (`delivered`, `read`; ya existen en `message_status`). Requiere
cuenta de Meta Business verificada, plantillas aprobadas y tiene coste por conversación.

## Videollamada (activa, sólo enlaces)

Enlace por alumno o por defecto en Ajustes. El botón abre el enlace; no hay integración con
Zoom/Meet/Teams.

## Bizum y transferencias (manual)

Se registran a mano. **No hay detección automática**: requeriría una integración bancaria
autorizada (PSD2/agregador), que no está contratada.

## Exportación CSV (activa)

`/admin/cobros/exportar?from=AAAA-MM-DD&to=AAAA-MM-DD` (botón en Cobros): cobros y devoluciones del periodo con `;` como separador, coma decimal y BOM
UTF-8 (Excel en español lo abre bien). No es una factura.

## Preparadas, sin activar

| Integración | Estado |
| --- | --- |
| Enlaces de confirmación `/confirmar/[token]` | Tabla `confirmation_tokens` (sólo hash del token). Falta la ruta pública y el envío |
| Captación de leads desde `/contacto` | Tabla `leads` con estados. Falta conectar el formulario público (hoy no envía nada) y la pantalla |
| Portal de alumnos `/alumnos` y reservas `/reservar` | No creadas para no añadir URLs públicas sin contenido. Ver `ROADMAP.md` |
| Google Calendar / ICS | No implementado |
