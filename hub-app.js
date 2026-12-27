/* 2026-12-26 📲 앱·위젯: 안드로이드 앱 내려받기, 홈 화면 위젯 연결, 컴퓨터 작은 창. hub-room.js 다음에 불러옴(같은 이름 공간을 씀).
   위젯은 account 함수 widgetLink로 만든 '연결 열쇠'로 시간표·급식·학사일정과 학생의 안 낸 활동(td)만 받음. 위젯에 직접 적는 할 일은 휴대폰에만 있고 서버에 없음(열쇠 원문은 DB에 없음, 표 photo_widget_links).
   앱 코드: project-files photo-site/patches/app-1226/android. 앱을 새로 올리면 AP_VER를 함께 올리기 */
const AP_VER = '1.0', AP_PKG = 'io.github.hubschool.app', AP_APK = 'app/hubschool.apk?v=' + AP_VER;
const apS = () => S.app ||= { links: null, view: {}, tt: null };
const AP_OS = /Android/i.test(navigator.userAgent) ? 'and' : /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'ios' : 'pc';
// 앱(TWA)으로 열면 첫 주소의 referrer가 앱 이름. 새로고침해도 알 수 있게 이 창에만 기억
try { if (document.referrer.startsWith('android-app://' + AP_PKG)) sessionStorage.setItem('photo-site.inApp', '1'); } catch { }
const apIn = () => { try { return sessionStorage.getItem('photo-site.inApp') === '1'; } catch { return false; } };
const apAlone = () => apIn() || matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;

/* ---------- 서버(테스트 모드는 흉내) ---------- */
const apCall = b => CONFIG.MODE === 'supabase' ? Store.account(b) : apTest(b);
const AP_T = []; // 테스트 모드의 연결 목록
async function apTest(b) {
  if (b.action === 'widgetLink') { AP_T.unshift({ id: uid(), device: b.device, created_at: new Date().toISOString(), used_at: null }); return { ok: true, token: 'T'.repeat(43) }; }
  if (b.action === 'widgetList') { if (b.off) AP_T.splice(AP_T.findIndex(x => x.id === b.off), 1); return { ok: true, list: [...AP_T] }; }
  const t = nzToday(), wk = nzAdd(t, -((nzDate(t).getUTCDay() + 6) % 7)), r = testNeis({ what: ['meal', 'time', 'sched'], from: wk, to: nzAdd(wk, 13), school_code: '1' }), days = {}, D = d => days[d] ||= {};
  r.meal.forEach(x => (D(x.date).m ||= []).push([x.kind, x.dishes.map(y => y.name), x.cal])); if (S.user.role === 'student' || b.cfg?.m) r.time.forEach(x => (D(x.date).t ||= []).push([x.period, x.subject, b.cfg?.m === 'me' ? '3-2' : '']));
  return { ok: true, school: '시험고등학교', who: S.user.role === 'student' ? '3학년 15반' : b.cfg?.m === 'me' ? b.cfg.t + ' 선생님' : b.cfg?.m ? `${b.cfg.g}학년 ${b.cfg.c}반` : '', tt: S.user.role === 'student' || !!b.cfg?.m, days, td: S.user.role === 'student' ? openTasksForMe().map(x => [(x.due || '').replace(/-/g, ''), x.title, x.subject]) : [], ev: r.sched.filter(x => x.date >= t && !/토요/.test(x.name)).map(x => [x.date, x.date, x.name, x.off ? 1 : 0]) };
}

/* ---------- 무엇을 보일지(선생님·마스터) ---------- */
const apKey = () => 'photo-site.apCfg.' + (S.user.id || '');
function apCfg() {
  if (S.user.role === 'student') return {};
  let c = {}; try { c = JSON.parse(LS.get(apKey()) || '{}') || {}; } catch { }
  const names = apS().tt || [];
  if (!c.m) { const me = names.includes(S.user.name) ? S.user.name : LS.get('photo-site.txMe.' + S.user.id); c = names.includes(me) ? { m: 'me', t: me } : { m: 'cls' }; }
  if (c.m === 'cls') { const g = nzGC() || {}; c = { m: 'cls', g: c.g || +g.grade || 1, c: c.c || String(g.cls || 1) }; }
  if (S.user.role === 'master') c.sc = nzSchool()?.code;
  return c;
}
const apReady = c => c.m !== 'me' || !!c.t;
async function apLoad() {
  const z = apS(); if (z.busy) return; z.busy = true; const u = S.user.id;
  if (S.user.role === 'teacher' || S.user.role === 'master') { if (!z.tt) { const T = nzToday(), term = txTerm(T); try { const sc = nzSchool();
    if (CONFIG.MODE !== 'supabase') z.tt = ['정광재', '김국어']; else { const { data } = await Store.client().from('photo_teacher_tt').select('data').eq('school_code', sc?.code || '').eq('term', term).maybeSingle(); z.tt = (data?.data?.t || []).map(x => x[0]); } } catch { z.tt = []; } } }
  else z.tt = [];
  await Promise.all([apView(), apLinks()]); z.busy = false; z.ready = 1; if (S.user?.id === u && S.tab === 'app') render();
}
async function apView(force) { const z = apS(), c = apCfg(), k = JSON.stringify(c), v = z.view[k]; if (!apReady(c) || (v && !force && !v.err && Date.now() - v.at < 18e5)) return v; try { return z.view[k] = { d: await apCall({ action: 'widgetView', cfg: c }), at: Date.now() }; } catch (e) { return z.view[k] = { err: e.message || '자료를 받지 못했어요.', at: Date.now() }; } }
async function apLinks(off) { const z = apS(); try { z.links = (await apCall({ action: 'widgetList', off })).list; } catch (e) { z.links ||= []; z.lerr = e.message; } }

