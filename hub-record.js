/* 2026-12-25 생활기록부 화면 넓히기. hub-more.js 다음에 불러옴(같은 이름 공간을 씀).
   세특 초안(index.html recordPage) 옆에  1 관찰 메모  2 행동특성·창체  3 제출 전 점검  을 붙임. 2026-12-25 저녁부터 선생님에게 열림. 과목별 세특만 RC_LOCK으로 마스터만(열 때는 false로).
   DB: rec_memos(쓴 사람만, share면 담임도) / rec_areas(담임·동아리 담당) / rec_clubs — migration_record_1225.sql
   기재요령: 글자 수 208쪽, 쓰는 사람 27쪽, 금지 내용 18~19쪽 */
const RA = { hr: ['행동특성 및 종합의견', 900], self: ['자율·자치활동', 1500], career: ['진로활동', 1500], club: ['동아리활동', 1500] };
const RM_TAGS = ['질문함', '발표함', '풀이를 설명함', '친구를 도움', '끝까지 해냄', '다시 시도함', '새로운 방법을 찾음', '맡은 일을 해냄'];
const raS = () => S.rec2 ||= { memos: [], areas: [], clubs: [], err: '' };
const raMaster = () => S.user.role === 'master', raAdmin = () => raMaster() || can('admin');
const raSch = () => raMaster() ? (S.filt.rcSch || schoolOpts()[0]?.[0] || '') : S.user.school;
const raY = () => +(S.filt.rcY || curYear());
const raStuAll = () => (S.users || []).filter(u => u.role === 'student' && u.status !== 'pending' && u.school === raSch()).sort((a, b) => (a.grade - b.grade) || (a.cls - b.cls) || (a.num - b.num));
const raHr = u => { const h = homeroomOf(S.user); return !!h && +u.grade === h.g && +u.cls === h.c; };
const raClubs = y => raS().clubs.filter(c => c.school === raSch() && c.year === y);
const raMyClubs = y => raClubs(y).filter(c => c.teacher === meKey());
// 입학 학년도 2025 이후 = 2022 개정 교육과정 (3학년은 아직 '자율활동'이고 공통과목 합산이 없음)
const raNewCur = (u, y) => y - (+u.grade - (curYear() - y)) + 1 >= 2025;
const raName = (a, u, y) => a === 'self' && u && !raNewCur(u, y) ? '자율활동' : RA[a][0];
const raCanWrite = (u, a, y) => raMaster() || (y === curYear() && (a === 'club' ? raMyClubs(y).some(c => c.members.includes(keyOf(u))) : raHr(u)));
const raAreas = () => raMaster() || can('record') ? Object.keys(RA) : [...(homeroomOf(S.user) ? ['hr', 'self', 'career'] : []), ...(raMyClubs(raY()).length || raAdmin() || homeroomOf(S.user) ? ['club'] : [])];
const raErr = e => new Error(/rec_/.test(e?.message || '') && /exist|find|schema cache/i.test(e.message) ? '생활기록부 새 표가 아직 없어요. 마스터에게 알려 주세요.' : /row-level security/.test(e?.message || '') ? '이 학생의 글을 쓸 권한이 없어요.' : e?.message || String(e));

/* ---------- 저장하는 곳 ---------- */
const raSupa = {
  c: () => Store.client(), async q(p) { const { data, error } = await p; if (error) throw raErr(error); return data; },
  async load() { const c = this.c(), g = (t, ...o) => sbAll((i, j) => o.reduce((q, k) => q.order(k), c.from(t).select('*')).range(i, j)), r = await Promise.all([g('rec_memos', 'on_date', 'id'), g('rec_areas', 'student', 'area', 'year'), g('rec_clubs', 'name', 'id')]);
    for (const x of r) if (x.error) throw raErr(x.error);
    return { memos: r[0].data.map(m => ({ id: m.id, by: m.teacher, byName: m.teacher_name, u: m.student, s: m.subject || '', d: m.on_date, tags: m.tags || [], t: m.body, share: m.share, at: Date.parse(m.created_at) })),
      areas: r[1].data.map(a => ({ u: a.student, a: a.area, y: a.year, t: a.body, byName: a.updated_by_name, at: Date.parse(a.updated_at) })), clubs: r[2].data.map(k => ({ id: k.id, school: k.school_code, year: k.year, name: k.name, teacher: k.teacher || '', members: k.members || [] })) }; },
  memo(m) { const row = { student: m.u, subject: m.s || null, on_date: m.d, tags: m.tags, body: m.t, share: m.share, school_code: m.school, teacher_name: S.user.name || '마스터' }; return this.q(m.id ? this.c().from('rec_memos').update(row).eq('id', m.id) : this.c().from('rec_memos').insert(row)); },
  memoDel(id) { return this.q(this.c().from('rec_memos').delete().eq('id', id)); },
  area(x) { return this.q(this.c().from('rec_areas').upsert({ student: x.u, area: x.a, year: x.y, school_code: x.school, body: x.t, updated_by: S.user.uid, updated_by_name: S.user.name || '마스터', updated_at: new Date().toISOString() }, { onConflict: 'student,area,year' })); },
  club(k) { return this.q(this.c().rpc('rec_club_save', { p_id: k.id || null, p_school: k.school, p_year: k.year, p_name: k.name, p_teacher: k.teacher || null, p_members: k.members })); },
  clubDel(id) { return this.q(this.c().rpc('rec_club_del', { p_id: id })); },
};
const raLocal = {
  put(fn) { const d = LocalStore.data(); d.rec2 ||= { memos: [], areas: [], clubs: [] }; const r = fn(d.rec2); LocalStore.save(d); return r; },
  async load() { const r = LocalStore.data().rec2 || { memos: [], areas: [], clubs: [] }, k = meKey(), by = u => userByKey(u) || {}, m = raMaster(), c = r.clubs.filter(x => m || x.school === S.user.school);
    return { memos: r.memos.filter(x => x.by === k || (x.share && by(x.u).school === S.user.school && raHr(by(x.u)))), clubs: c, areas: r.areas.filter(x => m || (by(x.u).school === S.user.school && (can('record') || raHr(by(x.u)) || (x.a === 'club' && c.some(z => z.teacher === k && z.year === x.y && z.members.includes(x.u)))))) }; },
  async memo(m) { this.put(r => { const o = m.id && r.memos.find(x => x.id === m.id); const row = { u: m.u, s: m.s, d: m.d, tags: m.tags, t: m.t, share: m.share, by: meKey(), byName: S.user.name }; o ? Object.assign(o, row) : r.memos.push({ ...row, id: uid(), at: Date.now() }); }); },
  async memoDel(id) { this.put(r => { r.memos = r.memos.filter(x => x.id !== id); }); },
  async area(x) { if (!raCanWrite(userByKey(x.u), x.a, x.y)) throw new Error('이 학생의 글을 쓸 권한이 없어요.'); this.put(r => { r.areas = r.areas.filter(o => !(o.u === x.u && o.a === x.a && o.y === x.y)); r.areas.push({ u: x.u, a: x.a, y: x.y, t: x.t, byName: S.user.name, at: Date.now() }); }); },
  async club(k) { this.put(r => { const bad = r.clubs.filter(c => c.id !== k.id && c.school === k.school && c.year === k.year).flatMap(c => k.members.filter(u => c.members.includes(u)).map(u => `${userByKey(u)?.name}(${c.name})`)); if (bad.length) throw new Error('이미 다른 동아리에 있어요: ' + bad.join(', ')); const o = r.clubs.find(c => c.id === k.id); o ? Object.assign(o, k) : r.clubs.push({ ...k, id: uid() }); }); },
  async clubDel(id) { this.put(r => { r.clubs = r.clubs.filter(c => c.id !== id); }); },
};
const RB2 = CONFIG.MODE === 'supabase' ? raSupa : raLocal;
{ const _l = loadMore; loadMore = async function (...a) { await _l.apply(this, a); if (!S.user || !['teacher', 'master'].includes(S.user.role) || tabLocked('record')) { S.rec2 = null; S.raText = {}; return; }
  const k = S.user.id + '|' + S.user.school; if (raS().k !== k) { S.rec2 = null; raS().k = k; S.raText = {}; }
  try { Object.assign(raS(), await RB2.load(), { err: '' }); } catch (e) { console.warn('생활기록부', e); raS().err = raErr(e).message; } }; }
