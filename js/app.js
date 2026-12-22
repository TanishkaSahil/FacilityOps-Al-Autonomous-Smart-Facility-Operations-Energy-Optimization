/* ==========================================================================
   Agentic FacilityOps AI Platform — Main Application Controller
   ========================================================================== */

(function (global) {
  'use strict';

  const db = new FacilityOpsDB();

  const state = {
    view: 'dashboard',
    facilityId: 1,
    data: null,
    lastUpdate: new Date().toISOString(),
    dbActiveTable: 'facilities',
    dbRows: [],
    dbSearch: '',
    dbShowER: false,
    user: { user_id: 1, full_name: 'Arjun Mehta', email: 'arjun.mehta@facilityops.ai', role: 'Facility Manager' },
  };

  function esc(val) {
    return String(val ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function toast(msg, type = 'info') {
    const c = document.getElementById('toast-container');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, 3200);
  }

  function fmtMoney(inrAmount) {
    const val = Number(inrAmount || 0);
    const cur = (state.data && state.data.settings && state.data.settings.currency) || 'INR';
    if (cur === 'USD') {
      const usd = val / 83.5;
      if (usd >= 1e6) return `$${(usd / 1e6).toFixed(2)}M`;
      if (usd >= 1e3) return `$${(usd / 1e3).toFixed(1)}K`;
      return `$${usd.toFixed(0)}`;
    }
    if (val >= 1e7) return `₹${(val / 1e7).toFixed(2)}Cr`;
    if (val >= 1e5) return `₹${(val / 1e5).toFixed(2)}L`;
    if (val >= 1e3) return `₹${Math.round(val / 1e3)}K`;
    return `₹${Math.round(val)}`;
  }

  function fmtTemp(cVal) {
    const c = Number(cVal || 0);
    const unit = (state.data && state.data.settings && state.data.settings.temp_unit) || 'C';
    return unit === 'F' ? `${(c * 9 / 5 + 32).toFixed(1)}°F` : `${c.toFixed(1)}°C`;
  }

  function timeAgo(iso) {
    if (!iso) return 'just now';
    const ts = new Date(iso).getTime();
    if (Number.isNaN(ts)) return iso;
    const diff = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diff < 12) return 'just now';
    if (diff < 60) return `${diff}s ago`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  }

  async function init() {
    // Load persisted user & theme
    try {
      const savedUser = localStorage.getItem('facilityops_active_user');
      if (savedUser) state.user = JSON.parse(savedUser);
      const savedTheme = localStorage.getItem('facilityops_theme');
      if (savedTheme === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    } catch (_e) {}
    syncUserUI();

    // Initialize Real-Time DB (SQLite+SSE or Local Offline DB)
    await db.init();
    await refresh();

    // Handle hash route
    const hash = (window.location.hash || '').replace(/^#/, '');
    if (hash) state.view = hash;

    wireEvents();
    render();
    seedWelcomeAI();

    // Subscribe to real-time updates
    db.on(async (type, payload) => {
      if (type === 'telemetry') {
        state.lastUpdate = new Date().toISOString();
        if (state.data && Number(payload.facility_id) === Number(state.facilityId)) {
          if (payload.energy) {
            state.data.energy_usage.push(payload.energy);
            if (state.data.energy_usage.length > 60) state.data.energy_usage.shift();
          }
          if (payload.occupancy) {
            const idx = state.data.occupancy_records.findIndex((r) => Number(r.occupancy_id) === Number(payload.occupancy.occupancy_id));
            if (idx >= 0) state.data.occupancy_records[idx] = { ...state.data.occupancy_records[idx], ...payload.occupancy };
          }
          if (payload.asset) {
            const idx = state.data.assets.findIndex((r) => Number(r.asset_id) === Number(payload.asset.asset_id));
            if (idx >= 0) state.data.assets[idx] = { ...state.data.assets[idx], ...payload.asset };
          }
          updateDbPill();
          if (['dashboard', 'agent-energy', 'agent-occupancy', 'agent-maintenance', 'analytics'].includes(state.view)) {
            render(true);
          } else if (state.view === 'database' && ['energy_usage', 'occupancy_records', 'assets'].includes(state.dbActiveTable)) {
            await loadDbRows();
            render(true);
          }
        }
      } else if (type === 'mutation') {
        await refresh();
        if (state.view === 'database') await loadDbRows();
        render(true);
      } else if (type === 'stream_state' || type === 'status') {
        updateDbPill();
      }
    });
  }

  async function refresh() {
    state.data = await db.bootstrap(state.facilityId);
    state.lastUpdate = new Date().toISOString();
    syncFacilitySelect();
    syncAlertBadges();
    updateDbPill();
  }

  function syncUserUI() {
    const nameEl = document.getElementById('user-name');
    const roleEl = document.getElementById('user-role');
    const avEl = document.getElementById('user-avatar');
    if (nameEl) nameEl.textContent = state.user.full_name || 'Arjun Mehta';
    if (roleEl) roleEl.textContent = state.user.role || 'Facility Manager';
    if (avEl) {
      const parts = (state.user.full_name || 'AM').trim().split(/\s+/);
      avEl.textContent = ((parts[0] || 'A')[0] + ((parts[1] || parts[0])[0] || '')).toUpperCase();
    }
  }

  function syncFacilitySelect() {
    const sel = document.getElementById('facility-select');
    if (!sel || !state.data) return;
    sel.innerHTML = (state.data.facilities || [])
      .map((f) => `<option value="${f.facility_id}" ${Number(f.facility_id) === Number(state.facilityId) ? 'selected' : ''}>${esc(f.facility_name)}</option>`)
      .join('');
  }

  function syncAlertBadges() {
    if (!state.data) return;
    const cnt = (state.data.alerts || []).filter((a) => a.status === 'Active').length;
    ['sidebar-alerts-badge', 'topbar-alerts-badge'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = cnt;
        el.style.display = cnt > 0 ? 'flex' : 'none';
      }
    });
    const nl = document.getElementById('notif-list');
    if (nl) {
      const list = (state.data.alerts || []).slice(0, 8);
      nl.innerHTML = list.map((a) => `
        <div style="padding:10px 14px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;gap:8px;align-items:flex-start;">
          <div>
            <div style="font-size:12.5px;font-weight:600;">${esc(a.message)}</div>
            <div style="font-size:11px;color:var(--text-muted);">${esc(a.source_agent)} • ${timeAgo(a.created_at)}</div>
          </div>
          <span class="badge ${a.severity === 'High' ? 'badge-red' : 'badge-amber'}">${esc(a.severity)}</span>
        </div>
      `).join('') || '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:12.5px;">No alerts.</div>';
    }
  }

  function updateDbPill() {
    const pill = document.getElementById('db-status-pill');
    const txt = document.getElementById('db-status-text');
    if (!pill || !txt) return;
    if (!db.stream.enabled) {
      pill.className = 'db-pill paused';
      txt.innerHTML = `${db.mode === 'sqlite' ? 'SQLite' : 'Local DB'} <span class="db-label-long">Paused</span>`;
    } else if (db.mode === 'sqlite') {
      pill.className = 'db-pill';
      txt.innerHTML = `SQLite <span class="db-label-long">Live DB</span>`;
    } else {
      pill.className = 'db-pill local';
      txt.innerHTML = `Local DB <span class="db-label-long">(Offline)</span>`;
    }
  }

  function wireEvents() {
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => navigate(btn.dataset.view));
    });

    const facSel = document.getElementById('facility-select');
    if (facSel) {
      facSel.addEventListener('change', (e) => switchFacility(Number(e.target.value)));
    }

    const search = document.getElementById('global-search');
    const resBox = document.getElementById('search-results');
    if (search && resBox) {
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        if (!q || !state.data) { resBox.classList.remove('open'); return; }
        const matches = [];
        (state.data.assets || []).forEach((a) => {
          if (`${a.asset_name} ${a.asset_type} ${a.zone}`.toLowerCase().includes(q)) {
            matches.push({ title: a.asset_name, sub: `Asset • ${a.zone} • ${a.status}`, view: 'assets' });
          }
        });
        (state.data.maintenance_records || []).forEach((w) => {
          if (`${w.work_order_code} ${w.issue_type} ${w.assigned_team}`.toLowerCase().includes(q)) {
            matches.push({ title: `${w.work_order_code || 'WO'} — ${w.issue_type}`, sub: `Work Order • ${w.status}`, view: 'work-orders' });
          }
        });
        (state.data.alerts || []).forEach((al) => {
          if (`${al.alert_type} ${al.message}`.toLowerCase().includes(q)) {
            matches.push({ title: al.message, sub: `Alert • ${al.severity}`, view: 'alerts' });
          }
        });
        resBox.innerHTML = matches.slice(0, 8).map((m) => `
          <div class="search-result-item" onclick="App.navigate('${m.view}');document.getElementById('search-results').classList.remove('open');">
            <div><div style="font-weight:600;font-size:12.5px;">${esc(m.title)}</div><div style="font-size:11px;color:var(--text-muted);">${esc(m.sub)}</div></div>
            <span style="color:var(--primary);font-size:12px;">&rarr;</span>
          </div>
        `).join('') || '<div style="padding:12px;text-align:center;color:var(--text-muted);font-size:12px;">No matching records.</div>';
        resBox.classList.add('open');
      });
      document.addEventListener('click', (e) => {
        if (!search.contains(e.target) && !resBox.contains(e.target)) resBox.classList.remove('open');
        const np = document.getElementById('notif-popover');
        const nb = document.getElementById('notif-btn');
        if (np && nb && !np.contains(e.target) && !nb.contains(e.target)) np.classList.remove('open');
      });
    }
  }

  async function navigate(view) {
    state.view = view;
    window.location.hash = view;
    toggleSidebar(false);
    if (view === 'database') await loadDbRows();
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function render(silent = false) {
    if (!state.data) return;
    // Highlight sidebar active item
    document.querySelectorAll('#sidebar-nav .nav-item').forEach((btn) => {
      const target = btn.dataset.view;
      const isAgentSub = state.view.startsWith('agent-') && target === 'ai-agents';
      btn.classList.toggle('active', target === state.view || isAgentSub);
    });

    const root = document.getElementById('view-root');
    if (!root) return;

    const map = {
      dashboard: () => Views.renderDashboard(state.data),
      overview: () => Views.renderOverview(state.data),
      'ai-agents': () => Views.renderAIAgents(state.data),
      'agent-energy': () => Agents.renderEnergy(state.data),
      'agent-maintenance': () => Agents.renderMaintenance(state.data),
      'agent-occupancy': () => Agents.renderOccupancy(state.data),
      'agent-security': () => Agents.renderSecurity(state.data),
      'agent-cost': () => Agents.renderCost(state.data),
      modules: () => Views.renderModules(state.data),
      'work-orders': () => Views.renderWorkOrders(state.data),
      assets: () => Views.renderAssets(state.data),
      monitoring: () => Views.renderMonitoring(state.data),
      analytics: () => Views.renderAnalytics(state.data),
      reports: () => Views.renderReports(state.data),
      alerts: () => Views.renderAlerts(state.data),
      schedules: () => Views.renderSchedules(state.data),
      database: () => Views.renderDatabase(state.data),
      integrations: () => Views.renderIntegrations(state.data),
      settings: () => Views.renderSettings(state.data),
    };

    const res = (map[state.view] || map.dashboard)();
    if (silent && state.view === 'database' && document.activeElement && document.activeElement.tagName === 'INPUT') {
      return;
    }
    root.innerHTML = res.html;
    if (res.afterRender) {
      requestAnimationFrame(() => res.afterRender());
    }
  }

  async function switchFacility(fid) {
    state.facilityId = fid;
    await refresh();
    if (state.view === 'database') await loadDbRows();
    render();
    const f = state.data.facilities.find((x) => Number(x.facility_id) === Number(fid));
    if (f) toast(`Switched to ${f.facility_name}`, 'info');
  }

  function toggleSidebar(force) {
    const sb = document.getElementById('sidebar');
    const bd = document.getElementById('mobile-backdrop');
    const open = force !== undefined ? force : !sb.classList.contains('open');
    sb.classList.toggle('open', open);
    bd.classList.toggle('open', open);
  }

  function toggleTheme() {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
    localStorage.setItem('facilityops_theme', dark ? 'light' : 'dark');
    render();
  }

  function toggleNotifications(force) {
    const p = document.getElementById('notif-popover');
    if (p) p.classList.toggle('open', force !== undefined ? force : !p.classList.contains('open'));
  }

  function toggleAI(force) {
    const d = document.getElementById('ai-drawer');
    if (d) d.classList.toggle('open', force !== undefined ? force : !d.classList.contains('open'));
  }

  function openModal(title, html, wide = false) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-card').classList.toggle('wide', wide);
    document.getElementById('modal-overlay').classList.add('open');
  }

  function closeModal() {
    document.getElementById('modal-overlay').classList.remove('open');
  }

  function logout() {
    localStorage.removeItem('facilityops_active_user');
    window.location.href = 'index.html';
  }

  /* Actions persisted to Real-Time DB */
  async function applyRec(recId) {
    await db.applyRecommendation(recId);
    toast('Recommendation applied & savings logged to database!', 'success');
    await refresh(); render();
  }

  async function escalateAlert(alertId) {
    const res = await db.escalateAlert(alertId);
    toast(`Alert escalated! Created Work Order ${res.work_order_code || ''}`, 'success');
    await refresh(); render();
  }

  async function resolveAlert(alertId) {
    await db.updateRow('alerts', alertId, { status: 'Resolved' });
    toast('Alert marked as resolved.', 'success');
    await refresh(); render();
  }

  async function markWOCompleted(id) {
    await db.updateRow('maintenance_records', id, { status: 'Completed' });
    toast('Work Order completed & synced.', 'success');
    await refresh(); render();
  }

  async function quickCreateWO(issue, priority = 'Medium', assetId = null) {
    const aid = assetId || (state.data.assets[0] ? state.data.assets[0].asset_id : 1);
    const woCode = `WO-${Math.floor(2900 + Math.random() * 6900)}`;
    await db.createRow('maintenance_records', {
      asset_id: aid,
      work_order_code: woCode,
      issue_type: issue,
      priority,
      assigned_team: 'Tech Team Alpha',
      estimated_cost: 15000,
      status: 'Open',
    });
    toast(`Created Work Order ${woCode}`, 'success');
    await refresh(); render();
  }

  async function runScenario(scenario) {
    const res = await db.triggerScenario(scenario, state.facilityId);
    toast(`Scenario "${scenario.replace('_', ' ')}" triggered (${(res.changes || []).join(', ')})`, 'warn');
    await refresh();
    if (state.view === 'database') await loadDbRows();
    render();
  }

  async function toggleStream() {
    await db.toggleStream();
    updateDbPill();
    toast(db.stream.enabled ? 'Real-time telemetry resumed' : 'Real-time telemetry paused', 'info');
    render();
  }

  async function stepTelemetry() {
    await db.stepStream(state.facilityId);
    toast('Injected live telemetry reading into database', 'success');
    await refresh(); render();
  }

  async function toggleSchedule(id, enabled) {
    await db.updateRow('schedules', id, { enabled: enabled ? 1 : 0 });
    toast(enabled ? 'Schedule enabled' : 'Schedule paused', 'info');
  }

  async function toggleIntegration(id, enabled) {
    await db.updateRow('integrations', id, { enabled: enabled ? 1 : 0, status: enabled ? 'Connected' : 'Paused' });
    toast(enabled ? 'Integration connected' : 'Integration paused', 'info');
    await refresh(); render();
  }

  async function savePreferences() {
    const currency = document.getElementById('set-currency').value;
    const temp_unit = document.getElementById('set-temp').value;
    const interval = Number(document.getElementById('set-interval').value || 6);
    await db.saveSettings({ currency, temp_unit, stream_interval: String(interval) });
    await db.toggleStream(db.stream.enabled, interval);
    await refresh(); render();
    toast('Settings saved to database', 'success');
  }

  async function resetDB() {
    if (!confirm('Reset and re-seed the entire database to default demo data?')) return;
    await db.resetDatabase();
    state.facilityId = 1;
    await refresh();
    if (state.view === 'database') await loadDbRows();
    render();
    toast('Database reset & re-seeded!', 'success');
  }

  /* Agent Config Modal */
  function openAgentConfig(agentKey) {
    const cfg = (state.data.agent_config || []).find((a) => a.agent_key === agentKey) || { agent_key: agentKey, display_name: agentKey, status: 'Running', auto_execute: 1, threshold_label: 'Threshold', threshold_value: 85, confidence_min: 80 };
    openModal(`Configure ${cfg.display_name}`, `
      <form onsubmit="event.preventDefault(); App.saveAgentConfig('${agentKey}');">
        <div class="form-group">
          <label class="form-label">Agent Runtime Status</label>
          <select class="form-control" id="cfg-status">
            <option value="Running" ${cfg.status === 'Running' ? 'selected' : ''}>Running (Autonomous)</option>
            <option value="Paused" ${cfg.status === 'Paused' ? 'selected' : ''}>Paused (Manual Review)</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">${esc(cfg.threshold_label || 'Alert Threshold')}</label>
          <input type="number" step="0.1" class="form-control" id="cfg-thresh" value="${cfg.threshold_value}">
        </div>
        <div class="form-group">
          <label class="form-label">Minimum AI Confidence (%)</label>
          <input type="number" min="50" max="100" class="form-control" id="cfg-conf" value="${cfg.confidence_min}">
        </div>
        <label style="display:flex;align-items:center;gap:10px;margin:12px 0;font-size:13px;">
          <input type="checkbox" id="cfg-auto" ${Number(cfg.auto_execute) ? 'checked' : ''}>
          Allow automatic ticket creation &amp; setpoint optimization
        </label>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-secondary" onclick="App.closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Configuration</button>
        </div>
      </form>
    `);
  }

  async function saveAgentConfig(agentKey) {
    await db.updateRow('agent_config', agentKey, {
      status: document.getElementById('cfg-status').value,
      threshold_value: Number(document.getElementById('cfg-thresh').value),
      confidence_min: Number(document.getElementById('cfg-conf').value),
      auto_execute: document.getElementById('cfg-auto').checked ? 1 : 0,
    });
    closeModal();
    await refresh(); render();
    toast('Agent configuration saved!', 'success');
  }

  /* Database Explorer Helpers */
  async function loadDbRows() {
    state.dbRows = await db.getTable(state.dbActiveTable, null, state.dbSearch || '');
  }
  async function selectDbTable(table) {
    state.dbActiveTable = table;
    state.dbSearch = '';
    await loadDbRows();
    render();
  }
  async function filterDbTable(q) {
    state.dbSearch = q;
    await loadDbRows();
    const tbody = document.querySelector('#view-root .data-table tbody');
    if (!tbody) { render(); return; }
    const tMeta = (state.data.schema || []).find((t) => t.name === state.dbActiveTable) || { pk: 'id', columns: [] };
    const cols = state.dbRows.length ? Object.keys(state.dbRows[0]) : tMeta.columns.map((c) => c.name);
    tbody.innerHTML = state.dbRows.slice(0, 80).map((r) => `
      <tr>
        ${cols.map((c) => `<td title="${esc(r[c])}">${esc(r[c])}</td>`).join('')}
        <td><button class="btn btn-danger btn-sm" onclick="App.deleteDbRow('${state.dbActiveTable}', '${esc(r[tMeta.pk])}')">Delete</button></td>
      </tr>
    `).join('') || `<tr><td colspan="${cols.length + 1}" style="text-align:center;color:var(--text-muted);padding:24px;">No matches.</td></tr>`;
  }
  function toggleER() { state.dbShowER = !state.dbShowER; render(); }

  async function deleteDbRow(table, id) {
    await db.deleteRow(table, id);
    toast(`Deleted row #${id} from ${table}`, 'info');
    await refresh();
    if (state.view === 'database') await loadDbRows();
    render();
  }

  function openCreateModal(table) {
    const forms = {
      facilities: [
        { name: 'facility_name', label: 'Facility Name', value: '' },
        { name: 'facility_type', label: 'Type', type: 'select', options: ['Corporate Office', 'IT Park', 'Hospital', 'University'] },
        { name: 'location', label: 'Location', value: 'Chennai, TN' },
        { name: 'area_sqft', label: 'Area (sq ft)', type: 'number', value: '150000' },
      ],
      assets: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'asset_name', label: 'Asset Name', value: 'AHU-21' },
        { name: 'asset_type', label: 'Asset Type', type: 'select', options: ['HVAC System', 'Chiller', 'Pump', 'Lighting Zone', 'Utility Meter', 'Security CCTV', 'Access Control', 'Fire Sensor'] },
        { name: 'zone', label: 'Zone', value: 'Floor 2 North' },
        { name: 'status', label: 'Status', type: 'select', options: ['Healthy', 'Attention', 'Critical'] },
        { name: 'health_score', label: 'Health Score (%)', type: 'number', value: '95' },
      ],
      maintenance_records: [
        { name: 'asset_id', label: 'Asset', type: 'select_obj', options: (state.data.assets || []).map((a) => [a.asset_id, `${a.asset_name} (#${a.asset_id})`]) },
        { name: 'work_order_code', label: 'Work Order Code', value: `WO-${Math.floor(2900 + Math.random() * 6900)}` },
        { name: 'issue_type', label: 'Issue / Task', value: 'Filter replacement & check' },
        { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High', 'Critical'] },
        { name: 'assigned_team', label: 'Assigned Team', value: 'Tech Team Alpha' },
        { name: 'estimated_cost', label: 'Estimated Cost (INR)', type: 'number', value: '12000' },
        { name: 'status', label: 'Status', type: 'select', options: ['Open', 'Scheduled', 'In Progress', 'Completed'] },
      ],
      alerts: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'alert_type', label: 'Alert Type', value: 'Energy Anomaly' },
        { name: 'source_agent', label: 'Source Agent', type: 'select', options: ['Energy Agent', 'Maintenance Agent', 'Occupancy Agent', 'Security Agent', 'Cost Agent'] },
        { name: 'message', label: 'Message', value: 'Unusual load spike detected in Zone D' },
        { name: 'severity', label: 'Severity', type: 'select', options: ['Low', 'Medium', 'High'] },
        { name: 'status', label: 'Status', value: 'Active' },
      ],
      schedules: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'name', label: 'Schedule Name', value: 'Night Eco Setback' },
        { name: 'agent_key', label: 'Agent', type: 'select', options: ['energy', 'maintenance', 'occupancy', 'security', 'cost'] },
        { name: 'target_zone', label: 'Target Zone', value: 'All Floors' },
        { name: 'cadence', label: 'Cadence', value: 'Mon–Fri' },
        { name: 'window_time', label: 'Time Window', value: '20:00 – 06:00' },
      ],
      energy_usage: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'electricity_usage', label: 'Electricity (kWh)', type: 'number', value: '2850' },
        { name: 'water_usage', label: 'Water (L/h)', type: 'number', value: '510' },
        { name: 'efficiency_score', label: 'Efficiency (%)', type: 'number', value: '86' },
      ],
      occupancy_records: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'zone', label: 'Zone', value: 'Auditorium' },
        { name: 'occupancy_count', label: 'Occupancy Count', type: 'number', value: '45' },
        { name: 'capacity', label: 'Capacity', type: 'number', value: '120' },
      ],
      security_events: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'event_type', label: 'Event Type', value: 'Tailgating check' },
        { name: 'severity', label: 'Severity', type: 'select', options: ['Low', 'Medium', 'High'] },
        { name: 'location', label: 'Location', value: 'Main Lobby' },
        { name: 'status', label: 'Status', type: 'select', options: ['Open', 'Investigating', 'Resolved'] },
      ],
      cost_reports: [
        { name: 'facility_id', label: 'Facility ID', type: 'number', value: state.facilityId },
        { name: 'category', label: 'Category', type: 'select', options: ['Energy Costs', 'Maintenance', 'Security Operations', 'Administrative'] },
        { name: 'amount', label: 'Amount (INR)', type: 'number', value: '125000' },
        { name: 'budget', label: 'Budget (INR)', type: 'number', value: '140000' },
        { name: 'savings', label: 'Savings (INR)', type: 'number', value: '18000' },
      ],
    };
    const fields = forms[table] || forms.alerts;
    openModal(`Insert Record into ${table.toUpperCase()}`, `
      <form id="create-row-form" onsubmit="event.preventDefault(); App.submitCreateModal('${table}');">
        <div class="form-grid">
          ${fields.map((f) => {
            if (f.type === 'select') {
              return `<div class="form-group"><label class="form-label">${f.label}</label><select class="form-control" name="${f.name}">${f.options.map((o) => `<option>${o}</option>`).join('')}</select></div>`;
            }
            if (f.type === 'select_obj') {
              return `<div class="form-group"><label class="form-label">${f.label}</label><select class="form-control" name="${f.name}">${f.options.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}</select></div>`;
            }
            return `<div class="form-group"><label class="form-label">${f.label}</label><input class="form-control" name="${f.name}" type="${f.type || 'text'}" value="${esc(f.value)}" required></div>`;
          }).join('')}
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-secondary" onclick="App.closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save to Database</button>
        </div>
      </form>
    `);
  }

  async function submitCreateModal(table) {
    const form = document.getElementById('create-row-form');
    const fd = new FormData(form);
    const payload = {};
    for (const [k, v] of fd.entries()) {
      payload[k] = k.match(/(_id|sqft|count|capacity|score|cost|usage|amount|budget|savings)$/) && v !== '' && !isNaN(Number(v)) ? Number(v) : v;
    }
    if (table === 'schedules') payload.enabled = 1;
    await db.createRow(table, payload);
    closeModal();
    await refresh();
    if (state.view === 'database') await loadDbRows();
    render();
    toast(`Inserted new row into ${table.toUpperCase()}`, 'success');
  }

  function openArchitectureModal() {
    openModal('FacilityOps AI — Architecture & Quick Guide', `
      <div class="stack">
        <p style="margin:0;font-size:13px;color:var(--text-secondary);">
          This platform combines the <strong>preethis-code/facilityops-ai-platform</strong> repository with the
          <strong>Agentic FacilityOps AI PDF Blueprint</strong> and runs 100% locally with real-time persistence:
        </p>
        <div class="list-row"><div><div class="list-row-title">Mode 1: SQLite Live Server (server.py)</div><div class="list-row-sub">Run <code>python server.py</code> or double-click <code>START_SERVER.bat</code>. Uses SQLite WAL + Server-Sent Events at <code>http://localhost:8000</code>.</div></div></div>
        <div class="list-row"><div><div class="list-row-title">Mode 2: Zero-Server Offline Mode</div><div class="list-row-sub">Double-click <code>dashboard.html</code> directly — automatically activates the built-in browser database with cross-tab BroadcastChannel real-time sync.</div></div></div>
        <div class="pdf-pipeline">
          <div class="pdf-pipe-node">Data Sources &rarr; Validation &rarr; 5 Autonomous Agents &rarr; Intelligence Engine &rarr; Alerts &amp; DB</div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button class="btn btn-secondary btn-sm" onclick="App.closeModal();App.navigate('overview');">Full Architecture View</button>
          <button class="btn btn-primary btn-sm" onclick="App.closeModal();App.navigate('database');">Explore Database</button>
        </div>
      </div>
    `, true);
  }

  /* Local AI Assistant (Queries live database state directly!) */
  function seedWelcomeAI() {
    const box = document.getElementById('ai-messages');
    if (!box) return;
    box.innerHTML = `<div class="ai-msg bot">Hello ${esc((state.user.full_name || 'Arjun').split(' ')[0])}! I'm connected directly to your live <strong>${db.mode === 'sqlite' ? 'SQLite' : 'Local'} database</strong>. Ask me about energy savings, critical assets, occupancy, alerts, or trigger a live simulation.</div>`;
  }

  function submitAI() {
    const inp = document.getElementById('ai-input');
    const q = inp.value.trim();
    if (!q) return;
    inp.value = '';
    askAI(q);
  }

  async function askAI(question) {
    const box = document.getElementById('ai-messages');
    if (!box) return;
    toggleAI(true);
    box.innerHTML += `<div class="ai-msg user">${esc(question)}</div>`;
    const ql = question.toLowerCase();
    const d = state.data;
    let reply = '';

    if (ql.includes('spike') || ql.includes('simulat')) {
      await runScenario('energy_spike');
      reply = '⚡ Triggered Energy Spike Scenario!\n• Inserted 4,380 kWh reading into ENERGY_USAGE\n• Logged High-severity alert in ALERTS\n• Energy Agent recommends immediate Chiller-2 peak shaving.';
    } else if (ql.includes('critical') || ql.includes('asset') || ql.includes('maint')) {
      const crit = (d.assets || []).filter((a) => a.status !== 'Healthy');
      reply = `🔧 Found ${crit.length} assets needing attention:\n` + crit.slice(0, 5).map((a) => `• ${a.asset_name} (${a.status}, ${a.health_score}% health, ${a.vibration_mms} mm/s)`).join('\n');
    } else if (ql.includes('energy') || ql.includes('power') || ql.includes('water') || ql.includes('saving')) {
      const last = (d.energy_usage || [])[d.energy_usage.length - 1] || { electricity_usage: 0, water_usage: 0, efficiency_score: 82 };
      const sav = (d.cost_reports || []).reduce((s, r) => s + Number(r.savings || 0), 0);
      reply = `⚡ Energy Telemetry (Live DB):\n• Electricity: ${Math.round(last.electricity_usage)} kWh\n• Water: ${Math.round(last.water_usage)} L/h\n• Efficiency Score: ${last.efficiency_score}%\n• Verified Cost Savings: ${fmtMoney(sav)}`;
    } else if (ql.includes('sec') || ql.includes('cctv') || ql.includes('threat')) {
      const openSec = (d.security_events || []).filter((e) => e.status !== 'Resolved').length;
      reply = `🛡️ Security Status:\n• ${d.security_events.length} total events logged\n• ${openSec} open/investigating incidents\n• Threat Detection Accuracy: 98.6%\n• CCTV 48/50 | Access Control 12/12 online.`;
    } else if (ql.includes('occ') || ql.includes('space') || ql.includes('zone')) {
      const z = (d.occupancy_records || []).filter((r) => r.zone !== 'Building Total');
      const cnt = z.reduce((s, r) => s + Number(r.occupancy_count || 0), 0);
      const cap = z.reduce((s, r) => s + Number(r.capacity || 100), 0) || 1;
      reply = `👥 Occupancy Intelligence:\n• Current building load: ${Math.round((cnt / cap) * 100)}% (${cnt}/${cap})\n• Peak hours: 10 AM – 12 PM\n• Forecast accuracy: 85%.`;
    } else {
      const openAlerts = (d.alerts || []).filter((a) => a.status === 'Active').length;
      const openWOs = (d.maintenance_records || []).filter((w) => w.status !== 'Completed').length;
      const rows = (d.schema || []).reduce((s, t) => s + Number(t.row_count || 0), 0);
      reply = `📊 Live Facility Summary (${db.mode.toUpperCase()} DB • ${rows} rows):\n• Active Alerts: ${openAlerts}\n• Open Work Orders: ${openWOs}\n• Assets Monitored: ${(d.assets || []).length}\n• Facility Health: 94/100\n\nTry asking about "energy savings", "critical assets", "security status", or "run energy spike".`;
    }

    box.innerHTML += `<div class="ai-msg bot">${esc(reply)}</div>`;
    box.scrollTop = box.scrollHeight;
  }

  async function saveRemoteServer() {
    const inp = document.getElementById('set-api-base');
    const url = inp ? inp.value.trim().replace(/\/+$/, '') : '';
    try {
      if (url) localStorage.setItem('facilityops_api_base', url);
      else localStorage.removeItem('facilityops_api_base');
    } catch (_e) {}
    toast(url ? 'Connecting to remote SQLite server…' : 'Switching to Local Browser DB…', 'info');
    setTimeout(() => { window.location.reload(); }, 350);
  }

  global.App = {
    db, state, init, navigate, refresh, switchFacility,
    toggleSidebar, toggleTheme, toggleNotifications, toggleAI,
    openModal, closeModal, logout, fmtMoney, fmtTemp, timeAgo,
    applyRec, escalateAlert, resolveAlert, markWOCompleted, quickCreateWO,
    runScenario, toggleStream, stepTelemetry, toggleSchedule, toggleIntegration,
    savePreferences, saveRemoteServer, resetDB, openAgentConfig, saveAgentConfig,
    selectDbTable, filterDbTable, toggleER, deleteDbRow, openCreateModal, submitCreateModal,
    openArchitectureModal, submitAI, askAI,
  };

  if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);
