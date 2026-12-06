-- Equipo: cuenta maestra (owner), gerente (manager) y profesor (teacher).
-- Seed: Ana y Luis son de la gerente; Marta, del profesor.
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

create temp table t as
select (select id from public.students where first_name = 'Ana') as ana,
       (select id from public.students where first_name = 'Luis') as luis,
       (select id from public.students where first_name = 'Marta') as marta,
       (select workspace_id from public.students where first_name = 'Ana') as ws,
       '00000000-0000-4000-8000-000000000001'::uuid as owner,
       '00000000-0000-4000-8000-000000000003'::uuid as manager,
       '00000000-0000-4000-8000-000000000004'::uuid as teacher;
grant select on t to authenticated;

create temp table expected as
select (select count(*)::int from public.lessons where student_id = (select marta from t)) as marta_lessons;
grant select on expected to authenticated;

insert into public.leads (workspace_id, name, email, phone, message)
values ((select ws from t), 'Contacto Web', 'web@example.test', '+34600000777', 'Hola');

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p::text, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;

-- 1. Profesor: sólo lo suyo -------------------------------------------------------
set local role authenticated;
select pg_temp.as_user((select teacher from t));

select is((select count(*)::int from public.students), 1, 'el profesor sólo ve a su alumna');
select is((select first_name from public.students), 'Marta', 'que es Marta');
select is((select count(*)::int from public.lessons), (select marta_lessons from expected), 've todas las clases de Marta');
select is((select count(*)::int from public.lessons where student_id = (select ana from t)), 0, 'y ninguna de Ana');
select is((select count(*)::int from public.charges where student_id <> (select marta from t)), 0, 'ni cargos ajenos');
select is((select count(*)::int from public.payments where student_id <> (select marta from t)), 0, 'ni pagos ajenos');
select is((select count(*)::int from public.student_balances where student_id <> (select marta from t)), 0, 'ni saldos ajenos');
select is((select count(*)::int from public.leads), 0, 'ni los contactos de la web');
select is((select count(*)::int from public.audit_logs), 0, 'ni el historial');
select is((select count(*)::int from public.workspace_members), 1, 'del equipo sólo ve su propia fila');
select ok((select count(*)::int from public.settings) = 1, 'lee los ajustes de la academia');

select throws_ok($$ select public.record_payment((select ana from t), 1000, 'cash'::public.payment_method) $$,
  '42501', null, 'no puede cobrar a un alumno ajeno');
select lives_ok($$ select public.record_payment((select marta from t), 1000, 'cash'::public.payment_method) $$,
  'sí a su alumna');
select throws_ok($$ insert into public.lessons (workspace_id, student_id, starts_at, ends_at, duration_min, price_cents)
  values ((select ws from t), (select ana from t), now() + interval '3 days', now() + interval '3 days 1 hour', 60, 2000) $$,
  '42501', null, 'no puede poner clases a un alumno ajeno');
select throws_ok($$ insert into public.message_logs (workspace_id, student_id, body)
  values ((select ws from t), (select ana from t), 'Hola') $$,
  '42501', null, 'ni registrar mensajes de alumnos ajenos');
select throws_ok($$ select public.team_members((select ws from t)) $$, '42501', null, 'no ve la lista del equipo');
select throws_ok($$ select public.erase_student_personal_data((select marta from t)) $$,
  '42501', null, 'no borra datos personales');
select is(public.generate_monthly_charges((select ws from t), date_trunc('month', now())::date), 0,
  'las mensualidades de alumnos ajenos no las genera');
select ok(public.financial_summary((select ws from t), now() - interval '1 year', now() + interval '1 year')::text not like '%Ana%',
  'el resumen de dinero sólo incluye lo suyo');

update public.settings set business_name = 'Cambiado por el profesor' where workspace_id = (select ws from t);

insert into public.students (workspace_id, first_name, billing_mode)
values ((select ws from t), 'Nuevo', 'per_lesson');
select is((select teacher_id from public.students where first_name = 'Nuevo'), (select teacher from t),
  'el alumno que crea queda asignado a él');
