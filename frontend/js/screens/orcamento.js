// Orçamento: limite do mês e barras por categoria (status OK / Atenção / Estourado).

import { h, mount } from '../ui/dom.js';
import { budgetView } from '../domain/finance.js';
import { centsToInput, formatBp, formatCents, parseMoney } from '../domain/money.js';
import { addMonths, monthLabel, monthName } from '../domain/dates.js';
import { categoriesFor, categoryById, copyBudget, deleteBudget, saveBudget, state } from '../data/store.js';
import { STATUS_BADGE, bar, catIcon, emptyState, monthSwitch, ring } from '../ui/components.js';
import { barChart, dataTable, legend } from '../ui/charts.js';
import { confirmDialog, field, moneyInput, openDialog, toast, toastError } from '../ui/feedback.js';

let month = null;

export function renderOrcamento(root) {
  month ||= state.month;
  const v = budgetView(state.data, month);
  const prev = addMonths(month, -1);
  const prevHas = state.data.budgets.some((b) => b.month === `${prev}-01`);

  const rerender = () => renderOrcamento(root);

  const header = h('header', { class: 'screen-header' },
    h('div', null, h('p', { class: 'eyebrow', text: 'Planejamento' }), h('h1', { id: 't-orcamento', text: 'Orçamento' })),
    monthSwitch(month, monthLabel(month), (d) => { month = addMonths(month, d); rerender(); }),
  );

  if (!v.budget) {
    mount(root, header, h('div', { class: 'panel' }, emptyState({
      iconName: 'pie',
      title: `Sem orçamento para ${monthName(month)}`,
      text: 'Defina quanto quer gastar no mês e, se quiser, por categoria. O "Livre pra gastar" passa a respeitar esse limite.',
      action: h('div', { class: 'empty__actions' },
        h('button', { type: 'button', class: 'btn btn--primary btn--sm', text: 'Criar orçamento', onclick: () => editBudget(v) }),
        prevHas && h('button', {
          type: 'button', class: 'btn btn--secondary btn--sm', text: `Copiar de ${monthName(prev)}`,
          onclick: async () => { try { await copyBudget(prev, month); toast('Orçamento copiado.'); } catch (e) { toastError(e); } },
        }),
      ),
    })), v.used ? usageWithoutBudget(v) : null);
    return;
  }

  const variant = v.status === 'ESTOURADO' ? 'over' : v.status === 'ATENCAO' ? 'warn' : null;
  mount(root, header,
    h('div', { class: 'budget-layout' },
      h('article', { class: 'panel budget-total' },
        v.total != null ? ring(v.bp, { size: 'lg', variant }) : ring(0, { size: 'lg', label: '—' }),
        h('div', { class: 'budget-total__info' },
          STATUS_BADGE[v.status](),
          v.total != null
            ? h('p', { class: 'budget-total__value' }, h('span', { class: 'money', text: formatCents(Math.abs(v.remaining)) }), v.remaining < 0 ? ' acima do limite' : ' restantes')
            : h('p', { class: 'budget-total__value', text: 'Sem limite geral' }),
          h('p', { class: 'text-2 text-sm' }, `${formatCents(v.used)} usados`, v.total != null ? ` de ${formatCents(v.total)}` : '', '. Conta o que já foi pago e o que ainda vai vencer no mês.'),
          h('div', { class: 'budget-total__actions' },
            h('button', { type: 'button', class: 'btn btn--secondary btn--sm', text: 'Editar limites', onclick: () => editBudget(v) }),
            prevHas && h('button', {
              type: 'button', class: 'btn btn--ghost btn--sm', text: `Copiar de ${monthName(prev)}`,
              onclick: () => confirmDialog({
                title: 'Copiar orçamento', text: `Os limites de ${monthName(month)} serão trocados pelos de ${monthName(prev)}.`, confirmLabel: 'Copiar', danger: false,
                onConfirm: async () => { await copyBudget(prev, month); toast('Orçamento copiado.'); },
              }),
            }),
            h('button', {
              type: 'button', class: 'btn btn--ghost btn--sm btn--danger-text', text: 'Remover',
              onclick: () => confirmDialog({
                title: 'Remover orçamento', text: `O orçamento de ${monthName(month)} será apagado. Suas movimentações continuam.`, confirmLabel: 'Remover',
                onConfirm: async () => { await deleteBudget(month); toast('Orçamento removido.'); },
              }),
            }),
          ),
        ),
      ),
      h('section', { class: 'budget-cats', 'aria-labelledby': 't-por-cat' },
        h('div', { class: 'section-head' }, h('h2', { id: 't-por-cat', text: 'Por categoria' }), h('span', { class: 'text-xs text-2', text: 'Maior uso primeiro' })),
        v.items.length
          ? h('ul', { class: 'list-group list-group--plain' }, v.items.map(budgetRow))
          : h('div', { class: 'panel' }, emptyState({ iconName: 'grid', title: 'Nenhum limite por categoria', text: 'Edite os limites para acompanhar cada categoria.' })),
        v.unplanned.length > 0 && h('div', { class: 'list-group list-group--plain unplanned' },
          h('h3', { class: 'list-group__title', text: 'Gastos sem limite definido' }),
          h('ul', null, v.unplanned.map((u) => {
            const cat = categoryById(u.categoryId);
            return h('li', { class: 'list-item' }, catIcon(cat), h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: cat?.name || '—' })), h('span', { class: 'amount money', text: formatCents(u.used) }));
          })),
        ),
        v.items.length > 0 && limitChart(v),
        h('p', { class: 'legend-note text-xs text-2', text: 'OK abaixo de 80% · Atenção de 80% a 99% · Estourado a partir de 100%' }),
      ),
    ),
  );
}

