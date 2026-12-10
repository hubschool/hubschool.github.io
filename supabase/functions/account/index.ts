// Supabase Edge Function: account (로그인하지 않은 사람이 부름)
// 회원가입(이메일 인증), 아이디 찾기, 비밀번호 찾기(임시 비밀번호를 이메일로 보냄)
//
// 필요한 Secrets (Edge Functions → Secrets)
//   BREVO_API_KEY : Brevo(무료 이메일 발송)에서 만든 API 키
//   MAIL_FROM     : Brevo에서 인증한 보내는 이메일 주소
//   MAIL_FROM_NAME: 보내는 사람 이름 (선택, 기본 "학교 활동 모음집")
//   NEIS_API_KEY  : 나이스 교육정보 개방 포털 인증키 (선택. 없으면 학교 검색 결과가 5개까지만)
//   EMAIL_TEST_MODE: '1' 이면 메일을 보내지 않고 화면에 인증번호를 보여 줌 (시험용, 운영에서는 지우기)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DOMAIN = "mathphoto.school";
const CONSENT_VERSION = "2026-12-10";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"));

class UserError extends Error {}
const fail = (m: string): never => { throw new UserError(m); };

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const emailOf = (e: unknown) => { const s = String(e ?? "").trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 100) fail("이메일 주소를 확인해 주세요."); return s; };
const nameOf = (n: unknown) => { const s = String(n ?? "").trim(); if (!s || s.length > 20) fail("이름을 확인해 주세요."); return s; };
const testMode = () => env("EMAIL_TEST_MODE") === "1";

async function sendMail(to: string, subject: string, html: string) {
  const key = env("BREVO_API_KEY"), from = env("MAIL_FROM");
  if (!key || !from) fail("이메일 보내기가 아직 연결되지 않았어요. 선생님께 알려 주세요.");
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "content-type": "application/json", "api-key": key },
    body: JSON.stringify({ sender: { email: from, name: env("MAIL_FROM_NAME") || "학교 활동 모음집" }, to: [{ email: to }], subject, htmlContent: html }),
  });
  if (!r.ok) { console.error("brevo", r.status, await r.text()); fail("이메일을 보내지 못했어요. 잠시 뒤 다시 해 주세요."); }
}

// 이름 + 이메일이 맞는 계정
async function membersByNameEmail(name: string, email: string) {
  const { data: cs } = await db.from("photo_contacts").select("user_id").eq("email", email);
  if (!cs?.length) return [];
  const { data: ms } = await db.from("photo_members").select("user_id, username, name, status").in("user_id", cs.map((c) => c.user_id)).eq("name", name);
  return ms ?? [];
}

/* ---------- 인증번호 (이메일로) ---------- */
async function sendCode(b: Record<string, unknown>) {
  const purpose = String(b.purpose);
  if (!["signup", "find", "reset"].includes(purpose)) fail("알 수 없는 요청이에요.");
  const email = emailOf(b.email);
  if (purpose !== "signup") {
    const ms = await membersByNameEmail(nameOf(b.name), email);
    if (!ms.length) fail("이름과 이메일이 맞는 계정을 찾지 못했어요.");
  }
  // 너무 자주 보내지 않기: 같은 주소는 1분에 1번, 하루 5번
  const { data: recent } = await db.from("photo_codes").select("created_at").eq("email", email).gte("created_at", new Date(Date.now() - 864e5).toISOString()).order("created_at", { ascending: false });
  if (recent?.length && Date.now() - Date.parse(recent[0].created_at) < 60e3) fail("인증번호는 1분 뒤에 다시 받을 수 있어요.");
  if ((recent?.length ?? 0) >= 5) fail("오늘은 인증번호를 더 받을 수 없어요. 내일 다시 해 주세요.");

  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, "0");
  await db.from("photo_codes").insert({ email, purpose, code_hash: await sha256(`${email}:${purpose}:${code}`), expires_at: new Date(Date.now() + 10 * 60e3).toISOString() });
  if (testMode()) return { ok: true, test: true, code };
  await sendMail(email, "[학교 활동 모음집] 인증번호", `<p>학교 활동 모음집 인증번호입니다.</p><p style="font-size:24px;font-weight:700;letter-spacing:4px">${code}</p><p>10분 안에 화면에 넣어 주세요. 직접 요청하지 않았다면 이 메일은 지워도 됩니다.</p>`);
  return { ok: true };
}
async function checkCode(email: string, purpose: string, code: unknown) {
  const { data } = await db.from("photo_codes").select("*").eq("email", email).eq("purpose", purpose).order("created_at", { ascending: false }).limit(1);
  const row = data?.[0];
  if (!row || Date.parse(row.expires_at) < Date.now()) fail("인증번호가 없거나 시간이 지났어요. 다시 받아 주세요.");
  if (row.attempts >= 5) fail("인증번호를 여러 번 틀렸어요. 다시 받아 주세요.");
  if (row.code_hash !== await sha256(`${email}:${purpose}:${String(code ?? "").trim()}`)) {
    await db.from("photo_codes").update({ attempts: row.attempts + 1 }).eq("id", row.id);
    fail("인증번호가 맞지 않아요.");
  }
  await db.from("photo_codes").delete().eq("email", email).eq("purpose", purpose);
}

