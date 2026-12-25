/* 2026-12-25 추천 아이디어 8가지. index.html의 큰 스크립트 다음에 불러옴(같은 이름 공간을 씀).
   1 과목 고르기·3년 과목 계획표(🔒 고교학점제 잠금)  2 나란히 비교  3 내 설명 녹음  4 설문·신청서  5 비슷한 문제  6 상담 예약  7 수업 나눔터  8 실시간 퀴즈
   DB: hub_items / hub_secret(정답) / hub_replies / hub_plan / photo_talk. 학생이 쓰는 것은 모두 hub_* 함수로만 (migration_hub_1225.sql) */
const HB_KIND = { form: '설문·신청서', pick: '과목 고르기', meet: '상담 예약', sim: '비슷한 문제', quiz: '실시간 퀴즈', share: '수업 나눔터' };
const hbS = () => S.hub ||= { items: [], reps: [], talk: new Map(), taken: {}, ed: null, open: '', res: {}, sec: {}, err: '' };
const hbSt = () => S.user?.role === 'student', hbDay = d => { const x = new Date(d + 'T00:00:00'); return `${x.getMonth() + 1}월 ${x.getDate()}일(${'일월화수목금토'[x.getDay()]})`; };
const hbErr = e => new Error(/hub_|photo_talk/.test(e?.message || '') && /exist|find|schema cache/i.test(e.message) ? '새 기능 표가 아직 없어요. 마스터에게 알려 주세요.' : e?.message || String(e));

/* ---------- 저장하는 곳: 실제(Supabase) ---------- */
const hbRow = r => ({ id: r.id, kind: r.kind, school: r.school_code, by: r.owner, byName: r.owner_name || '', subject: r.subject || '', grades: r.grades || [], classes: r.classes || [], d: r.data || {}, open: r.is_open, due: r.due || '', at: Date.parse(r.created_at) });
const hbRep = r => ({ item: r.item, u: r.student, d: r.data || {}, slot: r.slot, ok: r.ok, okBy: r.ok_by || '', at: Date.parse(r.updated_at) });
const hbSupa = {
  c: () => Store.client(),
  async q(p) { const { data, error } = await p; if (error) throw hbErr(error); return data; },
  rpc(n, a) { return this.q(this.c().rpc(n, a)); },
  async load() { const c = this.c(), [a, b, t] = await Promise.all([sbAll((i, j) => c.from('hub_items').select('*').order('created_at', { ascending: false }).order('id').range(i, j)), sbAll((i, j) => c.from('hub_replies').select('*').order('item').order('student').range(i, j)), c.rpc('photo_talk_list')]);
    for (const x of [a, b, t]) if (x.error) throw hbErr(x.error); return { items: (a.data || []).map(hbRow), reps: (b.data || []).map(hbRep), talk: new Map((t.data || []).map(x => [x.file_id, x.secs])) }; },
  async quizzes() { return (await this.q(this.c().from('hub_items').select('*').eq('kind', 'quiz').eq('is_open', true))).map(hbRow); },
  async one(id) { const r = await this.q(this.c().from('hub_items').select('*').eq('id', id).maybeSingle()); return r && hbRow(r); },
  async repsOf(id) { return (await this.q(this.c().from('hub_replies').select('*').eq('item', id))).map(hbRep); },
  async save(x, sec) { const row = { subject: x.subject || null, grades: x.grades || [], classes: x.classes || [], data: x.d, due: x.due || null, is_open: x.open !== false }; let id = x.id;
    if (id) await this.q(this.c().from('hub_items').update(row).eq('id', id)); else id = (await this.q(this.c().from('hub_items').insert({ ...row, kind: x.kind, school_code: x.school, owner: S.user.uid, owner_name: S.user.name || '마스터' }).select('id').single())).id;
    if (sec) try { await this.q(this.c().from('hub_secret').upsert({ item: id, data: sec })); } catch (e) { if (!x.id) await this.c().from('hub_items').delete().eq('id', id); throw e; } return id; },
  del(id) { return this.q(this.c().from('hub_items').delete().eq('id', id)); },
  async secret(id) { return (await this.q(this.c().from('hub_secret').select('data').eq('item', id).maybeSingle()))?.data || null; },
  reply(id, d, slot = null) { return this.rpc('hub_reply', { p_item: id, p_data: d, p_slot: slot }); }, unreply(id, u) { return this.rpc('hub_unreply', { p_item: id, p_student: u || null }); },
  taken(id) { return this.rpc('hub_taken', { p_item: id }); }, confirm(id, u, on) { return this.rpc('hub_confirm', { p_item: id, p_student: u, p_on: on }); },
  who(id) { return this.rpc('hub_who', { p_item: id }); }, anon(id) { return this.rpc('hub_anon', { p_item: id }); }, solve(id, v) { return this.rpc('hub_solve', { p_item: id, p_v: v }); },
  step(id, i, ph) { return this.rpc('hub_quiz_step', { p_item: id, p_i: i, p_ph: ph }); }, answer(id, i, v) { return this.rpc('hub_quiz_answer', { p_item: id, p_i: i, p_v: v }); },
  async plans() { return new Map((await this.q(this.c().from('hub_plan').select('student,data'))).map(r => [r.student, r.data])); },
  planSave(d) { return this.q(this.c().from('hub_plan').upsert({ student: S.user.uid, data: d, updated_at: new Date().toISOString() })); },
  talkSet(id, data, secs) { return this.rpc('photo_talk_set', { p_file: id, p_data: data, p_secs: secs || 0 }); }, talkGet(id) { return this.rpc('photo_talk_get', { p_file: id }); },
};
/* ---------- 저장하는 곳: 테스트 모드(이 브라우저) ---------- */
const hbLocal = {
  D() { const d = LocalStore.data(); d.hub ||= { items: [], reps: [], sec: {}, plan: {}, talk: {} }; return d; }, put(fn) { const d = this.D(), r = fn(d.hub); LocalStore.save(d); return r; },
  sees(x) { const u = S.user; return u.role === 'master' || (u.role === 'teacher' ? x.school === u.school || (x.kind === 'share' && x.d.all) : x.kind !== 'share' && x.school === u.school && (!x.grades.length || x.grades.includes(+u.grade)) && (!x.classes.length || x.classes.includes(+u.cls))); },
  own(x) { return hbMine(x); },
  me(id, kinds) { const x = this.D().hub.items.find(y => y.id === id); if (!x || !hbSt() || !kinds.includes(x.kind) || !this.sees(x)) throw new Error('내가 할 수 있는 것이 아니에요.'); if (!x.open || (x.due && x.due < today())) throw new Error('이미 마감됐어요.'); return x; },
  async load() { const h = this.D().hub, items = h.items.filter(x => this.sees(x)).sort((a, b) => b.at - a.at), ho = homeroomOf(S.user), of = new Map(h.items.map(x => [x.id, x]));
    const see = r => { const x = of.get(r.item), u = TEST_USERS.find(v => v.id === r.u); return r.u === meKey() || (x && !x.d.anon && (this.own(x) || (x.kind === 'pick' && ho && u && +u.grade === ho.g && +u.cls === ho.c))); };
    return { ...JSON.parse(JSON.stringify({ items, reps: h.reps.filter(see) })), talk: new Map(Object.entries(h.talk).map(([k, v]) => [k, v.s])) }; },
  async quizzes() { return JSON.parse(JSON.stringify(this.D().hub.items.filter(x => x.kind === 'quiz' && x.open && this.sees(x)))); }, async one(id) { const x = this.D().hub.items.find(y => y.id === id); return x && JSON.parse(JSON.stringify(x)); }, async repsOf(id) { return this.D().hub.reps.filter(r => r.item === id); },
  async save(x, sec) { return this.put(h => { let id = x.id; if (id) Object.assign(h.items.find(y => y.id === id), x); else { id = uid(); h.items.push({ grades: [], classes: [], open: true, due: '', subject: '', ...x, id, by: meKey(), byName: S.user.name, at: Date.now() }); } if (sec) h.sec[id] = sec; return id; }); },
  async del(id) { this.put(h => { h.items = h.items.filter(x => x.id !== id); h.reps = h.reps.filter(r => r.item !== id); delete h.sec[id]; }); }, async secret(id) { return this.D().hub.sec[id] || null; },
  set(id, d, x = {}) { this.put(h => { const r = h.reps.find(y => y.item === id && y.u === meKey()); r ? Object.assign(r, { d, ...x, at: Date.now() }) : h.reps.push({ item: id, u: meKey(), d, slot: null, ok: false, okBy: '', ...x, at: Date.now() }); }); },
  async reply(id, d, slot = null) { const x = this.me(id, ['form', 'pick', 'meet']), h = this.D().hub, mine = h.reps.find(r => r.item === id && r.u === meKey()); if (mine?.ok) throw new Error('선생님이 확인한 뒤라서 바꿀 수 없어요. 담임 선생님께 말씀해 주세요.');
    if (x.kind === 'meet' && h.reps.some(r => r.item === id && r.slot === slot && r.u !== meKey())) throw new Error('방금 다른 학생이 예약한 시간이에요. 다른 시간을 골라 주세요.'); this.set(id, d, { slot }); },
  async unreply(id, u) { this.put(h => { h.reps = h.reps.filter(r => !(r.item === id && r.u === (u || meKey()))); }); }, async taken(id) { return this.D().hub.reps.filter(r => r.item === id && r.slot != null).map(r => r.slot); },
  async confirm(id, u, on) { this.put(h => { const r = h.reps.find(y => y.item === id && y.u === u); if (!r) throw new Error('아직 고르지 않은 학생이에요.'); r.ok = on; r.okBy = on ? S.user.name : ''; }); },
  async who(id) { return this.D().hub.reps.filter(r => r.item === id).map(r => r.u); }, async anon(id) { const L = this.D().hub.reps.filter(r => r.item === id).map(r => r.d); return L.length >= 5 ? L.sort(() => Math.random() - .5) : []; },
  async solve(id, v) { this.me(id, ['sim']); const s = this.D().hub.sec[id], n0 = t => String(t).replace(/\s/g, '').toLowerCase(), o = this.D().hub.reps.find(r => r.item === id && r.u === meKey())?.d || {}, hit = s.a.split('|').some(t => n0(t) === n0(v)), r = { v, ok: hit || !!o.ok, n: (o.n || 0) + (o.ok ? 0 : 1) }; this.set(id, r); return { ...r, hit, ...(r.ok || r.n >= 3 ? { a: s.a, sol: s.sol } : {}) }; },
  async step(id, i, ph) { this.put(h => { const x = h.items.find(y => y.id === id); let st = x.d.st || {}; if (ph === 'ready') { h.reps = h.reps.filter(r => r.item !== id); st = {}; } if (ph === 'show') st.key = { ...(st.key || {}), [i]: h.sec[id].a[i] }; if (ph === 'ask' && st.key && i in st.key) throw new Error('이미 정답을 보여 준 문항이에요.'); x.d.st = { ...st, i, ph }; x.open = ph !== 'end'; }); },
  async answer(id, i, v) { const x = this.me(id, ['quiz']); if (x.d.st?.ph !== 'ask' || x.d.st.i !== i) throw new Error('지금은 답할 수 없어요.'); this.set(id, { ...(this.D().hub.reps.find(r => r.item === id && r.u === meKey())?.d || {}), [i]: v }); },
  async plans() { return new Map(Object.entries(this.D().hub.plan)); }, async planSave(d) { this.put(h => { h.plan[meKey()] = d; }); },
  async talkSet(id, data, secs) { this.put(h => { if (data) h.talk[id] = { d: data, s: secs }; else delete h.talk[id]; }); }, async talkGet(id) { return this.D().hub.talk[id]?.d || null; },
};
const HB = CONFIG.MODE === 'supabase' ? hbSupa : hbLocal;

