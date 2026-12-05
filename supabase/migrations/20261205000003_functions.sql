-- =============================================================================
-- Vistas de saldos y funciones transaccionales
-- Todas las funciones que escriben datos financieros:
--   1. bloquean la fila del alumno (serializa operaciones concurrentes),
--   2. comprueban que auth.uid() es miembro del workspace,
--   3. son idempotentes (clave de idempotencia y/o restricciones únicas),
--   4. dejan rastro en audit_logs.
-- Al ejecutarse dentro de una única llamada RPC, cada función es una única
-- transacción: si algo falla no queda ningún cambio a medias.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Vistas (security_invoker => respetan la RLS del usuario que consulta)
-- -----------------------------------------------------------------------------
create view public.charge_balances with (security_invoker = true) as
select
  c.id as charge_id,
  c.workspace_id,
  c.student_id,
  c.kind,
  c.lesson_id,
  c.amount_cents,
  coalesce(a.allocated, 0)::integer as allocated_cents,
  (c.amount_cents - coalesce(a.allocated, 0))::integer as open_cents,
  c.due_date,
  c.voided_at
from public.charges c
left join (
  select charge_id, sum(amount_cents) as allocated
  from public.payment_allocations group by charge_id
) a on a.charge_id = c.id;

create view public.payment_balances with (security_invoker = true) as
select
  p.id as payment_id,
  p.workspace_id,
  p.student_id,
  p.amount_cents,
  coalesce(a.allocated, 0)::integer as allocated_cents,
  (p.amount_cents - coalesce(a.allocated, 0))::integer as unallocated_cents,
  p.voided_at
from public.payments p
left join (
  select payment_id, sum(amount_cents) as allocated
  from public.payment_allocations group by payment_id
) a on a.payment_id = p.id;

create view public.student_balances with (security_invoker = true) as
select
  s.id as student_id,
  s.workspace_id,
  coalesce(ch.charged, 0)::integer as charged_cents,
  coalesce(py.paid, 0)::integer as paid_cents,
  (coalesce(ch.charged, 0) - coalesce(py.paid, 0))::integer as balance_cents,
  coalesce(ch.open, 0)::integer as open_cents,
  coalesce(ch.overdue, 0)::integer as overdue_cents,
  coalesce(py.unallocated, 0)::integer as credit_cents
from public.students s
join public.workspaces w on w.id = s.workspace_id
left join lateral (
  select
    sum(cb.amount_cents) as charged,
    sum(cb.open_cents) as open,
    sum(cb.open_cents) filter (where cb.due_date < (now() at time zone w.timezone)::date) as overdue
  from public.charge_balances cb
  where cb.student_id = s.id and cb.voided_at is null
) ch on true
left join lateral (
  select sum(pb.amount_cents) as paid, sum(pb.unallocated_cents) as unallocated
  from public.payment_balances pb
  where pb.student_id = s.id and pb.voided_at is null
) py on true;

create view public.student_package_balances with (security_invoker = true) as
select
  sp.id as student_package_id,
  sp.workspace_id,
  sp.student_id,
  sp.name,
  sp.sessions_total,
  (-coalesce(sum(m.delta) filter (where m.delta < 0), 0))::integer as sessions_used,
  (sp.sessions_total + coalesce(sum(m.delta), 0))::integer as sessions_remaining,
  sp.purchased_on,
  sp.expires_on,
  sp.voided_at
from public.student_packages sp
left join public.package_movements m
  on m.student_package_id = sp.id and m.reverted_at is null
group by sp.id;

grant select on public.charge_balances, public.payment_balances, public.student_balances,
  public.student_package_balances to authenticated;

-- -----------------------------------------------------------------------------
-- Utilidades internas
-- -----------------------------------------------------------------------------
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
  perform private.assert_member(v_s.workspace_id);
  return v_s;
end;
$$;

create or replace function private.ws_today(p_workspace uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone w.timezone)::date from public.workspaces w where w.id = p_workspace;
$$;