/* ---------- 학교 검색 (나이스 학교기본정보) ---------- */
// NEIS_API_KEY Secret이 있으면 넣고, 없으면 나이스 샘플 모드(한 번에 5개까지)로 찾습니다.
/* ---------- 아이디 중복 확인 ---------- */
// 로그인 주소가 아이디@도메인이라 대소문자는 같은 아이디로 봄 (ilike, _ 는 글자 그대로)
async function idTaken(username: string) {
  const { data } = await db.from("photo_members").select("user_id").ilike("username", username.replace(/_/g, "\\_")).limit(1);
  return !!data?.length;
}
async function checkId(b: Record<string, any>) {
  const username = String(b.username ?? "").trim();
  if (!/^[A-Za-z0-9_]{4,20}$/.test(username)) fail("아이디는 영문, 숫자, _ 로 4~20자여야 해요.");
  return { ok: true, available: !(await idTaken(username)) };
}

async function schools(b: Record<string, any>) {
  const q = String(b.q ?? "").trim();
  if (q.length < 2 || q.length > 30) fail("학교 이름을 두 글자 이상 넣어 주세요.");
  const u = new URL("https://open.neis.go.kr/hub/schoolInfo");
  u.searchParams.set("Type", "json"); u.searchParams.set("pIndex", "1");
  u.searchParams.set("pSize", env("NEIS_API_KEY") ? "30" : "5");
  u.searchParams.set("SCHUL_NM", q);
  if (env("NEIS_API_KEY")) u.searchParams.set("KEY", env("NEIS_API_KEY"));
  const r = await fetch(u);
  if (!r.ok) fail("학교를 찾지 못했어요. 잠시 뒤 다시 해 주세요.");
  const j = await r.json();
  const rows = j?.schoolInfo?.[1]?.row ?? [];
  return { ok: true, schools: rows.map((x: any) => ({ code: x.SD_SCHUL_CODE, office: x.ATPT_OFCDC_SC_CODE, name: x.SCHUL_NM, kind: x.SCHUL_KND_SC_NM, region: x.LCTN_SC_NM, addr: x.ORG_RDNMA })) };
}
async function schoolOf(b: Record<string, any>) {
  const code = String(b.school_code ?? "").trim(), name = String(b.school_name ?? "").trim();
  if (!/^\d{7}$/.test(code) || !name || name.length > 40) fail("학교를 검색해서 골라 주세요.");
  return { code, name };
}