/* ---------- 위젯 모습(미리보기와 작은 창). 앱의 Hub.java와 같은 규칙: 시간표는 오후 5시부터 다음 날, 급식은 지나지 않은 다음 끼니 ---------- */
const apNow = () => { const n = new Date(Date.now() + 9 * 3600e3); return { d: nzStr(n), h: n.getUTCHours() }; };
const apName = (d, t) => d === t ? '오늘' : d === nzAdd(t, 1) ? '내일' : nzShort(d);
function apPick(D, { d: t, h }) {
  let x = h >= 17 ? nzAdd(t, 1) : t; while (nzDate(x).getUTCDay() % 6 === 0 && !D.days[x]?.t) x = nzAdd(x, 1);
  let m = null; for (let i = 0; i < 14 && !m; i++) { const d = nzAdd(t, i); m = (D.days[d]?.m || []).filter(a => i || h < (/조식/.test(a[0]) ? 9 : /석식/.test(a[0]) ? 19 : 14)).map(a => ({ d, k: a[0], L: a[1], cal: a[2] }))[0]; }
  return { x, day: D.days[x] || {}, m, ev: D.ev.filter(e => e[1] >= t) };
}
const apRow = (k, v, x) => `<div class="apr">${k ? `<b>${esc(k)}</b>` : ''}<span>${esc(v)}</span>${x ? `<i>${esc(x)}</i>` : ''}</div>`;
function apWidget(D) {
  const n = apNow(), p = apPick(D, n), left = e => { const k = Math.round((nzDate(e[0]) - nzDate(n.d)) / 864e5); return k <= 0 ? '오늘' : 'D-' + k; };
  return `<div class="apw"><h4>🏫 ${nzLabel(n.d)}${D.who ? ' · ' + esc(D.who) : ''}</h4><div class="apc"><section><h5>⏰ ${apName(p.x, n.d)} 시간표</h5>${p.day.t?.length ? p.day.t.map(a => apRow(a[0], a[1], a[2])).join('') : apRow('', !D.tt ? '시간표를 고르지 않았어요' : p.day.o || '수업이 없어요')}</section>
   <section><h5>🍚 ${p.m ? apName(p.m.d, n.d) + ' ' + esc(p.m.k) : '급식'}</h5>${p.m ? p.m.L.map(v => apRow('', v)).join('') : apRow('', '급식 정보가 없어요')}</section></div>
   ${(D.td || []).length ? `<h5 class="apl">📌 안 낸 활동 ${D.td.length}</h5>${D.td.slice(0, 3).map(t => apRow('', t[1], !t[0] ? '' : t[0] < n.d ? '마감 지남' : t[0] === n.d ? '오늘까지' : left(t))).join('')}` : ''}<h5 class="apl">📅 학사일정</h5>${p.ev.slice(0, 3).map(e => apRow(nzShort(e[0]), e[2] + (e[1] > e[0] ? ` (~${+e[1].slice(4, 6)}/${+e[1].slice(6)})` : ''), left(e))).join('') || apRow('', '다가오는 일정이 없어요')}</div>`;
}
const AP_CSS = `.apw{background:#fff;color:#1B1F24;border-radius:22px;padding:14px 16px;font-size:14px;line-height:1.5;box-sizing:border-box}.apw h4{margin:0 0 6px;font-size:15px}.apw h5{margin:4px 0;font-size:12.5px;color:#5B6472}.apw .apl{border-top:1px solid #E3EAF3;margin-top:8px;padding-top:8px}.apc{display:grid;grid-template-columns:1fr 1fr;gap:12px}.apc section{min-width:0}.apr{display:flex;gap:7px;padding:1px 0}.apr b{color:#2466C2;flex:none}.apr span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.apr i{font-style:normal;font-size:12px;color:#5B6472;flex:none}`;

/* ---------- 컴퓨터: 다른 창 위에 떠 있는 작은 창 ---------- */
let apPip = null, apPipT = 0;
async function apPipDraw(force) {
  const w = apPip; if (!w || w.closed) { clearInterval(apPipT); apPip = null; return; }
  if (!S.user) return w.close();
  const v = await apView(force); if (w.closed) return; w.document.body.innerHTML = v?.d ? apWidget(v.d) : `<p style="padding:16px">${esc(v?.err || '보여 줄 시간표를 먼저 골라 주세요.')}</p>`;
}
async function apPipOpen() {
  if (apPip && !apPip.closed) return apPip.focus();
  const o = { width: 380, height: 430 };
  try { apPip = window.documentPictureInPicture ? await documentPictureInPicture.requestWindow(o) : window.open('', 'hub_widget', `width=${o.width},height=${o.height}`); } catch { apPip = null; }
  if (!apPip) return toast('작은 창을 열지 못했어요. 브라우저의 팝업 차단을 풀어 주세요.');
  const d = apPip.document; d.title = '오늘의 학교'; d.documentElement.lang = 'ko'; d.head.innerHTML = `<meta charset="utf-8"><title>오늘의 학교</title><style>body{margin:0;background:#fff;font-family:system-ui,'Malgun Gothic',sans-serif;word-break:keep-all}${AP_CSS}</style>`;
  await apPipDraw(); clearInterval(apPipT); apPipT = setInterval(apPipDraw, 60e3);
}
{ const _lo = ACT.logout; ACT.logout = async (...a) => { await _lo(...a); if (!S.user) { S.app = null; try { apPip?.close(); } catch { } } }; }

