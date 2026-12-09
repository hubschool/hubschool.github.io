// Supabase Edge Function: ai-report
// 마스터만 호출할 수 있고, Claude API로 사진을 읽어 보고서 또는 문항별 풀이·피드백 초안을 JSON으로 돌려줍니다.
// 비밀값: supabase secrets set ANTHROPIC_API_KEY=...   (키는 이 파일이나 HTML에 넣지 마세요)
// 아직 실제로 배포해 보지 않은 코드입니다.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const MODEL = "claude-opus-5-5";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };

const INQUIRY_PROMPT = `이 사진은 학생이 수학 주제를 탐구해 손으로 작성한 활동지 "OOO로 말해 보아요"입니다.
칸: 준비물, 마음의 날씨, 목표물, 목표물 파헤치기(그림, 내용, 도식, 표, 그래프), 발견한 내용, 내가 느낀 것은.
사진에서 읽은 내용만 근거로 정리하고, 읽을 수 없는 부분은 "[읽기 어려움]"이라고 쓰세요. 중학생이 읽기 쉬운 한국어로 쓰세요.
평면 내용(그래프, 표, 평면도형, 풀이)이면 mode "2D", 입체 내용(전개도, 입체도형, 교구)이면 "3D"로 하세요.
다음 JSON 하나만 출력하세요:
{"title":"","mode":"2D|3D","weather":"","target":"","explore":"","discovery":"","reflection":"","concepts":"","more":"",
 "viz":{"type":"3d","shape":"cube|cuboid|cylinder|cone|sphere|prism|pyramid"} 또는 {"type":"2d","kind":"function","expr":"x^2-2"} 또는 {"type":"2d","kind":"bar","data":"이름:값, 이름:값"}}`;

function worksheetPrompt(lesson: any) {
  const list = (lesson?.problems ?? []).map((p: any, i: number) => `${i + 1}. ${p.q}${p.answer ? `\n   정답: ${p.answer}` : ""}`).join("\n");
  return `이 사진은 학생이 차시 프린트 "${lesson?.title ?? ""}"에 풀이를 적은 것입니다. 문항:\n${list}
문항마다 (1) 단계별 풀이와 (2) 학생 풀이에 대한 문장 피드백을 쓰세요. 점수나 맞음/틀림 표시는 하지 말고, 잘한 점과 다음에 확인할 점을 구체적으로 쓰세요.
다음 JSON 하나만 출력하세요: {"items":[{"solution":"","feedback":""}],"overall":""}  (items는 문항 순서대로 ${lesson?.problems?.length ?? 0}개)`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: role } = await sb.rpc("photo_role");
  if (role !== "master") return new Response(JSON.stringify({ error: "마스터만 사용할 수 있어요." }), { status: 403, headers: cors });

  const { kind, image, mediaType, lesson } = await req.json();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": Deno.env.get("ANTHROPIC_API_KEY")!, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL, max_tokens: 4000,
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
        { type: "text", text: kind === "worksheet" ? worksheetPrompt(lesson) : INQUIRY_PROMPT },
      ] }],
    }),
  });
  if (!res.ok) return new Response(JSON.stringify({ error: await res.text() }), { status: 502, headers: cors });
  const out = await res.json();
  const text = out.content?.find((c: any) => c.type === "text")?.text ?? "{}";
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  return new Response(json, { headers: { ...cors, "content-type": "application/json" } });
});