const raDo = async (fn, ok) => { try { await fn(); Object.assign(raS(), await RB2.load(), { err: '' }); render(); if (ok) toast(ok); return true; } catch (e) { toast(raErr(e).message); return false; } };

/* ---------- 함께 쓰는 조각 ---------- */
const raPill = (k, v, cur, l) => `<button type="button" class="pill${String(v) === String(cur) ? ' on' : ''}" aria-pressed="${String(v) === String(cur)}" data-act="raSet" data-k="${k}" data-v="${esc(v)}">${esc(l)}</button>`;
const RC_LOCK = true, rcShut = () => RC_LOCK && !raMaster();
const raV = () => { const v = S.filt.rcV || ''; return rcShut() && !v ? 'memo' : v; };
const raTop = () => `<nav class="pills ranav" aria-label="생활기록부">${[['', '📝 과목별 세특'], ['memo', '👀 관찰 메모'], ['area', '🌱 행동특성·창체'], ['check', '🔎 제출 전 점검']].slice(+rcShut()).map(([v, l]) => raPill('rcV', v, raV(), l)).join('')}${rcShut() ? '<button type="button" class="pill" style="opacity:.6" data-act="rcShut">🔒 과목별 세특</button>' : ''}</nav>`;
const raFilt = (L, y = true) => { const g = S.filt.rcG || '', c = S.filt.rcC || '', cl = [...new Set(L.filter(u => !g || String(u.grade) === g).map(u => +u.cls).filter(Boolean))].sort((a, b) => a - b);
  return `<div class="rafl">${raMaster() ? `<label class="field">학교<select data-change="raF" data-k="rcSch">${opts(schoolOpts(), raSch())}</select></label>` : ''}${y ? `<label class="field">학년도<select data-change="raF" data-k="rcY">${opts([0, 1, 2].map(k => curYear() - k).map(v => [String(v), v + '학년도']), String(raY()))}</select></label>` : ''}
   <label class="field">학년<select data-change="raF" data-k="rcG">${opts([['', '모든 학년'], ...[...new Set(L.map(u => +u.grade))].filter(Boolean).sort().map(v => [String(v), v + '학년'])], g)}</select></label><label class="field">반<select data-change="raF" data-k="rcC">${opts([['', '모든 반'], ...cl.map(v => [String(v), v + '반'])], c)}</select></label></div>`; };
const raPick = L => L.filter(u => (!S.filt.rcG || String(u.grade) === S.filt.rcG) && (!S.filt.rcC || String(u.cls) === S.filt.rcC));
const raDay = d => { const x = new Date(d + 'T00:00:00'); return `${x.getMonth() + 1}월 ${x.getDate()}일`; };
const raMemoText = m => [m.tags.join(', '), m.t].filter(Boolean).join('. ');
const raMemosOf = (u, y) => raS().memos.filter(m => m.u === keyOf(u) && acYear(new Date(m.d + 'T12:00:00')) === y).sort((a, b) => b.d < a.d ? -1 : b.d > a.d ? 1 : b.at - a.at);
const raMeta = (t, max) => { const b = neisBytes(t); return `<span class="${b > max ? 'bad' : ''}">${[...t].length}자 · ${b} / ${max}바이트</span>`; };
const raErrBox = () => raS().err ? `<div class="card" style="border-color:#F5C2C0;background:#FFF6F5;margin-bottom:12px">⚠️ ${esc(raS().err)}</div>` : '';
const raMemoCard = (u, y, cls) => { const L = raMemosOf(u, y); return `<div class="ramm"><b>👀 관찰 메모 ${L.length}개</b> <span class="muted">${L.length ? '넣기를 누르면 글 끝에 붙어요. 문장으로 고쳐 쓰세요.' : '아직 없어요. 수업에서 본 모습을 한 줄씩 적어 두면 여기에 나와요.'}</span>${L.map(m => `<div class="rammr"><span><small>${raDay(m.d)}${m.s ? ' · ' + esc(m.s) : ''}${m.by !== meKey() ? ' · ' + esc(m.byName) : ''}</small>${esc(raMemoText(m))}</span><button type="button" class="btn sm" data-act="raPut" data-id="${m.id}" data-v="${cls}">넣기</button></div>`).join('')}</div>`; };

/* ===================================================================
   1) 관찰 메모
   =================================================================== */
