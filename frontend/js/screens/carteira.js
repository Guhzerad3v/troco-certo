// Carteira: "Livre pra gastar", pilha de cartões, gráficos do mês e listas.

import { h, icon, mount } from '../ui/dom.js';
import { budgetView, byCategory, dailyCumulative, dashboard } from '../domain/finance.js';
import { formatBp, formatCents } from '../domain/money.js';
import { daysInMonth, formatBR, formatDayLong, monthName } from '../domain/dates.js';
import { categoryById, settleTransaction, state } from '../data/store.js';
import { amount, badge, bar, categoryColor, dateTile, emptyState, ring, sectionHead, txRow } from '../ui/components.js';
import { donutChart, legend, lineChart } from '../ui/charts.js';
import { openTransactionSheet } from './sheet.js';
import { openGoalMovement } from './metas.js';
import { toast, toastError } from '../ui/feedback.js';

const GOAL_CARD = ['card--violeta', 'card--teal', 'card--coral', 'card--orcamento', 'card--livre'];

export function goalCardClass(goal, index) {
  const valid = ['violeta', 'teal', 'coral', 'orcamento', 'livre', 'saldo'];
  if (goal.color && valid.includes(goal.color)) return `card--${goal.color}`;
  return GOAL_CARD[index % GOAL_CARD.length];
}

export function renderCarteira(root) {
  const data = state.data;
  const d = dashboard(data, state.today);
  const sp = d.spendable;
  const name = (data.profile.name || '').split(' ')[0];

  mount(root,
    h('header', { class: 'screen-header' },
      h('div', null,
        h('p', { class: 'eyebrow' }, h('time', { datetime: state.today, text: formatDayLong(state.today, state.today).replace(/^Hoje, /, '') })),
        h('h1', { id: 't-carteira', text: name ? `Olá, ${name}` : 'Carteira' }),
      ),
      h('div', { class: 'screen-header__actions' }, h('a', { class: 'avatar', href: '#ajustes', 'aria-label': 'Seu perfil e ajustes', text: initials(data.profile.name) })),
    ),
    h('div', { class: 'wallet-layout' },
      h('div', { class: 'wallet-layout__cards' },
        heroCard(sp),
        breakdown(sp),
        cardStack(d, data),
      ),
      h('div', { class: 'wallet-layout__lists' },
        numbers(d),
        spendingChart(d),
        categoryDonut(d),
        upcoming(d),
        latest(d),
      ),
    ),
  );
}

function initials(name) {
  const parts = (name || 'Você').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || 'TC';
}

function heroCard(sp) {
  const limited = sp.limitadoPor === 'ORCAMENTO';
  return h('article', { class: 'wallet-card card--livre hero-card', 'aria-labelledby': 'livre-label' },
    h('div', { class: 'hero-card__top' },
      h('span', { class: 'card-label', id: 'livre-label', text: 'Livre pra gastar' }),
      h('span', { class: 'card-badge' }, icon(limited ? 'pie' : 'wallet', 'icon--sm'), limited ? 'Limitado pelo orçamento' : 'Limitado pelo saldo'),
    ),
    h('p', { class: 'card-value card-value--xl money', text: formatCents(sp.livreParaGastar) }),
    h('div', { class: 'hero-card__foot' },
      h('span', null, h('strong', { text: formatCents(sp.porDia) }), ' por dia'),
      h('span', { text: sp.diasRestantes === 1 ? 'Último dia do mês' : `${sp.diasRestantes} dias até o fim do mês` }),
    ),
  );
}

function breakdown(sp) {
  const row = (op, label, value, cls) =>
    h('div', { class: cls }, h('span', { class: 'op', 'aria-hidden': 'true', text: op }), h('dt', { text: label }), h('dd', { class: 'money', text: formatCents(value) }));
  const rows = [
    row('', 'Saldo total', sp.saldoTotal),
    row('−', 'Guardado em metas', sp.reservado),
    row('=', 'Disponível', sp.disponivel, 'is-subtotal'),
    row('−', `Compromissos até ${formatBR(sp.fimDoPeriodo).slice(0, 5)}`, sp.compromissos),
    row('=', 'Dinheiro livre', sp.dinheiroLivre, 'is-subtotal'),
  ];
  if (sp.orcamentoRestante != null) rows.push(row('', 'Restante do orçamento', sp.orcamentoRestante));
  rows.push(row('→', sp.orcamentoRestante != null ? 'Livre pra gastar (o menor)' : 'Livre pra gastar', sp.livreParaGastar, 'is-result'));
  const note = sp.commitments.length
    ? `Compromissos: ${sp.commitments.slice(0, 4).map((t) => t.description).join(', ')}${sp.commitments.length > 4 ? '…' : ''}. Receitas ainda não recebidas não entram na conta.`
    : 'Nenhuma conta pendente até o fim do mês. Receitas ainda não recebidas não entram na conta.';
  return h('details', { class: 'breakdown' },
    h('summary', null, 'Como chegamos nesse número', icon('chev-down', 'icon--sm')),
    h('dl', { class: 'formula' }, rows),
    h('p', { class: 'formula-note', text: note }),
  );
}