/* ---------- 가입 ---------- */
const PROOF_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "application/pdf": "pdf" };
function proofOf(p: any) {
  const type = String(p?.type ?? ""), ext = PROOF_TYPES[type];
  if (!ext) fail("재직증명서는 사진(JPG, PNG 등)이나 PDF로 올려 주세요.");
  let bytes: Uint8Array;
  try { bytes = Uint8Array.from(atob(String(p?.data ?? "")), (ch) => ch.charCodeAt(0)); } catch { fail("재직증명서 파일을 읽지 못했어요."); }
  if (!bytes!.length) fail("재직증명서 파일을 올려 주세요.");
  if (bytes!.length > 5 * 1024 * 1024) fail("재직증명서는 5MB 이하로 올려 주세요.");
  return { type, ext, bytes: bytes! };
}
const SUBJECTS = ["국어", "수학", "영어", "과학", "사회"]; // index.html의 CONFIG.SUBJECTS와 같게
async function signup(b: Record<string, any>) {
  const role = b.role === "teacher" ? "teacher" : "student";
  const username = String(b.username ?? "").trim();
  if (!/^[A-Za-z0-9_]{4,20}$/.test(username)) fail("아이디는 영문, 숫자, _ 로 4~20자여야 해요.");
  const name = nameOf(b.name);
  const school = await schoolOf(b);
  const row: Record<string, unknown> = { username, role, name, status: "pending", school_code: school.code, school_name: school.name };
  if (role === "student") {
    const grade = +b.grade, cls = +b.class_no, num = +b.number;
    if (!(grade >= 1 && grade <= 6 && cls >= 1 && cls <= 30 && num >= 1 && num <= 60)) fail("학년, 반, 번호를 확인해 주세요.");
    Object.assign(row, { grade, class_no: cls, number: num });
  } else {
    if (!SUBJECTS.includes(String(b.subject))) fail("과목을 골라 주세요.");
    row.subject = String(b.subject);
    if (!["contact", "doc"].includes(b.verify)) fail("교사 확인 방법을 골라 주세요.");
    row.verify_method = b.verify;
  }
  const proof = role === "teacher" && b.verify === "doc" ? proofOf(b.proof) : null;
  if (String(b.password ?? "").length < 8) fail("비밀번호는 8자 이상이어야 해요.");
  if (b.consent !== true) fail("개인정보 수집·이용에 동의해야 가입할 수 있어요.");
  if (role === "student" && b.age14 !== true) fail("만 14세 미만은 보호자 동의가 필요해요. 담당 선생님께 문의해 주세요.");
  const email = emailOf(b.email);
  if (await idTaken(username)) fail("이미 쓰고 있는 아이디예요.");
  await checkCode(email, "signup", b.code);

  const { data, error } = await db.auth.admin.createUser({ email: `${username}@${DOMAIN}`, password: String(b.password), email_confirm: true, user_metadata: { username, name } });
  if (error || !data.user) fail(/registered|exists/i.test(error?.message ?? "") ? "이미 쓰고 있는 아이디예요." : "계정을 만들지 못했어요.");
  const uid = data.user!.id;
  const m = await db.from("photo_members").insert({ user_id: uid, ...row });
  const c = m.error ? m : await db.from("photo_contacts").insert({ user_id: uid, email, consent_at: new Date().toISOString(), consent_version: CONSENT_VERSION, age14: role === "teacher" ? true : b.age14 === true });
  if (m.error || c.error) { console.error(m.error ?? c.error); await db.auth.admin.deleteUser(uid); fail("계정을 만들지 못했어요. 다시 해 주세요."); }
  if (proof) {
    const path = `${uid}/proof.${proof.ext}`;
    const up = await db.storage.from("proofs").upload(path, proof.bytes, { contentType: proof.type, upsert: true });
    const u2 = up.error ? up : await db.from("photo_members").update({ proof_path: path }).eq("user_id", uid);
    if (up.error || u2.error) { console.error(up.error ?? u2.error); await db.storage.from("proofs").remove([path]); await db.auth.admin.deleteUser(uid); fail("재직증명서를 올리지 못했어요. 다시 해 주세요."); }
  }
  return { ok: true };
}

/* ---------- 아이디 찾기 / 비밀번호 찾기 ---------- */
async function findId(b: Record<string, any>) {
  const email = emailOf(b.email), name = nameOf(b.name);
  await checkCode(email, "find", b.code);
  const ms = await membersByNameEmail(name, email);
  if (!ms.length) fail("계정을 찾지 못했어요.");
  return { ok: true, ids: ms.map((m) => ({ id: m.username, pending: m.status !== "active" })) };
}
async function resetPw(b: Record<string, any>) {
  const email = emailOf(b.email), name = nameOf(b.name);
  await checkCode(email, "reset", b.code);
  const ms = await membersByNameEmail(name, email);
  if (!ms.length) fail("계정을 찾지 못했어요.");
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const lines: string[] = [];
  for (const m of ms) {
    const temp = [...crypto.getRandomValues(new Uint32Array(10))].map((n) => abc[n % abc.length]).join("");
    const { error } = await db.auth.admin.updateUserById(m.user_id, { password: temp });
    if (!error) lines.push(`아이디: <b>${m.username}</b> / 임시 비밀번호: <b style="font-size:18px">${temp}</b>`);
  }
  if (!lines.length) fail("비밀번호를 바꾸지 못했어요.");
  if (testMode()) return { ok: true, test: true, html: lines.join("<br>") };
  await sendMail(email, "[학교 활동 모음집] 임시 비밀번호",
    `<p>${name} 님의 임시 비밀번호입니다.</p><p>${lines.join("<br>")}</p><p>로그인한 뒤 오른쪽 위 <b>비밀번호 변경</b>에서 꼭 새 비밀번호로 바꿔 주세요.</p>`);
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json();
    const fn = ({ code: sendCode, signup, findId, reset: resetPw, schools, checkId } as Record<string, (b: any) => Promise<unknown>>)[b.action];
    if (!fn) return reply({ error: "알 수 없는 요청이에요." });
    return reply(await fn(b));
  } catch (e) {
    if (e instanceof UserError) return reply({ error: e.message });
    console.error(e);
    return reply({ error: "잠시 문제가 생겼어요. 다시 해 주세요." }, 500);
  }
});
