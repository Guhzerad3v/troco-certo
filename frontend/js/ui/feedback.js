// Toast (aviso rápido) e diálogos de formulário/confirmação reaproveitáveis.

import { $, h, icon } from './dom.js';

let toastTimer;

export function toast(message, { action, onAction, error = false, duration = 4500 } = {}) {
  const region = $('#toast-region');
  clearTimeout(toastTimer);
  const el = h('div', { class: ['toast', error && 'toast--error'], role: error ? 'alert' : 'status' },
    icon(error ? 'alert' : 'check', 'icon--sm'),
    h('span', { text: message }),
    action && h('button', { type: 'button', class: 'btn btn--sm', text: action, onclick: () => { region.replaceChildren(); onAction?.(); } }),
  );
  region.replaceChildren(el);
  toastTimer = setTimeout(() => region.replaceChildren(), duration);
}

export function toastError(err) {
  console.error(err);
  toast(err?.message || 'Algo deu errado. Tente de novo.', { error: true, duration: 6000 });
}

/**
 * Abre um diálogo com formulário. onSubmit recebe o <form>; se lançar erro, a mensagem aparece no diálogo.
 * Devolve uma Promise que resolve quando o diálogo fecha.
 */
export function openDialog({ title, body, submitLabel = 'Salvar', danger = false, onSubmit, secondary }) {
  const dialog = $('#modal');
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: ['btn', 'btn--block', danger ? 'btn--danger-solid' : 'btn--primary'], type: 'submit', text: submitLabel });
  const form = h('form', { class: 'sheet__panel sheet__panel--modal', novalidate: true },
    h('div', { class: 'sheet__grabber', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet__header' },
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Cancelar', onclick: () => dialog.close() }),
      h('h2', { id: 'modal-title', text: title }),
      h('span'),
    ),
    h('div', { class: 'sheet__body' }, body, error),
    h('div', { class: 'sheet__footer' }, submit, secondary),
  );

  return new Promise((resolve) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      error.hidden = true;
      submit.disabled = true;
      try {
        await onSubmit?.(form);
        dialog.close('ok');
      } catch (err) {
        if (err?.code === undefined && !(err instanceof Error && err.constructor === Error)) console.error(err);
        error.textContent = err?.message || 'Não foi possível salvar.';
        error.hidden = false;
      } finally {
        submit.disabled = false;
      }
    });
    const backdrop = h('div', { class: 'sheet__backdrop', onclick: () => dialog.close() });
    dialog.replaceChildren(backdrop, form);
    dialog.setAttribute('aria-labelledby', 'modal-title');
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    form.querySelector('input:not([type=hidden]), select, textarea')?.focus();
  });
}

export function confirmDialog({ title, text, confirmLabel = 'Confirmar', danger = true, onConfirm }) {
  return openDialog({
    title,
    body: h('p', { class: 'dialog-text', text }),
    submitLabel: confirmLabel,
    danger,
    onSubmit: onConfirm,
  });
}

/** Campo de formulário padrão. */
export function field({ id, label, hint, input, optional }) {
  return h('div', { class: 'field' },
    h('div', { class: 'field__label-row' },
      h('label', { class: 'field__label', for: id, text: label }),
      optional && h('span', { class: 'field__hint', text: 'Opcional' }),
    ),
    input,
    hint && h('p', { class: 'field__hint', text: hint }),
  );
}

export function moneyInput(id, value = '') {
  return h('div', { class: 'input-affix' },
    h('span', { class: 'input-affix__prefix', 'aria-hidden': 'true', text: 'R$' }),
    h('input', { class: 'input', id, name: id, type: 'text', inputmode: 'decimal', placeholder: '0,00', value, autocomplete: 'off' }),
  );
}
