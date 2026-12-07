-- Provicom Stage 4A: private academic data foundation.
-- Apply through Supabase SQL Editor or Supabase CLI after reviewing this migration.
-- This migration creates schema and RLS; it does not import or expose real student data.

create extension if not exists pgcrypto;

create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  starts_on date,
  ends_on date,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  constraint semesters_date_order check (starts_on is null or ends_on is null or starts_on <= ends_on)
);

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  semester_id uuid not null references public.semesters(id) on delete restrict,
  code text not null,
  name text not null,
  created_at timestamptz not null default now(),
  unique (semester_id, code),
  unique (id, semester_id)
);

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  student_number text not null unique,
  full_name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_number_nonempty check (length(trim(student_number)) > 0),
  constraint students_name_nonempty check (length(trim(full_name)) > 0)
);

-- A profile is provisioned by a trusted administrator, never self-assigned by a browser client.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'assistant', 'lecturer', 'admin')),
  student_id uuid unique references public.students(id) on delete restrict,
  display_name text,
  created_at timestamptz not null default now(),
  constraint profile_student_mapping check (
    (role = 'student' and student_id is not null) or
    (role <> 'student' and student_id is null)
  )
);

create table if not exists public.class_staff (
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  assignment_role text not null check (assignment_role in ('assistant', 'lecturer')),
  created_at timestamptz not null default now(),
  primary key (class_id, user_id)
);

create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (class_id, student_id)
);

create table if not exists public.assessments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  code text not null,
  name text not null,
  max_score numeric(6,2) not null default 100,
  weight numeric(6,3) not null default 1,
  created_at timestamptz not null default now(),
  unique (class_id, code),
  unique (id, class_id),
  constraint assessment_max_score_positive check (max_score > 0),
  constraint assessment_weight_nonnegative check (weight >= 0)
);

create table if not exists public.grades (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete restrict,
  assessment_id uuid not null,
  score numeric(6,2) not null,
  source text not null default 'spreadsheet' check (source in ('spreadsheet', 'manual')),
  source_row_key text,
  updated_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, assessment_id),
  foreign key (class_id, student_id) references public.enrollments(class_id, student_id) on delete cascade,
  foreign key (assessment_id, class_id) references public.assessments(id, class_id) on delete cascade,
  constraint grade_score_nonnegative check (score >= 0)
);

-- Append-only audit history for grade changes; browser roles have no read/write policy.
create table if not exists public.grade_audit_log (
  id uuid primary key default gen_random_uuid(),
  grade_id uuid,
  class_id uuid not null references public.classes(id) on delete restrict,
  student_id uuid not null references public.students(id) on delete restrict,
  assessment_id uuid not null references public.assessments(id) on delete restrict,
  old_score numeric(6,2),
  new_score numeric(6,2),
  operation text not null check (operation in ('INSERT', 'UPDATE', 'DELETE')),
  changed_by uuid references public.profiles(user_id) on delete set null,
  changed_at timestamptz not null default now()
);

