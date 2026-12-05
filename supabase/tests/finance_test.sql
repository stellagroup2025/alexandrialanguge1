-- Pruebas de las reglas financieras y de seguridad (pgTAP).
-- Ejecutar con:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);

-- ---------------------------------------------------------------------------
-- Preparación: actuar como la profesora del seed.
-- ---------------------------------------------------------------------------
create temporary table t_ids (k text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

insert into t_ids select 'ws', workspace_id from public.workspace_members limit 1;

insert into public.students (workspace_id, first_name, last_name, phone, default_price_cents, billing_mode)
values ((select id from t_ids where k = 'ws'), 'Test', 'Alumno', '+34611111111', 2500, 'per_lesson');
insert into t_ids select 'stu', id from public.students where phone = '+34611111111';

-- Tres clases del alumno de prueba
insert into public.lessons (workspace_id, student_id, starts_at, ends_at, duration_min, price_cents)
select (select id from t_ids where k='ws'), (select id from t_ids where k='stu'),
       now() - make_interval(days => g), now() - make_interval(days => g) + interval '1 hour', 60, 2500
from generate_series(1, 6) g;
insert into t_ids select 'l' || row_number() over (order by starts_at desc), id
from public.lessons where student_id = (select id from t_ids where k='stu');

-- ---------------------------------------------------------------------------
-- 1. Finalizar con Bizum: clase realizada + cargo + pago + saldo 0
-- ---------------------------------------------------------------------------
select is(
  (public.finish_lesson((select id from t_ids where k='l1'), 'bizum', null, null, 'Muy bien', 'test-key-finish-1')->>'status'),
  'completed', 'finish_lesson bizum completa la clase');
select is((select status::text from public.lessons where id = (select id from t_ids where k='l1')), 'completed', 'estado realizado');
select is((select count(*)::int from public.charges where lesson_id = (select id from t_ids where k='l1')), 1, 'se crea un cargo');
select is((select count(*)::int from public.payments where lesson_id = (select id from t_ids where k='l1') and method = 'bizum'), 1, 'se registra el pago bizum');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 0, 'saldo a cero');

-- 2. Idempotencia: misma clave → mismo resultado, nada duplicado
select is(
  (public.finish_lesson((select id from t_ids where k='l1'), 'bizum', null, null, null, 'test-key-finish-1')->>'replayed'),
  'true', 'reintento con la misma clave devuelve el resultado guardado');
select is((select count(*)::int from public.payments where student_id = (select id from t_ids where k='stu')), 1, 'no se duplica el pago');
-- 3. Doble finalización con otra clave → no-op
select is(
  (public.finish_lesson((select id from t_ids where k='l1'), 'cash', null, null, null, 'test-key-finish-1b')->>'status'),
  'already_completed', 'una clase ya realizada no se vuelve a cobrar');
select is((select count(*)::int from public.payments where student_id = (select id from t_ids where k='stu')), 1, 'sigue habiendo un único pago');

-- ---------------------------------------------------------------------------
-- 4. Pendiente de cobro → deuda
-- ---------------------------------------------------------------------------
select public.finish_lesson((select id from t_ids where k='l2'), 'pending', 90, 3000, null, 'test-key-finish-2');
select is((select duration_min from public.lessons where id = (select id from t_ids where k='l2')), 90, 'duración ajustada al finalizar');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 3000, 'deuda de 30 €');
select is((select overdue_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 3000, 'deuda vencida (clase pasada)');

-- 5. Pago parcial
select public.record_payment((select id from t_ids where k='stu'), 1000, 'cash', now(), 'parcial', null, 'test-key-pay-1');
select is((select open_cents from public.charge_balances where lesson_id = (select id from t_ids where k='l2') and voided_at is null), 2000, 'pago parcial reduce el pendiente');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 2000, 'saldo 20 €');
-- Idempotencia del pago
select public.record_payment((select id from t_ids where k='stu'), 1000, 'cash', now(), 'parcial', null, 'test-key-pay-1');
select is((select count(*)::int from public.payments where idempotency_key is null and student_id = (select id from t_ids where k='stu') and notes = 'parcial'), 1, 'pago con la misma clave no se duplica');

