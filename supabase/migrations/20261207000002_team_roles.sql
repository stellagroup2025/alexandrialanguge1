-- =============================================================================
-- Equipo: cuenta maestra, gerente y profesores.
--
--   owner   (cuenta maestra) ve todo y es la única que añade perfiles y cambia
--           roles. No da clases.
--   manager (gerente) da clases, ve las suyas y las de todos, gestiona los
--           ajustes de la academia y puede quitar (y devolver) el acceso a los
--           profesores. No puede tocar la cuenta maestra ni crear perfiles.
--   teacher (profesor/a) sólo ve sus alumnos y, a través de ellos, sus clases,
--           cobros, bonos y mensajes.
--
-- Cada alumno tiene un profesor (students.teacher_id). Todo lo demás cuelga del
-- alumno, así que la visibilidad se decide en un solo sitio:
-- private.can_access_student. Las funciones de dinero ya pasan todas por
-- private.lock_student, que ahora lo comprueba.
-- =============================================================================

-- 1. Miembros ------------------------------------------------------------------
alter table public.workspace_members
  add column display_name text check (display_name is null or char_length(display_name) between 1 and 80),
  add column disabled_at timestamptz;

update public.workspace_members set role = 'manager' where role = 'admin';
alter table public.workspace_members add constraint workspace_members_role_valid check (role <> 'admin');

-- Rol de la usuaria actual en la academia (null si no es miembro, tiene el
-- acceso quitado o le falta el segundo paso de la verificación).
create or replace function private.member_role(p_workspace uuid)
returns public.member_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  where m.workspace_id = p_workspace
    and m.user_id = (select auth.uid())
    and m.disabled_at is null
    and private.mfa_satisfied();
$$;

create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.member_role(p_workspace) is not null;
$$;

-- Cuenta maestra o gerente: ve todos los alumnos de la academia.
create or replace function private.sees_all(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.member_role(p_workspace) in ('owner', 'manager'), false);
$$;

create or replace function private.is_owner(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.member_role(p_workspace) = 'owner', false);
$$;

-- 2. Profesor de cada alumno ----------------------------------------------------
alter table public.students add column teacher_id uuid references auth.users(id) on delete set null;
create index students_teacher_idx on public.students(workspace_id, teacher_id);

-- Si la academia tiene una sola persona que da clases, los alumnos son suyos.
update public.students s
   set teacher_id = t.user_id
  from (
    select workspace_id, (array_agg(user_id))[1] as user_id
      from public.workspace_members
     where role in ('manager', 'teacher') and disabled_at is null
     group by workspace_id
    having count(*) = 1
  ) t
 where t.workspace_id = s.workspace_id and s.teacher_id is null;

create or replace function private.can_access_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.students s
    where s.id = p_student
      and (private.sees_all(s.workspace_id)
           or (s.teacher_id = (select auth.uid()) and private.is_member(s.workspace_id)))
  );
$$;

create or replace function private.assert_student_access(p_student uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_student is null or not private.can_access_student(p_student) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Bloquea al alumno y comprueba que se puede trabajar con él.
create or replace function private.lock_student(p_student uuid)
returns public.students
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
begin
  select * into v_s from public.students where id = p_student for update;
  if not found then
    raise exception 'student_not_found';
  end if;
  perform private.assert_student_access(v_s.id);
  return v_s;
end;
$$;

-- Al crear un alumno sin profesor, quien da clases se lo queda. El profesor
-- asignado tiene que ser gerente o profesor/a con acceso en esa academia.
create or replace function private.students_teacher()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.teacher_id is null and (select auth.uid()) is not null
     and private.member_role(new.workspace_id) in ('manager', 'teacher') then
    new.teacher_id := (select auth.uid());
  end if;
  if new.teacher_id is not null
     and (tg_op = 'INSERT' or new.teacher_id is distinct from old.teacher_id)
     and not exists (
       select 1 from public.workspace_members m
       where m.workspace_id = new.workspace_id and m.user_id = new.teacher_id
         and m.role in ('manager', 'teacher') and m.disabled_at is null
     ) then
    raise exception 'invalid_teacher' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger students_teacher before insert or update of teacher_id on public.students
  for each row execute function private.students_teacher();

-- 3. Políticas -------------------------------------------------------------------
drop policy workspaces_update on public.workspaces;
create policy workspaces_update on public.workspaces for update to authenticated
  using (private.sees_all(id)) with check (private.sees_all(id));

drop policy members_select on public.workspace_members;
create policy members_select on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or private.sees_all(workspace_id));