function cardStack(d, data) {
  const s = d.summary;
  const cards = [];
  cards.push(h('details', { class: 'wallet-card stack-card card--saldo', name: 'pilha' },
    h('summary', null, h('span', { class: 'card-label', text: 'Saldo total' }), h('span', { class: 'card-value money', text: formatCents(d.spendable.saldoTotal) }), icon('chev-down', 'stack-card__chev')),
    h('div', { class: 'card-body' },
      h('dl', { class: 'card-rows' },
        h('div', null, h('dt', { text: 'Receitas recebidas no mês' }), h('dd', { class: 'money', text: formatCents(s.incomePosted, { sign: true }) })),
        h('div', null, h('dt', { text: 'Despesas pagas no mês' }), h('dd', { class: 'money', text: formatCents(-s.expensePosted) })),
        h('div', null, h('dt', { text: 'Guardado em metas' }), h('dd', { class: 'money', text: formatCents(d.spendable.reservado) })),
        h('div', { class: 'is-total' }, h('dt', { text: 'Disponível' }), h('dd', { class: 'money', text: formatCents(d.spendable.disponivel) })),
      ),
      h('div', { class: 'card-actions' }, h('a', { class: 'btn btn--on-card btn--sm', href: '#extrato', text: 'Ver extrato' })),
    ),
  ));

  const b = d.budget;
  cards.push(h('details', { class: 'wallet-card stack-card card--orcamento', name: 'pilha' },
    h('summary', null,
      h('span', { class: 'card-label', text: `Orçamento de ${monthName(d.month)}` }),
      h('span', { class: 'card-value', text: b.total == null ? 'Sem limite' : `${formatBp(b.bp)} usado` }),
      icon('chev-down', 'stack-card__chev')),
    h('div', { class: 'card-body' },
      b.total == null
        ? h('p', { class: 'text-sm on-card-muted', text: 'Defina um limite para o mês e o "Livre pra gastar" passa a respeitar ele.' })
        : h('div', { class: 'budget-mini' },
          ring(b.bp, { variant: 'on-card' }),
          h('dl', { class: 'card-rows' },
            h('div', null, h('dt', { text: 'Usado' }), h('dd', { class: 'money', text: formatCents(b.used) })),
            h('div', null, h('dt', { text: 'Limite' }), h('dd', { class: 'money', text: formatCents(b.total) })),
            h('div', { class: 'is-total' }, h('dt', { text: b.remaining < 0 ? 'Passou' : 'Restam' }), h('dd', { class: 'money', text: formatCents(Math.abs(b.remaining)) })),
          )),
      h('div', { class: 'card-actions' },
        b.total != null && h('span', { class: 'card-badge' }, icon(b.status === 'OK' ? 'check' : 'alert', 'icon--sm'), { OK: 'OK', ATENCAO: 'Atenção', ESTOURADO: 'Estourado' }[b.status]),
        h('a', { class: 'btn btn--on-card btn--sm', href: '#orcamento', text: b.total == null ? 'Criar orçamento' : 'Ver orçamento' }),
      ),
    ),
  ));

  d.goals.forEach((g, i) => {
    cards.push(h('details', { class: ['wallet-card', 'stack-card', goalCardClass(g, i)], name: 'pilha', open: i === d.goals.length - 1 },
      h('summary', null,
        h('span', { class: 'card-label', text: `Meta · ${g.name}` }),
        h('span', { class: 'card-value' }, h('span', { class: 'money', text: formatCents(g.saved).replace(/,00$/, '') }), ' ', h('small', { text: `de ${formatCents(g.targetCents).replace(/,00$/, '')}` })),
        icon('chev-down', 'stack-card__chev')),
      h('div', { class: 'card-body' },
        h('div', { class: 'goal-progress' },
          bar(g.bp, null, 'bar--on-card bar--lg'),
          h('div', { class: 'goal-progress__legend' }, h('span', { text: `${formatBp(g.rawBp ?? 0)} guardado` }), h('span', { text: g.deadline ? `até ${formatBR(g.deadline).slice(3)}` : 'sem prazo' })),
        ),
        h('div', { class: 'card-actions' },
          h('button', { type: 'button', class: 'btn btn--on-card-solid btn--sm', text: 'Guardar', onclick: () => openGoalMovement(g, 'DEPOSIT') }),
          h('button', { type: 'button', class: 'btn btn--on-card btn--sm', text: 'Resgatar', disabled: g.saved <= 0, onclick: () => openGoalMovement(g, 'WITHDRAW') }),
        ),
      ),
    ));
  });

  if (!d.goals.length) {
    cards.push(h('a', { class: 'wallet-card stack-card stack-card--add', href: '#metas' },
      h('span', { class: 'stack-card__add' }, icon('plus'), 'Criar uma meta')));
  }
  return h('div', { class: 'card-stack', role: 'group', 'aria-label': 'Seus cartões' }, cards);
}

