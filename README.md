# 수학 활동 사진함

학생, 교과 선생님, 마스터가 쓰는 독립 사이트입니다. GitHub Pages(화면)와 Supabase(로그인, 사진 저장, 데이터)로 동작합니다. 다른 사이트와 계정을 공유하지 않습니다.

## 파일
- `index.html`: 사이트 전체
- `config.js`: Supabase 주소와 anon public key. 비워 두면 테스트 모드
- `supabase/schema.sql`: 표, 권한, 사진 저장소 (여러 번 실행해도 됨)
- `supabase/bootstrap_master.sql`: 첫 마스터 계정 등록
- `supabase/seed_test_members.sql`: 시험용 계정 역할과 24차시 예시 (선택)
- `supabase/functions/admin-users`: 마스터가 계정을 만들고 비밀번호를 바꾸는 기능
- `supabase/functions/ai-report`: Claude로 보고서와 풀이 피드백 초안 만들기 (Claude API 키 필요)

## 테스트 모드
`config.js`를 비워 두고 `index.html`을 열면 됩니다. 비밀번호는 모두 1234입니다.
학생 20315, 20407, 10302 · 선생님 math, sci · 마스터 master

## 오픈 순서
1. Supabase 새 프로젝트를 만듭니다.
2. SQL Editor에서 `schema.sql`을 실행합니다.
3. Authentication 설정에서 새 사용자 가입(Allow new users to sign up)을 끕니다. 계정은 마스터만 만듭니다.
4. Authentication → Users → Add user로 `master@mathphoto.school` 계정을 만들고 `bootstrap_master.sql`을 실행합니다.
5. Edge Functions에 `admin-users`를 배포합니다. AI를 쓰려면 `ai-report`도 배포하고 비밀값 `ANTHROPIC_API_KEY`를 넣습니다.
6. `config.js`에 Project URL과 anon public key를 넣습니다.
7. GitHub 새 저장소에 파일을 올리고 Settings → Pages에서 main 브랜치로 공개합니다.
8. 사이트에 master로 로그인해 "계정 관리"에서 학생과 선생님 계정을 한꺼번에 만듭니다.

## 알아 둘 점
- 로그인은 아이디와 비밀번호로 합니다. 내부적으로는 `아이디@mathphoto.school` 형식의 이메일을 쓰지만 메일은 보내지 않습니다.
- 선생님의 "Claude로 보내기"는 고른 학생 자료를 정리 요청 글과 함께 복사하고 claude.ai 새 대화를 엽니다. 선생님 본인의 Claude 계정에서 붙여 넣어 씁니다.
- 남은 점: 학생이 API를 직접 부르면 공개 전 보고서와 "마음의 날씨"를 읽을 수 있습니다. 운영 중 보완이 필요합니다.
