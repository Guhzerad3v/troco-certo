// Recorrentes e parcelas: assinaturas, contas fixas, mensalidades e compras parceladas.

import { h, icon, mount } from '../ui/dom.js';
import { formatCents } from '../domain/money.js';
import { addDays, formatBR, monthShort } from '../domain/dates.js';
import { nextOccurrence } from '../domain/recurrence.js';
import { cancelInstallmentPlan, categoryById, deleteRule, setRuleActive, state } from '../data/store.js';
import { PAYMENT_LABEL, catIcon, emptyState, panelHead } from '../ui/components.js';
import { confirmDialog, toast, toastError } from '../ui/feedback.js';
import { openTransactionSheet } from './sheet.js';

const KIND_TITLE = { SUBSCRIPTION: 'Assinaturas', FIXED_BILL: 'Contas fixas', TUITION: 'Mensalidades', OTHER: 'Outras recorrências' };
const FREQ = { WEEKLY: 'Semanal', MONTHLY: 'Mensal', YEARLY: 'Anual' };

export function renderRecorrentes(root) {
  const data = state.data;
  const today = state.today;
  const limit = addDays(today, 30);
  const upcoming = data.transactions
    .filter((t) => t.status === 'PENDING' && t.date <= limit)
    .sort((a, b) => a.date.localeCompare(b.date));
  const upcomingTotal = upcoming.reduce((s, t) => s + (t.type === 'EXPENSE' ? t.amountCents : 0), 0);

  const groups = {};
  for (const r of data.recurringRules) (groups[r.kind] ||= []).push(r);
  const plans = data.installmentPlans.slice().sort((a, b) => (a.canceledAt ? 1 : 0) - (b.canceledAt ? 1 : 0) || b.firstDueDate.localeCompare(a.firstDueDate));

  const empty = !data.recurringRules.length && !plans.length;

  mount(root,
    h('header', { class: 'screen-header' },
      h('div', null, h('p', { class: 'eyebrow', text: 'O que se repete' }), h('h1', { id: 't-recorrentes', text: 'Recorrentes e parcelas' })),
    ),
    h('div', { class: 'recurring-layout' },
      h('section', { class: 'panel upcoming', 'aria-labelledby': 't-30' },
        panelHead('Próximos 30 dias', upcoming.length ? `${formatCents(upcomingTotal)} em ${upcoming.length} ${upcoming.length === 1 ? 'vencimento' : 'vencimentos'}` : 'Nada vencendo'),
        upcoming.length
          ? h('ol', { class: 'timeline' }, upcoming.map((t) => h('li', null,
            h('time', { datetime: t.date }, h('b', { text: String(Number(t.date.slice(8, 10))) }), monthShort(t.date)),
            h('button', { type: 'button', class: 'timeline__name', text: t.description, onclick: () => openTransactionSheet(t) }),
            h('span', { class: ['money', t.type === 'INCOME' && 'is-positive', t.date < today && 'is-negative'], text: (t.type === 'INCOME' ? '+ ' : '') + formatCents(t.amountCents) }),
          )))
          : h('p', { class: 'text-sm text-2', text: 'Contas pendentes, assinaturas e parcelas dos próximos 30 dias aparecem aqui.' }),
      ),
      h('div', { class: 'recurring-lists' },
        empty && h('div', { class: 'panel' }, emptyState({
          iconName: 'repeat', title: 'Nada se repete ainda',
          text: 'Ao anotar uma movimentação, ligue "Repetir" (assinatura, aluguel, salário) ou "Parcelar" (compra no cartão).',
          action: h('button', { type: 'button', class: 'btn btn--primary btn--sm', onclick: () => openTransactionSheet() }, icon('plus', 'icon--sm'), 'Nova movimentação'),
        })),
        ['SUBSCRIPTION', 'FIXED_BILL', 'TUITION', 'OTHER'].filter((k) => groups[k]?.length).map((k) =>
          h('div', { class: 'list-group' },
            h('h2', { class: 'list-group__title', text: KIND_TITLE[k] }),
            h('ul', null, groups[k].map((r) => ruleRow(r, today))),
          )),
        plans.length > 0 && h('div', { class: 'list-group' },
          h('h2', { class: 'list-group__title', text: 'Compras parceladas' }),
          h('ul', null, plans.map((p) => planRow(p))),
        ),
        !empty && h('button', { type: 'button', class: 'btn btn--secondary btn--block', onclick: () => openTransactionSheet() }, icon('plus', 'icon--sm'), 'Nova recorrência ou parcela'),
      ),
    ),
  );
}

