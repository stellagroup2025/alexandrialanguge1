# Base de datos

Postgres en Supabase. Todo el esquema está en `supabase/migrations/`:

| Migración | Contenido |
| --- | --- |
| `20261205000001_core_schema.sql` | Tipos, tablas, restricciones, índices, auditoría |
| `20261205000002_rls.sql` | RLS y permisos |
| `20261205000003_functions.sql` | Vistas de saldos y funciones transaccionales (RPC) |

Tipos TypeScript generados en `lib/supabase/database.types.ts` (`npm run db:types`).

## Tablas

| Tabla | Qué guarda |
| --- | --- |
| `workspaces`, `workspace_members` | Espacio de trabajo (la academia) y su equipo: `owner` (cuenta maestra), `manager` (gerente), `teacher` (profesor/a); `display_name`, `disabled_at` (acceso quitado). `admin` es un valor antiguo que ya no se usa |
| `settings` | Nombre de la profesora y del negocio, precio y duración por defecto, prefijo telefónico, enlace de videollamada, umbral de bono bajo, zona horaria (en `workspaces`) |
| `students` | Alumnos: contacto (teléfono E.164), nivel, modo de cobro, precio, mensualidad, método preferido, pagador, estado (activo/pausa/archivado) |
| `recurrence_rules` | Horarios fijos: días ISO, hora local, zona, frecuencia (semanal, quincenal, cada N semanas), inicio, fin, `generated_until` |
| `lessons` | Clases (individuales). Estado, confirmación, cobro (`charge`/`monthly`/`package`/`free`), precio, notas |
| `time_off` | Vacaciones y días no laborables |
| `charges` | Lo que se debe: clase, mensualidad, venta de bono, saldo inicial, ajuste, devolución. Siempre positivo |
| `payments` | Lo que se ha recibido: Bizum, efectivo, transferencia, tarjeta, otro, saldo inicial, ajuste. Siempre positivo |
| `payment_allocations` | Qué parte de cada pago cubre cada cargo (FIFO) |
| `packages`, `student_packages`, `package_movements` | Catálogo de bonos, bonos vendidos y movimientos (consumo, devolución de sesión, ajuste) |
| `message_templates`, `message_logs` | Plantillas de WhatsApp y registro de mensajes abiertos/enviados |
| `confirmation_tokens` | Preparada para enlaces de confirmación (sólo se guarda el hash). Sin uso todavía |
| `leads` | Mensajes del formulario `/contacto` (vía `submit_contact`, único acceso anónimo: sólo insertar). Guarda un resumen diario de la IP (`ip_hash`), nunca la IP |
| `private.web_contact_target` | A qué academia llegan los mensajes de la web (opcional si sólo hay una). Fuera de la API |
| `operation_keys` | Respuestas guardadas por clave de idempotencia |
| `audit_logs` | Quién cambió qué y cuándo (alumnos, clases, ajustes y operaciones de dinero) |
| `video_connections` | Cuenta de Zoom/Meet conectada por espacio (email, id de cuenta, último error y sincronización). Sin secretos. Lectura para miembros; escritura sólo servidor |
| `video_credentials` | Tokens OAuth **cifrados**. RLS sin políticas: ilegible desde el cliente |
| `meeting_participations` | Entradas y salidas en las salas de los alumnos (sin emails). Lectura para miembros; la escriben el webhook y la sincronización |

`students.meeting_provider` + `students.meeting_external_id` identifican la sala fija de cada
alumno (únicos por espacio); `settings.auto_meeting_provider` decide si se crea sola al dar de
alta un alumno.

## Modelo económico

- **Saldo** de un alumno = cargos activos − pagos activos. Positivo = debe; negativo = saldo a favor.
- Un pago se reparte entre los cargos abiertos más antiguos (`private.allocate_student`). Lo que no
  se reparte queda como saldo a favor y se aplica solo al siguiente cargo.
- Una **devolución** es un cargo de tipo `refund` que consume saldo a favor (sólo si lo hay).
- Un **ajuste** es un cargo (aumenta la deuda) o un pago de tipo `adjustment` (la reduce), siempre
  con motivo. El saldo inicial al migrar alumnos usa el tipo `opening_balance`.
- **Nada se borra**: cargos y pagos se anulan (`voided_at`, `void_reason`, `voided_by`) y sus
  repartos se recalculan.
- No existe ningún campo `paid` booleano: "cobrada" se calcula (`charge_balances.open_cents = 0`).

Vistas (`security_invoker`, respetan RLS): `charge_balances`, `payment_balances`,
`student_balances` (cargado, pagado, saldo, pendiente, vencido, a favor) y `student_package_balances`.

## Funciones (RPC)

La pertenencia (`private.is_member`) exige además la verificación en dos pasos (`aal2`) a
quien la tenga activada (`private.mfa_satisfied`) y que no le hayan quitado el acceso. Cada alumno
tiene un profesor (`students.teacher_id`): los profesores sólo ven a sus alumnos y lo que cuelga
de ellos (`private.can_access_student`); cuenta maestra y gerente ven todo (`private.sees_all`).
Equipo: `team_members`, `add_team_member` y `update_team_member` (sólo cuenta maestra),
`set_member_access` (cuenta maestra; la gerente, sólo a profesores). Todas comprueban pertenencia, bloquean al
alumno y registran auditoría. Las que aceptan
`p_idempotency_key` devuelven la misma respuesta si se repite la llamada.

| Función | Uso |
| --- | --- |
| `finish_lesson` | Finaliza una clase con una de las 8 opciones; devuelve JSON con cargo, pago, bono, pendiente y avisos |
| `reopen_lesson` | Deshace una finalización (anula cargo/pago generados, devuelve la sesión del bono) |
| `record_payment` | Registra un cobro (opcionalmente asociado a un cargo) |
| `void_payment`, `void_charge` | Anulan con motivo |
| `erase_student_personal_data` | Derecho de supresión de un alumno archivado (ver `SECURITY.md`); marca `students.erased_at` |
| `add_adjustment` | Ajuste firmado o saldo inicial |
| `refund_credit` | Devuelve saldo a favor |
| `sell_package` | Vende un bono (cargo + pago opcional) |
| `generate_monthly_charges` | Mensualidades fijas de un mes; idempotente por alumno y mes |
| `generate_series_lessons`, `extend_all_series`, `end_series`, `split_series` | Recurrencias |
| `financial_summary` | Resumen de un periodo para la pantalla de cobros y el CSV |
| `bootstrap_workspace` | Sólo `service_role`: crea espacio, ajustes y plantillas para un usuario |

## Restricciones importantes

- Una clase finalizada no se puede editar ni borrar (RLS y `check`); hay que reabrirla.
- Sólo un cargo activo por clase; sólo un consumo de bono activo por clase.
- Un reparto nunca supera el importe del pago ni el del cargo (trigger de restricción).
- Teléfono en formato E.164 y único por espacio entre alumnos no archivados.

## Datos de desarrollo

`supabase/seed.sql` crea **datos ficticios** sólo para local: la cuenta maestra
`profe@academia.test`, una gerente (`gerente@academia.test`, con Ana y Luis), un profesor
(`profesor@academia.test`, con Marta), otra academia (`otra@academia.test`, para probar el
aislamiento), alumnos inventados, horarios y un bono. No hay datos personales reales.

## Pruebas

`supabase/tests/finance_test.sql` (pgTAP, 48 comprobaciones): ver `TESTING.md`.
