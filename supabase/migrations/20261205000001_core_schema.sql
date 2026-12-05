-- =============================================================================
-- Panel de gestión de la academia — esquema principal
-- -----------------------------------------------------------------------------
-- Convenciones:
--   * Importes SIEMPRE en céntimos enteros (integer). Nunca coma flotante.
--   * Fechas/horas en timestamptz (UTC). La zona de visualización es la del
--     workspace (por defecto Europe/Madrid).
--   * Todas las tablas privadas llevan workspace_id y RLS.
--   * Las tablas financieras NO admiten escritura directa desde el cliente:
--     sólo a través de funciones (RPC) que validan, bloquean y auditan.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'admin');
create type public.student_status as enum ('active', 'paused', 'archived');
create type public.billing_mode as enum (
  'per_lesson',          -- paga cada clase
  'monthly_settlement',  -- se le cobra a final de mes lo realizado
  'monthly_fixed',       -- mensualidad fija
  'package'              -- bonos de N clases
);
create type public.payment_method as enum (
  'bizum', 'cash', 'transfer', 'card', 'other',
  'opening_balance',     -- saldo a favor inicial (importación)
  'adjustment'           -- condonación / corrección (no es dinero recibido)
);
create type public.lesson_status as enum ('scheduled', 'completed', 'cancelled', 'no_show');
create type public.confirmation_status as enum ('unconfirmed', 'confirmed', 'declined', 'change_requested');
create type public.lesson_billing as enum ('charge', 'monthly', 'package', 'free');
create type public.charge_kind as enum (
  'lesson', 'monthly_fee', 'package_sale', 'opening_balance', 'adjustment', 'refund'
);
create type public.recurrence_freq as enum ('weekly', 'biweekly', 'custom');
create type public.lead_status as enum ('new', 'contacted', 'trial', 'converted', 'archived');
create type public.message_status as enum ('opened', 'sent', 'delivered', 'read', 'failed');

-- -----------------------------------------------------------------------------
-- Workspaces y miembros
-- -----------------------------------------------------------------------------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  timezone text not null default 'Europe/Madrid',
  currency char(3) not null default 'EUR',
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'owner',
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);

create table public.settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  teacher_name text not null default '',
  business_name text not null default '',
  default_price_cents integer not null default 2000 check (default_price_cents >= 0),
  default_duration_min integer not null default 60 check (default_duration_min between 5 and 600),
  default_country_code text not null default '34' check (default_country_code ~ '^[0-9]{1,4}$'),
  default_meeting_url text,
  low_package_threshold integer not null default 2 check (low_package_threshold >= 0),
  updated_at timestamptz not null default now()
);

-- Helper: ¿el usuario actual pertenece al workspace? (SECURITY DEFINER para no
-- recursar en las políticas de workspace_members).
create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = p_workspace and m.user_id = (select auth.uid())
  );
$$;
grant execute on function private.is_member(uuid) to authenticated;

create or replace function private.assert_member(p_workspace uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_workspace is null or not private.is_member(p_workspace) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;
grant execute on function private.assert_member(uuid) to authenticated;

create or replace function private.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- Contactos / interesados (formulario web)
-- -----------------------------------------------------------------------------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  message text check (message is null or char_length(message) <= 4000),
  source text not null default 'web',
  status public.lead_status not null default 'new',
  notes text,
  student_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_ws_status_idx on public.leads(workspace_id, status, created_at desc);

-- -----------------------------------------------------------------------------
-- Alumnos
-- -----------------------------------------------------------------------------
create table public.students (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  first_name text not null check (char_length(first_name) between 1 and 80),
  last_name text not null default '' check (char_length(last_name) <= 120),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),  -- E.164
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  level text check (level is null or level in ('A1','A2','B1','B2','C1','C2')),
  goals text check (goals is null or char_length(goals) <= 2000),
  default_price_cents integer not null default 0 check (default_price_cents >= 0),
  default_duration_min integer not null default 60 check (default_duration_min between 5 and 600),
  billing_mode public.billing_mode not null default 'per_lesson',
  monthly_fee_cents integer check (monthly_fee_cents is null or monthly_fee_cents >= 0),
  preferred_payment_method public.payment_method,
  meeting_url text check (meeting_url is null or meeting_url ~* '^https?://'),
  private_notes text check (private_notes is null or char_length(private_notes) <= 8000),
  status public.student_status not null default 'active',
  -- Responsable de pago (p. ej. madre/padre o empresa). Sin datos adicionales del menor.
  payer_name text check (payer_name is null or char_length(payer_name) <= 160),
  payer_phone text check (payer_phone is null or payer_phone ~ '^\+[1-9][0-9]{6,14}$'),
  lead_id uuid references public.leads(id) on delete set null,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (billing_mode <> 'monthly_fixed' or monthly_fee_cents is not null)
);
create index students_ws_status_idx on public.students(workspace_id, status, first_name);
create unique index students_ws_phone_uidx on public.students(workspace_id, phone) where phone is not null and status <> 'archived';