function ruleRow(r, today) {
  const cat = categoryById(r.categoryId);
  const next = r.active ? nextOccurrence(r, today) : null;
  const sw = h('input', {
    class: 'switch', id: `rec-${r.id}`, type: 'checkbox', role: 'switch', checked: r.active,
    onchange: async (e) => {
      try {
        await setRuleActive(r, e.target.checked);
        toast(e.target.checked ? 'Recorrência ativada.' : 'Recorrência pausada. Ocorrências futuras foram canceladas.');
      } catch (err) { e.target.checked = !e.target.checked; toastError(err); }
    },
  });
  const when = r.frequency === 'MONTHLY' ? `Mensal, dia ${r.dayOfMonth || Number(r.startDate.slice(8, 10))}` : FREQ[r.frequency];
  return h('li', { class: ['list-item', !r.active && 'is-paused'] },
    catIcon(cat),
    h('div', { class: 'list-item__main' },
      h('span', { class: 'list-item__title', text: r.description }),
      h('span', { class: 'list-item__meta' }, h('span', { text: when }), h('span', { text: PAYMENT_LABEL[r.paymentMethod] }), r.type === 'INCOME' && h('span', { text: 'Receita' })),
    ),
    h('div', { class: 'list-item__end' },
      h('span', { class: ['amount', 'money', r.type === 'INCOME' && 'amount--income'], text: formatCents(r.amountCents) }),
      h('span', { class: 'text-xs text-2', text: !r.active ? 'pausada' : next ? (next < today ? 'atrasada' : `próx. ${formatBR(next).slice(0, 5)}`) : 'encerrada' }),
    ),
    h('label', { class: 'visually-hidden', for: `rec-${r.id}`, text: `${r.description} ativa` }),
    sw,
    h('button', {
      type: 'button', class: 'icon-btn icon-btn--sm', 'aria-label': `Excluir ${r.description}`,
      onclick: () => confirmDialog({
        title: 'Excluir recorrência',
        text: `"${r.description}" deixa de se repetir. Ocorrências futuras são apagadas; as já pagas continuam no extrato.`,
        confirmLabel: 'Excluir',
        onConfirm: async () => { await deleteRule(r); toast('Recorrência excluída.'); },
      }),
    }, icon('trash', 'icon--sm')),
  );
}

function planRow(p) {
  const cat = categoryById(p.categoryId);
  const txs = state.data.transactions.filter((t) => t.installmentPlanId === p.id).sort((a, b) => a.installmentNumber - b.installmentNumber);
  const paid = txs.filter((t) => t.status === 'POSTED');
  const next = txs.find((t) => t.status === 'PENDING');
  const remaining = txs.filter((t) => t.status === 'PENDING').reduce((s, t) => s + t.amountCents, 0);
  const each = txs[txs.length - 1]?.amountCents ?? Math.floor(p.totalCents / p.installmentsCount);
  return h('li', { class: ['installment', p.canceledAt && 'is-paused'] },
    h('div', { class: 'installment__head' },
      catIcon(cat),
      h('div', { class: 'list-item__main' },
        h('span', { class: 'list-item__title', text: p.description }),
        h('span', { class: 'list-item__meta' }, h('span', { text: `${p.installmentsCount}× de ${formatCents(each)}` }), h('span', { text: PAYMENT_LABEL[p.paymentMethod] })),
      ),
      h('div', { class: 'list-item__end' },
        h('span', { class: 'amount money', text: formatCents(p.totalCents) }),
        h('span', { class: 'text-xs text-2', text: p.canceledAt ? 'cancelada' : next ? `próx. ${formatBR(next.date).slice(0, 5)}` : 'quitada' }),
      ),
    ),
    h('div', { class: 'installment__dots', role: 'img', 'aria-label': `${paid.length} de ${p.installmentsCount} parcelas pagas` },
      txs.map((t) => h('i', { class: t.status === 'POSTED' ? 'is-paid' : t === next ? 'is-next' : t.status === 'CANCELED' ? 'is-canceled' : null, title: `${t.installmentNumber}/${p.installmentsCount} · ${formatBR(t.date)} · ${formatCents(t.amountCents)}` }))),
    h('div', { class: 'installment__foot' },
      h('span', { class: 'text-sm text-2', text: `${paid.length} de ${p.installmentsCount} pagas${remaining ? ` · faltam ${formatCents(remaining)}` : ''}` }),
      !p.canceledAt && next && h('button', {
        type: 'button', class: 'btn btn--ghost btn--sm', text: 'Cancelar futuras',
        onclick: () => confirmDialog({
          title: 'Cancelar parcelas futuras',
          text: `As parcelas pendentes de "${p.description}" serão canceladas. As já pagas continuam.`,
          confirmLabel: 'Cancelar parcelas',
          onConfirm: async () => { await cancelInstallmentPlan(p); toast('Parcelas futuras canceladas.'); },
        }),
      }),
    ),
  );
}