-- 6. Pago anticipado que cubre deuda y deja crédito
select public.record_payment((select id from t_ids where k='stu'), 7000, 'transfer', now(), 'adelanto', null, 'test-key-pay-2');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), -5000, 'crédito a favor de 50 €');
select is((select credit_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 5000, 'credit_cents 50 €');
select is((select open_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 0, 'sin deuda abierta');

-- 7. "Ya pagado anteriormente" consume el crédito, sin nuevo pago
select public.finish_lesson((select id from t_ids where k='l3'), 'prepaid', null, null, null, 'test-key-finish-3');
select is((select count(*)::int from public.payments where lesson_id = (select id from t_ids where k='l3')), 0, 'prepaid no crea pago');
select is((select open_cents from public.charge_balances where lesson_id = (select id from t_ids where k='l3') and voided_at is null), 0, 'prepaid queda cubierta por el crédito');
select is((select credit_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 2500, 'crédito restante 25 €');

-- ---------------------------------------------------------------------------
-- 8. Bonos: consumir una única sesión
-- ---------------------------------------------------------------------------
select public.sell_package((select id from t_ids where k='stu'), 'Bono test', 2, 4000, null, null, 'bizum', 'test-key-pack-1');
select public.finish_lesson((select id from t_ids where k='l4'), 'package', null, null, null, 'test-key-finish-4');
select is((select sessions_remaining from public.student_package_balances
           where student_id = (select id from t_ids where k='stu') and name = 'Bono test'), 1, 'bono consume una sesión');
select is((select count(*)::int from public.charges where lesson_id = (select id from t_ids where k='l4')), 0, 'clase de bono sin cargo');
select public.finish_lesson((select id from t_ids where k='l5'), 'package', null, null, null, 'test-key-finish-5');
select throws_ok(
  $$select public.finish_lesson((select id from t_ids where k='l6'), 'package', null, null, null, 'test-key-finish-6')$$,
  'no_package_available', 'sin sesiones disponibles se rechaza');
select is((select status::text from public.lessons where id = (select id from t_ids where k='l6')), 'scheduled', 'la clase no queda a medias si falla');

-- 9. Mensualidad: sin cargo adicional
select public.finish_lesson((select id from t_ids where k='l6'), 'monthly', null, null, null, 'test-key-finish-6b');
select is((select billing::text from public.lessons where id = (select id from t_ids where k='l6')), 'monthly', 'clase incluida en mensualidad');
select is((select count(*)::int from public.charges where lesson_id = (select id from t_ids where k='l6')), 0, 'mensualidad no genera cargo por clase');

-- ---------------------------------------------------------------------------
-- 10. Reabrir (corrección): cargo anulado, sesión devuelta, auditoría
-- ---------------------------------------------------------------------------
select public.reopen_lesson((select id from t_ids where k='l5'), 'Marcada por error');
select is((select sessions_remaining from public.student_package_balances
           where student_id = (select id from t_ids where k='stu') and name = 'Bono test'), 1, 'reabrir devuelve la sesión del bono');
select public.reopen_lesson((select id from t_ids where k='l2'), 'Importe mal puesto');
select is((select count(*)::int from public.charges where lesson_id = (select id from t_ids where k='l2') and voided_at is not null), 1, 'el cargo se anula, no se borra');
select ok((select count(*) from public.audit_logs where action = 'reopen_lesson') >= 2, 'reaperturas auditadas');
select ok((select credit_cents from public.student_balances where student_id = (select id from t_ids where k='stu')) > 0,
  'los pagos de una clase reabierta quedan como crédito');

-- 11. Anular pago → la deuda reaparece
select public.finish_lesson((select id from t_ids where k='l2'), 'pending', null, 3000, null, 'test-key-finish-2b');
-- cargos 2500+2500+4000+3000 = 12000; pagos 2500+1000+7000+4000 = 14500
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), -2500, 'saldo cuadrado tras refinalizar');
select public.void_payment((select id from public.payments where notes = 'adelanto'), 'Transferencia devuelta');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 4500, 'anular el pago reabre la deuda');

