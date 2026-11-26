// Peças visuais reaproveitadas pelas telas.

import { h, icon, s } from './dom.js';
import { formatBp, formatCents } from '../domain/money.js';
import { formatRelative } from '../domain/dates.js';
import { categoryById, state } from '../data/store.js';

export const PAYMENT_LABEL = { PIX: 'Pix', DEBIT: 'Débito', CREDIT: 'Crédito', CASH: 'Dinheiro', BOLETO: 'Boleto', TRANSFER: 'Transferência', OTHER: 'Outro' };
export const PAYMENT_ICON = { PIX: 'pix', DEBIT: 'card', CREDIT: 'card', CASH: 'cash', BOLETO: 'barcode', TRANSFER: 'swap', OTHER: 'more' };

const ICON_CLASS = {
  food: 'food', car: 'transport', home: 'home', receipt: 'bills', heart: 'health', book: 'edu',
  ticket: 'fun', ball: 'sport', coins: 'savings', briefcase: 'salary', laptop: 'freelance', grid: 'other',
};

export const CATEGORY_ICONS = ['food', 'car', 'home', 'receipt', 'heart', 'book', 'ticket', 'ball', 'coins', 'briefcase', 'laptop', 'grid', 'card', 'piggy', 'flag', 'target'];

/** Cor da categoria como valor CSS (para gráficos). */
export function categoryColor(cat) {
  if (cat?.color) return cat.color;
  return `var(--cat-${ICON_CLASS[cat?.icon] || 'other'})`;
}

export function catIcon(cat, extra) {
  const key = ICON_CLASS[cat?.icon] || 'other';
  const props = { class: ['cat-icon', `cat--${key}`, extra] };
  if (cat?.color) props.style = { '--cat': cat.color };
  return h('span', props, icon(cat?.icon || 'grid'));
}

export function badge(text, variant, iconName) {
  return h('span', { class: ['badge', variant && `badge--${variant}`] }, iconName && icon(iconName), text);
}

export const STATUS_BADGE = {
  OK: () => badge('OK', 'ok', 'check'),
  ATENCAO: () => badge('Atenção', 'warn', 'alert'),
  ESTOURADO: () => badge('Estourado', 'over', 'alert'),
  NONE: () => badge('Sem limite', null),
};

export function bar(bp, status, extra) {
  const cls = status === 'ESTOURADO' ? 'bar--over' : status === 'ATENCAO' ? 'bar--warn' : null;
  return h('div', { class: ['bar', cls, extra], 'aria-hidden': 'true' }, h('span', { style: { '--p': `${Math.min(Math.max(bp ?? 0, 0), 10000) / 100}%` } }));
}

export function ring(bp, { size, variant, label } = {}) {
  const p = Math.min(Math.max((bp ?? 0) / 100, 0), 100);
  return h('div', { class: ['ring', size && `ring--${size}`, variant && `ring--${variant}`], style: { '--p': String(p) } },
    s('svg', { viewBox: '0 0 36 36', 'aria-hidden': 'true' },
      s('circle', { class: 'ring__track', cx: 18, cy: 18, r: 15.5, pathLength: 100 }),
      s('circle', { class: 'ring__value', cx: 18, cy: 18, r: 15.5, pathLength: 100 }),
    ),
    h('span', { class: 'ring__label', text: label ?? formatBp(bp) }),
  );
}

export function money(cents, opts) {
  return h('span', { class: 'money', text: formatCents(cents, opts) });
}

export function amount(tx) {
  const signText = tx.type === 'INCOME' ? '+ ' : '− ';
  return h('span', {
    class: ['amount', 'money', tx.type === 'INCOME' && 'amount--income', tx.status !== 'POSTED' && 'amount--pending', tx.status === 'CANCELED' && 'amount--canceled'],
    text: signText + formatCents(tx.amountCents),
  });
}

/** Linha de movimentação: ícone, título, metadados e valor. */
export function txRow(tx, { onOpen, showDate = true, showCategory = true, action } = {}) {
  const cat = categoryById(tx.categoryId);
  const meta = [];
  if (tx.status === 'PENDING') meta.push(badge(tx.recurringRuleId ? 'Prevista' : 'Pendente', tx.recurringRuleId ? 'info' : 'pending', tx.recurringRuleId ? 'repeat' : 'clock'));
  if (tx.status === 'CANCELED') meta.push(badge('Cancelada', 'over'));
  if (tx.isUnexpected) meta.push(badge('Imprevisto', 'warn', 'alert'));
  if (showDate) meta.push(h('span', { text: formatRelative(tx.date, state.today) }));
  if (showCategory && cat) meta.push(h('span', { text: cat.name }));
  meta.push(h('span', { text: PAYMENT_LABEL[tx.paymentMethod] || 'Outro' }));

  const inner = [
    catIcon(cat),
    h('span', { class: 'list-item__main' },
      h('span', { class: 'list-item__title', text: tx.description }),
      h('span', { class: 'list-item__meta' }, meta),
    ),
    h('span', { class: 'list-item__end' }, amount(tx), action),
  ];
  if (!onOpen) return h('li', { class: 'list-item' }, inner);
  return h('li', null, h('button', { type: 'button', class: 'list-item', onclick: () => onOpen(tx) }, inner));
}

export function dateTile(iso) {
  return h('span', { class: 'date-tile', 'aria-hidden': 'true' }, h('b', { text: String(Number(iso.slice(8, 10))) }), monthAbbr(iso));
}

const ABBR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const monthAbbr = (iso) => ABBR[Number(iso.slice(5, 7)) - 1];

export function emptyState({ iconName = 'list', title, text, action }) {
  return h('div', { class: 'empty' },
    h('span', { class: 'empty__icon' }, icon(iconName, 'icon--lg')),
    h('p', { class: 'empty__title', text: title }),
    text && h('p', { class: 'empty__text', text }),
    action,
  );
}

export function sectionHead(title, link) {
  return h('div', { class: 'section-head' }, h('h2', { text: title }), link);
}

export function panelHead(title, sub, extra) {
  return h('div', { class: 'panel__head' }, h('div', null, h('h2', { text: title }), sub && h('p', { text: sub })), extra);
}

export function monthSwitch(month, label, onChange) {
  return h('nav', { class: 'month-switch', 'aria-label': 'Escolher mês' },
    h('button', { type: 'button', class: 'icon-btn icon-btn--sm', 'aria-label': 'Mês anterior', onclick: () => onChange(-1) }, icon('chev-left', 'icon--sm')),
    h('span', { class: 'month-switch__label', 'aria-live': 'polite', text: label }),
    h('button', { type: 'button', class: 'icon-btn icon-btn--sm', 'aria-label': 'Próximo mês', onclick: () => onChange(1) }, icon('chev-right', 'icon--sm')),
  );
}

export function skeletonList(n = 3) {
  return h('ul', { class: 'list-group', 'aria-hidden': 'true' },
    Array.from({ length: n }, () =>
      h('li', { class: 'list-item' },
        h('span', { class: 'skeleton skeleton--circle' }),
        h('span', { class: 'list-item__main' }, h('span', { class: 'skeleton skeleton--line', style: { width: '55%' } }), h('span', { class: 'skeleton skeleton--line skeleton--thin', style: { width: '35%' } })),
        h('span', { class: 'skeleton skeleton--line', style: { width: '72px' } }),
      )),
  );
}