function numbers(d) {
  const s = d.summary;
  const stat = (iconName, iconCls, label, value, note) =>
    h('div', { class: 'stat' },
      h('span', { class: 'stat__label' }, icon(iconName, iconCls), label),
      h('span', { class: 'stat__value money', text: formatCents(value) }),
      h('span', { class: 'stat__note', text: note }));
  return h('section', { class: 'section section--first', 'aria-labelledby': 't-mes' },
    h('div', { class: 'section-head' }, h('h2', { id: 't-mes', text: `${capitalize(monthName(d.month))} em números` })),
    h('div', { class: 'stat-grid' },
      stat('arrow-down', 'is-positive', 'Entrou', s.incomePosted, s.incomePending ? `+ ${formatCents(s.incomePending)} a receber` : 'Nada pendente'),
      stat('arrow-up', null, 'Saiu', s.expensePosted, s.expensePending ? `+ ${formatCents(s.expensePending)} a pagar` : 'Nada a pagar'),
      stat('alert', 'is-warning', 'Imprevistos', s.unexpectedCents, s.unexpectedCount === 1 ? '1 no mês' : `${s.unexpectedCount} no mês`),
      stat('piggy', 'is-positive', 'Economia', s.savings, 'Receitas − despesas pagas'),
    ),
  );
}

/** Gráfico: gasto acumulado no mês × ritmo do orçamento. */
function spendingChart(d) {
  const data = state.data;
  const month = d.month;
  const n = daysInMonth(month);
  const cumulative = dailyCumulative(data, month, state.today);
  const b = budgetView(data, month);
  const labels = Array.from({ length: n }, (_, i) => i + 1);
  const series = [{ label: 'Gasto acumulado', cls: 'line--spend', values: cumulative, area: true, endDot: true }];
  if (b.total != null) {
    series.push({ label: 'Ritmo do orçamento', cls: 'line--pace', dashed: true, values: labels.map((day) => Math.round((b.total * day) / n)) });
  }
  const todayIdx = Number(state.today.slice(8, 10)) - 1;
  const spent = cumulative[todayIdx] ?? 0;
  const pace = b.total != null ? Math.round((b.total * (todayIdx + 1)) / n) : null;
  let note = 'Despesas já pagas, somadas dia a dia.';
  if (pace != null) {
    note = spent <= pace
      ? `Você está ${formatCents(pace - spent)} abaixo do ritmo do orçamento.`
      : `Você está ${formatCents(spent - pace)} acima do ritmo do orçamento.`;
  }
  const ticks = [0, 7, 14, 21, n - 1].filter((v, i, arr) => v < n && arr.indexOf(v) === i);
  return h('section', { class: 'section', 'aria-labelledby': 't-ritmo' },
    sectionHead('Ritmo de gastos', h('a', { class: 'link', href: '#relatorios', text: 'Relatórios' })),
    h('div', { class: 'panel chart-panel' },
      h('div', { class: 'chart-panel__head' },
        h('div', null,
          h('p', { class: 'chart-kpi money', id: 't-ritmo', text: formatCents(spent) }),
          h('p', { class: 'text-sm text-2', text: note }),
        ),
        legend([{ label: 'Gasto', color: 'var(--chart-expense)' }, ...(b.total != null ? [{ label: 'Ritmo ideal', color: 'var(--text-2)' }] : [])]),
      ),
      lineChart({
        labels, series, height: 170, xTicks: ticks, marker: todayIdx,
        formatLabel: (day) => String(day),
        label: `Gasto acumulado em ${monthName(month)}`,
        desc: note,
      }),
    ),
  );
}

