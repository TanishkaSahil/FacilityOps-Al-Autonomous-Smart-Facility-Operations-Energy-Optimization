/* ==========================================================================
   FacilityOps AI — Unified Real-Time Database Client
   Primary : Python SQLite Backend + Server-Sent Events (/api/stream)
   Fallback: Local Browser Database (localStorage/IndexedDB + BroadcastChannel)
   Works 100% offline with zero external cloud or live demo dependency.
   ========================================================================== */

(function (global) {
  'use strict';

  const LOCAL_STORAGE_KEY = 'facilityops_realtime_local_db_v2';
  const API_BASE_KEY = 'facilityops_api_base';
  const CHANNEL_NAME = 'facilityops_realtime_sync_v2';
  const STATIC_HOST_RE = /\.(github\.io|netlify\.app|vercel\.app|pages\.dev|gitlab\.io|bitbucket\.io|surge\.sh)$/i;

  const TABLE_META = [
    { name: 'facilities', label: 'FACILITIES', pk: 'facility_id', core: true, description: 'Master registry of managed buildings and campuses.', fks: [] },
    { name: 'assets', label: 'ASSETS', pk: 'asset_id', core: true, description: 'HVAC units, chillers, pumps, lighting zones, meters, cameras, and access panels.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'maintenance_records', label: 'MAINTENANCE_RECORDS', pk: 'maintenance_id', core: true, description: 'Predictive and reactive maintenance logs & work orders.', fks: [{ col: 'asset_id', ref_table: 'assets', ref_col: 'asset_id' }] },
    { name: 'energy_usage', label: 'ENERGY_USAGE', pk: 'energy_id', core: true, description: 'Time-series electricity, water, HVAC load, and efficiency telemetry.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'occupancy_records', label: 'OCCUPANCY_RECORDS', pk: 'occupancy_id', core: true, description: 'Zone-level occupancy counts, capacity, and utilization history.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'security_events', label: 'SECURITY_EVENTS', pk: 'event_id', core: true, description: 'Access control, CCTV anomaly, door sensor, and visitor events.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'cost_reports', label: 'COST_REPORTS', pk: 'report_id', core: true, description: 'Operational expenditures, budgets, savings, and ROI category reports.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'alerts', label: 'ALERTS', pk: 'alert_id', core: true, description: 'Cross-agent alerts, severities, escalations, and notification status.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'recommendations', label: 'RECOMMENDATIONS', pk: 'rec_id', core: false, description: 'AI agent recommendations and one-click apply status.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'schedules', label: 'SCHEDULES', pk: 'schedule_id', core: false, description: 'Automated lighting, HVAC setback, and preventive maintenance schedules.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'agent_logs', label: 'AGENT_LOGS', pk: 'log_id', core: false, description: 'Live OADAV reasoning trace and automated action audit logs.', fks: [{ col: 'facility_id', ref_table: 'facilities', ref_col: 'facility_id' }] },
    { name: 'agent_config', label: 'AGENT_CONFIG', pk: 'agent_key', core: false, description: 'Per-agent autonomous configuration, thresholds, and runtime state.', fks: [] },
    { name: 'integrations', label: 'INTEGRATIONS', pk: 'integration_id', core: false, description: 'Connected BMS, IoT meters, CCTV, Email, SMS, Teams, and Slack channels.', fks: [] },
  ];

  function nowIso() {
    return new Date().toISOString().slice(0, 19);
  }
  function todayIso(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().slice(0, 10);
  }
  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function randInt(min, max) {
    return Math.floor(rand(min, max + 1));
  }

  function buildSeedData() {
    const now = Date.now();
    const minAgo = (m) => new Date(now - m * 60000).toISOString().slice(0, 19);
    const facilities = [
      { facility_id: 1, facility_name: 'Head Office', facility_type: 'Corporate Office', location: 'Bengaluru, KA', area_sqft: 185000, floors: 8 },
      { facility_id: 2, facility_name: 'IT Park Campus', facility_type: 'IT Park', location: 'Hyderabad, TS', area_sqft: 420000, floors: 12 },
      { facility_id: 3, facility_name: 'Metro General Hospital', facility_type: 'Hospital', location: 'Mumbai, MH', area_sqft: 310000, floors: 10 },
      { facility_id: 4, facility_name: 'University Tech Wing', facility_type: 'University', location: 'Pune, MH', area_sqft: 240000, floors: 6 },
    ];

    const assetTemplates = [
      ['Chiller-1', 'Chiller', 'Basement Plant', 'Critical', 42, 74.2, 4.8],
      ['Chiller-2', 'Chiller', 'Basement Plant', 'Attention', 73, 62.1, 2.7],
      ['AHU-3', 'HVAC System', 'Floor 3 East', 'Healthy', 91, 22.8, 1.3],
      ['AHU-5', 'HVAC System', 'Floor 5 West', 'Attention', 69, 27.4, 2.9],
      ['AHU-14', 'HVAC System', 'West Wing Roof', 'Attention', 66, 74.0, 4.5],
      ['Pump-2', 'Pump', 'Cooling Loop B', 'Healthy', 84, 48.2, 2.1],
      ['Pump P-07', 'Pump', 'Utility Room', 'Healthy', 88, 43.0, 1.6],
      ['Lighting Zone A', 'Lighting Zone', 'Floor 1-2', 'Healthy', 97, 23.0, 0.0],
      ['Lighting Zone B', 'Lighting Zone', 'Floor 3-5', 'Healthy', 95, 23.2, 0.0],
      ['Lighting Zone C', 'Lighting Zone', 'Conference Block', 'Healthy', 93, 22.9, 0.0],
      ['Smart Meter M1', 'Utility Meter', 'Main Substation', 'Healthy', 99, 28.0, 0.0],
      ['Smart Meter M2', 'Utility Meter', 'HVAC Sub-panel', 'Healthy', 98, 29.1, 0.0],
      ['Water Meter W1', 'Utility Meter', 'Intake Header', 'Healthy', 96, 21.5, 0.0],
      ['CCTV Array Block C', 'Security CCTV', 'Block C Corridor', 'Attention', 74, 34.0, 0.0],
      ['Main Gate Controller', 'Access Control', 'Main Gate', 'Healthy', 99, 24.5, 0.0],
      ['Fire Sensor Grid F1', 'Fire Sensor', 'Floors 1-4', 'Healthy', 100, 22.4, 0.0],
    ];
    let assetId = 1;
    const assets = [];
    for (let fid = 1; fid <= 4; fid++) {
      for (const tpl of assetTemplates) {
        let health = fid === 1 ? tpl[4] : Math.max(38, Math.min(100, tpl[4] + (fid - 1) * 2));
        let status = fid === 1 ? tpl[3] : (health < 55 ? 'Critical' : (health < 80 ? 'Attention' : 'Healthy'));
        assets.push({
          asset_id: assetId++,
          facility_id: fid,
          asset_name: tpl[0],
          asset_type: tpl[1],
          zone: tpl[2],
          status,
          health_score: health,
          temperature_c: Number((tpl[5] + rand(-0.5, 0.5)).toFixed(1)),
          vibration_mms: tpl[6] > 0 ? Number((tpl[6] + rand(-0.1, 0.2)).toFixed(2)) : 0,
          last_inspected: todayIso(-randInt(2, 20)),
        });
      }
    }

    const maintenance_records = [
      { maintenance_id: 1, asset_id: 3, work_order_code: 'WO-2456', issue_type: 'AHU-3 Maintenance', priority: 'High', assigned_team: 'Tech Team Alpha', estimated_cost: 18500, maintenance_date: todayIso(0), status: 'In Progress' },
      { maintenance_id: 2, asset_id: 6, work_order_code: 'WO-2455', issue_type: 'Pump-2 Inspection', priority: 'Medium', assigned_team: 'Tech Team Beta', estimated_cost: 9200, maintenance_date: todayIso(-1), status: 'Completed' },
      { maintenance_id: 3, asset_id: 1, work_order_code: 'WO-2454', issue_type: 'Chiller-1 Service', priority: 'Critical', assigned_team: 'HVAC Specialists', estimated_cost: 42000, maintenance_date: todayIso(-3), status: 'Completed' },
      { maintenance_id: 4, asset_id: 5, work_order_code: 'WO-2847', issue_type: 'AHU-14 Bearing & Belt Check', priority: 'High', assigned_team: 'Tech Team Alpha', estimated_cost: 28000, maintenance_date: todayIso(2), status: 'Scheduled' },
      { maintenance_id: 5, asset_id: 4, work_order_code: 'WO-2453', issue_type: 'AHU-5 Filter Replacement', priority: 'Medium', assigned_team: 'Tech Team Gamma', estimated_cost: 6500, maintenance_date: todayIso(-5), status: 'Completed' },
      { maintenance_id: 6, asset_id: 2, work_order_code: 'WO-2452', issue_type: 'Chiller-2 Compressor Calibration', priority: 'Medium', assigned_team: 'HVAC Specialists', estimated_cost: 15000, maintenance_date: todayIso(-8), status: 'Completed' },
      { maintenance_id: 7, asset_id: 14, work_order_code: 'WO-2451', issue_type: 'CCTV Block C PoE Switch Reset', priority: 'High', assigned_team: 'Security Ops', estimated_cost: 4500, maintenance_date: todayIso(-1), status: 'Open' },
      { maintenance_id: 8, asset_id: 17, work_order_code: 'WO-3101', issue_type: 'Chiller-1 Vibration Balancing', priority: 'High', assigned_team: 'Campus Team A', estimated_cost: 24000, maintenance_date: todayIso(0), status: 'In Progress' },
      { maintenance_id: 9, asset_id: 33, work_order_code: 'WO-4201', issue_type: 'OT Wing Chiller Failover Test', priority: 'Critical', assigned_team: 'Biomed Facility Team', estimated_cost: 35000, maintenance_date: todayIso(0), status: 'Scheduled' },
    ];

    const curve = [1450, 1780, 1890, 1640, 1380, 1290, 1520, 1980, 2240, 2560, 2480, 2310, 2410, 2720, 2890, 2760, 2610, 2790, 3050, 2940, 2820, 2910, 3180, 2990, 2740, 2680, 2890, 3120, 3360, 3490];
    const scales = { 1: 1.0, 2: 2.15, 3: 1.65, 4: 1.2 };
    let energyId = 1;
    const energy_usage = [];
    for (let fid = 1; fid <= 4; fid++) {
      const sc = scales[fid];
      for (let i = 0; i < 30; i++) {
        const elec = fid === 1 ? curve[i] : Math.round(curve[i] * sc * rand(0.92, 1.08));
        energy_usage.push({
          energy_id: energyId++,
          facility_id: fid,
          timestamp: minAgo((29 - i) * 1440),
          electricity_usage: elec,
          water_usage: Number(((480 + rand(-50, 70)) * sc).toFixed(1)),
          hvac_load: 45,
          lighting_load: 28,
          equipment_load: 18,
          efficiency_score: Number((81 + i * 0.16 + rand(-1, 1)).toFixed(1)),
          cost_saved: Number((elec * 0.124 * 8.2).toFixed(2)),
          carbon_kg: Number((elec * 0.41).toFixed(1)),
        });
      }
    }

    const zones = [
      ['Main Office', 78, 120],
      ['Conference Hall', 41, 100],
      ['Open Workspace', 58, 140],
      ['Meeting Rooms', 32, 50],
      ['Break Area', 28, 40],
      ['Parking Areas', 37, 150],
    ];
    let occId = 1;
    const occupancy_records = [];
    for (let fid = 1; fid <= 4; fid++) {
      const cm = { 1: 1, 2: 2, 3: 1.4, 4: 1.6 }[fid];
      for (const [z, pct, bc] of zones) {
        const cap = Math.round(bc * cm);
        const p = fid === 1 ? pct : Math.max(18, Math.min(94, pct + randInt(-10, 12)));
        occupancy_records.push({ occupancy_id: occId++, facility_id: fid, zone: z, occupancy_count: Math.round(cap * p / 100), capacity: cap, timestamp: nowIso() });
      }
      const hist = [48, 62, 68, 56, 52, 64, 74, 78, 66, 58, 62, 71, 69, 65];
      hist.forEach((v, idx) => {
        const cap = Math.round(400 * cm);
        occupancy_records.push({ occupancy_id: occId++, facility_id: fid, zone: 'Building Total', occupancy_count: Math.round(cap * v / 100), capacity: cap, timestamp: minAgo((14 - idx) * 1440) });
      });
    }

    const secTpl = [
      ['Unauthorized access attempt', 'High', 'Server Room Door B2', 'Open', 2],
      ['Door forced open - Main Gate', 'Medium', 'Main Gate Entry', 'Investigating', 15],
      ['Camera offline - Block C', 'Low', 'Block C Corridor', 'Open', 38],
      ['Tailgating detected', 'High', 'East Lobby Turnstile', 'Resolved', 220],
      ['After-hours badge swipe', 'Medium', 'R&D Wing Floor 4', 'Resolved', 540],
      ['Visitor pass expired', 'Low', 'Reception Desk', 'Resolved', 900],
      ['Perimeter motion alert', 'Medium', 'Loading Dock', 'Resolved', 1400],
      ['CCTV lens obstruction', 'Low', 'Parking Level 2', 'Resolved', 2100],
    ];
    let secId = 1;
    const security_events = [];
    for (let fid = 1; fid <= 4; fid++) {
      for (const [et, sev, loc, st, m] of secTpl) {
        security_events.push({ event_id: secId++, facility_id: fid, event_type: et, severity: sev, location: loc, status: st, timestamp: minAgo(m) });
      }
    }

    const costTpl = [
      ['Energy Costs', 485000, 520000, 125000, 'State Grid Utility'],
      ['Maintenance', 318000, 340000, 62000, 'HVAC & MEP Partners'],
      ['Security Operations', 229000, 240000, 28000, 'ShieldGuard Services'],
      ['Administrative', 242000, 255000, 19000, 'Internal Operations'],
    ];
    let repId = 1;
    const cost_reports = [];
    for (let fid = 1; fid <= 4; fid++) {
      const sc = { 1: 1, 2: 1.9, 3: 1.5, 4: 1.1 }[fid];
      for (const [cat, amt, bud, sav, ven] of costTpl) {
        cost_reports.push({ report_id: repId++, facility_id: fid, category: cat, amount: Math.round(amt * sc), budget: Math.round(bud * sc), savings: Math.round(sav * sc), vendor: ven, report_date: todayIso(0) });
        cost_reports.push({ report_id: repId++, facility_id: fid, category: cat, amount: Math.round(amt * sc * 1.12), budget: Math.round(bud * sc), savings: Math.round(sav * sc * 0.78), vendor: ven, report_date: todayIso(-30) });
      }
    }

    const alertTpl = [
      ['Energy Spike', 'Energy Agent', 'High energy usage in Block B (+14% vs baseline)', 'Medium', 'Active', 'Dashboard, Email', 120],
      ['HVAC Efficiency', 'Energy Agent', 'Chiller 2 running inefficiently (COP dropped to 3.1)', 'Medium', 'Active', 'Dashboard, Teams', 240],
      ['Lighting Waste', 'Energy Agent', 'Lighting on in unoccupied area (Floor 3 East)', 'Low', 'Active', 'Dashboard', 360],
      ['Unauthorized Access', 'Security Agent', 'Unauthorized access attempt at Server Room Door B2', 'High', 'Active', 'Dashboard, SMS, Email', 2],
      ['Door Forced Open', 'Security Agent', 'Door forced open - Main Gate Entry', 'Medium', 'Active', 'Dashboard, Slack', 15],
      ['Camera Offline', 'Security Agent', 'Camera offline - Block C Corridor', 'Low', 'Active', 'Dashboard', 38],
      ['Predictive Fault', 'Maintenance Agent', 'Chiller-1 high vibration detected (4.8 mm/s)', 'High', 'Active', 'Dashboard, Email, Teams', 55],
      ['Occupancy Forecast', 'Occupancy Agent', 'Main Office nearing peak threshold (78% capacity)', 'Low', 'Acknowledged', 'Dashboard', 180],
    ];
    let alId = 1;
    const alerts = [];
    for (let fid = 1; fid <= 4; fid++) {
      for (const [at, src, msg, sev, st, ch, m] of alertTpl) {
        alerts.push({ alert_id: alId++, facility_id: fid, alert_type: at, source_agent: src, message: msg, severity: sev, status: st, channel_log: ch, created_at: minAgo(m) });
      }
    }

    const recTpl = [
      ['energy', 'Optimize HVAC runtime', 'Shift pre-cooling window by 30 minutes before peak tariff hours.', 'Potential savings: ₹48K', 48000, 1420, 'High'],
      ['energy', 'Dim underused lighting', 'Auto-dim Zones B & C by 35% when occupancy falls below 25%.', 'Potential savings: ₹18K', 18000, 620, 'Medium'],
      ['energy', 'Adjust chiller setpoints', 'Raise Chiller-2 supply setpoint from 6.5°C to 7.8°C during off-peak.', 'Potential savings: ₹32K', 32000, 980, 'High'],
      ['occupancy', 'Reallocate Meeting Room 2', 'Convert underused 12-seat room into two 4-seat focus pods.', 'Increase utilization by 20%', 12000, 140, 'Medium'],
      ['occupancy', 'Adjust desk allocation', 'Consolidate Floor 4 west wing teams to power down 1 HVAC zone.', 'Free up 15% space', 28000, 410, 'High'],
      ['occupancy', 'Implement hot-desking', 'Apply flexible seating policy on Mondays & Fridays.', 'Optimize workspace usage', 16000, 260, 'Medium'],
      ['maintenance', 'Replace AHU-3 Filter', 'Predicted pressure drop exceeds threshold in 5 days.', 'Avoid ₹35K downtime', 35000, 210, 'High'],
      ['maintenance', 'Service Pump-2 Bearings', 'Elevated acoustic harmonic signature detected.', 'Extend asset life +18%', 24000, 120, 'Medium'],
      ['cost', 'Renegotiate peak tariff SLA', 'Consolidate off-peak demand shifting credits with utility vendor.', 'Save ₹1.1L / quarter', 110000, 0, 'High'],
      ['cost', 'Bundle AMC vendor contracts', 'Merge MEP and Chiller AMC contracts across 2 wings.', 'Save ₹68K / year', 68000, 0, 'Medium'],
    ];
    let recId = 1;
    const recommendations = [];
    for (let fid = 1; fid <= 4; fid++) {
      for (const [ak, t, d, imp, si, sk, p] of recTpl) {
        recommendations.push({ rec_id: recId++, facility_id: fid, agent_key: ak, title: t, description: d, impact_label: imp, savings_inr: si, savings_kwh: sk, priority: p, status: 'Pending', created_at: nowIso() });
      }
    }

    const schedules = [
      { schedule_id: 1, facility_id: 1, name: 'Evening Lighting Eco-Dim', agent_key: 'energy', target_zone: 'Floor 1-5 Zones', cadence: 'Mon–Fri', window_time: '19:30 – 06:30', enabled: 1 },
      { schedule_id: 2, facility_id: 1, name: 'Pre-Cool Peak Load Shift', agent_key: 'energy', target_zone: 'Chiller Plant', cadence: 'Mon–Sat', window_time: '06:00 – 08:00', enabled: 1 },
      { schedule_id: 3, facility_id: 1, name: 'AHU Filter Pressure Check', agent_key: 'maintenance', target_zone: 'All AHUs', cadence: 'Weekly (Sun)', window_time: '08:00 – 10:00', enabled: 1 },
      { schedule_id: 4, facility_id: 1, name: 'Conference Room Auto-Release', agent_key: 'occupancy', target_zone: 'Meeting Rooms', cadence: 'Daily', window_time: '09:00 – 18:00', enabled: 1 },
      { schedule_id: 5, facility_id: 1, name: 'Perimeter Door Auto-Lock', agent_key: 'security', target_zone: 'Exterior Gates', cadence: 'Daily', window_time: '21:00 – 06:00', enabled: 1 },
    ];

    const agent_logs = [
      { log_id: 1, facility_id: 1, agent_key: 'energy', stage: 'Observe', message: 'Ingested 1,284 telemetry readings from Smart Meters M1 & M2.', level: 'info', created_at: minAgo(12) },
      { log_id: 2, facility_id: 1, agent_key: 'energy', stage: 'Analyze', message: 'Detected +14% energy anomaly in Block B during 10 AM–1 PM window.', level: 'warn', created_at: minAgo(9) },
      { log_id: 3, facility_id: 1, agent_key: 'maintenance', stage: 'Decide', message: 'Flagged Chiller-1 bearing wear signature (Confidence: 94%).', level: 'warn', created_at: minAgo(7) },
      { log_id: 4, facility_id: 1, agent_key: 'maintenance', stage: 'Act', message: 'Auto-drafted Work Order WO-2456 assigned to Tech Team Alpha.', level: 'action', created_at: minAgo(5) },
      { log_id: 5, facility_id: 1, agent_key: 'occupancy', stage: 'Verify', message: 'Confirmed Floor 3 East lighting dim saved 18.4 kWh post-adjustment.', level: 'success', created_at: minAgo(3) },
      { log_id: 6, facility_id: 1, agent_key: 'security', stage: 'Observe', message: 'Unauthorized access attempt logged at Server Room Door B2.', level: 'danger', created_at: minAgo(2) },
      { log_id: 7, facility_id: 1, agent_key: 'cost', stage: 'Analyze', message: 'Projected quarterly operational cost reduction of 23% (₹2.4L+ MTD).', level: 'success', created_at: minAgo(1) },
    ];

    const agent_config = [
      { agent_key: 'energy', display_name: 'Energy Agent', status: 'Running', auto_execute: 1, threshold_label: 'Anomaly Spike Threshold (%)', threshold_value: 12, confidence_min: 85, poll_interval_s: 6, updated_at: nowIso() },
      { agent_key: 'maintenance', display_name: 'Maintenance Agent', status: 'Running', auto_execute: 1, threshold_label: 'Vibration Alert (mm/s)', threshold_value: 3.5, confidence_min: 90, poll_interval_s: 8, updated_at: nowIso() },
      { agent_key: 'occupancy', display_name: 'Occupancy Agent', status: 'Running', auto_execute: 1, threshold_label: 'Overcrowding Capacity (%)', threshold_value: 85, confidence_min: 80, poll_interval_s: 10, updated_at: nowIso() },
      { agent_key: 'security', display_name: 'Security Agent', status: 'Running', auto_execute: 1, threshold_label: 'Threat Confidence Min (%)', threshold_value: 92, confidence_min: 92, poll_interval_s: 4, updated_at: nowIso() },
      { agent_key: 'cost', display_name: 'Cost Optimization Agent', status: 'Running', auto_execute: 1, threshold_label: 'Budget Variance Alert (%)', threshold_value: 8, confidence_min: 88, poll_interval_s: 15, updated_at: nowIso() },
    ];

    const integrations = [
      { integration_id: 1, name: 'Local Browser Real-Time DB', category: 'Database', endpoint: 'indexeddb://facilityops-local', enabled: 1, status: 'Connected', last_sync: nowIso() },
      { integration_id: 2, name: 'BACnet / BMS HVAC Bridge', category: 'IoT Sensors', endpoint: 'local://bms-sim:47808', enabled: 1, status: 'Connected', last_sync: nowIso() },
      { integration_id: 3, name: 'Smart Utility Meters (Modbus)', category: 'IoT Sensors', endpoint: 'local://modbus-sim:502', enabled: 1, status: 'Connected', last_sync: nowIso() },
      { integration_id: 4, name: 'CCTV & Access Control Feed', category: 'Security', endpoint: 'local://nvr-sim:554', enabled: 1, status: 'Connected', last_sync: nowIso() },
      { integration_id: 5, name: 'Email Alerts (SMTP)', category: 'Notifications', endpoint: 'smtp://alerts.facilityops.local', enabled: 1, status: 'Ready', last_sync: nowIso() },
      { integration_id: 6, name: 'SMS Escalation Gateway', category: 'Notifications', endpoint: 'sms://gateway.facilityops.local', enabled: 1, status: 'Ready', last_sync: nowIso() },
      { integration_id: 7, name: 'Microsoft Teams Webhook', category: 'Collaboration', endpoint: 'webhook://teams/facility-ops', enabled: 1, status: 'Connected', last_sync: nowIso() },
      { integration_id: 8, name: 'Slack Operations Channel', category: 'Collaboration', endpoint: 'webhook://slack/#facility-alerts', enabled: 0, status: 'Paused', last_sync: nowIso() },
    ];

    const settings = {
      currency: 'INR',
      temp_unit: 'C',
      active_facility_id: '1',
      stream_enabled: 'true',
      stream_interval: '6',
      org_name: 'Agentic FacilityOps AI Platform',
    };

    const users = [
      { user_id: 1, full_name: 'Arjun Mehta', email: 'arjun.mehta@facilityops.ai', role: 'Facility Manager', password: 'admin123' },
      { user_id: 2, full_name: 'Preethi S', email: 'preethi@facilityops.ai', role: 'Operations Lead', password: 'demo123' },
    ];

    return {
      facilities, assets, maintenance_records, energy_usage, occupancy_records,
      security_events, cost_reports, alerts, recommendations, schedules,
      agent_logs, agent_config, integrations, settings, users,
    };
  }

  class FacilityOpsDB {
    constructor() {
      this.mode = 'local'; // 'sqlite' | 'local'
      this.connected = false;
      this.apiBase = '';
      this.sse = null;
      this.localTimer = null;
      this.channel = null;
      this.listeners = new Set();
      this.stream = { enabled: true, interval_sec: 6, tick_count: 0, last_tick: null };
      this.localData = null;
    }

    resolveApiBase() {
      try {
        const params = new URLSearchParams(global.location.search || '');
        const paramApi = params.get('api');
        if (paramApi !== null) {
          const cleaned = paramApi.trim().replace(/\/+$/, '');
          if (cleaned) {
            localStorage.setItem(API_BASE_KEY, cleaned);
          } else {
            localStorage.removeItem(API_BASE_KEY);
          }
          return cleaned;
        }
        return (localStorage.getItem(API_BASE_KEY) || '').trim().replace(/\/+$/, '');
      } catch (_e) {
        return '';
      }
    }

    apiUrl(path) {
      return `${this.apiBase}${path}`;
    }

    isStaticHost() {
      const host = (global.location && global.location.hostname) || '';
      return STATIC_HOST_RE.test(host);
    }

    on(fn) {
      this.listeners.add(fn);
      return () => this.listeners.delete(fn);
    }

    emit(type, payload) {
      this.listeners.forEach((fn) => {
        try { fn(type, payload); } catch (e) { console.error(e); }
      });
    }

    async init() {
      this.apiBase = this.resolveApiBase();

      // If hosted on a static site (e.g., GitHub Pages) with no custom ?api= backend URL,
      // boot instantaneously in Real-Time Browser DB mode with zero 404 console errors.
      const shouldProbeBackend =
        (this.apiBase && /^https?:\/\//i.test(this.apiBase)) ||
        (global.location && global.location.protocol.startsWith('http') && !this.isStaticHost());

      if (shouldProbeBackend) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1800);
          const res = await fetch(this.apiUrl('/api/health'), { signal: ctrl.signal });
          clearTimeout(timer);
          if (res.ok) {
            const info = await res.json();
            if (info && info.engine === 'sqlite') {
              this.mode = 'sqlite';
              this.connected = true;
              this.stream = info.stream || this.stream;
              this.connectSSE();
              return { mode: 'sqlite', connected: true, apiBase: this.apiBase };
            }
          }
        } catch (_err) {
          // Graceful fallback to browser-local real-time database
        }
      }

      this.mode = 'local';
      this.connected = true;
      this.loadLocal();
      this.startLocalBroadcast();
      this.startLocalTelemetry();
      return { mode: 'local', connected: true };
    }

    connectSSE() {
      if (this.sse) {
        try { this.sse.close(); } catch (_e) {}
      }
      try {
        this.sse = new EventSource(this.apiUrl('/api/stream'));
        this.sse.addEventListener('connected', (ev) => {
          const data = JSON.parse(ev.data || '{}');
          if (data.stream) this.stream = data.stream;
          this.emit('status', { mode: 'sqlite', connected: true, stream: this.stream });
        });
        this.sse.addEventListener('telemetry', (ev) => {
          const envelope = JSON.parse(ev.data || '{}');
          this.stream.tick_count = (envelope.payload && envelope.payload.tick) || (this.stream.tick_count + 1);
          this.stream.last_tick = envelope.timestamp;
          this.emit('telemetry', envelope.payload);
        });
        this.sse.addEventListener('mutation', (ev) => {
          const envelope = JSON.parse(ev.data || '{}');
          this.emit('mutation', envelope.payload);
        });
        this.sse.addEventListener('stream_state', (ev) => {
          const envelope = JSON.parse(ev.data || '{}');
          this.stream = envelope.payload || this.stream;
          this.emit('stream_state', this.stream);
        });
        this.sse.onerror = () => {
          this.emit('status', { mode: 'sqlite', connected: false, stream: this.stream });
        };
      } catch (e) {
        console.warn('SSE unavailable', e);
      }
    }

    loadLocal() {
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (raw) {
          this.localData = JSON.parse(raw);
          if (this.localData && this.localData.facilities && this.localData.facilities.length) {
            return;
          }
        }
      } catch (_e) {}
      this.localData = buildSeedData();
      this.saveLocal();
    }

    saveLocal(notify = false) {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(this.localData));
        if (notify && this.channel) {
          this.channel.postMessage({ type: 'mutation', timestamp: nowIso() });
        }
      } catch (e) {
        console.warn('localStorage quota warning', e);
      }
    }

    startLocalBroadcast() {
      if (typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (ev) => {
          this.loadLocal();
          this.emit(ev.data.type || 'mutation', ev.data);
        };
      }
    }

    startLocalTelemetry() {
      if (this.localTimer) clearInterval(this.localTimer);
      this.localTimer = setInterval(() => {
        if (!this.stream.enabled) return;
        this.stepLocalTelemetry(1);
      }, Math.max(2500, (this.stream.interval_sec || 6) * 1000));
    }

    stepLocalTelemetry(facilityId = 1) {
      const eu = this.localData.energy_usage;
      const facRows = eu.filter((r) => Number(r.facility_id) === Number(facilityId));
      const last = facRows[facRows.length - 1] || { electricity_usage: 2800, water_usage: 480, efficiency_score: 84, hvac_load: 45 };
      const nextId = eu.reduce((m, r) => Math.max(m, Number(r.energy_id) || 0), 0) + 1;
      const elec = Number(Math.max(950, Math.min(4800, Number(last.electricity_usage) + rand(-65, 68))).toFixed(1));
      const water = Number(Math.max(220, Math.min(1400, Number(last.water_usage) + rand(-14, 16))).toFixed(1));
      const eff = Number(Math.max(72, Math.min(97, Number(last.efficiency_score) + rand(-0.6, 0.7))).toFixed(1));
      const hvac = Number(Math.max(36, Math.min(55, Number(last.hvac_load || 45) + rand(-1, 1))).toFixed(1));
      const newEnergy = {
        energy_id: nextId,
        facility_id: Number(facilityId),
        timestamp: nowIso(),
        electricity_usage: elec,
        water_usage: water,
        hvac_load: hvac,
        lighting_load: 28,
        equipment_load: 18,
        efficiency_score: eff,
        cost_saved: Number((elec * 0.124 * 8.2).toFixed(2)),
        carbon_kg: Number((elec * 0.41).toFixed(1)),
      };
      eu.push(newEnergy);
      // Trim old rows per facility
      const facAll = eu.filter((r) => Number(r.facility_id) === Number(facilityId));
      if (facAll.length > 90) {
        const dropId = facAll[0].energy_id;
        this.localData.energy_usage = eu.filter((r) => r.energy_id !== dropId);
      }

      // Jitter one zone occupancy
      const zones = this.localData.occupancy_records.filter((r) => Number(r.facility_id) === Number(facilityId) && r.zone !== 'Building Total');
      let updatedZone = null;
      if (zones.length) {
        const z = zones[randInt(0, zones.length - 1)];
        z.occupancy_count = Math.max(2, Math.min(z.capacity, z.occupancy_count + randInt(-3, 4)));
        z.timestamp = nowIso();
        updatedZone = { ...z };
      }

      // Drift one asset sensor
      const mach = this.localData.assets.filter((r) => Number(r.facility_id) === Number(facilityId) && ['Chiller', 'HVAC System', 'Pump'].includes(r.asset_type));
      let updatedAsset = null;
      if (mach.length) {
        const a = mach[randInt(0, mach.length - 1)];
        a.vibration_mms = Number(Math.max(0.5, Math.min(6.5, Number(a.vibration_mms) + rand(-0.15, 0.16))).toFixed(2));
        a.temperature_c = Number(Math.max(19, Math.min(84, Number(a.temperature_c) + rand(-0.4, 0.45))).toFixed(1));
        updatedAsset = { ...a };
      }

      this.stream.tick_count += 1;
      this.stream.last_tick = nowIso();
      this.saveLocal(false);
      const payload = { facility_id: Number(facilityId), tick: this.stream.tick_count, energy: newEnergy, occupancy: updatedZone, asset: updatedAsset };
      this.emit('telemetry', payload);
      return payload;
    }

    getLocalSchema() {
      return TABLE_META.map((m) => {
        const rows = this.localData[m.name] || [];
        const sample = rows[0] || {};
        return {
          ...m,
          row_count: rows.length,
          columns: Object.keys(sample).map((k) => ({ name: k, type: typeof sample[k] === 'number' ? 'REAL' : 'TEXT', pk: k === m.pk, notnull: k === m.pk })),
        };
      });
    }

    async bootstrap(facilityId = 1) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/bootstrap?facility_id=${encodeURIComponent(facilityId)}`));
        if (!res.ok) throw new Error('Failed to load database snapshot');
        const data = await res.json();
        this.stream = data.stream || this.stream;
        return data;
      }
      const fid = Number(facilityId) || 1;
      const d = this.localData;
      const facAssetIds = new Set(d.assets.filter((a) => Number(a.facility_id) === fid).map((a) => a.asset_id));
      const assetMap = Object.fromEntries(d.assets.map((a) => [a.asset_id, a.asset_name]));
      return {
        engine: 'local',
        db_path: 'Browser IndexedDB/LocalStorage',
        active_facility_id: fid,
        stream: { ...this.stream },
        settings: { ...d.settings },
        facilities: [...d.facilities],
        assets: d.assets.filter((r) => Number(r.facility_id) === fid).reverse(),
        maintenance_records: d.maintenance_records.filter((r) => facAssetIds.has(r.asset_id)).map((r) => ({ ...r, asset_name: assetMap[r.asset_id] || 'Asset', facility_id: fid })).reverse(),
        energy_usage: d.energy_usage.filter((r) => Number(r.facility_id) === fid).slice(-60),
        occupancy_records: d.occupancy_records.filter((r) => Number(r.facility_id) === fid).reverse(),
        security_events: d.security_events.filter((r) => Number(r.facility_id) === fid).reverse(),
        cost_reports: d.cost_reports.filter((r) => Number(r.facility_id) === fid).reverse(),
        alerts: d.alerts.filter((r) => Number(r.facility_id) === fid).reverse(),
        recommendations: d.recommendations.filter((r) => Number(r.facility_id) === fid).reverse(),
        schedules: d.schedules.filter((r) => Number(r.facility_id) === fid).reverse(),
        agent_logs: d.agent_logs.filter((r) => Number(r.facility_id) === fid).reverse(),
        agent_config: [...d.agent_config],
        integrations: [...d.integrations],
        schema: this.getLocalSchema(),
      };
    }

    async getTable(table, facilityId = null, q = '') {
      if (this.mode === 'sqlite') {
        const params = new URLSearchParams();
        if (facilityId) params.set('facility_id', facilityId);
        if (q) params.set('q', q);
        params.set('limit', '500');
        const res = await fetch(this.apiUrl(`/api/table/${table}?${params.toString()}`));
        const data = await res.json();
        return data.rows || [];
      }
      let rows = [...(this.localData[table] || [])];
      if (facilityId) {
        const fid = Number(facilityId);
        if (table === 'maintenance_records') {
          const aset = new Set(this.localData.assets.filter((a) => Number(a.facility_id) === fid).map((a) => a.asset_id));
          rows = rows.filter((r) => aset.has(r.asset_id));
        } else if (rows.length && Object.prototype.hasOwnProperty.call(rows[0], 'facility_id')) {
          rows = rows.filter((r) => Number(r.facility_id) === fid);
        }
      }
      if (q) {
        const ql = q.toLowerCase();
        rows = rows.filter((r) => Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(ql)));
      }
      return table === 'facilities' || table === 'agent_config' ? rows : rows.reverse();
    }

    async createRow(table, payload) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/table/${table}`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'Create failed');
        return await res.json();
      }
      const meta = TABLE_META.find((m) => m.name === table);
      if (!meta) throw new Error('Unknown table');
      const list = this.localData[table] || [];
      const pk = meta.pk;
      const nextId = list.reduce((m, r) => Math.max(m, Number(r[pk]) || 0), 0) + 1;
      const row = { [pk]: payload[pk] || nextId, ...payload };
      if (!row.timestamp && table.match(/energy|occupancy|security/)) row.timestamp = nowIso();
      if (!row.created_at && table.match(/alerts|recommendations|agent_logs/)) row.created_at = nowIso();
      if (!row.maintenance_date && table === 'maintenance_records') row.maintenance_date = todayIso(0);
      if (!row.report_date && table === 'cost_reports') row.report_date = todayIso(0);
      list.push(row);
      this.localData[table] = list;
      this.saveLocal(true);
      this.emit('mutation', { action: 'create', table, id: row[pk], row });
      return { ok: true, id: row[pk], row };
    }

    async updateRow(table, id, patch) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/table/${table}/${encodeURIComponent(id)}`), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) throw new Error((await res.json()).error || 'Update failed');
        return await res.json();
      }
      const meta = TABLE_META.find((m) => m.name === table);
      const list = this.localData[table] || [];
      const target = list.find((r) => String(r[meta.pk]) === String(id));
      if (target) {
        Object.assign(target, patch);
        this.saveLocal(true);
        this.emit('mutation', { action: 'update', table, id, row: target });
      }
      return { ok: true, row: target };
    }

    async deleteRow(table, id) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/table/${table}/${encodeURIComponent(id)}`), { method: 'DELETE' });
        if (!res.ok) throw new Error((await res.json()).error || 'Delete failed');
        return await res.json();
      }
      const meta = TABLE_META.find((m) => m.name === table);
      this.localData[table] = (this.localData[table] || []).filter((r) => String(r[meta.pk]) !== String(id));
      this.saveLocal(true);
      this.emit('mutation', { action: 'delete', table, id });
      return { ok: true, deleted_id: id };
    }

    async applyRecommendation(recId) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/recommendations/${recId}/apply`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        return await res.json();
      }
      const rec = this.localData.recommendations.find((r) => Number(r.rec_id) === Number(recId));
      if (rec && rec.status !== 'Applied') {
        rec.status = 'Applied';
        if (Number(rec.savings_inr) > 0) {
          this.localData.cost_reports.push({
            report_id: this.localData.cost_reports.reduce((m, r) => Math.max(m, r.report_id), 0) + 1,
            facility_id: rec.facility_id,
            category: rec.agent_key === 'maintenance' ? 'Maintenance' : 'Energy Costs',
            amount: 0,
            budget: 0,
            savings: Number(rec.savings_inr),
            vendor: 'AI Agent Optimization',
            report_date: todayIso(0),
          });
        }
        this.localData.agent_logs.push({
          log_id: this.localData.agent_logs.reduce((m, r) => Math.max(m, r.log_id), 0) + 1,
          facility_id: rec.facility_id,
          agent_key: rec.agent_key,
          stage: 'Verify',
          message: `Applied recommendation: ${rec.title} (${rec.impact_label}).`,
          level: 'success',
          created_at: nowIso(),
        });
        this.saveLocal(true);
        this.emit('mutation', { action: 'apply_recommendation', table: 'recommendations', row: rec });
      }
      return { ok: true, row: rec };
    }

    async escalateAlert(alertId) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/alerts/${alertId}/escalate`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        return await res.json();
      }
      const al = this.localData.alerts.find((a) => Number(a.alert_id) === Number(alertId));
      if (!al) throw new Error('Alert not found');
      const asset = this.localData.assets.filter((a) => a.facility_id === al.facility_id).sort((a, b) => a.health_score - b.health_score)[0];
      const woCode = `WO-${randInt(3000, 9999)}`;
      this.localData.maintenance_records.push({
        maintenance_id: this.localData.maintenance_records.reduce((m, r) => Math.max(m, r.maintenance_id), 0) + 1,
        asset_id: asset ? asset.asset_id : 1,
        work_order_code: woCode,
        issue_type: `Escalated: ${al.message}`,
        priority: al.severity === 'High' ? 'High' : 'Medium',
        assigned_team: 'Tech Team Alpha',
        estimated_cost: 15000,
        maintenance_date: todayIso(0),
        status: 'Open',
      });
      al.status = 'Escalated';
      al.channel_log = 'Dashboard, Email, SMS, Teams';
      this.localData.agent_logs.push({
        log_id: this.localData.agent_logs.reduce((m, r) => Math.max(m, r.log_id), 0) + 1,
        facility_id: al.facility_id,
        agent_key: 'maintenance',
        stage: 'Act',
        message: `Alert #${alertId} escalated to ${woCode} via Email/SMS/Teams.`,
        level: 'action',
        created_at: nowIso(),
      });
      this.saveLocal(true);
      this.emit('mutation', { action: 'escalate_alert', table: 'alerts', alert_id: alertId, work_order_code: woCode });
      return { ok: true, work_order_code: woCode };
    }

    async triggerScenario(scenario, facilityId = 1) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl(`/api/scenarios/${scenario}`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ facility_id: facilityId }),
        });
        return await res.json();
      }
      const fid = Number(facilityId);
      const changes = [];
      const addAlert = (type, agent, msg, sev) => {
        this.localData.alerts.push({
          alert_id: this.localData.alerts.reduce((m, r) => Math.max(m, r.alert_id), 0) + 1,
          facility_id: fid, alert_type: type, source_agent: agent, message: msg, severity: sev,
          status: 'Active', channel_log: 'Dashboard, Email, Teams', created_at: nowIso(),
        });
      };
      const addLog = (ak, stage, msg, level) => {
        this.localData.agent_logs.push({
          log_id: this.localData.agent_logs.reduce((m, r) => Math.max(m, r.log_id), 0) + 1,
          facility_id: fid, agent_key: ak, stage, message: msg, level, created_at: nowIso(),
        });
      };

      if (scenario === 'energy_spike') {
        this.localData.energy_usage.push({
          energy_id: this.localData.energy_usage.reduce((m, r) => Math.max(m, r.energy_id), 0) + 1,
          facility_id: fid, timestamp: nowIso(), electricity_usage: 4380, water_usage: 620,
          hvac_load: 56, lighting_load: 30, equipment_load: 19, efficiency_score: 73.5, cost_saved: 1900, carbon_kg: 1795.8,
        });
        addAlert('Energy Spike', 'Energy Agent', 'Demand surge +18.7% detected in West Wing HVAC bank.', 'High');
        addLog('energy', 'Decide', 'Energy Spike Scenario active: recommending immediate peak shaving on Chiller-2.', 'warn');
        changes.push('ENERGY_USAGE +1', 'ALERTS +1 (High)');
      } else if (scenario === 'equipment_fault') {
        const asset = this.localData.assets.find((a) => a.facility_id === fid && a.asset_name.includes('AHU-14')) || this.localData.assets.find((a) => a.facility_id === fid);
        if (asset) {
          asset.status = 'Critical'; asset.health_score = 44; asset.vibration_mms = 4.8; asset.temperature_c = 74.0;
          const wo = `WO-${randInt(2900, 9999)}`;
          this.localData.maintenance_records.push({
            maintenance_id: this.localData.maintenance_records.reduce((m, r) => Math.max(m, r.maintenance_id), 0) + 1,
            asset_id: asset.asset_id, work_order_code: wo, issue_type: `${asset.asset_name} Vibration Anomaly (4.8 mm/s)`,
            priority: 'Critical', assigned_team: 'Tech Team Alpha', estimated_cost: 34000, maintenance_date: todayIso(0), status: 'In Progress',
          });
          addAlert('Predictive Fault', 'Maintenance Agent', `${asset.asset_name} bearing wear risk 94% — auto-dispatched ${wo}.`, 'High');
          addLog('maintenance', 'Act', `OADAV completed: ${wo} created for ${asset.asset_name}.`, 'danger');
          changes.push(`ASSET updated (${asset.asset_name})`, `WO ${wo}`);
        }
      } else if (scenario === 'low_occupancy') {
        this.localData.occupancy_records.forEach((r) => {
          if (r.facility_id === fid && ['Conference Hall', 'Meeting Rooms', 'Open Workspace'].includes(r.zone)) {
            r.occupancy_count = Math.max(4, Math.round(r.capacity * 0.24));
            r.timestamp = nowIso();
          }
        });
        addAlert('Occupancy Optimization', 'Occupancy Agent', 'Low occupancy (24%) detected — HVAC eco-setback ready.', 'Low');
        addLog('occupancy', 'Act', 'Switched low-density zones to Eco-Mode ventilation (-22% airflow).', 'success');
        changes.push('OCCUPANCY_RECORDS updated', 'ALERTS +1 (Low)');
      } else if (scenario === 'maintenance_alert') {
        const asset = this.localData.assets.find((a) => a.facility_id === fid && a.asset_name.includes('Pump'));
        if (asset) {
          asset.status = 'Critical'; asset.health_score = 48; asset.vibration_mms = 4.2; asset.temperature_c = 68.5;
          addAlert('Bearing Wear Risk', 'Maintenance Agent', `${asset.asset_name} bearing wear reached 92% critical risk.`, 'High');
          addLog('maintenance', 'Analyze', `${asset.asset_name} RUL dropped to 6 days.`, 'warn');
          changes.push(`ASSET updated (${asset.asset_name})`, 'ALERTS +1');
        }
      } else if (scenario === 'security_breach') {
        this.localData.security_events.push({
          event_id: this.localData.security_events.reduce((m, r) => Math.max(m, r.event_id), 0) + 1,
          facility_id: fid, event_type: 'Unauthorized badge clone detected', severity: 'High',
          location: 'Data Center Door A1', status: 'Open', timestamp: nowIso(),
        });
        addAlert('Security Incident', 'Security Agent', 'Unauthorized badge clone attempt blocked at Data Center Door A1.', 'High');
        addLog('security', 'Act', 'Locked down Door A1, flagged CCTV feed, notified Security Lead via SMS.', 'danger');
        changes.push('SECURITY_EVENTS +1', 'ALERTS +1 (High)');
      }

      this.saveLocal(true);
      this.emit('mutation', { action: 'scenario', scenario, changes });
      return { ok: true, scenario, changes };
    }

    async toggleStream(enabled, intervalSec) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl('/api/stream/toggle'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ enabled, interval_sec: intervalSec }),
        });
        const data = await res.json();
        this.stream = data.stream;
        return data;
      }
      this.stream.enabled = enabled !== undefined ? Boolean(enabled) : !this.stream.enabled;
      if (intervalSec) {
        this.stream.interval_sec = Number(intervalSec);
        this.startLocalTelemetry();
      }
      this.localData.settings.stream_enabled = String(this.stream.enabled);
      this.saveLocal(false);
      this.emit('stream_state', { ...this.stream });
      return { ok: true, stream: { ...this.stream } };
    }

    async stepStream(facilityId = 1) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl('/api/stream/step'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ facility_id: facilityId }),
        });
        return await res.json();
      }
      return this.stepLocalTelemetry(facilityId);
    }

    async saveSettings(obj) {
      if (this.mode === 'sqlite') {
        await fetch(this.apiUrl('/api/settings'), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(obj),
        });
        return { ok: true };
      }
      Object.assign(this.localData.settings, obj);
      this.saveLocal(true);
      this.emit('mutation', { action: 'settings', settings: obj });
      return { ok: true };
    }

    async resetDatabase() {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl('/api/reset'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        return await res.json();
      }
      this.localData = buildSeedData();
      this.saveLocal(true);
      this.emit('mutation', { action: 'reset', table: 'all' });
      return { ok: true };
    }

    async exportTable(table, format = 'csv', facilityId = null) {
      if (this.mode === 'sqlite') {
        const p = new URLSearchParams({ format });
        if (facilityId) p.set('facility_id', facilityId);
        global.open(this.apiUrl(`/api/export/${table}?${p.toString()}`), '_blank');
        return;
      }
      const rows = await this.getTable(table, facilityId);
      let content = '';
      let mime = 'text/csv';
      let ext = 'csv';
      if (format === 'json') {
        content = JSON.stringify(rows, null, 2);
        mime = 'application/json';
        ext = 'json';
      } else if (rows.length) {
        const cols = Object.keys(rows[0]);
        content = [cols.join(','), ...rows.map((r) => cols.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n');
      }
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${table}.${ext}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async exportAll() {
      if (this.mode === 'sqlite') {
        global.open(this.apiUrl('/api/export/all'), '_blank');
        return;
      }
      const blob = new Blob([JSON.stringify({ exported_at: nowIso(), engine: 'local', tables: this.localData }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'facilityops_database_export.json'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    async login(email, password) {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl('/api/auth/login'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed');
        return data.user;
      }
      const em = String(email || '').trim().toLowerCase();
      let user = this.localData.users.find((u) => u.email.toLowerCase() === em);
      if (!user && ['demo', 'admin', 'arjun'].includes(em)) user = this.localData.users[0];
      if (!user) throw new Error('Account not found. Please sign up first.');
      if (password && user.password !== password) throw new Error('Incorrect password.');
      return { user_id: user.user_id, full_name: user.full_name, email: user.email, role: user.role };
    }

    async signup(full_name, email, password, role = 'Facility Manager') {
      if (this.mode === 'sqlite') {
        const res = await fetch(this.apiUrl('/api/auth/signup'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ full_name, email, password, role }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Sign up failed');
        return data.user;
      }
      const em = String(email || '').trim().toLowerCase();
      if (this.localData.users.some((u) => u.email.toLowerCase() === em)) throw new Error('Account already exists.');
      const user = { user_id: this.localData.users.length + 1, full_name, email: em, role, password };
      this.localData.users.push(user);
      this.saveLocal(false);
      return { user_id: user.user_id, full_name, email: em, role };
    }
  }

  global.TABLE_META = TABLE_META;
  global.FacilityOpsDB = FacilityOpsDB;
})(window);