-- Ajustes, bonos, plantillas y vacaciones: todos los leen; los cambia la gerencia.
drop policy settings_all on public.settings;
create policy settings_select on public.settings for select to authenticated
  using (private.is_member(workspace_id));
create policy settings_update on public.settings for update to authenticated
  using (private.sees_all(workspace_id)) with check (private.sees_all(workspace_id));

drop policy packages_all on public.packages;
create policy packages_select on public.packages for select to authenticated
  using (private.is_member(workspace_id));
create policy packages_insert on public.packages for insert to authenticated
  with check (private.sees_all(workspace_id));
create policy packages_update on public.packages for update to authenticated
  using (private.sees_all(workspace_id)) with check (private.sees_all(workspace_id));
create policy packages_delete on public.packages for delete to authenticated
  using (private.sees_all(workspace_id));

drop policy templates_all on public.message_templates;
create policy templates_select on public.message_templates for select to authenticated
  using (private.is_member(workspace_id));
create policy templates_insert on public.message_templates for insert to authenticated
  with check (private.sees_all(workspace_id));
create policy templates_update on public.message_templates for update to authenticated
  using (private.sees_all(workspace_id)) with check (private.sees_all(workspace_id));
create policy templates_delete on public.message_templates for delete to authenticated
  using (private.sees_all(workspace_id));

drop policy time_off_all on public.time_off;
create policy time_off_select on public.time_off for select to authenticated
  using (private.is_member(workspace_id));
create policy time_off_insert on public.time_off for insert to authenticated
  with check (private.sees_all(workspace_id));
create policy time_off_update on public.time_off for update to authenticated
  using (private.sees_all(workspace_id)) with check (private.sees_all(workspace_id));
create policy time_off_delete on public.time_off for delete to authenticated
  using (private.sees_all(workspace_id));

-- Contactos de la web e historial: sólo cuenta maestra y gerencia.
drop policy leads_all on public.leads;
create policy leads_all on public.leads for all to authenticated
  using (private.sees_all(workspace_id)) with check (private.sees_all(workspace_id));

drop policy audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select to authenticated
  using (private.sees_all(workspace_id));

-- Alumnos: la gerencia, todos; cada profesor/a, los suyos (y no puede pasarlos a otro).
drop policy students_select on public.students;
drop policy students_insert on public.students;
drop policy students_update on public.students;
create policy students_select on public.students for select to authenticated
  using (private.is_member(workspace_id)
         and (private.sees_all(workspace_id) or teacher_id = (select auth.uid())));
create policy students_insert on public.students for insert to authenticated
  with check (private.is_member(workspace_id)
              and (private.sees_all(workspace_id) or teacher_id = (select auth.uid())));
create policy students_update on public.students for update to authenticated
  using (private.is_member(workspace_id)
         and (private.sees_all(workspace_id) or teacher_id = (select auth.uid())))
  with check (private.is_member(workspace_id)
              and (private.sees_all(workspace_id) or teacher_id = (select auth.uid())));

-- Todo lo que cuelga de un alumno.
drop policy recurrence_all on public.recurrence_rules;
create policy recurrence_all on public.recurrence_rules for all to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id))
  with check (private.is_member(workspace_id) and private.can_access_student(student_id));

drop policy lessons_select on public.lessons;
drop policy lessons_insert on public.lessons;
drop policy lessons_update on public.lessons;
drop policy lessons_delete on public.lessons;
create policy lessons_select on public.lessons for select to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id));
create policy lessons_insert on public.lessons for insert to authenticated
  with check (private.is_member(workspace_id) and private.can_access_student(student_id) and status = 'scheduled');
-- Las clases realizadas sólo cambian mediante funciones (finish/reopen).
create policy lessons_update on public.lessons for update to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id) and status <> 'completed')
  with check (private.is_member(workspace_id) and private.can_access_student(student_id) and status <> 'completed');
create policy lessons_delete on public.lessons for delete to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id) and status = 'scheduled');

drop policy charges_select on public.charges;
create policy charges_select on public.charges for select to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id));
drop policy payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id));
drop policy student_packages_select on public.student_packages;
create policy student_packages_select on public.student_packages for select to authenticated
  using (private.is_member(workspace_id) and private.can_access_student(student_id));