const raMemoStu = () => { const L = raStuAll(); if (raMaster() || can('record')) return L; const ok = new Set(); tSubjects(S.user).forEach(s => scOnly(L, s).forEach(u => ok.add(u))); L.forEach(u => { if (raHr(u) || raMyClubs(curYear()).some(c => c.members.includes(keyOf(u)))) ok.add(u); }); return L.filter(u => ok.has(u)); };
function memoPage() {
  const all = raMemoStu(), L = raPick(all), y = curYear(), z = raS(), mine = new Map(); z.memos.filter(m => m.by === meKey() && acYear(new Date(m.d + 'T12:00:00')) === y).forEach(m => mine.set(m.u, (mine.get(m.u) || 0) + 1));
  const sel = all.find(u => keyOf(u) === S.rmSel), ed = z.ed || {}, none = L.filter(u => !mine.get(keyOf(u))), show = S.filt.rmNone ? none : L, too = L.length > 60 && !S.filt.rcC;
  const subs = raMaster() ? CONFIG.SUBJECTS : tSubjects(S.user), form = sel ? `<form class="card raform" data-submit="rmSave"><div class="rah"><b>${esc(userName(sel.id))}</b><button type="button" class="btn sm" data-act="rmSel" data-id="">다른 학생</button></div>
     <div class="pills ratag">${RM_TAGS.map(t => `<label class="pill"><input type="checkbox" name="tags" value="${t}"${(ed.tags || []).includes(t) ? ' checked' : ''}>${t}</label>`).join('')}</div>
     <label class="field">본 모습 한 줄<textarea name="t" id="rmT" rows="2" maxlength="300" placeholder="예: 꼭짓점을 구하는 방법을 두 가지로 설명함">${esc(ed.t || '')}</textarea></label>
     <div class="rafl"><label class="field">날짜<input type="date" name="d" value="${ed.d || today()}" max="${today()}" required></label><label class="field">과목<select name="s">${opts([['', '과목 없음 (학급·생활)'], ...subs.map(s => [s, s])], ed.id ? ed.s : S.rmSubj ?? (raMaster() ? '' : S.user.subject || ''))}</select></label></div>
     <label class="chk"><input type="checkbox" name="share"${ed.share ? ' checked' : ''}> 담임 선생님에게도 보내기 <span class="muted">안 켜면 나만 봐요.</span></label>
     <div class="actions"><button class="btn primary">${ed.id ? '고친 내용 저장' : '메모 남기기'}</button>${ed.id ? '<button type="button" class="btn" data-act="rmNo">그만두기</button>' : ''}</div>
     ${raMemosOf(sel, y).map(m => `<div class="rammr"><span><small>${raDay(m.d)}${m.s ? ' · ' + esc(m.s) : ''}${m.by !== meKey() ? ` · ${esc(String(m.byName || '').replace(/\s*선생님$/, ''))} 선생님이 보냄` : m.share ? ' · 담임에게 보냄' : ''}</small>${esc(raMemoText(m))}</span>${m.by === meKey() ? `<span class="rabt"><button type="button" class="btn sm" data-act="rmEd" data-id="${m.id}">고치기</button><button type="button" class="btn sm danger" data-act="rmDel" data-id="${m.id}">지우기</button></span>` : ''}</div>`).join('')}</form>` : '';
  return `${form}<div class="card">${raFilt(all, false)}<div class="rah"><span class="muted">메모한 학생 ${L.length - none.length} / ${L.length}명</span><label class="chk"><input type="checkbox" data-change="raCk" data-k="rmNone"${S.filt.rmNone ? ' checked' : ''}> 아직 메모 없는 학생만</label></div>
    ${too ? '<div class="empty">학년과 반을 고르면 학생이 나와요.</div>' : `<div class="rastu">${show.map(u => `<button type="button" class="${sel === u ? 'on' : ''}" data-act="rmSel" data-id="${esc(keyOf(u))}"><small>${u.grade}-${u.cls} ${u.num}번</small><b>${esc(u.name)}</b>${mine.get(keyOf(u)) ? `<i>${mine.get(keyOf(u))}</i>` : ''}</button>`).join('') || `<div class="empty">${all.length ? '여기에 해당하는 학생이 없어요.' : '맡은 학생이 없어요.'}</div>`}</div>`}</div>
    <p class="muted">관찰 메모는 글을 쓸 때 보는 내 참고 자료예요. 학생과 학부모에게는 보이지 않아요. 공식 누가기록은 학교가 정한 방법대로 나이스에 남겨 주세요.</p>`;
}
Object.assign(SUBMIT, { rmSave: async form => { const f = new FormData(form), z = raS(), u = userByKey(S.rmSel), m = { id: z.ed?.id, u: S.rmSel, school: u?.school, tags: f.getAll('tags'), t: String(f.get('t') || '').trim(), d: f.get('d'), s: f.get('s') || '', share: !!f.get('share') };
  if (!u) return; if (!m.t && !m.tags.length) return toast('단추를 고르거나 한 줄을 적어 주세요.'); const old = z.ed; z.ed = null; S.rmSubj = m.s; if (!await raDo(() => RB2.memo(m), '👀 메모를 남겼어요.')) { z.ed = { ...old, ...m }; render(); } } });

/* ===================================================================
   2) 행동특성·창체
   =================================================================== */
