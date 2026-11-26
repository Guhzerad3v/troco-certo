// Folha "Nova movimentação" / "Editar movimentação".

import { $, h, icon } from '../ui/dom.js';
import { centsToInput, formatCents, parseMoney, splitCents } from '../domain/money.js';
import { categoriesFor, categoryById, deleteTransaction, restoreTransaction, saveNewTransaction, settleTransaction, state, updateTransaction } from '../data/store.js';
import { PAYMENT_ICON, PAYMENT_LABEL, catIcon } from '../ui/components.js';
import { toast, toastError } from '../ui/feedback.js';

const METHODS = ['PIX', 'DEBIT', 'CREDIT', 'CASH', 'BOLETO', 'TRANSFER', 'OTHER'];

/** Abre a folha. Sem argumento = nova; com transação = edição. */
export function openTransactionSheet(tx, { type } = {}) {
  const dialog = $('#nova');
  const editing = Boolean(tx);
  const generated = Boolean(tx?.occurrenceKey);
  const current = { type: tx?.type || type || 'EXPENSE' };

  const amountInput = h('input', { class: 'amount-field__input', id: 'nv-valor', name: 'amount', type: 'text', inputmode: 'decimal', placeholder: '0,00', autocomplete: 'off', value: tx ? centsToInput(tx.amountCents) : '' });
  const typeField = h('fieldset', { class: 'segmented segmented--type' },
    h('legend', { class: 'visually-hidden', text: 'Tipo' }),
    ['EXPENSE', 'INCOME'].map((v) => h('label', null,
      h('input', { type: 'radio', name: 'type', value: v, checked: current.type === v, disabled: generated && editing, onchange: () => { current.type = v; renderCategories(); syncType(); } }),
      v === 'EXPENSE' ? 'Despesa' : 'Receita')),
  );

  const desc = h('input', { class: 'input', id: 'nv-desc', name: 'description', type: 'text', maxlength: 120, required: true, placeholder: 'Ex.: Mercado da semana', value: tx?.description || '' });
  const catGrid = h('div', { class: 'cat-grid' });
  const renderCategories = () => {
    const cats = categoriesFor(current.type);
    const selected = catGrid.querySelector('input:checked')?.value || tx?.categoryId;
    const keep = cats.some((c) => c.id === selected) ? selected : cats[0]?.id;
    catGrid.replaceChildren(...cats.map((c) => h('label', { class: 'cat-option' },
      h('input', { type: 'radio', name: 'categoryId', value: c.id, checked: c.id === keep }),
      catIcon(c),
      h('span', { text: shortName(c.name) }),
    )));
    if (tx && !cats.some((c) => c.id === tx.categoryId)) {
      const c = categoryById(tx.categoryId);
      if (c) catGrid.append(h('label', { class: 'cat-option' }, h('input', { type: 'radio', name: 'categoryId', value: c.id, checked: true }), catIcon(c), h('span', { text: shortName(c.name) })));
    }
  };
  renderCategories();

  const date = h('input', { class: 'input', id: 'nv-data', name: 'date', type: 'date', required: true, value: tx?.date || state.today });
  const status = h('select', { class: 'input', id: 'nv-status', name: 'status' },
    h('option', { value: 'POSTED', selected: (tx?.status || 'POSTED') === 'POSTED', text: 'Já paguei' }),
    h('option', { value: 'PENDING', selected: tx?.status === 'PENDING', text: 'Vou pagar' }),
  );
  if (tx?.status === 'CANCELED') status.append(h('option', { value: 'CANCELED', selected: true, text: 'Cancelada' }));
  // data futura sugere "vou pagar"
  date.addEventListener('change', () => {
    if (!editing && date.value > state.today) status.value = 'PENDING';
  });

  const methods = h('div', { class: 'chips chips--wrap' }, METHODS.map((m) => h('label', { class: 'chip' },
    h('input', { type: 'radio', name: 'paymentMethod', value: m, checked: (tx?.paymentMethod || 'PIX') === m }),
    m !== 'OTHER' && icon(PAYMENT_ICON[m]), PAYMENT_LABEL[m])));

  const unexpected = h('input', { class: 'switch', id: 'nv-imprevisto', name: 'isUnexpected', type: 'checkbox', role: 'switch', checked: Boolean(tx?.isUnexpected) });
  const repeat = h('input', { class: 'switch', id: 'nv-repetir', name: 'repeat', type: 'checkbox', role: 'switch' });
  const installments = h('input', { class: 'switch', id: 'nv-parcelar', name: 'installments', type: 'checkbox', role: 'switch' });
  repeat.addEventListener('change', () => { if (repeat.checked) installments.checked = false; syncHint(); });
  installments.addEventListener('change', () => { if (installments.checked) repeat.checked = false; syncHint(); });

  const freq = h('select', { class: 'input', id: 'nv-freq', name: 'frequency' },
    h('option', { value: 'WEEKLY', text: 'Toda semana' }), h('option', { value: 'MONTHLY', selected: true, text: 'Todo mês' }), h('option', { value: 'YEARLY', text: 'Todo ano' }));
  const kind = h('select', { class: 'input', id: 'nv-kind', name: 'recurringKind' },
    h('option', { value: 'SUBSCRIPTION', text: 'Assinatura' }), h('option', { value: 'FIXED_BILL', selected: true, text: 'Conta fixa' }),
    h('option', { value: 'TUITION', text: 'Mensalidade' }), h('option', { value: 'OTHER', text: 'Outro' }));
  const endDate = h('input', { class: 'input', id: 'nv-ate', name: 'endDate', type: 'date' });
  const count = h('select', { class: 'input', id: 'nv-parcelas', name: 'installmentsCount' },
    Array.from({ length: 71 }, (_, i) => i + 2).map((n) => h('option', { value: n, selected: n === 10, text: `${n}×` })));
  const installmentHint = h('p', { class: 'field__hint', 'aria-live': 'polite' });
  const syncHint = () => {
    const total = parseMoney(amountInput.value);
    const n = Number(count.value);
    if (total > 0 && n >= 2) {
      const parts = splitCents(total, n);
      installmentHint.textContent = parts[0] === parts[n - 1]
        ? `${n}× de ${formatCents(parts[0])}. As parcelas são criadas como pendentes.`
        : `${n} parcelas de ${formatCents(parts[n - 1])} a ${formatCents(parts[0])}. As parcelas são criadas como pendentes.`;
    } else {
      installmentHint.textContent = 'O valor informado é o total da compra.';
    }
  };
  amountInput.addEventListener('input', syncHint);
  count.addEventListener('change', syncHint);
  syncHint();

  const notes = h('textarea', { class: 'input', id: 'nv-obs', name: 'notes', maxlength: 500, placeholder: 'Algum detalhe pra lembrar depois' });
  notes.value = tx?.notes || '';

  const optionRow = (input, iconName, cls, title, meta) => h('label', { class: 'list-item', for: input.id },
    h('span', { class: `cat-icon ${cls}` }, icon(iconName)),
    h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: title }), h('span', { class: 'list-item__meta' }, h('span', { text: meta }))),
    input);

  const unexpectedRow = optionRow(unexpected, 'alert', 'cat--fun', 'É imprevisto', 'Gasto que você não esperava');
  const options = h('div', { class: 'list-group options' },
    unexpectedRow,
    !editing && h('div', { class: 'option-block option-block--repeat' },
      optionRow(repeat, 'repeat', 'cat--transport', 'Repetir', 'Assinatura, conta fixa, salário'),
      h('div', { class: 'option-extra' },
        h('div', { class: 'field-row' },
          h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-freq', text: 'Frequência' }), freq),
          h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-kind', text: 'Tipo' }), kind),
        ),
        h('div', { class: 'field' }, h('div', { class: 'field__label-row' }, h('label', { class: 'field__label', for: 'nv-ate', text: 'Até' }), h('span', { class: 'field__hint', text: 'Opcional' })), endDate),
        h('p', { class: 'field__hint', text: 'Sem data final, repete até você desativar. As próximas ocorrências entram como previstas.' }),
      ),
    ),
    !editing && h('div', { class: 'option-block option-block--installments' },
      optionRow(installments, 'card', 'cat--edu', 'Parcelar', 'Compra dividida no cartão ou carnê'),
      h('div', { class: 'option-extra' },
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-parcelas', text: 'Número de parcelas' }), count),
        installmentHint,
      ),
    ),
  );

  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn btn--primary btn--block', type: 'submit' });

  const syncType = () => {
    const income = current.type === 'INCOME';
    dialog.classList.toggle('is-income', income);
    submit.textContent = editing ? 'Salvar alterações' : income ? 'Salvar receita' : 'Salvar despesa';
    status.options[0].textContent = income ? 'Já recebi' : 'Já paguei';
    status.options[1].textContent = income ? 'Vou receber' : 'Vou pagar';
    unexpectedRow.hidden = income;
    const inst = options.querySelector('.option-block--installments');
    if (inst) inst.hidden = income;
    if (income) installments.checked = false;
  };

  const extraActions = editing && h('div', { class: 'sheet__extra' },
    tx.status === 'PENDING' && h('button', {
      type: 'button', class: 'btn btn--secondary btn--block', onclick: async () => {
        try {
          await settleTransaction(tx.id);
          dialog.close();
          toast(tx.type === 'INCOME' ? 'Marcado como recebido.' : 'Marcado como pago.');
        } catch (e) { toastError(e); }
      },
    }, icon('check', 'icon--sm'), tx.type === 'INCOME' ? 'Marcar como recebido' : 'Marcar como pago'),
    h('button', {
      type: 'button', class: 'btn btn--danger btn--block', onclick: async () => {
        try {
          await deleteTransaction(tx);
          dialog.close();
          toast('Movimentação excluída.', { action: 'Desfazer', onAction: () => restoreTransaction(tx).catch(toastError) });
        } catch (e) { toastError(e); }
      },
    }, icon('trash', 'icon--sm'), 'Excluir'),
    generated && h('p', { class: 'field__hint', text: tx.installmentPlanId ? 'Esta é uma parcela. Excluir cancela só ela; as outras continuam.' : 'Esta ocorrência vem de uma recorrência. Excluir cancela só ela.' }),
  );

  const form = h('form', { class: 'sheet__panel', novalidate: true },
    h('div', { class: 'sheet__grabber', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet__header' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Cancelar', onclick: () => dialog.close() }),
      h('h2', { id: 't-nova', text: editing ? 'Editar movimentação' : 'Nova movimentação' }),
      h('span'),
    ),
    h('div', { class: 'sheet__body' },
      h('div', { class: 'amount-field' }, h('label', { class: 'visually-hidden', for: 'nv-valor', text: 'Valor' }), h('span', { class: 'amount-field__currency', 'aria-hidden': 'true', text: 'R$' }), amountInput),
      typeField,
      h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-desc', text: 'Descrição' }), desc),
      h('fieldset', { class: 'field' }, h('legend', { class: 'field__label', text: 'Categoria' }), catGrid),
      h('div', { class: 'field-row' },
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-data', text: 'Data' }), date),
        h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'nv-status', text: 'Situação' }), status),
      ),
      h('fieldset', { class: 'field' }, h('legend', { class: 'field__label', text: 'Forma de pagamento' }), methods),
      options,
      h('div', { class: 'field' }, h('div', { class: 'field__label-row' }, h('label', { class: 'field__label', for: 'nv-obs', text: 'Observação' }), h('span', { class: 'field__hint', text: 'Opcional' })), notes),
      error,
      extraActions,
    ),
    h('div', { class: 'sheet__footer' }, submit),
  );
  syncType();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    const amountCents = parseMoney(amountInput.value);
    const fd = new FormData(form);
    const problems = [];
    if (!(amountCents > 0)) problems.push(['nv-valor', 'Informe um valor maior que zero.']);
    else if (amountCents > 2_000_000_000) problems.push(['nv-valor', 'Valor alto demais para um lançamento.']);
    if (!desc.value.trim()) problems.push(['nv-desc', 'Escreva uma descrição curta.']);
    if (!fd.get('categoryId')) problems.push(['nv-desc', 'Escolha uma categoria.']);
    if (!date.value) problems.push(['nv-data', 'Escolha a data.']);
    for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    if (problems.length) {
      for (const [id] of problems) form.querySelector(`#${id}`)?.setAttribute('aria-invalid', 'true');
      error.textContent = problems.map((p) => p[1]).join(' ');
      error.hidden = false;
      form.querySelector(`#${problems[0][0]}`)?.focus();
      return;
    }
    submit.disabled = true;
    try {
      const payload = {
        type: current.type,
        amountCents,
        description: desc.value,
        categoryId: fd.get('categoryId'),
        date: date.value,
        status: status.value,
        paymentMethod: fd.get('paymentMethod') || 'OTHER',
        isUnexpected: unexpected.checked,
        notes: notes.value,
      };
      if (editing) {
        await updateTransaction(tx.id, {
          ...payload,
          description: payload.description.trim(),
          notes: payload.notes.trim() || null,
          isUnexpected: payload.type === 'EXPENSE' && payload.isUnexpected,
        });
        toast('Alterações salvas.');
      } else {
        await saveNewTransaction({
          ...payload,
          repeat: repeat.checked,
          frequency: freq.value,
          recurringKind: kind.value,
          endDate: endDate.value || null,
          installments: installments.checked,
          installmentsCount: Number(count.value),
        });
        toast(installments.checked ? 'Compra parcelada criada.' : repeat.checked ? 'Recorrência criada.' : 'Anotado.');
      }
      dialog.close();
    } catch (err) {
      console.error(err);
      error.textContent = err?.message || 'Não foi possível salvar.';
      error.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  const backdrop = h('div', { class: 'sheet__backdrop', onclick: () => dialog.close() });
  dialog.replaceChildren(backdrop, form);
  dialog.showModal();
  if (!editing) amountInput.focus();
}

function shortName(name) {
  return name === 'Entretenimento e lazer' ? 'Lazer' : name;
}