drop policy allocations_select on public.payment_allocations;
create policy allocations_select on public.payment_allocations for select to authenticated
  using (private.is_member(workspace_id) and exists (
    select 1 from public.payments p where p.id = payment_id and private.can_access_student(p.student_id)));

drop policy package_movements_select on public.package_movements;
create policy package_movements_select on public.package_movements for select to authenticated
  using (private.is_member(workspace_id) and exists (
    select 1 from public.student_packages sp where sp.id = student_package_id and private.can_access_student(sp.student_id)));

drop policy confirmation_tokens_select on public.confirmation_tokens;
create policy confirmation_tokens_select on public.confirmation_tokens for select to authenticated
  using (private.is_member(workspace_id) and exists (
    select 1 from public.lessons l where l.id = lesson_id and private.can_access_student(l.student_id)));

-- Mensajes y asistencia: los de sus alumnos (los que no tienen alumno, la gerencia).
drop policy message_logs_select on public.message_logs;
drop policy message_logs_insert on public.message_logs;
drop policy message_logs_update on public.message_logs;
create policy message_logs_select on public.message_logs for select to authenticated
  using (private.is_member(workspace_id)
         and (private.sees_all(workspace_id) or (student_id is not null and private.can_access_student(student_id))));
create policy message_logs_insert on public.message_logs for insert to authenticated
  with check (private.is_member(workspace_id)
              and (private.sees_all(workspace_id) or (student_id is not null and private.can_access_student(student_id))));
create policy message_logs_update on public.message_logs for update to authenticated
  using (private.is_member(workspace_id)
         and (private.sees_all(workspace_id) or (student_id is not null and private.can_access_student(student_id))))
  with check (private.is_member(workspace_id)
              and (private.sees_all(workspace_id) or (student_id is not null and private.can_access_student(student_id))));

drop policy meeting_participations_select on public.meeting_participations;
create policy meeting_participations_select on public.meeting_participations for select to authenticated
  using (private.is_member(workspace_id)
         and (private.sees_all(workspace_id) or (student_id is not null and private.can_access_student(student_id))));

-- 4. Funciones que trabajan con varios alumnos o con series ----------------------