function areaPage() {
  const A = raAreas(), y = raY(), all = raStuAll(); if (!A.length) return '<div class="card"><div class="empty">담임 선생님이나 동아리 담당 선생님이 쓰는 곳이에요. 담임은 학교 설정에서, 동아리는 학교 관리자가 정해요.</div></div>';
  const a = A.includes(S.filt.raA) ? S.filt.raA : A[0], clubs = raClubs(y), seeAll = raMaster() || can('record'), mc = seeAll || raAdmin() ? clubs : clubs.filter(c => c.teacher === meKey() || all.some(u => raHr(u) && c.members.includes(keyOf(u))));
  const cl = a === 'club' ? mc.find(c => c.id === S.filt.raC) || mc[0] : null, pool = a === 'club' ? (cl ? all.filter(u => cl.members.includes(keyOf(u)) && (seeAll || cl.teacher === meKey() || raHr(u))) : []) : seeAll ? all : all.filter(raHr), L = a === 'club' ? pool : raPick(pool);
  const rec = u => raS().areas.find(r => r.u === keyOf(u) && r.a === a && r.y === y && r.t), sel = L.find(u => u.id === S.rcSel), max = RA[a][1]; let right = '<div class="card"><div class="empty">왼쪽에서 학생을 골라 주세요.</div></div>';
  if (sel) { const r = rec(sel), k = [keyOf(sel), a, y].join('|'), t = S.raText?.[k] ?? r?.t ?? '', w = raCanWrite(sel, a, y), sn = sel.schoolName || schoolNameOf(sel.school) || '';
    right = `<div class="card"><div class="rah"><div><b style="font-size:18px">${esc(userName(sel.id))}</b><div class="muted">${raName(a, sel, y)}${cl ? ' · ' + esc(cl.name) : ''} · ${y}학년도</div></div><span class="muted">${r ? `저장됨 · ${esc(r.byName)} ${fmtDate(r.at)}` : '아직 저장 안 함'}</span></div>${raMemoCard(sel, y, 'ratext')}
     <div class="rcguide">${{ hr: '한 해 동안 지속해서 관찰한 모습을 바탕으로, 학생의 <b>성장과 발전 가능성</b>이 드러나게 써요. 부정적인 모습을 쓸 때는 구체적인 관찰 기록을 남겨 두세요.', self: '활동 이름만 늘어놓지 않고, 학생이 <b>실제로 한 역할과 변화</b>를 써요.', career: '진로 희망과 관련된 <b>학생의 활동과 상담 결과</b>를 써요. 희망 분야는 나이스의 따로 있는 칸에 넣어요.', club: '동아리에서 학생이 <b>실제로 맡은 역할과 활동</b>을 써요. 자율동아리와 대회 결과는 쓰지 않아요.' }[a]}</div>
     <label class="field">${raName(a, sel, y)} <span class="muted" style="font-weight:400">${w ? '선생님이 직접 관찰한 내용으로 써 주세요.' : '보기만 할 수 있어요.'}</span><textarea class="ratext" rows="${a === 'hr' ? 7 : 9}" data-k="${esc(k)}" data-m="${max}" data-sn="${esc(sn)}"${w ? '' : ' readonly'}>${esc(t)}</textarea></label>
     <div class="rcmeta">${raMeta(t, max)}</div><div class="rcwarn">${rcWarnHTML(t, sn)}</div><div class="actions">${w ? `<button type="button" class="btn primary" data-act="raSave" data-id="${esc(sel.id)}" data-v="${a}">저장</button>` : ''}<button type="button" class="btn" data-act="raCopy">📋 복사</button></div></div>`; }
  const done = L.filter(rec).length, ce = a === 'club' ? clubEdit(cl, y) : '';
  return `<div class="card" style="margin-bottom:12px"><div class="pills">${A.map(k => raPill('raA', k, a, RA[k][0])).join('')}</div>${a === 'club' ? `<div class="rafl">${raMaster() ? `<label class="field">학교<select data-change="raF" data-k="rcSch">${opts(schoolOpts(), raSch())}</select></label>` : ''}<label class="field">학년도<select data-change="raF" data-k="rcY">${opts([0, 1, 2].map(k => curYear() - k).map(v => [String(v), v + '학년도']), String(y))}</select></label></div><div class="pills">${mc.map(c => raPill('raC', c.id, cl?.id, c.name)).join('')}${raAdmin() ? '<button type="button" class="pill" data-act="rkNew">＋ 동아리 만들기</button>' : ''}</div>` : raFilt(pool)}</div>${ce}
    ${a === 'club' && !cl ? '<div class="card"><div class="empty">아직 동아리가 없어요. 학교 관리자가 동아리와 담당 선생님을 정해요.</div></div>' : `<div class="row"><aside class="side" style="order:0"><div class="card"><b>저장 ${done} / ${L.length}명</b><div class="list fscroll rclist">${L.map(u => `<button type="button" class="item${sel === u ? ' on' : ''}" data-act="rcSel" data-id="${esc(u.id)}"><b>${esc(userName(u.id))}</b><span class="muted">${rec(u) ? '✔ 저장함' : ''}</span></button>`).join('') || '<div class="empty">학생이 없어요.</div>'}</div></div></aside><div class="main">${right}</div></div>`}`;
}
function clubEdit(cl, y) {
  const z = raS(), k = z.ck, own = cl && cl.teacher === meKey(); if (!k) return cl && (raAdmin() || own) ? `<div class="actions" style="margin:0 0 12px"><button type="button" class="btn sm" data-act="rkEd" data-id="${cl.id}">${raAdmin() ? '동아리 고치기' : '학생 명단 고치기'}</button>${raAdmin() ? `<button type="button" class="btn sm danger" data-act="rkDel" data-id="${cl.id}">동아리 지우기</button>` : ''}</div>` : '';
  const all = raStuAll(), T = (S.users || []).filter(u => u.role === 'teacher' && u.status !== 'pending' && u.school === raSch()), other = new Map(raClubs(y).filter(c => c.id !== k.id).flatMap(c => c.members.map(u => [u, c.name]))), L = raPick(all), inn = all.filter(u => k.members.includes(keyOf(u)));
  return `<div class="card raform" style="margin-bottom:12px"><b>${k.id ? '동아리 고치기' : '새 동아리'}</b>${raAdmin() ? `<div class="rafl"><label class="field">이름<input id="rkN" maxlength="40" value="${esc(k.name)}" data-change="rkF" data-k="name"></label><label class="field">담당 선생님<select data-change="rkF" data-k="teacher">${opts([['', '나중에 정하기'], ...T.map(t => [keyOf(t), t.name])], k.teacher)}</select></label></div>` : ''}
    <div><b>학생 ${k.members.length}명</b> <span class="muted">누르면 빠져요.</span><div class="pills ratag">${inn.map(u => `<button type="button" class="pill on" data-act="rkM" data-id="${esc(keyOf(u))}">${u.grade}-${u.cls} ${esc(u.name)} ✕</button>`).join('') || '<span class="muted">아래에서 학생을 눌러 넣어 주세요.</span>'}</div></div>${raFilt(all, false)}
    ${L.length > 60 ? '<div class="empty">학년과 반을 고르면 학생이 나와요.</div>' : `<div class="rastu">${L.map(u => { const o = other.get(keyOf(u)), on = k.members.includes(keyOf(u)); return `<button type="button" class="${on ? 'on' : ''}" data-act="rkM" data-id="${esc(keyOf(u))}"${o ? ' disabled' : ''}><small>${u.grade}-${u.cls} ${u.num}번</small><b>${esc(u.name)}</b>${o ? `<small>${esc(o)}</small>` : ''}</button>`; }).join('')}</div>`}
    <div class="actions"><button type="button" class="btn primary" data-act="rkSave">저장</button><button type="button" class="btn" data-act="rkNo">그만두기</button></div></div>`;
}

