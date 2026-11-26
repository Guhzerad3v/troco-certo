// Metas: cartões estilo passe, guardar/resgatar, histórico e gráfico de evolução.

import { h, icon, mount } from '../ui/dom.js';
import { goalView } from '../domain/finance.js';
import { formatBp, formatCents, parseMoney } from '../domain/money.js';
import { formatBR, formatShort } from '../domain/dates.js';
import { addGoalMovement, createGoal, deleteGoal, state, updateGoal } from '../data/store.js';
import { bar, emptyState } from '../ui/components.js';
import { sparkline } from '../ui/charts.js';
import { confirmDialog, field, moneyInput, openDialog, toast, toastError } from '../ui/feedback.js';
import { goalCardClass } from './carteira.js';

const COLORS = [['violeta', 'Violeta'], ['teal', 'Petróleo'], ['coral', 'Coral'], ['orcamento', 'Âmbar'], ['livre', 'Verde'], ['saldo', 'Grafite']];
const ICONS = [['laptop', 'Notebook'], ['flag', 'Bandeira'], ['piggy', 'Cofrinho'], ['home', 'Casa'], ['car', 'Carro'], ['book', 'Estudo'], ['ticket', 'Viagem/lazer'], ['heart', 'Saúde']];

export function renderMetas(root) {
  const data = state.data;
  const goals = data.goals.filter((g) => !g.archivedAt).map((g) => goalView(data, g));
  const archived = data.goals.filter((g) => g.archivedAt).map((g) => goalView(data, g));
  const reserved = goals.reduce((s, g) => s + g.saved, 0);

  mount(root,
    h('header', { class: 'screen-header' },
      h('div', null, h('p', { class: 'eyebrow', text: 'Guardar dinheiro' }), h('h1', { id: 't-metas', text: 'Metas' })),
      h('div', { class: 'screen-header__actions' }, h('button', { type: 'button', class: 'btn btn--secondary btn--sm', onclick: () => editGoal() }, icon('plus', 'icon--sm'), 'Nova meta')),
    ),
    h('div', { class: 'callout callout--brand' },
      icon('piggy'),
      h('p', null, h('strong', { class: 'money', text: formatCents(reserved) }), ' guardados no total. Guardar não é gastar: o valor sai do “disponível”, mas continua no seu saldo.'),
    ),
    h('div', { class: 'goals' },
      goals.map((g, i) => goalCard(g, i)),
      h('button', { type: 'button', class: 'goal-new', onclick: () => editGoal() },
        h('span', { class: 'goal-new__icon' }, icon('plus', 'icon--lg')),
        h('span', { class: 'goal-new__title', text: 'Criar meta' }),
        h('span', { class: 'text-sm text-2', text: 'Viagem, curso, reserva de emergência…' }),
      ),
    ),
    archived.length > 0 && h('details', { class: 'archived' },
      h('summary', { text: `Metas arquivadas (${archived.length})` }),
      h('ul', { class: 'list-group' }, archived.map((g) => h('li', { class: 'list-item' },
        h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: g.name }), h('span', { class: 'list-item__meta' }, h('span', { text: `${formatCents(g.saved)} de ${formatCents(g.targetCents)}` }))),
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Reativar', onclick: () => updateGoal(g.id, { archivedAt: null }).catch(toastError) }),
      ))),
    ),
  );
}

/** Saldo acumulado da meta após cada movimento (para o mini gráfico). */
function history(g) {
  const asc = [...g.movements].reverse();
  let acc = 0;
  return [0, ...asc.map((m) => (acc += m.kind === 'DEPOSIT' ? m.amountCents : -m.amountCents))];
}