create or replace function private.idem_get(p_workspace uuid, p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select result from public.operation_keys where workspace_id = p_workspace and key = p_key;
$$;

create or replace function private.idem_put(p_workspace uuid, p_key text, p_operation text, p_result jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.operation_keys (workspace_id, key, operation, result)
  values (p_workspace, p_key, p_operation, p_result)
  on conflict do nothing;
$$;

-- Asigna un pago concreto a un cargo concreto (hasta donde alcancen ambos).
create or replace function private.allocate_pair(p_payment uuid, p_charge uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_avail integer;
  v_open integer;
  v_amt integer;
  v_ws uuid;
begin
  select pb.unallocated_cents, pb.workspace_id into v_avail, v_ws
  from public.payment_balances pb where pb.payment_id = p_payment and pb.voided_at is null;
  select cb.open_cents into v_open
  from public.charge_balances cb where cb.charge_id = p_charge and cb.voided_at is null;
  v_amt := least(coalesce(v_avail, 0), coalesce(v_open, 0));
  if v_amt > 0 then
    insert into public.payment_allocations (workspace_id, payment_id, charge_id, amount_cents)
    values (v_ws, p_payment, p_charge, v_amt)
    on conflict (payment_id, charge_id)
    do update set amount_cents = public.payment_allocations.amount_cents + excluded.amount_cents;
  end if;
  return v_amt;
end;
$$;

-- Casa todo el crédito disponible con la deuda abierta, del más antiguo al más
-- reciente (FIFO). Tras ejecutarse, nunca coexisten crédito y deuda abierta.
create or replace function private.allocate_student(p_student uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  p record;
  v_open integer;
  v_amt integer;
begin
  for c in
    select cb.charge_id, cb.open_cents
    from public.charge_balances cb
    join public.charges ch on ch.id = cb.charge_id
    where cb.student_id = p_student and cb.voided_at is null and cb.open_cents > 0
    order by ch.due_date, ch.created_at, ch.id
  loop
    v_open := c.open_cents;
    for p in
      select pb.payment_id, pb.unallocated_cents, pb.workspace_id
      from public.payment_balances pb
      join public.payments py on py.id = pb.payment_id
      where pb.student_id = p_student and pb.voided_at is null and pb.unallocated_cents > 0
      order by py.received_at, py.created_at, py.id
    loop
      exit when v_open <= 0;
      v_amt := least(v_open, p.unallocated_cents);
      insert into public.payment_allocations (workspace_id, payment_id, charge_id, amount_cents)
      values (p.workspace_id, p.payment_id, c.charge_id, v_amt)
      on conflict (payment_id, charge_id)
      do update set amount_cents = public.payment_allocations.amount_cents + excluded.amount_cents;
      v_open := v_open - v_amt;
    end loop;
  end loop;
end;
$$;

-- Garantía: nunca se asigna más de lo que vale un pago o un cargo.
create or replace function private.check_allocation_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay integer;
  v_pay_alloc integer;
  v_ch integer;
  v_ch_alloc integer;
begin
  select amount_cents into v_pay from public.payments where id = new.payment_id;
  select coalesce(sum(amount_cents), 0) into v_pay_alloc from public.payment_allocations where payment_id = new.payment_id;
  select amount_cents into v_ch from public.charges where id = new.charge_id;
  select coalesce(sum(amount_cents), 0) into v_ch_alloc from public.payment_allocations where charge_id = new.charge_id;
  if v_pay_alloc > v_pay then
    raise exception 'allocation_exceeds_payment';
  end if;
  if v_ch_alloc > v_ch then
    raise exception 'allocation_exceeds_charge';
  end if;
  return null;
end;
$$;

create constraint trigger payment_allocations_limits
  after insert or update on public.payment_allocations
  for each row execute function private.check_allocation_limits();

-- -----------------------------------------------------------------------------
-- Alta de workspace (sólo service_role: script de creación de administradora)
-- -----------------------------------------------------------------------------
create or replace function public.bootstrap_workspace(p_user uuid, p_name text, p_teacher_name text default '')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.workspace_members where user_id = p_user limit 1;
  if v_ws is not null then
    return v_ws;
  end if;

  insert into public.workspaces (name) values (p_name) returning id into v_ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_ws, p_user, 'owner');
  insert into public.settings (workspace_id, teacher_name, business_name) values (v_ws, coalesce(p_teacher_name, ''), p_name);

  insert into public.message_templates (workspace_id, key, name, body) values
    (v_ws, 'reminder', 'Recordatorio de clase',
     'Hola {nombre}! Te recuerdo nuestra clase el {fecha} a las {hora} ({duracion} min). {enlace}'),
    (v_ws, 'confirmation', 'Confirmación de clase',
     'Hola {nombre}! ¿Me confirmas la clase del {fecha} a las {hora}? Gracias!'),
    (v_ws, 'reschedule', 'Cambio de horario',
     'Hola {nombre}! La clase pasa al {fecha} a las {hora}. ¿Te viene bien?'),
    (v_ws, 'cancellation', 'Cancelación',
     'Hola {nombre}, la clase del {fecha} a las {hora} queda cancelada. Ahora buscamos otro hueco.'),
    (v_ws, 'payment_pending', 'Pago pendiente',
     'Hola {nombre}! Te escribo para recordarte que tienes pendiente {saldo}. Puedes pagarlo por Bizum o transferencia. Gracias!'),
    (v_ws, 'payment_received', 'Confirmación de cobro',
     'Hola {nombre}! He recibido tu pago de {importe}. ¡Muchas gracias!'),
    (v_ws, 'monthly_summary', 'Resumen mensual',
     'Hola {nombre}! Este mes hemos hecho {clases} clases. Saldo pendiente: {saldo}. Gracias!'),
    (v_ws, 'package_low', 'Bono próximo a agotarse',
     'Hola {nombre}! Te quedan {sesiones} clases en tu bono. ¿Quieres renovarlo?');

  perform private.audit(v_ws, 'bootstrap', 'workspaces', v_ws, jsonb_build_object('user', p_user));
  return v_ws;
end;
$$;
revoke execute on function public.bootstrap_workspace(uuid, text, text) from public, anon, authenticated;
grant execute on function public.bootstrap_workspace(uuid, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- FINALIZAR CLASE
-- p_option:
--   'bizum' | 'cash' | 'transfer'  → cobrado ahora
--   'pending'                      → se genera el cargo, queda pendiente
--   'prepaid'                      → ya pagado antes: se usa el crédito a favor
--   'monthly'                      → incluida en la mensualidad (sin cargo)
--   'package'                      → consume una sesión de bono
--   'free'                         → sin coste (p. ej. clase de prueba)
-- -----------------------------------------------------------------------------
create or replace function public.finish_lesson(
  p_lesson_id uuid,
  p_option text,
  p_duration_min integer default null,
  p_price_cents integer default null,
  p_notes text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.lessons;
  v_s public.students;
  v_prev jsonb;
  v_duration integer;
  v_price integer;
  v_billing public.lesson_billing;
  v_local timestamp;
  v_tz text;
  v_due date;
  v_charge uuid;
  v_payment uuid;
  v_sp uuid;
  v_remaining integer;
  v_open integer := 0;
  v_warnings text[] := '{}';
  v_result jsonb;
begin
  if p_option not in ('bizum', 'cash', 'transfer', 'pending', 'prepaid', 'monthly', 'package', 'free') then
    raise exception 'invalid_option';
  end if;

  select * into v_l from public.lessons where id = p_lesson_id for update;
  if not found then
    raise exception 'lesson_not_found';
  end if;
  perform private.assert_member(v_l.workspace_id);

  if p_idempotency_key is not null then
    v_prev := private.idem_get(v_l.workspace_id, p_idempotency_key);
    if v_prev is not null then
      return v_prev || jsonb_build_object('replayed', true);
    end if;
  end if;

  if v_l.status = 'completed' then
    return jsonb_build_object('ok', true, 'status', 'already_completed', 'lesson_id', v_l.id);
  end if;
  if v_l.status = 'cancelled' then
    raise exception 'lesson_cancelled';
  end if;

  v_s := private.lock_student(v_l.student_id);

  v_duration := coalesce(p_duration_min, v_l.duration_min);
  v_price := coalesce(p_price_cents, v_l.price_cents);
  if v_duration < 5 or v_duration > 600 then
    raise exception 'invalid_duration';
  end if;
  if v_price < 0 then
    raise exception 'invalid_price';
  end if;

  v_billing := case p_option
    when 'monthly' then 'monthly'::public.lesson_billing
    when 'package' then 'package'::public.lesson_billing
    when 'free' then 'free'::public.lesson_billing
    else 'charge'::public.lesson_billing
  end;
  if v_billing = 'charge' and v_price = 0 then
    v_billing := 'free';
  end if;

  update public.lessons set
    status = 'completed',
    completed_at = now(),
    duration_min = v_duration,
    ends_at = starts_at + make_interval(mins => v_duration),
    price_cents = v_price,
    notes = coalesce(nullif(btrim(p_notes), ''), notes),
    billing = v_billing
  where id = v_l.id;

  select w.timezone into v_tz from public.workspaces w where w.id = v_l.workspace_id;
  v_local := v_l.starts_at at time zone v_tz;

  if v_billing = 'charge' then
    select id into v_charge from public.charges where lesson_id = v_l.id and voided_at is null;
    if v_charge is null then
      v_due := case v_s.billing_mode
        when 'monthly_settlement' then (date_trunc('month', v_local) + interval '1 month - 1 day')::date
        else v_local::date
      end;
      insert into public.charges (workspace_id, student_id, kind, lesson_id, description, amount_cents, due_date, created_by)
      values (v_l.workspace_id, v_l.student_id, 'lesson', v_l.id,
              'Clase ' || to_char(v_local, 'DD/MM/YYYY HH24:MI'), v_price, v_due, auth.uid())
      returning id into v_charge;
    else
      v_warnings := array_append(v_warnings, 'charge_already_existed');
    end if;

    if p_option in ('bizum', 'cash', 'transfer') then
      select cb.open_cents into v_open from public.charge_balances cb where cb.charge_id = v_charge;
      if v_open > 0 then
        insert into public.payments (workspace_id, student_id, amount_cents, method, received_at, lesson_id, notes, created_by)
        values (v_l.workspace_id, v_l.student_id, v_open, p_option::public.payment_method, now(), v_l.id,
                'Cobro al finalizar la clase', auth.uid())
        returning id into v_payment;
        perform private.allocate_pair(v_payment, v_charge);
      else
        -- Ya estaba pagada: no registramos un segundo pago.
        v_warnings := array_append(v_warnings, 'already_paid');
      end if;
    end if;

    perform private.allocate_student(v_l.student_id);
    select cb.open_cents into v_open from public.charge_balances cb where cb.charge_id = v_charge;
    if p_option = 'prepaid' and v_open > 0 then
      v_warnings := array_append(v_warnings, 'insufficient_credit');
    end if;

  elsif v_billing = 'package' then
    if exists (select 1 from public.package_movements
               where lesson_id = v_l.id and kind = 'consume' and reverted_at is null) then
      v_warnings := array_append(v_warnings, 'package_already_consumed');
    else
      select spb.student_package_id into v_sp
      from public.student_package_balances spb
      where spb.student_id = v_l.student_id
        and spb.voided_at is null
        and spb.sessions_remaining > 0
        and (spb.expires_on is null or spb.expires_on >= v_local::date)
      order by spb.purchased_on, spb.student_package_id
      limit 1;
      if v_sp is null then
        raise exception 'no_package_available';
      end if;
      perform 1 from public.student_packages where id = v_sp for update;
      insert into public.package_movements (workspace_id, student_package_id, lesson_id, kind, delta, note)
      values (v_l.workspace_id, v_sp, v_l.id, 'consume', -1, 'Clase realizada');
      select sessions_remaining into v_remaining from public.student_package_balances where student_package_id = v_sp;
    end if;
  end if;

  v_result := jsonb_build_object(
    'ok', true,
    'status', 'completed',
    'lesson_id', v_l.id,
    'billing', v_billing,
    'charge_id', v_charge,
    'payment_id', v_payment,
    'student_package_id', v_sp,
    'sessions_remaining', v_remaining,
    'open_cents', coalesce(v_open, 0),
    'warnings', to_jsonb(v_warnings)
  );

  perform private.audit(v_l.workspace_id, 'finish_lesson', 'lessons', v_l.id,
    jsonb_build_object('option', p_option, 'duration', v_duration, 'price_cents', v_price, 'result', v_result));

  if p_idempotency_key is not null then
    perform private.idem_put(v_l.workspace_id, p_idempotency_key, 'finish_lesson', v_result);
  end if;

  return v_result;
end;
$$;

-- Deshace una finalización (corrección): anula el cargo, devuelve la sesión del
-- bono y deja los pagos como crédito a favor. Nada se borra.
create or replace function public.reopen_lesson(p_lesson_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_l public.lessons;
  v_charge uuid;
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;
  select * into v_l from public.lessons where id = p_lesson_id for update;
  if not found then
    raise exception 'lesson_not_found';
  end if;
  perform private.assert_member(v_l.workspace_id);
  if v_l.status <> 'completed' then
    raise exception 'lesson_not_completed';
  end if;
  perform private.lock_student(v_l.student_id);

  select id into v_charge from public.charges where lesson_id = v_l.id and voided_at is null;
  if v_charge is not null then
    delete from public.payment_allocations where charge_id = v_charge;
    update public.charges set voided_at = now(), void_reason = 'Clase reabierta: ' || p_reason where id = v_charge;
  end if;

  update public.package_movements set reverted_at = now()
  where lesson_id = v_l.id and kind = 'consume' and reverted_at is null;

  update public.lessons set status = 'scheduled', completed_at = null, billing = null where id = v_l.id;

  perform private.allocate_student(v_l.student_id);
  perform private.audit(v_l.workspace_id, 'reopen_lesson', 'lessons', v_l.id,
    jsonb_build_object('reason', p_reason, 'voided_charge', v_charge));
  return jsonb_build_object('ok', true, 'lesson_id', v_l.id, 'voided_charge_id', v_charge);
end;
$$;

-- -----------------------------------------------------------------------------
-- PAGOS
-- -----------------------------------------------------------------------------
create or replace function public.record_payment(
  p_student_id uuid,
  p_amount_cents integer,
  p_method public.payment_method,
  p_received_at timestamptz default now(),
  p_notes text default null,
  p_charge_ids uuid[] default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
  v_prev jsonb;
  v_payment uuid;
  v_charge uuid;
  v_result jsonb;
begin
  v_s := private.lock_student(p_student_id);
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  if p_method in ('adjustment', 'opening_balance') then
    raise exception 'invalid_method';
  end if;
  if p_received_at > now() + interval '1 day' then
    raise exception 'future_payment';
  end if;
  if p_idempotency_key is not null then
    v_prev := private.idem_get(v_s.workspace_id, p_idempotency_key);
    if v_prev is not null then
      return v_prev || jsonb_build_object('replayed', true);
    end if;
  end if;

  insert into public.payments (workspace_id, student_id, amount_cents, method, received_at, notes, created_by)
  values (v_s.workspace_id, v_s.id, p_amount_cents, p_method, coalesce(p_received_at, now()),
          nullif(btrim(p_notes), ''), auth.uid())
  returning id into v_payment;

  if p_charge_ids is not null then
    foreach v_charge in array p_charge_ids loop
      if not exists (select 1 from public.charges where id = v_charge and student_id = v_s.id and voided_at is null) then
        raise exception 'charge_not_found';
      end if;
      perform private.allocate_pair(v_payment, v_charge);
    end loop;
  end if;
  perform private.allocate_student(v_s.id);

  v_result := jsonb_build_object('ok', true, 'payment_id', v_payment);
  perform private.audit(v_s.workspace_id, 'record_payment', 'payments', v_payment,
    jsonb_build_object('student', v_s.id, 'amount_cents', p_amount_cents, 'method', p_method));
  if p_idempotency_key is not null then
    perform private.idem_put(v_s.workspace_id, p_idempotency_key, 'record_payment', v_result);
  end if;
  return v_result;
end;
$$;

create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.payments;
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;
  select * into v_p from public.payments where id = p_payment_id;
  if not found then
    raise exception 'payment_not_found';
  end if;
  perform private.lock_student(v_p.student_id);
  if v_p.voided_at is not null then
    return jsonb_build_object('ok', true, 'status', 'already_voided');
  end if;
  delete from public.payment_allocations where payment_id = v_p.id;
  update public.payments set voided_at = now(), void_reason = p_reason where id = v_p.id;
  perform private.allocate_student(v_p.student_id);
  perform private.audit(v_p.workspace_id, 'void_payment', 'payments', v_p.id,
    jsonb_build_object('reason', p_reason, 'amount_cents', v_p.amount_cents));
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.void_charge(p_charge_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.charges;
begin
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;
  select * into v_c from public.charges where id = p_charge_id;
  if not found then
    raise exception 'charge_not_found';
  end if;
  perform private.lock_student(v_c.student_id);
  if v_c.voided_at is not null then
    return jsonb_build_object('ok', true, 'status', 'already_voided');
  end if;
  delete from public.payment_allocations where charge_id = v_c.id;
  update public.charges set voided_at = now(), void_reason = p_reason where id = v_c.id;
  if v_c.lesson_id is not null then
    update public.lessons set billing = 'free' where id = v_c.lesson_id and status = 'completed';
  end if;
  perform private.allocate_student(v_c.student_id);
  perform private.audit(v_c.workspace_id, 'void_charge', 'charges', v_c.id,
    jsonb_build_object('reason', p_reason, 'amount_cents', v_c.amount_cents));
  return jsonb_build_object('ok', true);
end;
$$;

-- Ajuste manual auditado. Importe con signo: >0 aumenta la deuda, <0 la reduce
-- (condonación / descuento). No cuenta como dinero cobrado.
create or replace function public.add_adjustment(
  p_student_id uuid,
  p_amount_cents integer,
  p_reason text,
  p_opening_balance boolean default false,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
  v_prev jsonb;
  v_id uuid;
  v_result jsonb;
begin
  v_s := private.lock_student(p_student_id);
  if p_amount_cents is null or p_amount_cents = 0 then
    raise exception 'invalid_amount';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;
  if p_idempotency_key is not null then
    v_prev := private.idem_get(v_s.workspace_id, p_idempotency_key);
    if v_prev is not null then
      return v_prev || jsonb_build_object('replayed', true);
    end if;
  end if;

  if p_amount_cents > 0 then
    insert into public.charges (workspace_id, student_id, kind, description, amount_cents, due_date, created_by)
    values (v_s.workspace_id, v_s.id,
            case when p_opening_balance then 'opening_balance'::public.charge_kind else 'adjustment'::public.charge_kind end,
            left(p_reason, 200), p_amount_cents, private.ws_today(v_s.workspace_id), auth.uid())
    returning id into v_id;
  else
    insert into public.payments (workspace_id, student_id, amount_cents, method, notes, created_by)
    values (v_s.workspace_id, v_s.id, -p_amount_cents,
            case when p_opening_balance then 'opening_balance'::public.payment_method else 'adjustment'::public.payment_method end,
            left(p_reason, 500), auth.uid())
    returning id into v_id;
  end if;
  perform private.allocate_student(v_s.id);

  v_result := jsonb_build_object('ok', true, 'id', v_id, 'direction', case when p_amount_cents > 0 then 'charge' else 'credit' end);
  perform private.audit(v_s.workspace_id, case when p_opening_balance then 'opening_balance' else 'adjustment' end,
    'students', v_s.id, jsonb_build_object('amount_cents', p_amount_cents, 'reason', p_reason));
  if p_idempotency_key is not null then
    perform private.idem_put(v_s.workspace_id, p_idempotency_key, 'adjustment', v_result);
  end if;
  return v_result;
end;
$$;

-- Devolución de dinero a favor del alumno.
create or replace function public.refund_credit(
  p_student_id uuid,
  p_amount_cents integer,
  p_method public.payment_method,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
  v_prev jsonb;
  v_credit integer;
  v_charge uuid;
  v_result jsonb;
begin
  v_s := private.lock_student(p_student_id);
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;
  if p_idempotency_key is not null then
    v_prev := private.idem_get(v_s.workspace_id, p_idempotency_key);
    if v_prev is not null then
      return v_prev || jsonb_build_object('replayed', true);
    end if;
  end if;
  select coalesce(sum(unallocated_cents), 0) into v_credit
  from public.payment_balances where student_id = v_s.id and voided_at is null;
  if v_credit < p_amount_cents then
    raise exception 'insufficient_credit';
  end if;

  insert into public.charges (workspace_id, student_id, kind, description, amount_cents, due_date, created_by)
  values (v_s.workspace_id, v_s.id, 'refund',
          left('Devolución (' || p_method::text || '): ' || p_reason, 200),
          p_amount_cents, private.ws_today(v_s.workspace_id), auth.uid())
  returning id into v_charge;
  perform private.allocate_student(v_s.id);

  v_result := jsonb_build_object('ok', true, 'charge_id', v_charge);
  perform private.audit(v_s.workspace_id, 'refund', 'charges', v_charge,
    jsonb_build_object('amount_cents', p_amount_cents, 'method', p_method, 'reason', p_reason));
  if p_idempotency_key is not null then
    perform private.idem_put(v_s.workspace_id, p_idempotency_key, 'refund', v_result);
  end if;
  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- BONOS Y MENSUALIDADES
-- -----------------------------------------------------------------------------
create or replace function public.sell_package(
  p_student_id uuid,
  p_name text,
  p_sessions integer,
  p_price_cents integer,
  p_expires_on date default null,
  p_package_id uuid default null,
  p_payment_method public.payment_method default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.students;
  v_prev jsonb;
  v_sp uuid;
  v_charge uuid;
  v_payment uuid;
  v_result jsonb;
begin
  v_s := private.lock_student(p_student_id);
  if p_sessions is null or p_sessions < 1 or p_sessions > 200 then
    raise exception 'invalid_sessions';
  end if;
  if p_price_cents is null or p_price_cents < 0 then
    raise exception 'invalid_price';
  end if;
  if p_payment_method in ('adjustment', 'opening_balance') then
    raise exception 'invalid_method';
  end if;
  if p_idempotency_key is not null then
    v_prev := private.idem_get(v_s.workspace_id, p_idempotency_key);
    if v_prev is not null then
      return v_prev || jsonb_build_object('replayed', true);
    end if;
  end if;

  insert into public.student_packages (workspace_id, student_id, package_id, name, sessions_total, price_cents, purchased_on, expires_on)
  values (v_s.workspace_id, v_s.id, p_package_id, coalesce(nullif(btrim(p_name), ''), 'Bono ' || p_sessions || ' clases'),
          p_sessions, p_price_cents, private.ws_today(v_s.workspace_id), p_expires_on)
  returning id into v_sp;

  if p_price_cents > 0 then
    insert into public.charges (workspace_id, student_id, kind, student_package_id, description, amount_cents, due_date, created_by)
    values (v_s.workspace_id, v_s.id, 'package_sale', v_sp, left('Bono: ' || coalesce(nullif(btrim(p_name), ''), p_sessions || ' clases'), 200),
            p_price_cents, private.ws_today(v_s.workspace_id), auth.uid())
    returning id into v_charge;
    if p_payment_method is not null then
      insert into public.payments (workspace_id, student_id, amount_cents, method, notes, created_by)
      values (v_s.workspace_id, v_s.id, p_price_cents, p_payment_method, 'Pago de bono', auth.uid())
      returning id into v_payment;
      perform private.allocate_pair(v_payment, v_charge);
    end if;
  end if;
  perform private.allocate_student(v_s.id);

  v_result := jsonb_build_object('ok', true, 'student_package_id', v_sp, 'charge_id', v_charge, 'payment_id', v_payment);
  perform private.audit(v_s.workspace_id, 'sell_package', 'student_packages', v_sp,
    jsonb_build_object('sessions', p_sessions, 'price_cents', p_price_cents, 'method', p_payment_method));
  if p_idempotency_key is not null then
    perform private.idem_put(v_s.workspace_id, p_idempotency_key, 'sell_package', v_result);
  end if;
  return v_result;
end;
$$;

-- Genera (una sola vez por alumno y mes) el cargo de las mensualidades fijas.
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

-- -----------------------------------------------------------------------------
-- RECURRENCIAS
-- -----------------------------------------------------------------------------
-- Materializa las clases de una serie hasta p_until. Idempotente.
-- La hora local se convierte con la zona de la serie, por lo que los cambios de
-- horario de verano/invierno se respetan (las 18:00 siguen siendo las 18:00).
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

-- Extiende el horizonte de todas las series activas (se llama al abrir la agenda).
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
  loop
    v_total := v_total + public.generate_series_lessons(v_r.id, p_until,
      case when v_r.generated_until is null then null else v_r.generated_until + 1 end);
  end loop;
  return v_total;
end;
$$;

-- Detiene una serie a partir de una fecha: elimina las clases futuras aún
-- programadas (sin historial económico) y conserva todo el histórico.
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

-- Cambia una serie "desde esta clase en adelante": cierra la serie actual el día
-- anterior y crea una nueva con los datos nuevos. El histórico no se toca.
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

-- -----------------------------------------------------------------------------
-- INFORMES
-- -----------------------------------------------------------------------------
create or replace function public.financial_summary(p_workspace_id uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.assert_member(p_workspace_id);
  with pay as (
    select p.* from public.payments p
    where p.workspace_id = p_workspace_id and p.voided_at is null
      and p.method not in ('adjustment', 'opening_balance')
      and p.received_at >= p_from and p.received_at < p_to
  ),
  ref as (
    select c.* from public.charges c
    where c.workspace_id = p_workspace_id and c.voided_at is null and c.kind = 'refund'
      and c.created_at >= p_from and c.created_at < p_to
  ),
  les as (
    select l.* from public.lessons l
    where l.workspace_id = p_workspace_id and l.status = 'completed'
      and l.starts_at >= p_from and l.starts_at < p_to
  ),
  sched as (
    select l.* from public.lessons l
    join public.students s on s.id = l.student_id
    where l.workspace_id = p_workspace_id and l.status = 'scheduled'
      and l.starts_at >= greatest(p_from, now()) and l.starts_at < p_to
      and s.billing_mode in ('per_lesson', 'monthly_settlement')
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

-- -----------------------------------------------------------------------------
-- Permisos de ejecución: sólo usuarios autenticados (cada función valida
-- además la pertenencia al workspace).
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.finish_lesson(uuid, text, integer, integer, text, text),
  public.reopen_lesson(uuid, text),
  public.record_payment(uuid, integer, public.payment_method, timestamptz, text, uuid[], text),
  public.void_payment(uuid, text),
  public.void_charge(uuid, text),
  public.add_adjustment(uuid, integer, text, boolean, text),
  public.refund_credit(uuid, integer, public.payment_method, text, text),
  public.sell_package(uuid, text, integer, integer, date, uuid, public.payment_method, text),
  public.generate_monthly_charges(uuid, date),
  public.generate_series_lessons(uuid, date, date),
  public.extend_all_series(uuid, date),
  public.end_series(uuid, date),
  public.split_series(uuid, smallint[], time, integer, integer, text, date, date),
  public.financial_summary(uuid, timestamptz, timestamptz)
to authenticated;
grant execute on function public.bootstrap_workspace(uuid, text, text) to service_role;

-- Las funciones de `private` no están expuestas por la API. Sólo las dos que
-- usan las políticas RLS necesitan permiso para el rol authenticated.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.assert_member(uuid) to authenticated;
grant execute on all functions in schema private to service_role;
