/* ==========================================================================
   FacilityOps AI — Specialized AI Agent Detail Views
   Exact layout format matching the reference screenshots:
   1. Energy Agent (Emerald)
   2. Maintenance Agent (Blue)
   3. Occupancy Agent (Amber)
   4. Security Agent (Purple)
   5. Cost Optimization Agent (Teal — PDF Module 5)
   ========================================================================== */

(function (global) {
  'use strict';

  const ICONS = {
    energy: '<svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    maintenance: '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
    occupancy: '<svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    security: '<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    cost: '<svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
  };

  function agentTabsHtml(activeKey) {
    const items = [
      ['energy', 'Energy Agent'],
      ['maintenance', 'Maintenance Agent'],
      ['occupancy', 'Occupancy Agent'],
      ['security', 'Security Agent'],
      ['cost', 'Cost Optimization'],
    ];
    return `
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <button class="back-link" style="margin:0;" onclick="App.navigate('ai-agents')">&larr; Back to Agents</button>
        <div class="agent-switcher-tabs" style="margin:0;">
          ${items.map(([k, lbl]) => `<button class="agent-tab ${k === activeKey ? 'active' : ''}" onclick="App.navigate('agent-${k}')">${lbl}</button>`).join('')}
        </div>
      </div>
    `;
  }

  function heroCardHtml(agentKey, title, desc, colorVar, softVar, cfg) {
    const running = !cfg || cfg.status === 'Running';
    return `
      <div class="card agent-hero">
        <div class="agent-hero-left">
          <div class="agent-circle" style="background:var(--${softVar});color:var(--${colorVar});">${ICONS[agentKey]}</div>
          <div>
            <h1>${title}</h1>
            <p>${desc}</p>
            <span class="badge ${running ? 'badge-green' : 'badge-amber'}">${running ? 'Active' : 'Paused'}</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-secondary" onclick="App.openAgentConfig('${agentKey}')">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
            Configure Agent
          </button>
        </div>
      </div>
    `;
  }

  function statusCardHtml(cfg) {
    const running = !cfg || cfg.status === 'Running';
    return `
      <div class="card" style="display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px;">Status</div>
        <div style="display:flex;align-items:center;gap:8px;font-size:16px;font-weight:700;color:${running ? 'var(--green-text)' : 'var(--amber-text)'};">
          <span class="pulse-dot" style="background:${running ? 'var(--green)' : 'var(--amber)'};"></span>
          ${running ? 'Running' : 'Paused'}
        </div>
        <div style="font-size:11.5px;color:var(--text-muted);margin-top:6px;">Last updated: ${App.timeAgo(App.state.lastUpdate)}</div>
      </div>
    `;
  }

  function checkListHtml(items) {
    return `<div class="check-list">
      ${items.map((t) => `<div class="check-item"><span class="check-icon">✓</span><span>${t}</span></div>`).join('')}
    </div>`;
  }

  function renderEnergy(data) {
    const cfg = data.agent_config.find((a) => a.agent_key === 'energy');
    const energyRows = data.energy_usage || [];
    const latest = energyRows[energyRows.length - 1] || { electricity_usage: 1280, water_usage: 480, efficiency_score: 82, hvac_load: 45, lighting_load: 28, equipment_load: 18 };
    const totalSaved = (data.cost_reports || []).filter((c) => c.category === 'Energy Costs').reduce((s, r) => s + Number(r.savings || 0), 0);
    const recs = (data.recommendations || []).filter((r) => r.agent_key === 'energy').slice(0, 3);
    const alerts = (data.alerts || []).filter((a) => a.source_agent.includes('Energy')).slice(0, 3);
    const assets = data.assets || [];

    const hvacCnt = assets.filter((a) => a.asset_type === 'HVAC System').length;
    const lightCnt = assets.filter((a) => a.asset_type === 'Lighting Zone').length;
    const chillerCnt = assets.filter((a) => a.asset_type === 'Chiller').length;
    const meterCnt = assets.filter((a) => a.asset_type === 'Utility Meter').length;

    const html = `
      <div class="stack">
        ${agentTabsHtml('energy')}
        ${heroCardHtml('energy', 'Energy Agent', 'Monitors and optimizes energy and utility consumption across facilities using AI insights.', 'green', 'green-soft', cfg)}

        <div class="grid-3-1">
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;font-weight:600;">This Month</div>
            <div class="kpi-strip">
              <div>
                <div class="kpi-big-val" style="color:var(--green-text);">12.4%</div>
                <div class="kpi-label">Energy Savings</div>
              </div>
              <div>
                <div class="kpi-big-val">${App.fmtMoney(totalSaved || 125000)}</div>
                <div class="kpi-label">Cost Savings</div>
              </div>
              <div>
                <div class="kpi-big-val">98%</div>
                <div class="kpi-label">Forecast Accuracy</div>
              </div>
            </div>
          </div>
          ${statusCardHtml(cfg)}
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Performance Overview</h2>
                <div class="chart-legend" style="margin-top:4px;"><span><i class="legend-dot" style="background:var(--green);"></i>Energy Usage (kWh) • Live: ${Math.round(latest.electricity_usage).toLocaleString()} kWh</span></div>
              </div>
              <select class="select-sm" onchange="Agents.updateEnergyRange(this.value)">
                <option value="30">This Month</option>
                <option value="14">Last 14 Days</option>
                <option value="7">Last 7 Days</option>
              </select>
            </div>
            <div id="chart-energy-agent"></div>
          </div>

          <div class="card" style="display:flex;flex-direction:column;">
            <div class="card-header"><h2 class="card-title">Top Recommendations</h2></div>
            <div class="clean-list" style="flex:1;">
              ${recs.map((r) => `
                <div class="list-row">
                  <div class="list-row-left">
                    <span style="color:var(--green);font-weight:700;">↗</span>
                    <div>
                      <div class="list-row-title">${r.title}</div>
                      <div class="list-row-sub">${r.impact_label}</div>
                    </div>
                  </div>
                  ${r.status === 'Applied'
                    ? '<span class="badge badge-green">Applied</span>'
                    : `<button class="btn btn-ghost btn-sm" onclick="App.applyRec(${r.rec_id})">Apply</button>`}
                </div>
              `).join('') || '<div class="list-row-sub">All recommendations applied!</div>'}
            </div>
            <button class="btn btn-secondary btn-sm btn-block" style="margin-top:12px;" onclick="App.navigate('analytics')">View All Analytics</button>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Key Insights</h2></div>
            ${checkListHtml([
              'Energy usage is <strong>12.4% lower</strong> than last month',
              'Peak usage on weekdays between <strong>10 AM – 1 PM</strong>',
              `HVAC accounts for <strong>${Math.round(latest.hvac_load || 45)}%</strong> of total consumption`,
              `Current water intake: <strong>${Math.round(latest.water_usage)} L/h</strong> • Efficiency score <strong>${latest.efficiency_score}%</strong>`,
            ])}
          </div>
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Recent Alerts</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('alerts')">View All Alerts</button>
            </div>
            <div class="clean-list">
              ${alerts.map((a) => `
                <div class="list-row">
                  <div class="list-row-left">
                    <span style="color:var(--amber);font-size:15px;">▲</span>
                    <div>
                      <div class="list-row-title">${a.message}</div>
                      <div class="list-row-sub">${App.timeAgo(a.created_at)} • ${a.channel_log}</div>
                    </div>
                  </div>
                  ${a.status === 'Active'
                    ? `<button class="btn btn-secondary btn-sm" onclick="App.escalateAlert(${a.alert_id})">Ticket</button>`
                    : `<span class="badge badge-gray">${a.status}</span>`}
                </div>
              `).join('') || '<div class="list-row-sub">No active energy alerts.</div>'}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Connected Assets</h2></div>
          <div class="grid-4">
            <div class="strip-tile"><div class="strip-icon" style="background:var(--blue-soft);color:var(--blue-text);">❄</div><div><div class="strip-val">${hvacCnt}</div><div class="strip-lbl">HVAC Systems</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--amber-soft);color:var(--amber-text);">💡</div><div><div class="strip-val">${lightCnt}</div><div class="strip-lbl">Lighting Zones</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--purple-soft);color:var(--purple-text);">⚙</div><div><div class="strip-val">${chillerCnt}</div><div class="strip-lbl">Chillers</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--green-soft);color:var(--green-text);">▤</div><div><div class="strip-val">${meterCnt}</div><div class="strip-lbl">Utility Meters</div></div></div>
          </div>
        </div>
      </div>
    `;

    return {
      html,
      afterRender: () => {
        Agents.updateEnergyRange(30);
      },
    };
  }

  function updateEnergyRange(days = 30) {
    const rows = (App.state.data.energy_usage || []).slice(-Number(days));
    Charts.renderAreaChart('chart-energy-agent', {
      data: rows.map((r) => Number(r.electricity_usage)),
      labels: rows.map((r, i) => {
        const d = String(r.timestamp || '').slice(5, 10);
        return d || `D${i + 1}`;
      }),
      color: '#10b981',
      unit: 'kWh',
      label: 'Power',
      height: 235,
      showDots: rows.length <= 14,
    });
  }

  function renderMaintenance(data) {
    const cfg = data.agent_config.find((a) => a.agent_key === 'maintenance');
    const assets = data.assets || [];
    const wos = data.maintenance_records || [];
    const closedCnt = wos.filter((w) => w.status === 'Completed').length;
    const healthyCnt = assets.filter((a) => a.status === 'Healthy').length;
    const attCnt = assets.filter((a) => a.status === 'Attention').length;
    const critCnt = assets.filter((a) => a.status === 'Critical').length;
    const criticalList = assets.filter((a) => a.status !== 'Healthy').sort((a, b) => a.health_score - b.health_score).slice(0, 4);

    const predictions = [
      { title: 'AHU-3 Filter replacement', due: 'Due in 5 days', priority: 'High' },
      { title: 'Pump-2 Bearing wear', due: 'Due in 7 days', priority: 'Medium' },
      { title: 'Chiller-1 Vibration High', due: 'Due in 10 days', priority: 'Critical' },
    ];

    const html = `
      <div class="stack">
        ${agentTabsHtml('maintenance')}
        ${heroCardHtml('maintenance', 'Maintenance Agent', 'Predicts equipment failures and automates maintenance workflows & work order dispatch.', 'blue', 'blue-soft', cfg)}

        <div class="grid-3-1">
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;font-weight:600;">This Month</div>
            <div class="kpi-strip">
              <div><div class="kpi-big-val">92%</div><div class="kpi-label">MTBF Improvement</div></div>
              <div><div class="kpi-big-val">${150 + closedCnt}</div><div class="kpi-label">Work Orders Closed</div></div>
              <div><div class="kpi-big-val" style="color:var(--green-text);">23%</div><div class="kpi-label">Downtime Reduced</div></div>
            </div>
          </div>
          ${statusCardHtml(cfg)}
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Maintenance Performance</h2>
                <div class="chart-legend" style="margin-top:4px;">
                  <span><i class="legend-dot" style="background:#93c5fd;"></i>Work Orders</span>
                  <span><i class="legend-dot" style="background:#2563eb;"></i>Completed</span>
                </div>
              </div>
              <span class="badge badge-blue">This Month</span>
            </div>
            <div id="chart-maint-agent"></div>
          </div>

          <div class="card" style="display:flex;flex-direction:column;">
            <div class="card-header"><h2 class="card-title">Top Predictions</h2></div>
            <div class="clean-list" style="flex:1;">
              ${predictions.map((p) => `
                <div class="list-row">
                  <div>
                    <div class="list-row-title">${p.title}</div>
                    <div class="list-row-sub">${p.due}</div>
                  </div>
                  <button class="btn btn-ghost btn-sm" onclick="App.quickCreateWO('${p.title.replace(/'/g, '')}', '${p.priority}')">+ WO</button>
                </div>
              `).join('')}
            </div>
            <button class="btn btn-secondary btn-sm btn-block" style="margin-top:12px;" onclick="App.navigate('work-orders')">View All Work Orders</button>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Key Insights</h2></div>
            ${checkListHtml([
              '<strong>92% improvement</strong> in MTBF this month',
              'Predictive maintenance prevented <strong>12 equipment failures</strong>',
              'Avg. technician response time reduced by <strong>18%</strong>',
              `Spare parts optimization saved <strong>${App.fmtMoney(36000)}</strong>`,
            ])}
          </div>

          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Recent Work Orders</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('work-orders')">View All</button>
            </div>
            <div class="clean-list">
              ${wos.slice(0, 3).map((w) => `
                <div class="list-row">
                  <div>
                    <div class="list-row-title">${w.work_order_code || 'WO-' + w.maintenance_id}</div>
                    <div class="list-row-sub">${w.issue_type}</div>
                  </div>
                  <span class="badge ${w.status === 'Completed' ? 'badge-green' : (w.status === 'In Progress' ? 'badge-blue' : 'badge-amber')}">${w.status}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Asset Health Summary</h2></div>
            <div id="chart-asset-donut"></div>
          </div>
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Critical Assets</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('assets')">All Assets</button>
            </div>
            <div class="clean-list">
              ${criticalList.map((a) => `
                <div class="list-row">
                  <div class="list-row-left">
                    <span class="badge ${a.status === 'Critical' ? 'badge-red' : 'badge-amber'}">${a.health_score}%</span>
                    <div>
                      <div class="list-row-title">${a.asset_name}</div>
                      <div class="list-row-sub">${a.status === 'Critical' ? 'High vibration detected' : 'Filter replacement due'} • ${a.vibration_mms} mm/s • ${App.fmtTemp(a.temperature_c)}</div>
                    </div>
                  </div>
                  <span class="badge ${a.status === 'Critical' ? 'badge-red' : 'badge-amber'}">${a.status}</span>
                </div>
              `).join('') || '<div class="list-row-sub">All assets are healthy!</div>'}
            </div>
          </div>
        </div>
      </div>
    `;

    return {
      html,
      afterRender: () => {
        Charts.renderGroupedBarChart('chart-maint-agent', {
          labels: ['01', '05', '10', '15', '20', '25', '30'],
          series: [
            { name: 'Work Orders', color: '#93c5fd', data: [48, 62, 54, 71, 65, 58, 46] },
            { name: 'Completed', color: '#2563eb', data: [42, 58, 51, 64, 61, 55, 44] },
          ],
          height: 235,
        });
        Charts.renderDonutChart('chart-asset-donut', {
          segments: [
            { label: 'Healthy', value: healthyCnt || 10, color: '#10b981' },
            { label: 'Attention', value: attCnt || 4, color: '#f59e0b' },
            { label: 'Critical', value: critCnt || 2, color: '#ef4444' },
          ],
          centerValue: String(assets.length),
          centerLabel: 'Assets',
        });
      },
    };
  }

  function renderOccupancy(data) {
    const cfg = data.agent_config.find((a) => a.agent_key === 'occupancy');
    const occRows = data.occupancy_records || [];
    const zoneRows = occRows.filter((r) => r.zone !== 'Building Total');
    const histRows = occRows.filter((r) => r.zone === 'Building Total').slice().reverse();
    const totalCount = zoneRows.reduce((s, r) => s + Number(r.occupancy_count || 0), 0);
    const totalCap = zoneRows.reduce((s, r) => s + Number(r.capacity || 100), 0) || 1;
    const avgPct = Math.round((totalCount / totalCap) * 100);
    const recs = (data.recommendations || []).filter((r) => r.agent_key === 'occupancy').slice(0, 3);

    const html = `
      <div class="stack">
        ${agentTabsHtml('occupancy')}
        ${heroCardHtml('occupancy', 'Occupancy Agent', 'Analyzes space utilization, detects overcrowding, and optimizes workspace allocation.', 'amber-text', 'amber-soft', cfg)}

        <div class="grid-3-1">
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;font-weight:600;">This Month</div>
            <div class="kpi-strip">
              <div><div class="kpi-big-val">${avgPct}%</div><div class="kpi-label">Avg. Space Utilization</div></div>
              <div><div class="kpi-big-val" style="color:var(--green-text);">18%</div><div class="kpi-label">Space Optimization</div></div>
              <div><div class="kpi-big-val">85%</div><div class="kpi-label">Forecast Accuracy</div></div>
            </div>
          </div>
          ${statusCardHtml(cfg)}
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Space Utilization</h2>
              <span class="badge badge-amber">Live Trend</span>
            </div>
            <div id="chart-occ-agent"></div>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">Utilization by Zone</h2></div>
            ${zoneRows.map((z) => {
              const pct = Math.min(100, Math.round((z.occupancy_count / Math.max(1, z.capacity)) * 100));
              const col = pct >= 75 ? '#f59e0b' : (pct >= 45 ? '#fb923c' : '#94a3b8');
              return `
                <div class="bar-row">
                  <div class="bar-meta"><span class="lbl">${z.zone}</span><span class="val">${pct}% (${z.occupancy_count}/${z.capacity})</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${col};"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Key Insights</h2></div>
            ${checkListHtml([
              `Average space utilization is currently <strong>${avgPct}%</strong>`,
              'Meeting rooms are underutilized during <strong>afternoon windows</strong>',
              'Optimize 2nd floor workspace layout to save 1 HVAC zone',
              `Potential to save <strong>${App.fmtMoney(28000)}</strong> in real estate costs`,
            ])}
          </div>
          <div class="card">
            <div class="card-header"><h2 class="card-title">Recommendations</h2></div>
            <div class="clean-list">
              ${recs.map((r) => `
                <div class="list-row">
                  <div class="list-row-left">
                    <span style="color:var(--amber);font-size:14px;">▲</span>
                    <div>
                      <div class="list-row-title">${r.title}</div>
                      <div class="list-row-sub">${r.impact_label}</div>
                    </div>
                  </div>
                  ${r.status === 'Applied'
                    ? '<span class="badge badge-green">Applied</span>'
                    : `<button class="btn btn-ghost btn-sm" onclick="App.applyRec(${r.rec_id})">Apply</button>`}
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Occupancy Analytics &amp; Live Zone Heatmap</h2></div>
          <div class="grid-4" style="margin-bottom:14px;">
            <div class="strip-tile"><div><div class="strip-lbl">Peak Hours</div><div class="strip-val" style="font-size:16px;">10 AM – 12 PM</div></div></div>
            <div class="strip-tile"><div><div class="strip-lbl">Busiest Day</div><div class="strip-val" style="font-size:16px;">Tuesday</div></div></div>
            <div class="strip-tile"><div><div class="strip-lbl">Active Users</div><div class="strip-val" style="font-size:16px;">${totalCount}</div></div></div>
            <div class="strip-tile"><div><div class="strip-lbl">No-show Rate</div><div class="strip-val" style="font-size:16px;">15%</div></div></div>
          </div>
          <div class="heatmap-grid">
            ${zoneRows.map((z) => {
              const pct = Math.min(100, Math.round((z.occupancy_count / Math.max(1, z.capacity)) * 100));
              const bg = pct >= 75 ? 'rgba(239,68,68,0.14)' : (pct >= 50 ? 'rgba(245,158,11,0.16)' : 'rgba(16,185,129,0.14)');
              const col = pct >= 75 ? 'var(--red-text)' : (pct >= 50 ? 'var(--amber-text)' : 'var(--green-text)');
              return `<div class="heat-cell" style="background:${bg};">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="font-size:13px;">${z.zone}</strong>
                  <span style="font-weight:800;color:${col};">${pct}%</span>
                </div>
                <div style="font-size:11.5px;color:var(--text-secondary);margin-top:4px;">${z.occupancy_count} / ${z.capacity} occupied</div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;

    return {
      html,
      afterRender: () => {
        const series = histRows.length ? histRows : [{ occupancy_count: 52, capacity: 100 }, { occupancy_count: 65, capacity: 100 }];
        Charts.renderAreaChart('chart-occ-agent', {
          data: series.map((r) => Math.round((r.occupancy_count / Math.max(1, r.capacity)) * 100)),
          labels: series.map((r, i) => String(r.timestamp || '').slice(5, 10) || `D${i + 1}`),
          color: '#f59e0b',
          unit: '%',
          yMin: 0,
          yMax: 100,
          label: 'Utilization',
          height: 235,
        });
      },
    };
  }

  function renderSecurity(data) {
    const cfg = data.agent_config.find((a) => a.agent_key === 'security');
    const events = data.security_events || [];
    const resolved = events.filter((e) => e.status === 'Resolved').length;
    const highCnt = events.filter((e) => e.severity === 'High').length;
    const medCnt = events.filter((e) => e.severity === 'Medium').length;
    const lowCnt = events.filter((e) => e.severity === 'Low').length;
    const alerts = (data.alerts || []).filter((a) => a.source_agent.includes('Security')).slice(0, 3);

    const html = `
      <div class="stack">
        ${agentTabsHtml('security')}
        ${heroCardHtml('security', 'Security Agent', 'Monitors access control systems, CCTV events, visitor movement, and detects anomalies.', 'purple-text', 'purple-soft', cfg)}

        <div class="grid-3-1">
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;font-weight:600;">This Month</div>
            <div class="kpi-strip">
              <div><div class="kpi-big-val">${112 + events.length}</div><div class="kpi-label">Security Events</div></div>
              <div><div class="kpi-big-val">98.6%</div><div class="kpi-label">Threat Detection</div></div>
              <div><div class="kpi-big-val" style="color:var(--green-text);">${10 + resolved}</div><div class="kpi-label">Incidents Resolved</div></div>
            </div>
          </div>
          ${statusCardHtml(cfg)}
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Security Events Trend</h2>
              <span class="badge badge-purple">This Month</span>
            </div>
            <div id="chart-sec-agent"></div>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">Threat Detection</h2></div>
            <div id="chart-threat-donut"></div>
            <button class="btn btn-secondary btn-sm btn-block" style="margin-top:14px;" onclick="App.navigate('alerts')">View All Threats</button>
          </div>
        </div>

        <div class="grid-2">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Key Insights</h2></div>
            ${checkListHtml([
              'Threat detection accuracy is <strong>98.6%</strong>',
              `<strong>${10 + resolved} security incidents</strong> resolved this month`,
              'Access control violations reduced by <strong>22%</strong>',
              'No major perimeter security breaches recorded',
            ])}
          </div>
          <div class="card">
            <div class="card-header">
              <h2 class="card-title">Recent Alerts</h2>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('alerts')">View All Alerts</button>
            </div>
            <div class="clean-list">
              ${alerts.map((a) => `
                <div class="list-row">
                  <div class="list-row-left">
                    <span class="badge ${a.severity === 'High' ? 'badge-red' : (a.severity === 'Medium' ? 'badge-amber' : 'badge-gray')}">${a.severity}</span>
                    <div>
                      <div class="list-row-title">${a.message}</div>
                      <div class="list-row-sub">${App.timeAgo(a.created_at)}</div>
                    </div>
                  </div>
                  ${a.status === 'Active'
                    ? `<button class="btn btn-secondary btn-sm" onclick="App.resolveAlert(${a.alert_id})">Resolve</button>`
                    : `<span class="badge badge-green">${a.status}</span>`}
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">Security Systems Status</h2></div>
          <div class="grid-4">
            <div class="strip-tile"><div class="strip-icon" style="background:var(--green-soft);color:var(--green-text);">📷</div><div><div class="strip-val">48/50</div><div class="strip-lbl">CCTV Cameras • Online</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--blue-soft);color:var(--blue-text);">🔐</div><div><div class="strip-val">12/12</div><div class="strip-lbl">Access Control • Online</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--amber-soft);color:var(--amber-text);">🚨</div><div><div class="strip-val">8/10</div><div class="strip-lbl">Alarm Systems • Online</div></div></div>
            <div class="strip-tile"><div class="strip-icon" style="background:var(--red-soft);color:var(--red-text);">🔥</div><div><div class="strip-val">25/25</div><div class="strip-lbl">Fire Sensors • Online</div></div></div>
          </div>
        </div>
      </div>
    `;

    return {
      html,
      afterRender: () => {
        Charts.renderAreaChart('chart-sec-agent', {
          data: [18, 42, 29, 36, 51, 74, 48, 38, 62, 54, 41],
          labels: ['01', '04', '07', '10', '13', '16', '19', '22', '25', '28', '30'],
          color: '#7c3aed',
          unit: 'events',
          label: 'Events',
          height: 230,
        });
        Charts.renderDonutChart('chart-threat-donut', {
          segments: [
            { label: 'High', value: highCnt || 15, color: '#ef4444' },
            { label: 'Medium', value: medCnt || 35, color: '#f59e0b' },
            { label: 'Low', value: lowCnt || 50, color: '#8b5cf6' },
          ],
          layout: 'column',
          size: 138,
          centerValue: `${events.length}`,
          centerLabel: 'Recent',
        });
      },
    };
  }

  function renderCost(data) {
    const cfg = data.agent_config.find((a) => a.agent_key === 'cost');
    const reports = data.cost_reports || [];
    const byCat = {};
    let totalSpent = 0, totalBudget = 0, totalSavings = 0;
    reports.forEach((r) => {
      if (!byCat[r.category]) byCat[r.category] = { amount: 0, budget: 0, savings: 0 };
      byCat[r.category].amount += Number(r.amount || 0);
      byCat[r.category].budget += Number(r.budget || 0);
      byCat[r.category].savings += Number(r.savings || 0);
      totalSpent += Number(r.amount || 0);
      totalBudget += Number(r.budget || 0);
      totalSavings += Number(r.savings || 0);
    });
    const compliance = totalBudget > 0 ? Math.min(100, Math.round(((totalBudget - Math.max(0, totalSpent - totalBudget)) / totalBudget) * 100)) : 96;
    const recs = (data.recommendations || []).filter((r) => r.agent_key === 'cost');

    const html = `
      <div class="stack">
        ${agentTabsHtml('cost')}
        ${heroCardHtml('cost', 'Cost Optimization Agent', 'Analyzes operational expenditures, optimizes vendor utilization, monitors budgets, and generates ROI reports.', 'teal-text', 'teal-soft', cfg)}

        <div class="grid-3-1">
          <div class="card">
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;font-weight:600;">Executive Cost KPIs</div>
            <div class="kpi-strip">
              <div><div class="kpi-big-val" style="color:var(--green-text);">23%</div><div class="kpi-label">Cost Reduction</div></div>
              <div><div class="kpi-big-val">${App.fmtMoney(totalSavings || 240000)}</div><div class="kpi-label">Verified Savings / ROI</div></div>
              <div><div class="kpi-big-val">${compliance}%</div><div class="kpi-label">Budget Compliance</div></div>
            </div>
          </div>
          ${statusCardHtml(cfg)}
        </div>

        <div class="grid-2-1">
          <div class="card">
            <div class="card-header"><h2 class="card-title">Cost Distribution by Category</h2></div>
            ${Object.entries(byCat).map(([cat, v]) => {
              const pct = Math.round((v.amount / Math.max(1, totalSpent)) * 100);
              return `
                <div class="bar-row">
                  <div class="bar-meta"><span class="lbl">${cat}</span><span class="val">${App.fmtMoney(v.amount)} (${pct}%)</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:#0d9488;"></div></div>
                </div>
              `;
            }).join('')}
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">ROI Recommendations</h2></div>
            <div class="clean-list">
              ${recs.map((r) => `
                <div class="list-row">
                  <div>
                    <div class="list-row-title">${r.title}</div>
                    <div class="list-row-sub">${r.impact_label}</div>
                  </div>
                  ${r.status === 'Applied'
                    ? '<span class="badge badge-green">Applied</span>'
                    : `<button class="btn btn-ghost btn-sm" onclick="App.applyRec(${r.rec_id})">Apply</button>`}
                </div>
              `).join('')}
            </div>
            <button class="btn btn-primary btn-sm btn-block" style="margin-top:12px;" onclick="App.navigate('reports')">Generate ROI Report</button>
          </div>
        </div>
      </div>
    `;

    return { html, afterRender: () => {} };
  }

  global.Agents = { renderEnergy, renderMaintenance, renderOccupancy, renderSecurity, renderCost, updateEnergyRange };
})(window);
