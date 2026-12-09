-- 테스트 계정에 역할 주기
-- 먼저 사이트 로그인 화면의 "처음 설정: 계정 만들기"로 아래 아이디들을 만든 뒤 실행하세요.
-- (로그인 이메일은 내부적으로 아이디@mathphoto.school 형식)
insert into photo_members (user_id, username, role, name, grade, class_no, number, subject)
select u.id, v.username, v.role, v.name, v.grade, v.class_no, v.number, v.subject
from (values
  ('20315',  'student', '테스트학생1', 2, 3, 15, null),
  ('20407',  'student', '테스트학생2', 2, 4, 7,  null),
  ('10302',  'student', '테스트학생3', 1, 3, 2,  null),
  ('math',   'teacher', '수학 선생님', null, null, null, '수학'),
  ('sci',    'teacher', '과학 선생님', null, null, null, '과학'),
  ('master', 'master',  '마스터',      null, null, null, null)
) as v(username, role, name, grade, class_no, number, subject)
join auth.users u on u.email = v.username || '@mathphoto.school'
on conflict (user_id) do update set username = excluded.username, role = excluded.role, name = excluded.name,
  grade = excluded.grade, class_no = excluded.class_no, number = excluded.number, subject = excluded.subject;

-- 24차시 프린트 예시 (정답은 차시 관리 화면에서 넣으세요)
insert into photo_lessons (subject, no, unit, title, problems)
select '수학', 24, '자료의 정리와 해석', '직무 수학 · 표와 그래프의 해석', '[
 {"q":"태풍의 강도 분류 표를 보고, 최대 풍속에 따른 태풍의 강도와 그로 인한 현상을 말해 보자.","answer":""},
 {"q":"체감 온도 산출표에서 기온과 풍속에 따른 체감 온도를 구하고 비교하시오.","answer":""},
 {"q":"패키지 확정 명단과 이벤트 안내문을 보고, 이벤트에 추천할 고객의 이름을 쓰시오.","answer":""},
 {"q":"과세 표준 금액에 따른 종합 소득세 세율과 산출 세액을 구하시오.","answer":""},
 {"q":"초중고 학생 수의 변화 그래프에서 세로축 눈금 한 칸이 나타내는 학생 수를 구하고, 알 수 있는 내용을 설명하시오.","answer":""},
 {"q":"두 배구단의 버즈량 원그래프에서 매스 미디어와 소셜 미디어 버즈량의 비율을 비교하여 설명하시오.","answer":""},
 {"q":"팀별 직원 수 그림그래프에서 인사 팀의 직원 수와, 기획 팀에 대한 재무 팀 직원 수의 비율을 구하시오.","answer":""},
 {"q":"제품별 열량과 지방 함량 산점도에서 A 제품의 값을 말하고, 두 양의 상관관계를 말하시오.","answer":""}
]'::jsonb
where not exists (select 1 from photo_lessons where subject = '수학' and no = 24);
