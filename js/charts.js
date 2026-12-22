/* ==========================================================================
   FacilityOps AI — Lightweight Offline SVG Chart Library
   Renders crisp Smooth Area Charts, Grouped Bar Charts, and Donut Charts
   with interactive hover tooltips and zero external dependencies.
   ========================================================================== */

(function (global) {
  'use strict';

  function smoothPath(points) {
    if (!points.length) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  }

  function renderAreaChart(containerId, opts) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const {
      data = [],
      labels = [],
      color = '#10b981',
      height = 230,
      unit = '',
      yMin = null,
      yMax = null,
      showDots = false,
      label = '',
    } = opts;

    const W = 680;
    const H = height;
    const padL = 48;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    if (!data.length) {
      el.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-muted);font-size:13px;">No time-series data yet.</div>`;
      return;
    }

    const rawMin = Math.min(...data);
    const rawMax = Math.max(...data);
    const minV = yMin !== null ? yMin : Math.max(0, Math.floor(rawMin * 0.85));
    const maxV = yMax !== null ? yMax : Math.ceil(rawMax * 1.12 || 100);
    const span = maxV - minV || 1;

    const pts = data.map((v, i) => ({
      x: padL + (data.length === 1 ? plotW / 2 : (i / (data.length - 1)) * plotW),
      y: padT + plotH - ((v - minV) / span) * plotH,
      v,
      lbl: labels[i] || `#${i + 1}`,
    }));

    const lineD = smoothPath(pts);
    const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;
    const gradId = `grad_${containerId.replace(/[^a-zA-Z0-9]/g, '_')}`;

    const ticks = 4;
    let gridSvg = '';
    for (let t = 0; t <= ticks; t++) {
      const y = padT + (t / ticks) * plotH;
      const val = Math.round(maxV - (t / ticks) * span);
      gridSvg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${t === ticks ? 'none' : '4 4'}" stroke-width="1"/>`;
      gridSvg += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-muted)">${val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val}${unit === '%' ? '%' : ''}</text>`;
    }

    const labelStep = Math.max(1, Math.ceil(pts.length / 7));
    const xLabels = pts
      .filter((_, i) => i % labelStep === 0 || i === pts.length - 1)
      .map((p) => `<text x="${p.x}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--text-muted)">${p.lbl}</text>`)
      .join('');

    const dots = pts
      .map(
        (p, idx) =>
          `<circle class="svg-pt" data-idx="${idx}" cx="${p.x}" cy="${p.y}" r="${showDots ? 3.5 : 4.5}" fill="${showDots ? '#fff' : 'transparent'}" stroke="${showDots ? color : 'transparent'}" stroke-width="2" style="cursor:pointer;"/>`
      )
      .join('');

    el.innerHTML = `
      <div class="chart-wrap" style="height:${H}px;">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${color}" stop-opacity="0.26"/>
              <stop offset="100%" stop-color="${color}" stop-opacity="0.01"/>
            </linearGradient>
          </defs>
          ${gridSvg}
          <path d="${areaD}" fill="url(#${gradId})"/>
          <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
          ${dots}
          ${xLabels}
        </svg>
        <div class="chart-tooltip" id="tip_${containerId}"></div>
      </div>
    `;

    const tip = el.querySelector(`#tip_${containerId}`);
    const wrap = el.querySelector('.chart-wrap');
    el.querySelectorAll('.svg-pt').forEach((circle) => {
      const idx = Number(circle.getAttribute('data-idx'));
      const p = pts[idx];
      circle.addEventListener('mouseenter', () => {
        circle.setAttribute('fill', '#fff');
        circle.setAttribute('stroke', color);
        circle.setAttribute('r', '5');
        const cr = wrap.getBoundingClientRect();
        const nr = circle.getBoundingClientRect();
        tip.innerHTML = `<strong>${p.lbl}</strong><br>${label ? label + ': ' : ''}${Number(p.v).toLocaleString()} ${unit}`;
        tip.style.left = `${nr.left - cr.left + nr.width / 2}px`;
        tip.style.top = `${nr.top - cr.top}px`;
        tip.style.opacity = '1';
      });
      circle.addEventListener('mouseleave', () => {
        circle.setAttribute('fill', showDots ? '#fff' : 'transparent');
        circle.setAttribute('stroke', showDots ? color : 'transparent');
        circle.setAttribute('r', showDots ? '3.5' : '4.5');
        tip.style.opacity = '0';
      });
    });
  }

  function renderGroupedBarChart(containerId, opts) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const {
      labels = [],
      series = [], // [{name, color, data}]
      height = 230,
    } = opts;
    const W = 680;
    const H = height;
    const padL = 40;
    const padR = 14;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const allVals = series.flatMap((s) => s.data);
    const maxV = Math.max(10, Math.ceil((Math.max(...allVals, 10) * 1.15) / 10) * 10);

    let grid = '';
    for (let t = 0; t <= 4; t++) {
      const y = padT + (t / 4) * plotH;
      const val = Math.round(maxV - (t / 4) * maxV);
      grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="${t === 4 ? 'none' : '4 4'}"/>`;
      grid += `<text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--text-muted)">${val}</text>`;
    }

    const groupW = plotW / Math.max(1, labels.length);
    const barW = Math.min(18, (groupW * 0.62) / Math.max(1, series.length));
    let bars = '';
    labels.forEach((lbl, i) => {
      const gx = padL + i * groupW + groupW / 2;
      const totalBW = barW * series.length + (series.length - 1) * 4;
      series.forEach((s, si) => {
        const v = s.data[i] || 0;
        const bh = (v / maxV) * plotH;
        const bx = gx - totalBW / 2 + si * (barW + 4);
        const by = padT + plotH - bh;
        bars += `<rect class="svg-bar" data-lbl="${lbl}" data-name="${s.name}" data-val="${v}" x="${bx}" y="${by}" width="${barW}" height="${Math.max(2, bh)}" rx="3.5" fill="${s.color}" style="cursor:pointer;opacity:0.92;"/>`;
      });
      bars += `<text x="${gx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="var(--text-muted)">${lbl}</text>`;
    });

    el.innerHTML = `
      <div class="chart-wrap" style="height:${H}px;">
        <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet">
          ${grid}
          ${bars}
        </svg>
        <div class="chart-tooltip" id="tip_${containerId}"></div>
      </div>
    `;
    const tip = el.querySelector(`#tip_${containerId}`);
    const wrap = el.querySelector('.chart-wrap');
    el.querySelectorAll('.svg-bar').forEach((r) => {
      r.addEventListener('mouseenter', () => {
        r.style.opacity = '1';
        const cr = wrap.getBoundingClientRect();
        const nr = r.getBoundingClientRect();
        tip.innerHTML = `<strong>${r.dataset.lbl}</strong><br>${r.dataset.name}: ${r.dataset.val}`;
        tip.style.left = `${nr.left - cr.left + nr.width / 2}px`;
        tip.style.top = `${nr.top - cr.top}px`;
        tip.style.opacity = '1';
      });
      r.addEventListener('mouseleave', () => {
        r.style.opacity = '0.92';
        tip.style.opacity = '0';
      });
    });
  }

  function renderDonutChart(containerId, opts) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const {
      segments = [], // [{label, value, color}]
      size = 156,
      stroke = 22,
      centerValue = '',
      centerLabel = '',
      layout = 'row',
    } = opts;

    const total = segments.reduce((s, x) => s + Number(x.value || 0), 0) || 1;
    const r = (size - stroke) / 2;
    const c = 2 * Math.PI * r;
    let offset = 0;

    const arcs = segments
      .map((seg) => {
        const pct = Number(seg.value || 0) / total;
        const dash = pct * c;
        const svg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="${stroke}" stroke-dasharray="${dash.toFixed(2)} ${c.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" stroke-linecap="butt"/>`;
        offset += dash;
        return svg;
      })
      .join('');

    const legend = segments
      .map(
        (seg) => `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;font-size:12.5px;padding:3px 0;">
          <span style="display:flex;align-items:center;gap:7px;color:var(--text-secondary);">
            <span style="width:9px;height:9px;border-radius:50%;background:${seg.color};display:inline-block;"></span>
            ${seg.label}
          </span>
          <strong style="color:var(--text);">${Math.round((Number(seg.value || 0) / total) * 100)}%</strong>
        </div>`
      )
      .join('');

    el.innerHTML = `
      <div style="display:flex;flex-direction:${layout};align-items:center;justify-content:center;gap:22px;flex-wrap:wrap;">
        <div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0;">
          <svg width="${size}" height="${size}" style="transform:rotate(-90deg);">
            <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--border)" stroke-width="${stroke}"/>
            ${arcs}
          </svg>
          ${centerValue ? `<div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">
            <strong style="font-size:20px;line-height:1.1;">${centerValue}</strong>
            <span style="font-size:10.5px;color:var(--text-muted);">${centerLabel}</span>
          </div>` : ''}
        </div>
        <div style="flex:1;min-width:130px;">${legend}</div>
      </div>
    `;
  }

  global.Charts = { renderAreaChart, renderGroupedBarChart, renderDonutChart };
})(window);