/* ---------- 화면 ---------- */
const apSteps = L => `<ol class="apst">${L.map(x => `<li>${x}</li>`).join('')}</ol>`;
function apInstall() {
  if (AP_OS === 'and') { if (apIn()) return `<div class="card"><b class="aph">✅ 앱으로 쓰고 있어요</b><span class="muted">홈 화면 위젯이 안 보이면 새 앱을 다시 받아 설치하세요.</span><a class="linkbtn" href="${AP_APK}" download="hubschool.apk">앱 다시 받기 (${AP_VER})</a></div>`;
    return `<div class="card"><b class="aph">1. 앱 내려받기</b><a class="btn primary big apbtn" href="${AP_APK}" download="hubschool.apk">📲 안드로이드 앱 내려받기</a>
     ${apSteps(['<b>내려받기</b>를 누르고, 다 받으면 <b>열기</b>를 눌러요.', "'출처를 알 수 없는 앱'을 막는다고 나오면 <b>설정</b>에서 <b>이 출처 허용</b>을 켜고 뒤로 가요.", '<b>설치</b>를 누르고 <b>열기</b>로 앱을 열어요.'])}
     <details class="nzmore"><summary>설치가 막혀요</summary><div class="muted">갤럭시에서 <b>보안 위험 자동 차단</b>이 켜져 있으면 스토어 밖의 앱을 설치할 수 없어요. 설정 → 보안 및 개인정보 보호 → 보안 위험 자동 차단을 잠깐 끄고 설치한 뒤 <b>다시 켜 주세요</b>. 보호자가 관리하는 휴대폰은 보호자의 허락이 필요할 수 있어요.</div></details></div>`; }
  if (AP_OS === 'ios') return `<div class="card"><b class="aph">1. 아이폰·아이패드에 추가하기</b>${apAlone() ? '<span>✅ 홈 화면에 추가해서 쓰고 있어요.</span>' : apSteps(['<b>사파리</b>로 이 사이트를 열어요.', '아래의 <b>공유</b> 단추(□↑)를 눌러요.', '<b>홈 화면에 추가</b>를 누르면 아이콘이 생겨요.'])}<span class="muted">아이폰의 홈 화면 위젯은 앱스토어에 올린 앱만 넣을 수 있어서 지금은 쓸 수 없어요.</span></div>`;
  return `<div class="card"><b class="aph">1. 컴퓨터에 설치하기</b>${apAlone() ? '<span>✅ 설치한 앱으로 쓰고 있어요.</span>' : S.installEvt ? '<button type="button" class="btn primary big apbtn" data-act="install">💻 컴퓨터에 설치</button>' : '<span>크롬이나 엣지의 <b>주소창 오른쪽 설치 아이콘</b>을 누르면 바탕화면에 아이콘이 생겨요. 이미 설치했으면 아이콘이 보이지 않아요.</span>'}
   <span class="muted">안드로이드 휴대폰 앱은 휴대폰에서 <b>hubschool.github.io</b>에 들어와 이 화면을 열면 받을 수 있어요.</span></div>`;
}
function apPickHTML(c) {
  if (S.user.role === 'student') return ''; const z = apS(), T = z.tt || [], P = (m, t) => `<button type="button" class="pill${(c.m || '') === m ? ' on' : ''}" data-act="apM" data-v="${m}">${t}</button>`, cls = nzState().classes || [];
  const gs = [...new Set(cls.map(x => x.grade))].sort((a, b) => a - b);
  return `<div class="pills" style="margin:0">${T.length ? P('me', '👩‍🏫 내 시간표') : ''}${P('cls', '🏫 반 시간표')}${P('none', '시간표 없이')}</div>
   ${c.m === 'me' ? `<label class="field">시간표에서 내 이름<select data-change="apT"><option value="">골라 주세요</option>${T.map(n => `<option${n === c.t ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
   ${c.m === 'cls' ? `<div class="apgc"><label class="field">학년<select data-change="apG">${(gs.length ? gs : [1, 2, 3]).map(g => `<option value="${g}"${g === +c.g ? ' selected' : ''}>${g}학년</option>`).join('')}</select></label><label class="field">반<select data-change="apC">${(gs.length ? cls.filter(x => x.grade === +c.g).map(x => x.cls) : Array.from({ length: 15 }, (_, i) => String(i + 1))).map(k => `<option value="${esc(k)}"${k === String(c.c) ? ' selected' : ''}>${esc(k)}반</option>`).join('')}</select></label></div>` : ''}`;
}
const apIntent = t => `intent://link?t=${t}#Intent;scheme=hubwidget;package=${AP_PKG};S.browser_fallback_url=${encodeURIComponent(location.origin + '/?go=app&need=1')};end`;
const apDate = s => s ? new Date(s).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) : '';
function apPage() {
  const z = apS(), c = z.ready ? apCfg() : {}, v = z.view[JSON.stringify(c)]; if (!z.ready && !z.busy) setTimeout(apLoad, 0);
  const link = AP_OS === 'and' ? (z.token ? `<a class="btn primary big apbtn" href="${esc(apIntent(z.token))}">🔗 앱에서 위젯 고르기</a><span class="muted">앱이 열리면 넣고 싶은 위젯의 <b>추가</b>를 눌러요. 보일 내용과 글자 크기는 위젯의 <b>⚙ 톱니</b>를 눌러 바꿔요. 앱이 열리지 않으면 위에서 앱을 먼저 설치해 주세요.</span>`
      : `<button type="button" class="btn primary big apbtn" data-act="apLink"${apReady(c) && z.ready ? '' : ' disabled'}>🔗 위젯 연결</button>`)
    : AP_OS === 'pc' ? `<button type="button" class="btn primary big apbtn" data-act="apPip"${v?.d ? '' : ' disabled'}>🪟 작은 창으로 띄우기</button><span class="muted">다른 일을 하는 동안 화면 위에 떠 있어요. 이 사이트 창을 닫으면 함께 닫혀요. 휴대폰 위젯은 안드로이드 휴대폰에서 이 화면을 열어 연결해요.</span>` : '';
  const L = z.links || [];
  return `<section class="app"><h1 style="margin:4px 0">📲 앱·위젯</h1><p class="muted" style="margin:0 0 12px">사이트를 앱처럼 쓰고, 시간표·급식·할 일·학사일정을 바로 봐요.</p>
   ${z.need ? '<div class="card apneed">앱이 아직 없어요. 먼저 아래에서 앱을 내려받아 설치한 뒤 <b>위젯 연결</b>을 다시 눌러 주세요.</div>' : ''}
   <div class="apg">${apInstall()}<div class="card"><b class="aph">2. ${AP_OS === 'and' ? '홈 화면 위젯' : AP_OS === 'pc' ? '작은 창 위젯' : '오늘의 학교'}</b>${apPickHTML(c)}
    <div class="apbg">${v?.d ? apWidget(v.d) : `<div class="apw">${v?.err ? `${esc(v.err)} <button type="button" class="btn sm" data-act="apAgain">다시 받기</button>` : z.ready && !apReady(c) ? '시간표에서 내 이름을 골라 주세요.' : '학교 정보를 받고 있어요…'}</div>`}</div>${link}</div></div>
   ${L.length ? `<div class="card" style="margin-top:14px"><b class="aph">연결한 휴대폰</b>${L.map(x => `<div class="aplk"><span><b>${esc(x.device || '안드로이드 휴대폰')}</b> <span class="muted">${apDate(x.created_at)} 연결${x.used_at ? ` · ${apDate(x.used_at)}에 자료를 받음` : ' · 아직 앱에서 쓰지 않음'}</span></span><button type="button" class="btn sm danger" data-act="apOff" data-id="${esc(x.id)}">끊기</button></div>`).join('')}<span class="muted">휴대폰을 잃어버렸거나 바꿨으면 끊어 주세요. 위젯은 시간표·급식·학사일정${S.user.role === 'student' ? '·안 낸 활동' : ''}만 볼 수 있고, 로그아웃해도 이어져요. 5대까지 연결돼요.</span></div>` : ''}</section>`;
}
const apSet = c => { const { sc, ...o } = c; LS.set(apKey(), JSON.stringify(o)); const z = apS(); z.token = ''; render(); apView().then(() => { if (S.tab === 'app') render(); }); };
Object.assign(ACT, {
  apM: el => apSet(el.dataset.v === 'me' ? { m: 'me', t: (apS().tt || []).includes(S.user.name) ? S.user.name : '' } : { m: el.dataset.v }),
  apAgain: async () => { await apView(true); render(); },
  apLink: async el => { if (el.disabled) return; el.disabled = true; el.textContent = '연결하고 있어요…'; const z = apS();
    try { const m = navigator.userAgent.match(/Android[^;)]*;\s*([^;)]+)/), dev = m && m[1].replace(/\s*Build.*/, '').trim(); z.token = (await apCall({ action: 'widgetLink', cfg: apCfg(), device: dev && dev.length > 1 ? dev : '안드로이드 휴대폰' })).token; await apLinks(); render(); if (CONFIG.MODE === 'supabase') location.href = apIntent(z.token); }
    catch (e) { toast(e.message || '연결하지 못했어요.'); render(); } },
  apOff: async el => { if (!armed(el, '한 번 더 누르면 끊어요')) return; await apLinks(el.dataset.id); toast('연결을 끊었어요. 그 휴대폰의 위젯은 더 이상 새 자료를 받지 못해요.'); render(); },
  apPip: () => apPipOpen(),
});
Object.assign(CHANGE, { apT: el => apSet({ m: 'me', t: el.value }), apG: el => apSet({ m: 'cls', g: +el.value, c: '1' }), apC: el => apSet({ ...apCfg(), c: el.value }) });

