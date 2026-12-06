-- Clases en grupo: una clase por alumno (cada uno con su precio, cobro y
-- asistencia) enlazadas por el mismo group_id. El calendario las muestra juntas.

alter table public.lessons add column group_id uuid;
alter table public.recurrence_rules add column group_id uuid;
create index lessons_group_idx on public.lessons (workspace_id, group_id) where group_id is not null;

-- Las clases que genera una serie de grupo heredan su group_id.
create or replace function private.lesson_group_from_series()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.group_id is null and new.series_id is not null then
    select r.group_id into new.group_id from public.recurrence_rules r where r.id = new.series_id;
  end if;
  return new;
end;
$$;

create trigger lessons_group_from_series before insert on public.lessons
  for each row execute function private.lesson_group_from_series();

-- Al cambiar una serie «desde esta clase», la nueva sigue en el mismo grupo.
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
                                       duration_min, price_cents, lesson_type, starts_on, until, group_id)
  values (v_r.workspace_id, v_r.student_id, v_r.freq, v_r.interval_weeks, p_weekdays, p_local_time, v_r.timezone,
          p_duration_min, p_price_cents, coalesce(nullif(btrim(p_lesson_type), ''), v_r.lesson_type),
          v_from, coalesce(p_until, v_r.until), v_r.group_id)
  returning id into v_new;

  perform public.generate_series_lessons(v_new, coalesce(p_horizon, private.ws_today(v_r.workspace_id) + 84),
                                         greatest(v_from, private.ws_today(v_r.workspace_id)));
  perform private.audit(v_r.workspace_id, 'split_series', 'recurrence_rules', v_new,
    jsonb_build_object('previous', v_r.id, 'from', v_from));
  return v_new;
end;
$$;
