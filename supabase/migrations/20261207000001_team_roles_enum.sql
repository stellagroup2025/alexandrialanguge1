-- Roles del equipo (los usa la migración siguiente; un valor nuevo de un enum
-- no se puede usar en la misma transacción en la que se añade).
--   owner   = cuenta maestra (crea y gestiona perfiles; no da clases)
--   manager = gerente (da clases, ve las de todos, ajustes de la academia)
--   teacher = profesor/a (sólo sus alumnos, clases y cobros)
--   admin   = valor antiguo, deja de usarse (pasa a manager)
alter type public.member_role add value if not exists 'manager';
alter type public.member_role add value if not exists 'teacher';
