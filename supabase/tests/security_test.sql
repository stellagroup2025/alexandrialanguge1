-- Verificación en dos pasos en la base de datos, historial sin datos personales
-- y borrado de datos personales de un alumno.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Datos de partida (como postgres) --------------------------------------------
create temp table t as
select (select id from public.students where first_name = 'Marta') as marta,
       (select id from public.students where first_name = 'Luis') as luis;
grant select on t to authenticated;

insert into public.message_logs (workspace_id, student_id, body)
select workspace_id, id, 'Hola Marta, te recuerdo la clase' from public.students where id = (select marta from t);

-- La profesora (usuaria 1) activa la verificación en dos pasos.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at, secret)
values (gen_random_uuid(), '00000000-0000-4000-8000-000000000001', 'móvil', 'totp', 'verified', now(), now(), 'SECRETO');

-- 1. Sesión SÓLO con contraseña (aal1): no ve ni toca nada -----------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}', true);

select is((select count(*)::int from public.students), 0, 'con sólo la contraseña no se ven alumnos');
select is((select count(*)::int from public.workspace_members), 0, 'ni a qué academia pertenece');
select is((select count(*)::int from public.payments), 0, 'ni los pagos');
select throws_ok(
  $$ select public.record_payment((select luis from t), 1000, 'cash'::public.payment_method) $$,
  '42501', null, 'ni puede registrar pagos');
select throws_ok(
  $$ select public.erase_student_personal_data((select marta from t)) $$,
  '42501', null, 'ni borrar datos');

-- 2. Con el segundo paso (aal2): todo normal ------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((select count(*)::int from public.students) >= 3, 'con el segundo paso ve sus alumnos');
select is((select count(*)::int from public.workspace_members), 3, 've su academia y su equipo');

-- 3. Otra usuaria sin factor: con contraseña basta (hasta que active el suyo) ---
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.students), 1, 'sin factor activado, aal1 sigue funcionando');

-- 4. Historial sin datos personales -------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}', true);
update public.students set phone = '+34600000777', level = 'C2' where id = (select luis from t);

reset role;
select is(
  (select data #>> '{changes,phone}' from public.audit_logs where entity = 'students' and entity_id = (select luis from t) order by id desc limit 1),
  '(cambiado)', 'el historial dice que cambió el teléfono, sin guardarlo');
select is(
  (select data #>> '{changes,level,new}' from public.audit_logs where entity = 'students' and entity_id = (select luis from t) order by id desc limit 1),
  'C2', 'los datos no personales sí se guardan');
select is(
  (select count(*)::int from public.audit_logs where data::text like '%600000777%' or data::text like '%Ejemplo%' or data::text like '%Refuerzo escolar%'),
  0, 'ningún registro del historial contiene teléfonos, apellidos ni objetivos');

-- 5. Borrar datos personales --------------------------------------------------
set local role authenticated;
select throws_ok(
  $$ select public.erase_student_personal_data((select marta from t)) $$,
  'P0001', 'student_not_archived', 'sólo se puede con alumnos archivados');

update public.students set status = 'archived', archived_at = now() where id = (select marta from t);
select lives_ok($$ select public.erase_student_personal_data((select marta from t)) $$, 'se borran los datos de un archivado');

reset role;
select is((select first_name || ' ' || last_name from public.students where id = (select marta from t)),
  'Alumno borrado ' || left((select marta from t)::text, 8), 'el nombre queda anónimo');
select ok((select phone is null and email is null and private_notes is null and goals is null
           from public.students where id = (select marta from t)), 'sin teléfono, email, notas ni objetivos');
select is((select count(*)::int from public.message_logs where student_id = (select marta from t)), 0, 'sus WhatsApp se borran');
select ok((select count(*) from public.charges where student_id = (select marta from t)) > 0, 'los cargos se conservan');
select ok((select count(*) from public.payments where student_id = (select marta from t)) > 0, 'los pagos se conservan');

set local role authenticated;
select is((select public.erase_student_personal_data((select marta from t)) ->> 'already_erased'), 'true', 'repetirlo no hace nada');

set local role anon;
select throws_ok($$ select public.erase_student_personal_data((select marta from t)) $$, '42501', null, 'anónimo no puede');

select * from finish();
rollback;
