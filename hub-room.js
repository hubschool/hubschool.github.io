/* 2026-12-25 공부방: 도서관·독서실 책상에 앉은 1인칭 화면. hub-record.js 다음에 불러옴(같은 이름 공간을 씀).
   화면은 room/index.html을 전체 화면 iframe으로 띄우고, 메모·프린트는 window.HUBROOM으로 주고받음. 나가도 iframe을 숨기기만 해서 음악이 이어짐.
   DB: room_memos(쓴 사람만) — migration_room_1225.sql */
const RM_VER = 1, RM_C = { y: '#ffe98f', p: '#ffc3cb', m: '#c9ecd0' };
const rmS = () => S.room ||= { memos: null, err: '', busy: null };
const rmErr = e => new Error(/room_memos/.test(e?.message || '') && /exist|find|schema cache/i.test(e.message) ? '메모를 담을 표가 아직 없어요. 마스터에게 알려 주세요.' : /row-level security/.test(e?.message || '') ? '메모는 300장까지 붙일 수 있어요. 오래된 메모를 떼어 주세요.' : e?.message || String(e));
const rmSort = L => L.sort((a, b) => b.at - a.at);
const RMB = CONFIG.MODE === 'supabase' ? {
  t: () => Store.client().from('room_memos'), async q(p) { const { data, error } = await p; if (error) throw rmErr(error); return data; },
  async load() { return (await this.q(this.t().select('id,color,body,created_at').order('created_at', { ascending: false }).limit(300))).map(r => ({ id: r.id, c: r.color, t: r.body, at: Date.parse(r.created_at) })); },
  save(m) { const row = { color: m.c, body: m.t }; return this.q(m.id ? this.t().update(row).eq('id', m.id) : this.t().insert(row)); }, del(id) { return this.q(this.t().delete().eq('id', id)); },
} : {
  put(fn) { const d = LocalStore.data(), k = meKey(); d.room ||= {}; d.room[k] = fn(d.room[k] || []); LocalStore.save(d); }, async load() { return rmSort([...((LocalStore.data().room || {})[meKey()] || [])]); },
  async save(m) { this.put(L => m.id ? L.map(x => x.id === m.id ? { ...x, c: m.c, t: m.t } : x) : [...L, { id: uid(), c: m.c, t: m.t, at: Date.now() }]); }, async del(id) { this.put(L => L.filter(x => x.id !== id)); },
};
const rmLoad = async () => { const z = rmS(); try { z.memos = await RMB.load(); z.err = ''; } catch (e) { console.warn('공부방', e); z.err = rmErr(e).message; z.memos ||= []; } return z.memos; };
// 내가 올린 것 모두(지난 학년도까지). 한 번에 올린 사진 묶음은 한 묶음으로, 새것부터
const rmDate = t => { const d = new Date(t); return `${d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '년 '}${d.getMonth() + 1}월 ${d.getDate()}일`; };
const rmTitle = f => { const l = lessonOf(f), n = String(f.name || '').replace(/\.[a-z0-9]{1,5}$/i, '').trim(); return f.type === 'worksheet' && l ? `${l.no}차시 ${l.title || ''}`.trim() : !n || /^(img|image|photo|dsc|kakaotalk|screenshot|스크린샷|p?\d)[\d_\-\s().:a-z]*$/i.test(n) ? TYPES[f.type] || '올린 자료' : n; };
const rmPrints = () => groupEntries((S.rawFiles || S.files || []).filter(f => f.owner === S.user.id && !f.superseded).sort((a, b) => b.createdAt - a.createdAt || (a.order || 0) - (b.order || 0)))
  .map(g => { const f = g[0]; return { s: f.subject || '기타', t: rmTitle(f), k: TYPES[f.type] || '', d: rmDate(f.createdAt), p: g.map(x => ({ id: x.id, doc: isDocFile(x) ? docType(fileExt(x))[1].label : '' })) }; });

let rmBox = null, rmNow = '';
const rmOpenNow = () => !!rmBox && !rmBox.hidden;
const rmWin = () => rmBox?.querySelector('iframe')?.contentWindow;
function rmPill() { let e = document.getElementById('rmPill'); const on = rmBox && rmBox.hidden && rmNow; if (!on) return e?.remove();
  if (!e) { e = document.createElement('div'); e.id = 'rmPill'; e.innerHTML = '<button type="button" data-r="o" title="공부방으로 가기"></button><button type="button" data-r="x" aria-label="공부방 소리 끄기">✕</button>'; e.onclick = v => { const r = v.target.closest('[data-r]')?.dataset.r; if (r === 'o') rmOpen(); if (r === 'x') rmWin()?.ROOM?.quiet(); }; document.body.append(e); }
  e.firstChild.textContent = '♪ ' + rmNow; }