-- Mensualidades: cada profesor/a genera las de sus alumnos; la gerencia, todas.
create or replace function public.generate_monthly_charges(p_workspace_id uuid, p_month date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_s record;
  v_count integer := 0;
  v_id uuid;
begin
  perform private.assert_member(p_workspace_id);
  for v_s in
    select id from public.students
    where workspace_id = p_workspace_id and status = 'active'
      and billing_mode = 'monthly_fixed' and coalesce(monthly_fee_cents, 0) > 0
      and (private.sees_all(p_workspace_id) or teacher_id = (select auth.uid()))
    order by id
  loop
    perform private.lock_student(v_s.id);
    insert into public.charges (workspace_id, student_id, kind, description, amount_cents, due_date, period_month, idempotency_key, created_by)
    select p_workspace_id, s.id, 'monthly_fee', 'Mensualidad ' || to_char(v_month, 'MM/YYYY'),
           s.monthly_fee_cents, v_month, v_month, 'monthly:' || s.id || ':' || to_char(v_month, 'YYYY-MM'), auth.uid()
    from public.students s where s.id = v_s.id
    on conflict (workspace_id, idempotency_key) where idempotency_key is not null do nothing
    returning id into v_id;
    if v_id is not null then
      v_count := v_count + 1;
      perform private.allocate_student(v_s.id);
    end if;
    v_id := null;
  end loop;
  perform private.audit(p_workspace_id, 'generate_monthly_charges', 'charges', null,
    jsonb_build_object('month', v_month, 'created', v_count));
  return v_count;
end;
$$;

create or replace function public.generate_series_lessons(p_rule_id uuid, p_until date, p_from date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.recurrence_rules;
  v_from date;
  v_to date;
  v_d date;
  v_anchor date;
  v_start timestamptz;
  v_count integer := 0;
  v_rows integer;
begin
  select * into v_r from public.recurrence_rules where id = p_rule_id for update;
  if not found then
    raise exception 'series_not_found';
  end if;
  perform private.assert_member(v_r.workspace_id);
  perform private.assert_student_access(v_r.student_id);
  if not v_r.active then
    return 0;
  end if;

  v_from := greatest(v_r.starts_on, coalesce(p_from, v_r.starts_on));
  v_to := least(coalesce(v_r.until, p_until), p_until, v_from + 400);
  -- Lunes de la semana de inicio: ancla para las series quincenales/personalizadas.
  v_anchor := v_r.starts_on - (extract(isodow from v_r.starts_on)::integer - 1);

  v_d := v_from;
  while v_d <= v_to loop
    if extract(isodow from v_d)::smallint = any(v_r.weekdays)
       and ((v_d - v_anchor) / 7) % v_r.interval_weeks = 0
       and not exists (
         select 1 from public.time_off t
         where t.workspace_id = v_r.workspace_id and v_d between t.starts_on and t.ends_on
       )
    then
      v_start := (v_d + v_r.local_time) at time zone v_r.timezone;
      insert into public.lessons (workspace_id, student_id, starts_at, ends_at, duration_min, price_cents,
                                  lesson_type, series_id, original_start)
      values (v_r.workspace_id, v_r.student_id, v_start, v_start + make_interval(mins => v_r.duration_min),
              v_r.duration_min, v_r.price_cents, v_r.lesson_type, v_r.id, v_start)
      on conflict (series_id, original_start) where series_id is not null do nothing;
      get diagnostics v_rows = row_count;
      v_count := v_count + v_rows;
    end if;
    v_d := v_d + 1;
  end loop;

  update public.recurrence_rules
  set generated_until = greatest(coalesce(generated_until, v_to), v_to)
  where id = v_r.id;
  return v_count;
end;
$$;

-- Al abrir la agenda se extienden las series que esa persona puede ver.
create or replace function public.extend_all_series(p_workspace_id uuid, p_until date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r record;
  v_total integer := 0;
begin
  perform private.assert_member(p_workspace_id);
  for v_r in
    select id, generated_until from public.recurrence_rules
    where workspace_id = p_workspace_id and active
      and (generated_until is null or generated_until < p_until)
      and (until is null or generated_until is null or generated_until < until)
      and private.can_access_student(student_id)
  loop
    v_total := v_total + public.generate_series_lessons(v_r.id, p_until,
      case when v_r.generated_until is null then null else v_r.generated_until + 1 end);
  end loop;
  return v_total;
end;
$$;

create or replace function public.end_series(p_rule_id uuid, p_from date)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.recurrence_rules;
  v_deleted integer;
begin
  select * into v_r from public.recurrence_rules where id = p_rule_id for update;
  if not found then
    raise exception 'series_not_found';
  end if;
  perform private.assert_member(v_r.workspace_id);
  perform private.assert_student_access(v_r.student_id);

  delete from public.lessons l
  where l.series_id = v_r.id
    and l.status = 'scheduled'
    and (l.starts_at at time zone v_r.timezone)::date >= p_from
    and not exists (select 1 from public.charges c where c.lesson_id = l.id);
  get diagnostics v_deleted = row_count;

  update public.recurrence_rules
  set until = greatest(starts_on, p_from - 1),
      active = (p_from - 1) >= starts_on
  where id = v_r.id;

  perform private.audit(v_r.workspace_id, 'end_series', 'recurrence_rules', v_r.id,
    jsonb_build_object('from', p_from, 'deleted_lessons', v_deleted));
  return v_deleted;
end;
$$;

create or replace function public.split_series(
  p_lesson_id uuid,
  p_weekdays smallint[],
  p_local_time time,
  p_duration_min integer,
  p_price_cents integer,
  p_lesson_type text,
  p_until date default null,
  p_horizon date default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.lessons;
  v_r public.recurrence_rules;
  v_from date;
  v_new uuid;
begin
  select * into v_l from public.lessons where id = p_lesson_id;
  if not found then
    raise exception 'lesson_not_found';
  end if;
  perform private.assert_member(v_l.workspace_id);
  perform private.assert_student_access(v_l.student_id);
  if v_l.series_id is null then
    raise exception 'lesson_not_in_series';
  end if;
  select * into v_r from public.recurrence_rules where id = v_l.series_id;
  -- Desde el día de esta clase (las anteriores no se tocan).
  v_from := (coalesce(v_l.original_start, v_l.starts_at) at time zone v_r.timezone)::date;

  perform public.end_series(v_r.id, v_from);

  insert into public.recurrence_rules (workspace_id, student_id, freq, interval_weeks, weekdays, local_time, timezone,
                                       duration_min, price_cents, lesson_type, starts_on, until)
  values (v_r.workspace_id, v_r.student_id, v_r.freq, v_r.interval_weeks, p_weekdays, p_local_time, v_r.timezone,
          p_duration_min, p_price_cents, coalesce(nullif(btrim(p_lesson_type), ''), v_r.lesson_type),
          v_from, coalesce(p_until, v_r.until))
  returning id into v_new;

  perform public.generate_series_lessons(v_new, coalesce(p_horizon, private.ws_today(v_r.workspace_id) + 84),
                                         greatest(v_from, private.ws_today(v_r.workspace_id)));
  perform private.audit(v_r.workspace_id, 'split_series', 'recurrence_rules', v_new,
    jsonb_build_object('previous', v_r.id, 'from', v_from));
  return v_new;
end;
$$;

-- Resumen de dinero: de los alumnos que esa persona puede ver.
create or replace function public.financial_summary(p_workspace_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  v_all boolean;
begin
  perform private.assert_member(p_workspace_id);
  v_all := private.sees_all(p_workspace_id);
  with mine as (
    select s.id from public.students s
    where s.workspace_id = p_workspace_id and (v_all or s.teacher_id = (select auth.uid()))
  ),
  pay as (
    select p.* from public.payments p
    where p.workspace_id = p_workspace_id and p.voided_at is null
      and p.method not in ('adjustment', 'opening_balance')
      and p.received_at >= p_from and p.received_at < p_to
      and p.student_id in (select id from mine)
  ),
  ref as (
    select c.* from public.charges c
    where c.workspace_id = p_workspace_id and c.voided_at is null and c.kind = 'refund'
      and c.created_at >= p_from and c.created_at < p_to
      and c.student_id in (select id from mine)
  ),
  les as (
    select l.* from public.lessons l
    where l.workspace_id = p_workspace_id and l.status = 'completed'
      and l.starts_at >= p_from and l.starts_at < p_to
      and l.student_id in (select id from mine)
  ),
  sched as (
    select l.* from public.lessons l
    join public.students s on s.id = l.student_id
    where l.workspace_id = p_workspace_id and l.status = 'scheduled'
      and l.starts_at >= greatest(p_from, now()) and l.starts_at < p_to
      and s.billing_mode in ('per_lesson', 'monthly_settlement')
      and l.student_id in (select id from mine)
  )
  select jsonb_build_object(
    'received_cents', coalesce((select sum(amount_cents) from pay), 0) - coalesce((select sum(amount_cents) from ref), 0),
    'refunded_cents', coalesce((select sum(amount_cents) from ref), 0),
    'lessons_completed', (select count(*) from les),
    'minutes_taught', coalesce((select sum(duration_min) from les), 0),
    'billed_cents', coalesce((select sum(price_cents) from les where billing = 'charge'), 0),
    'expected_cents', coalesce((select sum(price_cents) from sched), 0),
    'by_method', coalesce((select jsonb_object_agg(method, total) from (
        select method::text, sum(amount_cents) as total from pay group by method) m), '{}'::jsonb),
    'by_student', coalesce((select jsonb_agg(row_to_json(x) order by x.total desc) from (
        select s.id as student_id, trim(s.first_name || ' ' || s.last_name) as name, sum(p.amount_cents)::integer as total
        from pay p join public.students s on s.id = p.student_id
        group by s.id, s.first_name, s.last_name) x), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;

-- Borrar datos personales: sólo cuenta maestra o gerencia.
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

-- 5. Gestión del equipo ----------------------------------------------------------

-- Lista del equipo (con email) para la cuenta maestra y la gerencia.
create or replace function public.team_members(p_workspace_id uuid)
returns table (user_id uuid, email text, display_name text, role public.member_role, disabled_at timestamptz, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.sees_all(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select m.user_id, u.email::text, m.display_name, m.role, m.disabled_at, m.user_id = (select auth.uid())
      from public.workspace_members m
      join auth.users u on u.id = m.user_id
     where m.workspace_id = p_workspace_id
     order by case m.role when 'owner' then 0 when 'manager' then 1 else 2 end,
              coalesce(m.display_name, u.email::text);
end;
$$;

-- Añade (o actualiza) un perfil. La cuenta de acceso se crea antes en
-- Supabase → Authentication → Users. Sólo la cuenta maestra.
create or replace function public.add_team_member(p_workspace_id uuid, p_email text, p_role public.member_role, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_name text := nullif(btrim(p_display_name), '');
begin
  if not private.is_owner(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('manager', 'teacher') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if v_name is null or char_length(v_name) > 80 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email));
  if v_user is null then
    raise exception 'user_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_user and workspace_id <> p_workspace_id) then
    raise exception 'member_elsewhere' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.workspace_members where user_id = v_user and workspace_id = p_workspace_id and role = 'owner') then
    raise exception 'cannot_change_owner' using errcode = 'P0001';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role, display_name)
  values (p_workspace_id, v_user, p_role, v_name)
  on conflict (workspace_id, user_id) do update
    set role = excluded.role, display_name = excluded.display_name, disabled_at = null;

  perform private.audit(p_workspace_id, 'add_team_member', 'workspace_members', v_user,
    jsonb_build_object('role', p_role));
  return v_user;
end;
$$;

-- Cambia nombre o rol de un perfil. Sólo la cuenta maestra; no a sí misma.
create or replace function public.update_team_member(p_workspace_id uuid, p_user_id uuid, p_role public.member_role, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target public.member_role;
  v_name text := nullif(btrim(p_display_name), '');
begin
  if not private.is_owner(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select role into v_target from public.workspace_members
   where workspace_id = p_workspace_id and user_id = p_user_id for update;
  if v_target is null then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if v_target = 'owner' or p_user_id = (select auth.uid()) then
    raise exception 'cannot_change_owner' using errcode = 'P0001';
  end if;
  if p_role is null or p_role not in ('manager', 'teacher') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  if v_name is null or char_length(v_name) > 80 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;

  update public.workspace_members set role = p_role, display_name = v_name
   where workspace_id = p_workspace_id and user_id = p_user_id;
  perform private.audit(p_workspace_id, 'update_team_member', 'workspace_members', p_user_id,
    jsonb_build_object('role', p_role));
end;
$$;

-- Quita o devuelve el acceso. Cuenta maestra: a cualquiera menos a sí misma.
-- Gerente: sólo a profesores. Los datos no se borran.
create or replace function public.set_member_access(p_workspace_id uuid, p_user_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me public.member_role := private.member_role(p_workspace_id);
  v_target public.member_role;
begin
  if v_me is null or v_me not in ('owner', 'manager') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select role into v_target from public.workspace_members
   where workspace_id = p_workspace_id and user_id = p_user_id for update;
  if v_target is null then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if p_user_id = (select auth.uid()) or v_target = 'owner' then
    raise exception 'cannot_change_owner' using errcode = 'P0001';
  end if;
  if v_me = 'manager' and v_target <> 'teacher' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  update public.workspace_members
     set disabled_at = case when p_enabled then null else coalesce(disabled_at, now()) end
   where workspace_id = p_workspace_id and user_id = p_user_id;
  perform private.audit(p_workspace_id, case when p_enabled then 'enable_member' else 'disable_member' end,
    'workspace_members', p_user_id, '{}'::jsonb);
end;
$$;

-- 6. Permisos ------------------------------------------------------------------
revoke execute on function public.team_members(uuid), public.add_team_member(uuid, text, public.member_role, text),
  public.update_team_member(uuid, uuid, public.member_role, text), public.set_member_access(uuid, uuid, boolean)
  from public, anon;
grant execute on function public.team_members(uuid), public.add_team_member(uuid, text, public.member_role, text),
  public.update_team_member(uuid, uuid, public.member_role, text), public.set_member_access(uuid, uuid, boolean)
  to authenticated;

revoke execute on function private.member_role(uuid), private.sees_all(uuid), private.is_owner(uuid),
  private.can_access_student(uuid), private.assert_student_access(uuid), private.students_teacher()
  from public, anon;
-- Las usan las políticas RLS (se evalúan con el rol de quien consulta).
grant execute on function private.sees_all(uuid), private.is_owner(uuid), private.can_access_student(uuid)
  to authenticated;
grant execute on function private.member_role(uuid), private.sees_all(uuid), private.is_owner(uuid),
  private.can_access_student(uuid), private.assert_student_access(uuid) to service_role;
