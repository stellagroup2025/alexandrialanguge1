# Reglas de negocio

## Alumnos

- Modo de cobro: **por clase**, **liquidación mensual** (se acumula y se cobra a fin de mes),
  **mensualidad fija** (importe fijo al mes, las clases no generan cargo) o **bono**.
- El teléfono se normaliza a E.164 (por defecto prefijo +34). No puede repetirse entre alumnos no
  archivados.
- Archivar un alumno termina sus horarios fijos y borra las clases futuras programadas de esos
  horarios. Las clases sueltas futuras se mantienen (se pueden cancelar a mano). No borra su
  historial ni su dinero. Se puede restaurar (los horarios fijos habría que volver a crearlos).
- Los alumnos no se eliminan nunca.

## Clases

- Estados: programada, realizada, cancelada, no asistió. "Sin finalizar" = programada cuya hora ya
  pasó (aviso «sin finalizar» encima del calendario, que abre la lista para cerrarlas).
- Confirmación (informativa): sin confirmar, confirmada, rechazada, cambio pedido.
- Al crear o mover una clase se avisa si se solapa con otra; se puede guardar igualmente.
- Una clase realizada no se edita: primero se **reabre** (se revierte lo que generó al finalizar).
- Cancelar una clase no genera cargo. Se puede cancelar sólo esa o toda la serie desde esa fecha.
- Sólo se pueden eliminar clases programadas.
- Los días de vacaciones se marcan en Ajustes; opcionalmente se cancelan las clases de esos días.

## Recurrencias

- Semanal, quincenal o cada N semanas, en uno o varios días, a una hora local fija.
- Las clases se generan hasta 84 días vista y se amplían solas al abrir la agenda.
- La hora local se respeta aunque cambie el horario de verano (18:00 sigue siendo 18:00).
- "Cambiar esta y las siguientes" parte la serie: la antigua termina y nace una nueva.
- Terminar un horario fijo borra sus clases futuras programadas (no las realizadas).

## Finalizar y cobrar

- Finalizar es una única transacción: o se hace todo (clase, cargo, cobro, bono) o nada.
- Es idempotente: pulsar dos veces o reintentar tras un corte no duplica el cobro.
- Si el alumno tiene saldo a favor y se elige "Ya pagado antes", se usa ese saldo; si no alcanza,
  el resto queda pendiente y se avisa.
- "Descontar del bono" sólo se ofrece si hay sesiones; si el bono se agota se avisa.
- Un cobro sin cargo asociado se reparte automáticamente entre las deudas más antiguas; si sobra,
  queda como saldo a favor.

## Mensualidades

- Se generan desde Cobros ("Generar mensualidades"), un cargo por alumno con mensualidad fija y mes.
  Repetirlo no duplica cargos.
- Vencen el día 1 del mes: el panel las muestra como vencidas desde ese día si no se han cobrado.
  (Decisión provisional; ver `ROADMAP.md` para un día de vencimiento configurable.)

## Bonos

- Se venden desde la ficha del alumno (catálogo en Ajustes). Pueden tener caducidad.
- Se consume primero el bono activo más antiguo. El aviso de "bono bajo" usa el umbral de Ajustes.

## Correcciones

- Los cobros y cargos erróneos se **anulan** con motivo; nunca se borran.
- Ajustes manuales y devoluciones requieren motivo y quedan en auditoría.

## WhatsApp

- Se abre `wa.me` con el texto de la plantilla rellenado. El panel registra que se **abrió**, no que
  se envió. La profesora puede marcarlo como enviado.
- No se usa ninguna automatización no oficial de WhatsApp Web.

## Lo que el sistema no hace

- No detecta pagos de Bizum ni transferencias: se registran a mano.
- No emite facturas ni es un software de facturación homologado. El CSV es un listado de apoyo
  para la gestoría.
- No garantiza por sí mismo el cumplimiento del RGPD u otra normativa (ver `SECURITY.md`).
