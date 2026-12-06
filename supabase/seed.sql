-- =============================================================================
-- Datos de DESARROLLO LOCAL (supabase db reset). Nunca se aplica en producción.
-- Todos los datos son ficticios.
--
-- Credenciales de prueba (sólo para el Supabase local):
--   email:      profe@academia.test
--   contraseña: profe-local-1234
-- Segundo usuario (para probar aislamiento entre workspaces):
--   email:      otra@academia.test
--   contraseña: otra-local-1234
-- Equipo de la academia de prueba (profe@ es la cuenta maestra):
--   gerente@academia.test  / gerente-local-1234   (gerente: Ana y Luis son sus alumnos)
--   profesor@academia.test / profesor-local-1234  (profesor: sólo ve a Marta)
-- =============================================================================

do $$
declare
  v_user uuid := '00000000-0000-4000-8000-000000000001';
  v_other uuid := '00000000-0000-4000-8000-000000000002';
  v_manager uuid := '00000000-0000-4000-8000-000000000003';
  v_teacher uuid := '00000000-0000-4000-8000-000000000004';
  v_ws uuid;
  v_ws2 uuid;
  v_ana uuid;
  v_luis uuid;
  v_marta uuid;
  v_today date := (now() at time zone 'Europe/Madrid')::date;
  v_monday date;
  v_rule uuid;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', v_user, 'authenticated', 'authenticated', 'profe@academia.test',
     extensions.crypt('profe-local-1234', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_other, 'authenticated', 'authenticated', 'otra@academia.test',
     extensions.crypt('otra-local-1234', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_manager, 'authenticated', 'authenticated', 'gerente@academia.test',
     extensions.crypt('gerente-local-1234', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', v_teacher, 'authenticated', 'authenticated', 'profesor@academia.test',
     extensions.crypt('profesor-local-1234', extensions.gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values
    (gen_random_uuid(), v_user, v_user::text, jsonb_build_object('sub', v_user::text, 'email', 'profe@academia.test'), 'email', now(), now(), now()),
    (gen_random_uuid(), v_other, v_other::text, jsonb_build_object('sub', v_other::text, 'email', 'otra@academia.test'), 'email', now(), now(), now()),
    (gen_random_uuid(), v_manager, v_manager::text, jsonb_build_object('sub', v_manager::text, 'email', 'gerente@academia.test'), 'email', now(), now(), now()),
    (gen_random_uuid(), v_teacher, v_teacher::text, jsonb_build_object('sub', v_teacher::text, 'email', 'profesor@academia.test'), 'email', now(), now(), now());

  v_ws := public.bootstrap_workspace(v_user, 'Academia de prueba', 'Profe Demo');
  v_ws2 := public.bootstrap_workspace(v_other, 'Otro workspace', 'Otra profe');
  -- Los mensajes del formulario de la web (/contacto) llegan a la academia de prueba.
  insert into private.web_contact_target (workspace_id) values (v_ws);
  insert into public.workspace_members (workspace_id, user_id, role, display_name) values
    (v_ws, v_manager, 'manager', 'Gerente Demo'),
    (v_ws, v_teacher, 'teacher', 'Profesor Demo');

  update public.settings set default_price_cents = 2000, default_meeting_url = 'https://meet.example.test/clase'
  where workspace_id = v_ws;

  insert into public.packages (workspace_id, name, sessions, price_cents, valid_days)
  values (v_ws, 'Bono 10 clases', 10, 18000, 120), (v_ws, 'Bono 5 clases', 5, 9500, 60);

  insert into public.students (workspace_id, first_name, last_name, phone, email, level, goals,
    default_price_cents, default_duration_min, billing_mode, preferred_payment_method, meeting_url, teacher_id, color)
  values (v_ws, 'Ana', 'Ejemplo', '+34600000001', 'ana@example.test', 'B1', 'Preparar el First (B2)',
    2000, 60, 'per_lesson', 'bizum', 'https://meet.example.test/ana', v_manager, 'blue')
  returning id into v_ana;

  insert into public.students (workspace_id, first_name, last_name, phone, level, goals,
    default_price_cents, default_duration_min, billing_mode, monthly_fee_cents, preferred_payment_method, payer_name, payer_phone, teacher_id, color)
  values (v_ws, 'Luis', 'Prueba', '+34600000002', 'A2', 'Refuerzo escolar',
    1500, 45, 'monthly_fixed', 12000, 'transfer', 'Responsable de Luis', '+34600000012', v_manager, 'orange')
  returning id into v_luis;

  insert into public.students (workspace_id, first_name, last_name, phone, level,
    default_price_cents, default_duration_min, billing_mode, preferred_payment_method, teacher_id, color)
  values (v_ws, 'Marta', 'Demo', '+34600000003', 'C1', 1800, 60, 'package', 'cash', v_teacher, 'lime')
  returning id into v_marta;

  -- Alumno del otro workspace (no debe verse nunca desde el primero).
  insert into public.students (workspace_id, first_name, last_name, phone, billing_mode)
  values (v_ws2, 'Privado', 'De Otra', '+34600000099', 'per_lesson');

  -- Series recurrentes empezando el lunes de esta semana.
  v_monday := v_today - (extract(isodow from v_today)::integer - 1);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);

  -- La de Ana empieza una semana antes: así siempre hay dos clases suyas de 18:00 ya
  -- pasadas y sin finalizar, sea el día que sea (las pruebas de efectivo y recobro
  -- finalizan una cada una; empezando este lunes, a principio de semana no habría).
  insert into public.recurrence_rules (workspace_id, student_id, weekdays, local_time, duration_min, price_cents, starts_on)
  values (v_ws, v_ana, array[1,3]::smallint[], '18:00', 60, 2000, v_monday - 7) returning id into v_rule;
  perform public.generate_series_lessons(v_rule, v_today + 56);

  insert into public.recurrence_rules (workspace_id, student_id, weekdays, local_time, duration_min, price_cents, starts_on)
  values (v_ws, v_luis, array[2,4]::smallint[], '17:00', 45, 0, v_monday) returning id into v_rule;
  perform public.generate_series_lessons(v_rule, v_today + 56);

  insert into public.recurrence_rules (workspace_id, student_id, freq, interval_weeks, weekdays, local_time, duration_min, price_cents, starts_on)
  values (v_ws, v_marta, 'biweekly', 2, array[5]::smallint[], '10:00', 60, 1800, v_monday) returning id into v_rule;
  perform public.generate_series_lessons(v_rule, v_today + 56);

  -- Una clase suelta hoy para tener agenda en el dashboard.
  insert into public.lessons (workspace_id, student_id, starts_at, ends_at, duration_min, price_cents, lesson_type)
  values (v_ws, v_ana, (v_today + time '19:30') at time zone 'Europe/Madrid',
          (v_today + time '20:30') at time zone 'Europe/Madrid', 60, 2000, 'Conversación');

  perform public.sell_package(v_marta, 'Bono 5 clases', 5, 9500, v_today + 60, null, 'cash'::public.payment_method);

  -- Zoom SIMULADO (sin tokens): sólo sirve para probar en local los avisos de
  -- asistencia con eventos firmados de prueba. Ana usa su "sala" permanente.
  insert into public.video_connections (workspace_id, provider, account_email, account_id)
  values (v_ws, 'zoom', 'zoom-simulado@academia.test', 'cuenta-zoom-simulada');
  update public.students
     set meeting_provider = 'zoom', meeting_external_id = '80000000001', meeting_url = 'https://zoom.example.test/j/80000000001'
   where id = v_ana;

  perform set_config('request.jwt.claims', '', true);
end $$;