alter table public.leads
  add constraint leads_student_fk foreign key (student_id) references public.students(id) on delete set null;

create trigger students_touch before update on public.students
  for each row execute function private.touch_updated_at();
create trigger leads_touch before update on public.leads
  for each row execute function private.touch_updated_at();
create trigger settings_touch before update on public.settings
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Calendario
-- -----------------------------------------------------------------------------
-- Series recurrentes. Las clases se materializan en `lessons` (horizonte móvil)
-- y la unicidad (series_id, original_start) hace la generación idempotente: una
-- clase de la serie modificada o cancelada nunca se vuelve a crear.
create table public.recurrence_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  freq public.recurrence_freq not null default 'weekly',
  interval_weeks integer not null default 1 check (interval_weeks between 1 and 8),
  weekdays smallint[] not null check (array_length(weekdays, 1) between 1 and 7 and weekdays <@ array[1,2,3,4,5,6,7]::smallint[]), -- ISO: 1=lunes
  local_time time not null,
  timezone text not null default 'Europe/Madrid',
  duration_min integer not null check (duration_min between 5 and 600),
  price_cents integer not null check (price_cents >= 0),
  lesson_type text not null default 'Individual' check (char_length(lesson_type) between 1 and 60),
  starts_on date not null,
  until date check (until is null or until >= starts_on),
  generated_until date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recurrence_rules_ws_idx on public.recurrence_rules(workspace_id, active);
create trigger recurrence_touch before update on public.recurrence_rules
  for each row execute function private.touch_updated_at();

-- Vacaciones y días no laborables.
create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  reason text not null default 'Vacaciones' check (char_length(reason) <= 120),
  created_at timestamptz not null default now()
);
create index time_off_ws_idx on public.time_off(workspace_id, starts_on);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_min integer not null check (duration_min between 5 and 600),
  price_cents integer not null check (price_cents >= 0),
  lesson_type text not null default 'Individual' check (char_length(lesson_type) between 1 and 60),
  status public.lesson_status not null default 'scheduled',
  confirmation_status public.confirmation_status not null default 'unconfirmed',
  confirmed_at timestamptz,
  billing public.lesson_billing,
  meeting_url text check (meeting_url is null or meeting_url ~* '^https?://'),
  notes text check (notes is null or char_length(notes) <= 4000),
  series_id uuid references public.recurrence_rules(id) on delete set null,
  original_start timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((status = 'completed') = (completed_at is not null)),
  check (status <> 'completed' or billing is not null)
);
create index lessons_ws_start_idx on public.lessons(workspace_id, starts_at);
create index lessons_student_idx on public.lessons(student_id, starts_at desc);
create unique index lessons_series_original_uidx on public.lessons(series_id, original_start) where series_id is not null;
create trigger lessons_touch before update on public.lessons
  for each row execute function private.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Finanzas
-- -----------------------------------------------------------------------------
-- charges:  lo que el alumno debe (siempre importe positivo).
-- payments: dinero recibido (o ajuste/saldo inicial a favor). Siempre positivo.
-- payment_allocations: qué parte de cada pago cubre cada cargo.
-- Saldo = cargos vigentes - pagos vigentes. >0 deuda, <0 crédito a favor.
-- Un reembolso es un cargo de tipo 'refund' cubierto con el crédito del alumno.
-- Nunca se borra nada: se anula (voided_at + void_reason) y queda auditado.

create table public.charges (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  kind public.charge_kind not null,
  lesson_id uuid references public.lessons(id) on delete restrict,
  student_package_id uuid,
  description text not null check (char_length(description) between 1 and 200),
  amount_cents integer not null check (amount_cents > 0),
  due_date date not null,
  period_month date check (period_month is null or extract(day from period_month) = 1),
  idempotency_key text,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index charges_student_idx on public.charges(student_id, due_date);
create index charges_ws_due_idx on public.charges(workspace_id, due_date);
create unique index charges_lesson_active_uidx on public.charges(lesson_id) where lesson_id is not null and voided_at is null;
create unique index charges_idem_uidx on public.charges(workspace_id, idempotency_key) where idempotency_key is not null;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  amount_cents integer not null check (amount_cents > 0),
  method public.payment_method not null,
  received_at timestamptz not null default now(),
  notes text check (notes is null or char_length(notes) <= 500),
  lesson_id uuid references public.lessons(id) on delete set null,
  idempotency_key text,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((voided_at is null) = (void_reason is null))
);
create index payments_student_idx on public.payments(student_id, received_at);
create index payments_ws_received_idx on public.payments(workspace_id, received_at);
create unique index payments_idem_uidx on public.payments(workspace_id, idempotency_key) where idempotency_key is not null;

