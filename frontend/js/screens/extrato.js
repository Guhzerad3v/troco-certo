// Extrato: busca, filtros, resumo do período, gráfico diário e lista agrupada por dia.

import { h, icon, mount } from '../ui/dom.js';
import { statement } from '../domain/finance.js';
import { formatCents } from '../domain/money.js';
import { addMonths, daysInMonth, formatDayLong, monthLabel } from '../domain/dates.js';
import { state } from '../data/store.js';
import { emptyState, monthSwitch, txRow, PAYMENT_LABEL } from '../ui/components.js';
import { barChart } from '../ui/charts.js';
import { openTransactionSheet } from './sheet.js';
import { exportCsv } from './ajustes.js';

const PAGE = 40;
const filters = { month: null, q: '', type: '', status: '', categoryId: '', unexpected: false, paymentMethod: '', limit: PAGE };

export function renderExtrato(root) {
  filters.month ||= state.month;
  const st = statement(state.data, state.today, filters);

  const search = h('input', { class: 'input', id: 'busca', type: 'search', placeholder: 'Buscar: mercado, aluguel, uber…', value: filters.q, autocomplete: 'off' });
  let t;
  search.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => {
      filters.q = search.value;
      filters.limit = PAGE;
      renderList();
    }, 200);
  });

  const listWrap = h('div', { class: 'statement' });
  const summaryWrap = h('div');
  const chartWrap = h('div');

  const chip = (label, active, onClick, iconName) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(active), onclick: onClick }, iconName && icon(iconName), label);
  const toggle = (key, value) => () => {
    filters[key] = filters[key] === value ? '' : value;
    filters.limit = PAGE;
    renderExtrato(root);
  };

  const catSelect = h('select', { class: 'chip chip--select', 'aria-label': 'Categoria', onchange: (e) => { filters.categoryId = e.target.value; filters.limit = PAGE; renderExtrato(root); } },
    h('option', { value: '', text: 'Todas as categorias' }),
    state.data.categories.filter((c) => !c.archivedAt).map((c) => h('option', { value: c.id, selected: c.id === filters.categoryId, text: `${c.name}${c.kind === 'INCOME' ? ' (receita)' : ''}` })),
  );
  const paySelect = h('select', { class: 'chip chip--select', 'aria-label': 'Forma de pagamento', onchange: (e) => { filters.paymentMethod = e.target.value; renderExtrato(root); } },
    h('option', { value: '', text: 'Pagamento' }),
    Object.entries(PAYMENT_LABEL).map(([k, v]) => h('option', { value: k, selected: k === filters.paymentMethod, text: v })),
  );

  mount(root,
    h('header', { class: 'screen-header' },
      h('div', null, h('p', { class: 'eyebrow', text: 'Movimentações' }), h('h1', { id: 't-extrato', text: 'Extrato' })),
      h('div', { class: 'screen-header__actions' },
        monthSwitch(filters.month, monthLabel(filters.month), (d) => { filters.month = addMonths(filters.month, d); filters.limit = PAGE; renderExtrato(root); }),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Exportar este filtro em CSV', title: 'Exportar CSV', onclick: () => exportCsv(st.rows, `troco-certo-${filters.month}.csv`) }, icon('download')),
      ),
    ),
    h('div', { class: 'statement-tools' },
      h('div', { class: 'input-search', role: 'search' }, h('label', { class: 'visually-hidden', for: 'busca', text: 'Buscar na descrição' }), icon('search'), search),
      h('div', { class: 'chips', role: 'toolbar', 'aria-label': 'Filtros' },
        chip('Receitas', filters.type === 'INCOME', toggle('type', 'INCOME'), 'arrow-down'),
        chip('Despesas', filters.type === 'EXPENSE', toggle('type', 'EXPENSE'), 'arrow-up'),
        chip('Pendentes', filters.status === 'PENDING', toggle('status', 'PENDING'), 'clock'),
        chip('Imprevistos', filters.unexpected, () => { filters.unexpected = !filters.unexpected; renderExtrato(root); }, 'alert'),
        catSelect,
        paySelect,
        hasFilters() && h('button', { type: 'button', class: 'chip chip--clear', onclick: () => { Object.assign(filters, { q: '', type: '', status: '', categoryId: '', unexpected: false, paymentMethod: '' }); renderExtrato(root); } }, icon('close'), 'Limpar'),
      ),
    ),
    summaryWrap,
    chartWrap,
    listWrap,
  );

  function renderList() {
    const res = statement(state.data, state.today, filters);
    const sm = res.summary;
    mount(summaryWrap, h('dl', { class: 'period-summary' },
      h('div', null, h('dt', { text: 'Entrou' }), h('dd', { class: 'money is-positive', text: formatCents(sm.income, { sign: true }) })),
      h('div', null, h('dt', { text: 'Saiu' }), h('dd', { class: 'money', text: formatCents(-sm.expense) })),
      h('div', null, h('dt', { text: 'Resultado' }), h('dd', { class: ['money', sm.result < 0 && 'is-negative'], text: formatCents(sm.result) })),
      h('div', null, h('dt', { text: 'A pagar' }), h('dd', { class: 'money text-2', text: formatCents(sm.pending) })),
    ));
    mount(chartWrap, dailyChart(res.rows));

    if (!res.groups.length) {
      mount(listWrap, h('div', { class: 'panel' }, emptyState({
        iconName: 'search',
        title: hasFilters() ? 'Nada encontrado com esses filtros' : `Nenhuma movimentação em ${monthLabel(filters.month).toLowerCase()}`,
        text: hasFilters() ? 'Tente outra busca ou limpe os filtros.' : 'Use o botão + para anotar.',
      })));
      return;
    }
    let shown = 0;
    const groups = [];
    for (const g of res.groups) {
      if (shown >= filters.limit) break;
      const items = g.items.slice(0, filters.limit - shown);
      shown += items.length;
      groups.push(h('div', { class: 'day-group' },
        h('div', { class: 'day-head' },
          h('h3', null, h('time', { datetime: g.date, text: formatDayLong(g.date, state.today) })),
          h('p', null, g.future ? 'Saldo previsto ' : 'Saldo do dia ', h('strong', { class: 'money', text: formatCents(g.balance) })),
        ),
        h('ul', { class: 'list-group' }, items.map((tx) => txRow(tx, { onOpen: openTransactionSheet, showDate: false }))),
      ));
    }
    mount(listWrap, groups,
      res.rows.length > shown
        ? h('button', { type: 'button', class: 'btn btn--secondary btn--block load-more', text: `Mostrar mais (${res.rows.length - shown})`, onclick: () => { filters.limit += PAGE; renderList(); } })
        : h('p', { class: 'list-end text-xs text-2', text: `${res.rows.length} ${res.rows.length === 1 ? 'movimentação' : 'movimentações'}` }),
    );
  }
  renderList();
}