function goalCard(g, i) {
  const done = g.saved >= g.targetCents;
  const values = history(g);
  return h('article', { class: 'goal' },
    h('div', { class: ['wallet-card', 'pass', goalCardClass(g, i)] },
      h('div', { class: 'pass__top' },
        h('div', null, h('span', { class: 'card-label', text: done ? 'Meta alcançada' : 'Meta' }), h('h2', { class: 'pass__name', text: g.name })),
        h('span', { class: 'pass__icon' }, icon(g.icon || 'target')),
      ),
      h('div', { class: 'pass__value' },
        h('span', { class: 'card-value money', text: formatCents(g.saved) }),
        h('span', { class: 'pass__target', text: `de ${formatCents(g.targetCents)}` }),
        values.length > 2 && sparkline(values),
      ),
      h('div', { class: 'pass__tear', 'aria-hidden': 'true' }),
      h('div', { class: 'pass__foot' },
        bar(g.bp, null, 'bar--on-card'),
        h('dl', { class: 'pass__meta' },
          h('div', null, h('dt', { text: 'Progresso' }), h('dd', { text: formatBp(g.rawBp ?? 0) })),
          h('div', null, h('dt', { text: 'Faltam' }), h('dd', { class: 'money', text: formatCents(g.remaining) })),
          h('div', null, h('dt', { text: 'Prazo' }), h('dd', { text: g.deadline ? formatBR(g.deadline).slice(3) : 'Sem prazo' })),
        ),
      ),
    ),
    h('div', { class: 'goal__actions' },
      h('button', { type: 'button', class: 'btn btn--primary', onclick: () => openGoalMovement(g, 'DEPOSIT') }, icon('arrow-down', 'icon--sm'), 'Guardar'),
      h('button', { type: 'button', class: 'btn btn--secondary', disabled: g.saved <= 0, onclick: () => openGoalMovement(g, 'WITHDRAW') }, icon('arrow-up', 'icon--sm'), 'Resgatar'),
    ),
    h('details', { class: 'goal__history' },
      h('summary', null, 'Histórico ', h('span', { class: 'text-2', text: `· ${g.movements.length} ${g.movements.length === 1 ? 'movimento' : 'movimentos'}` }), icon('chev-down', 'icon--sm')),
      g.movements.length
        ? h('ul', { class: 'list-group list-group--plain' }, g.movements.map((m) => h('li', { class: 'list-item' },
          h('span', { class: 'list-item__main' },
            h('span', { class: 'list-item__title', text: m.kind === 'DEPOSIT' ? 'Guardou' : 'Resgatou' }),
            h('span', { class: 'list-item__meta' }, h('span', { text: formatShort(m.date) }), m.note && h('span', { text: m.note })),
          ),
          h('span', { class: ['amount', 'money', m.kind === 'DEPOSIT' && 'amount--income'], text: (m.kind === 'DEPOSIT' ? '+ ' : '− ') + formatCents(m.amountCents) }),
        )))
        : h('p', { class: 'goal__empty text-sm text-2', text: 'Nenhum movimento ainda.' }),
      h('div', { class: 'goal__manage' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Editar', onclick: () => editGoal(g) }),
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Arquivar', onclick: () => updateGoal(g.id, { archivedAt: new Date().toISOString() }).then(() => toast('Meta arquivada.')).catch(toastError) }),
        h('button', {
          type: 'button', class: 'btn btn--ghost btn--sm btn--danger-text', text: 'Excluir',
          onclick: () => confirmDialog({
            title: 'Excluir meta',
            text: g.saved > 0
              ? `${formatCents(g.saved)} guardados voltam para o disponível. O histórico da meta será apagado.`
              : 'A meta e o histórico serão apagados.',
            confirmLabel: g.saved > 0 ? 'Liberar e excluir' : 'Excluir',
            onConfirm: async () => { await deleteGoal(g.id); toast('Meta excluída.'); },
          }),
        }),
      ),
    ),
  );
}

export function openGoalMovement(g, kind) {
  const deposit = kind === 'DEPOSIT';
  openDialog({
    title: deposit ? `Guardar em ${g.name}` : `Resgatar de ${g.name}`,
    submitLabel: deposit ? 'Guardar' : 'Resgatar',
    body: h('div', { class: 'dialog-stack' },
      field({ id: 'mov-valor', label: 'Valor', hint: deposit ? `Faltam ${formatCents(Math.max(0, g.targetCents - g.saved))} para a meta.` : `Guardado: ${formatCents(g.saved)}.`, input: moneyInput('mov-valor') }),
      field({ id: 'mov-nota', label: 'Observação', optional: true, input: h('input', { class: 'input', id: 'mov-nota', maxlength: 200, placeholder: deposit ? 'Ex.: Sobrou do salário' : 'Ex.: Conserto do carro' }) }),
    ),
    onSubmit: async (form) => {
      const cents = parseMoney(form.querySelector('#mov-valor').value);
      if (!(cents > 0)) throw new Error('Informe um valor maior que zero.');
      if (!deposit && cents > g.saved) throw new Error(`O resgate é maior que o valor guardado (${formatCents(g.saved)}).`);
      await addGoalMovement(g.id, kind, cents, form.querySelector('#mov-nota').value.trim());
      toast(deposit ? 'Guardado.' : 'Resgatado.');
    },
  }).catch(toastError);
}

function editGoal(g) {
  const name = h('input', { class: 'input', id: 'meta-nome', maxlength: 60, value: g?.name || '', placeholder: 'Ex.: Notebook' });
  const deadline = h('input', { class: 'input', id: 'meta-prazo', type: 'date', value: g?.deadline || '' });
  const defaultColor = g?.color || COLORS[state.data.goals.length % COLORS.length][0];
  const color = h('div', { class: 'swatches' }, COLORS.map(([v, label]) => h('label', { class: ['swatch', `card--${v}`] },
    h('input', { type: 'radio', name: 'color', value: v, checked: v === defaultColor }),
    h('span', { class: 'visually-hidden', text: label }))));
  const iconSel = h('select', { class: 'input', id: 'meta-icone' }, ICONS.map(([v, label]) => h('option', { value: v, selected: (g?.icon || 'target') === v, text: label })));
  openDialog({
    title: g ? 'Editar meta' : 'Nova meta',
    submitLabel: g ? 'Salvar' : 'Criar meta',
    body: h('div', { class: 'dialog-stack' },
      field({ id: 'meta-nome', label: 'Nome', input: name }),
      field({ id: 'meta-alvo', label: 'Quanto quer juntar', input: moneyInput('meta-alvo', g ? (g.targetCents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '') }),
      field({ id: 'meta-prazo', label: 'Prazo', optional: true, input: deadline }),
      h('div', { class: 'field-row' },
        h('fieldset', { class: 'field' }, h('legend', { class: 'field__label', text: 'Cor do cartão' }), color),
        field({ id: 'meta-icone', label: 'Ícone', input: iconSel }),
      ),
    ),
    onSubmit: async (form) => {
      const target = parseMoney(form.querySelector('#meta-alvo').value);
      if (!name.value.trim()) throw new Error('Dê um nome para a meta.');
      if (!(target > 0)) throw new Error('Informe quanto quer juntar.');
      const payload = {
        name: name.value.trim(),
        targetCents: target,
        deadline: deadline.value || null,
        color: form.querySelector('input[name=color]:checked')?.value || null,
        icon: iconSel.value,
      };
      if (g) await updateGoal(g.id, payload);
      else await createGoal(payload);
      toast(g ? 'Meta atualizada.' : 'Meta criada.');
    },
  }).catch(toastError);
}
