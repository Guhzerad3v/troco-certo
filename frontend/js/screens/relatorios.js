// Relatórios: receitas × despesas, economia, evolução do saldo, categorias e comparação.

import { h, icon, mount } from '../ui/dom.js';
import { balanceEvolution, byCategory, compareMonths, incomeVsExpense, lastMonths } from '../domain/finance.js';
import { formatBp, formatCents } from '../domain/money.js';
import { addMonths, monthLabel, monthName, monthShort } from '../domain/dates.js';
import { categoryById, state } from '../data/store.js';
import { categoryColor, emptyState, monthSwitch, panelHead } from '../ui/components.js';
import { barChart, dataTable, donutChart, legend, lineChart } from '../ui/charts.js';

const ui = { range: 6, catMonth: null, cmpA: null, cmpB: null };

export function renderRelatorios(root) {
  const data = state.data;
  const months = lastMonths(state.today, ui.range);
  ui.catMonth ||= state.month;
  ui.cmpB ||= state.month;
  ui.cmpA ||= addMonths(state.month, -1);
  const rerender = () => renderRelatorios(root);

  const hasAny = data.transactions.some((t) => t.status === 'POSTED');
  const header = h('header', { class: 'screen-header' },
    h('div', null, h('p', { class: 'eyebrow', text: `${monthShort(months[0])} ${months[0].slice(0, 4)} – ${monthShort(months.at(-1))} ${months.at(-1).slice(0, 4)}` }), h('h1', { id: 't-relatorios', text: 'Relatórios' })),
  );
  const range = h('fieldset', { class: 'segmented report-range' },
    h('legend', { class: 'visually-hidden', text: 'Período' }),
    [[3, '3 meses'], [6, '6 meses'], [12, '12 meses']].map(([n, label]) => h('label', null,
      h('input', { type: 'radio', name: 'periodo', checked: ui.range === n, onchange: () => { ui.range = n; rerender(); } }), label)),
  );

  if (!hasAny) {
    mount(root, header, h('div', { class: 'panel' }, emptyState({ iconName: 'chart', title: 'Ainda não há dados para os relatórios', text: 'Os gráficos aparecem assim que você tiver movimentações pagas ou recebidas.' })));
    return;
  }

  const ive = incomeVsExpense(data, months);
  const evo = balanceEvolution(data, months, state.today);
  const label = (m) => monthShort(m);

  mount(root, header, range,
    h('div', { class: 'reports' },
      // Receitas × despesas
      h('article', { class: 'panel report report--wide' },
        panelHead('Receitas × despesas', 'Por mês, só o que foi efetivado', legend([{ label: 'Receitas', color: 'var(--chart-income)' }, { label: 'Despesas', color: 'var(--chart-expense)' }])),
        barChart({
          labels: months, formatLabel: label,
          series: [{ label: 'Receitas', cls: 'b-income', values: ive.series[0].values }, { label: 'Despesas', cls: 'b-expense', values: ive.series[1].values }],
          label: 'Receitas e despesas por mês', desc: describeIve(months, ive),
        }),
        dataTable({ caption: 'Receitas e despesas efetivadas por mês', columns: ['Mês', 'Receitas', 'Despesas'], rows: months.map((m, i) => [monthLabel(m), formatCents(ive.series[0].values[i]), formatCents(ive.series[1].values[i])]) }),
      ),

      // Evolução do saldo
      h('article', { class: 'panel report' },
        panelHead('Evolução do saldo', 'Saldo no fim de cada mês'),
        lineChart({
          labels: months, formatLabel: label,
          series: [{ label: 'Saldo', cls: 'line--balance', values: evo, area: true, endDot: true }],
          xTicks: months.map((_, i) => i).filter((i) => ui.range <= 6 || i % 2 === 0 || i === months.length - 1),
          label: 'Saldo no fim de cada mês', desc: `Saldo atual: ${formatCents(evo.at(-1))}.`,
        }),
        dataTable({ caption: 'Saldo no fim do mês', columns: ['Mês', 'Saldo'], rows: months.map((m, i) => [monthLabel(m), formatCents(evo[i])]) }),
      ),

      // Economia por mês
      h('article', { class: 'panel report' },
        panelHead('Economia por mês', 'Receitas − despesas efetivadas'),
        barChart({
          labels: months, formatLabel: label, signedColors: true, valueLabels: ui.range <= 6, height: 190,
          series: [{ label: 'Economia', values: ive.savings }],
          label: 'Economia por mês', desc: describeSavings(months, ive.savings),
        }),
        dataTable({ caption: 'Economia por mês', columns: ['Mês', 'Economia'], rows: months.map((m, i) => [monthLabel(m), formatCents(ive.savings[i])]) }),
      ),

      categoryReport(rerender),
      compareReport(rerender),
    ),
  );
}

