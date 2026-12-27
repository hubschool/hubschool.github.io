/* 메뉴 그림과 로고 (2026-12-27). 그림은 icons/menu.webp 한 장(가로 8칸), 순서는 IC3_K.
   그림을 바꾸면 IC3_V와 index.html 태그의 ?v=를 함께 올리기. 그림을 못 받으면 이모지가 그대로 나옴. */
(() => {
  const IC3_V = 1, N = 8;
  const IC3_K = 'accounts after app approve board cact cgs cgset cgt chreq credit feedback files g_cls g_rec g_site home journal lessons library list lmap lock meet menu mkstu mlab msg mysubj notice pick portfolio record report room school sheet sitefb stats survey swap tasks tmake todo vault wrong'.split(' ');
  const rows = Math.ceil(IC3_K.length / N);
  const ic = k => { const i = IC3_K.indexOf(k); return i < 0 ? '' : `<i class="ic3" style="background-position:${(i % N) / (N - 1) * 100}% ${Math.floor(i / N) / (rows - 1) * 100}%"></i>`; };
  const src = `icons/menu.webp?v=${IC3_V}`, logo = `icons/logo.webp?v=${IC3_V}`;
  const load = u => new Promise((ok, no) => { const im = new Image(); im.onload = ok; im.onerror = no; im.src = u; });
  Promise.all([load(src), load(logo)]).then(() => {
    const st = document.createElement('style');
    st.textContent = `.ic3{display:inline-block;width:1.4em;height:1.4em;vertical-align:-.35em;background:url("${src}") 0 0/${N * 100}% ${rows * 100}% no-repeat}
.hcard .hicon .ic3{width:1.62em;height:1.62em;vertical-align:0}.apqi .ic3{width:1.5em;height:1.5em}
.topbar .ti .ic3{margin:-.2em 0}.mgi .ti .ic3{width:1.45em;height:1.45em}
.logo{font-size:0!important;background:url("${logo}") center/contain no-repeat!important;box-shadow:none!important}
.topbar .logo{width:38px;height:38px}.loginlogo .logo{width:60px;height:60px}`;
    document.head.append(st);
    for (const c of HOME_CARDS) { const k = c.tab === 'tasks' && c.roles.includes('student') ? 'todo' : c.tab; if (ic(k)) c.icon = ic(k); }
    const g = { cls: 'g_cls', rec: 'g_rec', life: 'after', adm: 'school', site: 'g_site' };
    for (const x of MENU_G) if (g[x[0]]) x[1] = ic(g[x[0]]);
    const _t = topbarHTML;
    topbarHTML = function () { return _t.apply(this, arguments).replace('aria-hidden="true">🏠<', 'aria-hidden="true">' + ic('home') + '<').replace('aria-hidden="true">☰<', 'aria-hidden="true">' + ic('menu') + '<'); };
    if (S.user && !document.activeElement?.matches('input,textarea,select')) render();
  }).catch(() => { });
})();
