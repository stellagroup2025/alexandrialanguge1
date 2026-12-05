-- =============================================================================
-- Videollamadas (Zoom / Google Meet) — preparado, inactivo hasta conectar una cuenta.
--
-- * video_connections: qué cuenta está conectada (sin secretos). Lectura para
--   miembros; escritura sólo desde el servidor (service_role).
-- * video_credentials: tokens OAuth CIFRADOS en la aplicación (AES-256-GCM).
--   RLS activado y sin políticas: ni anon ni authenticated pueden leerlos.
-- * meeting_participations: quién estuvo conectado y cuándo (sin emails).
--   Lectura para miembros; la escriben los webhooks/sincronización.
-- * Cada alumno puede tener un enlace permanente (students.meeting_*), y la
--   asistencia de cada clase se deduce por ventana de tiempo.
-- =============================================================================

create type public.video_provider as enum ('zoom', 'google_meet');

alter table public.settings
  add column auto_meeting_provider public.video_provider;

alter table public.students
  add column meeting_provider public.video_provider,
  add column meeting_external_id text check (meeting_external_id is null or length(meeting_external_id) between 1 and 200),
  add constraint students_meeting_pair check ((meeting_provider is null) = (meeting_external_id is null));

create unique index students_meeting_external_uidx
  on public.students(workspace_id, meeting_provider, meeting_external_id)
  where meeting_external_id is not null;

create table public.video_connections (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider public.video_provider not null,
  account_email text,
  account_id text,
  connected_by uuid references auth.users(id) on delete set null,
  connected_at timestamptz not null default now(),
  last_error text,
  last_sync_at timestamptz,
  primary key (workspace_id, provider)
);
create index video_connections_account_idx on public.video_connections(provider, account_id);

create table public.video_credentials (
  workspace_id uuid not null,
  provider public.video_provider not null,
  token_ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (workspace_id, provider),
  foreign key (workspace_id, provider) references public.video_connections(workspace_id, provider) on delete cascade
);

create table public.meeting_participations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  provider public.video_provider not null,
  external_meeting_id text not null,
  student_id uuid references public.students(id) on delete set null,
  participant_key text not null,
  display_name text,
  is_host boolean not null default false,
  joined_at timestamptz not null,
  left_at timestamptz,
  created_at timestamptz not null default now(),
  check (left_at is null or left_at >= joined_at),
  unique (provider, external_meeting_id, participant_key, joined_at)
);
create index meeting_participations_student_idx on public.meeting_participations(student_id, joined_at);
create index meeting_participations_meeting_idx on public.meeting_participations(provider, external_meeting_id, joined_at);

-- RLS -------------------------------------------------------------------------
alter table public.video_connections enable row level security;
alter table public.video_credentials enable row level security;
alter table public.meeting_participations enable row level security;

revoke all on public.video_connections, public.video_credentials, public.meeting_participations from anon;
revoke insert, update, delete on public.video_connections from authenticated;
revoke all on public.video_credentials from authenticated;
revoke insert, update, delete on public.meeting_participations from authenticated;

create policy video_connections_select on public.video_connections for select to authenticated
  using (private.is_member(workspace_id));
create policy meeting_participations_select on public.meeting_participations for select to authenticated
  using (private.is_member(workspace_id));
-- video_credentials: sin políticas a propósito (sólo service_role).
