# Producto: panel privado de Alexandria Language

## Para quién

Una profesora que da clases de inglés online, sola, sobre todo desde el móvil y entre clases.
El panel sustituye a la libreta, el calendario del móvil y las notas de "quién me debe qué".

## Principios

1. **La agenda manda.** Lo primero que se ve es la próxima clase y las de hoy.
2. **Finalizar una clase en dos toques**: "Finalizar" → (opción de cobro ya precargada) → "Confirmar".
3. **Ningún dato de dinero se borra.** Los cobros y cargos erróneos se anulan con motivo y quedan
   en el historial.
4. **El estado no depende sólo del color**: cada estado lleva texto ("Cobrada", "Pendiente"…).
   Verde = hecho/cobrado, ámbar = pendiente, rojo = error/no asistió, gris = secundario.
5. **Honestidad**: abrir WhatsApp no significa que el mensaje se haya enviado; Bizum no se detecta
   solo; el CSV no es una factura.

## Pantallas

| Ruta | Para qué |
| --- | --- |
| `/admin/login` | Acceso con email y contraseña. Sin registro público |
| `/admin/recuperar`, `/admin/restablecer` | Recuperar y cambiar la contraseña |
| `/admin` (Hoy) | Próxima clase, navegación por días, hasta 4 indicadores, avisos y agenda del día con acciones rápidas |
| `/admin/agenda` | Vistas día, semana, mes, lista y "pendientes de finalizar"; nueva clase, recurrencias |
| `/admin/alumnos` | Búsqueda y filtros (activos, en pausa, archivados, con deuda); alta de alumno con horario fijo en un solo paso |
| `/admin/alumnos/[id]` | Ficha: saldo, notas, próximas clases, horario fijo, bonos, movimientos, historial y mensajes |
| `/admin/cobros` | Periodo (semana, mes, mes anterior, rango), cobrado/pendiente, deudores, por método y alumno, mensualidades, exportar CSV |
| `/admin/ajustes` | Preferencias, vacaciones, bonos, plantillas de WhatsApp, cuenta |

Navegación: barra lateral en escritorio y barra inferior en móvil.

## Acciones rápidas en cada clase

Finalizar · Cobrar · Confirmar (confirmada / cambio pedido / no confirmada) · WhatsApp ·
Videollamada · Editar/Reprogramar · Cancelar (esta o la serie) · Eliminar (sólo programadas) ·
Reabrir (deshace una finalización, revirtiendo cargo, pago o consumo de bono).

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
