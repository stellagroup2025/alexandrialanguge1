-- Aviso del Security Advisor de Supabase ("Function Search Path Mutable"):
-- fija el search_path de la función de los triggers updated_at, como el resto.
alter function private.touch_updated_at() set search_path = '';