/* ===================================================================
   3) 제출 전 점검: 저장한 글만, 이 브라우저 안에서 계산
   =================================================================== */
const RC_COMMON = /^(공통국어|공통수학|공통영어|통합사회|통합과학|한국사|과학탐구실험)\s*([12ⅠⅡ])?$/;
const RC_BAN2 = [[/(아버지|어머니|부모님?|부친|모친|할아버지|할머니|삼촌|이모|고모)[^.]{0,14}(의사|변호사|교수|대표|사업|회사|공무원|교사|경찰|소방|기업|직업|직장|운영)/, '부모·친척의 직업'], [/사교육|과외/, '사교육'], [/[가-힣]{2,}재단(?![하함한해을])/, '재단명'], [/유튜브|네이버|구글|카카오|인스타그램|넷플릭스|챗GPT|ChatGPT/i, '상호명'], [/(^|\s)(나는|내가|저는|제가|나의|저의)\s/, '1인칭 표현']];
const ckNorm = s => s.replace(/[\s'"‘’“”.,!?·:;()]/g, '');
const ckSents = t => String(t).split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
const ckGram = t => { const n = ckNorm(t), s = new Set(); for (let i = 0; i + 3 <= n.length; i++) s.add(n.slice(i, i + 3)); return s; };
function ckRun(rows, names, extra) { // rows: {id,u,grp,label,t,max,sn,sum}
  const by = new Map(), out = rows.map(r => ({ ...r, is: [] })), dup = [];
  out.forEach(r => new Map(ckSents(r.t).map(s => [ckNorm(s), s])).forEach((s, n) => { if (n.length < 12) return; const k = r.grp + '|' + n; (by.get(k) || by.set(k, { s, grp: r.grp, r: [] }).get(k)).r.push(r); }));
  by.forEach(d => { const n = new Set(d.r.map(r => r.u)).size; if (n > 1) { dup.push({ ...d, n }); d.r.forEach(r => { r.dn = Math.max(r.dn || 0, n); r.dc = (r.dc || 0) + 1; }); } });
  const G = new Map(); out.forEach(r => { if (ckNorm(r.t).length >= 40) (G.get(r.grp) || G.set(r.grp, []).get(r.grp)).push([r, ckGram(r.t)]); });
  G.forEach(L => { if (L.length > 400) { out.big = 1; return; } for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const [a, A] = L[i], [b, B] = L[j]; if (a.u === b.u || Math.min(A.size, B.size) / Math.max(A.size, B.size) < .7) continue; let c = 0; const [x, X] = A.size < B.size ? [A, B] : [B, A]; for (const g of x) if (X.has(g)) c++; const v = c / (A.size + B.size - c); if (v >= .7) for (const [p, q] of [[a, b], [b, a]]) if (v > (p.sim?.v || 0)) p.sim = { v, u: q.u }; } });
  out.forEach(r => { const add = (k, m) => r.is.push([k, m]), b = neisBytes(r.t);
    if (r.dc) add('dup', `같은 문장 ${r.dc}개 (가장 많은 것은 ${r.dn}명)`); if (r.sim) add('dup', `${userByKey(r.sim.u)?.name || '다른 학생'} 글과 ${Math.round(r.sim.v * 100)}% 비슷함`);
    if (b > r.max) add('len', `${b - r.max}바이트 넘침`); if (r.sum > 1500) add('len', `공통과목 1·2 합계 ${r.sum - 1500}바이트 넘침`);
    rcBanned(r.t, r.sn).forEach(h => add('ban', h)); RC_BAN2.forEach(([re, why]) => { const m = r.t.match(re); if (m) add('ban', `'${m[0].trim()}'(${why})`); }); extra.forEach(w => { if (r.t.includes(w)) add('ban', `'${w}'(직접 넣은 말)`); });
    names.forEach(([n, k]) => { if (r.t.includes(n)) add('name', k === r.u ? `학생 이름 '${n}'` : `다른 학생 이름 '${n}'`); });
    if (/ {2,}/.test(r.t)) add('txt', '두 칸 띄어쓰기'); if (/(했|였|았|었|한|된|있|없|이)다\.?(\s|$)/.test(r.t)) add('txt', "문장 끝이 '~다'"); if (/[.]{2,}|[,]{2,}/.test(r.t)) add('txt', '겹친 문장 부호'); if (!/[.!?)]\s*$/.test(r.t)) add('txt', '마지막 문장에 마침표 없음'); });
  return { rows: out, big: out.big, dup: dup.sort((a, b) => b.n - a.n) };
}
const CK_K = { dup: ['같은 문장', '👯'], len: ['글자 수 넘침', '📏'], ban: ['쓸 수 없는 내용', '🚫'], name: ['학생 이름', '🙋'], txt: ['띄어쓰기·문장 끝', '✍️'] };
function checkPage() {
  const A = raAreas(), subs = [...new Set((S.records || []).map(r => r.subject))].filter(s => mySubj(s) || can('record')), T = [...(rcShut() ? [] : [['subj', '과목별 세특']]), ...A.map(a => [a, RA[a][0]])], t = T.some(x => x[0] === S.filt.ckT) ? S.filt.ckT : T[0]?.[0], y = raY(), all = raStuAll(), L = raPick(all), ids = new Map(L.map(u => [keyOf(u), u]));
  if (!t) return '<div class="card"><div class="empty">담임 선생님과 동아리 담당 선생님이 저장한 글을 점검하는 곳이에요. 과목별 세특 점검은 세특이 열리면 함께 쓸 수 있어요.</div></div>';
  const cs = S.filt.ckS && subs.includes(S.filt.ckS) ? S.filt.ckS : '', slot = r => r.slot || 'subject', recs = (S.records || []).filter(r => r.year === y && ids.has(r.student) && r.body?.trim() && subs.includes(r.subject));
  const base = s => s.match(RC_COMMON)?.[1], sum = r => { const b = base(r.subject), u = ids.get(r.student); return b && raNewCur(u, y) ? recs.filter(x => x.student === r.student && slot(x) === slot(r) && base(x.subject) === b).reduce((n, x) => n + neisBytes(x.body), 0) : 0; };
  const rows = t === 'subj' ? recs.filter(r => !cs || r.subject === cs).map(r => ({ id: r.student + r.subject + slot(r), u: r.student, grp: r.subject + slot(r), label: r.subject + (slot(r) === 'record' ? ' (담당 칸)' : ''), subj: r.subject, t: r.body, max: 1500, sum: sum(r), sn: ids.get(r.student).schoolName || schoolNameOf(raSch()) })) : raS().areas.filter(r => r.a === t && r.y === y && r.t.trim() && ids.has(r.u)).map(r => ({ id: r.u + t, u: r.u, grp: t, label: raName(t, ids.get(r.u), y), t: r.t, max: RA[t][1], sum: 0, sn: ids.get(r.u).schoolName || schoolNameOf(raSch()) }));
  const extra = String(LS.get('photo-site.ckW') || '').split(',').map(s => s.trim()).filter(s => s.length > 1), names = [...new Map(all.filter(u => (u.name || '').length >= 3).map(u => [u.name, keyOf(u)]))];
  const ck = JSON.stringify([rows, names, extra]); if (S.ckC?.k !== ck) S.ckC = { k: ck, R: ckRun(rows, names, extra) };
  const R = S.ckC.R, n = Object.fromEntries(Object.keys(CK_K).map(k => [k, new Set(R.rows.filter(r => r.is.some(i => i[0] === k)).map(r => r.u)).size])), f = CK_K[S.filt.ckK] ? S.filt.ckK : '', hit = R.rows.filter(r => r.is.some(i => !f || i[0] === f)).sort((a, b) => { const p = ids.get(a.u), q = ids.get(b.u); return p.grade - q.grade || p.cls - q.cls || p.num - q.num; }), top = 100;
  return `<div class="card" style="margin-bottom:12px"><div class="pills">${T.map(([v, l]) => raPill('ckT', v, t, l)).join('')}</div>${raFilt(all)}${t === 'subj' && subs.length > 1 ? `<div class="pills">${raPill('ckS', '', cs, '모든 과목')}${subs.map(s => raPill('ckS', s, cs, s)).join('')}</div>` : ''}
     <label class="field">더 찾을 말 <span class="muted" style="font-weight:400">학교 별칭이나 재단 이름을 쉼표로 나눠 적어 두면 함께 찾아요. 이 컴퓨터에만 남아요.</span><input id="ckW" data-change="ckW" value="${esc(extra.join(', '))}" maxlength="200"></label></div>
   ${rows.length ? `<div class="ckk">${Object.entries(CK_K).map(([k, [l, ic]]) => `<button type="button" class="${f === k ? 'on' : ''}${n[k] ? '' : ' ok'}" data-act="raSet" data-k="ckK" data-v="${f === k ? '' : k}" aria-pressed="${f === k}"><span>${ic} ${l}</span><b>${n[k] ? n[k] + '명' : '없음'}</b></button>`).join('')}</div>
   ${R.dup.length && (!f || f === 'dup') ? `<div class="card" style="margin-bottom:12px"><b>여러 학생에게 쓴 같은 문장 ${R.dup.length}개</b><p class="muted" style="margin:4px 0 8px">같은 활동이라 같은 문장이 필요한 때도 있어요. 고칠지는 선생님이 정해 주세요.</p>${R.dup.slice(0, 20).map(d => `<details class="ckd"><summary><b class="${d.n > 50 ? 'hot' : d.n >= 10 ? 'warm' : ''}">${d.n}명</b> ${esc(d.s)}</summary><div class="muted">${[...new Set(d.r.map(r => r.u))].map(u => esc(userName(ids.get(u).id))).join(', ')}</div></details>`).join('')}${R.dup.length > 20 ? `<p class="muted">많이 겹친 순서로 20개만 보여요.</p>` : ''}</div>` : ''}
   <div class="card"><div class="rah"><b>${f ? CK_K[f][0] + ' ' : ''}살펴볼 글 ${hit.length}개</b><span class="muted">저장한 글 ${rows.length}개를 봤어요${R.big ? '. 전체가 비슷한 글은 학년이나 반을 고르면 찾아요' : ''}</span></div>${hit.slice(0, top).map(r => `<div class="ckr"><div><b>${esc(userName(ids.get(r.u).id))}</b> <span class="muted">${esc(r.label)}</span><ul>${r.is.filter(i => !f || i[0] === f).map(([k, m]) => `<li>${CK_K[k][1]} ${esc(m)}</li>`).join('')}</ul></div><button type="button" class="btn sm" data-act="ckGo" data-id="${esc(ids.get(r.u).id)}" data-v="${t}" data-s="${esc(r.subj || '')}">글 보기</button></div>`).join('') || '<div class="empty">살펴볼 것이 없어요.</div>'}${hit.length > top ? `<p class="muted">앞의 ${top}개만 보여요. 학년과 반을 골라 줄여 보세요.</p>` : ''}</div>`
    : `<div class="card"><div class="empty">${y}학년도에 저장한 글이 없어요. 글을 저장하면 여기에서 한 번에 점검할 수 있어요.</div></div>`}
   <p class="muted">글자 수와 쓸 수 없는 내용은 2026 학교생활기록부 기재요령을 따라요. 맞춤법과 사실 확인은 하지 않으니 끝으로 한 번 더 읽어 주세요. 계산은 이 브라우저 안에서만 해요.</p>`;
}

