-- 회원가입 · 아이디 찾기 · 비밀번호 찾기 (2026-12-09 추가). 여러 번 실행해도 됩니다.

-- 1) 가입 상태: 학생이 스스로 가입하면 'pending', 마스터가 승인하면 'active'
alter table photo_members add column if not exists status text not null default 'active';
alter table photo_members drop constraint if exists photo_members_status_check;
alter table photo_members add constraint photo_members_status_check check (status in ('active','pending'));
alter table photo_members add column if not exists created_at timestamptz not null default now();

-- 승인된 계정만 역할을 가짐 (승인 대기 계정은 아무 자료도 못 봄)
create or replace function photo_role() returns text language sql stable security definer set search_path = public as
$$ select role from photo_members where user_id = auth.uid() and status = 'active' $$;
create or replace function photo_subject() returns text language sql stable security definer set search_path = public as
$$ select subject from photo_members where user_id = auth.uid() and status = 'active' $$;

-- 2) 연락처와 동의 기록: 선생님에게는 보이지 않게 따로 둠 (본인과 마스터만)
create table if not exists photo_contacts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  consent_at timestamptz, consent_version text, age14 boolean
);
alter table photo_contacts enable row level security;
grant select on photo_contacts to authenticated;
revoke all on photo_contacts from anon;
drop policy if exists c_read on photo_contacts;
create policy c_read on photo_contacts for select using (user_id = auth.uid() or photo_role() = 'master');

-- 3) 인증번호 (Edge Function만 씀. 화면에서는 읽을 수 없음)
create table if not exists photo_codes (
  id bigserial primary key,
  email text not null, purpose text not null,
  code_hash text not null, expires_at timestamptz not null,
  attempts int not null default 0, created_at timestamptz not null default now()
);
create index if not exists photo_codes_email on photo_codes (email, purpose, created_at desc);
create index if not exists photo_contacts_email on photo_contacts (lower(email));
alter table photo_codes enable row level security;
revoke all on photo_codes from anon, authenticated;
