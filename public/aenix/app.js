(function(){
  const qs = (s)=>document.querySelector(s);
  const qsa = (s)=>Array.from(document.querySelectorAll(s));
  const state = {
    apiBase: localStorage.getItem('aenix_api_base') || '',
    siteKey: localStorage.getItem('aenix_site_key') || 'forrorandi.hu',
    token: localStorage.getItem('aenix_token') || '',
    role: localStorage.getItem('aenix_role') || '',
    refreshTimer: null,
    currentView: 'dashboard'
  };

  const els = {
    apiBase: qs('#apiBase'), siteKey: qs('#siteKey'), saveConfig: qs('#saveConfig'),
    loginView: qs('#loginView'), appView: qs('#appView'), loginForm: qs('#loginForm'), loginMsg: qs('#loginMsg'),
    username: qs('#username'), password: qs('#password'), refreshNow: qs('#refreshNow'), logoutBtn: qs('#logoutBtn'),
    pageTitle: qs('#pageTitle'), pageSub: qs('#pageSub'), lastRefresh: qs('#lastRefresh'),
    summaryCards: qs('#summaryCards'), revenueChart: qs('#revenueChart'), countChart: qs('#countChart'), recentPaidTable: qs('#recentPaidTable'), statusBars: qs('#statusBars'),
    sumupCards: qs('#sumupCards'), recentCheckoutsTable: qs('#recentCheckoutsTable'),
    dashboardView: qs('#dashboardView'), sumupView: qs('#sumupView'), anectaView: qs('#anectaView'),
    anectaToggle: qs('#anectaToggle'), emailToggle: qs('#emailToggle'), supportToggle: qs('#supportToggle'), saveAiControl: qs('#saveAiControl'), aiMsg: qs('#aiMsg'), anectaLog: qs('#anectaLog')
  };

  function fmtMoney(n){ return new Intl.NumberFormat('hu-HU').format(Number(n||0)) + ' Ft'; }
  function fmtNum(n){ return new Intl.NumberFormat('hu-HU').format(Number(n||0)); }
  function fmtTs(ts){ if(!ts) return '–'; return new Date(Number(ts)).toLocaleString('hu-HU'); }
  function setRefreshStamp(){ els.lastRefresh.textContent = new Date().toLocaleString('hu-HU'); }
  function saveCfg(){ state.apiBase = (els.apiBase.value||'').trim().replace(/\/+$/,''); state.siteKey = (els.siteKey.value||'').trim() || 'forrorandi.hu'; localStorage.setItem('aenix_api_base', state.apiBase); localStorage.setItem('aenix_site_key', state.siteKey); }
  function authHeaders(){ return state.token ? { Authorization:'Bearer ' + state.token } : {}; }
  async function api(path, opts={}){
    if(!state.apiBase) throw new Error('Nincs backend URL beállítva.');
    const res = await fetch(state.apiBase + path, { ...opts, headers:{ 'Content-Type':'application/json', ...(opts.headers||{}), ...authHeaders() } });
    const data = await res.json().catch(()=>({ ok:false, error:'invalid_json' }));
    if(!res.ok || data.ok === false) throw new Error(data.error || ('http_' + res.status));
    return data;
  }

  function renderCards(target, items){
    target.innerHTML = items.map(x => `<div class="panel card"><div class="k">${x.k}</div><div class="v">${x.v}</div><div class="s">${x.s||''}</div></div>`).join('');
  }

  function chartSvg(labels, values, colorClass){
    const w = 760, h = 260, padL = 42, padR = 12, padT = 14, padB = 28;
    const innerW = w - padL - padR, innerH = h - padT - padB;
    const max = Math.max(1, ...values.map(v => Number(v||0)));
    const pts = values.map((v,i)=>{
      const x = padL + (labels.length<=1 ? innerW/2 : (i/(labels.length-1))*innerW);
      const y = padT + innerH - (Number(v||0)/max)*innerH;
      return [x,y];
    });
    const line = pts.map((p,i)=>`${i?'L':'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const area = pts.length ? `${line} L${pts[pts.length-1][0].toFixed(1)},${padT+innerH} L${pts[0][0].toFixed(1)},${padT+innerH} Z` : '';
    const ticks = [0, .25, .5, .75, 1].map(t=>({ y: padT + innerH - innerH*t, value: Math.round(max*t) }));
    const xlabels = [0, Math.max(0, Math.floor((labels.length-1)/2)), Math.max(0, labels.length-1)].filter((v,i,a)=>a.indexOf(v)===i);
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      ${ticks.map(t=>`<line class="axis" x1="${padL}" y1="${t.y}" x2="${w-padR}" y2="${t.y}"/><text class="label" x="8" y="${t.y+4}">${fmtNum(t.value)}</text>`).join('')}
      <line class="axis" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT+innerH}"/>
      <line class="axis" x1="${padL}" y1="${padT+innerH}" x2="${w-padR}" y2="${padT+innerH}"/>
      <path class="area" d="${area}"></path>
      <path class="line ${colorClass||''}" d="${line}"></path>
      ${pts.map((p,i)=>`<circle class="point" cx="${p[0]}" cy="${p[1]}" r="3"></circle>`).join('')}
      ${xlabels.map(i=>`<text class="label" x="${pts[i]?pts[i][0]:padL}" y="${h-6}" text-anchor="middle">${(labels[i]||'').slice(5)}</text>`).join('')}
    </svg>`;
  }

  function renderTable(el, cols, rows){
    el.innerHTML = `<thead><tr>${cols.map(c=>`<th>${c.label}</th>`).join('')}</tr></thead><tbody></tbody>`;
    const tbody = el.querySelector('tbody');
    tbody.innerHTML = rows.map(r=>`<tr>${cols.map(c=>`<td>${c.render ? c.render(r[c.key], r) : (r[c.key] ?? '–')}</td>`).join('')}</tr>`).join('');
  }

  function renderStatusBars(t){
    const max = Math.max(1, t.paidCount||0, t.pendingCount||0, t.cancelledCount||0, t.failedCount||0);
    const rows = [
      ['Kifizetve', t.paidCount, 'green'],
      ['Függőben', t.pendingCount, 'yellow'],
      ['Megszakítva', t.cancelledCount, 'blue'],
      ['Hiba', t.failedCount, 'red']
    ];
    els.statusBars.innerHTML = rows.map(([label,val,klass])=>`<div class="bar-row"><div>${label}</div><div class="bar"><span class="${klass}" style="width:${Math.max(4, (Number(val||0)/max)*100)}%"></span></div><div>${fmtNum(val||0)}</div></div>`).join('');
  }

  async function loadOverview(){
    const data = await api(`/api/ceo/sumup/overview?siteKey=${encodeURIComponent(state.siteKey)}&days=30`);
    const t = data.totals || {};
    renderCards(els.summaryCards, [
      { k:'Mai bevétel', v:fmtMoney(t.todayRevenue), s:'ma beérkezett HUF' },
      { k:'Utolsó 7 nap', v:fmtMoney(t.last7Revenue), s:'hetente mennyi csöpög be' },
      { k:'Összes bevétel', v:fmtMoney(t.totalRevenue), s:'sumup fizetések összesen' },
      { k:'Átlag kosár', v:fmtMoney(t.avgBasket), s:'egy fizetésre jutó átlag' },
      { k:'Sikeres checkout', v:fmtNum(t.paidCount), s:`success rate: ${t.successRate}%` },
      { k:'Függőben', v:fmtNum(t.pendingCount), s:'anecta ezt figyeli' }
    ]);
    renderCards(els.sumupCards, [
      { k:'Fizetések száma', v:fmtNum(t.totalPayments), s:'SumUp paid események' },
      { k:'Kifizetett checkout', v:fmtNum(t.paidCount), s:'jóváírható és már lezárt' },
      { k:'Pending', v:fmtNum(t.pendingCount), s:'ellenőrzésre vár' },
      { k:'Megszakítva', v:fmtNum(t.cancelledCount), s:'user kiszállt vagy nem ment végig' }
    ]);
    els.revenueChart.innerHTML = chartSvg(data.labels||[], data.revenue||[], '');
    els.countChart.innerHTML = chartSvg(data.labels||[], data.paymentCounts||[], '');
    renderStatusBars(t);
    renderTable(els.recentPaidTable, [
      { key:'ts', label:'Idő', render:v=>fmtTs(v) },
      { key:'customerId', label:'User' },
      { key:'credits', label:'Kredit', render:v=>fmtNum(v) },
      { key:'amount', label:'Összeg', render:v=>fmtMoney(v) }
    ], (data.recentPaid||[]).slice(0,10));
    renderTable(els.recentCheckoutsTable, [
      { key:'createdAt', label:'Létrehozva', render:(v,r)=>fmtTs(r.paidAt || v) },
      { key:'customerId', label:'User' },
      { key:'credits', label:'Kredit', render:v=>fmtNum(v) },
      { key:'amount', label:'Összeg', render:v=>fmtMoney(v) },
      { key:'status', label:'Státusz' }
    ], data.recentCheckouts||[]);
    setRefreshStamp();
  }

  async function loadAiControl(){
    const data = await api('/api/admin/ai/control');
    const c = data.control || {};
    els.anectaToggle.checked = !!c.enabled;
    els.emailToggle.checked = !!c.emailAuto;
    els.supportToggle.checked = !!c.supportAuto;
    const logs = await api('/api/anecta/log');
    els.anectaLog.innerHTML = (logs.items||[]).slice(-20).reverse().map(x=>`<div class="log-item"><b>${fmtTs(x.ts)}</b><br>${x.type}<br><span class="muted">${escapeHtml(JSON.stringify(x.payload||{}).slice(0,240))}</span></div>`).join('') || '<div class="muted">Még csend van, mint egy lefagyott irányítótoronyban.</div>';
  }

  function escapeHtml(s){ return String(s||'').replace(/[&<>"']/g, c=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c])); }

  async function refreshAll(){
    await loadOverview();
    await loadAiControl();
  }

  function showApp(){ els.loginView.classList.add('hidden'); els.appView.classList.remove('hidden'); }
  function showLogin(){ els.appView.classList.add('hidden'); els.loginView.classList.remove('hidden'); }

  function setView(view){
    state.currentView = view;
    qsa('.nav-btn').forEach(b=>b.classList.toggle('active', b.dataset.view===view));
    els.dashboardView.classList.toggle('hidden', view!=='dashboard');
    els.sumupView.classList.toggle('hidden', view!=='sumup');
    els.anectaView.classList.toggle('hidden', view!=='anecta');
    const titles = { dashboard:'Áttekintés', sumup:'SumUp skálázás', anecta:'Anecta' };
    els.pageTitle.textContent = titles[view] || 'Aenix';
  }

  async function doLogin(ev){
    ev.preventDefault();
    try{
      saveCfg();
      els.loginMsg.textContent = 'Beléptetés...';
      const data = await fetch(state.apiBase + '/api/mod/login', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ username: els.username.value.trim(), password: els.password.value }) }).then(async r=>{
        const d = await r.json().catch(()=>({ ok:false, error:'invalid_json'}));
        if(!r.ok || d.ok===false || !d.token) throw new Error(d.error || 'login_failed');
        return d;
      });
      state.token = data.token; state.role = data.role || '';
      localStorage.setItem('aenix_token', state.token); localStorage.setItem('aenix_role', state.role);
      els.loginMsg.textContent = '';
      showApp();
      await refreshAll();
      startAutoRefresh();
    }catch(err){
      els.loginMsg.textContent = 'Belépés nem sikerült: ' + err.message;
    }
  }

  async function saveAi(){
    try{
      els.aiMsg.textContent = 'Mentés...';
      await api('/api/admin/ai/control', { method:'POST', body: JSON.stringify({ anectaOn: els.anectaToggle.checked, emailAuto: els.emailToggle.checked, supportAuto: els.supportToggle.checked }) });
      els.aiMsg.textContent = 'Mentve.';
      await loadAiControl();
    }catch(err){ els.aiMsg.textContent = 'Mentési hiba: ' + err.message; }
  }

  function logout(){ state.token=''; localStorage.removeItem('aenix_token'); localStorage.removeItem('aenix_role'); stopAutoRefresh(); showLogin(); }
  function startAutoRefresh(){ stopAutoRefresh(); state.refreshTimer = setInterval(()=>{ refreshAll().catch(()=>{}); }, 15000); }
  function stopAutoRefresh(){ if(state.refreshTimer){ clearInterval(state.refreshTimer); state.refreshTimer=null; } }

  function init(){
    els.apiBase.value = state.apiBase; els.siteKey.value = state.siteKey;
    els.saveConfig.addEventListener('click', ()=>{ saveCfg(); if(state.token){ refreshAll().catch(()=>{}); } });
    els.loginForm.addEventListener('submit', doLogin);
    els.refreshNow.addEventListener('click', ()=>refreshAll().catch(err=>alert(err.message)));
    els.logoutBtn.addEventListener('click', logout);
    els.saveAiControl.addEventListener('click', saveAi);
    qsa('.nav-btn').forEach(btn=>btn.addEventListener('click', ()=>setView(btn.dataset.view)));
    setView('dashboard');
    if(state.token && state.apiBase){ showApp(); refreshAll().then(startAutoRefresh).catch(err=>{ console.error(err); showLogin(); }); }
    else showLogin();
  }
  init();
})();