function rmShow(v) { rmBox.hidden = !v; document.documentElement.classList.toggle('rmlock', v); rmPill(); if (v) { rmWin()?.ROOM?.refresh(); rmBox.firstChild.focus(); } else { rmWin()?.ROOM?.home(); if (S.user && S.tab === 'room') render(); } }
async function rmOpen() {
  if (!S.user || rmOpenNow()) return; const z = rmS();
  if (!rmBox) { rmBox = document.createElement('div'); rmBox.id = 'rmBox'; rmBox.innerHTML = `<iframe title="공부방" src="room/index.html?v=${RM_VER}" allow="autoplay; fullscreen"></iframe>`; document.body.append(rmBox); }
  if (S.tab !== 'room') { navBusy = false; rmTab({ dataset: { v: 'room' } }); }
  history.pushState({ ...navState(), d: (history.state?.hub ? history.state.d : 0) + 1, room: 1 }, ''); rmShow(true);
  await rmLoad(); rmWin()?.ROOM?.refresh(); }
let rmAfter = null;
function rmExit(fn) { rmAfter = fn || null; if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); if (history.state?.room) history.back(); else rmHide(); }
function rmHide() { if (rmOpenNow()) rmShow(false); const f = rmAfter; rmAfter = null; if (f) setTimeout(f); }
function rmEnd() { if (!rmBox && !S.room) return; rmBox?.remove(); rmBox = null; rmNow = ''; S.room = null; document.documentElement.classList.remove('rmlock'); rmPill(); }
addEventListener('popstate', e => { if (!S.user) return; if (e.state?.room) { if (!rmOpenNow() && rmBox) rmShow(true); } else rmHide(); });
window.HUBROOM = {
  get uid() { return S.user ? meKey() : ''; }, memos: () => S.room?.memos || [],
  async save(m) { try { await RMB.save(m); } catch (e) { throw rmErr(e); } return rmLoad(); }, async del(id) { try { await RMB.del(id); } catch (e) { throw rmErr(e); } return rmLoad(); },
  prints: () => S.user ? rmPrints() : [], async url(id) { const f = byId(id); if (!f) return ''; try { return await Store.url(f); } catch { return ''; } },
  file(id) { const f = byId(id); if (!f) return; rmExit(() => { if (!S.files.some(x => x.id === id)) return toast('지난 학년도 자료예요. 위쪽 📅 학년도를 바꾸면 볼 수 있어요.'); rmTab({ dataset: { v: 'files' } }); S.filt.upSubject = f.subject; S.sel = id; render(); scrollTo(0, 0); }); },
  exit: () => rmExit(), playing(n) { rmNow = n || ''; rmPill(); },
};
const rmTab = ACT.tab; // 메뉴·홈 카드에서 누르면 바로 책상 앞으로, 나오면 메모 모음 화면
ACT.tab = (el, ...a) => { const r = rmTab(el, ...a); if (el?.dataset?.v === 'room' && S.user && S.tab === 'room') rmOpen(); return r; };
{ const _r = render; render = function (...a) { if (!S.user) rmEnd(); return _r.apply(this, a); }; }
function roomPage() {
  const z = rmS(); if (!z.memos && !z.busy) z.busy = rmLoad().then(() => { if (S.room) S.room.busy = null; if (S.tab === 'room' && !rmOpenNow()) render(); });
  const L = z.memos || [];
  return pageHead('🎧', '공부방', '책상 앞에 앉아 음악을 들으며 공부해요') + `<button type="button" class="card rmgo" data-act="rmGo"><img src="room/${LS.get('sr_place') === '"room"' ? 'room' : 'day'}.webp" alt=""><span>공부방 들어가기</span></button>
   ${z.err ? `<div class="card" style="margin:12px 0">⚠️ ${esc(z.err)}</div>` : ''}<h2 class="rmh">📌 내 메모 ${L.length ? L.length + '장' : ''}</h2>
   ${L.length ? `<div class="rmwall">${L.map(m => `<article style="background:${RM_C[m.c] || RM_C.y}"><p>${esc(m.t)}</p><footer><span>${rmDate(m.at)}</span><button type="button" class="linkbtn" data-act="rmDelM" data-id="${esc(m.id)}">떼기</button></footer></article>`).join('')}</div>` : `<div class="card"><div class="empty">${z.memos ? '아직 메모가 없어요. 공부방에서 포스트잇을 누르면 쓸 수 있어요.' : '메모를 가져오고 있어요.'}</div></div>`}<p class="muted">메모는 나만 볼 수 있어요.</p>`;
}
Object.assign(ACT, { rmGo: () => rmOpen(), rmDelM: async el => { if (!armed(el, '한 번 더 누르면 떼요')) return; try { await HUBROOM.del(el.dataset.id); toast('메모를 떼었어요.'); } catch (e) { toast(e.message); } render(); } });
window.HUBM.room = roomPage;
HOME_CARDS.push({ tab: 'room', icon: '🎧', title: '공부방', short: '공부방', desc: '도서관이나 독서실 책상에 앉아 음악을 들으며 공부하고, 메모도 붙여요.', roles: ['student', 'master'] });
MENU_G.find(g => g[0] === 'rec')[4].unshift('room');
{ const i = MANUAL.findIndex(m => m.k === 'journal'); MANUAL.splice(i < 0 ? MANUAL.length : i, 0, { k: 'room', icon: '🎧', t: '공부방', s: [{ r: 'all', d: '도서관이나 독서실 책상 앞에 앉은 화면에서 음악을 들으며 공부하는 곳이에요. 학생이 써요.', h: '이렇게 써요', l: [
  '메뉴에서 **공부방**을 누르면 책상 앞에 앉은 화면이 나와요. 책상 위의 물건을 눌러 보세요.', '**포스트잇**을 누르면 메모를 써요. 나온 뒤에도 이 화면의 **내 메모**에서 다시 볼 수 있어요.', '**책**을 누르면 지금까지 내가 올린 프린트와 활동지를 넘겨 봐요. 그림을 누르면 크게 나와요.', '**MP3**를 누르면 음악과 배경 소리를 골라요. 내 기기에 있는 음악 파일도 넣을 수 있어요.', '**시계**를 누르면 25분, 50분, 90분 중에 골라 공부 시간을 재요.', '오른쪽 위 **설정**에서 도서관과 독서실, 밝기, 전체 화면을 골라요.'],
  tip: ['**나가기**를 눌러도 음악은 이어져요. 화면 아래 **♪** 옆의 **✕**를 누르면 꺼져요.', '메모는 나만 볼 수 있어요. 넣은 음악 파일은 사이트에 올라가지 않아서, 새로 들어오면 다시 넣어야 해요.'] }] }); }