function hasFilters() {
  return Boolean(filters.q || filters.type || filters.status || filters.categoryId || filters.unexpected || filters.paymentMethod);
}

/** Gráfico: entradas e saídas por dia do mês filtrado. */
function dailyChart(rows) {
  const n = daysInMonth(filters.month);
  const income = Array(n).fill(0);
  const expense = Array(n).fill(0);
  for (const t of rows) {
    if (t.status === 'CANCELED') continue;
    const i = Number(t.date.slice(8, 10)) - 1;
    if (t.type === 'INCOME') income[i] += t.amountCents;
    else expense[i] -= t.amountCents;
  }
  if (!income.some(Boolean) && !expense.some(Boolean)) return null;
  const labels = Array.from({ length: n }, (_, i) => i + 1);
  const maxExpense = Math.min(...expense);
  const worst = expense.indexOf(maxExpense);
  return h('details', { class: 'panel chart-panel chart-collapsible', open: true },
    h('summary', null,
      h('span', null, h('strong', { text: 'Dia a dia' }), h('span', { class: 'text-2 text-sm', text: maxExpense < 0 ? ` · dia mais caro: ${worst + 1} (${formatCents(-maxExpense)})` : '' })),
      icon('chev-down', 'icon--sm'),
    ),
    barChart({
      labels,
      series: [
        { label: 'Entradas', cls: 'b-income', values: income },
        { label: 'Saídas', cls: 'b-expense', values: expense },
      ],
      height: 150,
      label: `Entradas e saídas por dia em ${monthLabel(filters.month)}`,
      formatLabel: (d) => ([1, 8, 15, 22, n].includes(d) ? String(d) : ''),
      stacked: true,
    }),
    h('p', { class: 'chart-caption text-xs text-2', text: 'Para cima: entradas · para baixo: saídas (inclui pendentes). Valores em reais.' }),
  );
}
