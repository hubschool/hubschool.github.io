-- 첫 마스터 계정 등록
-- 1) Supabase 대시보드 Authentication → Users → Add user 에서
--    이메일: master@mathphoto.school  (로그인 아이디는 master)
--    비밀번호: 직접 정한 비밀번호, Auto Confirm User 켜기
-- 2) 아래를 실행합니다.
insert into photo_members (user_id, username, role, name)
select id, 'master', 'master', '마스터' from auth.users where email = 'master@mathphoto.school'
on conflict (user_id) do update set role = 'master';