/* ===================================================================
   화면 잇기
   =================================================================== */
{ const _r = recordPage; recordPage = () => { const v = raV();
  if (v) return pageHead('📝', '생활기록부', { memo: '수업에서 본 모습을 한 줄씩 남겨요', area: '담임과 동아리 담당 선생님이 영역별 글을 써요', check: '저장한 글을 반 전체로 한 번에 살펴봐요' }[v]) + raTop() + ideaErrBox() + raErrBox() + { memo: memoPage, area: areaPage, check: checkPage }[v]();
  if (!raMaster() && !can('record') && !tSubjects(S.user).length) return pageHead('📝', '생활기록부', '') + raTop() + '<div class="card"><div class="empty">담당 과목이 없어서 세특은 쓸 수 없어요. 위에서 관찰 메모나 행동특성·창체를 골라 주세요.</div></div>';
  let h = _r(); const i = h.indexOf('</h1></div>'); h = h.slice(0, i + 11) + raTop() + raErrBox() + h.slice(i + 11);
  const { subj, y } = rcState(), u = S.rcSel && (S.users || []).find(x => x.id === S.rcSel); if (!u) return h;
  const mm = raMemoCard(u, y, 'rctext'), p = h.indexOf('<label class="field">세특 문장'); if (p > 0) h = h.slice(0, p) + mm + h.slice(p);
  const b = subj.match(RC_COMMON)?.[1], o = b && raNewCur(u, y) ? (S.records || []).filter(r => r.student === keyOf(u) && r.year === y && r.subject !== subj && r.subject.match(RC_COMMON)?.[1] === b && (r.slot || 'subject') === rcSlot(subj)) : [];
  if (o.length) { const n = o.reduce((a, r) => a + neisBytes(r.body), 0), q = h.indexOf('<div class="rcwarn"'); if (q > 0) h = h.slice(0, q) + `<div class="muted" style="text-align:right;font-size:13px">${o.map(r => esc(r.subject)).join(', ')}에 이미 ${n}바이트를 썼어요. 공통과목 1·2는 더해서 1500바이트까지예요.</div>` + h.slice(q); }
  return h; }; }
