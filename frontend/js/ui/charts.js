// Gráficos em SVG próprio (sem biblioteca). Cada gráfico tem descrição acessível
// e pode vir acompanhado da tabela equivalente (dataTable).

import { h, s } from './dom.js';
import { formatCents, formatCompact } from '../domain/money.js';

const W = 340;

function niceStep(raw) {
  if (raw <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(raw));
  const f = raw / exp;
  const nf = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nf * exp;
}

/** Escala "bonita" de min..max com ~4 marcas. */
export function scale(min, max, count = 4) {
  if (min === max) max = min + 100;
  const step = niceStep((max - min) / count);
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v));
  return { lo, hi, ticks };
}

function frame({ height, label, desc }) {
  const svg = s('svg', { class: 'chart', viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': label });
  if (desc) svg.append(s('desc', { text: desc }));
  return svg;
}

function yAxis(svg, sc, y, { left, right }) {
  for (const t of sc.ticks) {
    const yy = y(t);
    svg.append(s('line', { class: t === 0 ? 'zero' : 'grid', x1: left, x2: right, y1: yy, y2: yy }));
    svg.append(s('text', { x: left - 6, y: yy + 3.5, 'text-anchor': 'end', text: formatCompact(t) }));
  }
}

/**
 * Barras agrupadas (ou uma série só). Valores negativos descem a partir do zero.
 * series: [{ label, cls, values }]
 */
export function barChart({ labels, series, height = 200, label, desc, valueLabels = false, formatLabel = (x) => x, signedColors = false, stacked = false }) {
  const top = valueLabels ? 18 : 10;
  const bottom = 24;
  const left = 46;
  const right = W - 4;
  const all = series.flatMap((se) => se.values);
  const sc = scale(Math.min(0, ...all), Math.max(Math.min(0, ...all) < 0 ? 0 : 10000, ...all));
  const plotH = height - top - bottom;
  const y = (v) => top + ((sc.hi - v) / (sc.hi - sc.lo)) * plotH;
  const svg = frame({ height, label, desc });
  yAxis(svg, sc, y, { left, right });

  const groupW = (right - left) / labels.length;
  // stacked: séries no mesmo x (uma sobe, outra desce a partir do zero)
  const perGroup = stacked ? 1 : series.length;
  const barW = Math.min(perGroup > 1 ? 16 : 26, (groupW * 0.72) / perGroup);
  const gap = perGroup > 1 ? 3 : 0;
  const pairW = barW * perGroup + gap * (perGroup - 1);

  labels.forEach((lab, i) => {
    const gx = left + i * groupW + (groupW - pairW) / 2;
    series.forEach((se, j) => {
      const v = se.values[i] || 0;
      const y0 = y(0);
      const y1 = y(v);
      const hgt = Math.max(Math.abs(y1 - y0), v === 0 ? 0 : 1.5);
      const x = stacked ? gx : gx + j * (barW + gap);
      const cls = signedColors ? (v < 0 ? 'b-neg' : 'b-pos') : se.cls;
      const rect = s('rect', { class: cls, x: x.toFixed(1), y: Math.min(y0, y1).toFixed(1), width: barW.toFixed(1), height: hgt.toFixed(1), rx: Math.min(4, hgt / 2).toFixed(1) });
      rect.append(s('title', { text: `${se.label} · ${formatLabel(lab)}: ${formatCents(v)}` }));
      svg.append(rect);
      if (v === 0 && stacked) rect.remove();
      if (valueLabels && v !== 0) {
        svg.append(s('text', { class: 'v-label', x: (x + barW / 2).toFixed(1), y: (v < 0 ? y1 + 12 : y1 - 5).toFixed(1), 'text-anchor': 'middle', text: formatCompact(v) }));
      }
    });
    const xl = formatLabel(lab);
    if (xl) svg.append(s('text', { x: (left + i * groupW + groupW / 2).toFixed(1), y: height - 6, 'text-anchor': 'middle', text: xl }));
  });
  return svg;
}

/**
 * Linhas (com área opcional). Valores null interrompem a linha (ex.: dias que ainda não chegaram).
 * series: [{ label, cls, values, area, dashed }]
 */
export function lineChart({ labels, series, height = 190, label, desc, xTicks, formatLabel = (x) => x, marker }) {
  const top = 12;
  const bottom = 24;
  const left = 46;
  const right = W - 8;
  const all = series.flatMap((se) => se.values.filter((v) => v != null));
  const sc = scale(Math.min(0, ...all), Math.max(10000, ...all));
  const plotH = height - top - bottom;
  const y = (v) => top + ((sc.hi - v) / (sc.hi - sc.lo)) * plotH;
  const x = (i) => left + (labels.length === 1 ? 0 : (i / (labels.length - 1)) * (right - left));
  const svg = frame({ height, label, desc });
  yAxis(svg, sc, y, { left, right });

  for (const se of series) {
    const pts = se.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
    if (!pts.length) continue;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
    if (se.area) {
      const last = pts[pts.length - 1];
      svg.append(s('path', { class: `area ${se.cls}`, d: `${d} L${last[0].toFixed(1)} ${y(0).toFixed(1)} L${pts[0][0].toFixed(1)} ${y(0).toFixed(1)} Z` }));
    }
    svg.append(s('path', { class: ['line', se.cls, se.dashed && 'dashed'], d }));
    if (se.endDot) {
      const last = pts[pts.length - 1];
      const dot = s('circle', { class: `dot ${se.cls}`, cx: last[0].toFixed(1), cy: last[1].toFixed(1), r: 4 });
      dot.append(s('title', { text: `${se.label}: ${formatCents(se.values[pts.length - 1] ?? 0)}` }));
      svg.append(dot);
    }
  }

  if (marker != null && marker >= 0 && marker < labels.length) {
    const mx = x(marker);
    svg.append(s('line', { class: 'marker', x1: mx, x2: mx, y1: top, y2: height - bottom }));
  }

  const ticks = xTicks || labels.map((_, i) => i);
  for (const i of ticks) {
    svg.append(s('text', { x: x(i).toFixed(1), y: height - 6, 'text-anchor': i === 0 ? 'start' : i === labels.length - 1 ? 'end' : 'middle', text: formatLabel(labels[i]) }));
  }
  return svg;
}

/** Rosca de participação. items: [{ label, value, color }] (color = valor CSS). */
export function donutChart({ items, total, centerTop, centerBottom, label }) {
  const svg = s('svg', { class: 'donut', viewBox: '0 0 42 42', role: 'img', 'aria-label': label });
  svg.append(s('circle', { class: 'donut__track', cx: 21, cy: 21, r: 15.9155, 'pathLength': 100 }));
  let acc = 0;
  const gap = items.length > 1 ? 0.8 : 0;
  for (const it of items) {
    const pct = total > 0 ? (it.value / total) * 100 : 0;
    if (pct <= 0) continue;
    const seg = s('circle', {
      class: 'donut__seg', cx: 21, cy: 21, r: 15.9155, pathLength: 100,
      'stroke-dasharray': `${Math.max(0.1, pct - gap).toFixed(2)} ${(100 - Math.max(0.1, pct - gap)).toFixed(2)}`,
      'stroke-dashoffset': (25 - acc).toFixed(2),
      style: { stroke: it.color },
    });
    seg.append(s('title', { text: `${it.label}: ${formatCents(it.value)} (${pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%)` }));
    svg.append(seg);
    acc += pct;
  }
  if (centerTop) svg.append(s('text', { class: 'donut__label', x: 21, y: 19.6, 'text-anchor': 'middle', text: centerTop }));
  if (centerBottom) svg.append(s('text', { class: 'donut__value', x: 21, y: 25, 'text-anchor': 'middle', text: centerBottom }));
  return svg;
}

/** Mini gráfico de linha, sem eixos (usado nas metas). */
export function sparkline(values, { cls = 'line--on-card', height = 36 } = {}) {
  const w = 120;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [values.length === 1 ? w : (i / (values.length - 1)) * w, height - 3 - (v / max) * (height - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return s('svg', { class: 'sparkline', viewBox: `0 0 ${w} ${height}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    s('path', { class: cls, d }));
}

/** Tabela equivalente ao gráfico, dentro de "Ver como tabela". */
export function dataTable({ caption, columns, rows }) {
  return h('details', { class: 'table-toggle' },
    h('summary', { text: 'Ver como tabela' }),
    h('div', { class: 'table-scroll' },
      h('table', { class: 'data-table' },
        h('caption', { text: caption }),
        h('thead', null, h('tr', null, columns.map((c) => h('th', { scope: 'col', text: c })))),
        h('tbody', null, rows.map((r) => h('tr', null, h('th', { scope: 'row', text: r[0] }), r.slice(1).map((v) => h('td', { text: v }))))),
      ),
    ),
  );
}

export function legend(items) {
  return h('div', { class: 'legend' }, items.map((it) => h('span', null, h('i', { style: { '--c': it.color } }), it.label)));
}
