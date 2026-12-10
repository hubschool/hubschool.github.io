-- 학교별 운영 (2026-12-10 추가). 여러 번 실행해도 됩니다.
-- 학생·교사가 가입할 때 학교를 고르고, 교사는 "같은 학교 + 자기 교과" 학생 자료만 봅니다.
-- 학생 가입 승인은 같은 학교 교사와 마스터가, 교사 가입 승인은 마스터가 합니다.

alter table photo_members add column if not exists school_code text;   -- 나이스 표준학교코드 (SD_SCHUL_CODE)
alter table photo_members add column if not exists school_name text;
create index if not exists photo_members_school on photo_members(school_code);

create or replace function photo_school() returns text language sql stable security definer set search_path = public as
$$ select school_code from photo_members where user_id = auth.uid() and status = 'active' $$;
grant execute on function photo_school() to authenticated;

-- 어떤 사용자가 내 학교 학생인지 (정책 안에서 씀)
create or replace function photo_same_school(uid uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from photo_members m where m.user_id = uid and m.school_code is not null and m.school_code = photo_school()) $$;
grant execute on function photo_same_school(uuid) to authenticated;

-- members: 자기 행, 마스터는 전체, 교사는 같은 학교 사람만
drop policy if exists m_read on photo_members;
create policy m_read on photo_members for select using (
  user_id = auth.uid() or photo_role() = 'master'
  or (photo_role() = 'teacher' and school_code is not null and school_code = photo_school()));

-- files: 학생은 자기 것, 교사는 같은 학교 + 자기 교과, 마스터는 전체
drop policy if exists f_read on photo_files;
create policy f_read on photo_files for select using (
  owner = auth.uid() or photo_role() = 'master'
  or (photo_role() = 'teacher' and subject = photo_subject() and photo_same_school(owner)));

drop policy if exists s_staff_read on storage.objects;
create policy s_staff_read on storage.objects for select using (
  bucket_id = 'photos' and (photo_role() = 'master' or exists (
    select 1 from photo_files f where f.storage_path = name and photo_role() = 'teacher'
      and f.subject = photo_subject() and photo_same_school(f.owner))));

select 'ok' as result,
  (select count(*) from information_schema.columns where table_name = 'photo_members' and column_name in ('school_code','school_name')) as new_cols;
