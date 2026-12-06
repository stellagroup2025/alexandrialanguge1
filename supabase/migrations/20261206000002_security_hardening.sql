-- =============================================================================
-- Endurecimiento antes de usar datos reales.
--
-- 1. Verificación en dos pasos (MFA) exigida EN LA BASE DE DATOS: si la usuaria
--    tiene un factor verificado, su sesión debe ser aal2 para ver o tocar nada.
--    Así una contraseña robada no sirve ni atacando la API directamente.
-- 2. El historial (audit_logs) deja de guardar datos personales de alumnos y
--    clases: sólo qué campos cambiaron. Se limpia lo ya guardado.
-- 3. Derecho de supresión: borrar los datos personales de un alumno archivado
--    conservando importes y fechas (contabilidad).
-- =============================================================================

-- 1. MFA ---------------------------------------------------------------------

create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;
revoke all on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated, service_role;

-- is_member la usan todas las políticas RLS y assert_member todas las funciones
-- de dinero: al exigir aquí el segundo paso queda cubierto todo el panel.
create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.mfa_satisfied() and exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = (select auth.uid())
  );
$$;

-- workspace_members se consulta para saber a qué academia pertenece la usuaria:
-- con un factor verificado y sesión aal1 tampoco debe verse.
create policy workspace_members_mfa on public.workspace_members
  as restrictive for all to authenticated
  using (private.mfa_satisfied())
  with check (private.mfa_satisfied());

-- 2. Historial sin datos personales -------------------------------------------

create or replace function private.personal_columns(p_table text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'students' then array['first_name', 'last_name', 'phone', 'email', 'goals', 'private_notes',
                               'payer_name', 'payer_phone', 'meeting_url', 'meeting_external_id']
    when 'lessons' then array['notes', 'meeting_url']
    else array[]::text[]
  end;
$$;

create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_personal text[] := private.personal_columns(tg_table_name);
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_ws uuid := (v_row ->> 'workspace_id')::uuid;
  v_id uuid := coalesce((v_row ->> 'id')::uuid, v_ws);
  v_changes jsonb;
begin
  if tg_op = 'UPDATE' then
    -- Sólo los campos que cambian; de los personales, sólo que cambiaron.
    select coalesce(jsonb_object_agg(k, case when k = any (v_personal) then to_jsonb('(cambiado)'::text)
                                             else jsonb_build_object('old', v_old -> k, 'new', v_new -> k) end), '{}'::jsonb)
      into v_changes
      from jsonb_object_keys(v_new) k
     where k <> 'updated_at' and (v_new -> k) is distinct from (v_old -> k);
    if v_changes = '{}'::jsonb then
      return new;
    end if;
    perform private.audit(v_ws, 'update', tg_table_name, v_id, jsonb_build_object('changes', v_changes));
  else
    perform private.audit(v_ws, lower(tg_op), tg_table_name, v_id,
      jsonb_build_object(case when tg_op = 'INSERT' then 'new' else 'old' end, v_row - v_personal));
  end if;
  return coalesce(new, old);
end;
$$;

-- Limpia lo ya guardado con el formato anterior ({new: fila, old: fila}).
update public.audit_logs a
   set data = (
     select coalesce(jsonb_object_agg(e.key,
              case when jsonb_typeof(e.value) = 'object' then e.value - private.personal_columns(a.entity) else e.value end),
            '{}'::jsonb)
       from jsonb_each(a.data) e
   )
 where a.entity in ('students', 'lessons');

-- 3. Borrar datos personales de un alumno -------------------------------------

alter table public.students add column erased_at timestamptz;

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
revoke all on function public.erase_student_personal_data(uuid) from public, anon;
grant execute on function public.erase_student_personal_data(uuid) to authenticated;