/* ---------- 함께 쓰는 것 ---------- */
const hbMine = x => S.user.role === 'master' || x.by === meKey() || (['form', 'pick'].includes(x.kind) && can('admin') && x.school === S.user.school);
const hbList = (k, all) => hbS().items.filter(x => x.kind === k && (all || hbSt() || hbMine(x))), hbItem = id => hbS().items.find(x => x.id === id), hbMy = id => hbS().reps.find(r => r.item === id && r.u === meKey());
const hbLive = x => x.open && (!x.due || x.due >= today()), hbStu = x => (S.users || []).filter(u => u.role === 'student' && (u.status || 'active') === 'active' && u.school === x.school && (!x.grades.length || x.grades.includes(+u.grade)) && (!x.classes.length || x.classes.includes(+u.cls))).sort((a, b) => a.grade - b.grade || a.cls - b.cls || a.num - b.num);
const hbName = k => { const u = userByKey(k); return u ? userName(u.id) : '알 수 없는 학생'; };
const hbTea = n => !n ? '선생님' : /선생님$|^마스터$/.test(n) ? n : n + ' 선생님';
const hbPill = (act, v, cur, l) => `<button type="button" class="pill${v === cur ? ' on' : ''}" data-act="${act}" data-v="${esc(v)}" aria-pressed="${v === cur}">${l}</button>`;
const hbEmpty = t => `<div class="card"><div class="empty">${t}</div></div>`, hbErrBox = () => hbS().err ? `<div class="card bad" style="margin-bottom:12px">${esc(hbS().err)}</div>` : '';
const hbState = x => `<span class="chip ${hbLive(x) ? 'pub' : ''}">${hbLive(x) ? '받는 중' : '마감'}</span>${x.due ? `<span class="due ${dueCls(x.due)}">${esc(dueLabel(x.due))}</span>` : ''}`;
const hbHead = x => `<div class="tkhead">${x.subject ? `<span class="chip">${esc(x.subject)}</span>` : ''}<span class="chip">${esc(targetLabel(x))}</span>${hbState(x)}<span class="muted" style="font-size:13px">${esc(x.byName)} · ${fmtDate(x.at)}</span></div>`;
const hbFoot = (x, more = '') => hbMine(x) ? `<div class="tkfoot">${more}<button class="btn sm" data-act="hbOpen" data-id="${x.id}">${x.open ? '마감하기' : '다시 받기'}</button><button class="btn sm danger" data-act="hbDel" data-id="${x.id}">삭제</button></div>` : '';
const hbSchF = () => S.user.role === 'master' ? `<label class="field">학교<select name="school">${opts(schoolOpts(), '')}</select></label>` : '';
const hbTarget = fd => ({ grades: fd.getAll('grades').map(Number), classes: [...new Set(String(fd.get('classes') || '').split(/[^0-9]+/).filter(Boolean).map(Number))], school: fd.get('school') || S.user.school });
const hbSubjF = () => S.user.role === 'master' ? `<label class="field">교과<select name="subject">${opts(CONFIG.SUBJECTS.map(s => [s, s]), staffSubject())}</select></label>` : '';
const hbLink = u => /^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '';
async function hbXlsx(name, sheets) { await loadScript(DOC_LIB.xlsx); const X = window.XLSX, wb = X.utils.book_new(); sheets.forEach(([n, a]) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(a.map(r => r.map(c => typeof c === 'string' && /^[=+\-@]/.test(c) ? "'" + c : c))), n.slice(0, 31))); X.writeFile(wb, zipSafe(name) + '.xlsx'); }
const hbDo = async (fn, ok) => { try { await fn(); await reload(); if (ok) toast(ok); return true; } catch (e) { toast(hbErr(e).message); return false; } };
{ const _l = loadMore; loadMore = async function (...a) { await _l.apply(this, a); if (!S.user || !['student', 'teacher', 'master'].includes(S.user.role)) return; const z = hbS();
  if (z.k !== S.user.id + '|' + S.user.school) { S.hub = null; Object.assign(hbS(), { k: S.user.id + '|' + S.user.school }); }
  try { Object.assign(hbS(), await HB.load(), { err: '', res: {} }); } catch (e) { console.warn('새 기능', e); hbS().err = hbErr(e).message; } }; }
const hbTodo = () => hbSt() ? hbList('form').filter(x => hbLive(x) && !hbMy(x.id)) : [];
Object.assign(ACT, {
  hbOpen: el => { const x = hbItem(el.dataset.id); if (x) return hbDo(() => HB.save({ ...x, open: !x.open, ...(!x.open && x.due && x.due < today() ? { due: '' } : {}) }), x.open ? '마감했어요.' : '다시 받아요.'); },
  hbDel: el => { if (!armed(el, '받은 답도 지워져요. 한 번 더')) return; hbS().open = ''; return hbDo(() => HB.del(el.dataset.id), '지웠어요.'); },
  hbNew: el => { hbS().ed = el.dataset.v; hbS().qs = null; hbS().pre = null; render(); }, hbNo: () => { hbS().ed = null; hbS().qs = null; hbS().pre = null; render(); },
  hbSee: el => { const z = hbS(); z.open = z.open === el.dataset.id ? '' : el.dataset.id; render(); hbFetch(); },
});

/* ===================================================================
   4) 설문·신청서
   =================================================================== */
const HF_T = { one: '하나 고르기', many: '여러 개 고르기', text: '글로 쓰기', yes: '동의하기' };
const HF_TPL = [['📝 빈 설문', '', [{ t: 'one', q: '', o: ['', ''], r: true }]], ['✋ 신청서', '행사 신청', [{ t: 'one', q: '참가할까요?', o: ['참가해요', '참가하지 않아요'], r: true }, { t: 'text', q: '하고 싶은 말이 있으면 적어 주세요', o: [], r: false }]], ['✅ 동의서', '안내를 읽고 동의해 주세요', [{ t: 'yes', q: '안내를 읽었고 동의해요', o: [], r: true }]], ['📊 수업 설문', '수업을 돌아보는 설문', [{ t: 'one', q: '이번 단원을 얼마나 이해했나요?', o: ['잘 이해했어요', '조금 헷갈려요', '다시 배우고 싶어요'], r: true }, { t: 'many', q: '도움이 된 활동을 모두 골라 주세요', o: ['설명', '문제 풀이', '모둠 활동', '교구 만들기'], r: true }, { t: 'text', q: '바라는 점', o: [], r: false }]]];
function hfGrab() { const z = hbS(), f = $('#hfForm'); if (!f || !z.qs) return; z.pre = { title: f.title.value, desc: f.desc.value }; f.querySelectorAll('[data-hfq]').forEach((b, i) => { const q = z.qs[i]; if (!q) return; q.q = b.querySelector('[data-k=q]').value; q.r = b.querySelector('[data-k=r]').checked; const o = b.querySelector('[data-k=o]'); if (o) q.o = o.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 20); }); }
function hfForm() {
  const z = hbS();
  if (!z.qs) return `<div class="card" style="margin-bottom:12px"><b>무엇으로 시작할까요?</b><div class="actions" style="margin-top:8px">${HF_TPL.map(([n], i) => `<button type="button" class="btn" data-act="hfTpl" data-v="${i}">${n}</button>`).join('')}<button type="button" class="btn" data-act="hbNo">취소</button></div></div>`;
  return `<form class="card tkform" id="hfForm" data-submit="hfSave" style="margin-bottom:12px"><b style="font-size:17px">📋 새 설문·신청서</b>${hbSchF()}
   <label class="field">제목<input name="title" required maxlength="100" value="${esc(z.pre?.title || '')}" placeholder="예: 현장 체험 학습 신청"></label><label class="field">안내 글<textarea name="desc" rows="3" maxlength="2000">${esc(z.pre?.desc || '')}</textarea></label>
   ${z.qs.map((q, i) => `<div class="hfq" data-hfq="${i}"><div class="hfqh"><b>${i + 1}번 · ${HF_T[q.t]}</b><label class="chk"><input type="checkbox" data-k="r"${q.r ? ' checked' : ''}> 꼭 답하기</label>${z.qs.length > 1 ? `<button type="button" class="btn sm" data-act="hfDrop" data-v="${i}">빼기</button>` : ''}</div>
     <input data-k="q" maxlength="300" value="${esc(q.q)}" placeholder="물어볼 말" aria-label="${i + 1}번 물어볼 말">${['one', 'many'].includes(q.t) ? `<textarea data-k="o" rows="${Math.max(3, q.o.length)}" aria-label="${i + 1}번 보기" placeholder="보기를 한 줄에 하나씩">${esc(q.o.join('\n'))}</textarea>` : ''}</div>`).join('')}
   <div class="field">문항 더하기<div class="pills">${Object.entries(HF_T).map(([k, l]) => `<button type="button" class="pill" data-act="hfAdd" data-v="${k}">＋ ${l}</button>`).join('')}</div></div>
   ${targetFields()}<label class="field">마감일 <span class="muted" style="font-weight:400">(비우면 직접 마감할 때까지)</span><input type="date" name="due" min="${today()}"></label>
   <label class="chk"><input type="checkbox" name="anon"> 이름을 받지 않기 <span class="muted">누가 냈는지는 알 수 있지만 누가 무엇을 썼는지는 아무도 못 봐요. 답은 5명이 낸 뒤부터 보여요.</span></label>
   <div class="actions"><button class="btn primary">학생에게 보내기</button><button type="button" class="btn" data-act="hbNo">취소</button></div></form>`;
}
const hfArr = v => Array.isArray(v) ? v : []; // 모양이 다른 답이 있어도 화면이 멈추지 않게
function hfAnswer(x) {
  const m = hbMy(x.id), a = m?.d.a || [], live = hbLive(x), dis = live ? '' : 'disabled';
  return `<form data-submit="hfSend" data-id="${x.id}" class="hfa">${x.d.qs.map((q, i) => `<div class="field"><span>${i + 1}. ${esc(q.q)}${q.r ? ' <span class="bad" title="꼭 답하기">*</span>' : ''}</span>${q.t === 'text' ? `<textarea name="q${i}" rows="3" maxlength="1000" ${dis}>${esc(a[i] || '')}</textarea>`
    : q.t === 'yes' ? `<label class="chk"><input type="checkbox" name="q${i}" value="동의" ${a[i] ? 'checked' : ''} ${dis}> 동의해요</label>`
    : `<div class="hfo">${q.o.map(o => `<label class="chk"><input type="${q.t === 'many' ? 'checkbox' : 'radio'}" name="q${i}" value="${esc(o)}" ${(q.t === 'many' ? hfArr(a[i]).includes(o) : a[i] === o) ? 'checked' : ''} ${dis}> ${esc(o)}</label>`).join('')}</div>`}</div>`).join('')}
   ${x.d.anon ? '<p class="muted" style="margin:0">🙈 이름 없이 받는 설문이에요. 선생님은 누가 무엇을 썼는지 볼 수 없어요.</p>' : ''}<div class="actions">${live ? `<button class="btn primary">${m ? '고쳐서 다시 내기' : '내기'}</button>` : ''}${m ? `<span class="muted">✅ ${fmtDate(m.at)}에 냈어요${live ? '. 마감 전에는 고칠 수 있어요' : ''}</span>` : ''}</div></form>`;
}
function hfResult(x) {
  const z = hbS(), st = hbStu(x), r = z.res[x.id], as = x.d.anon ? (r?.a || []) : z.reps.filter(y => y.item === x.id).map(y => ({ ...y.d, u: y.u })), did = new Set(x.d.anon ? (r?.who || []) : as.map(a => a.u)), no = st.filter(u => !did.has(keyOf(u)));
  if (x.d.anon && !r) return '<p class="muted">답을 불러오는 중이에요…</p>';
  const bar = (q, i) => { const keys = q.t === 'yes' ? ['동의'] : q.o, n = keys.map(k => as.filter(a => q.t === 'many' ? hfArr(a.a?.[i]).includes(k) : a.a?.[i] === k).length), mx = Math.max(1, ...n);
    return `<div class="exbars">${keys.map((k, j) => `<div class="exrow"><span>${esc(k)}</span><div class="exbar"><i style="width:${n[j] / mx * 100}%"></i></div><b>${n[j]}</b></div>`).join('')}</div>`; };
  return `<div class="hfr"><p><b>${did.size}명</b> 냄 · 대상 ${st.length}명</p>${x.d.anon && !as.length ? `<p class="muted">이름 없는 설문은 5명이 낸 뒤부터 답이 보여요. 지금 ${did.size}명이 냈어요.</p>` : as.length ? x.d.qs.map((q, i) => `<div><b>${i + 1}. ${esc(q.q)}</b>${q.t === 'text' ? `<ul class="extext">${as.filter(a => a.a?.[i]).map(a => `<li>${a.u ? `<b>${esc(hbName(a.u))}</b> ` : ''}${esc(a.a[i])}</li>`).join('') || '<li class="muted">쓴 글이 없어요.</li>'}</ul>` : bar(q, i)}</div>`).join('') : '<p class="muted">아직 낸 학생이 없어요.</p>'}
   ${no.length ? `<details><summary>아직 안 낸 학생 ${no.length}명</summary><p>${no.map(u => esc(userName(u.id))).join(', ')}</p></details>` : ''}<div class="actions"><button class="btn sm" data-act="hfXls" data-id="${x.id}">📗 엑셀로 받기</button></div></div>`;
}
function surveyPage() {
  const z = hbS();
  if (hbSt()) { const L = hbList('form'); return pageHead('📋', '설문·신청서', '선생님이 보낸 설문과 신청서에 답해요') + hbErrBox() + (L.length ? L.map(x => `<article class="card" style="margin-bottom:12px">${hbHead(x)}<b class="tktitle">${esc(x.d.title)}</b>${x.d.desc ? `<p class="tkdesc">${esc(x.d.desc)}</p>` : ''}${hfAnswer(x)}</article>`).join('') : hbEmpty('받은 설문이나 신청서가 없어요.')); }
  const L = hbList('form'); return pageHead('📋', '설문·신청서', '학생에게 묻고, 신청과 동의를 받아요') + hbErrBox() + (z.ed === 'form' ? hfForm() : '<button class="btn primary big" data-act="hbNew" data-v="form" style="margin-bottom:12px">✚ 새 설문·신청서</button>')
    + (L.length ? L.map(x => `<article class="card" style="margin-bottom:12px">${hbHead(x)}<b class="tktitle">${esc(x.d.title)}${x.d.anon ? ' <span class="chip">🙈 이름 없이</span>' : ''}</b>${z.open === x.id ? hfResult(x) : ''}${hbFoot(x, `<button class="btn primary sm" data-act="hbSee" data-id="${x.id}">${z.open === x.id ? '접기' : '결과 보기'}</button>`)}</article>`).join('') : hbEmpty('아직 보낸 설문이 없어요. 신청서나 동의서도 여기서 만들어요.'));
}
async function hbFetch() { const z = hbS(), x = hbItem(z.open); if (!x || x.kind !== 'form' || !x.d.anon || z.res[x.id]) return; try { const [who, a] = await Promise.all([HB.who(x.id), HB.anon(x.id)]); z.res[x.id] = { who, a }; } catch (e) { z.res[x.id] = { who: [], a: [] }; toast(hbErr(e).message); } render(); }
Object.assign(ACT, {
  hfTpl: el => { const [, t, q] = HF_TPL[+el.dataset.v], z = hbS(); z.qs = JSON.parse(JSON.stringify(q)); z.pre = { title: t, desc: '' }; render(); },
  hfAdd: el => { hfGrab(); if (hbS().qs.length >= 30) return toast('문항은 30개까지 넣을 수 있어요.'); hbS().qs.push({ t: el.dataset.v, q: '', o: [], r: el.dataset.v !== 'text' }); hbKeep(render); }, hfDrop: el => { hfGrab(); hbS().qs.splice(+el.dataset.v, 1); hbKeep(render); },
  hfXls: async el => { const x = hbItem(el.dataset.id), z = hbS(); if (!x) return; const st = hbStu(x), H = x.d.qs.map((q, i) => `${i + 1}. ${q.q}`), cell = v => Array.isArray(v) ? v.join(', ') : v || '';
    try { const who = new Set(x.d.anon ? z.res[x.id]?.who || [] : z.reps.filter(r => r.item === x.id).map(r => r.u)), of = new Map(z.reps.filter(r => r.item === x.id).map(r => [r.u, r]));
      await hbXlsx(x.d.title, x.d.anon ? [['답(이름 없음)', [H, ...(z.res[x.id]?.a || []).map(a => hfArr(a.a).map(cell))]], ['낸 학생', [['학년', '반', '번호', '이름', '냄'], ...st.map(u => [u.grade, u.cls, u.num, u.name, who.has(keyOf(u)) ? 'O' : ''])]]]
        : [['답', [['학년', '반', '번호', '이름', '낸 날', ...H], ...st.map(u => { const r = of.get(keyOf(u)); return [u.grade, u.cls, u.num, u.name, r ? fmtDate(r.at) : '안 냄', ...x.d.qs.map((_, i) => cell(r?.d.a?.[i]))]; })]]]); } catch (e) { toast('엑셀을 만들지 못했어요: ' + (e.message || e)); } },
});
// 다시 그려도 적던 대상·마감일은 그대로
function hbKeep(fn) { const f = $('.tkform'), m = f ? [...f.elements].filter(e => e.name && !e.closest('[data-hfq]')).map(e => [e.name, e.value, e.checked]) : []; fn(); const g = $('.tkform'); if (g) for (const [n, v, c] of m) for (const e of g.querySelectorAll(`[name="${n}"]`)) { if (e.type === 'checkbox') { if (e.value === v) e.checked = c; } else e.value = v; } }
Object.assign(SUBMIT, {
  hfSave: async f => { hfGrab(); const fd = new FormData(f), qs = hbS().qs.map(q => ({ ...q, q: q.q.trim() })); if (qs.some(q => !q.q)) return toast('물어볼 말이 빈 문항이 있어요.'); const b = qs.findIndex(q => ['one', 'many'].includes(q.t) && new Set(q.o).size < 2); if (b >= 0) return toast(`${b + 1}번에 서로 다른 보기를 2개 넘게 넣어 주세요.`);
    qs.forEach(q => q.o = [...new Set(q.o)]); const d = { title: fd.get('title').trim(), desc: fd.get('desc').trim(), qs, ...(fd.get('anon') ? { anon: true } : {}) }; if (await hbDo(() => HB.save({ kind: 'form', ...hbTarget(fd), due: fd.get('due') || '', d }), '📋 보냈어요. 학생 화면에 바로 보여요.')) { const z = hbS(); z.ed = null; z.qs = null; render(); } },
  hfSend: async f => { const x = hbItem(f.dataset.id), fd = new FormData(f), a = x.d.qs.map((q, i) => q.t === 'many' ? fd.getAll('q' + i) : String(fd.get('q' + i) || '').trim()), b = x.d.qs.findIndex((q, i) => q.r && !a[i].length); if (b >= 0) return toast(`${b + 1}번 문항은 꼭 답해야 해요.`); return hbDo(() => HB.reply(x.id, { a }), '✅ 냈어요. 고마워요!'); },
});

