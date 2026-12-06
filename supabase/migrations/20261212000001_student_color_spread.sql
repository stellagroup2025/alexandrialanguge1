-- Reparto de colores entre los alumnos que aún no tienen uno guardado: dentro de
-- cada academia, uno distinto para cada uno (primero los que no están archivados,
-- por antigüedad) hasta agotar los 12; a partir de ahí se repiten en el mismo
-- orden. Los alumnos nuevos lo reciben ya al crearse (acción de guardar alumno).
with palette as (
  select array['blue', 'orange', 'lime', 'fuchsia', 'sky', 'yellow', 'teal', 'pink', 'violet', 'stone', 'cyan', 'indigo'] as c
),
ranked as (
  select s.id,
    row_number() over (partition by s.workspace_id order by (s.status = 'archived'), s.created_at, s.id) - 1 as n
  from public.students s
  where s.color is null
)
update public.students s
set color = p.c[(r.n % 12)::integer + 1]
from ranked r, palette p
where r.id = s.id;