function describeIve(months, ive) {
  const neg = months.filter((_, i) => ive.savings[i] < 0).map(monthName);
  return neg.length ? `Despesas maiores que receitas em: ${neg.join(', ')}.` : 'Receitas cobriram as despesas em todos os meses do período.';
}

function describeSavings(months, savings) {
  const best = savings.indexOf(Math.max(...savings));
  return `Melhor mês: ${monthName(months[best])}, com ${formatCents(savings[best])}.`;
}

function categoryReport(rerender) {
  const bc = byCategory(state.data, ui.catMonth);
  const items = bc.items.map((i) => {
    const cat = categoryById(i.categoryId);
    return { label: cat?.name || '—', value: i.value, bp: i.bp, color: categoryColor(cat) };
  });
  const max = items[0]?.value || 1;
  return h('article', { class: 'panel report' },
    panelHead('Para onde foi o dinheiro', `Despesas pagas · ${formatCents(bc.total)}`,
      monthSwitch(ui.catMonth, monthShort(ui.catMonth) + ' ' + ui.catMonth.slice(0, 4), (d) => { ui.catMonth = addMonths(ui.catMonth, d); rerender(); })),
    items.length
      ? h('div', { class: 'cat-report' },
        donutChart({ items: items.slice(0, 6), total: bc.total, centerTop: 'Total', centerBottom: formatCents(bc.total).replace(/,\d\d$/, ''), label: `Despesas de ${monthName(ui.catMonth)} por categoria` }),
        h('ul', { class: 'cat-bars' }, items.map((it) => h('li', null,
          h('span', { class: 'cat-bars__name' }, h('i', { class: 'dot', style: { '--c': it.color } }), it.label),
          h('span', { class: 'cat-bars__value money', text: formatCents(it.value) }),
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: { '--p': `${(it.value / max) * 100}%`, background: it.color } })),
          h('span', { class: 'cat-bars__pct', text: formatBp(it.bp) }),
        ))),
      )
      : emptyState({ iconName: 'pie', title: `Nenhuma despesa paga em ${monthName(ui.catMonth)}` }),
  );
}

function compareReport(rerender) {
  const cmp = compareMonths(state.data, ui.cmpA, ui.cmpB);
  const sel = (key) => h('select', { class: 'input input--compact', 'aria-label': key === 'cmpA' ? 'Primeiro mês' : 'Segundo mês', onchange: (e) => { ui[key] = e.target.value; rerender(); } },
    lastMonths(state.today, 12).reverse().map((m) => h('option', { value: m, selected: ui[key] === m, text: monthLabel(m) })));
  const delta = (diff, bp) => {
    if (diff === 0) return h('span', { class: 'text-2', text: '= 0%' });
    return h('span', { class: ['delta', diff > 0 ? 'delta--up' : 'delta--down'] }, icon(diff > 0 ? 'arrow-up' : 'arrow-down', 'icon--xs'),
      `${formatCents(Math.abs(diff))}${bp != null ? ` · ${formatBp(Math.abs(bp))}` : ''}`);
  };
  return h('article', { class: 'panel report report--wide' },
    panelHead('Comparar meses', 'Despesas pagas por categoria', h('div', { class: 'compare-pick' }, sel('cmpA'), h('span', { class: 'text-2', text: '×' }), sel('cmpB'))),
    cmp.rows.length
      ? h('div', { class: 'table-scroll' },
        h('table', { class: 'data-table compare-table' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Categoria' }), h('th', { scope: 'col', text: monthShort(ui.cmpA) }), h('th', { scope: 'col', text: monthShort(ui.cmpB) }), h('th', { scope: 'col', text: 'Diferença' }))),
          h('tbody', null, cmp.rows.map((r) => h('tr', null,
            h('th', { scope: 'row', text: categoryById(r.categoryId)?.name || '—' }),
            h('td', { text: formatCents(r.a) }), h('td', { text: formatCents(r.b) }), h('td', null, delta(r.diff, r.bp))))),
          h('tfoot', null, h('tr', null, h('th', { scope: 'row', text: 'Total' }), h('td', { text: formatCents(cmp.total.a) }), h('td', { text: formatCents(cmp.total.b) }), h('td', null, delta(cmp.total.diff, cmp.total.bp)))),
        ))
      : emptyState({ iconName: 'chart', title: 'Sem despesas pagas nesses meses' }),
    h('p', { class: 'text-xs text-2 compare-note', text: 'Seta para cima: gastou mais no segundo mês. Seta para baixo: gastou menos.' }),
  );
}
