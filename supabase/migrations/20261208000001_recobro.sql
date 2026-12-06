-- Recobro de pagos pendientes.
-- 1) Los recordatorios abiertos por email (Gmail u otra app) también quedan en
--    el historial de mensajes, para saber cuándo se reclamó por última vez.
-- 2) La plantilla «Pago pendiente» detalla qué se debe ({detalle}). Sólo se
--    cambia si la academia no la había personalizado.

alter table public.message_logs drop constraint if exists message_logs_channel_check;
alter table public.message_logs
  add constraint message_logs_channel_check check (channel in ('whatsapp_link', 'whatsapp_api', 'email_link'));

create index if not exists message_logs_student_template_idx
  on public.message_logs (student_id, template_key, created_at desc);

update public.message_templates
set body = E'Hola {nombre}! Te recuerdo que tienes pendiente {saldo}:\n{detalle}\nPuedes pagarlo por Bizum o transferencia. ¡Gracias!'
where key = 'payment_pending'
  and body = 'Hola {nombre}! Te escribo para recordarte que tienes pendiente {saldo}. Puedes pagarlo por Bizum o transferencia. Gracias!';

-- Mismo alta de academia, con la plantilla nueva.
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
     E'Hola {nombre}! Te recuerdo que tienes pendiente {saldo}:\n{detalle}\nPuedes pagarlo por Bizum o transferencia. ¡Gracias!'),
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
