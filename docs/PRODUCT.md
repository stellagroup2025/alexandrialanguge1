# Producto: panel privado de Alexandria Language

## Para quién

Una profesora que da clases de inglés online, sola, sobre todo desde el móvil y entre clases.
El panel sustituye a la libreta, el calendario del móvil y las notas de "quién me debe qué".

## Principios

1. **Una sola pantalla: el calendario.** Todo se controla desde él. No hay secciones al mismo
   nivel que obliguen a saltar de pantalla en pantalla; lo demás se abre en paneles encima del
   calendario y al cerrarlos se vuelve exactamente donde se estaba.
2. **Tocar es actuar**: tocar una clase abre todas sus acciones; tocar un hueco libre crea una
   clase en ese día y hora (y, si hace falta, el alumno nuevo en el mismo paso).
3. **Finalizar una clase en tres toques**: clase → "Finalizar" → "Confirmar" (la forma de cobro ya
   viene elegida).
4. **Ningún dato de dinero se borra.** Los cobros y cargos erróneos se anulan con motivo.
5. **El estado no depende sólo del color**: cada clase lleva su texto ("✓ Cobrada", "Sin
   finalizar", "Pendiente 20 €"…). Verde = hecho/cobrado, ámbar = pendiente, rojo = no asistió,
   gris = cancelada.
6. **Honestidad**: abrir WhatsApp no significa que el mensaje se haya enviado; Bizum no se detecta
   solo; el CSV no es una factura.

## La pantalla

```
┌ Logo ─────────────────────────────── Alumnos · Cobros · ⚙ ┐
│ [5 sin finalizar] [Te deben 40 €] [Cobrado este mes …] …  │  ← avisos: cada uno abre su panel
│ ‹ › Hoy   Lun 30 nov – dom 6 dic        Día|Semana|Mes  +  │
│ ┌──────── calendario (semana en ordenador, día en móvil) ┐ │
│ │ bloques de clase con color + texto; huecos tocables     │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

| Qué tocas | Qué se abre (encima del calendario) |
| --- | --- |
| Una clase | Sus acciones: finalizar, cobrar, WhatsApp, videollamada, confirmar, mover, duplicar, cancelar, reabrir, y "Ver todo sobre el alumno" |
| Clase con sala de Zoom/Meet | Además: «Se conectó · N min», «En la llamada» o «No se conectó» (sólo aviso; nunca cobra solo) |
| Un hueco libre / botón + | Nueva clase en ese día y hora; desde el selector, "+ Nuevo alumno…" crea el alumno y su clase (una vez, semanal o quincenal) |
| Aviso "sin finalizar" | Lista de clases pasadas sin cerrar, para finalizarlas una tras otra |
| Aviso "Te deben" / Cobros | Quién debe (con botón de cobrar), lo cobrado por periodo, mensualidades, CSV |
| Aviso de bono bajo / un alumno | Todo sobre el alumno: saldo, bono, próximas clases, horario fijo, pagos, historial |
| Alumnos | Buscador y filtros (activos, deben, en pausa, archivados) y alta |
| ⚙ Ajustes | Preferencias, videollamadas (conectar Zoom/Meet), vacaciones, bonos, plantillas de WhatsApp, cuenta |

Cada panel tiene su dirección (`/admin?panel=cobros`, `/admin?alumno=…`), así que el botón
"atrás" del móvil lo cierra y se puede recargar sin perder el sitio. Las rutas antiguas
(`/admin/agenda`, `/admin/alumnos`, `/admin/cobros`, `/admin/ajustes`) redirigen a su panel.

Acceso: `/admin/login`, `/admin/recuperar`, `/admin/restablecer`.

## Opciones al finalizar

| Opción | Qué hace |
| --- | --- |
| Recibido por Bizum / en efectivo / por transferencia | Cargo de la clase + cobro del mismo importe |
| Pendiente de pago | Cargo abierto (deuda) |
| Ya pagado antes | Cargo cubierto con el saldo a favor; si no alcanza, el resto queda pendiente |
| Incluida en la mensualidad | Sin cargo por clase (la mensualidad se carga aparte) |
| Descontar del bono | Consume una sesión del bono activo más antiguo |
| Sin coste | Clase gratuita (prueba, recuperación…) |

La opción viene precargada según el modo de cobro del alumno (por clase, liquidación mensual,
mensualidad fija o bono), su método preferido y su saldo a favor.

## Fuera de alcance en esta versión

Ver `ROADMAP.md`: portal de alumnos, reservas, enlaces de confirmación, captación de leads en la
web, importación CSV, Google Calendar, API de WhatsApp Business, clases en grupo.
