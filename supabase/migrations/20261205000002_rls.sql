-- =============================================================================
-- Row Level Security
-- Regla general: un usuario sólo ve/edita filas de los workspaces de los que es
-- miembro. Las tablas financieras son de SOLO LECTURA para el cliente: cualquier
-- escritura pasa por funciones SECURITY DEFINER que comprueban pertenencia.
-- =============================================================================

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.settings enable row level security;
alter table public.leads enable row level security;
alter table public.students enable row level security;
alter table public.recurrence_rules enable row level security;
alter table public.time_off enable row level security;
alter table public.lessons enable row level security;
alter table public.charges enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.packages enable row level security;
alter table public.student_packages enable row level security;
alter table public.package_movements enable row level security;
alter table public.message_templates enable row level security;
alter table public.message_logs enable row level security;
alter table public.confirmation_tokens enable row level security;
alter table public.operation_keys enable row level security;
alter table public.audit_logs enable row level security;

-- Nada para el rol anónimo.
revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public revoke execute on functions from public;

-- Workspaces / miembros: lectura propia. Alta sólo vía service_role (script).
create policy workspaces_select on public.workspaces for select to authenticated
  using (private.is_member(id));
create policy workspaces_update on public.workspaces for update to authenticated
  using (private.is_member(id)) with check (private.is_member(id));

create policy members_select on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()) or private.is_member(workspace_id));

-- Tablas operativas: CRUD completo para miembros (salvo borrados restringidos).
create policy settings_all on public.settings for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy leads_all on public.leads for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy students_select on public.students for select to authenticated
  using (private.is_member(workspace_id));
create policy students_insert on public.students for insert to authenticated
  with check (private.is_member(workspace_id));
create policy students_update on public.students for update to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));
-- Sin política DELETE: los alumnos se archivan, no se borran.

create policy recurrence_all on public.recurrence_rules for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy time_off_all on public.time_off for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy lessons_select on public.lessons for select to authenticated
  using (private.is_member(workspace_id));
create policy lessons_insert on public.lessons for insert to authenticated
  with check (private.is_member(workspace_id) and status = 'scheduled');
-- Las clases realizadas sólo cambian mediante funciones (finish/reopen).
create policy lessons_update on public.lessons for update to authenticated
  using (private.is_member(workspace_id) and status <> 'completed')
  with check (private.is_member(workspace_id) and status <> 'completed');
create policy lessons_delete on public.lessons for delete to authenticated
  using (private.is_member(workspace_id) and status = 'scheduled');

-- Finanzas: sólo lectura directa.
create policy charges_select on public.charges for select to authenticated
  using (private.is_member(workspace_id));
create policy payments_select on public.payments for select to authenticated
  using (private.is_member(workspace_id));
create policy allocations_select on public.payment_allocations for select to authenticated
  using (private.is_member(workspace_id));
create policy student_packages_select on public.student_packages for select to authenticated
  using (private.is_member(workspace_id));
create policy package_movements_select on public.package_movements for select to authenticated
  using (private.is_member(workspace_id));

create policy packages_all on public.packages for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy templates_all on public.message_templates for all to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy message_logs_select on public.message_logs for select to authenticated
  using (private.is_member(workspace_id));
create policy message_logs_insert on public.message_logs for insert to authenticated
  with check (private.is_member(workspace_id));
create policy message_logs_update on public.message_logs for update to authenticated
  using (private.is_member(workspace_id)) with check (private.is_member(workspace_id));

create policy confirmation_tokens_select on public.confirmation_tokens for select to authenticated
  using (private.is_member(workspace_id));

create policy audit_select on public.audit_logs for select to authenticated
  using (private.is_member(workspace_id));
-- operation_keys: sin políticas (sólo funciones SECURITY DEFINER).

-- Privilegios de tabla explícitos (defensa en profundidad además de RLS).
revoke insert, update, delete on public.charges, public.payments, public.payment_allocations,
  public.student_packages, public.package_movements, public.audit_logs, public.operation_keys,
  public.confirmation_tokens, public.workspace_members
  from authenticated;
revoke insert, delete on public.workspaces from authenticated;
revoke delete on public.students from authenticated;
