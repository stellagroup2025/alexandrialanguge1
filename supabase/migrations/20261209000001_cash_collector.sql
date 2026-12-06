-- Efectivo que recoge otra persona: a quién se le manda cada mes el resumen
-- de lo que tiene que recibir de cada alumno que paga en efectivo.

alter table public.settings
  add column cash_collector_name text check (char_length(cash_collector_name) <= 80),
  add column cash_collector_phone text check (char_length(cash_collector_phone) <= 30),
  -- Día en que se marcó como enviado el último resumen (para quitar el aviso del calendario).
  add column cash_summary_sent_on date;

-- Nombre y teléfono de esa persona son datos personales: el historial sólo
-- apunta que cambiaron, nunca el valor.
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
    when 'settings' then array['cash_collector_name', 'cash_collector_phone']
    else array[]::text[]
  end;
$$;
