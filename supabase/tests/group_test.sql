-- Clases en grupo: las series de grupo y sus divisiones conservan el group_id.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

create temporary table t_ids (k text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}';

insert into t_ids select 'ws', workspace_id from public.workspace_members limit 1;
insert into t_ids values ('grp', '11111111-2222-4333-8444-555555555555');
insert into public.students (workspace_id, first_name, last_name, phone, default_price_cents, billing_mode)
values ((select id from t_ids where k = 'ws'), 'Grupo', 'Uno', '+34611111001', 1500, 'per_lesson');
insert into t_ids select 'stu', id from public.students where phone = '+34611111001';

insert into public.recurrence_rules (workspace_id, student_id, weekdays, local_time, duration_min, price_cents, starts_on, until, group_id)
values ((select id from t_ids where k='ws'), (select id from t_ids where k='stu'), array[3]::smallint[], '12:00', 60, 1500,
        '2027-05-05', '2027-05-26', (select id from t_ids where k='grp'));
insert into t_ids select 'rule', id from public.recurrence_rules where student_id = (select id from t_ids where k='stu');

select is(public.generate_series_lessons((select id from t_ids where k='rule'), '2027-06-30'), 4, '4 miércoles de mayo');
select is(
  (select count(*)::int from public.lessons where series_id = (select id from t_ids where k='rule') and group_id = (select id from t_ids where k='grp')),
  4, 'las clases de la serie heredan el grupo');

-- Cambiar desde la tercera clase: la serie nueva sigue en el grupo.
select isnt(
  public.split_series(
    (select id from public.lessons where series_id = (select id from t_ids where k='rule') order by starts_at offset 2 limit 1),
    array[4]::smallint[], '13:00', 60, 1500, 'Grupo', null, '2027-06-30'),
  null, 'split_series crea la serie nueva');
select is(
  (select group_id from public.recurrence_rules where student_id = (select id from t_ids where k='stu') and id <> (select id from t_ids where k='rule')),
  (select id from t_ids where k='grp'), 'la serie nueva conserva el grupo');

select * from finish();
rollback;
