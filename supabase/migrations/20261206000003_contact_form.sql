-- =============================================================================
-- Formulario de contacto público (/contacto) → tabla leads.
--
-- La web llama a submit_contact con la clave pública (anon). Es la ÚNICA
-- función ejecutable por anon: sólo puede INSERTAR un contacto, con validación
-- y límites contra spam. No puede leer nada.
-- =============================================================================

alter table public.leads
  add column ip_hash text check (ip_hash is null or char_length(ip_hash) <= 128);
create index leads_recent_idx on public.leads(created_at desc);

-- A qué academia llegan los mensajes de la web. Si sólo hay una (producción),
-- no hace falta configurarlo. Esquema privado: no se ve ni se cambia desde la API.
create table private.web_contact_target (
  singleton boolean primary key default true check (singleton),
  workspace_id uuid not null references public.workspaces(id) on delete cascade
);
alter table private.web_contact_target enable row level security;
revoke all on private.web_contact_target from public, anon, authenticated;

create or replace function public.submit_contact(
  p_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_ip_hash text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_email text := lower(nullif(btrim(p_email), ''));
  v_name text := nullif(btrim(p_name), '');
  v_message text := nullif(btrim(p_message), '');
  v_phone text := nullif(btrim(p_phone), '');
begin
  if v_name is null or char_length(v_name) > 160 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_email is null or char_length(v_email) > 254 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is null or v_phone !~ '^\+[1-9][0-9]{6,14}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if v_message is null or char_length(v_message) > 4000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;

  -- Límites contra spam: por email o conexión, y global.
  perform pg_advisory_xact_lock(hashtext('submit_contact'));
  if (select count(*) from public.leads
       where created_at > now() - interval '1 hour'
         and (lower(email) = v_email or (p_ip_hash is not null and ip_hash = p_ip_hash))) >= 3 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if (select count(*) from public.leads where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- La academia: la configurada o, si no, la única que exista.
  select workspace_id into v_ws from private.web_contact_target;
  if v_ws is null and (select count(*) from public.workspaces) = 1 then
    select id into v_ws from public.workspaces;
  end if;
  if v_ws is null then
    raise exception 'not_configured' using errcode = 'P0001';
  end if;

  insert into public.leads (workspace_id, name, email, phone, message, source, ip_hash)
  values (v_ws, v_name, v_email, v_phone, v_message, 'web', left(p_ip_hash, 128));
end;
$$;

revoke all on function public.submit_contact(text, text, text, text, text) from public;
grant execute on function public.submit_contact(text, text, text, text, text) to anon, authenticated;
