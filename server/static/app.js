// ---- viewer mode guard -------------------------------------------------
// The server answers /api/mode. When it reports read_only, every mutating
// call is blocked here before it leaves the page, and the user sees one
// plain line instead of a broken button.
let SN_READONLY = true;
let SN_ADMIN = '';
function snNotice(msg) {
  let el = document.getElementById('sn-ro-bar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'sn-ro-bar';
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:9999;' +
      'background:#3a2a10;color:#f5d08a;border:1px solid #8a6a20;border-radius:10px;' +
      'padding:10px 16px;font:14px/1.5 system-ui;direction:rtl;box-shadow:0 6px 24px rgba(0,0,0,.45)';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.style.display = 'block';
  clearTimeout(window.__snRo);
  window.__snRo = setTimeout(() => { el.style.display = 'none'; }, 4000);
}
const _snFetch = window.fetch.bind(window);
window.fetch = function (url, opts) {
  const method = ((opts && opts.method) || 'GET').toUpperCase();
  if (SN_READONLY && method !== 'GET' && method !== 'HEAD') {
    snNotice('دي نسخة عرض — التعديل مقفول.');
    return Promise.resolve(new Response(JSON.stringify({ detail: 'read-only mode' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } }));
  }
  return _snFetch(url, opts);
};
_snFetch('api/mode').then(r => r.json()).then(d => {
  // The one-time link sets an HttpOnly admin cookie; the server tells this
  // browser whether it holds it. With it, the page behaves like the owner's.
  SN_READONLY = d.viewer_can_write ? false : !!d.read_only;
  if (!SN_READONLY) return;
  const bar = document.createElement('div');
  bar.style.cssText = 'background:#1b2430;border-bottom:1px solid #2c3a4a;color:#9fb3c8;' +
    'padding:8px 14px;font:13px/1.5 system-ui;direction:rtl;text-align:center';
  bar.textContent = 'نسخة عرض: البيانات والقاعدة شغالة لايف، والتعديل مقفول من غير توكن الإدارة.';
  document.body.insertBefore(bar, document.body.firstChild);
}).catch(() => {});
let lang = 'ar';
let agents = [];
let providers = [];
let halls = [];
let activeHallId = 'all';

const I18N = {
 ar: {
 brandTitle: 'قاعدة سند ونور', brandSub: 'المكتب لايف • قاعدة بيانات واحدة',
 navOverview: 'المكتب لايف', navAgents: 'الوكلاء والرتب', navEmployees: 'الموظفين', navMemory: 'الميموري الموحد',
 navKanban: 'لوحة المهام', navApprovals: 'الموافقات', navLogs: 'السجلات والاستهلاك',
 theme: 'المظهر', refresh: 'تحديث', office2d: 'المكتب الحي 2D',
 chatTitle: 'محادثة مع الريس (بالميموري الموحد)', verifyLabel: 'تحقق متقاطع', send: 'إرسال',
 agentsTitle: 'إدارة الوكلاء', addAgent: 'إضافة وكيل', memoryTitle: 'خزنة الميموري الموحد (FTS5)',
 exportDb: 'تصدير قاعدة البيانات JSON', save: 'حفظ', kanbanTitle: 'لوحة المهام (Attention Board)',
 add: 'إضافة', approvalsTitle: 'طابور الموافقات (تليجرام + الداشبورد)',
 logsTitle: 'السجلات الحية', usageTitle: 'الاستهلاك والتكلفة',
 leader: ' الريس', makeLeader: 'عيّن ريس', edit: 'تعديل', del: 'حذف'
 },
 en: {
 brandTitle: 'Sand & Noor Base', brandSub: 'Live office • one database',
 navOverview: 'Command Center', navAgents: 'Agents & Org', navEmployees: 'Employees', navMemory: 'Unified Memory',
 navKanban: 'Attention Board', navApprovals: 'Approvals', navLogs: 'Logs & Usage',
 theme: 'Theme', refresh: 'Refresh', office2d: '2D Live Office',
 chatTitle: 'Chat with Leader (Unified Memory)', verifyLabel: 'Cross-Verify', send: 'Send',
 agentsTitle: 'Agents Roster', addAgent: 'Add Agent', memoryTitle: 'Unified Memory Vault (FTS5)',
 exportDb: 'Export Single DB JSON', save: 'Save', kanbanTitle: 'Attention Board (Kanban)',
 add: 'Add', approvalsTitle: 'Approvals Queue (Telegram + Web)',
 logsTitle: 'Live Logs', usageTitle: 'Usage & Cost',
 leader: ' Leader', makeLeader: 'Set Leader', edit: 'Edit', del: 'Delete'
 }
};

function esc(s) {
 return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

window.__STATIC_MODE = false;
window.__lastSync = Date.now();

function showStaticBanner() {
 const el = document.getElementById('staticBanner');
 if (!el) return;
 const meta = (window.STATIC_DATA || {})['/api/meta'] || {};
 const t = document.getElementById('staticBannerTime');
 if (t) t.textContent = meta.synced_at_local || '—';
 el.style.display = 'block';
}

async function api(path, method = 'GET', body = null) {
 const base = (window.API_BASE || '').replace(/\/$/, '');
 try {
 const res = await fetch(base + path, {
 method,
 headers: { 'Content-Type': 'application/json' },
 body: body ? JSON.stringify(body) : undefined
 });
 if (!res.ok) throw new Error(await res.text());
 const data = await res.json();
 if (!window.__STATIC_MODE) window.__lastSync = Date.now();
 return data;
 } catch (e) {
 // Static copy of the base: no server, so read the snapshot taken from the
 // real database and say so on the page instead of pretending it is live.
 const key = path.split('?')[0];
 const sd = window.STATIC_DATA || {};
 if (method === 'GET' && sd[key] !== undefined) {
 if (!window.__STATIC_MODE) { window.__STATIC_MODE = true; showStaticBanner(); }
 return sd[key];
 }
 throw e;
 }
}

function needServer() {
 if (window.__STATIC_MODE) {
 alert('دي نسخة ثابتة للعرض. الأزرار اللي بتحتاج سيرفر (تشغيل تاسك، إرسال، حفظ) مش شغالة هنا.');
 return true;
 }
 return false;
}

// «لايف · ٢ شغالين دلوقتي» + how old the state is, so stale never reads as live.
function updateLiveCounter() {
 const el = document.getElementById('liveCounter');
 if (!el) return;
 const busy = (agents || []).filter(a => a.status === 'working').length;
 const connected = (agents || []).filter(a => !a.wiring || a.wiring.state !== 'needs_key').length;
 const total = (agents || []).length;
 el.innerHTML = `<b>لايف · ${busy} شغالين دلوقتي</b>` +
 `<span class="muted"> · ${connected} متوصلين من ${total} · ${total - connected} مقعد فاضي</span>`;
 const age = document.getElementById('liveAge');
 if (age) {
 if (window.__STATIC_MODE) {
 const meta = (window.STATIC_DATA || {})['/api/meta'] || {};
 age.textContent = `دي لقطة ثابتة من ${meta.synced_at_local || '—'}`;
 } else {
 const s = Math.round((Date.now() - (window.__lastSync || Date.now())) / 1000);
 age.textContent = s < 5 ? 'آخر تحديث دلوقتي' : `آخر تحديث قبل ${s} ثانية`;
 }
 }
}
setInterval(updateLiveCounter, 1000);

// Navigation
document.querySelectorAll('.nav-btn').forEach(btn => {
 btn.onclick = () => {
 document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
 document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
 btn.classList.add('active');
 document.getElementById('view-' + btn.dataset.view).classList.add('active');
 };
});

function toggleTheme() {
 const html = document.documentElement;
 html.dataset.theme = html.dataset.theme === 'dark' ? 'light' : 'dark';
}

function toggleLang() {
 lang = lang === 'ar' ? 'en' : 'ar';
 document.documentElement.lang = lang;
 document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
 document.querySelectorAll('[data-i18n]').forEach(el => {
 const k = el.dataset.i18n;
 if (I18N[lang][k]) el.textContent = I18N[lang][k];
 });
 loadAll();
}

async function loadProviders() {
 providers = await api('/api/providers');
 const opts = providers.map(p => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.default_model || 'custom')})</option>`).join('');
 document.getElementById('f-provider').innerHTML = opts;
 document.getElementById('f-fb-provider').innerHTML = '<option value="">— None —</option>' + opts;
}

async function loadStats() {
 const s = await api('/api/db/stats');
 document.getElementById('topDbStats').textContent = ` ${s.agents}A · ${s.memories}M · ${s.tasks}T`;
 document.getElementById('dbSizeLabel').textContent = `${(s.db_size_bytes / 1024).toFixed(1)} KB · ${s.logs} logs`;
 const badge = document.getElementById('navPendingBadge');
 badge.style.display = s.pending_approvals > 0 ? 'inline-block' : 'none';
 badge.textContent = s.pending_approvals;

 document.getElementById('kpiGrid').innerHTML = `
 <div class="kpi"><div class="label"> Agents</div><div class="val">${s.agents}</div><div class="sub">1 Leader + ${Math.max(0, s.agents - 1)} Specialists</div></div>
 <div class="kpi"><div class="label"> Unified Memory</div><div class="val">${s.memories}</div><div class="sub">FTS5 Searchable</div></div>
 <div class="kpi"><div class="label"> Tasks</div><div class="val">${s.tasks}</div><div class="sub">Attention Board</div></div>
 <div class="kpi"><div class="label"> Pending Approvals</div><div class="val" style="color:${s.pending_approvals ? 'var(--amber)' : 'var(--green)'}">${s.pending_approvals}</div><div class="sub">Total: ${s.approvals}</div></div>
 <div class="kpi"><div class="label"> Tokens / Est. Cost</div><div class="val">${s.total_tokens}</div><div class="sub">$${Number(s.total_cost_usd).toFixed(4)} (${s.usage_calls} calls)</div></div>
 `;
}

async function loadCommander() {
 const c = await api('/api/commander');
 document.getElementById('commanderName').textContent = c.name || 'القائد الأعلى';
 document.getElementById('commanderTitle').textContent = c.title || 'Supreme Commander';
 const box = document.getElementById('commanderAvatarBox');
 if (c.avatar_url) {
 box.innerHTML = `<img src="${esc(c.avatar_url)}?t=${Date.now()}" style="width:100%;height:100%;object-fit:cover">`;
 if (window.Army3D) window.Army3D.setCommanderAvatar(c.avatar_url);
 }
}

async function uploadCommanderPhoto(input) {
 const file = input.files && input.files[0];
 if (!file) return;
 const reader = new FileReader();
 reader.onload = async () => {
 await api('/api/commander/avatar', 'POST', { data_url: reader.result });
 await loadCommander();
 if (window.Army3D) window.Army3D.triggerSalute(null, 'تحية للقائد الأعلى! ');
 };
 reader.readAsDataURL(file);
}

async function loadHalls() {
 halls = await api('/api/halls');
 const tabs = document.getElementById('hallTabs');
 if (tabs) {
 const allBtn = `<button class="btn ${activeHallId === 'all' ? '' : 'ghost'}" onclick="selectHall('all')"> كل القاعدة (${agents.length})</button>`;
 const hBtns = halls.map(h => `
 <button class="btn ${String(activeHallId) === String(h.id) ? '' : 'ghost'}"
 style="${String(activeHallId) === String(h.id) ? `background:${h.accent_color};color:#052e16` : ''}"
 onclick="selectHall(${h.id})">${esc(h.icon)} ${esc(lang === 'ar' ? (h.name_ar || h.name) : h.name)} (${h.soldier_count || 0})</button>
 `).join('');
 tabs.innerHTML = allBtn + hBtns;
 }
 const fHall = document.getElementById('f-hall');
 if (fHall) {
 fHall.innerHTML = halls.map(h => `<option value="${h.id}">${esc(h.icon)} ${esc(h.name_ar || h.name)}</option>`).join('');
 }
}

function selectHall(id) {
 activeHallId = id;
 const h = halls.find(x => String(x.id) === String(id));
 const filtered = id === 'all' ? agents : agents.filter(a => String(a.hall_id) === String(id));
 if (window.Army3D) {
 window.Army3D.setHallTheme(h ? h.accent_color : '#22c55e');
 window.Army3D.syncSoldiers(filtered);
 }
 loadHalls();
}

async function addHallPrompt() {
 const name = prompt('اسم القاعة الجديدة (مثلاً: Security Hall / قاعة الأمن السيبراني):');
 if (!name || !name.trim()) return;
 await api('/api/halls', 'POST', { name: name.trim(), name_ar: name.trim(), icon: '', accent_color: '#38bdf8' });
 await loadHalls();
}

async function loadAgents() {
 agents = await api('/api/agents');
 const leader = agents.find(a => a.is_leader);
 document.getElementById('topLeader').textContent = leader ? ` ${leader.rank || 'General'} ${leader.name}` : ' —';
 document.getElementById('officeSubtitle').textContent = `${agents.length} soldiers on duty`;

 const visibleSoldiers = activeHallId === 'all' ? agents : agents.filter(a => String(a.hall_id) === String(activeHallId));
 if (window.Army3D) window.Army3D.syncSoldiers(visibleSoldiers);
 updateLiveCounter();

 const tgBotAgent = document.getElementById('tg-bot-agent');
 if (tgBotAgent) {
 tgBotAgent.innerHTML = '<option value="">ربط بجندي (اختياري)</option>' + agents.map(a => `<option value="${a.id}">${esc(a.rank || 'Captain')} ${esc(a.name)}</option>`).join('');
 }

 // Group-feed send box agent dropdown
 const gfAgent = document.getElementById('gf-agent');
 if (gfAgent) {
 gfAgent.innerHTML = agents.map(a => `<option value="${a.id}">${esc(a.rank || 'Captain')} ${esc(a.name)}</option>`).join('');
 }

 // Agents Roster
 document.getElementById('agentsList').innerHTML = agents.map(a => `
 <div class="agent-card ${a.is_leader ? 'leader' : ''}">
 <div class="row" style="justify-content:space-between">
 <div>
 <b>${esc(a.name)}</b> ${a.is_leader ? `<span class="chip" style="background:var(--amber);color:#451a03">${I18N[lang].leader}</span>` : ''}
 <div class="muted">${esc(a.role)}</div>
 <div class="muted"> ${esc((a.wiring && a.wiring.label) || '—')} · ${esc(a.provider)}${a.model ? '/' + esc(a.model) : ''}</div>
 <div class="muted"> ${a.current_task ? esc(a.current_task) : 'مفيش تاسك مفتوحة'}</div>
 </div>
 <div class="row">
 ${a.is_leader ? '' : `<button class="btn amber" onclick="makeLeader(${a.id})">${I18N[lang].makeLeader}</button>`}
 <button class="btn ghost" onclick="openAgentModal(${a.id})">${I18N[lang].edit}</button>
 ${a.is_leader ? '' : `<button class="btn danger" onclick="delAgent(${a.id})">${I18N[lang].del}</button>`}
 </div>
 </div>
 </div>
 `).join('');

 // Populate task assignee dropdown
 const sel = document.getElementById('t-assignee');
 sel.innerHTML = '<option value="">Unassigned</option>' + agents.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('');
}

// Bot status chip: a managed soldier is NOT "stopped" — it is alive under
// the Leader's command (only the Leader polls; soldiers work through him).
// Only a failed token (running:false) shows as stopped.
function botStatusChip(b) {
 if (!b) return ' بدون بوت';
 if (b.managed_by_leader) return b.running ? ' تحت قيادة الريس' : ' واقف';
 return b.running ? ' شغال' : ' واقف';
}

// Unified Employees view: every agent + its live bot + current task + last Telegram activity
async function loadEmployees() {
 const el = document.getElementById('employeesList');
 const unlinkedEl = document.getElementById('unlinkedBotsList');
 if (!el) return;
 try {
 const [agts, bots, tasks, tgLogs] = await Promise.all([
 api('/api/agents'),
 api('/api/bots/status').catch(() => []),
 api('/api/tasks').catch(() => []),
 api('/api/logs?limit=100&channel=telegram').catch(() => [])
 ]);
 const botByAgent = {};
 const unlinked = [];
 bots.forEach(b => {
 if (b.agent_id != null && agts.some(a => a.id === b.agent_id)) botByAgent[b.agent_id] = b;
 else unlinked.push(b);
 });
 el.innerHTML = agts.map(a => {
 const b = botByAgent[a.id];
 const current = tasks.filter(t => t.assignee_agent_id === a.id && (t.status === 'working' || t.status === 'waiting'))
 .sort((x, y) => y.id - x.id)[0];
 const lastLog = tgLogs.filter(l => l.agent_id === a.id).slice(-1)[0];
 return `
 <div class="agent-card ${a.is_leader ? 'leader' : ''}">
 <div class="row" style="justify-content:space-between">
 <div>
 <b>${esc(a.rank || 'Captain')} ${esc(a.name)}</b>
 ${a.is_leader ? `<span class="chip" style="background:var(--amber);color:#451a03">${I18N[lang].leader}</span>` : ''}
 <span class="chip">${a.status === 'working' ? ' شغال' : ' فاضي'}</span>
 <div class="muted">${esc(a.role || '')}</div>
 <div class="muted"> ${b ? `@${esc(b.username || '—')} ${botStatusChip(b)}${b.polling !== false ? ` · آخر فحص قبل ${b.last_poll_age_s < 0 ? '—' : b.last_poll_age_s + 'ث'}` : ''}` : ' بدون بوت'}</div>
 <div class="muted"> التاسك الحالية: ${current ? esc(current.title) + ` (${esc(current.status)})` : '—'}</div>
 <div class="muted"> آخر نشاط تليجرام: ${lastLog ? esc(lastLog.content.slice(0, 120)) : '—'}</div>
 </div>
 <div class="row">
 <button class="btn ghost" onclick="openAgentModal(${a.id})">${I18N[lang].edit}</button>
 </div>
 </div>
 </div>
 `;
 }).join('') || '<div class="muted">لا يوجد موظفون بعد.</div>';
 if (unlinkedEl) {
 unlinkedEl.innerHTML = unlinked.map(b => `
 <div class="mem-item">
 <div>
 <b> ${b.username ? '@' + esc(b.username) : esc(b.agent_name || 'Bot')}</b>
 <span class="chip">${botStatusChip(b)}</span>
 <div class="muted">${esc(b.mask || '')}</div>
 </div>
 </div>
 `).join('') || '<div class="muted">كل البوتات مربوطة بموظفين.</div>';
 }
 } catch (e) {
 el.innerHTML = '<div class="muted">تعذّر تحميل الموظفين.</div>';
 }
}

function openAgentModal(id = null) {
 const modal = document.getElementById('agentModal');
 const a = id ? agents.find(x => x.id === id) : null;
 document.getElementById('a-id').value = a ? a.id : '';
 document.getElementById('modalTitle').textContent = a ? ` ${a.name}` : ` ${I18N[lang].addAgent}`;
 document.getElementById('f-name').value = a ? a.name : '';
 document.getElementById('f-rank').value = a ? (a.rank || 'Captain') : 'Captain';
 document.getElementById('f-role').value = a ? a.role : '';
 if (document.getElementById('f-hall')) document.getElementById('f-hall').value = a && a.hall_id ? a.hall_id : (halls[0]?.id || '');
 document.getElementById('f-provider').value = a ? (a.provider || 'telegram') : 'telegram';
 document.getElementById('f-model').value = a ? (a.model || '') : '';
 document.getElementById('f-fb-provider').value = a ? (a.fallback_provider || '') : '';
 document.getElementById('f-fb-model').value = a ? (a.fallback_model || '') : '';
 document.getElementById('f-baseurl').value = a ? (a.custom_base_url || '') : '';
 document.getElementById('f-key').value = a && a.api_key_set ? '***' : '';
 document.getElementById('f-tg').value = a && a.telegram_bot_token_set ? '***' : '';
 document.getElementById('f-prompt').value = a ? (a.system_prompt || '') : '';
 modal.classList.add('open');
}

function closeAgentModal() {
 document.getElementById('agentModal').classList.remove('open');
}

async function saveAgent() {
 const id = document.getElementById('a-id').value;
 const payload = {
 name: document.getElementById('f-name').value.trim(),
 rank: document.getElementById('f-rank').value,
 hall_id: document.getElementById('f-hall')?.value ? Number(document.getElementById('f-hall').value) : null,
 role: document.getElementById('f-role').value.trim() || 'assistant',
 provider: document.getElementById('f-provider').value || 'telegram',
 model: document.getElementById('f-model').value.trim(),
 fallback_provider: document.getElementById('f-fb-provider').value,
 fallback_model: document.getElementById('f-fb-model').value.trim(),
 custom_base_url: document.getElementById('f-baseurl').value.trim(),
 api_key: document.getElementById('f-key').value,
 telegram_bot_token: document.getElementById('f-tg').value,
 system_prompt: document.getElementById('f-prompt').value
 };
 if (!payload.name) return alert('Name is required');
 if (id) await api(`/api/agents/${id}`, 'PUT', payload);
 else await api('/api/agents', 'POST', payload);
 closeAgentModal();
 loadAll();
}

async function makeLeader(id) { await api(`/api/agents/${id}/make-leader`, 'POST'); loadAll(); }
async function delAgent(id) { if (!confirm('Delete agent?')) return; await api(`/api/agents/${id}`, 'DELETE'); loadAll(); }

// Unified Memory
async function loadMemory() {
 const q = encodeURIComponent(document.getElementById('memSearch').value.trim());
 const scope = document.getElementById('memScopeFilter').value;
 const qs = `?q=${q}${scope ? `&scope=${scope}` : ''}`;
 const items = await api('/api/memory' + qs);
 document.getElementById('memoryList').innerHTML = items.map(m => `
 <div class="mem-item">
 <div>
 <div class="row" style="margin-bottom:4px">
 <span class="chip ${esc(m.scope)}">${esc(m.scope)}</span>
 <span class="muted">${esc(m.category)}</span>
 ${m.agent_name ? `<span class="muted">· ${esc(m.agent_name)}</span>` : ''}
 ${m.tags ? `<span class="muted">· #${esc(m.tags)}</span>` : ''}
 </div>
 <div>${esc(m.content)}</div>
 </div>
 <button class="btn danger" onclick="delMemory(${m.id})">✕</button>
 </div>
 `).join('') || '<div class="muted">No memories found.</div>';
}

async function addMemoryItem() {
 const content = document.getElementById('m-content').value.trim();
 if (!content) return;
 await api('/api/memory', 'POST', {
 content,
 scope: document.getElementById('m-scope').value,
 tags: document.getElementById('m-tags').value.trim(),
 category: 'manual',
 importance: 3
 });
 document.getElementById('m-content').value = '';
 document.getElementById('m-tags').value = '';
 loadMemory();
 loadStats();
}

async function delMemory(id) { await api(`/api/memory/${id}`, 'DELETE'); loadMemory(); loadStats(); }

async function exportSingleDb() {
 const snap = await api('/api/db/export');
 const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' });
 const a = document.createElement('a');
 a.href = URL.createObjectURL(blob);
 a.download = 'unified-agent-office-db.json';
 a.click();
}

// Kanban
async function loadTasks() {
 // The reassign dropdown needs the agent list; loadAll runs loaders
 // concurrently, so fetch it here if loadAgents hasn't filled it yet.
 if (!agents.length) { try { agents = await api('/api/agents'); } catch (e) {} }
 const ts = await api('/api/tasks');
 const cols = { waiting: [], working: [], done: [], failed: [] };
 ts.forEach(t => (cols[t.status] || cols.waiting).push(t));
 document.getElementById('kanbanBoard').innerHTML = Object.entries(cols).map(([k, list]) => `
 <div class="k-col">
 <h3>${k} (${list.length})</h3>
 ${list.map(t => `
 <div class="k-task">
 <b>${esc(t.title)}</b>
 ${t.assignee_name ? `<div class="muted"> ${esc(t.assignee_name)}</div>` : ''}
 ${t.description ? `<div class="muted">${esc(t.description)}</div>` : ''}
 ${t.result ? `<div class="muted" style="margin-top:6px;white-space:pre-wrap"> النتيجة: ${esc(t.result.slice(0, 500))}${t.result.length > 500 ? '…' : ''}</div>` : ''}
 <div class="row" style="margin-top:8px">
 ${t.assignee_agent_id && (k === 'waiting' || k === 'working') ? `<button class="btn" onclick="runTask(${t.id})">▶ شغّلها</button>` : ''}
 ${t.assignee_agent_id && (k === 'waiting' || k === 'working') ? `<button class="btn ghost" onclick="dispatchTask(${t.id})"> تليجرام</button>` : ''}
 ${k !== 'working' ? `<button class="btn ghost" onclick="setTask(${t.id},'working')">Working</button>` : ''}
 ${k !== 'done' ? `<button class="btn ok" onclick="setTask(${t.id},'done')">Done</button>` : ''}
 <button class="btn danger" onclick="deleteTask(${t.id})">✕</button>
 </div>
 <div class="row" style="margin-top:6px">
 <select onchange="reassignTask(${t.id}, this.value)" style="flex:1">
 <option value="">إعادة تعيين لـ…</option>
 ${agents.map(a => `<option value="${a.id}" ${t.assignee_agent_id === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
 </select>
 </div>
 </div>
 `).join('')}
 </div>
 `).join('');
}

async function addTask() {
 const title = document.getElementById('t-title').value.trim();
 if (!title) return;
 const assignee = document.getElementById('t-assignee').value;
 await api('/api/tasks', 'POST', { title, assignee_agent_id: assignee ? Number(assignee) : null });
 document.getElementById('t-title').value = '';
 if (window.Army3D) window.Army3D.triggerSalute(assignee ? [Number(assignee)] : null, 'تم استلام المهمة! ');
 loadTasks();
 loadStats();
}

async function setTask(id, status) { await api(`/api/tasks/${id}`, 'PATCH', { status }); loadTasks(); }

async function dispatchTask(id) {
 try {
 await api(`/api/tasks/${id}/dispatch`, 'POST');
 alert(' تم إرسال المهمة للجروب — بيتنفذ دلوقتي، والنتيجة هتظهر هنا وفي الجروب.');
 } catch (e) {
 alert(' فشل الإرسال: ' + (e.message || e));
 }
 loadTasks();
}

async function deleteTask(id) { if (!confirm('Delete task?')) return; await api(`/api/tasks/${id}`, 'DELETE'); loadTasks(); loadStats(); }

async function reassignTask(id, agentId) {
 if (!agentId) return;
 await api(`/api/tasks/${id}`, 'PATCH', { assignee_agent_id: Number(agentId) });
 loadTasks();
}

// Approvals
async function loadApprovals() {
 const list = await api('/api/approvals');
 document.getElementById('approvalsList').innerHTML = list.map(a => `
 <div class="mem-item">
 <div>
 <b>${esc(a.title)}</b>
 <span class="chip" style="margin-inline-start:6px">${esc(a.status)}</span>
 ${a.description ? `<div class="muted">${esc(a.description)}</div>` : ''}
 </div>
 <div class="row">
 ${a.status === 'pending' ? `<button class="btn ok" onclick="decide(${a.id},'approve')"> Approve</button><button class="btn danger" onclick="decide(${a.id},'reject')"> Reject</button>` : ''}
 </div>
 </div>
 `).join('') || '<div class="muted">No approvals yet.</div>';
}

async function addApproval() {
 const title = document.getElementById('a-title').value.trim();
 if (!title) return;
 await api('/api/approvals', 'POST', { title });
 document.getElementById('a-title').value = '';
 loadApprovals();
 loadStats();
}

async function decide(id, action) {
 await api(`/api/approvals/${id}/${action}`, 'POST');
 if (action === 'approve' && window.Army3D) window.Army3D.triggerSalute(null, 'تمت الموافقة يا فندم! ');
 loadApprovals(); loadStats();
}

// Chat, Logs, Usage
async function runTask(id) {
 if (needServer()) return;
 const btn = event && event.target; if (btn) { btn.disabled = true; btn.textContent = '… بيشتغل'; }
 try {
 const r = await api(`/api/tasks/${id}/run`, 'POST');
 if (window.Army3D && r.agent) {
 const a = agents.find(x => x.name === r.agent);
 if (a) window.Army3D.triggerSalute([a.id], r.status === 'done' ? 'تم ' : 'فشل ');
 }
 if (r.status !== 'done') alert(`${r.agent}: ${r.result}`);
 } catch (e) {
 alert('مش قادر أشغل التاسك: ' + e.message);
 }
 loadAll();
}

async function sendChat() {
 if (needServer()) return;
 const inp = document.getElementById('chatInput');
 const message = inp.value.trim();
 if (!message) return;
 inp.value = '';
 const verify = document.getElementById('verifyToggle').checked;
 const box = document.getElementById('chatLog');
 box.innerHTML += `<div class="msg user"><b>You:</b> ${esc(message)}</div>`;
 const r = await api('/api/chat', 'POST', { message, verify });
 if (window.Army3D) window.Army3D.triggerSalute(r.salute_agents || null, 'أمرك يا فندم! ');
 let extra = '';
 if (r.failover_used) extra += `\n⚠ Quota Relay used (${r.provider}/${r.model})`;
 if (r.handoffs && r.handoffs.length) extra += r.handoffs.map(h => `\n↪ [${h.agent}]: ${h.reply}`).join('');
 if (r.verification) extra += `\n [Review by ${r.verification.reviewer}]: ${r.verification.notes}`;
 box.innerHTML += `<div class="msg assistant"><b>${esc(r.agent.name)} (${esc(r.provider)}/${esc(r.model)}):</b> ${esc(r.reply + extra)}</div>`;
 box.scrollTop = box.scrollHeight;
 loadAll();
}

async function loadLogs() {
 const ch = document.getElementById('logChannel').value;
 const ls = await api(`/api/logs?limit=80&channel=${ch}`);
 document.getElementById('logsList').innerHTML = ls.map(l => `
 <div class="msg ${esc(l.role)}"><b>[${esc(l.channel)}] ${esc(l.agent_name || l.role)}:</b> ${esc(l.content)}</div>
 `).join('');
 const chat = ls.filter(l => l.channel === 'dashboard' && l.role !== 'system').slice(-12);
 document.getElementById('chatLog').innerHTML = chat.map(l => `
 <div class="msg ${esc(l.role)}"><b>${esc(l.agent_name || l.role)}:</b> ${esc(l.content)}</div>
 `).join('');
}

async function loadUsage() {
 const u = await api('/api/usage');
 document.getElementById('usageTable').innerHTML = u.map(x => `
 <tr><td>${esc(x.agent || '?')}</td><td>${esc(x.provider)} / ${esc(x.model)}</td><td>${x.calls}</td><td>${x.tokens}</td><td>$${Number(x.cost_usd || 0).toFixed(5)}</td></tr>
 `).join('') || '<tr><td colspan="5" class="muted">No usage yet.</td></tr>';
}

// Telegram Hub & Tool Connections
async function loadTgHub() {
 const [accs, bots] = await Promise.all([api('/api/telegram-hub/accounts'), api('/api/telegram-hub/bots')]);
 const accEl = document.getElementById('tgAccountsList');
 if (accEl) {
 accEl.innerHTML = accs.map(a => `
 <div class="mem-item">
 <div><b>${esc(a.label)}</b> <span class="chip">${esc(a.status)}</span><div class="muted">${esc(a.phone)}</div></div>
 <button class="btn danger" onclick="delTgAccount(${a.id})">✕</button>
 </div>
 `).join('') || '<div class="muted">لا توجد حسابات مربوطة بعد.</div>';
 }
 const botEl = document.getElementById('tgBotsList');
 if (botEl) {
 botEl.innerHTML = bots.map(b => `
 <div class="mem-item">
 <div>
 <b> ${esc(b.name)}</b> <span class="chip">${esc(b.status)}</span>
 <div class="muted">${b.username ? '@' + esc(b.username) : ''} ${b.agent_name ? '· الجندي: ' + esc(b.agent_name) : ''} ${b.group_chat_id ? '· Group: ' + esc(b.group_chat_id) : ''}</div>
 </div>
 <div class="row">
 <button class="btn ghost" onclick="verifyTgBot(${b.id})">فحص</button>
 <button class="btn danger" onclick="delTgBot(${b.id})">✕</button>
 </div>
 </div>
 `).join('') || '<div class="muted">لا توجد بوتات مربوطة بعد.</div>';
 }
 // Live bots from Render env vars (BOT_TOKENS) — read-only, managed in Render.
 const envEl = document.getElementById('tgEnvBotsList');
 if (envEl) {
 try {
 const envBots = await api('/api/bots/status');
 envEl.innerHTML = envBots.map(b => `
 <div class="mem-item">
 <div>
 <b> ${b.username ? '@' + esc(b.username) : esc(b.agent_name || 'Bot')}</b>
 ${b.is_leader ? ' <span class="chip" style="background:var(--amber);color:#451a03">Leader</span>' : ''}
 <span class="chip">${botStatusChip(b)}</span>
 <div class="muted">${b.agent_name ? 'الجندي: ' + esc(b.agent_name) + ' · ' : ''}${esc(b.mask || '')}</div>
 </div>
 </div>
 `).join('') || '<div class="muted">لا توجد بوتات من متغيرات البيئة.</div>';
 } catch (e) {
 envEl.innerHTML = '<div class="muted">تعذّر تحميل بوتات متغيرات البيئة.</div>';
 }
 }
 loadGroupFeed();
}

async function addTgAccount() {
 const label = document.getElementById('tg-acc-label').value.trim();
 const phone = document.getElementById('tg-acc-phone').value.trim();
 if (!label || !phone) return alert('الاسم ورقم الهاتف مطلوبين');
 await api('/api/telegram-hub/accounts', 'POST', { label, phone });
 document.getElementById('tg-acc-label').value = '';
 document.getElementById('tg-acc-phone').value = '';
 loadTgHub();
}
async function delTgAccount(id) { await api(`/api/telegram-hub/accounts/${id}`, 'DELETE'); loadTgHub(); }

async function addTgBot() {
 const name = document.getElementById('tg-bot-name').value.trim();
 const encrypted_token = document.getElementById('tg-bot-token').value.trim();
 const agent_id = document.getElementById('tg-bot-agent').value ? Number(document.getElementById('tg-bot-agent').value) : null;
 const group_chat_id = document.getElementById('tg-bot-group').value.trim();
 if (!name || !encrypted_token) return alert('اسم البوت والتوكن مطلوبين');
 await api('/api/telegram-hub/bots', 'POST', { name, encrypted_token, agent_id, group_chat_id });
 document.getElementById('tg-bot-name').value = '';
 document.getElementById('tg-bot-token').value = '';
 loadAll();
}
async function verifyTgBot(id) {
 const r = await api(`/api/telegram-hub/bots/${id}/verify`, 'POST');
 alert(r.ok ? ` تم التحقق: @${r.username}` : ` فشل: ${r.error}`);
 loadTgHub();
}
async function delTgBot(id) { await api(`/api/telegram-hub/bots/${id}`, 'DELETE'); loadTgHub(); }

// Group feed (telegram_messages) + send box
async function loadGroupFeed() {
 const el = document.getElementById('groupFeedList');
 if (!el) return;
 try {
 const msgs = await api('/api/telegram-hub/messages?limit=50');
 el.innerHTML = msgs.map(m => `
 <div class="msg ${m.direction === 'IN' ? 'user' : 'assistant'}">
 <b>${m.direction === 'IN' ? ' ' + esc(m.sender_name || 'القائد') : ' ' + esc(m.bot_username ? '@' + m.bot_username : (m.agent_name || 'بوت'))}:</b>
 ${esc(m.text)}
 <div class="muted" style="font-size:11px">${esc(m.created_at || '')}</div>
 </div>
 `).join('') || '<div class="muted">لا توجد رسائل في الجروب بعد.</div>';
 el.scrollTop = el.scrollHeight;
 } catch (e) {
 el.innerHTML = '<div class="muted">تعذّر تحميل سجل الجروب.</div>';
 }
}

async function sendGroupMessage() {
 const agentId = document.getElementById('gf-agent').value;
 const inp = document.getElementById('gf-text');
 const text = inp.value.trim();
 if (!agentId || !text) return alert('اختار الجندي واكتب الرسالة');
 try {
 await api('/api/telegram-hub/send', 'POST', { agent_id: Number(agentId), text });
 inp.value = '';
 loadGroupFeed();
 } catch (e) {
 alert(' فشل الإرسال: ' + (e.message || e));
 }
}

async function loadConnections() {
 const list = await api('/api/connections');
 const el = document.getElementById('connectionsList');
 if (!el) return;
 el.innerHTML = list.map(c => `
 <div class="mem-item">
 <div>
 <b> ${esc(c.name)}</b> <span class="chip">${esc(c.tool_id)}</span> <span class="chip global">${esc(c.status)}</span>
 <div class="muted">${c.base_url ? esc(c.base_url) + ' · ' : ''}Secret: ${c.secret_value_set ? '*** ' : '—'}</div>
 </div>
 <div class="row">
 <button class="btn ghost" onclick="verifyConn(${c.id})">فحص الاتصال</button>
 <button class="btn danger" onclick="delConn(${c.id})">✕</button>
 </div>
 </div>
 `).join('') || '<div class="muted">لا توجد أدوات مربوطة بعد — أضف أي API أو أداة من الأعلى.</div>';
}

async function addConnection() {
 const tool_id = document.getElementById('conn-tool').value;
 const name = document.getElementById('conn-name').value.trim() || tool_id;
 const secret_value = document.getElementById('conn-secret').value.trim();
 const base_url = document.getElementById('conn-url').value.trim();
 await api('/api/connections', 'POST', { tool_id, name, secret_value, base_url });
 document.getElementById('conn-name').value = '';
 document.getElementById('conn-secret').value = '';
 document.getElementById('conn-url').value = '';
 loadConnections();
}
async function verifyConn(id) {
 const r = await api(`/api/connections/${id}/verify`, 'POST');
 alert(r.ok ? ` الاتصال شغال (${r.detail || r.username || 'OK'})` : ` فشل: ${r.error || r.detail}`);
 loadConnections();
}
async function delConn(id) { await api(`/api/connections/${id}`, 'DELETE'); loadConnections(); }

const DEMO_HALLS = [
 { id: 1, name: 'HQ Command', name_ar: 'قاعة القيادة', icon: '', accent_color: '#f59e0b', soldier_count: 1 },
 { id: 2, name: 'Visuals & Review', name_ar: 'قاعة الصور والمراجعة', icon: '', accent_color: '#06b6d4', soldier_count: 1 },
 { id: 3, name: 'Model Wing', name_ar: 'قاعة الموديلات', icon: '', accent_color: '#22c55e', soldier_count: 5 },
 { id: 4, name: 'Build & Ops', name_ar: 'قاعة البناء والنشر', icon: '', accent_color: '#a855f7', soldier_count: 0 }
];

const DEMO_SOLDIERS = [
 { id: 1, name: 'سند', rank: 'قائد الأركان', role: 'يقرأ الطلب، يوزّع الشغل، يتابع، ويسلّم', provider: 'instinct', model: '', is_leader: true, hall_id: 1, status: 'idle', current_task: '', wiring: { state: 'internal', label: 'إحنا — الشغل بيتنفذ هنا' } },
 { id: 2, name: 'نور', rank: 'قائدة المحتوى', role: 'الصور والتصميم والمراجعة', provider: 'muse', model: '', is_leader: false, hall_id: 2, status: 'idle', current_task: '', wiring: { state: 'internal', label: 'إحنا — الشغل بيتنفذ هنا' } },
 { id: 3, name: 'ChatGPT', rank: 'رقيب أول', role: 'كتابة وصياغة', provider: 'pollinations', model: 'openai-fast', is_leader: false, hall_id: 3, status: 'idle', current_task: '', wiring: { state: 'free', label: 'متصل — قناة مجانية بدون مفتاح' } },
 { id: 4, name: 'Gemini', rank: 'رقيب', role: 'بحث وتحليل', provider: 'gemini', model: '', is_leader: false, hall_id: 3, status: 'idle', current_task: '', wiring: { state: 'needs_key', label: 'محتاج مفتاح مجاني' } },
 { id: 5, name: 'OpenRouter', rank: 'رقيب', role: 'بوابة موديلات', provider: 'openrouter', model: '', is_leader: false, hall_id: 3, status: 'idle', current_task: '', wiring: { state: 'needs_key', label: 'محتاج مفتاح مجاني' } },
 { id: 6, name: 'Mistral', rank: 'رقيب', role: 'صياغة سريعة', provider: 'mistral', model: '', is_leader: false, hall_id: 3, status: 'idle', current_task: '', wiring: { state: 'needs_key', label: 'محتاج مفتاح مجاني' } },
 { id: 7, name: 'SambaNova', rank: 'رقيب', role: 'استدلال سريع', provider: 'sambanova', model: '', is_leader: false, hall_id: 3, status: 'idle', current_task: '', wiring: { state: 'needs_key', label: 'محتاج مفتاح مجاني' } }
];

function bootLive3DShowcase() {
 halls = DEMO_HALLS;
 agents = DEMO_SOLDIERS;
 document.getElementById('topLeader').textContent = ' قائد الأركان سند';
 document.getElementById('topDbStats').textContent = ' 7 مكاتب · 4 قاعات · 3D';
 document.getElementById('officeSubtitle').textContent = 'القاعدة بتحمّل من غير سيرفر — دي حالة ثابتة';
 const tabs = document.getElementById('hallTabs');
 if (tabs) {
 const allBtn = `<button class="btn ${activeHallId === 'all' ? '' : 'ghost'}" onclick="selectHall('all')"> كل القاعدة (${agents.length})</button>`;
 tabs.innerHTML = allBtn + halls.map(h => `
 <button class="btn ${String(activeHallId) === String(h.id) ? '' : 'ghost'}"
 style="${String(activeHallId) === String(h.id) ? `background:${h.accent_color};color:#052e16` : ''}"
 onclick="selectHall(${h.id})">${h.icon} ${h.name_ar} (${h.soldier_count})</button>
 `).join('');
 }
 if (window.Army3D) {
 const visible = activeHallId === 'all' ? agents : agents.filter(a => String(a.hall_id) === String(activeHallId));
 window.Army3D.syncSoldiers(visible);
 setTimeout(() => window.Army3D.triggerSalute(null, 'أمرك يا فندم! '), 1200);
 }
}

async function loadSkills() {
 const list = await api('/api/skills');
 const el = document.getElementById('skillsList');
 if (!el) return;
 el.innerHTML = list.map(s => `
 <div class="mem-item">
 <div>
 <b> ${esc(s.name)}</b> <span class="chip">${esc(s.category)}</span> <span class="muted">· used: ${s.usage_count}</span>
 <div class="muted">Triggers: ${esc(s.triggers)}</div>
 <div style="margin-top:4px;white-space:pre-wrap;font-size:12px">${esc(s.instructions)}</div>
 </div>
 <div class="row">
 <button class="btn ${s.enabled ? 'ok' : 'ghost'}" onclick="toggleSkill(${s.id}, ${!s.enabled})">${s.enabled ? 'مفعّلة' : 'موقوفة'}</button>
 <button class="btn danger" onclick="delSkill(${s.id})">✕</button>
 </div>
 </div>
 `).join('') || '<div class="muted">لا توجد مهارات بعد.</div>';
}

async function addSkillItem() {
 const name = document.getElementById('sk-name').value.trim();
 const instructions = document.getElementById('sk-inst').value.trim();
 const triggers = document.getElementById('sk-triggers').value.trim();
 const category = document.getElementById('sk-cat').value.trim() || 'general';
 if (!name || !instructions) return alert('الاسم وخطوات التنفيذ مطلوبين');
 await api('/api/skills', 'POST', { name, instructions, triggers, category });
 document.getElementById('sk-name').value = '';
 document.getElementById('sk-inst').value = '';
 document.getElementById('sk-triggers').value = '';
 loadSkills();
}

async function toggleSkill(id, enabled) { await api(`/api/skills/${id}`, 'PUT', { enabled }); loadSkills(); }
async function delSkill(id) { await api(`/api/skills/${id}`, 'DELETE'); loadSkills(); }

let loadAllRetryTimer = null;
const _LOADERS = [loadCommander, loadProviders, loadStats, loadAgents, loadEmployees, loadMemory, loadSkills, loadTasks, loadApprovals, loadLogs, loadUsage, loadTgHub, loadConnections, loadHalls];
async function loadAll(only = null) {
 // Load sections in small batches so the free Render instance never gets
 // 13 heavy requests at once (a burst can stall it past the 5s health
 // check and get the instance killed). Retry only the failed sections.
 const list = only || _LOADERS;
 let failed = [];
 for (let i = 0; i < list.length; i += 5) {
 const batch = list.slice(i, i + 5);
 const results = await Promise.allSettled(batch.map(fn => fn()));
 results.forEach((r, j) => { if (r.status === 'rejected') failed.push(batch[j]); });
 if (i + 5 < list.length) await new Promise(res => setTimeout(res, 400));
 }
 if (!only && failed.length === list.length) {
 console.warn('Backend offline — booting Live 3D Military Base Showcase');
 bootLive3DShowcase();
 return;
 }
 if (failed.length > 0 && !loadAllRetryTimer) {
 console.warn('Some sections failed to load (' + failed.length + '), retrying in 5s…');
 loadAllRetryTimer = setTimeout(() => { loadAllRetryTimer = null; loadAll(failed); }, 5000);
 }
}

loadAll();
setInterval(() => { loadStats(); loadLogs(); loadEmployees(); loadGroupFeed(); }, 30000);
