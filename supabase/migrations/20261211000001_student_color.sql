-- Color del alumno en el calendario. null = automático (lo calcula el panel a
-- partir del id, siempre el mismo). No es un dato personal.
alter table public.students
  add column color text
  check (color is null or color in ('blue', 'sky', 'cyan', 'teal', 'lime', 'yellow', 'orange', 'pink', 'fuchsia', 'violet', 'indigo', 'stone'));