select throws_ok($$ insert into public.students (workspace_id, first_name, billing_mode, teacher_id)
  values ((select ws from t), 'Ajeno', 'per_lesson', (select manager from t)) $$,
  '42501', null, 'no puede crear alumnos para otra persona');
select throws_ok($$ update public.students set teacher_id = (select manager from t) where id = (select marta from t) $$,
  '42501', null, 'ni pasar su alumna a otra persona');

reset role;
select isnt((select business_name from public.settings where workspace_id = (select ws from t)), 'Cambiado por el profesor',
  'no puede cambiar los ajustes de la academia');

-- 2. Gerente: todo lo de la academia, sin tocar perfiles ----------------------------
set local role authenticated;
select pg_temp.as_user((select manager from t));

select is((select count(*)::int from public.students where workspace_id = (select ws from t)), 4, 'la gerente ve a todos los alumnos');
select is((select count(*)::int from public.leads), 1, 'y los contactos de la web');
select is((select count(*)::int from public.team_members((select ws from t))), 3, 've el equipo');
select throws_ok($$ select public.add_team_member((select ws from t), 'otra@academia.test', 'teacher', 'Otra') $$,
  '42501', null, 'no crea perfiles');
select throws_ok($$ select public.update_team_member((select ws from t), (select teacher from t), 'manager', 'Ascenso') $$,
  '42501', null, 'ni cambia roles');
select throws_ok($$ select public.set_member_access((select ws from t), (select owner from t), false) $$,
  'P0001', 'cannot_change_owner', 'ni quita el acceso a la cuenta maestra');
select lives_ok($$ update public.settings set business_name = 'Academia de prueba' where workspace_id = (select ws from t) $$,
  'gestiona los ajustes');
select lives_ok($$ update public.students set teacher_id = (select manager from t) where first_name = 'Nuevo' $$,
  'reasigna alumnos');
select throws_ok($$ update public.students set teacher_id = (select owner from t) where first_name = 'Nuevo' $$,
  '22023', 'invalid_teacher', 'la cuenta maestra no da clases');
select lives_ok($$ select public.set_member_access((select ws from t), (select teacher from t), false) $$,
  'quita el acceso a un profesor');

select pg_temp.as_user((select teacher from t));
select is((select count(*)::int from public.students), 0, 'sin acceso, el profesor no ve nada');
select throws_ok($$ select public.record_payment((select marta from t), 500, 'cash'::public.payment_method) $$,
  '42501', null, 'ni puede cobrar');

select pg_temp.as_user((select manager from t));
select lives_ok($$ select public.set_member_access((select ws from t), (select teacher from t), true) $$, 'y se lo devuelve');
select pg_temp.as_user((select teacher from t));
select is((select count(*)::int from public.students), 1, 'el profesor vuelve a ver a su alumna');

-- 3. Cuenta maestra -------------------------------------------------------------
select pg_temp.as_user((select owner from t));
select is((select count(*)::int from public.students where workspace_id = (select ws from t)), 4, 'la cuenta maestra ve todo');
select throws_ok($$ select public.add_team_member((select ws from t), 'nadie@academia.test', 'teacher', 'Nadie') $$,
  'P0002', 'user_not_found', 'para añadir un perfil, la cuenta de acceso debe existir');
select throws_ok($$ select public.add_team_member((select ws from t), 'otra@academia.test', 'teacher', 'Otra') $$,
  'P0001', 'member_elsewhere', 'no se mezclan academias');
select throws_ok($$ select public.add_team_member((select ws from t), 'profesor@academia.test', 'owner', 'Profe') $$,
  '22023', 'invalid_role', 'no se crean más cuentas maestras');
select lives_ok($$ select public.set_member_access((select ws from t), (select manager from t), false) $$,
  'puede quitar el acceso a la gerente');
select pg_temp.as_user((select manager from t));
select is((select count(*)::int from public.students), 0, 'y la gerente deja de ver datos');

select * from finish();
rollback;
