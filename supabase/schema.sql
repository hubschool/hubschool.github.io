-- 수학 활동 사진함: Supabase 설계 (이 사이트 전용 프로젝트)
-- 여러 번 실행해도 됩니다. 먼저 테스트용 프로젝트에서 실행해 보세요.

-- 1) 이 사이트를 쓰는 사람과 역할 (마스터가 만든 계정만 사용)
create table if not exists photo_members (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,              -- 로그인 아이디 (학생은 학번)
  role     text not null check (role in ('student','teacher','master')),
  name     text not null,
  grade    int, class_no int, number int,     -- 학생
  subject  text                               -- 교과 선생님
);

-- 2) 차시 프린트 (마스터가 등록)
create table if not exists photo_lessons (
  id uuid primary key default gen_random_uuid(),
  subject text not null, no int not null, unit text, title text not null,
  problems jsonb not null default '[]'        -- [{ "q": "문제", "answer": "정답" }]
);

-- 3) 학생이 올린 사진과 결과물
create table if not exists photo_files (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  owner_username text, owner_name text,
  subject text not null,
  type text not null check (type in ('inquiry','worksheet','tool')),
  lesson_id uuid references photo_lessons(id) on delete set null,
  name text not null,
  sort_order bigint not null default 0,
  storage_path text not null,
  status text not null default 'none' check (status in ('none','draft','published')),
  report jsonb, feedback jsonb, regions jsonb, student_edit jsonb,
  created_at timestamptz not null default now()
);

-- 0) API 권한 (새 표를 자동으로 공개하지 않는 설정이어도 동작하도록, 로그인한 사용자에게만 허용)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on photo_members, photo_lessons, photo_files to authenticated;
revoke all on photo_members, photo_lessons, photo_files from anon;

-- 역할 확인용 함수
create or replace function photo_role() returns text language sql stable security definer set search_path = public as
$$ select role from photo_members where user_id = auth.uid() $$;
create or replace function photo_subject() returns text language sql stable security definer set search_path = public as
$$ select subject from photo_members where user_id = auth.uid() $$;

alter table photo_members enable row level security;
alter table photo_lessons enable row level security;
alter table photo_files   enable row level security;

-- members: 자기 행은 누구나, 전체는 선생님과 마스터가 읽음. 쓰기는 마스터만.
drop policy if exists m_read on photo_members;
create policy m_read  on photo_members for select using (user_id = auth.uid() or photo_role() in ('teacher','master'));
drop policy if exists m_write on photo_members;
create policy m_write on photo_members for all    using (photo_role() = 'master') with check (photo_role() = 'master');

-- lessons: 등록된 사람은 읽기, 마스터만 쓰기
drop policy if exists l_read on photo_lessons;
create policy l_read  on photo_lessons for select using (photo_role() is not null);
drop policy if exists l_write on photo_lessons;
create policy l_write on photo_lessons for all    using (photo_role() = 'master') with check (photo_role() = 'master');

-- files: 학생은 자기 것, 선생님은 자기 교과, 마스터는 전체
drop policy if exists f_read on photo_files;
create policy f_read on photo_files for select using (
  owner = auth.uid() or photo_role() = 'master' or (photo_role() = 'teacher' and subject = photo_subject()));
drop policy if exists f_insert on photo_files;
create policy f_insert on photo_files for insert with check (owner = auth.uid() and photo_role() = 'student');
drop policy if exists f_update on photo_files;
create policy f_update on photo_files for update using (owner = auth.uid() or photo_role() = 'master');
drop policy if exists f_delete on photo_files;
create policy f_delete on photo_files for delete using (owner = auth.uid() or photo_role() = 'master');
-- 주의: 지금 정책으로는 학생이 API를 직접 부르면 공개 전 보고서와 "마음의 날씨"까지 읽거나
--       자기 행의 status를 바꿀 수 있습니다. 실제 운영 전에 학생용 보기(view)나 함수로 막는 단계를 넣어야 합니다.

-- 4) 사진 저장소 (비공개 버킷, 경로: <user_id>/<file_id>)
insert into storage.buckets (id, name, public) values ('photos','photos', false) on conflict do nothing;
drop policy if exists s_own on storage.objects;
create policy s_own on storage.objects for all
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists s_staff_read on storage.objects;
create policy s_staff_read on storage.objects for select using (
  bucket_id = 'photos' and (photo_role() = 'master' or exists (
    select 1 from photo_files f where f.storage_path = name and photo_role() = 'teacher' and f.subject = photo_subject())));

-- 5) 학생이 공개 상태나 AI 결과물을 직접 바꾸지 못하게 막기
create or replace function photo_files_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(photo_role(), '') <> 'master' then
    if tg_op = 'INSERT' then
      new.status := 'none'; new.report := null; new.feedback := null; new.regions := null;
    else
      new.owner := old.owner; new.status := old.status; new.report := old.report;
      new.feedback := old.feedback; new.regions := old.regions;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists photo_files_guard on photo_files;
create trigger photo_files_guard before insert or update on photo_files for each row execute function photo_files_guard();
grant execute on function photo_role(), photo_subject() to authenticated;
