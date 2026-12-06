-- Formulario de contacto público: el visitante anónimo sólo puede ENVIAR un
-- mensaje (validado y con límites contra spam); nunca leer ni tocar nada.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temp table t as
select (select workspace_id from private.web_contact_target) as ws;
grant select on t to anon, authenticated;

-- 1. Envío anónimo ---------------------------------------------------------------
set local role anon;
select lives_ok(
  $$ select public.submit_contact('Lucía Prueba', 'Lucia@Example.test', '+34600000999', 'Quiero clases de inglés', 'hash-1') $$,
  'un visitante anónimo puede enviar el formulario');
select throws_ok($$ select id from public.leads $$, '42501', null, 'pero no puede leer los contactos');
select throws_ok($$ update public.leads set name = 'x' $$, '42501', null, 'ni cambiarlos');
select throws_ok($$ delete from public.leads $$, '42501', null, 'ni borrarlos');
select throws_ok($$ insert into public.leads (workspace_id, name) values ((select ws from t), 'x') $$, '42501', null,
  'ni insertar directamente en la tabla');
select throws_ok($$ select * from private.web_contact_target $$, '42501', null, 'ni ver a qué academia llegan');

reset role;
select is(
  (select row(workspace_id, email, source, status)::text from public.leads where name = 'Lucía Prueba'),
  row((select ws from t), 'lucia@example.test', 'web', 'new'::public.lead_status)::text,
  'se guarda en la academia configurada, como contacto nuevo de la web');

-- 2. Validación ---------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.submit_contact('', 'a@b.es', '+34600000001', 'Hola') $$, '22023', 'invalid_name', 'nombre obligatorio');
select throws_ok($$ select public.submit_contact('Ana', 'no-es-email', '+34600000001', 'Hola') $$, '22023', 'invalid_email', 'email válido');
select throws_ok($$ select public.submit_contact('Ana', 'a@b.es', '600', 'Hola') $$, '22023', 'invalid_phone', 'teléfono válido');
select throws_ok($$ select public.submit_contact('Ana', 'a@b.es', '+34600000001', repeat('x', 4001)) $$, '22023', 'invalid_message',
  'mensaje de como mucho 4000 caracteres');

-- 3. Límites contra spam ---------------------------------------------------------
select lives_ok($$ select public.submit_contact('Lucía Prueba', 'lucia@example.test', '+34600000999', 'Segundo', 'hash-2') $$, 'un segundo mensaje sí');
select lives_ok($$ select public.submit_contact('Lucía Prueba', 'lucia@example.test', '+34600000999', 'Tercero', 'hash-3') $$, 'y un tercero');
select throws_ok($$ select public.submit_contact('Lucía Prueba', 'LUCIA@example.test', '+34600000999', 'Cuarto', 'hash-4') $$,
  'P0001', 'rate_limited', 'el cuarto en una hora desde el mismo email se rechaza');
select lives_ok($$ select public.submit_contact('Pedro', 'p1@example.test', '+34600000001', 'Hola', 'misma-ip') $$, 'otra persona sí puede');
select lives_ok($$ select public.submit_contact('Pedro', 'p2@example.test', '+34600000001', 'Hola', 'misma-ip') $$, 'cambiando de email');
select throws_ok(
  $$ select public.submit_contact('Pedro', 'p3@example.test', '+34600000001', 'Hola', 'misma-ip');
     select public.submit_contact('Pedro', 'p4@example.test', '+34600000001', 'Hola', 'misma-ip') $$,
  'P0001', 'rate_limited', 'pero no más de 3 por hora desde la misma conexión');

select * from finish();
rollback;