/** Gráfico: para onde foi o dinheiro neste mês (rosca). */
function categoryDonut(d) {
  const data = state.data;
  const bc = byCategory(data, d.month, 'EXPENSE', { includePending: true });
  if (!bc.total) {
    return h('section', { class: 'section' },
      sectionHead('Por categoria'),
      h('div', { class: 'panel' }, emptyState({ iconName: 'pie', title: 'Nenhuma despesa neste mês', text: 'Quando você anotar um gasto, ele aparece aqui dividido por categoria.' })));
  }
  const top = bc.items.slice(0, 5);
  const rest = bc.items.slice(5).reduce((s, i) => s + i.value, 0);
  const items = top.map((i) => {
    const cat = categoryById(i.categoryId);
    return { label: cat?.name || 'Sem categoria', value: i.value, color: categoryColor(cat), cat };
  });
  if (rest > 0) items.push({ label: 'Demais', value: rest, color: 'var(--surface-3)' });
  return h('section', { class: 'section', 'aria-labelledby': 't-cat' },
    sectionHead('Por categoria', h('span', { class: 'text-xs text-2', text: 'Pagas e a pagar' })),
    h('div', { class: 'panel donut-panel' },
      donutChart({ items, total: bc.total, centerTop: 'Total', centerBottom: formatCents(bc.total).replace(/,\d\d$/, ''), label: `Despesas de ${monthName(d.month)} por categoria` }),
      h('ul', { class: 'donut-legend', id: 't-cat' },
        items.map((it) => h('li', null,
          h('i', { style: { '--c': it.color } }),
          h('span', { class: 'donut-legend__name', text: it.label }),
          h('span', { class: 'donut-legend__value money', text: formatCents(it.value) }),
          h('span', { class: 'donut-legend__pct', text: `${Math.round((it.value / bc.total) * 100)}%` }),
        ))),
    ),
  );
}

function upcoming(d) {
  const content = d.upcoming.length
    ? h('ul', { class: 'list-group' }, d.upcoming.map((t) => {
      const cat = categoryById(t.categoryId);
      const overdue = t.date < state.today;
      return h('li', { class: 'list-item' },
        dateTile(t.date),
        h('button', { type: 'button', class: 'list-item__main list-item__main--btn', onclick: () => openTransactionSheet(t) },
          h('span', { class: 'list-item__title', text: t.description }),
          h('span', { class: 'list-item__meta' },
            overdue && badge('Atrasada', 'over', 'alert'),
            t.recurringRuleId && badge('Recorrente', 'info', 'repeat'),
            t.installmentPlanId && badge('Parcela', null, 'card'),
            cat && h('span', { text: cat.name }),
          ),
        ),
        h('div', { class: 'list-item__end' },
          amount(t),
          h('button', {
            type: 'button', class: 'btn btn--ghost btn--sm btn--tight', text: t.type === 'INCOME' ? 'Recebi' : 'Paguei',
            onclick: async () => {
              try {
                await settleTransaction(t.id, t.date > state.today ? state.today : null);
                toast(t.type === 'INCOME' ? 'Marcado como recebido.' : 'Marcado como pago.');
              } catch (e) { toastError(e); }
            },
          }),
        ),
      );
    }))
    : h('div', { class: 'panel' }, emptyState({ iconName: 'calendar', title: 'Nada vencendo nos próximos 30 dias', text: 'Contas pendentes, assinaturas e parcelas aparecem aqui.' }));
  return h('section', { class: 'section', 'aria-labelledby': 't-proximos' },
    h('div', { class: 'section-head' }, h('h2', { id: 't-proximos', text: 'Próximos vencimentos' }), h('a', { class: 'link', href: '#recorrentes', text: 'Ver todos' })),
    content,
  );
}

function latest(d) {
  return h('section', { class: 'section', 'aria-labelledby': 't-ultimas' },
    h('div', { class: 'section-head' }, h('h2', { id: 't-ultimas', text: 'Últimas movimentações' }), h('a', { class: 'link', href: '#extrato', text: 'Extrato' })),
    d.latest.length
      ? h('ul', { class: 'list-group' }, d.latest.map((t) => txRow(t, { onOpen: openTransactionSheet, showCategory: false })))
      : h('div', { class: 'panel' }, emptyState({
        iconName: 'wallet', title: 'Comece anotando um gasto',
        text: 'Gastou. Anotou. Pronto. Toque em + para registrar a primeira movimentação.',
        action: h('button', { type: 'button', class: 'btn btn--primary btn--sm', onclick: () => openTransactionSheet() }, icon('plus', 'icon--sm'), 'Nova movimentação'),
      })),
  );
}

function capitalize(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