create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  payment_id uuid not null references public.payments(id) on delete cascade,
  charge_id uuid not null references public.charges(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  created_at timestamptz not null default now(),
  unique (payment_id, charge_id)
);
create index payment_allocations_charge_idx on public.payment_allocations(charge_id);

-- Bonos
create table public.packages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  sessions integer not null check (sessions between 1 and 200),
  price_cents integer not null check (price_cents >= 0),
  valid_days integer check (valid_days is null or valid_days between 1 and 1000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.student_packages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  package_id uuid references public.packages(id) on delete set null,
  name text not null,
  sessions_total integer not null check (sessions_total between 1 and 200),
  price_cents integer not null check (price_cents >= 0),
  purchased_on date not null default current_date,
  expires_on date,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz not null default now()
);
create index student_packages_student_idx on public.student_packages(student_id, purchased_on);

alter table public.charges
  add constraint charges_student_package_fk foreign key (student_package_id) references public.student_packages(id) on delete restrict;

create table public.package_movements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_package_id uuid not null references public.student_packages(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete set null,
  kind text not null check (kind in ('consume', 'restore', 'manual')),
  delta integer not null check (delta <> 0),
  reverted_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
-- Una clase sólo puede consumir una sesión de bono a la vez.
create unique index package_movements_lesson_consume_uidx
  on public.package_movements(lesson_id) where kind = 'consume' and reverted_at is null;

-- -----------------------------------------------------------------------------
-- Comunicación, confirmaciones, idempotencia y auditoría
-- -----------------------------------------------------------------------------
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null check (key ~ '^[a-z_]{2,40}$'),
  name text not null check (char_length(name) between 1 and 80),
  body text not null check (char_length(body) between 1 and 2000),
  updated_at timestamptz not null default now(),
  unique (workspace_id, key)
);
create trigger message_templates_touch before update on public.message_templates
  for each row execute function private.touch_updated_at();

create table public.message_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  lesson_id uuid references public.lessons(id) on delete set null,
  template_key text,
  channel text not null default 'whatsapp_link' check (channel in ('whatsapp_link', 'whatsapp_api')),
  body text not null,
  status public.message_status not null default 'opened',
  external_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index message_logs_student_idx on public.message_logs(student_id, created_at desc);
create trigger message_logs_touch before update on public.message_logs
  for each row execute function private.touch_updated_at();

-- Preparado (no activo): enlaces de confirmación. Se guarda sólo el hash.
create table public.confirmation_tokens (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  response text check (response is null or response in ('confirm', 'decline', 'change')),
  response_note text check (response_note is null or char_length(response_note) <= 500),
  created_at timestamptz not null default now()
);

create table public.operation_keys (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  key text not null check (char_length(key) between 8 and 120),
  operation text not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, key)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id uuid,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_ws_idx on public.audit_logs(workspace_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs(entity, entity_id);

create or replace function private.audit(p_workspace uuid, p_action text, p_entity text, p_entity_id uuid, p_data jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (workspace_id, actor_id, action, entity, entity_id, data)
  values (p_workspace, (select auth.uid()), p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb));
$$;

-- Auditoría automática de cambios en alumnos y clases (los financieros se
-- auditan dentro de cada función).
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := coalesce(to_jsonb(new), to_jsonb(old));
  v_ws uuid := (v_row->>'workspace_id')::uuid;
  v_id uuid := coalesce((v_row->>'id')::uuid, v_ws);
begin
  perform private.audit(
    v_ws,
    lower(tg_op),
    tg_table_name,
    v_id,
    case tg_op
      when 'INSERT' then jsonb_build_object('new', to_jsonb(new))
      when 'DELETE' then jsonb_build_object('old', to_jsonb(old))
      else jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new))
    end
  );
  return coalesce(new, old);
end;
$$;

create trigger students_audit after insert or update or delete on public.students
  for each row execute function private.audit_row_change();
create trigger lessons_audit after insert or update or delete on public.lessons
  for each row execute function private.audit_row_change();
create trigger settings_audit after update on public.settings
  for each row execute function private.audit_row_change();
