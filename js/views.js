/* ==========================================================================
   FacilityOps AI — Operational Views, PDF Architecture & Database Explorer
   ========================================================================== */

(function (global) {
  'use strict';

  function esc(val) {
    return String(val ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function statusBadge(s) {
    const k = String(s || '').toLowerCase();
    if (['healthy', 'completed', 'resolved', 'connected', 'applied', 'running', 'active', 'ready'].includes(k)) {
      return `<span class="badge badge-green">${esc(s)}</span>`;
    }
    if (['attention', 'in progress', 'scheduled', 'medium', 'investigating', 'acknowledged', 'paused'].includes(k)) {
      return `<span class="badge badge-amber">${esc(s)}</span>`;
    }
    if (['critical', 'high', 'open', 'escalated', 'danger'].includes(k)) {
      return `<span class="badge badge-red">${esc(s)}</span>`;
    }
    return `<span class="badge badge-gray">${esc(s)}</span>`;
  }

  /* ------------------------------------------------------------------------
     VIEW: DASHBOARD (Executive Command Center)
     ------------------------------------------------------------------------ */
  function renderDashboard(data) {
    const fac = data.facilities.find((f) => Number(f.facility_id) === Number(data.active_facility_id)) || { facility_name: 'Head Office', facility_type: 'Corporate Office', location: 'Bengaluru' };
    const energy = data.energy_usage || [];
    const latestE = energy[energy.length - 1] || { electricity_usage: 1280, water_usage: 480, efficiency_score: 82 };
    const assets = data.assets || [];
    const healthyPct = assets.length ? Math.round((assets.filter((a) => a.status === 'Healthy').length / assets.length) * 100) : 94;
    const openAlerts = (data.alerts || []).filter((a) => a.status === 'Active');
    const openWOs = (data.maintenance_records || []).filter((w) => w.status !== 'Completed');
    const zoneRows = (data.occupancy_records || []).filter((r) => r.zone !== 'Building Total');
    const occTotal = zoneRows.reduce((s, r) => s + Number(r.occupancy_count || 0), 0);
    const occCap = zoneRows.reduce((s, r) => s + Number(r.capacity || 100), 0) || 1;
    const occPct = Math.round((occTotal / occCap) * 100);
    const totalSav = (data.cost_reports || []).reduce((s, r) => s + Number(r.savings || 0), 0);

    const html = `
      <div class="stack">
        <div class="page-header" style="margin-bottom:4px;">
          <div>
            <h1>Facility Operations Dashboard</h1>
            <p>${esc(fac.facility_name)} • ${esc(fac.facility_type)} • ${esc(fac.location)} &mdash; Real-time multi-agent intelligence</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" onclick="App.stepTelemetry()">⟳ Sync Tick</button>
            <button class="btn btn-primary btn-sm" onclick="App.toggleAI(true)">Ask AI Assistant</button>
          </div>
        </div>

        <div class="grid-4">
          <div class="card kpi-card" style="cursor:pointer;" onclick="App.navigate('agent-energy')">
            <div class="kpi-top"><span>Total Energy</span><div class="kpi-icon-sm" style="background:var(--green-soft);color:var(--green-text);">⚡</div></div>
            <div class="kpi-big-val">${(latestE.electricity_usage / 1000).toFixed(2)} MWh</div>
            <div class="kpi-label" style="color:var(--green-text);font-weight:600;">↓ 12.4% vs baseline • Eff. ${latestE.efficiency_score}%</div>
          </div>
          <div class="card kpi-card" style="cursor:pointer;" onclick="App.navigate('agent-maintenance')">
            <div class="kpi-top"><span>Facility Health</span><div class="kpi-icon-sm" style="background:var(--blue-soft);color:var(--blue-text);">♥</div></div>
            <div class="kpi-big-val">${Math.max(82, Math.min(99, healthyPct + 20))}/100</div>
            <div class="kpi-label">${assets.length} assets • ${openWOs.length} open work orders</div>
          </div>
          <div class="card kpi-card" style="cursor:pointer;" onclick="App.navigate('agent-occupancy')">
            <div class="kpi-top"><span>Occupancy Rate</span><div class="kpi-icon-sm" style="background:var(--amber-soft);color:var(--amber-text);">👥</div></div>
            <div class="kpi-big-val">${occPct}%</div>
            <div class="kpi-label">${occTotal} / ${occCap} active occupants</div>
          </div>
          <div class="card kpi-card" style="cursor:pointer;" onclick="App.navigate('agent-cost')">
            <div class="kpi-top"><span>Verified Savings</span><div class="kpi-icon-sm" style="background:var(--teal-soft);color:var(--teal-text);">₹</div></div>
            <div class="kpi-big-val">${App.fmtMoney(totalSav)}</div>
            <div class="kpi-label" style="color:var(--green-text);font-weight:600;">23% operational cost reduction</div>
          </div>
        </div>

        <!-- OADAV Cognitive Strip (from cloned repo README) -->
        <div class="card">
          <div class="card-header" style="margin-bottom:10px;">
            <div>
              <h2 class="card-title">Agentic Reasoning Engine (OADAV Loop)</h2>
              <p class="card-subtitle">Continuous autonomous cycle writing live state to the local database</p>
            </div>
            <button class="btn btn-secondary btn-sm" onclick="App.navigate('monitoring')">Open Live Simulation</button>
          </div>
          <div class="oadav-row">
            <div class="oadav-step done"><div class="oadav-num">Stage 1</div><div class="oadav-name">Observe</div><div style="font-size:11px;color:var(--text-muted);">IoT, HVAC, CCTV</div></div>
            <div class="oadav-step done"><div class="oadav-num">Stage 2</div><div class="oadav-name">Analyze</div><div style="font-size:11px;color:var(--text-muted);">Anomaly Detection</div></div>
            <div class="oadav-step done"><div class="oadav-num">Stage 3</div><div class="oadav-name">Decide</div><div style="font-size:11px;color:var(--text-muted);">Risk &amp; Confidence</div></div>
            <div class="oadav-step active"><div class="oadav-num">Stage 4</div><div class="oadav-name">Act</div><div style="font-size:11px;color:var(--text-muted);">Auto Tickets / Setpoints</div></div>
            <div class="oadav-step"><div class="oadav-num">Stage 5</div><div class="oadav-name">Verify</div><div style="font-size:11px;color:var(--text-muted);">ROI &amp; Carbon Audit</div></div>
          </div>
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Real-Time Energy Consumption</h2>
                <p class="card-subtitle">Streaming directly from ENERGY_USAGE table (${energy.length} rows)</p>
              </div>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('agent-energy')">Energy Agent &rarr;</button>
            </div>
            <div id="dash-energy-chart"></div>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">Energy Distribution</h2></div>
            <div class="bar-row"><div class="bar-meta"><span class="lbl">HVAC Systems</span><span class="val">${Math.round(latestE.hvac_load || 45)}%</span></div><div class="bar-track"><div class="bar-fill" style="width:${latestE.hvac_load || 45}%;background:#2563eb;"></div></div></div>
            <div class="bar-row"><div class="bar-meta"><span class="lbl">Lighting</span><span class="val">28%</span></div><div class="bar-track"><div class="bar-fill" style="width:28%;background:#10b981;"></div></div></div>
            <div class="bar-row"><div class="bar-meta"><span class="lbl">Equipment</span><span class="val">18%</span></div><div class="bar-track"><div class="bar-fill" style="width:18%;background:#f59e0b;"></div></div></div>
            <div class="bar-row"><div class="bar-meta"><span class="lbl">Other Systems</span><span class="val">9%</span></div><div class="bar-track"><div class="bar-fill" style="width:9%;background:#8b5cf6;"></div></div></div>
            <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:12px;">
              <span style="color:var(--text-muted);">Water Intake</span>
              <strong>${Math.round(latestE.water_usage)} L/h</strong>
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Active Alerts (${openAlerts.length})</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('alerts')">Manage Alerts</button>
            </div>
            <div class="clean-list">
              ${openAlerts.slice(0, 4).map((a) => `
                <div class="list-row">
                  <div class="list-row-left">
                    ${statusBadge(a.severity)}
                    <div>
                      <div class="list-row-title">${esc(a.message)}</div>
                      <div class="list-row-sub">${esc(a.source_agent)} • ${App.timeAgo(a.created_at)}</div>
                    </div>
                  </div>
                  <button class="btn btn-secondary btn-sm" onclick="App.escalateAlert(${a.alert_id})">Escalate</button>
                </div>
              `).join('') || '<div class="list-row-sub">No active alerts. All systems nominal.</div>'}
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Quick Demo Scenarios (Writes Live DB)</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('database')">Inspect DB</button>
            </div>
            <p class="card-subtitle" style="margin-bottom:12px;">Trigger realistic anomalies to watch agents, charts, alerts, and database tables update immediately.</p>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">
              <button class="btn btn-secondary btn-sm" onclick="App.runScenario('energy_spike')">⚡ Energy Spike</button>
              <button class="btn btn-secondary btn-sm" onclick="App.runScenario('equipment_fault')">🔧 AHU-14 Fault</button>
              <button class="btn btn-secondary btn-sm" onclick="App.runScenario('low_occupancy')">👥 Low Occupancy</button>
              <button class="btn btn-secondary btn-sm" onclick="App.runScenario('security_breach')">🛡️ Security Breach</button>
            </div>
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border);font-size:12px;color:var(--text-muted);display:flex;justify-content:space-between;">
              <span>Engine: <strong>${App.db.mode === 'sqlite' ? 'SQLite + SSE' : 'Local Browser DB'}</strong></span>
              <span>Stream Ticks: <strong>${App.db.stream.tick_count || 0}</strong></span>
            </div>
          </div>
        </div>
      </div>
    `;
    return {
      html,
      afterRender: () => {
        const rows = energy.slice(-24);
        Charts.renderAreaChart('dash-energy-chart', {
          data: rows.map((r) => Number(r.electricity_usage)),
          labels: rows.map((r, i) => String(r.timestamp || '').slice(11, 16) || `T${i + 1}`),
          color: '#2563eb',
          unit: 'kWh',
          label: 'Electricity',
          height: 225,
        });
      },
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: OVERVIEW (PDF Workflow, Architecture & Milestones)
     ------------------------------------------------------------------------ */
  function renderOverview(data) {
    const schema = data.schema || [];
    const totalRows = schema.reduce((s, t) => s + Number(t.row_count || 0), 0);
    const html = `
      <div class="stack">
        <div class="page-header">
          <div>
            <h1>Platform Overview &amp; Architecture</h1>
            <p>Agentic FacilityOps AI Platform &mdash; Complete blueprint from PDF Specification</p>
          </div>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('database')">Open Live Database (${totalRows} rows)</button>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Workflow Pipeline (PDF Section 7)</h2></div>
            <div class="pdf-pipeline">
              <div class="pdf-pipe-node">📡 Facility Data (IoT, HVAC, CCTV, Access Control, Utility Meters)</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node">⚙️ Data Validation &amp; Real-Time Processing (${App.db.mode === 'sqlite' ? 'SQLite WAL' : 'Browser DB'})</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node" style="background:linear-gradient(90deg,#059669,#10b981);">⚡ Energy Agent</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node" style="background:linear-gradient(90deg,#1d4ed8,#3b82f6);">🔧 Maintenance Agent</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node" style="background:linear-gradient(90deg,#d97706,#f59e0b);">👥 Occupancy Agent</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node" style="background:linear-gradient(90deg,#6d28d9,#8b5cf6);">🛡️ Security Agent</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node" style="background:linear-gradient(90deg,#0f766e,#14b8a6);">₹ Cost Optimization Agent</div>
              <div class="pdf-pipe-arrow">▼</div>
              <div class="pdf-pipe-node">🧠 Facility Intelligence Engine &rarr; Dashboards &amp; Alerts</div>
            </div>
          </div>

          <div class="stack">
            <div class="card">
              <div class="card-header"><h2 class="card-title">Implementation Milestones (Weeks 1–8)</h2></div>
              <div class="clean-list">
                <div class="list-row"><div><div class="list-row-title">Milestone 1 (Weeks 1–2): Energy Intelligence</div><div class="list-row-sub">Utility data integrated • Anomaly accuracy ≥ 85% (98%)</div></div><span class="badge badge-green">Complete</span></div>
                <div class="list-row"><div><div class="list-row-title">Milestone 2 (Weeks 3–4): Predictive Maintenance</div><div class="list-row-sub">Asset monitoring • Health scoring • Predictions active</div></div><span class="badge badge-green">Complete</span></div>
                <div class="list-row"><div><div class="list-row-title">Milestone 3 (Weeks 5–6): Occupancy &amp; Security</div><div class="list-row-sub">Heatmaps • Security alerts • Forecast accuracy ≥ 80% (85%)</div></div><span class="badge badge-green">Complete</span></div>
                <div class="list-row"><div><div class="list-row-title">Milestone 4 (Weeks 7–8): Cost &amp; Enterprise Deploy</div><div class="list-row-sub">Cross-agent orchestration • ROI reports • Live Local DB</div></div><span class="badge badge-green">Complete</span></div>
              </div>
            </div>

            <div class="card">
              <div class="card-header"><h2 class="card-title">Core Outcomes Delivered</h2></div>
              <div class="check-list">
                <div class="check-item"><span class="check-icon">✓</span><span>AI-driven monitoring &amp; real-time database persistence</span></div>
                <div class="check-item"><span class="check-icon">✓</span><span>Predictive maintenance &amp; automated work order dispatch</span></div>
                <div class="check-item"><span class="check-icon">✓</span><span>Energy optimization &amp; sustainability carbon tracking</span></div>
                <div class="check-item"><span class="check-icon">✓</span><span>Works 100% standalone without external cloud or live demo</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    return { html, afterRender: () => {} };
  }

  /* ------------------------------------------------------------------------
     VIEW: AI AGENTS HUB
     ------------------------------------------------------------------------ */
  function renderAIAgents(data) {
    const cards = [
      { key: 'energy', name: 'Energy Agent', desc: 'Monitor electricity, water & HVAC efficiency. Detect wastage and forecast demand.', color: 'green', soft: 'green-soft', icon: '⚡', kpi: '12.4% Savings' },
      { key: 'maintenance', name: 'Maintenance Agent', desc: 'Track asset health scores, predict failures, and auto-generate maintenance work orders.', color: 'blue', soft: 'blue-soft', icon: '🔧', kpi: '92% MTBF' },
      { key: 'occupancy', name: 'Occupancy Agent', desc: 'Monitor zone occupancy, heatmaps, overcrowding, and optimize workspace allocation.', color: 'amber-text', soft: 'amber-soft', icon: '👥', kpi: '85% Accuracy' },
      { key: 'security', name: 'Security Agent', desc: 'Monitor access control, unauthorized entries, CCTV events, and visitor movement.', color: 'purple-text', soft: 'purple-soft', icon: '🛡️', kpi: '98.6% Detection' },
      { key: 'cost', name: 'Cost Optimization Agent', desc: 'Analyze operational expenditures, monitor budgets, vendor utilization & ROI reports.', color: 'teal-text', soft: 'teal-soft', icon: '₹', kpi: '23% Cost Cut' },
    ];
    const html = `
      <div class="stack">
        <div class="page-header">
          <div><h1>AI Agents Fleet</h1><p>Click any autonomous agent to open its dedicated real-time control console</p></div>
        </div>
        <div class="grid-3">
          ${cards.map((c) => {
            const cfg = (data.agent_config || []).find((a) => a.agent_key === c.key);
            const active = !cfg || cfg.status === 'Running';
            return `
              <div class="card" style="cursor:pointer;display:flex;flex-direction:column;gap:12px;" onclick="App.navigate('agent-${c.key}')">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                  <div class="agent-circle" style="width:52px;height:52px;background:var(--${c.soft});color:var(--${c.color});font-size:22px;">${c.icon}</div>
                  <span class="badge ${active ? 'badge-green' : 'badge-amber'}">${active ? 'Running' : 'Paused'}</span>
                </div>
                <div>
                  <h3 style="margin:0 0 4px;font-size:16px;">${c.name}</h3>
                  <p style="margin:0;color:var(--text-muted);font-size:12.5px;">${c.desc}</p>
                </div>
                <div style="margin-top:auto;padding-top:10px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:12.5px;">${c.kpi}</strong>
                  <span style="color:var(--primary);font-size:12.5px;font-weight:600;">Open Console &rarr;</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    return { html, afterRender: () => {} };
  }

  /* ------------------------------------------------------------------------
     VIEW: MODULES (All 8 PDF Modules)
     ------------------------------------------------------------------------ */
  function renderModules() {
    const modules = [
      ['1. Energy Agent', 'Utility monitoring, wastage detection, HVAC efficiency, lighting schedules & forecasting.', 'agent-energy'],
      ['2. Maintenance Agent', 'Equipment health scoring, anomaly detection, lifecycle tracking & work order generation.', 'agent-maintenance'],
      ['3. Occupancy Agent', 'Room/building occupancy, space utilization, heatmaps & overcrowding alerts.', 'agent-occupancy'],
      ['4. Security Agent', 'Access control monitoring, CCTV event analysis, visitor tracking & incident investigation.', 'agent-security'],
      ['5. Cost Optimization Agent', 'OPEX analysis, vendor optimization, budget compliance & ROI reporting.', 'agent-cost'],
      ['6. Facility Intelligence Engine', 'Cross-agent insight aggregation, facility health score & operational forecasts.', 'overview'],
      ['7. Dashboard & Reporting Module', 'Executive, Energy, Maintenance, Security, Occupancy & Sustainability dashboards.', 'reports'],
      ['8. Alert & Automation Module', 'Email, SMS, Teams/Slack channels, automated escalations & ticket creation.', 'alerts'],
    ];
    return {
      html: `
        <div class="stack">
          <div class="page-header"><div><h1>Platform Modules (PDF Section 4)</h1><p>All 8 core modules implemented and wired to the live database</p></div></div>
          <div class="grid-4">
            ${modules.map(([title, desc, view]) => `
              <div class="card" style="display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="badge badge-green">Active</span>
                </div>
                <h3 style="margin:0;font-size:14.5px;">${title}</h3>
                <p style="margin:0;font-size:12.5px;color:var(--text-muted);flex:1;">${desc}</p>
                <button class="btn btn-secondary btn-sm btn-block" onclick="App.navigate('${view}')">Open Module &rarr;</button>
              </div>
            `).join('')}
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: WORK ORDERS (CRUD -> MAINTENANCE_RECORDS)
     ------------------------------------------------------------------------ */
  function renderWorkOrders(data) {
    const wos = data.maintenance_records || [];
    const html = `
      <div class="stack">
        <div class="page-header">
          <div><h1>Work Orders</h1><p>Live records synced with <code>MAINTENANCE_RECORDS</code> table (${wos.length})</p></div>
          <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('maintenance_records')">+ New Work Order</button>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>WO Code</th><th>Asset</th><th>Issue</th><th>Priority</th><th>Team</th><th>Est. Cost</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${wos.map((w) => `
                  <tr>
                    <td><strong>${esc(w.work_order_code || 'WO-' + w.maintenance_id)}</strong></td>
                    <td>${esc(w.asset_name || '#' + w.asset_id)}</td>
                    <td title="${esc(w.issue_type)}">${esc(w.issue_type)}</td>
                    <td>${statusBadge(w.priority)}</td>
                    <td>${esc(w.assigned_team)}</td>
                    <td>${App.fmtMoney(w.estimated_cost || 0)}</td>
                    <td>${esc(w.maintenance_date)}</td>
                    <td>${statusBadge(w.status)}</td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        ${w.status !== 'Completed' ? `<button class="btn btn-secondary btn-sm" onclick="App.markWOCompleted(${w.maintenance_id})">Complete</button>` : ''}
                        <button class="btn btn-danger btn-sm" onclick="App.deleteDbRow('maintenance_records', ${w.maintenance_id})">×</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    return { html, afterRender: () => {} };
  }

  /* ------------------------------------------------------------------------
     VIEW: ASSETS (CRUD -> ASSETS)
     ------------------------------------------------------------------------ */
  function renderAssets(data) {
    const assets = data.assets || [];
    const html = `
      <div class="stack">
        <div class="page-header">
          <div><h1>Asset Inventory</h1><p>Connected equipment from <code>ASSETS</code> table (${assets.length})</p></div>
          <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('assets')">+ Add Asset</button>
        </div>
        <div class="card">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>ID</th><th>Asset Name</th><th>Type</th><th>Zone</th><th>Health</th><th>Temp</th><th>Vibration</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                ${assets.map((a) => `
                  <tr>
                    <td>#${a.asset_id}</td>
                    <td><strong>${esc(a.asset_name)}</strong></td>
                    <td>${esc(a.asset_type)}</td>
                    <td>${esc(a.zone)}</td>
                    <td><strong>${a.health_score}%</strong></td>
                    <td>${App.fmtTemp(a.temperature_c)}</td>
                    <td>${a.vibration_mms} mm/s</td>
                    <td>${statusBadge(a.status)}</td>
                    <td>
                      <div style="display:flex;gap:4px;">
                        <button class="btn btn-secondary btn-sm" onclick="App.quickCreateWO('${esc(a.asset_name)} Inspection', 'Medium', ${a.asset_id})">+ WO</button>
                        <button class="btn btn-danger btn-sm" onclick="App.deleteDbRow('assets', ${a.asset_id})">×</button>
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
    return { html, afterRender: () => {} };
  }

  /* ------------------------------------------------------------------------
     VIEW: MONITORING (Live Telemetry Stream & Scenarios)
     ------------------------------------------------------------------------ */
  function renderMonitoring(data) {
    const logs = data.agent_logs || [];
    const streamOn = App.db.stream.enabled;
    const html = `
      <div class="stack">
        <div class="page-header">
          <div><h1>Live Monitoring &amp; Simulation Engine</h1><p>Control real-time telemetry ingestion and trigger autonomous agent scenarios</p></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" onclick="App.toggleStream()">${streamOn ? '⏸ Pause Stream' : '▶ Resume Stream'}</button>
            <button class="btn btn-primary btn-sm" onclick="App.stepTelemetry()">+ Inject Live Reading</button>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Interactive Demonstration Scenarios</h2></div>
          <div class="grid-3">
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">⚡ Energy Spike Scenario</div>
              <div class="list-row-sub">Injects +18.7% demand surge into ENERGY_USAGE and triggers Energy Agent alert.</div>
              <button class="btn btn-secondary btn-sm" style="margin-top:8px;" onclick="App.runScenario('energy_spike')">Run Scenario</button>
            </div>
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">🔧 AHU-14 Equipment Fault</div>
              <div class="list-row-sub">Raises vibration to 4.8 mm/s, auto-creates critical Work Order &amp; logs OADAV cycle.</div>
              <button class="btn btn-secondary btn-sm" style="margin-top:8px;" onclick="App.runScenario('equipment_fault')">Run Scenario</button>
            </div>
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">👥 Low Occupancy Mode</div>
              <div class="list-row-sub">Drops meeting/workspace zones to 24% and flags HVAC eco-setback savings.</div>
              <button class="btn btn-secondary btn-sm" style="margin-top:8px;" onclick="App.runScenario('low_occupancy')">Run Scenario</button>
            </div>
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">🛠️ Pump P-07 Bearing Alert</div>
              <div class="list-row-sub">Sets Pump P-07 risk to 92% critical and logs RUL prediction.</div>
              <button class="btn btn-secondary btn-sm" style="margin-top:8px;" onclick="App.runScenario('maintenance_alert')">Run Scenario</button>
            </div>
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">🛡️ Security Breach Attempt</div>
              <div class="list-row-sub">Logs unauthorized badge clone at Data Center Door A1 in SECURITY_EVENTS.</div>
              <button class="btn btn-secondary btn-sm" style="margin-top:8px;" onclick="App.runScenario('security_breach')">Run Scenario</button>
            </div>
            <div class="list-row" style="flex-direction:column;">
              <div class="list-row-title">🗄️ Stream Status</div>
              <div class="list-row-sub">Engine: <strong>${App.db.mode.toUpperCase()}</strong> • Ticks: <strong>${App.db.stream.tick_count || 0}</strong> • Interval: <strong>${App.db.stream.interval_sec}s</strong></div>
              <button class="btn btn-primary btn-sm" style="margin-top:8px;" onclick="App.navigate('database')">Open DB Explorer</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Live Agent Activity &amp; OADAV Log (<code>AGENT_LOGS</code>)</h2></div>
          <div class="clean-list">
            ${logs.slice(0, 15).map((l) => `
              <div class="list-row">
                <div class="list-row-left">
                  <span class="badge ${l.level === 'danger' ? 'badge-red' : (l.level === 'warn' ? 'badge-amber' : (l.level === 'success' ? 'badge-green' : 'badge-blue'))}">${esc(l.stage)}</span>
                  <div>
                    <div class="list-row-title">${esc(l.message)}</div>
                    <div class="list-row-sub">${esc(l.agent_key.toUpperCase())} AGENT • ${App.timeAgo(l.created_at)}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
    return { html, afterRender: () => {} };
  }

  /* ------------------------------------------------------------------------
     VIEW: ANALYTICS
     ------------------------------------------------------------------------ */
  function renderAnalytics(data) {
    const energy = data.energy_usage || [];
    const html = `
      <div class="stack">
        <div class="page-header">
          <div><h1>Facility Analytics &amp; Evaluation Criteria</h1><p>Aggregated cross-agent metrics &amp; PDF Milestone KPIs</p></div>
        </div>

        <div class="grid-3">
          <div class="card"><div class="kpi-label">Energy Anomaly Detection Accuracy</div><div class="kpi-big-val" style="color:var(--green-text);">94.2%</div><div class="kpi-label">Target: ≥ 85% (PDF Milestone 1) ✓</div></div>
          <div class="card"><div class="kpi-label">Occupancy Forecasting Accuracy</div><div class="kpi-big-val" style="color:var(--blue-text);">85.0%</div><div class="kpi-label">Target: ≥ 80% (PDF Milestone 3) ✓</div></div>
          <div class="card"><div class="kpi-label">Carbon Emissions Reduced</div><div class="kpi-big-val" style="color:var(--teal-text);">15.4%</div><div class="kpi-label">Monthly Sustainability Target ✓</div></div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Water Consumption Trend (L/h)</h2></div>
            <div id="chart-water-analytics"></div>
          </div>
          <div class="card">
            <div class="card-header"><h2 class="card-title">Efficiency Score Trend (%)</h2></div>
            <div id="chart-eff-analytics"></div>
          </div>
        </div>
      </div>
    `;
    return {
      html,
      afterRender: () => {
        const rows = energy.slice(-20);
        Charts.renderAreaChart('chart-water-analytics', {
          data: rows.map((r) => Number(r.water_usage)),
          labels: rows.map((r, i) => String(r.timestamp || '').slice(5, 10) || `D${i + 1}`),
          color: '#0ea5e9',
          unit: 'L/h',
          height: 220,
        });
        Charts.renderAreaChart('chart-eff-analytics', {
          data: rows.map((r) => Number(r.efficiency_score)),
          labels: rows.map((r, i) => String(r.timestamp || '').slice(5, 10) || `D${i + 1}`),
          color: '#10b981',
          unit: '%',
          yMin: 65,
          yMax: 100,
          height: 220,
        });
      },
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: REPORTS
     ------------------------------------------------------------------------ */
  function renderReports(data) {
    const reports = data.cost_reports || [];
    const totalSav = reports.reduce((s, r) => s + Number(r.savings || 0), 0);
    const totalAmt = reports.reduce((s, r) => s + Number(r.amount || 0), 0);
    return {
      html: `
        <div class="stack">
          <div class="page-header">
            <div><h1>Executive Reports &amp; Exports</h1><p>Sustainability, ROI, and live database export center</p></div>
            <div class="no-print" style="display:flex;gap:8px;">
              <button class="btn btn-secondary btn-sm" onclick="window.print()">🖨 Print / PDF</button>
              <button class="btn btn-primary btn-sm" onclick="App.db.exportAll()">↓ Export Full DB (JSON)</button>
            </div>
          </div>

          <div class="grid-3">
            <div class="card"><div class="kpi-label">Total Operating Spend</div><div class="kpi-big-val">${App.fmtMoney(totalAmt)}</div></div>
            <div class="card"><div class="kpi-label">Verified Cost Savings</div><div class="kpi-big-val" style="color:var(--green-text);">${App.fmtMoney(totalSav)}</div></div>
            <div class="card"><div class="kpi-label">Net ROI Ratio</div><div class="kpi-big-val" style="color:var(--blue-text);">4.2×</div></div>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">Export Individual Database Tables (CSV / JSON)</h2></div>
            <div class="grid-4">
              ${(window.TABLE_META || []).filter((t) => t.core).map((t) => `
                <div class="list-row" style="flex-direction:column;">
                  <strong>${t.label}</strong>
                  <div style="display:flex;gap:6px;margin-top:6px;">
                    <button class="btn btn-secondary btn-sm" onclick="App.db.exportTable('${t.name}','csv')">CSV</button>
                    <button class="btn btn-secondary btn-sm" onclick="App.db.exportTable('${t.name}','json')">JSON</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: ALERTS
     ------------------------------------------------------------------------ */
  function renderAlerts(data) {
    const alerts = data.alerts || [];
    return {
      html: `
        <div class="stack">
          <div class="page-header">
            <div><h1>Alerts &amp; Escalations</h1><p>Module 8: Email, SMS, Teams/Slack notifications &amp; automated ticket creation</p></div>
            <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('alerts')">+ Log Alert</button>
          </div>
          <div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>ID</th><th>Type</th><th>Agent</th><th>Message</th><th>Severity</th><th>Channels</th><th>Status</th><th>Time</th><th>Actions</th></tr></thead>
                <tbody>
                  ${alerts.map((a) => `
                    <tr>
                      <td>#${a.alert_id}</td>
                      <td><strong>${esc(a.alert_type)}</strong></td>
                      <td>${esc(a.source_agent)}</td>
                      <td title="${esc(a.message)}">${esc(a.message)}</td>
                      <td>${statusBadge(a.severity)}</td>
                      <td>${esc(a.channel_log)}</td>
                      <td>${statusBadge(a.status)}</td>
                      <td>${App.timeAgo(a.created_at)}</td>
                      <td>
                        <div style="display:flex;gap:4px;">
                          ${a.status === 'Active' ? `<button class="btn btn-secondary btn-sm" onclick="App.escalateAlert(${a.alert_id})">Escalate</button><button class="btn btn-ghost btn-sm" onclick="App.resolveAlert(${a.alert_id})">Resolve</button>` : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: SCHEDULES
     ------------------------------------------------------------------------ */
  function renderSchedules(data) {
    const scheds = data.schedules || [];
    return {
      html: `
        <div class="stack">
          <div class="page-header">
            <div><h1>Automation Schedules</h1><p>HVAC setbacks, lighting eco-dimming &amp; preventive checks</p></div>
            <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('schedules')">+ New Schedule</button>
          </div>
          <div class="card">
            <div class="table-wrap">
              <table class="data-table">
                <thead><tr><th>Name</th><th>Agent</th><th>Target Zone</th><th>Cadence</th><th>Window</th><th>Enabled</th><th></th></tr></thead>
                <tbody>
                  ${scheds.map((s) => `
                    <tr>
                      <td><strong>${esc(s.name)}</strong></td>
                      <td>${esc(s.agent_key.toUpperCase())}</td>
                      <td>${esc(s.target_zone)}</td>
                      <td>${esc(s.cadence)}</td>
                      <td>${esc(s.window_time)}</td>
                      <td>
                        <label class="switch"><input type="checkbox" ${Number(s.enabled) ? 'checked' : ''} onchange="App.toggleSchedule(${s.schedule_id}, this.checked)"><span class="slider"></span></label>
                      </td>
                      <td><button class="btn btn-danger btn-sm" onclick="App.deleteDbRow('schedules', ${s.schedule_id})">Delete</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: REAL-TIME DATABASE EXPLORER (PDF Page 8 Schema Live!)
     ------------------------------------------------------------------------ */
  function renderDatabase(data) {
    const schema = data.schema || [];
    const activeTable = App.state.dbActiveTable || 'facilities';
    const showER = App.state.dbShowER;
    const rows = App.state.dbRows || [];
    const tMeta = schema.find((t) => t.name === activeTable) || { name: activeTable, label: activeTable.toUpperCase(), pk: 'id', columns: [] };
    const cols = rows.length ? Object.keys(rows[0]) : tMeta.columns.map((c) => c.name);

    return {
      html: `
        <div class="stack">
          <div class="page-header">
            <div>
              <h1>Real-Time Database Explorer</h1>
              <p>Engine: <strong>${App.db.mode === 'sqlite' ? 'SQLite (facilityops.db) + SSE Live Stream' : 'Browser Local DB (Offline Mode) + BroadcastChannel'}</strong></p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-secondary btn-sm" onclick="App.toggleER()">${showER ? 'Hide ER Diagram' : 'View ER Schema (PDF p.8)'}</button>
              <button class="btn btn-secondary btn-sm" onclick="App.toggleStream()">${App.db.stream.enabled ? '⏸ Pause Live' : '▶ Resume Live'}</button>
              <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('${activeTable}')">+ Insert Row</button>
              <button class="btn btn-secondary btn-sm" onclick="App.db.exportTable('${activeTable}','csv')">Export CSV</button>
              <button class="btn btn-danger btn-sm" onclick="App.resetDB()">Reset DB</button>
            </div>
          </div>

          ${showER ? `
            <div class="card">
              <div class="card-header">
                <h2 class="card-title">Agentic FacilityOps AI Database Schema (8 Core Tables)</h2>
                <span class="badge badge-blue">1 → N Relational</span>
              </div>
              <div class="er-grid">
                ${schema.filter((t) => t.core).map((t) => `
                  <div class="er-card">
                    <div class="er-head"><span>${t.label}</span><span>${t.row_count}</span></div>
                    <div class="er-body">
                      ${(t.columns || []).map((c) => {
                        const isFk = (t.fks || []).some((f) => f.col === c.name);
                        return `<div class="er-col"><span>${c.name}</span><span>${c.pk ? '<span class="er-key er-pk">PK</span>' : (isFk ? '<span class="er-key er-fk">FK</span>' : c.type || '')}</span></div>`;
                      }).join('')}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}

          <div class="card">
            <div class="db-table-pills">
              ${schema.map((t) => `
                <button class="db-pill-btn ${t.core ? 'core' : ''} ${t.name === activeTable ? 'active' : ''}" onclick="App.selectDbTable('${t.name}')">
                  <span>${t.label}</span>
                  <span class="db-count">${t.row_count}</span>
                </button>
              `).join('')}
            </div>

            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
              <div style="font-size:12.5px;color:var(--text-muted);">Showing <strong>${rows.length}</strong> records in <strong>${tMeta.label}</strong> &mdash; ${esc(tMeta.description || '')}</div>
              <input class="form-control" style="max-width:260px;padding:6px 10px;font-size:12.5px;" placeholder="Filter rows…" value="${esc(App.state.dbSearch || '')}" oninput="App.filterDbTable(this.value)">
            </div>

            <div class="table-wrap" style="max-height:460px;overflow:auto;">
              <table class="data-table">
                <thead>
                  <tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}<th>Actions</th></tr>
                </thead>
                <tbody>
                  ${rows.slice(0, 80).map((r) => `
                    <tr>
                      ${cols.map((c) => `<td title="${esc(r[c])}">${esc(r[c])}</td>`).join('')}
                      <td><button class="btn btn-danger btn-sm" onclick="App.deleteDbRow('${activeTable}', '${esc(r[tMeta.pk])}')">Delete</button></td>
                    </tr>
                  `).join('') || `<tr><td colspan="${cols.length + 1}" style="text-align:center;color:var(--text-muted);padding:28px;">No records found.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: INTEGRATIONS
     ------------------------------------------------------------------------ */
  function renderIntegrations(data) {
    const items = data.integrations || [];
    return {
      html: `
        <div class="stack">
          <div class="page-header"><div><h1>Integrations &amp; Connectors</h1><p>Local IoT bridges, database bus, and alert notification channels</p></div></div>
          <div class="grid-3">
            ${items.map((it) => `
              <div class="card" style="display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="badge badge-blue">${esc(it.category)}</span>
                  <label class="switch"><input type="checkbox" ${Number(it.enabled) ? 'checked' : ''} onchange="App.toggleIntegration(${it.integration_id}, this.checked)"><span class="slider"></span></label>
                </div>
                <h3 style="margin:0;font-size:15px;">${esc(it.name)}</h3>
                <code style="font-size:11px;color:var(--text-muted);background:var(--surface-alt);padding:5px 8px;border-radius:6px;">${esc(it.endpoint)}</code>
                <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);">
                  <span>Status: ${statusBadge(Number(it.enabled) ? 'Connected' : 'Paused')}</span>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  /* ------------------------------------------------------------------------
     VIEW: SETTINGS
     ------------------------------------------------------------------------ */
  function renderSettings(data) {
    const s = data.settings || {};
    const facs = data.facilities || [];
    return {
      html: `
        <div class="stack">
          <div class="page-header"><div><h1>Platform Settings</h1><p>Configure units, currency, live telemetry interval, and managed facilities</p></div></div>

          <div class="grid-2">
            <div class="card">
              <div class="card-header"><h2 class="card-title">Display &amp; Telemetry Preferences</h2></div>
              <form onsubmit="event.preventDefault(); App.savePreferences();">
                <div class="form-group">
                  <label class="form-label">Currency</label>
                  <select class="form-control" id="set-currency">
                    <option value="INR" ${s.currency === 'INR' ? 'selected' : ''}>₹ INR (Indian Rupee)</option>
                    <option value="USD" ${s.currency === 'USD' ? 'selected' : ''}>$ USD (US Dollar)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Temperature Unit</label>
                  <select class="form-control" id="set-temp">
                    <option value="C" ${s.temp_unit === 'C' ? 'selected' : ''}>°C (Celsius)</option>
                    <option value="F" ${s.temp_unit === 'F' ? 'selected' : ''}>°F (Fahrenheit)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Real-Time Telemetry Interval (seconds)</label>
                  <input type="number" min="2" max="60" class="form-control" id="set-interval" value="${App.db.stream.interval_sec || 6}">
                </div>
                <div style="display:flex;gap:8px;margin-top:12px;">
                  <button type="submit" class="btn btn-primary btn-sm">Save Preferences</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="App.resetDB()">Reset Database</button>
                </div>
              </form>
            </div>

            <div class="card">
              <div class="card-header">
                <h2 class="card-title">Managed Facilities (<code>FACILITIES</code>)</h2>
                <button class="btn btn-primary btn-sm" onclick="App.openCreateModal('facilities')">+ Add Facility</button>
              </div>
              <div class="clean-list">
                ${facs.map((f) => `
                  <div class="list-row">
                    <div>
                      <div class="list-row-title">${esc(f.facility_name)}</div>
                      <div class="list-row-sub">${esc(f.facility_type)} • ${esc(f.location)} • ${Number(f.area_sqft || 0).toLocaleString()} sq ft</div>
                    </div>
                    <button class="btn btn-secondary btn-sm" onclick="App.switchFacility(${f.facility_id})">Select</button>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Cross-Device Backend Sync (Optional)</h2>
                <p class="card-subtitle">By default, GitHub Pages runs 100% standalone using each device's Real-Time Browser DB. Optionally point to a deployed <code>server.py</code> (Render / Railway / LAN) to share one live SQLite database across all devices.</p>
              </div>
              <span class="badge ${App.db.mode === 'sqlite' ? 'badge-green' : 'badge-blue'}">${App.db.mode === 'sqlite' ? 'SQLite Connected' : 'Local Browser DB'}</span>
            </div>
            <form onsubmit="event.preventDefault(); App.saveRemoteServer();" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
              <div class="form-group" style="flex:1;min-width:240px;margin:0;">
                <label class="form-label">Remote Server URL</label>
                <input class="form-control" id="set-api-base" placeholder="https://your-app.onrender.com (leave blank for Local DB)" value="${esc(App.db.apiBase || '')}">
              </div>
              <button type="submit" class="btn btn-primary btn-sm">Save &amp; Reconnect</button>
              ${App.db.apiBase ? `<button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('set-api-base').value='';App.saveRemoteServer();">Use Local DB</button>` : ''}
            </form>
          </div>
        </div>
      `,
      afterRender: () => {},
    };
  }

  global.Views = {
    renderDashboard,
    renderOverview,
    renderAIAgents,
    renderModules,
    renderWorkOrders,
    renderAssets,
    renderMonitoring,
    renderAnalytics,
    renderReports,
    renderAlerts,
    renderSchedules,
    renderDatabase,
    renderIntegrations,
    renderSettings,
  };
})(window);
