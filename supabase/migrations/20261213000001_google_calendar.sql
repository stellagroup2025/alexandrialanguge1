-- =============================================================================
-- Google Calendar: el panel copia las clases (de hoy en adelante) a un
-- calendario «Clases» que crea en el Google de cada profesora. Sólo en ese
-- sentido: lo que se cambie en Google no vuelve al panel.
--
-- * calendar_connections: el Google conectado por cada miembro (sin secretos).
--   Las clases de un alumno van al Google de su profesora (students.teacher_id)
--   y, si no lo ha conectado, al de la cuenta maestra o la gerencia.
-- * calendar_credentials: tokens OAuth CIFRADOS en la aplicación. Sin políticas.
-- * calendar_events: qué evento de Google corresponde a cada clase (sin datos
--   personales: claves, fechas y una huella del contenido). Sin políticas.
-- * calendar_sync_state: si hay cambios por copiar. Los triggers de clases y
--   alumnos lo marcan; el servidor lo vacía al sincronizar.
-- =============================================================================

create table public.calendar_connections (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  account_email text,
  account_id text,
  calendar_id text check (calendar_id is null or length(calendar_id) between 1 and 300),
  -- Aviso de Google antes de cada clase (minutos). null = sin aviso.
  reminder_min integer default 30 check (reminder_min is null or reminder_min between 0 and 40320),
  connected_at timestamptz not null default now(),
  -- Hay que volver a conectar (permiso caducado o retirado).
  last_error text,
  -- Último problema al copiar clases (se borra al terminar una copia completa).
  sync_error text,
  last_sync_at timestamptz,
  primary key (workspace_id, user_id)
);

create table public.calendar_credentials (
  workspace_id uuid not null,
  user_id uuid not null,
  token_ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, user_id),
  foreign key (workspace_id, user_id) references public.calendar_connections(workspace_id, user_id) on delete cascade
);

create table public.calendar_events (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- Clase suelta: su id. Clase de grupo: grupo + hora (un solo evento para todos).
  event_key text not null check (length(event_key) between 1 and 200),
  -- Dueña del calendario donde está el evento.
  user_id uuid not null,
  google_event_id text not null check (google_event_id ~ '^[a-v0-9]+$' and length(google_event_id) between 5 and 1024),
  lesson_ids uuid[] not null,
  starts_at timestamptz not null,
  body_hash text not null,
  synced_at timestamptz not null default now(),
  primary key (workspace_id, event_key),
  foreign key (workspace_id, user_id) references public.calendar_connections(workspace_id, user_id) on delete cascade
);
create index calendar_events_start_idx on public.calendar_events(workspace_id, starts_at);
create index calendar_events_lessons_idx on public.calendar_events using gin (lesson_ids);

create table public.calendar_sync_state (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  dirty_at timestamptz,
  last_run_at timestamptz,
  -- Evita dos copias a la vez del mismo workspace.
  running_until timestamptz
);

-- RLS -------------------------------------------------------------------------
alter table public.calendar_connections enable row level security;
alter table public.calendar_credentials enable row level security;
alter table public.calendar_events enable row level security;
alter table public.calendar_sync_state enable row level security;

revoke all on public.calendar_connections, public.calendar_credentials, public.calendar_events, public.calendar_sync_state
  from anon;
revoke insert, update, delete on public.calendar_connections from authenticated;
revoke all on public.calendar_credentials, public.calendar_events, public.calendar_sync_state from authenticated;

-- Cada miembro ve su propia conexión; la cuenta maestra y la gerencia, todas.
create policy calendar_connections_select on public.calendar_connections for select to authenticated
  using (private.sees_all(workspace_id) or (user_id = (select auth.uid()) and private.is_member(workspace_id)));
-- calendar_credentials, calendar_events y calendar_sync_state: sin políticas a
-- propósito (sólo el servidor con service_role).

-- Marcar cambios pendientes ------------------------------------------------------
-- Sólo hace algo si el workspace tiene Google Calendar conectado (existe su fila
-- en calendar_sync_state, que crea el servidor al conectar).
create or replace function private.calendar_mark_dirty(p_workspace uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.calendar_sync_state
     set dirty_at = now()
   where workspace_id = p_workspace
     and (dirty_at is null or dirty_at < now());
$$;
revoke all on function private.calendar_mark_dirty(uuid) from public, anon, authenticated;

create or replace function private.calendar_dirty_from_lessons()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.calendar_mark_dirty(coalesce(new.workspace_id, old.workspace_id));
  return null;
end;
$$;

-- Lo que se ve en Google: hora, estado, alumno, grupo, tipo y enlace.
create trigger lessons_calendar_dirty
  after insert or delete or update of starts_at, ends_at, status, student_id, group_id, lesson_type, meeting_url
  on public.lessons
  for each row execute function private.calendar_dirty_from_lessons();

create trigger students_calendar_dirty
  after update of first_name, last_name, meeting_url, teacher_id, erased_at
  on public.students
  for each row execute function private.calendar_dirty_from_lessons();

create trigger settings_calendar_dirty
  after update of default_meeting_url
  on public.settings
  for each row execute function private.calendar_dirty_from_lessons();