const raKeep = () => { S.rcSel = null; raS().ed = null; };
Object.assign(ACT, {
  rcShut: () => toast('🔒 과목별 세특은 정식 출시 때 사용 가능해요.'),
  raSet: el => { const k = el.dataset.k; S.filt[k] = el.dataset.v; if (k !== 'ckK') raKeep(); if (['rcV', 'raA', 'raC'].includes(k)) raS().ck = null; render(); },
  rmSel: el => { S.rmSel = el.dataset.id; raS().ed = null; render(); if (S.rmSel) { document.querySelector('.raform')?.scrollIntoView({ block: 'center' }); } },
  rmEd: el => { const m = raS().memos.find(x => x.id === el.dataset.id); if (m) { raS().ed = { ...m }; render(); $('#rmT')?.focus(); } }, rmNo: () => { raS().ed = null; render(); },
  rmDel: el => { if (armed(el, '지울까요? 한 번 더')) return raDo(() => RB2.memoDel(el.dataset.id), '지웠어요.'); },
  raPut: el => { const m = raS().memos.find(x => x.id === el.dataset.id), ta = $('.' + el.dataset.v); if (!m || !ta || ta.readOnly) return toast('보기만 할 수 있는 글이에요.'); ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + raMemoText(m).replace(/([^.!?])$/, '$1.'); ta.dispatchEvent(new Event('input', { bubbles: true })); ta.dispatchEvent(new Event('change', { bubbles: true })); ta.focus(); ta.scrollTop = 1e6; toast('글 끝에 붙였어요. 문장으로 고쳐 써 주세요.'); },
  raSave: async el => { const u = stuOf(el.dataset.id), a = el.dataset.v, y = raY(), ta = $('.ratext'); if (!u.id || !ta) return; const t = ta.value.trim(), max = RA[a][1], k = ta.dataset.k, ban = rcBanned(t, ta.dataset.sn);
    const over = neisBytes(t) > max; if ((over || ban.length) && !armed(el, `${[over && `${max}바이트가 넘어요`, ban.length && `쓸 수 없는 내용이 ${ban.length}개 있어요`].filter(Boolean).join(', ')}. 그래도 저장하려면 한 번 더`)) return ban.length ? toast('⚠️ ' + ban.join(', ')) : undefined;
    const keep = S.raText?.[k]; if (S.raText) delete S.raText[k]; if (!await raDo(() => RB2.area({ u: keyOf(u), a, y, school: u.school, t }), '📝 저장했어요.')) (S.raText ||= {})[k] = keep ?? t; },
  raCopy: async () => { const ta = $('.ratext'); if (!ta) return; try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand('copy'); } toast('📋 복사했어요. 나이스에 붙여 넣으세요.'); },
  rkNew: () => { raS().ck = { school: raSch(), year: raY(), name: '', teacher: '', members: [] }; render(); $('#rkN')?.focus(); }, rkEd: el => { const c = raS().clubs.find(x => x.id === el.dataset.id); if (c) { raS().ck = { ...c, members: [...c.members] }; render(); } }, rkNo: () => { raS().ck = null; render(); },
  rkM: el => { const m = raS().ck.members, i = m.indexOf(el.dataset.id); i < 0 ? m.push(el.dataset.id) : m.splice(i, 1); render(); },
  rkSave: async () => { const z = raS(), k = z.ck; if (!k.name.trim()) return toast('동아리 이름을 써 주세요.'); z.ck = null; if (!await raDo(() => RB2.club(k), '동아리를 저장했어요.')) { z.ck = k; render(); } },
  rkDel: el => { if (armed(el, '쓴 글은 남아요. 지우려면 한 번 더')) return raDo(() => RB2.clubDel(el.dataset.id), '동아리를 지웠어요.'); },
  ckGo: el => { const v = el.dataset.v; if (v === 'subj') { S.filt.rcV = ''; S.filt.rcSubj = el.dataset.s; } else { S.filt.rcV = 'area'; S.filt.raA = v; if (v === 'club') { const k = keyOf(stuOf(el.dataset.id)); S.filt.raC = raClubs(raY()).find(c => c.members.includes(k))?.id; } } S.rcSel = el.dataset.id; render(); scrollTo(0, 0); },
});
Object.assign(CHANGE, { raF: el => { S.filt[el.dataset.k] = el.value; if (el.dataset.k === 'rcG') S.filt.rcC = ''; if (el.dataset.k === 'rcSch') { S.filt.rcG = S.filt.rcC = ''; S.rmSel = ''; raS().ck = null; } if (el.dataset.k === 'rcY') raS().ck = null; raKeep(); render(); }, raCk: el => { S.filt[el.dataset.k] = el.checked; render(); }, rkF: el => { raS().ck[el.dataset.k] = el.value; }, ckW: el => { LS.set('photo-site.ckW', el.value); render(); } });
document.addEventListener('input', e => { const ta = e.target; if (ta.id === 'rkN' && raS().ck) raS().ck.name = ta.value; if (!ta.classList?.contains('ratext')) return; (S.raText ||= {})[ta.dataset.k] = ta.value; const c = ta.closest('.card'); c.querySelector('.rcmeta').innerHTML = raMeta(ta.value, +ta.dataset.m); c.querySelector('.rcwarn').innerHTML = rcWarnHTML(ta.value, ta.dataset.sn); });
{ const c = HOME_CARDS.find(x => x.tab === 'record'), _c = c.can; Object.assign(c, { title: '생활기록부', short: '생활기록부', locked: false, desc: RC_LOCK ? '수업에서 본 모습을 메모하고, 행동특성·창체 글을 쓰고, 제출 전에 점검해요.' : '세특 초안을 만들고, 관찰 메모와 행동특성·창체 글을 쓰고, 제출 전에 점검해요.', can: () => _c() || !!homeroomOf(S.user) || raS().clubs.some(k => k.teacher === meKey()) || can('admin') }); const i = NEED_SUBJ.indexOf('record'); if (i >= 0) NEED_SUBJ.splice(i, 1); }
{ const m = MANUAL.find(x => x.k === 'record'); if (m) { m.t = '생활기록부'; if (m.s[0]) Object.assign(m.s[0], { h: '과목별 세특', d: '세특 초안을 만들고, 관찰 메모와 행동특성·창체 글을 쓰고, 제출 전에 한 번에 점검하는 곳이에요.' }); if (RC_LOCK) { m.s.forEach(x => { x.r = 'master'; }); m.s.push({ r: 'teacher', d: '수업에서 본 모습을 메모하고, 행동특성·창체 글을 쓰고, 제출 전에 한 번에 점검하는 곳이에요.', h: '누가 무엇을 쓰나요', l: ['**👀 관찰 메모**: 내가 가르치거나 담임을 맡은 학생, 내 동아리 학생에게 써요.', '**🌱 행동특성·창체**: 담임 선생님과 동아리 담당 선생님이 써요.', '**🔎 제출 전 점검**: 저장한 행동특성·창체 글을 살펴봐요.', '**🔒 과목별 세특**은 정식 출시 때 열려요.'] }); } m.s.push(
  { r: 'staff', h: '👀 관찰 메모', l: ['위에서 **👀 관찰 메모**를 누르고 학년·반을 고른 뒤 학생을 누릅니다. 휴대폰에서도 돼요.', '**질문함**, **발표함** 같은 단추를 고르거나 한 줄을 적고 **메모 남기기**를 누릅니다.', '세특이나 행동특성을 쓸 때 메모가 함께 나오고, **넣기**를 누르면 글 끝에 붙어요.', '**아직 메모 없는 학생만**을 켜면 놓친 학생을 찾을 수 있어요.'], tip: ['메모는 쓴 선생님만 봐요. **담임 선생님에게도 보내기**를 켠 메모만 담임이 함께 봐요. 학생과 학부모에게는 보이지 않아요.'] },
  { r: 'staff', h: '🌱 행동특성·창체', l: ['**행동특성 및 종합의견**, **자율·자치활동**, **진로활동**은 그 반 담임 선생님이 써요. 담임은 학교 설정에서 정해요.', '**동아리활동**은 동아리 담당 선생님이 써요. 학교 관리자가 **＋ 동아리 만들기**로 동아리와 담당 선생님을 정하고, 학생 명단은 담당 선생님도 고칠 수 있어요.', '글자 수는 행동특성 300자(900바이트), 나머지는 500자(1,500바이트)예요.'], tip: ['생활기록부 담당 선생님은 보기만 할 수 있어요. 지난 학년도 글은 고칠 수 없어요.'] },
  { r: 'staff', h: '🔎 제출 전 점검', l: ['저장한 글을 골라 **같은 문장**, **글자 수 넘침**, **쓸 수 없는 내용**, **학생 이름**, **띄어쓰기·문장 끝**을 한 번에 찾아요.', '문장 옆 숫자는 그 문장을 쓴 학생 수예요. 누르면 누구인지 나와요.', '**글 보기**를 누르면 그 학생의 글로 바로 가서 고칠 수 있어요.'], tip: ['학교 별칭이나 재단 이름은 **더 찾을 말**에 적어 두세요.', '맞춤법과 사실이 맞는지는 확인하지 않아요. 나이스에 넣기 전에 꼭 다시 읽어 주세요.'] }); } }