document.head.insertAdjacentHTML('beforeend', `<style>
#rmBox{position:fixed;inset:0;z-index:2147483000;background:#20140c}#rmBox[hidden]{display:block;visibility:hidden;pointer-events:none;z-index:-1}#rmBox iframe{width:100%;height:100%;border:0;display:block}.rmlock{overflow:hidden}
.rmgo{position:relative;display:block;width:100%;padding:0!important;overflow:hidden;cursor:pointer;font:inherit}.rmgo img{display:block;width:100%;height:min(46vw,340px);object-fit:cover;object-position:50% 60%}.rmgo span{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:#20140ce6;color:#fff3da;font-weight:700;font-size:17px;padding:13px 26px;border-radius:99px;white-space:nowrap}
.rmh{font-size:18px;margin:20px 0 10px}.rmwall{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}.rmwall article{color:#2f2a35;min-height:140px;padding:14px 14px 6px;border-radius:4px;box-shadow:0 8px 16px -10px #0006;display:flex;flex-direction:column}.rmwall p{margin:0;flex:1;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}.rmwall footer{display:flex;justify-content:space-between;align-items:center;font-size:13px}.rmwall footer button{min-height:44px;padding:0 4px;color:inherit;text-decoration:underline}
#rmPill{position:fixed;z-index:60;left:14px;bottom:16px;display:flex;background:#2b1c12;color:#fff3da;border-radius:99px;box-shadow:0 6px 18px #0004;max-width:70vw}#rmPill button{border:0;background:none;color:inherit;font:inherit;min-height:44px;padding:0 6px 0 16px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#rmPill button+button{padding:0 16px 0 10px;flex:none}@media(max-width:760px){#rmPill{bottom:calc(84px + env(safe-area-inset-bottom))}}@media print{#rmPill,#rmBox{display:none!important}}
</style>`);