function budgetRow(item) {
  const cat = categoryById(item.categoryId);
  const over = item.remaining < 0;
  return h('li', { class: 'budget-row' },
    catIcon(cat),
    h('div', { class: 'budget-row__main' },
      h('div', { class: 'budget-row__top' }, h('span', { class: 'budget-row__name', text: cat?.name || '—' }), STATUS_BADGE[item.status]()),
      bar(item.bp, item.status),
      h('div', { class: 'budget-row__nums' },
        h('span', null, h('span', { class: 'money', text: formatCents(item.used) }), ' de ', h('span', { class: 'money', text: formatCents(item.limitCents) })),
        h('span', { class: over ? 'is-negative' : null, text: `${formatBp(item.bp)} · ${over ? 'passou' : 'restam'} ${formatCents(Math.abs(item.remaining))}` }),
      ),
    ),
  );
}

/** Gráfico: limite × usado por categoria. */
function limitChart(v) {
  const items = v.items.slice(0, 6);
  const labels = items.map((i) => categoryById(i.categoryId)?.name || '—');
  const short = (n) => (n.length > 9 ? n.slice(0, 8) + '…' : n);
  return h('div', { class: 'panel chart-panel' },
    h('div', { class: 'chart-panel__head' },
      h('div', null, h('h3', { class: 'chart-title', text: 'Limite × usado' }), h('p', { class: 'text-sm text-2', text: 'As categorias com maior uso' })),
      legend([{ label: 'Limite', color: 'var(--surface-3)' }, { label: 'Usado', color: 'var(--chart-expense)' }]),
    ),
    barChart({
      labels,
      formatLabel: short,
      series: [
        { label: 'Limite', cls: 'b-limit', values: items.map((i) => i.limitCents) },
        { label: 'Usado', cls: 'b-expense', values: items.map((i) => i.used) },
      ],
      height: 180,
      label: 'Limite e valor usado por categoria',
    }),
    dataTable({
      caption: `Limite e uso por categoria em ${monthLabel(v.month)}`,
      columns: ['Categoria', 'Limite', 'Usado', '%'],
      rows: items.map((i, k) => [labels[k], formatCents(i.limitCents), formatCents(i.used), formatBp(i.bp)]),
    }),
  );
}

function usageWithoutBudget(v) {
  return h('section', { class: 'section' },
    h('div', { class: 'section-head' }, h('h2', { text: 'Gastos do mês' }), h('span', { class: 'money text-2', text: formatCents(v.used) })),
    h('ul', { class: 'list-group' }, v.unplanned.map((u) => {
      const cat = categoryById(u.categoryId);
      return h('li', { class: 'list-item' }, catIcon(cat), h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: cat?.name || '—' })), h('span', { class: 'amount money', text: formatCents(u.used) }));
    })),
  );
}

function editBudget(v) {
  const cats = categoriesFor('EXPENSE');
  const current = new Map((v.items || []).map((i) => [i.categoryId, i.limitCents]));
  const total = moneyInput('orc-total', v.total != null ? centsToInput(v.total) : '');
  const rows = cats.map((c) => {
    const inputId = `orc-${c.id}`;
    const used = v.unplanned.find((u) => u.categoryId === c.id)?.used ?? v.items.find((i) => i.categoryId === c.id)?.used ?? 0;
    return h('div', { class: 'limit-row' },
      catIcon(c),
      h('label', { class: 'limit-row__name', for: inputId }, c.name, used ? h('small', { text: `usado: ${formatCents(used)}` }) : null),
      h('div', { class: 'input-affix input-affix--compact' },
        h('span', { class: 'input-affix__prefix', 'aria-hidden': 'true', text: 'R$' }),
        h('input', { class: 'input', id: inputId, type: 'text', inputmode: 'decimal', placeholder: 'Sem limite', value: current.has(c.id) ? centsToInput(current.get(c.id)) : '', dataset: { cat: c.id } }),
      ),
    );
  });
  openDialog({
    title: `Orçamento de ${monthName(v.month)}`,
    submitLabel: 'Salvar orçamento',
    body: h('div', { class: 'dialog-stack' },
      field({ id: 'orc-total', label: 'Limite geral do mês', hint: 'Quanto você quer gastar no total. Deixe vazio para não ter limite geral.', input: total }),
      h('div', { class: 'field' }, h('span', { class: 'field__label', text: 'Limites por categoria' }), h('p', { class: 'field__hint', text: 'Opcional. Deixe vazio as categorias que não quer acompanhar.' }), h('div', { class: 'limit-list' }, rows)),
    ),
    onSubmit: async (form) => {
      const totalRaw = form.querySelector('#orc-total').value.trim();
      const totalCents = totalRaw ? parseMoney(totalRaw) : null;
      if (totalRaw && !(totalCents >= 0)) throw new Error('Limite geral inválido. Use números, por exemplo 2.000,00.');
      const items = [];
      for (const input of form.querySelectorAll('input[data-cat]')) {
        const raw = input.value.trim();
        if (!raw) continue;
        const cents = parseMoney(raw);
        if (!(cents >= 0)) throw new Error(`Limite inválido em ${categoryById(input.dataset.cat)?.name}.`);
        items.push({ categoryId: input.dataset.cat, limitCents: cents });
      }
      if (totalCents == null && !items.length) throw new Error('Defina o limite geral ou pelo menos uma categoria.');
      await saveBudget(v.month, totalCents, items);
      toast('Orçamento salvo.');
    },
  });
}
