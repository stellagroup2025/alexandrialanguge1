-- Google Calendar: los cambios en clases y alumnos marcan la copia pendiente, y
-- las tablas de conexión, tokens y eventos no se pueden leer ni escribir desde el cliente.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temp table t as
select (select id from public.students where first_name = 'Marta') as marta,
       (select id from public.lessons where student_id = (select id from public.students where first_name = 'Marta')
         order by starts_at limit 1) as lesson,
       (select workspace_id from public.students where first_name = 'Marta') as ws,
       '00000000-0000-4000-8000-000000000003'::uuid as manager,
       '00000000-0000-4000-8000-000000000004'::uuid as teacher,
       '00000000-0000-4000-8000-000000000002'::uuid as other;
grant select on t to authenticated;

create function pg_temp.as_user(p uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p::text, 'role', 'authenticated', 'aal', 'aal1')::text, true);
$$;
create function pg_temp.dirty() returns boolean language sql security definer as $$
  select dirty_at is not null from public.calendar_sync_state where workspace_id = (select ws from t);
$$;
grant execute on function pg_temp.dirty() to authenticated;
create function pg_temp.clean() returns void language sql security definer as $$
  update public.calendar_sync_state set dirty_at = null where workspace_id = (select ws from t);
$$;
grant execute on function pg_temp.clean() to authenticated;

-- 1. Sin Google Calendar conectado, nada se marca --------------------------------
update public.lessons set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' where id = (select lesson from t);
select is((select count(*)::int from public.calendar_sync_state), 0, 'sin conexión no se crea estado de copia');

-- Datos: el profesor y la gerente han conectado su Google.
insert into public.calendar_connections (workspace_id, user_id, account_email, calendar_id)
select ws, teacher, 'profesor@gmail.test', 'cal-profesor' from t
union all select ws, manager, 'gerente@gmail.test', 'cal-gerente' from t;
insert into public.calendar_credentials (workspace_id, user_id, token_ciphertext) select ws, teacher, 'cifrado-de-prueba' from t;
insert into public.calendar_events (workspace_id, event_key, user_id, google_event_id, lesson_ids, starts_at, body_hash)
select ws, 'l:' || lesson, teacher, replace(lesson::text, '-', ''), array[lesson], now(), 'h' from t;
insert into public.calendar_sync_state (workspace_id) select ws from t;

-- 2. Qué marca la copia pendiente (también si lo cambia un profesor) -------------
set local role authenticated;
select pg_temp.as_user((select teacher from t));

update public.lessons set starts_at = starts_at + interval '1 hour', ends_at = ends_at + interval '1 hour' where id = (select lesson from t);
select ok(pg_temp.dirty(), 'mover una clase la marca para copiar');

select pg_temp.clean();
update public.lessons set notes = 'nota privada' where id = (select lesson from t);
select ok(not pg_temp.dirty(), 'las notas privadas no van a Google: no se marca');

select pg_temp.clean();
update public.students set first_name = 'Marta' where id = (select marta from t);
select ok(pg_temp.dirty(), 'cambiar el nombre del alumno la marca');

select pg_temp.clean();
update public.students set level = 'B2' where id = (select marta from t);
select ok(not pg_temp.dirty(), 'el nivel no va a Google: no se marca');

select pg_temp.clean();
update public.lessons set status = 'cancelled', cancelled_at = now() where id = (select lesson from t);
select ok(pg_temp.dirty(), 'cancelar una clase la marca');

-- 3. Lectura: cada uno lo suyo; la gerencia, todo el equipo ----------------------
select is((select count(*)::int from public.calendar_connections), 1, 'el profesor sólo ve su conexión');
select is((select user_id from public.calendar_connections), (select teacher from t), '… y es la suya');
select throws_ok($$ select * from public.calendar_credentials $$, '42501', null, 'los tokens no se pueden leer');
select throws_ok($$ select * from public.calendar_events $$, '42501', null, 'los eventos copiados no se pueden leer');
select throws_ok($$ select * from public.calendar_sync_state $$, '42501', null, 'el estado de copia no se puede leer');
select throws_ok($$ update public.calendar_connections set reminder_min = 5 $$, '42501', null, 'el cliente no cambia la conexión');
select throws_ok(
  $$ insert into public.calendar_connections (workspace_id, user_id) select ws, teacher from t $$,
  '42501', null, 'el cliente no crea conexiones');
select throws_ok($$ select private.calendar_mark_dirty((select ws from t)) $$, '42501', null, 'el cliente no puede llamar a la función interna');

select pg_temp.as_user((select manager from t));
select is((select count(*)::int from public.calendar_connections), 2, 'la gerencia ve las del equipo');

select pg_temp.as_user((select other from t));
select is((select count(*)::int from public.calendar_connections), 0, 'otro workspace no ve nada');

set local role anon;
select throws_ok($$ select * from public.calendar_connections $$, '42501', null, 'anónimo sin acceso');

select * from finish();
rollback;
