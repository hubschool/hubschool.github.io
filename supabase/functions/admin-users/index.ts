// Supabase Edge Function: admin-users
// 마스터만 호출할 수 있습니다(가입 승인은 같은 학교 교사도 가능). 학생·선생님 계정을 한꺼번에 만들고, 비밀번호를 바꿉니다.
// 이 함수 안에서만 service_role 키(Supabase가 자동으로 넣어 줌)를 씁니다. HTML에는 절대 넣지 않습니다.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DOMAIN = "mathphoto.school"; // index.html의 CONFIG.ID_DOMAIN과 같아야 합니다
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: role } = await asCaller.rpc("photo_role");
  const body = await req.json();
  // 가입 승인은 교사도 할 수 있음 (같은 학교 학생만). 나머지는 마스터만.
  if (!(role === "master" || (role === "teacher" && body.action === "approve"))) return reply({ error: "마스터만 사용할 수 있어요." }, 403);
  const { data: mySchool } = role === "teacher" ? await asCaller.rpc("photo_school") : { data: null };

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  if (body.action === "create") {
    let created = 0; const failed: string[] = [];
    for (const u of body.users ?? []) {
      if (!["student", "teacher", "master"].includes(u.role) || !u.username || (u.password ?? "").length < 6) { failed.push(u.username ?? "?"); continue; }
      const { data, error } = await admin.auth.admin.createUser({ email: `${u.username}@${DOMAIN}`, password: u.password, email_confirm: true, user_metadata: { username: u.username, name: u.name } });
      if (error || !data.user) { failed.push(u.username); continue; }
      const { error: e2 } = await admin.from("photo_members").upsert({ user_id: data.user.id, username: u.username, role: u.role, name: u.name, grade: u.grade ?? null, class_no: u.class_no ?? null, number: u.number ?? null, subject: u.subject ?? null });
      if (e2) { failed.push(u.username); continue; }
      created++;
    }
    return reply({ created, failed });
  }

  if (body.action === "reset") {
    const { data: m } = await admin.from("photo_members").select("user_id").eq("username", body.username).single();
    if (!m) return reply({ error: "그 아이디를 찾지 못했어요." }, 404);
    if ((body.password ?? "").length < 6) return reply({ error: "비밀번호는 6자 이상이어야 해요." }, 400);
    const { error } = await admin.auth.admin.updateUserById(m.user_id, { password: body.password });
    if (error) return reply({ error: error.message }, 500);
    return reply({ ok: true });
  }

  if (body.action === "proof") {
    // 마스터만: 교사가 올린 재직증명서를 10분 동안 볼 수 있는 주소
    const { data: m } = await admin.from("photo_members").select("proof_path").eq("username", body.username).maybeSingle();
    if (!m?.proof_path) return reply({ error: "올린 재직증명서가 없어요." }, 404);
    const { data, error } = await admin.storage.from("proofs").createSignedUrl(m.proof_path, 600);
    if (error || !data) return reply({ error: "재직증명서를 열지 못했어요." }, 500);
    return reply({ url: data.signedUrl });
  }

  if (body.action === "approve") {
    // 승인: status를 active로 / 거절: 계정을 지움 (연락처와 동의 기록도 함께 지워짐)
    const names: string[] = body.usernames ?? [];
    // 교사: 같은 학교의 학생만 / 마스터: 학생과 교사 모두
    let qy = admin.from("photo_members").select("user_id, username, proof_path").in("username", names).eq("status", "pending");
    if (role === "teacher") { if (!mySchool) return reply({ error: "학교 정보가 없는 계정이에요." }, 403); qy = qy.eq("role", "student").eq("school_code", mySchool); }
    const { data: ms } = await qy;
    let done = 0;
    for (const m of ms ?? []) {
      // 재직증명서는 승인·거절하면 바로 지움
      if (m.proof_path) { await admin.storage.from("proofs").remove([m.proof_path]); await admin.from("photo_members").update({ proof_path: null }).eq("user_id", m.user_id); }
      if (body.approve) { const { error } = await admin.from("photo_members").update({ status: "active" }).eq("user_id", m.user_id); if (!error) done++; }
      else { const { error } = await admin.auth.admin.deleteUser(m.user_id); if (!error) done++; }
    }
    return reply({ done });
  }

  return reply({ error: "알 수 없는 요청이에요." }, 400);
});