/* ===================================================================
   6) 상담 시간 예약 (무엇을 상담하는지는 받지도 저장하지도 않음)
   =================================================================== */
const hmSlots = (d, a, b, m) => { const n = t => { const [h, k] = t.split(':').map(Number); return h * 60 + k; }, out = []; for (let t = n(a); t + m <= n(b) && out.length < 60; t += m) out.push({ d, t: `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, m }); return out; };
const hmTime = () => `<div class="grid2"><label class="field">날짜<input type="date" name="d" required min="${today()}"></label><label class="field">한 사람 시간<select name="m">${opts([10, 15, 20, 30, 40, 50, 60].map(v => [v, v + '분']), 20)}</select></label><label class="field">시작<input type="time" name="a" required value="15:30"></label><label class="field">끝<input type="time" name="b" required value="17:00"></label></div>`;
const hmDays = x => { const m = new Map(); x.d.slots.forEach((s, i) => m.set(s.d, [...(m.get(s.d) || []), { ...s, i }])); return [...m].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([d, l]) => [d, l.sort((a, b) => a.t < b.t ? -1 : 1)]); };
function meetPage() {
  const z = hbS(), L = hbList('meet'), st = hbSt();
  if (st) return pageHead('🗓️', '상담 예약', '선생님이 연 시간 가운데 하나를 골라요') + hbErrBox() + (L.length ? L.map(x => { const m = hbMy(x.id), tk = new Set(z.taken[x.id] || []), live = hbLive(x), s = m && x.d.slots[m.slot];
    if (live && !z.taken[x.id]) hmTaken(x.id);
    return `<article class="card" style="margin-bottom:12px"><div class="tkhead"><span class="chip">${esc(hbTea(x.byName))}</span>${hbState(x)}</div><b class="tktitle">${esc(x.d.title)}</b>${x.d.place ? `<div class="muted">📍 ${esc(x.d.place)}</div>` : ''}${s ? `<div class="hmme">✅ 내 예약: <b>${hbDay(s.d)} ${esc(s.t)}</b> (${esc(s.m)}분)${live && s.d >= today() ? ` <button class="btn sm" data-act="hmNo" data-id="${x.id}">취소하기</button>` : ''}</div>` : ''}
     ${live ? hmDays(x).filter(([d]) => d >= today()).map(([d, l]) => `<div class="hmday"><b>${hbDay(d)}</b><div class="pills">${l.map(q => { const mine = m?.slot === q.i, off = q.x || (tk.has(q.i) && !mine); return `<button class="pill${mine ? ' on' : ''}" data-act="hmPick" data-id="${x.id}" data-v="${q.i}" ${off || mine ? 'disabled' : ''}>${esc(q.t)}${off ? ' 마감' : ''}</button>`; }).join('')}</div></div>`).join('') || '<p class="muted">고를 수 있는 날이 지났어요.</p>' : ''}</article>`; }).join('') : hbEmpty('지금 예약할 수 있는 상담이 없어요.'));
  const form = z.ed === 'meet' ? `<form class="card tkform" data-submit="hmSave" style="margin-bottom:12px"><b style="font-size:17px">🗓️ 상담 시간 열기</b>${hbSchF()}<label class="field">제목<input name="title" required maxlength="80" value="${homeroomOf(S.user) ? '담임 상담' : '학생 상담'}"></label><label class="field">장소<input name="place" maxlength="80" placeholder="예: 2층 상담실"></label>${hmTime()}${targetFields()}<div class="actions"><button class="btn primary">시간 열기</button><button type="button" class="btn" data-act="hbNo">취소</button></div><p class="muted" style="margin:0">다른 날은 만든 뒤에 '시간 더 넣기'로 넣어요.</p></form>` : '<button class="btn primary big" data-act="hbNew" data-v="meet" style="margin-bottom:12px">✚ 상담 시간 열기</button>';
  return pageHead('🗓️', '상담 예약', '상담할 수 있는 시간을 열면 학생이 하나를 골라요') + hbErrBox() + form + '<p class="muted">상담 내용은 이 사이트에 적지 않아요. 시간과 이름만 보여요.</p>' + (L.length ? L.map(x => { const by = new Map(z.reps.filter(r => r.item === x.id).map(r => [r.slot, r]));
    return `<article class="card" style="margin-bottom:12px">${hbHead(x)}<b class="tktitle">${esc(x.d.title)}</b>${x.d.place ? `<div class="muted">📍 ${esc(x.d.place)}</div>` : ''}<p style="margin:4px 0"><b>${by.size}명</b> 예약 · 시간 ${x.d.slots.length}칸</p>
     ${hmDays(x).map(([d, l]) => `<details ${d >= today() ? 'open' : ''}><summary><b>${hbDay(d)}</b></summary><table class="t"><tbody>${l.map(q => { const r = by.get(q.i); return `<tr><td style="width:80px">${esc(q.t)}</td><td>${r ? `<b>${esc(hbName(r.u))}</b>` : q.x ? '<span class="muted">닫음</span>' : '<span class="muted">비어 있음</span>'}</td><td style="text-align:right">${!hbMine(x) ? '' : r ? `<button class="btn sm danger" data-act="hmOut" data-id="${x.id}" data-u="${esc(r.u)}">예약 취소</button>` : `<button class="btn sm" data-act="hmShut" data-id="${x.id}" data-v="${q.i}">${q.x ? '열기' : '닫기'}</button>`}</td></tr>`; }).join('')}</tbody></table></details>`).join('')}
     ${z.open === x.id ? `<form class="tkform" data-submit="hmMore" data-id="${x.id}" style="margin-top:8px">${hmTime()}<div class="actions"><button class="btn primary sm">이 시간 넣기</button></div></form>` : ''}${hbFoot(x, `<button class="btn sm" data-act="hbSee" data-id="${x.id}">시간 더 넣기</button>`)}</article>`; }).join('') : hbEmpty('아직 연 상담 시간이 없어요.'));
}
async function hmTaken(id) { const z = hbS(); z.taken[id] = []; try { z.taken[id] = await HB.taken(id); render(); } catch (e) { console.warn(e); } }
Object.assign(ACT, {
  hmPick: async el => { const z = hbS(), id = el.dataset.id, m = hbMy(id); if (m && !armed(el, '이 시간으로 바꾸기')) return; z.taken = {}; await hbDo(() => HB.reply(id, {}, +el.dataset.v), '🗓️ 예약했어요.'); render(); },
  hmNo: el => { if (!armed(el, '한 번 더 누르면 취소')) return; hbS().taken = {}; return hbDo(() => HB.unreply(el.dataset.id), '예약을 취소했어요.'); }, hmOut: el => armed(el, '한 번 더 누르면 취소') && hbDo(() => HB.unreply(el.dataset.id, el.dataset.u), '예약을 취소했어요. 학생에게 따로 알려 주세요.'),
  hmShut: el => { const x = hbItem(el.dataset.id), s = x.d.slots.map((q, i) => i === +el.dataset.v ? { ...q, x: !q.x } : q); return hbDo(() => HB.save({ ...x, d: { ...x.d, slots: s } })); },
});
Object.assign(SUBMIT, {
  hmSave: async f => { const fd = new FormData(f), s = hmSlots(fd.get('d'), fd.get('a'), fd.get('b'), +fd.get('m')); if (!s.length) return toast('시작과 끝 시간을 확인해 주세요.'); if (await hbDo(() => HB.save({ kind: 'meet', ...hbTarget(fd), d: { title: fd.get('title').trim(), place: fd.get('place').trim(), slots: s } }), `🗓️ ${s.length}칸을 열었어요.`)) { hbS().ed = null; render(); } },
  hmMore: async f => { const fd = new FormData(f), x = hbItem(f.dataset.id), have = new Set(x.d.slots.map(s => s.d + s.t)), s = hmSlots(fd.get('d'), fd.get('a'), fd.get('b'), +fd.get('m')).filter(q => !have.has(q.d + q.t)); if (!s.length) return toast('새로 넣을 시간이 없어요.'); if (x.d.slots.length + s.length > 400) return toast('한 상담에 400칸까지 넣을 수 있어요. 새로 만들어 주세요.'); return hbDo(() => HB.save({ ...x, d: { ...x.d, slots: [...x.d.slots, ...s] } }), `${s.length}칸을 더 열었어요.`); },
});

/* ===================================================================
   1) 과목 고르기와 3년 과목 계획표 (🔒 고교학점제 잠금과 함께 열림)
   =================================================================== */
const hpTxt = gs => gs.map(g => `${g.n} / ${g.k}: ${g.o.join(', ')}`).join('\n');
function hpRead(t) { return String(t).split('\n').map(s => s.trim()).filter(Boolean).map(s => { const m = s.match(/^(.+?)\s*\/\s*(\d+)\s*[:：]\s*(.+)$/); if (!m) throw new Error(`"${s.slice(0, 20)}" 줄을 읽지 못했어요. 예) 선택1 / 2: 물리학, 화학, 생명과학`); const o = [...new Set(m[3].split(/[,，]/).map(x => x.trim()).filter(Boolean))], k = +m[2]; if (k < 1 || k > o.length) throw new Error(`'${m[1]}'에서 고를 수가 과목 수보다 많아요.`); return { n: m[1].trim(), k, o }; }); }
function pickAdm() {
  const z = hbS(), cz = cuS(), Ps = cz.P || {}; if (!cz.P) cuLoad().then(() => S.tab === 'pick' && hbKeep(render));
  const src = Object.entries(Ps).flatMap(([e, p]) => [1, 2, 3].flatMap(g => [1, 2].map(s => [e, g, s, new Set(p.cs.filter(c => c.sel && +c.g === g && +c.s === s).map(c => c.sel)).size]))).filter(x => x[3]);
  return `<form class="card tkform" data-submit="hpSave" style="margin-bottom:12px"><b style="font-size:17px">🎯 과목 고르기 열기</b><label class="field">제목<input name="title" required maxlength="80" value="${esc(z.pre?.title || '')}" placeholder="예: 2027학년도 2학년 1학기 과목 고르기"></label>
   ${src.length ? `<label class="field">편성표에서 가져오기<select data-change="hpFrom"><option value="">고르세요</option>${opts(src.map(([e, g, s, n]) => [`${e}|${g}|${s}`, `${e}년 입학생 ${g}학년 ${s}학기 (선택 묶음 ${n}개)`]), '')}</select></label>` : ''}
   <label class="field">선택 묶음 <span class="muted" style="font-weight:400">(한 줄에 하나씩, '묶음 이름 / 고를 수: 과목, 과목')</span><textarea name="gs" rows="6" required placeholder="선택1 / 2: 물리학, 화학, 생명과학, 지구과학\n선택2 / 1: 음악 연주와 창작, 미술 창작">${esc(z.pre?.gs || '')}</textarea></label>
   ${targetFields()}<label class="field">마감일<input type="date" name="due" min="${today()}"></label><div class="actions"><button class="btn primary">학생에게 열기</button><button type="button" class="btn" data-act="hbNo">취소</button></div></form>`;
}
function pickCard(x) {
  const m = hbMy(x.id), p = m?.d.p || [], live = hbLive(x) && !m?.ok;
  return `<article class="card" style="margin-bottom:12px">${hbHead(x)}<b class="tktitle">${esc(x.d.title)}</b>${m ? `<div class="hmme">${m.ok ? `✅ ${esc(hbTea(m.okBy))}이 확인했어요. 바꾸려면 담임 선생님께 말씀해 주세요.` : '✅ 냈어요. 담임 선생님이 확인하면 끝나요.'}</div>` : ''}
   <form class="hfa" data-submit="hpSend" data-id="${x.id}">${x.d.gs.map((g, i) => `<div class="field"><span><b>${esc(g.n)}</b> ${g.k}과목 고르기</span><div class="pills">${g.o.map(o => `<label class="chk subj"><input type="checkbox" name="g${i}" value="${esc(o)}" ${p[i]?.includes(o) ? 'checked' : ''} ${live ? '' : 'disabled'}> ${esc(o)}</label>`).join('')}</div></div>`).join('')}${live ? `<div class="actions"><button class="btn primary">${m ? '바꿔서 다시 내기' : '이대로 내기'}</button></div>` : ''}</form></article>`;
}
function pickStaff(x) {
  const z = hbS(), ho = homeroomOf(S.user), full = hbMine(x), st = hbStu(x).filter(u => full || (ho && +u.grade === ho.g && +u.cls === ho.c)), of = new Map(z.reps.filter(r => r.item === x.id).map(r => [r.u, r])), did = st.filter(u => of.has(keyOf(u))), ok = did.filter(u => of.get(keyOf(u)).ok);
  if (!full && !st.length) return '';
  return `<article class="card" style="margin-bottom:12px">${hbHead(x)}<b class="tktitle">${esc(x.d.title)}</b><p style="margin:4px 0">${full ? '' : `우리 반 `}대상 ${st.length}명 · <b>${did.length}명</b> 냄 · 확인 ${ok.length}명</p>
   ${z.open === x.id ? `${x.d.gs.map((g, i) => `<div style="margin:8px 0"><b>${esc(g.n)}</b> <span class="muted">${g.k}과목</span><div class="exbars">${g.o.map(o => { const n = did.filter(u => of.get(keyOf(u)).d.p[i].includes(o)).length; return `<div class="exrow"><span>${esc(o)}</span><div class="exbar"><i style="width:${did.length ? n / did.length * 100 : 0}%"></i></div><b>${n}</b></div>`; }).join('')}</div></div>`).join('')}
     <div class="scroll"><table class="t"><thead><tr><th>학생</th>${x.d.gs.map(g => `<th>${esc(g.n)}</th>`).join('')}<th>담임 확인</th></tr></thead><tbody>${st.map(u => { const r = of.get(keyOf(u)); return `<tr><td>${esc(userName(u.id))}</td>${x.d.gs.map((g, i) => `<td>${r ? r.d.p[i].map(esc).join('<br>') : '<span class="muted">안 냄</span>'}</td>`).join('')}<td>${r ? `<button class="btn sm${r.ok ? '' : ' primary'}" data-act="hpOk" data-id="${x.id}" data-u="${esc(r.u)}" data-v="${r.ok ? 0 : 1}">${r.ok ? '✅ 확인함 (풀기)' : '확인'}</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>
     <div class="actions">${did.length > ok.length ? `<button class="btn sm" data-act="hpAll" data-id="${x.id}">낸 학생 모두 확인</button>` : ''}${full ? `<button class="btn sm" data-act="hpXls" data-id="${x.id}">📗 분반 실행용 엑셀 받기</button>` : ''}</div>` : ''}
   ${full ? hbFoot(x, `<button class="btn primary sm" data-act="hbSee" data-id="${x.id}">${z.open === x.id ? '접기' : '고른 결과 보기'}</button>`) : `<div class="tkfoot"><button class="btn primary sm" data-act="hbSee" data-id="${x.id}">${z.open === x.id ? '접기' : '우리 반 보기'}</button></div>`}</article>`;
}
// 3년 계획표: 편성표의 함께 듣는 과목은 그대로, 선택 묶음은 학생이 미리 골라 봄. 과목 고르기나 학점 계산에는 영향 없음
function planHTML() {
  const cz = cuS(), z = hbS(), st = hbSt(); if (!cz.P) { cuLoad().then(() => S.tab === 'pick' && render()); return hbEmpty('편성표를 불러오는 중이에요…'); }
  if (!z.plans) { z.plans = new Map(); HB.plans().then(m => { z.plans = m; S.tab === 'pick' && render(); }).catch(e => toast(hbErr(e).message)); }
  const ho = homeroomOf(S.user), L = st ? [S.user] : cgStu().filter(u => can('admin') || (ho && +u.grade === ho.g && +u.cls === ho.c)), u = st ? { ...S.user } : L.find(v => v.id === z.pu) || L[0]; if (!u) return hbEmpty('담임이거나 학교 관리자일 때 학생의 계획표를 볼 수 있어요.');
  const p = cz.P[cuEntry(u)], head = st ? '' : `<div class="card" style="margin-bottom:12px"><label class="field">학생<select data-change="hpU">${opts(L.map(v => [v.id, userName(v.id)]), u.id)}</select></label></div>`; if (!p) return head + hbEmpty('이 입학생의 편성표가 아직 없어요. 학교 관리자가 학점 계산에서 편성표를 넣으면 쓸 수 있어요.');
  const dep = cuDept(p, u.cls), d = (st && z.pd) || z.plans.get(keyOf(u))?.c || {}, on = c => !c.sel || !!d[c.id]; let tot = 0; const cat = {};
  const terms = [1, 2, 3].flatMap(g => [1, 2].map(s => { const cs = p.cs.filter(c => +c.g === g && +c.s === s && (!c.d || c.d === dep)), sum = cs.filter(on).reduce((a, c) => a + +c.cr, 0); tot += sum; cs.filter(on).forEach(c => cat[c.cat] = (cat[c.cat] || 0) + +c.cr);
    return `<div class="hpt"><div class="hpth"><b>${g}학년 ${s}학기</b><span>${cuN(sum)}학점</span></div>${cs.filter(c => !c.sel).map(c => `<div class="hpc">${esc(c.n)} <span class="muted">${cuN(+c.cr)}</span></div>`).join('')}${[...new Set(cs.filter(c => c.sel).map(c => c.sel))].map(n => { const G = cs.filter(c => c.sel === n), k = +G[0].pick || 1, got = G.filter(c => d[c.id]).length; return `<div class="hpg"><b>${esc(n)} <span class="${got === k ? 'muted' : 'bad'}">${got} / ${k}과목</span></b>${G.map(c => `<label class="chk"><input type="checkbox" data-change="hpC" data-id="${c.id}" data-n="${k}" data-g="${G.map(y => y.id).join(',')}" ${d[c.id] ? 'checked' : ''} ${st ? '' : 'disabled'}> ${esc(c.n)} <span class="muted">${cuN(+c.cr)}</span></label>`).join('')}</div>`; }).join('')}</div>`; }));
  return head + `<div class="card"><div class="tkkpis" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="kpi c2"><span class="muted">3년 계획 학점</span><b>${cuN(tot)}</b></div><div class="kpi c1"><span class="muted">졸업 기준</span><b>${CU_ALL}</b></div></div><p class="muted">${Object.entries(cat).map(([k, v]) => `${esc(CU_CAT[k] || k)} ${cuN(v)}`).join(' · ')}</p><div class="hpgrid">${terms.join('')}</div>${st ? `<div class="actions"><button class="btn primary" data-act="hpKeep" ${z.pd ? '' : 'disabled'}>💾 계획 저장하기</button><span class="muted">미리 짜 보는 표예요. 실제 신청은 '과목 고르기'에서 해요. 담임 선생님도 볼 수 있어요.</span></div>` : ''}</div>`;
}
function pickPage() {
  const z = hbS(), v = z.pv || 'pick', L = hbList('pick', true), adm = cgAdm();
  return pageHead('🎯', '과목 고르기', '다음 학기 과목을 고르고 3년 계획을 세워요') + hbErrBox() + `<div class="pills" style="margin-bottom:12px">${hbPill('hpV', 'pick', v, '🎯 과목 고르기')}${hbPill('hpV', 'plan', v, '🗺️ 3년 과목 계획표')}</div>` + (v === 'plan' ? planHTML() : hbSt() ? L.map(pickCard).join('') || hbEmpty('지금 열린 과목 고르기가 없어요.')
    : (adm ? z.ed === 'pick' ? pickAdm() : '<button class="btn primary big" data-act="hbNew" data-v="pick" style="margin-bottom:12px">✚ 과목 고르기 열기</button>' : '') + (L.map(pickStaff).join('') || hbEmpty('아직 연 과목 고르기가 없어요.')));
}
Object.assign(ACT, {
  hpV: el => { hbS().pv = el.dataset.v; render(); }, hpOk: el => hbDo(() => HB.confirm(el.dataset.id, el.dataset.u, el.dataset.v === '1')),
  hpAll: el => { if (!armed(el, '한 번 더 누르면 모두 확인')) return; const x = hbItem(el.dataset.id), in1 = new Set(hbStu(x).filter(u => hbMine(x) || (h => h && +u.grade === h.g && +u.cls === h.c)(homeroomOf(S.user))).map(keyOf)); return hbDo(async () => { for (const r of hbS().reps.filter(r => r.item === x.id && !r.ok && in1.has(r.u))) await HB.confirm(x.id, r.u, true); }, '모두 확인했어요.'); },
  hpXls: async el => { const x = hbItem(el.dataset.id), of = new Map(hbS().reps.filter(r => r.item === x.id).map(r => [r.u, r])); try { await hbXlsx(x.d.title, [['신청', [['학년', '반', '번호', '이름', ...x.d.gs.map(g => `${g.n} (${g.k})`)], ...hbStu(x).map(u => [+u.grade, +u.cls, +u.num, u.name, ...x.d.gs.map((_, i) => of.get(keyOf(u))?.d.p[i].join(', ') || '')])]]]); } catch (e) { toast('엑셀을 만들지 못했어요: ' + (e.message || e)); } },
  hpKeep: async () => { const z = hbS(), d = { c: z.pd }; try { await HB.planSave(d); z.plans.set(meKey(), d); z.pd = null; render(); toast('💾 계획을 저장했어요.'); } catch (e) { toast(hbErr(e).message); } },
});
Object.assign(CHANGE, {
  hpFrom: el => { const [e, g, s] = el.value.split('|'), p = cuS().P[e]; if (!p) return; const cs = p.cs.filter(c => c.sel && +c.g === +g && +c.s === +s), z = hbS(); z.pre = { title: $('.tkform').title.value || `${+e + +g - 1}학년도 ${g}학년 ${s}학기 과목 고르기`, gs: hpTxt([...new Set(cs.map(c => (c.d ? c.d + ' ' : '') + c.sel))].map(n => { const G = cs.filter(c => (c.d ? c.d + ' ' : '') + c.sel === n); return { n, k: +G[0].pick || 1, o: G.map(c => c.n) }; })) }; render(); },
  hpU: el => { hbS().pu = el.value; render(); },
  hpC: el => { const z = hbS(), d = z.pd || { ...(z.plans.get(meKey())?.c || {}) }; if (el.checked) { if (el.dataset.g.split(',').filter(i => d[i]).length >= +el.dataset.n) { el.checked = false; return toast(`이 묶음에서는 ${el.dataset.n}과목만 골라요. 먼저 하나를 빼 주세요.`); } d[el.dataset.id] = 1; } else delete d[el.dataset.id]; z.pd = d; render(); },
});
Object.assign(SUBMIT, {
  hpSave: async f => { const fd = new FormData(f); let gs; try { gs = hpRead(fd.get('gs')); } catch (e) { return toast(e.message); } const t = hbTarget(fd); t.school = cgSchool()?.code || t.school; if (await hbDo(() => HB.save({ kind: 'pick', ...t, due: fd.get('due') || '', d: { title: fd.get('title').trim(), gs } }), '🎯 과목 고르기를 열었어요.')) { hbS().ed = null; hbS().pre = null; render(); } },
  hpSend: async f => { const x = hbItem(f.dataset.id), fd = new FormData(f), p = x.d.gs.map((_, i) => fd.getAll('g' + i)), b = x.d.gs.find((g, i) => p[i].length !== g.k); if (b) return toast(`${b.n}에서 ${b.k}과목을 골라 주세요.`); const al = p.flat(); if (new Set(al).size !== al.length) return toast('같은 과목을 두 번 고를 수 없어요.'); return hbDo(() => HB.reply(x.id, { p }), '🎯 냈어요. 담임 선생님이 확인하면 끝나요.'); },
});

/* ===================================================================
   5) 비슷한 문제
   =================================================================== */
const hsSubj = () => S.user.role === 'teacher' ? S.user.subject : staffSubject();
function simStaff() {
  const z = hbS(), subj = hsSubj(), L = hbList('sim', true).filter(x => x.subject === subj), ls = S.lessons.filter(l => l.subject === subj);
  const form = z.ed === 'sim' ? `<form class="card tkform" data-submit="hsSave" style="margin-bottom:12px"><b style="font-size:17px">🧮 비슷한 문제 넣기</b><div class="grid2">${hbSchF()}${hbSubjF()}</div>
    <div class="grid2"><label class="field">단원<input name="unit" maxlength="60" required placeholder="예: 이차함수"></label>${ls.length ? `<label class="field">차시<select name="les"><option value="">안 정함</option>${opts(ls.map(l => [l.id, `${l.no}차시 ${l.title}`]), '')}</select></label>` : ''}</div>
    <label class="field">문제<textarea name="q" rows="4" required maxlength="2000"></textarea></label><label class="field">보기 <span class="muted" style="font-weight:400">(고르는 문제일 때만, 한 줄에 하나씩 5개까지)</span><textarea name="o" rows="4"></textarea></label>
    <label class="field">정답 <span class="muted" style="font-weight:400">(보기가 있으면 번호. 여러 답을 맞게 하려면 | 로 나눠요. 예: 1/2 | 0.5)</span><input name="a" required maxlength="200"></label><label class="field">풀이<textarea name="sol" rows="4" maxlength="3000" placeholder="학생이 맞히거나 세 번 틀리면 보여요"></textarea></label>
    ${targetFields()}<p class="muted" style="margin:0">⚠️ 문제집이나 시험지의 문제를 그대로 옮기지 말고, 숫자나 상황을 바꾼 문제를 넣어 주세요.</p><div class="actions"><button class="btn primary">문제 넣기</button><button type="button" class="btn" data-act="hbNo">취소</button></div></form>` : '<button class="btn primary big" data-act="hbNew" data-v="sim" style="margin-bottom:12px">✚ 비슷한 문제 넣기</button>';
  return hbErrBox() + form + (L.length ? L.map(x => { const rs = z.reps.filter(r => r.item === x.id), ok = rs.filter(r => r.d.ok).length; return `<article class="card" style="margin-bottom:12px"><div class="tkhead"><span class="chip">${esc(x.d.unit)}</span><span class="chip">${esc(targetLabel(x))}</span>${hbState(x)}<span class="muted" style="font-size:13px">${esc(x.byName)}</span></div><p class="wrq" style="white-space:pre-wrap">${esc(x.d.q)}</p>${x.d.o?.length ? `<ol class="hso">${x.d.o.map(o => `<li>${esc(o)}</li>`).join('')}</ol>` : ''}${hbMine(x) ? `<p style="margin:4px 0">푼 학생 <b>${rs.length}명</b> · 맞힌 학생 <b>${ok}명</b></p>` : ''}${z.sec[x.id] ? `<div class="tnote"><b>정답 ${esc(z.sec[x.id].a)}</b><p style="white-space:pre-wrap;margin:4px 0">${esc(z.sec[x.id].sol || '')}</p></div>` : ''}${hbFoot(x, `<button class="btn sm" data-act="hsKey" data-id="${x.id}">정답 보기</button>`)}</article>`; }).join('') : hbEmpty('아직 넣은 문제가 없어요. 넣은 문제는 학생의 오답 모음 아래에 보여요.'));
}
function simStudent() {
  const z = hbS(), my = new Set(CONFIG.SUBJECTS), near = new Set(wrongItems().map(x => x.f.lessonId).filter(Boolean)), L = hbList('sim').filter(x => hbLive(x) && my.has(x.subject)).sort((a, b) => near.has(b.d.les) - near.has(a.d.les) || !!hbMy(a.id)?.d.ok - !!hbMy(b.id)?.d.ok); if (!L.length) return '';
  const left = L.filter(x => !hbMy(x.id)?.d.ok).length;
  return `<h2 style="margin:22px 0 4px">🧮 비슷한 문제로 다시 풀기</h2><p class="muted" style="margin:0 0 10px">선생님이 넣은 문제예요. 남은 문제 ${left}개</p>` + L.map(x => { const m = hbMy(x.id)?.d, r = z.res['s' + x.id];
    return `<article class="card" style="margin-bottom:12px"><div class="tkhead"><span class="chip">${esc(x.subject)}</span><span class="chip">${esc(x.d.unit)}</span>${near.has(x.d.les) ? '<span class="chip warn">내 오답과 같은 차시</span>' : ''}${m?.ok ? '<span class="chip pub">✅ 맞힘</span>' : m ? `<span class="chip">${m.n}번 풀었어요</span>` : ''}</div><p class="wrq" style="white-space:pre-wrap">${esc(x.d.q)}</p>
     ${m?.ok ? '' : `<form data-submit="hsSend" data-id="${x.id}">${x.d.o?.length ? `<div class="hfo">${x.d.o.map((o, i) => `<label class="chk"><input type="radio" name="v" value="${i + 1}" required> ${i + 1}. ${esc(o)}</label>`).join('')}</div>` : '<input class="hsa" name="v" required maxlength="200" placeholder="답을 적어 주세요" autocomplete="off">'}<div class="actions" style="margin-top:8px"><button class="btn primary sm">답 확인하기</button></div></form>`}
     ${r ? r.hit ? '<p class="hsok">🎉 맞았어요!</p>' : `<p class="hsno">아쉬워요. 다시 생각해 볼까요?${r.sol == null ? ` ${3 - r.n}번 더 틀리면 풀이가 보여요.` : ''}</p>` : ''}${r && r.a != null ? `<div class="tnote"><b>정답 ${esc(x.d.o?.length ? `${r.a}번` : r.a.split('|')[0].trim())}</b><p style="white-space:pre-wrap;margin:4px 0">${esc(r.sol || '')}</p></div>` : ''}${m?.ok && !r ? `<button class="btn sm" data-act="hsSol" data-id="${x.id}">풀이 다시 보기</button>` : ''}</article>`; }).join('');
}
{ const _w = wrongPage; wrongPage = () => _w() + simStudent(); }
const hsRun = async (id, v) => { const z = hbS(); try { const r = await HB.solve(id, v), m = hbMy(id); z.res['s' + id] = r; const d = { v: r.v, ok: r.ok, n: r.n }; m ? m.d = d : z.reps.push({ item: id, u: meKey(), d }); render(); } catch (e) { toast(hbErr(e).message); } };
ACT.hsSol = el => hsRun(el.dataset.id, hbMy(el.dataset.id).d.v); ACT.hsKey = async el => { const z = hbS(), id = el.dataset.id; if (z.sec[id]) delete z.sec[id]; else try { z.sec[id] = await HB.secret(id) || { a: '(없음)' }; } catch (e) { return toast(hbErr(e).message); } render(); };
Object.assign(SUBMIT, { hsSend: f => hsRun(f.dataset.id, new FormData(f).get('v')),
  hsSave: async f => { const fd = new FormData(f), o = String(fd.get('o') || '').split('\n').map(s => s.trim()).filter(Boolean), a = fd.get('a').trim(); if (o.length === 1 || o.length > 5) return toast('보기는 2개에서 5개까지 넣어 주세요.'); if (o.length && !a.split('|').every(x => +x >= 1 && +x <= o.length)) return toast(`정답은 보기 번호(1~${o.length})로 적어 주세요.`);
    if (await hbDo(() => HB.save({ kind: 'sim', ...hbTarget(fd), subject: fd.get('subject') || S.user.subject, d: { unit: fd.get('unit').trim(), les: fd.get('les') || '', q: fd.get('q').trim(), o } }, { a, sol: fd.get('sol').trim() }), '🧮 문제를 넣었어요.')) { hbS().ed = null; render(); } } });

/* ===================================================================
   7) 수업 나눔터 (활동 틀 나눔 화면 위에)
   =================================================================== */
const HR_K = { lesson: '📖 수업 흐름', ml: '📐 모델링·교구 활용', etc: '💡 수업 아이디어' };
function shareHTML() {
  const z = hbS(), subj = staffSubject(), all = S.filt.tplAll, L = hbList('share', true).filter(x => all || x.subject === subj || hbMine(x));
  const form = z.ed === 'share' ? `<form class="card tkform" data-submit="hrSave" style="margin-bottom:12px"><b style="font-size:17px">🤝 수업 나누기</b>${hbSubjF()}<label class="field">종류<select name="k">${opts(Object.entries(HR_K), 'lesson')}</select></label><label class="field">제목<input name="title" required maxlength="100" placeholder="예: 종이컵으로 배우는 부피"></label>
    <label class="field">도입<textarea name="s0" rows="2" maxlength="1500"></textarea></label><label class="field">전개<textarea name="s1" rows="4" maxlength="4000" required></textarea></label><label class="field">정리<textarea name="s2" rows="2" maxlength="1500"></textarea></label><label class="field">준비물·참고<input name="need" maxlength="300"></label><label class="field">자료 주소 <span class="muted" style="font-weight:400">(https로 시작하는 주소, 없으면 비우기)</span><input name="url" maxlength="500" inputmode="url"></label>
    <label class="chk"><input type="checkbox" name="all" checked> 다른 학교 선생님에게도 보이기</label><p class="muted" style="margin:0">학생 이름이나 사진은 적지 말아 주세요.</p><div class="actions"><button class="btn primary">나누기</button><button type="button" class="btn" data-act="hbNo">취소</button></div></form>` : '<button class="btn primary" data-act="hbNew" data-v="share" style="margin-bottom:12px">✚ 내 수업 나누기</button>';
  return `<div class="card" style="margin-bottom:12px"><b style="font-size:17px">🤝 수업 나눔터</b><div class="muted">수업 흐름과 교구·모델링 활용법을 선생님끼리 나눠요. 학생에게는 보이지 않아요.</div></div>${hbErrBox()}${form}${L.length ? L.map(x => `<article class="card" style="margin-bottom:12px"><div class="tkhead"><span class="chip">${esc(x.subject)}</span><span class="chip">${HR_K[x.d.k] || ''}</span><span class="chip">${x.d.all ? '모든 학교' : '우리 학교'}</span><span class="muted" style="font-size:13px">${esc(x.byName)} · ${fmtDate(x.at)}</span></div><b class="tktitle">${esc(x.d.title)}</b>
    ${z.open === x.id ? `${['도입', '전개', '정리'].map((n, i) => x.d.s?.[i] ? `<div><b>${n}</b><p style="white-space:pre-wrap;margin:2px 0 8px">${esc(x.d.s[i])}</p></div>` : '').join('')}${x.d.need ? `<p>🧰 ${esc(x.d.need)}</p>` : ''}${hbLink(x.d.url) ? `<p>🔗 <a href="${esc(x.d.url)}" target="_blank" rel="noopener noreferrer">${esc(x.d.url)}</a></p>` : ''}` : ''}
    <div class="tkfoot"><button class="btn primary sm" data-act="hbSee" data-id="${x.id}">${z.open === x.id ? '접기' : '읽기'}</button><button class="btn sm" data-act="hrTask" data-id="${x.id}">📥 내 활동으로 가져오기</button>${hbMine(x) ? `<button class="btn sm danger" data-act="hbDel" data-id="${x.id}">삭제</button>` : ''}</div></article>`).join('') : hbEmpty('아직 나눈 수업이 없어요. 첫 수업을 나눠 보세요.')}`;
}
ACT.hrTask = async el => { const x = hbItem(el.dataset.id), sch = S.user.role === 'master' ? schoolOpts()[0]?.[0] || '' : S.user.school; if (await hbDo(() => Store.saveTask({ subject: S.user.role === 'teacher' ? S.user.subject : x.subject, school: sch, title: x.d.title, type: 'inquiry', lessonId: null, due: null, grades: [], classes: [], desc: (x.d.s?.[1] || '').slice(0, 1000), checklist: [], rubricId: null, standards: '', unit: '' }))) { S.tkView = 'list'; render(); toast("📥 활동으로 가져왔어요. '고치기'로 마감일과 대상을 정해 주세요."); } };
SUBMIT.hrSave = async f => { const fd = new FormData(f), url = fd.get('url').trim(); if (url && !hbLink(url)) return toast('자료 주소는 https:// 로 시작해야 해요.'); const sch = S.user.school || schoolOpts()[0]?.[0]; if (await hbDo(() => HB.save({ kind: 'share', school: sch, subject: fd.get('subject') || S.user.subject, d: { k: fd.get('k'), title: fd.get('title').trim(), s: [0, 1, 2].map(i => fd.get('s' + i).trim()), need: fd.get('need').trim(), url, ...(fd.get('all') ? { all: true } : {}) } }), '🤝 나눴어요. 고마워요!')) { hbS().ed = null; render(); } };

/* ===================================================================
   8) 실시간 퀴즈
   =================================================================== */
const HQ_M = ['①', '②', '③', '④', '⑤', '⑥'], HQ = { t: 0, el: null, id: '', x: null, reps: [], pick: {} };
function hqRead(t) { return String(t).split(/\n\s*\n/).map(b => b.split('\n').map(s => s.trim()).filter(Boolean)).filter(b => b.length).map((b, n) => { const o = b.slice(1), a = o.findIndex(s => s.startsWith('*')); if (o.length < 2 || o.length > 6) throw new Error(`${n + 1}번 문항에 보기를 2개에서 6개까지 넣어 주세요.`); if (a < 0 || o.filter(s => s.startsWith('*')).length > 1) throw new Error(`${n + 1}번 문항의 정답 보기 하나 앞에 * 를 붙여 주세요.`); return { q: b[0].slice(0, 300), o: o.map(s => s.replace(/^\*\s*/, '').slice(0, 120)), a }; }); }
function quizStaff() {
  const z = hbS(), subj = hsSubj(), L = hbList('quiz').filter(x => S.user.role === 'teacher' || x.subject === subj);
  const form = z.ed === 'quiz' ? `<form class="card tkform" data-submit="hqSave" style="margin-bottom:12px"><b style="font-size:17px">🎮 새 퀴즈</b><div class="grid2">${hbSchF()}${hbSubjF()}</div><label class="field">제목<input name="title" required maxlength="80"></label><label class="field">문항 <span class="muted" style="font-weight:400">(첫 줄은 문제, 다음 줄부터 보기. 정답 앞에 *. 문항 사이는 한 줄 비우기)</span><textarea name="qs" rows="10" required placeholder="이차함수 y=x²의 그래프 모양은?\n직선\n*포물선\n원\n\n√16은?\n*4\n8"></textarea></label>${targetFields()}<div class="actions"><button class="btn primary">퀴즈 만들기</button><button type="button" class="btn" data-act="hbNo">취소</button></div></form>` : '<button class="btn primary big" data-act="hbNew" data-v="quiz" style="margin-bottom:12px">✚ 새 퀴즈</button>';
  return hbErrBox() + form + (L.length ? L.map(x => `<article class="card" style="margin-bottom:12px"><div class="tkhead"><span class="chip">${esc(x.subject)}</span><span class="chip">${esc(targetLabel(x))}</span>${['ask', 'show'].includes(x.d.st?.ph) ? '<span class="chip pub">진행 중</span>' : x.d.st?.ph === 'end' ? '<span class="chip">끝남</span>' : ''}<span class="muted" style="font-size:13px">${fmtDate(x.at)}</span></div><b class="tktitle">${esc(x.d.title)}</b><div class="muted">문항 ${x.d.qs.length}개</div><div class="tkfoot"><button class="btn primary sm" data-act="hqGo" data-id="${x.id}">${['ask', 'show', 'end'].includes(x.d.st?.ph) ? '이어서 보기' : '▶ 시작하기'}</button>${x.d.st?.ph ? `<button class="btn sm" data-act="hqAgain" data-id="${x.id}">처음부터 다시</button>` : ''}<button class="btn sm danger" data-act="hbDel" data-id="${x.id}">삭제</button></div></article>`).join('') : hbEmpty('퀴즈를 만들고 시작하면 학생이 할 일 화면에서 바로 들어와요.'));
}
const hqScore = (x, r) => Object.entries(x.d.st?.key || {}).filter(([i, a]) => r.d[i] === a).length;
function hqOpen(id) { HQ.id = id; HQ.x = hbItem(id); HQ.reps = []; HQ.pick = {}; HQ.fail = 0; if (!HQ.el) { HQ.el = document.createElement('div'); HQ.el.className = 'pres hq'; HQ.el.setAttribute('role', 'dialog'); HQ.el.setAttribute('aria-modal', 'true'); HQ.el.setAttribute('aria-label', '실시간 퀴즈'); document.body.append(HQ.el); document.body.classList.add('pe-open'); HQ.el.addEventListener('click', e => { const b = e.target.closest('[data-hq]'); if (b && !b.disabled) hqAct(b.dataset.hq, b.dataset.v); }); } hqDraw(); hqTick(); }
function hqClose() { clearTimeout(HQ.t); HQ.el?.remove(); HQ.el = null; HQ.id = ''; if (!PR.el) document.body.classList.remove('pe-open'); reload(); }
async function hqTick() { clearTimeout(HQ.t); const id = HQ.id; if (!id) return; if (!document.hidden) try { const [x, r] = await Promise.all([HB.one(id), HB.repsOf(id)]); if (HQ.id !== id) return; if (!x) { toast('퀴즈가 지워졌어요.'); return hqClose(); } const s = JSON.stringify([x.d.st, r.map(y => [y.u, y.d])]); HQ.x = x; HQ.reps = r; HQ.fail = 0; if (s !== HQ.sig) { HQ.sig = s; hqDraw(); } } catch (e) { if (++HQ.fail === 3) toast('연결이 느려요. 잠시만 기다려 주세요.'); } if (HQ.id === id) HQ.t = setTimeout(hqTick, HQ.x.d.st?.ph === 'end' ? 15000 : 2500); }
function hqDraw() {
  const x = HQ.x; if (!HQ.el || !x) return; const st = x.d.st || {}, i = st.i ?? 0, q = x.d.qs[i], N = x.d.qs.length, stu = hbSt(), bar = `<div class="prbar"><b>🎮 ${esc(x.d.title)}</b><span class="muted" style="color:#cbd5e1">${st.ph && st.ph !== 'end' ? `${i + 1} / ${N}` : ''}</span><span class="dsgap"></span>${stu ? '' : '<button class="btn sm" data-hq="fs">⛶ 전체 화면</button>'}<button class="btn sm" data-hq="close">닫기 ✕</button></div>`; let b = '';
  if (stu) { const me = HQ.reps.find(r => r.u === meKey()) || { d: {} }, got = HQ.pick[i] ?? me.d[i], key = st.key?.[i];
    b = !st.ph ? '<div class="hqbig">⏳<br>선생님이 곧 시작해요</div>' : st.ph === 'end' ? `<div class="hqbig">🏁<br>${N}문항 가운데 <b>${hqScore(x, me)}개</b> 맞혔어요</div>` : `<h2 class="hqq">${esc(q.q)}</h2><div class="hqo">${q.o.map((o, j) => `<button data-hq="pick" data-v="${j}" class="${got === j ? 'on' : ''}${st.ph === 'show' ? key === j ? ' ok' : got === j ? ' no' : '' : ''}" ${st.ph === 'ask' ? '' : 'disabled'}><b>${HQ_M[j]}</b> ${esc(o)}</button>`).join('')}</div><p class="hqs">${st.ph === 'show' ? got === key ? '🎉 맞았어요!' : got == null ? '이번에는 답하지 못했어요' : '아쉬워요. 다음 문항에서 만나요' : got == null ? '답을 눌러 주세요' : '냈어요. 정답을 보기 전까지 바꿀 수 있어요'}</p>`;
  } else { const n = HQ.reps.filter(r => i in r.d).length, all = hbStu(x).length;
    b = !st.ph ? `<div class="hqbig">학생에게 <b>할 일</b> 화면을 열라고 해 주세요<br><button class="btn primary big" data-hq="ask" data-v="0">첫 문항 시작 ▶</button></div>` : st.ph === 'end' ? (L => `<div class="hqbig">🏁 끝났어요<br>참여 ${HQ.reps.length}명 · 평균 ${HQ.reps.length ? (HQ.reps.reduce((a, r) => a + hqScore(x, r), 0) / HQ.reps.length).toFixed(1) : 0} / ${N}</div>${HQ.nm ? `<div class="hqrank">${L.map((r, j) => `<div><b>${j + 1}</b> ${esc(hbName(r.u))} <span>${hqScore(x, r)}개</span></div>`).join('')}</div>` : ''}<div class="prfoot" style="justify-content:center"><button class="btn" data-hq="nm">${HQ.nm ? '이름 가리기' : '학생별 결과 보기 (이름 나옴)'}</button></div>`)([...HQ.reps].sort((a, c) => hqScore(x, c) - hqScore(x, a)))
      : `<h2 class="hqq">${esc(q.q)}</h2><div class="hqo">${q.o.map((o, j) => { const k = HQ.reps.filter(r => r.d[i] === j).length; return `<button disabled class="${st.ph === 'show' && st.key?.[i] === j ? 'ok' : ''}"><b>${HQ_M[j]}</b> ${esc(o)}${st.ph === 'show' ? `<i style="width:${n ? k / n * 100 : 0}%"></i><em>${k}명</em>` : ''}</button>`; }).join('')}</div><div class="prfoot"><div class="prcap"><b>답한 학생 ${n}명</b><span>대상 ${all}명</span></div>${st.ph === 'ask' ? `<button class="btn primary" data-hq="show">정답 보기</button>` : i + 1 < N ? `<button class="btn primary" data-hq="ask" data-v="${i + 1}">다음 문항 ▶</button>` : '<button class="btn primary" data-hq="end">🏁 끝내기</button>'}</div>`; }
  HQ.el.innerHTML = bar + b;
}
async function hqAct(a, v) {
  const x = HQ.x, i = x?.d.st?.i ?? 0; if (a === 'close') { if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); return hqClose(); } if (a === 'fs') return void (document.fullscreenElement ? document.exitFullscreen() : HQ.el.requestFullscreen?.())?.catch?.(() => { }); if (a === 'nm') { HQ.nm = !HQ.nm; return hqDraw(); }
  if (a === 'pick') { const old = HQ.pick[i]; HQ.pick[i] = +v; hqDraw(); try { await HB.answer(x.id, i, +v); } catch (e) { old == null ? delete HQ.pick[i] : HQ.pick[i] = old; toast(hbErr(e).message); hqDraw(); } return; }
  if (HQ.busy) return; HQ.busy = 1; try { await HB.step(x.id, a === 'ask' ? +v : i, a); HQ.sig = ''; await hqTick(); } catch (e) { toast(hbErr(e).message); } HQ.busy = 0;
}
const hqNow = () => hbSt() ? hbList('quiz').filter(x => x.open && ['ask', 'show'].includes(x.d.st?.ph)) : [];
const hqBanner = () => `<div id="hqBan">${hqNow().map(x => `<div class="card hqban"><b>🎮 ${esc(x.d.title)}</b><span class="muted">${esc(hbTea(x.byName))}의 퀴즈가 시작됐어요</span><button class="btn primary" data-act="hqGo" data-id="${x.id}">들어가기 ▶</button></div>`).join('')}</div>`;
// 학생이 '할 일'을 열어 둔 동안에만 5초마다 시작한 퀴즈가 있는지 살핌
setInterval(async () => { if (!S.user || !hbSt() || S.tab !== 'tasks' || HQ.id || document.hidden || hbS().err) return; try { const L = await HB.quizzes(), z = hbS(), k = l => JSON.stringify(l.map(x => [x.id, x.d.st?.ph])), a = k(hqNow()); z.items = [...z.items.filter(x => x.kind !== 'quiz'), ...L]; if (k(hqNow()) !== a && $('#hqBan')) $('#hqBan').outerHTML = hqBanner(); } catch { } }, 5000);
{ const _t = tasksStudent; tasksStudent = () => hqBanner() + (hbTodo().length ? `<div class="card hqban"><b>📋 답할 설문·신청서 ${hbTodo().length}개</b><button class="btn" data-act="tab" data-v="survey">보러 가기</button></div>` : '') + _t(); }
ACT.hqGo = el => hqOpen(el.dataset.id); ACT.hqAgain = el => armed(el, '받은 답이 지워져요. 한 번 더') && hbDo(() => HB.step(el.dataset.id, 0, 'ready'), '처음으로 돌렸어요.');
SUBMIT.hqSave = async f => { const fd = new FormData(f); let L; try { L = hqRead(fd.get('qs')); if (!L.length || L.length > 40) throw new Error('문항은 1개에서 40개까지 넣어 주세요.'); } catch (e) { return toast(e.message); } if (await hbDo(() => HB.save({ kind: 'quiz', ...hbTarget(fd), subject: fd.get('subject') || S.user.subject, d: { title: fd.get('title').trim(), qs: L.map(({ q, o }) => ({ q, o })) } }, { a: L.map(x => x.a) }), '🎮 퀴즈를 만들었어요.')) { hbS().ed = null; render(); } };
document.addEventListener('keydown', e => { if (HQ.id && e.key === 'Escape') hqClose(); });

/* --- 활동 내기 화면에 새 단추 3개 --- */
{ const _t = tasksStaff; tasksStaff = function () { const v = S.tkView || 'list', d = document.createElement('div'); d.innerHTML = _t(); const p = d.querySelector('.pills'), tpl = p?.querySelector('[data-v=tpl]'); if (tpl) tpl.textContent = '🎁 활동·수업 나눔';
  const extra = [['quiz', '🎮 실시간 퀴즈'], ['sim', '🧮 비슷한 문제']].map(([k, l]) => `<button class="pill${v === k ? ' on' : ''}" data-act="tkView" data-v="${k}" aria-pressed="${v === k}">${l}</button>`).join(''); tpl ? tpl.insertAdjacentHTML('beforebegin', extra) : p?.insertAdjacentHTML('beforeend', extra);
  const mp = S.user.role === 'master' && ['quiz', 'sim'].includes(v) ? `<div class="pills" style="margin-bottom:10px">${CONFIG.SUBJECTS.map(x => hbPill('tkSubj', x, staffSubject(), esc(x))).join('')}</div>` : '';
  if (v === 'quiz' || v === 'sim') return p.outerHTML + mp + (v === 'quiz' ? quizStaff() : simStaff()); if (v === 'tpl') p.insertAdjacentHTML('afterend', shareHTML()); return d.innerHTML; }; }
{ const _v = ACT.tkView; ACT.tkView = (...a) => { hbS().ed = null; hbS().open = ''; return _v(...a); }; const _b = ACT.tab; ACT.tab = (...a) => { const z = hbS(); z.ed = null; z.qs = null; z.open = ''; z.taken = {}; return _b(...a); }; }

/* ===================================================================
   2) 발표 화면: 이름 가리고 풀이 나란히 비교
   =================================================================== */
const HC_L = ['가', '나', '다', '라'];
{ const _r = presRender, _a = presAct;
  presRender = function () {
    const p = S.pres; if (!p?.cmp) { _r(); if (p?.files?.length > 1) PR.el.querySelector('[data-pr=pick]')?.insertAdjacentHTML('beforebegin', '<button class="btn sm" data-pr="cmp">⚖️ 나란히 비교</button>'); return; }
    const c = p.cmp, L = c.ids.map(i => p.files.find(f => f.id === i));
    PR.el.innerHTML = `<div class="prbar"><b>⚖️ 풀이 비교</b><span class="dsgap"></span>${c.on ? `<label style="color:#fff">위쪽 가리기 <select data-hc="hide">${opts([[0, '안 가림'], [10, '조금'], [20, '보통'], [30, '많이']], c.hide)}</select></label><button class="btn sm" data-pr="cmpMix">🔀 순서 섞기</button><button class="btn sm" data-pr="cmpName">${c.nm ? '이름 가리기' : '누구 풀이인지 보기'}</button><button class="btn sm" data-pr="cmpPick">다시 고르기</button>` : `<button class="btn primary sm" data-pr="cmpGo" ${c.ids.length < 2 ? 'disabled' : ''}>비교하기 (${c.ids.length})</button>`}<button class="btn sm" data-pr="fs">⛶ 전체 화면</button><button class="btn sm" data-pr="cmpOff">돌아가기</button></div>
     ${c.on ? `<div class="hcg n${L.length}">${L.map((f, i) => `<figure><figcaption>${HC_L[i]}${c.nm ? ` · ${esc(userName(f.owner))}` : ''}</figcaption><div class="hcb"><div><img data-pf="${f.id}" alt="${HC_L[i]} 풀이" style="clip-path:inset(${c.hide}% 0 0 0)"></div></div></figure>`).join('')}</div>` : `<p style="color:#fff;text-align:center;margin:10px">비교할 풀이를 2개에서 4개까지 골라 주세요. 이름은 보이지 않아요.</p><div class="prpick">${p.files.map((x, i) => `<button class="prthumb${c.ids.includes(x.id) ? ' on' : ''}" data-pr="cmpTog" data-v="${x.id}"><img data-pf="${x.id}" alt=""><span>작품 ${i + 1}</span></button>`).join('')}</div>`}`;
    PR.el.querySelector('[data-hc=hide]')?.addEventListener('change', e => { c.hide = +e.target.value; presRender(); });
    PR.el.querySelectorAll('img[data-pf]').forEach(async img => { const x = p.files.find(y => y.id === img.dataset.pf); if (x) try { img.src = await Store.url(x); } catch { } });
  };
  presAct = function (a, v) { const p = S.pres, c = p?.cmp; if (!p || !/^cmp/.test(a)) return p?.cmp && a === 'step' ? undefined : _a(a, v);
    if (a === 'cmp') p.cmp = { ids: [], on: false, nm: false, hide: 20 }; else if (a === 'cmpOff') p.cmp = null; else if (a === 'cmpTog') { if (c.ids.includes(v)) c.ids = c.ids.filter(i => i !== v); else if (c.ids.length < 4) c.ids.push(v); else return toast('4개까지 고를 수 있어요.'); } else if (a === 'cmpPick') c.on = c.nm = false; else if (a === 'cmpName') c.nm = !c.nm;
    else { for (let i = c.ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [c.ids[i], c.ids[j]] = [c.ids[j], c.ids[i]]; } c.on = true; c.nm = false; } presRender(); };
}

/* ===================================================================
   3) 학생: 내 풀이를 말로 설명하기 (1분)
   =================================================================== */
const htPlay = f => hbS().talk.has(f.id) ? `<button type="button" class="btn sm" data-act="htPlay" data-id="${f.id}">▶ ${S.user.id === f.owner ? '내 설명 듣기' : '학생 설명 듣기'} (${hbS().talk.get(f.id)}초)</button>` : '';
function htBox(f) {
  if (S.rec?.id === 'talk:' + f.id) return '<div class="card stux"><b>🎙️ 내 풀이 설명하기</b><div><span class="rec">⏺ 녹음 중 <b id="recT">0</b>초 / 60초</span> <button type="button" class="btn sm danger" data-act="recStop">멈추고 저장</button></div></div>';
  const has = hbS().talk.has(f.id), lock = lockedForMe(f) || (f.note || f.hasVoice || f.score); if (lock && !has) return '';
  return `<div class="card stux"><b>🎙️ 내 풀이 설명하기</b><p class="muted" style="margin:2px 0">어떻게 풀었는지 1분 동안 말해 보세요. 담당 선생님만 들어요.</p><div class="actions">${htPlay(f)}${lock ? '' : `<button type="button" class="btn sm${has ? '' : ' primary'}" data-act="htRec" data-id="${f.id}">${has ? '다시 녹음하기' : '녹음 시작'}</button>${has ? `<button type="button" class="btn sm" data-act="htDel" data-id="${f.id}">지우기</button>` : ''}`}</div></div>`;
}
{ const _e = stuExtras; stuExtras = (f, bun) => _e(f, bun) + (f && !hbS().err ? htBox(f) : ''); const _m = moreStaff; moreStaff = f => (hbS().talk.has(f.id) ? `<div class="scorebox"><b>🎙️ 학생이 말로 설명했어요</b><div>${htPlay(f)}</div></div>` : '') + _m(f); }
Object.assign(ACT, {
  // 녹음은 음성 피드백과 같은 녹음기를 씀. 저장하는 곳만 다름
  htRec: async el => { const id = el.dataset.id; if (S.rec) return toast('다른 녹음을 먼저 멈춰 주세요.'); await recStart('talk:' + id); HB.t0 = Date.now(); },
  htPlay: async el => { try { const d = await HB.talkGet(el.dataset.id); if (!d) return toast('녹음을 찾지 못했어요.'); await new Audio(d).play(); } catch { toast('소리를 들려주지 못했어요.'); } },
  htDel: el => armed(el, '한 번 더 누르면 지움') && hbDo(() => HB.talkSet(el.dataset.id, null), '녹음을 지웠어요.'),
});
{ const _v = Store.setVoice; Store.setVoice = async function (id, data, by) { if (!String(id).startsWith('talk:')) return _v.call(this, id, data, by); await HB.talkSet(id.slice(5), data, Math.min(60, Math.max(1, Math.round((Date.now() - HB.t0) / 1000)))); HB.saved = 1; };
  const _t = toast; toast = m => _t(HB.saved && m === '음성 피드백을 저장했어요.' ? (HB.saved = 0, '🎙️ 내 설명을 저장했어요.') : m); }

/* ===================================================================
   왼쪽 도움말과 사용 설명서 (MANUAL 하나를 함께 씀): 새 기능 8가지와 2026-12-25에 바뀐 규칙
   =================================================================== */
{ const M = k => MANUAL.find(m => m.k === k), sec = (k, r, h) => M(k)?.s.find(x => x.r === r && (!h || (x.h || '').includes(h))), tip = (s, ...t) => s && (s.tip = s.tip || []).push(...t), li = (s, ...t) => s?.l.push(...t), sw = (s, a, b) => { if (s) s.l = s.l.map(t => t.includes(a) ? b : t); };
  const HS = HS_LOCK ? 'master' : null, after = (k, ...m) => MANUAL.splice(MANUAL.findIndex(x => x.k === k) + 1, 0, ...m);
  after('notice',
    { k: 'survey', icon: '📋', t: '설문·신청서', s: [
      { r: 'student', d: '선생님이 보낸 설문, 신청서, 동의서에 답하는 곳이에요.', h: '이렇게 써요', l: ['답을 고르거나 쓰고 **내기**를 누릅니다. 빨간 * 표시가 있는 문항은 꼭 답해야 해요.', '마감 전에는 **고쳐서 다시 내기**로 바꿀 수 있어요.'], tip: ['**🙈 이름 없이 받는 설문**은 누가 무엇을 썼는지 선생님도 볼 수 없어요.'] },
      { r: 'staff', d: '학생에게 묻고, 신청과 동의를 받는 곳이에요.', h: '만들기', l: ['**✚ 새 설문·신청서**를 누르고 **신청서**, **동의서**, **수업 설문** 같은 시작 틀을 고릅니다.', '문항을 고치고 **＋** 단추로 더 넣어요. 보기는 한 줄에 하나씩 적어요.', '대상 학년·반과 마감일을 정하고 **학생에게 보내기**를 누릅니다.'], tip: ['**이름을 받지 않기**를 켜면 누가 냈는지만 보이고, 답은 5명이 낸 뒤부터 나와요.'] },
      { r: 'staff', h: '결과 보기', l: ['**결과 보기**를 누르면 문항마다 몇 명이 골랐는지와 아직 안 낸 학생이 나와요.', '**📗 엑셀로 받기**로 내려받고, 다 받았으면 **마감하기**를 누릅니다.'] } ] },
    { k: 'meet', icon: '🗓️', t: '상담 예약', s: [
      { r: 'student', d: '선생님과 상담할 시간을 고르는 곳이에요.', h: '이렇게 써요', l: ['비어 있는 시간을 누르면 바로 예약돼요. **마감**은 다른 학생이 먼저 고른 시간이에요.', '바꾸려면 다른 시간을 두 번 누르고, 못 가면 **취소하기**를 누릅니다.'], tip: ['누가 어느 시간을 골랐는지는 친구에게 보이지 않아요.'] },
      { r: 'staff', d: '상담할 수 있는 시간을 열고 학생의 예약을 받는 곳이에요.', h: '이렇게 써요', l: ['**✚ 상담 시간 열기**에서 날짜, 시작과 끝, **한 사람 시간**을 넣으면 칸이 저절로 나뉘어요.', '다른 날은 만든 뒤 **시간 더 넣기**로 넣어요.', '쓸 수 없는 칸은 **닫기**, 예약을 물리려면 **예약 취소**를 누릅니다.'], tip: ['상담 내용은 이 사이트에 적지 않아요. 시간과 이름만 남아요.', '예약을 취소해도 학생에게 알림이 가지 않으니 따로 알려 주세요.'] } ] });
  after('portfolio', { k: 'pick', icon: '🎯', t: '과목 고르기', s: [
    { hs: 1, r: HS || 'student', d: '다음 학기 선택 과목을 고르고 3년 계획을 세우는 곳이에요.', h: '학생', l: ['**🎯 과목 고르기**에서 묶음마다 정해진 수만큼 고르고 **이대로 내기**를 누릅니다.', '담임 선생님이 **확인**하기 전까지는 바꿀 수 있어요.', '**🗺️ 3년 과목 계획표**에서는 여섯 학기를 미리 짜 보고 학점을 확인해요. 실제 신청과는 따로예요.'] },
    { hs: 1, r: HS || 'staff', d: '선택 과목 신청을 받고 담임 선생님이 확인하는 곳이에요.', h: '학교 관리자와 담임', l: ['학교 관리자는 **✚ 과목 고르기 열기**에서 **편성표에서 가져오기**로 선택 묶음을 채우고 대상과 마감일을 정해요.', '담임 선생님은 **우리 반 보기**에서 학생이 고른 과목을 보고 **확인**을 누릅니다.', '**📗 분반 실행용 엑셀 받기**로 받은 파일은 고교학점제 설정의 **분반 실행**에 그대로 올릴 수 있어요.'], tip: HS_LOCK ? ['고교학점제 메뉴와 함께 잠겨 있어서 지금은 마스터만 볼 수 있어요.'] : [] } ] });
  // 활동 내기 안의 새 화면
  const T = M('tasks'), tpl = T?.s.find(x => x.v === 'tpl');
  T?.s.splice(1, 0, { r: 'student', h: '🎮 실시간 퀴즈', l: ['이 화면을 열어 두면 선생님이 퀴즈를 시작할 때 **들어가기 ▶**가 나와요.', '답은 선생님이 정답을 보여 주기 전까지 바꿀 수 있어요. 점수는 나와 선생님만 봐요.'] });
  T?.s.push(
    { r: 'staff', v: 'quiz', h: '🎮 실시간 퀴즈', l: ['**✚ 새 퀴즈**에서 문항을 적어요. 첫 줄은 문제, 다음 줄부터 보기, 정답 앞에는 *****를 붙이고 문항 사이는 한 줄 비웁니다.', '**▶ 시작하기**로 전자칠판에 띄우고, 학생에게 **할 일** 화면을 열라고 해 주세요.', '**정답 보기**를 누르면 보기마다 몇 명이 골랐는지 나와요. **다음 문항 ▶**으로 넘어갑니다.', '끝나면 **학생별 결과 보기**로 맞힌 개수를 확인해요.'], tip: ['학생별 결과에는 이름이 나오니 전자칠판에서는 조심해서 눌러 주세요.'] },
    { r: 'staff', v: 'sim', h: '🧮 비슷한 문제', l: ['**✚ 비슷한 문제 넣기**에서 단원, 차시, 문제, 정답, 풀이를 넣어요.', '학생의 **오답 모음** 아래에 나오고, 같은 차시에서 틀린 학생에게는 맨 위에 보여요.', '학생이 맞히거나 세 번 틀리면 풀이가 보여요. 몇 명이 풀고 맞혔는지는 여기서 확인해요.'], tip: ['문제집이나 시험지의 문제를 그대로 옮기지 말고 숫자나 상황을 바꿔 넣어 주세요.'] });
  if (tpl) { tpl.h = '🎁 활동·수업 나눔'; tpl.l.unshift('**🤝 수업 나눔터**: **✚ 내 수업 나누기**에서 도입·전개·정리와 준비물을 적어 다른 선생님과 나눠요. **읽기**로 보고 **📥 내 활동으로 가져오기**로 가져와요. 다른 학교에도 보일지는 직접 골라요.'); }
  const li1 = T?.s.find(x => x.v === 'list'); tip(li1, '발표 화면의 **⚖️ 나란히 비교**로 풀이 2~4개를 이름 없이 견줘요. **위쪽 가리기**로 사진에 적힌 이름을 덮고, 다 덮였는지 먼저 확인해 주세요.', '**➖ 과목 뺌**은 학생이 내 과목에서 이 과목을 뺐다는 뜻이에요. 안 낸 학생 수에는 들어가지 않아요.');
  tip(T?.s.find(x => x.v === 'rubric'), '기준표를 고쳐도 이미 매긴 평가는 매길 때 기준 그대로 남아요.');
  tip(T?.s.find(x => x.v === 'group'), '모둠 작품에 쓴 피드백은 모둠원 모두에게 보여요.');
  // 바뀐 규칙
  li(sec('wrong', 'student'), '아래 **🧮 비슷한 문제로 다시 풀기**에서 선생님이 넣은 문제를 풀어요. 맞히거나 세 번 틀리면 풀이가 보여요.');
  const fs = sec('files', 'student') || M('files')?.s[0]; li(fs, '파일을 누르고 **🎙️ 내 풀이 설명하기**에서 어떻게 풀었는지 1분까지 녹음할 수 있어요. 담당 선생님만 들어요.'); tip(fs, '선생님이 글, 음성, 기준표로 답하면 **💬 피드백 있음**이라고 나와요. 모둠 작품의 피드백은 모둠원 모두가 봐요.');
  const fb = sec('list', 'teacher', '피드백'); li(fb, '**🎙️ 학생이 말로 설명했어요**가 보이면 **▶ 학생 설명 듣기**로 풀이 설명을 들어요.', '탐구 보고서 초안은 교과 선생님이 내용을 확인하고 **✅ 학생에게 공개**를 누를 수 있어요.'); tip(fb, '생활기록부 담당은 다른 교과 자료를 보기만 할 수 있어요. 점수와 피드백은 그 교과 선생님이 써요.');
  const bd = sec('board', 'staff'); li(bd, '발표 화면의 **⚖️ 나란히 비교**에서 풀이 2~4개를 골라 이름 없이 함께 보여 줘요.');
  tip(M('record')?.s.find(x => x.l && x.d), '교과 선생님 칸과 생활기록부 담당 칸이 따로예요. 서로의 글은 보기만 하고 덮어쓰지 않아요.');
  li(sec('approve', 'teacher'), '**⚠️ 같은 자리** 표시가 나오면 같은 학년·반·번호를 쓰는 학생이 이미 있어요. 번호가 맞는지 확인하고, 맞으면 한 번 더 눌러 승인합니다.');
  const ab = sec('after', 'staff'); sw(ab, '방과후 총괄 선생님이 **승인**', '방과후 총괄 선생님이 **승인**하면 학생에게 보여요. 총괄 선생님이 연 강좌는 학교 관리자가 승인해요.');
  li(ab, '반려되면 **✏️ 고쳐서 다시 신청**을 누릅니다. 승인된 뒤에 프로그램명·학기·정원·계획 시간·운영 날짜·대상 학년을 바꾸면 다시 승인을 받아요.'); tip(ab, '방과후 권한이 빠진 선생님은 예전에 연 강좌를 보기만 할 수 있어요.', '기다리는 학생이 있으면 빈자리가 나도 새로 신청한 학생은 대기 맨 뒤로 가요.');
  tip(sec('perms', 'staff'), '**교과** 권한을 끄면 학생 자료와 점수를 볼 수 없어요. **생활기록부 담당**은 학교 학생 자료를 보기만 해요.');
  li(sec('school', 'staff', '학생'), '학교를 떠난 학생은 **전출**, 학년 전체는 아래 **🎓 졸업·전출 정리**에서 처리해요. 명단에서 빠지고 로그인할 수 없지만 자료는 남고, **되돌리기**도 돼요.');
}

/* ===================================================================
   메뉴·새 소식·모양
   =================================================================== */
window.HUBM = { survey: surveyPage, meet: meetPage, pick: pickPage };
HOME_CARDS.push(
  { tab: 'survey', icon: '📋', title: '설문·신청서', desc: '설문과 신청서, 동의서를 주고받아요.', roles: ['student', 'teacher', 'master'], badge: () => { const n = hbTodo().length; return n ? `답할 설문 ${n}개` : ''; } },
  { tab: 'meet', icon: '🗓️', title: '상담 예약', desc: '선생님과 상담할 시간을 정해요.', roles: ['student', 'teacher', 'master'] },
  { tab: 'pick', icon: '🎯', title: '과목 고르기', desc: '다음 학기 과목을 고르고 3년 계획을 세워요.', roles: ['student', 'teacher', 'master'], locked: HS_LOCK, can: () => S.user.role === 'master' || !!cgSchool() });
MENU_G.find(g => g[0] === 'life')[4].splice(1, 0, 'survey', 'meet'); MENU_G.find(g => g[0] === 'rec')[4].push('pick');
{ const _n = moreNews; moreNews = () => { const o = _n(); if (hbSt()) { hbTodo().slice(0, 3).forEach(x => o.push(['📋', `답할 설문: ${x.d.title}`, 'survey', ''])); const m = hbList('meet').find(x => hbLive(x) && !hbMy(x.id) && x.d.slots.some(s => s.d >= today())); if (m) o.push(['🗓️', `상담 시간을 고를 수 있어요: ${m.d.title}`, 'meet', '']);
  for (const x of hbList('meet')) { const s = x.d.slots[hbMy(x.id)?.slot]; if (s && s.d >= today()) o.push(['🗓️', `상담 ${hbDay(s.d)} ${s.t}${x.d.place ? ' · ' + x.d.place : ''}`, 'meet', '']); } } return o; }; }
document.head.insertAdjacentHTML('beforeend', `<style>
.hfq{border:1px solid var(--line2);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:8px;margin-bottom:10px}.hfqh{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.hfqh b{flex:1}.hfq textarea,.hfq input[data-k=q],.hsa{width:100%;box-sizing:border-box;border:1.5px solid var(--line2);border-radius:12px;padding:10px 14px;font:inherit;background:#fff;color:var(--ink)}
.hfa{display:flex;flex-direction:column;gap:14px;margin-top:10px}.hfo{display:flex;flex-direction:column;gap:8px}.hfo .chk{font-size:16px;font-weight:400}.hfr{display:flex;flex-direction:column;gap:14px;margin:8px 0}.hfr p{margin:0}
.hmme{background:var(--blue-bg);border-radius:12px;padding:10px 14px;margin:8px 0}.hmday{margin-top:12px}.hmday .pills{margin-top:6px}.hmday .pill:disabled:not(.on){opacity:.45}
.hpgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:10px 0}.hpt{border:1px solid var(--line2);border-radius:14px;padding:12px;min-width:0}.hpth{display:flex;justify-content:space-between;margin-bottom:6px}.hpc{padding:2px 0}.hpg{border-top:1px solid var(--line);margin-top:8px;padding-top:8px}.hpg .chk{margin-top:4px;font-weight:400}
.hso{margin:4px 0 8px;padding-left:24px}.hsok{color:#157347;font-weight:700}.hsno{color:#B4540A;font-weight:700}
.hqban{display:flex;flex-direction:row;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px;border-color:var(--blue)}.hqban .btn{margin-left:auto}
.hq{overflow:auto}.hq .prfoot{margin-top:auto}.hqq{color:#fff;text-align:center;font-size:clamp(22px,4vw,44px);margin:auto 16px 12px;white-space:pre-wrap;word-break:keep-all}.hqo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr));gap:12px;padding:12px 16px;width:100%;max-width:1200px;margin:0 auto;box-sizing:border-box}
.hqo button{position:relative;overflow:hidden;min-height:72px;border-radius:18px;border:3px solid transparent;background:#fff;color:#1b2733;font-size:clamp(17px,2.2vw,26px);text-align:left;padding:12px 18px}.hqo button.on{border-color:#5B9BE6;background:#E3F0FF}.hqo button.ok{border-color:#2E9E5B;background:#DDF5E4}.hqo button.no{border-color:#D9534F;background:#FDE7E6}.hqo i{position:absolute;left:0;bottom:0;height:6px;background:#2E7BD6}.hqo em{float:right;font-style:normal;font-weight:700}
.hqs{color:#fff;text-align:center;font-size:18px;margin:8px 0 auto}.hqbig{color:#fff;text-align:center;font-size:clamp(20px,3vw,32px);line-height:1.7;margin:auto}.hqrank{color:#fff;max-width:560px;width:100%;margin:0 auto;overflow:auto;padding:0 16px;box-sizing:border-box}.hqrank div{display:flex;gap:12px;padding:8px 0;border-bottom:1px solid #ffffff30}.hqrank span{margin-left:auto}
.hcg{flex:1;min-height:0;display:grid;gap:10px;padding:10px;grid-template-columns:1fr 1fr}.hcg.n3{grid-template-columns:repeat(3,minmax(0,1fr))}.hcg.n4{grid-template-rows:1fr 1fr}.hcg figure{margin:0;min-width:0;min-height:0;display:flex;flex-direction:column}.hcg figcaption{color:#fff;font-weight:700;font-size:20px;text-align:center;padding-bottom:4px}.hcb{flex:1;min-height:0;display:flex;justify-content:center;align-items:center}.hcb>div{position:relative;max-width:100%;max-height:100%;height:100%;display:flex;justify-content:center;align-items:center}.hcb img{display:block;max-width:100%;max-height:100%;object-fit:contain}
@media (max-width:760px){.hpgrid{grid-template-columns:1fr}.hcg,.hcg.n3{grid-template-columns:1fr;overflow:auto;grid-template-rows:none}.hqo button{min-height:60px}}
</style>`);