/* ---------- 앱 전용 화면 (2026-12-26 사용자 요청: 사이트 그대로 말고 앱에 맞는 위치와 크기) ----------
   앱(TWA)이나 홈 화면에 추가한 아이콘으로 열었고 폭이 760 이하일 때만. 브라우저로 연 사이트는 그대로. html에 apm을 붙이고 아래 CSS와 apTop·apHome으로 다시 배치 */
const AP_HERO = { time: '⏰ 시간표', meal: '🍚 급식', event: '📅 학사일정' };
const AP_QUICK = { student: ['files', 'tasks', 'library', 'wrong', 'journal', 'notice', 'room', 'after'], teacher: ['list', 'tasks', 'library', 'notice', 'swap', 'record', 'after', 'board'], master: ['accounts', 'notice', 'swap', 'record', 'library', 'board', 'after', 'vault'] };
const apOn = () => innerWidth <= 760 && apAlone();
const apTitle = () => S.myInfo ? '내 정보' : S.tab === 'manual' ? '사용 설명서' : (c => c ? c.short || c.title : '학교 활동 모음집')(HOME_CARDS.find(c => c.tab === S.tab && c.roles.includes(S.user.role)));
const _apTop = topbarHTML;
topbarHTML = function (who) {
  const h = _apTop(who); if (!apOn()) return h; const u = S.user, home = S.tab === 'home' && !S.myInfo;
  const sub = [u.schoolName, u.role === 'student' && u.grade ? `${u.grade}학년 ${u.cls}반` : u.role === 'teacher' ? u.subject : ''].filter(Boolean).join(' · ');
  const name = u.role === 'student' ? S.users.find(x => x.id === u.id)?.name || u.name || userName(u.id) : u.name || '마스터';
  return h.replace(/<button class="brand[\s\S]*?<\/button>/, () => home ? `<div class="apt"><b>${esc(name)}</b><small>${esc(sub)}</small></div>` : `<div class="apt"><b>${esc(apTitle())}</b></div>`)
    .replace('<header class="topbar', `<header class="topbar${home ? ' aphm' : ''}`).replace('👤 내 정보 ▾', '<span aria-hidden="true">👤</span><span class="aphide">내 정보</span>');
};
function apHero() {
  const z = apS(), k = z.hero || 'time', c = z.ready ? apCfg() : {}, v = z.view[JSON.stringify(c)], D = v?.d, n = apNow(); let body;
  if (!z.ready && !z.busy) setTimeout(apLoad, 0);
  if (!D) body = v?.err ? `<p class="muted">${esc(v.err)}</p><button type="button" class="btn sm" data-act="apAgain">다시 받기</button>` : z.ready && !apReady(c) ? '<p class="muted">시간표에서 내 이름을 골라 주세요.</p><button type="button" class="btn sm" data-act="tab" data-v="app">고르기</button>' : '<p class="muted">학교 정보를 받고 있어요…</p>';
  else if (k === 'event') { const E = D.ev.filter(e => e[1] >= n.d).slice(0, 8); body = E.map(e => { const d = Math.round((nzDate(e[0]) - nzDate(n.d)) / 864e5); return `<div class="aprow"><b class="apdt">${nzShort(e[0])}</b><span>${esc(e[2])}${e[1] > e[0] ? `<small> ~${nzShort(e[1])}</small>` : ''}</span><i${d <= 0 ? ' class="on"' : ''}>${d <= 0 ? '오늘' : 'D-' + d}</i></div>`; }).join('') || '<p class="muted">다가오는 일정이 없어요.</p>'; }
  else {
    const p = apPick(D, n), base = k === 'meal' ? p.m?.d || n.d : p.x, d = z.day || base, wk0 = nzAdd(n.d, -((nzDate(n.d).getUTCDay() + 6) % 7)), wk = nzAdd(d, -((nzDate(d).getUTCDay() + 6) % 7)), days = Array.from({ length: 6 }, (_, i) => nzAdd(wk, i)).filter((x, i) => i < 5 || D.days[x]?.t || D.days[x]?.m), day = D.days[d] || {};
    const nav = (to, t, l, on) => `<button type="button" class="apnv" data-act="apDay" data-v="${to}" aria-label="${l}"${on ? '' : ' disabled'}>${t}</button>`;
    const chips = `<div class="apdays">${nav(wk0, '‹', '이번 주', wk > wk0)}${days.map(x => `<button type="button" class="apd${x === d ? ' on' : ''}${x === n.d ? ' now' : ''}" data-act="apDay" data-v="${x}"${x === d ? ' aria-current="date"' : ''}><small>${nzDow(x)}</small>${+x.slice(6)}</button>`).join('')}${nav(nzAdd(wk0, 7), '›', '다음 주', wk === wk0)}</div>`;
    const rows = k === 'time' ? (day.t?.length ? day.t.map(a => `<div class="aprow"><b class="appd">${esc(a[0])}</b><span>${esc(a[1])}</span>${a[2] ? `<i class="on">${esc(a[2])}</i>` : ''}</div>`).join('') : `<p class="muted">${esc(!D.tt ? '보여 줄 시간표를 아직 고르지 않았어요.' : day.o || '수업이 없어요.')}</p>${D.tt ? '' : '<button type="button" class="btn sm" data-act="tab" data-v="app">고르기</button>'}`)
      : (day.m?.length ? day.m.map(m => `<div class="apml"><b>${esc(m[0])}</b><small>${esc(m[2] || '')}</small><p>${m[1].map(x => `<span>${esc(x)}</span>`).join('')}</p></div>`).join('') : `<p class="muted">${esc(day.o || '급식 정보가 없어요.')}</p>`);
    body = chips + rows;
  }
  return `<section class="aphero"><div class="apseg" role="tablist">${Object.entries(AP_HERO).map(([x, t]) => `<button type="button" role="tab" aria-selected="${x === k}" class="${x === k ? 'on' : ''}" data-act="apHero" data-v="${x}">${t}</button>`).join('')}</div><div class="apbody">${body}</div></section>`;
}
const _apHome = homePage;
homePage = function () {
  if (!apOn() || S.user.role === 'office') return _apHome.apply(this, arguments);
  const cs = homeCards().filter(c => !c.locked && c.tab !== 'msg'), q = AP_QUICK[S.user.role] || [], L = [...q.map(t => cs.find(c => c.tab === t)).filter(Boolean), ...cs.filter(c => !q.includes(c.tab))].slice(0, 7);
  const msg = homeCards().find(c => c.tab === 'msg' && !c.locked), todo = [msg, ...cs].filter(c => c && menuNum(c) && c.badge());
  const tile = (act, v, ic, t, n) => `<button type="button" class="apq" data-act="${act}" data-v="${v}"><span class="apqi" aria-hidden="true">${ic}</span>${n ? menuDot(n) : ''}<span>${esc(t)}</span></button>`;
  return `<section class="aphome">${apHero()}<div class="apqs">${L.map(c => tile('tab', c.tab, c.icon, c.short || c.title, menuNum(c))).join('')}${tile('mgOpen', 'all', '☰', '전체 메뉴', 0)}</div>
   ${AP_OS === 'and' && apIn() ? `<div class="aptodo"><a href="intent://todo#Intent;scheme=hubwidget;package=${AP_PKG};end"><span aria-hidden="true">✅</span><span>내 할 일 적고 보기</span><i aria-hidden="true">›</i></a></div>` : ''}
   ${todo.length ? `<div class="aptodo">${todo.map(c => `<button type="button" data-act="tab" data-v="${c.tab}"><span aria-hidden="true">${c.icon}</span><span>${esc(c.badge())}</span><i aria-hidden="true">›</i></button>`).join('')}</div>` : ''}${newsHTML()}</section>`;
};
Object.assign(ACT, { apHero: el => { const z = apS(); z.hero = el.dataset.v; z.day = ''; render(); }, apDay: el => { apS().day = el.dataset.v; render(); } });
let apKeep = true;
{ const _r = render, tc = document.querySelector('meta[name=theme-color]'), tc0 = tc?.content; let last = '';
  render = function () {
    const on = apOn(); document.documentElement.classList.toggle('apm', on); if (tc) tc.content = on ? '#FFFFFF' : tc0;
    const r = _r.apply(this, arguments); if (!on) return r;
    if (S.user && S.tab !== 'home') { const h = document.querySelector('#app .wrap h1'), t = apTitle(); if (h && h.textContent.replace(/[^가-힣A-Za-z0-9·]/g, '') === t.replace(/[^가-힣A-Za-z0-9·]/g, '')) h.classList.add('aphide'); } // 위 제목과 같은 큰 제목은 숨김
    if (!S.user) { const k = document.querySelector('.login [name=keep]'); if (k) { k.checked = apKeep; k.onchange = () => { apKeep = k.checked; }; } } else apKeep = true; // 앱은 내 휴대폰이라 로그인 유지를 켜 둠
    const now = (S.user ? S.tab : 'login') + (S.myInfo ? 'i' : ''); if (now !== last) { last = now; const w = document.querySelector('#app .wrap'); if (w) { w.classList.add('apin'); if (S.tab === 'home') { const z = apS(); if (z.gone) { z.day = ''; } z.gone = 0; } else if (S.user) apS().gone = 1; } } return r;
  };
  let was = apOn(); addEventListener('resize', () => { if (apOn() !== was) { was = apOn(); render(); } });
  // 앱을 다시 열었을 때 오래된 시간표·급식이면 새로 받음
  document.addEventListener('visibilitychange', async () => { if (document.hidden || !apOn() || !S.user || S.tab !== 'home' || !S.app?.ready) return; const v = apS().view[JSON.stringify(apCfg())]; if (v && Date.now() - v.at < 18e5) return; apS().day = ''; await apView(); if (S.user && S.tab === 'home') render(); }); }
document.head.insertAdjacentHTML('beforeend', `<style>
.aphide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.apm,.apm body{background:#F4F7FC;-webkit-tap-highlight-color:transparent}.apm button,.apm .tabs{-webkit-user-select:none;user-select:none}
.apm .topbar{padding:max(4px,env(safe-area-inset-top)) 6px 0!important;gap:0 4px;background:#fff;border:0;box-shadow:0 1px 0 #E6EBF3;flex-wrap:wrap;min-height:52px;align-items:center}
.apm .topbar .backbtn{border:0;background:none;width:44px;height:44px;padding:0;font-size:22px;box-shadow:none}.apm .aphm .backbtn{display:none}.apm .aphm{padding-left:18px!important}
.apt{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;min-height:48px}.apt b{font-size:19px;line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.apt small{font-size:12.5px;color:var(--mute);line-height:1.3;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.apm .topbar .who{margin:0;flex:none}.apm .mgme{position:relative;border:0;background:#EEF3FB;width:40px;height:40px;border-radius:50%;padding:0;font-size:19px;justify-content:center;display:inline-flex;align-items:center;margin-right:8px}
.apm .topbar .mgsub{border:0;padding:0 6px;gap:0;margin:0 -6px;height:42px}.apm .topbar .mgsub .tab{height:42px;border:0;border-radius:0;background:none;padding:0 12px;font-size:15px;color:var(--mute);box-shadow:none}.apm .topbar .mgsub .tab>span{display:none}.apm .topbar .mgsub .tab.on{color:var(--blue);font-weight:700;box-shadow:inset 0 -3px var(--blue)}
.apm .topbar .tabs{border-top:1px solid #E6EBF3;box-shadow:none;background:#fff;padding:4px 4px calc(4px + env(safe-area-inset-bottom))}.apm .topbar .tabs .tab{border:0!important;background:none!important;box-shadow:none!important;height:52px;color:#7A8597;font-size:11.5px;padding:0}.apm .topbar .tabs .tab .ti{font-size:22px;filter:grayscale(1);opacity:.65}.apm .topbar .tabs .tab.on,.apm .topbar .tabs .tab.open{color:var(--blue);font-weight:700}.apm .topbar .tabs .tab.on .ti,.apm .topbar .tabs .tab.open .ti{filter:none;opacity:1}
.apm .wrap{padding:12px 12px 96px!important}.apm .wrap h1{font-size:20px!important}.apm .wrap .card{border-radius:16px;border-color:#E6EBF3;box-shadow:none;padding:14px}.apm input,.apm select,.apm textarea{font-size:16px}
.apm .pills{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin-right:-12px;padding-right:12px}.apm .pills>*{flex:none}.apm .wrap .chk{min-height:40px;margin:0}.apm .selfchk{gap:0;align-content:start}.apm .scroll>table.t{min-width:620px}.apm .scroll>table.t th{white-space:nowrap}
.apm #toast{bottom:calc(84px + env(safe-area-inset-bottom))}
.apm .login{padding:0!important;min-height:100dvh;display:block;background:#fff}.apm .login>.card{border:0;border-radius:0;box-shadow:none;max-width:none!important;min-height:100dvh;box-sizing:border-box;padding:max(28px,env(safe-area-inset-top)) 22px 28px}.apm .login label .muted{display:none}
.aphome{display:flex;flex-direction:column;gap:14px}.aphero{background:#fff;border-radius:20px;padding:12px}
.apseg{display:grid;grid-template-columns:repeat(3,1fr);background:#EEF3FB;border-radius:14px;padding:4px}.apseg button{border:0;background:none;min-height:42px;border-radius:11px;font:inherit;font-size:15px;font-weight:600;color:var(--mute)}.apseg .on{background:#fff;color:var(--ink);box-shadow:0 1px 4px #1c3a6b22}
.apbody{padding:10px 4px 2px;min-height:250px}.apdays{display:flex;gap:2px;margin:0 -4px 6px}.apd{flex:1;border:0;background:none;border-radius:14px;min-height:52px;font:inherit;font-size:17px;font-weight:700;color:var(--ink);line-height:1.25;padding:4px 0}.apd small{display:block;font-size:12px;font-weight:500;color:var(--mute)}.apd.now{color:var(--blue)}.apd.on{background:var(--blue);color:#fff}.apd.on small{color:#fff}.apnv{border:0;background:none;width:30px;font-size:24px;color:var(--ink2)}.apnv:disabled{opacity:.25}
.aprow{display:flex;align-items:center;gap:12px;min-height:42px;border-top:1px solid #EFF3F9;font-size:16.5px}.apbody>.aprow:first-child,.apdays+.aprow{border-top:0}.aprow>span{flex:1;min-width:0;overflow-wrap:anywhere}.aprow small{color:var(--mute);font-size:13px}.aprow i{font-style:normal;font-size:13px;color:var(--mute);white-space:nowrap}.aprow i.on{color:var(--blue);font-weight:700;background:var(--blue-bg);border-radius:8px;padding:2px 8px}.appd{width:28px;height:28px;border-radius:9px;background:var(--blue-bg);color:var(--blue);display:grid;place-items:center;font-size:14.5px;flex:none}.apdt{color:var(--blue);font-size:14.5px;min-width:68px}
.apml{padding:6px 2px 10px}.apml b{font-size:16px}.apml small{color:var(--mute);margin-left:8px}.apml p{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 0}.apml p span{background:#F4F7FC;border-radius:12px;padding:8px 12px;font-size:16px}
.apqs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;background:#fff;border-radius:20px;padding:12px 6px}.apq{position:relative;border:0;background:none;font:inherit;font-size:13px;color:var(--ink);display:flex;flex-direction:column;align-items:center;gap:6px;padding:6px 2px;min-height:82px;word-break:keep-all;line-height:1.3}.apqi{width:50px;height:50px;border-radius:17px;background:#EEF3FB;display:grid;place-items:center;font-size:25px}.apq .mgn{position:absolute;top:0;left:calc(50% + 12px)}.apq:active .apqi{background:#DCE7FA}
.aptodo{background:#fff;border-radius:20px;padding:4px 14px}.aptodo button,.aptodo a{text-decoration:none;box-sizing:border-box;display:flex;width:100%;align-items:center;gap:12px;min-height:50px;border:0;border-top:1px solid #EFF3F9;background:none;font:inherit;font-size:16px;color:var(--ink);text-align:left}.aptodo button:first-child,.aptodo a:first-child{border:0}.aptodo button>span:nth-child(2),.aptodo a>span:nth-child(2){flex:1}.aptodo i{font-style:normal;color:var(--mute);font-size:20px}
@media (prefers-reduced-motion:no-preference){.apm .apin{animation:apin .16s ease-out}@keyframes apin{from{opacity:.3;transform:translateY(6px)}}}
</style>`);

/* ---------- 메뉴·홈 카드·설명서 ---------- */
(window.HUBM ||= {}).app = apPage;
HOME_CARDS.push({ tab: 'app', icon: '📲', title: '앱·위젯', short: '앱·위젯', desc: '앱을 내려받고, 시간표·급식·학사일정 위젯을 홈 화면에 넣어요.', roles: ['student', 'teacher', 'master'] });
MENU_G.find(g => g[0] === 'life')[4].push('app');
installHTML = function () { // 홈의 '앱처럼 설치하기' 카드를 앱·위젯 화면으로
  if (!S.user || apAlone() || LS.get('photo-site.noInstall')) return '';
  return `<div class="card install"><span style="font-size:28px" aria-hidden="true">📲</span><span style="flex:1"><b>앱과 위젯이 생겼어요</b><br><span class="muted">${AP_OS === 'and' ? '앱을 받으면 시간표·급식·학사일정을 홈 화면에서 바로 봐요.' : AP_OS === 'ios' ? '홈 화면에 아이콘을 만들어 앱처럼 열어요.' : '바탕화면에 설치하고, 시간표를 작은 창으로 띄워요.'}</span></span><button class="btn primary" data-act="tab" data-v="app">보기</button><button class="btn sm" data-act="noInstall" aria-label="안 보기">✕</button></div>`;
};
// 앱과 위젯이 '?go=…'로 열면 로그인한 뒤 바로 그 화면으로: time·meal·event = 앱 홈의 '오늘' 칸, 그 밖은 메뉴 이름
{ const q = new URLSearchParams(location.search), go0 = q.get('go'); if (go0) { let go = go0; const need = q.has('need'); history.replaceState(null, '', location.pathname); const _r = render; render = function () {
  if (go && S.user) { const g = go; go = ''; if (AP_HERO[g]) { S.tab = 'home'; apS().hero = g; } else if (homeCards().some(c => c.tab === g && !c.locked)) S.tab = g; if (need) apS().need = 1; }
  return _r.apply(this, arguments); }; } }
{ const i = MANUAL.findIndex(m => m.k === 'start'); MANUAL.splice(i + 1, 0, { k: 'app', icon: '📲', t: '앱·위젯', s: [
  { r: 'all', d: '사이트를 앱처럼 쓰고, 시간표·급식·할 일·학사일정을 홈 화면 위젯으로 보는 곳이에요. 메뉴의 **학교생활**(선생님은 **학교 업무**)에 있어요.', h: '안드로이드 휴대폰', l: ['휴대폰으로 사이트에 들어와 **앱·위젯**에서 **안드로이드 앱 내려받기**를 누르고 설치해요.', '**위젯 연결**을 누르고, 이어서 나오는 **앱에서 위젯 고르기**를 누르면 앱이 열려요.', '**오늘의 학교**, **시간표**, **급식**, **오늘 할 일**, **학사일정** 가운데 넣고 싶은 위젯의 **추가**를 눌러요.', '시간표 위젯은 길게 눌러 크게 늘리면 한 주 시간표가 나와요.', '위젯을 누르면 앱이 열리고, 누른 곳에 따라 시간표·급식·학사일정이 바로 보여요.', '**오늘 할 일**을 누르면 목록이 떠요. 거기서 할 일을 적고, 끝내면 네모를 눌러요. 학생은 아직 안 낸 활동도 함께 나와요.', '위젯의 **⚙ 톱니**를 누르면 보일 내용, 글자 크기, 바탕 색을 바꿀 수 있어요. 작은 위젯은 앱의 **위젯 설정**에서 바꿔요.', '적은 할 일은 그 휴대폰에만 저장돼요. 앱을 지우면 함께 지워져요.'], tip: ['위젯은 3시간마다 새로 받아요. 바로 바꾸려면 위젯의 **⟳**를 누르세요.', '시간표는 오후 5시부터 다음 날 것이 나와요.', '갤럭시에서 설치가 막히면 **보안 위험 자동 차단**을 잠깐 끄고 설치한 뒤 다시 켜 주세요.', '휴대폰을 바꾸거나 잃어버리면 **연결한 휴대폰**에서 **끊기**를 누르세요.'] },
  { r: 'staff', h: '선생님 시간표', l: ['**내 시간표**를 누르고 내 이름을 고르면 내 수업이 위젯에 나와요. 학교 관리자가 선생님 시간표를 올려 둔 학교에서만 보여요.', '**반 시간표**를 고르면 그 반의 시간표가 나와요.'] },
  { r: 'all', h: '컴퓨터와 아이폰', l: ['컴퓨터에서는 **작은 창으로 띄우기**를 누르면 다른 창 위에 떠 있는 작은 창이 나와요.', '아이폰은 사파리의 **공유** 단추에서 **홈 화면에 추가**를 누르면 아이콘이 생겨요. 홈 화면 위젯은 아직 쓸 수 없어요.'] }] }); }
document.head.insertAdjacentHTML('beforeend', `<style>${AP_CSS}
.apg{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:14px;align-items:start}.app .card{display:flex;flex-direction:column;gap:12px}.aph{font-size:18px}.apbtn{display:flex;align-items:center;justify-content:center;text-decoration:none;min-height:54px;font-size:17px}.apst{margin:0;padding-left:22px;line-height:1.8}.apbg{background:linear-gradient(135deg,#BFD6FF,#DDEEFF);border-radius:18px;padding:16px}.apgc{display:grid;grid-template-columns:1fr 1fr;gap:10px}.aplk .btn{flex:none;white-space:nowrap}.aplk{display:flex;justify-content:space-between;align-items:center;gap:10px;border-top:1px solid var(--line);padding-top:10px}.apneed{border-color:var(--blue);margin-bottom:14px}
</style>`);