document.head.insertAdjacentHTML('beforeend', `<style>
.ranav{margin:0 0 12px}.rafl{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:10px 0}.rah{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.raform{display:flex;flex-direction:column;gap:12px;margin-bottom:12px;border-color:var(--blue)}.raform textarea,.ratext{width:100%;box-sizing:border-box;line-height:1.7}.ratext{font-size:15px}
.ratag{gap:6px}.ratag .pill{min-height:44px;padding:0 14px;font-size:15px;font-weight:500}.ratag .pill.on{font-weight:700}.ratag label:has(:checked){border-color:var(--blue);background:var(--blue-bg);font-weight:700}
.rastu{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin-top:10px}.rastu .empty{grid-column:1/-1}.rastu button{position:relative;min-height:58px;border:1.5px solid var(--line2);border-radius:12px;background:#fff;color:var(--ink);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:6px;font:inherit}.rastu button.on{border-color:var(--blue);background:var(--blue-bg)}.rastu button:disabled{opacity:.5}.rastu small{color:var(--mute);font-size:12.5px}.rastu i{position:absolute;right:6px;top:5px;font-style:normal;font-size:12.5px;font-weight:700;color:var(--blue)}
.ramm{border:1px solid var(--line2);border-radius:12px;padding:10px 12px;margin:10px 0;max-height:260px;overflow:auto}.rammr{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line)}.rammr small{display:block;color:var(--mute)}.rammr>span:first-child{min-width:0;overflow-wrap:anywhere}.rammr .btn{flex:none}.rabt{display:flex;gap:6px;flex:none}
.ckk{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px}.ckk button{border:1.5px solid #F2B8A0;background:#FFF7F2;color:var(--ink);border-radius:14px;padding:10px 14px;text-align:left;font:inherit;min-height:66px}.ckk button b{display:block;font-size:20px}.ckk button.ok{border-color:var(--line2);background:#fff}.ckk button.ok b{color:var(--mute);font-weight:500}.ckk button.on{box-shadow:0 0 0 2.5px var(--blue)}
.ckd{border-top:1px solid var(--line);padding:8px 0}.ckd summary{cursor:pointer;line-height:1.6}.ckd summary b{color:var(--blue)}.ckd summary b.warm{color:#B4540A}.ckd summary b.hot{color:#B42318}.ckr{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;border-top:1px solid var(--line);padding:10px 0}.ckr ul{margin:4px 0 0;padding:0;list-style:none}.ckr .btn{flex:none}
@media(max-width:760px){.ranav{display:grid;grid-template-columns:1fr 1fr;gap:6px}.ranav .pill{padding:0 6px;justify-content:center}.rastu{grid-template-columns:repeat(3,minmax(0,1fr))}.rammr:has(.rabt){flex-direction:column;align-items:stretch}.rabt{justify-content:flex-end}}
</style>`);
