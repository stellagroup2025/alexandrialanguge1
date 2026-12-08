-- Municipio del colegio del alumno: para avisar de sus fiestas locales (días sin
-- cole). Sólo el municipio, no la dirección ni el código postal. Los alumnos que
-- ya existen quedan en Madrid, que es donde están todos.

alter table public.students
  add column school_town text default 'Madrid'
  check (school_town is null or char_length(school_town) between 1 and 80);

-- Es un dato personal: el historial sólo apunta que cambió, nunca el valor.
create or replace function private.personal_columns(p_table text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'students' then array['first_name', 'last_name', 'phone', 'email', 'goals', 'private_notes',
                               'payer_name', 'payer_phone', 'meeting_url', 'meeting_external_id', 'school_town']
    when 'lessons' then array['notes', 'meeting_url']
    when 'settings' then array['cash_collector_name', 'cash_collector_phone']
    else array[]::text[]
  end;
$$;

-- Al borrar los datos personales de un alumno, también se borra su municipio.
create or replace function public.erase_student_personal_data(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
  v_messages integer;
  v_meetings integer;
begin
  select * into v_s from public.students where id = p_student_id;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  perform private.assert_member(v_s.workspace_id);
  if not private.sees_all(v_s.workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.lock_student(v_s.id);
  if v_s.status <> 'archived' then
    raise exception 'student_not_archived' using errcode = 'P0001';
  end if;
  if v_s.erased_at is not null then
    return jsonb_build_object('already_erased', true);
  end if;

  update public.students
     set first_name = 'Alumno',
         last_name = 'borrado ' || left(v_s.id::text, 8),
         phone = null, email = null, goals = null, private_notes = null,
         payer_name = null, payer_phone = null,
         meeting_url = null, meeting_provider = null, meeting_external_id = null,
         school_town = null,
         lead_id = null, erased_at = now()
   where id = v_s.id;

  update public.lessons set notes = null, meeting_url = null
   where student_id = v_s.id and (notes is not null or meeting_url is not null);

  -- Los mensajes de WhatsApp contienen nombre y datos: se borran.
  delete from public.message_logs where student_id = v_s.id;
  get diagnostics v_messages = row_count;
  delete from public.meeting_participations where student_id = v_s.id;
  get diagnostics v_meetings = row_count;
  delete from public.leads where student_id = v_s.id;

  -- Importes, fechas, cargos y pagos se conservan (sin datos personales).
  perform private.audit(v_s.workspace_id, 'erase_personal_data', 'students', v_s.id,
    jsonb_build_object('messages_deleted', v_messages, 'participations_deleted', v_meetings));
  return jsonb_build_object('already_erased', false, 'messages_deleted', v_messages);
end;
$$;