-- 12. Devolución sólo con crédito suficiente
select throws_ok(
  $$select public.refund_credit((select id from t_ids where k='stu'), 100, 'bizum', 'Devolución test')$$,
  'insufficient_credit', 'no se puede devolver sin crédito');
select public.add_adjustment((select id from t_ids where k='stu'), -6500, 'Descuento por fidelidad');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), -2000, 'ajuste negativo genera crédito');
select public.refund_credit((select id from t_ids where k='stu'), 2000, 'bizum', 'Devolución del saldo');
select is((select balance_cents from public.student_balances where student_id = (select id from t_ids where k='stu')), 0, 'devolución deja el saldo a cero');

-- 13. Ninguna asignación supera pago o cargo (invariante)
select is((select count(*)::int from public.payment_balances where unallocated_cents < 0), 0, 'ningún pago sobreasignado');
select is((select count(*)::int from public.charge_balances where open_cents < 0), 0, 'ningún cargo sobreasignado');

-- ---------------------------------------------------------------------------
-- 14. Seguridad: escritura directa prohibida en tablas financieras
-- ---------------------------------------------------------------------------
select throws_ok(
  $$insert into public.payments (workspace_id, student_id, amount_cents, method)
    values ((select id from t_ids where k='ws'), (select id from t_ids where k='stu'), 100, 'cash')$$,
  '42501', null, 'el cliente no puede insertar pagos directamente');
with u as (update public.lessons set price_cents = 1 where id = (select id from t_ids where k='l1') returning 1)
select is((select count(*)::int from u), 0, 'una clase realizada no se puede editar directamente');
select is((select price_cents from public.lessons where id = (select id from t_ids where k='l1')), 2500, 'el precio de la clase realizada no cambia');

-- ---------------------------------------------------------------------------
-- 15. Aislamiento entre workspaces
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}';
select is((select count(*)::int from public.students where phone = '+34611111111'), 0, 'otra usuaria no ve alumnos ajenos');
select is((select count(*)::int from public.payments where student_id = (select id from t_ids where k='stu')), 0, 'otra usuaria no ve pagos ajenos');
select throws_ok(
  $$select public.record_payment((select id from t_ids where k='stu'), 100, 'cash')$$,
  '42501', null, 'otra usuaria no puede registrar pagos en otro workspace');
select throws_ok(
  $$select public.finish_lesson((select id from t_ids where k='l1'), 'cash')$$,
  '42501', null, 'otra usuaria no puede finalizar clases ajenas');

-- Anónimo: sin acceso
reset role;
set local role anon;
select throws_ok($$select count(*) from public.students$$, '42501', null, 'anon no puede leer alumnos');

-- ---------------------------------------------------------------------------
-- 16. Recurrencias y horario de verano (Europe/Madrid)
-- ---------------------------------------------------------------------------
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';
insert into public.recurrence_rules (workspace_id, student_id, weekdays, local_time, duration_min, price_cents, starts_on, until)
values ((select id from t_ids where k='ws'), (select id from t_ids where k='stu'), array[1]::smallint[], '18:00', 60, 2500, '2027-03-15', '2027-04-12');
select is(public.generate_series_lessons((select id from public.recurrence_rules where starts_on = '2027-03-15'), '2027-04-30'), 5,
  '5 lunes entre el 15/03 y el 12/04');
select is(
  (select array_agg(to_char(starts_at at time zone 'Europe/Madrid', 'HH24:MI') order by starts_at)::text
   from public.lessons where series_id = (select id from public.recurrence_rules where starts_on = '2027-03-15')),
  '{18:00,18:00,18:00,18:00,18:00}', 'las 18:00 locales se mantienen tras el cambio de hora');

select * from finish();
rollback;
