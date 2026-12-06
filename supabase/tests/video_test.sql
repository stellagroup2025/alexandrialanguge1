-- Seguridad de las tablas de videollamadas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

-- Datos: credencial cifrada (ficticia) y una participación en el workspace 1.
insert into public.video_credentials (workspace_id, provider, token_ciphertext)
select workspace_id, 'zoom', 'cifrado-de-prueba' from public.video_connections where account_id = 'cuenta-zoom-simulada';
insert into public.meeting_participations (workspace_id, provider, external_meeting_id, participant_key, joined_at)
select workspace_id, 'zoom', '80000000001', 'p1', now() from public.video_connections where account_id = 'cuenta-zoom-simulada';

-- Miembro del workspace 1
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from public.video_connections), 1, 'el miembro ve su conexión');
select is((select count(*)::int from public.meeting_participations), 1, 'el miembro ve la asistencia');
select throws_ok($$ select * from public.video_credentials $$, '42501', null, 'los tokens no se pueden leer desde el cliente');
select throws_ok(
  $$ insert into public.meeting_participations (workspace_id, provider, external_meeting_id, participant_key, joined_at)
     select workspace_id, 'zoom', 'x', 'y', now() from public.video_connections $$,
  '42501', null, 'el cliente no puede inventar asistencias');
select throws_ok($$ delete from public.video_connections $$, '42501', null, 'el cliente no puede desconectar directamente');
select throws_ok(
  $$ update public.video_connections set account_id = 'otra' $$,
  '42501', null, 'el cliente no puede cambiar la cuenta conectada');

-- Miembro de OTRO workspace
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.video_connections), 0, 'otro workspace no ve la conexión');
select is((select count(*)::int from public.meeting_participations), 0, 'otro workspace no ve la asistencia');

-- Anónimo
set local role anon;
select throws_ok($$ select * from public.video_connections $$, '42501', null, 'anónimo sin acceso');

select * from finish();
rollback;