create table if not exists public.import_batches (
  id uuid primary key default gen_random_uuid(),
  source_name text not null default 'google_sheets',
  source_spreadsheet_id text,
  source_sheet_name text,
  status text not null default 'received'
    check (status in ('received', 'validated', 'applied', 'rejected')),
  row_count integer not null default 0 check (row_count >= 0),
  error_count integer not null default 0 check (error_count >= 0),
  created_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists enrollments_student_id_idx on public.enrollments(student_id);
create index if not exists enrollments_class_id_idx on public.enrollments(class_id);
create index if not exists class_staff_user_id_idx on public.class_staff(user_id);
create index if not exists assessments_class_id_idx on public.assessments(class_id);
create index if not exists grades_assessment_id_idx on public.grades(assessment_id);
create index if not exists grades_student_id_idx on public.grades(student_id);
create index if not exists grade_audit_log_class_changed_at_idx on public.grade_audit_log(class_id, changed_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists students_set_updated_at on public.students;
create trigger students_set_updated_at before update on public.students
for each row execute function public.set_updated_at();

drop trigger if exists grades_set_updated_at on public.grades;
create trigger grades_set_updated_at before update on public.grades
for each row execute function public.set_updated_at();

-- Keep privileged helpers outside the exposed public API schema.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.audit_grade_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    insert into public.grade_audit_log (grade_id, class_id, student_id, assessment_id, new_score, operation, changed_by)
    values (new.id, new.class_id, new.student_id, new.assessment_id, new.score, tg_op, auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.grade_audit_log (grade_id, class_id, student_id, assessment_id, old_score, new_score, operation, changed_by)
    values (new.id, new.class_id, new.student_id, new.assessment_id, old.score, new.score, tg_op, auth.uid());
    return new;
  else
    insert into public.grade_audit_log (grade_id, class_id, student_id, assessment_id, old_score, operation, changed_by)
    values (old.id, old.class_id, old.student_id, old.assessment_id, old.score, tg_op, auth.uid());
    return old;
  end if;
end;
$function$;

drop trigger if exists grades_audit_change on public.grades;
create trigger grades_audit_change after insert or update or delete on public.grades
for each row execute function private.audit_grade_change();

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select p.role from public.profiles p where p.user_id = (select auth.uid())
$function$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce(private.current_user_role() = 'admin', false)
$function$;

create or replace function private.can_manage_class(target_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select private.is_admin() or exists (
    select 1
    from public.class_staff cs
    where cs.class_id = target_class_id
      and cs.user_id = (select auth.uid())
  )
$function$;

create or replace function private.is_enrolled_student(target_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.profiles p
    join public.enrollments e on e.student_id = p.student_id
    where p.user_id = (select auth.uid())
      and p.role = 'student'
      and e.class_id = target_class_id
  )
$function$;

-- RLS policies may invoke only the read-only authorization helpers as authenticated.
revoke all on all functions in schema private from public, anon;
grant execute on function private.current_user_role() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.can_manage_class(uuid) to authenticated;
grant execute on function private.is_enrolled_student(uuid) to authenticated;
-- Trigger function is invoked by PostgreSQL triggers, never by API callers.
revoke all on function private.audit_grade_change() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

alter table public.semesters enable row level security;
alter table public.classes enable row level security;
alter table public.students enable row level security;
alter table public.profiles enable row level security;
alter table public.class_staff enable row level security;
alter table public.enrollments enable row level security;
alter table public.assessments enable row level security;
alter table public.grades enable row level security;
alter table public.import_batches enable row level security;
alter table public.grade_audit_log enable row level security;

-- Table privileges are explicit; RLS alone does not grant API access.
-- Remove inherited/default grants first, including non-read privileges for browser roles.
revoke all privileges on all tables in schema public from public, anon, authenticated, service_role;
grant usage on schema public to authenticated, service_role;

-- Signed-in users may read only; RLS policies below restrict rows by role/class/enrollment.
grant select on table
  public.semesters,
  public.classes,
  public.students,
  public.profiles,
  public.class_staff,
  public.enrollments,
  public.assessments,
  public.grades
to authenticated;

-- Trusted server-side code may manage all academic tables; service_role is never shipped to browsers.
grant all privileges on table
  public.semesters,
  public.classes,
  public.students,
  public.profiles,
  public.class_staff,
  public.enrollments,
  public.assessments,
  public.grades,
  public.grade_audit_log,
  public.import_batches
to service_role;

-- Future objects created by postgres in public must also be opt-in, not implicitly exposed.
alter default privileges for role postgres in schema public
  revoke all on tables from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from public, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from public, anon, authenticated, service_role;

-- No anonymous/public policies are created. Unauthenticated requests see no records.
create policy "profiles_read_self_or_admin" on public.profiles
for select to authenticated
using (user_id = (select auth.uid()) or private.is_admin());

create policy "semesters_read_related" on public.semesters
for select to authenticated
using (
  private.is_admin()
  or exists (
    select 1 from public.classes c
    where c.semester_id = semesters.id
      and (private.can_manage_class(c.id) or private.is_enrolled_student(c.id))
  )
);

create policy "classes_read_related" on public.classes
for select to authenticated
using (private.is_admin() or private.can_manage_class(id) or private.is_enrolled_student(id));

create policy "students_read_self_or_assigned_staff" on public.students
for select to authenticated
using (
  private.is_admin()
  or id = (select p.student_id from public.profiles p where p.user_id = (select auth.uid()))
  or exists (
    select 1 from public.enrollments e
    where e.student_id = students.id and private.can_manage_class(e.class_id)
  )
);

create policy "class_staff_read_self_or_admin" on public.class_staff
for select to authenticated
using (user_id = (select auth.uid()) or private.is_admin());

create policy "enrollments_read_self_or_staff" on public.enrollments
for select to authenticated
using (
  private.is_admin()
  or private.can_manage_class(class_id)
  or student_id = (select p.student_id from public.profiles p where p.user_id = (select auth.uid()))
);

create policy "assessments_read_enrolled_or_staff" on public.assessments
for select to authenticated
using (
  private.is_admin()
  or private.can_manage_class(class_id)
  or private.is_enrolled_student(class_id)
);

create policy "grades_read_self_or_staff" on public.grades
for select to authenticated
using (
  private.is_admin()
  or (student_id = (select p.student_id from public.profiles p where p.user_id = (select auth.uid()))
      and private.is_enrolled_student(class_id))
  or private.can_manage_class(class_id)
);

-- Browser clients cannot write academic records. Writes/imports are server-side only.
-- No INSERT/UPDATE/DELETE policies are intentionally defined for academic tables.
-- Provision profiles and class_staff assignments using trusted admin tooling / SQL.
-- A future Edge Function will validate spreadsheet batches and write using a server secret.
