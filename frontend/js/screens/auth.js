// Entrar / Criar conta (Supabase) ou Começar (modo local).

import { $, h, icon, mount } from '../ui/dom.js';
import { parseMoney } from '../domain/money.js';
import { state } from '../data/store.js';
import { toast } from '../ui/feedback.js';

function hero(eyebrow, line1, line2, lead) {
  return h('div', { class: 'auth__hero' },
    h('span', { class: 'brand__mark brand__mark--lg' }, icon('logo')),
    h('p', { class: 'eyebrow', text: eyebrow }),
    h('h1', { class: 'auth__title' }, line1, h('br'), h('span', { text: line2 })),
    lead && h('p', { class: 'auth__lead', text: lead }),
  );
}

function input(id, label, props, hint) {
  return h('div', { class: 'field' },
    h('div', { class: 'field__label-row' }, h('label', { class: 'field__label', for: id, text: label }), props.optional && h('span', { class: 'field__hint', text: 'Opcional' })),
    props.money
      ? h('div', { class: 'input-affix' }, h('span', { class: 'input-affix__prefix', 'aria-hidden': 'true', text: 'R$' }), h('input', { class: 'input', id, name: id, type: 'text', inputmode: 'decimal', placeholder: '0,00' }))
      : h('input', { class: 'input', id, name: id, ...props }),
    hint && h('p', { class: 'field__hint', text: hint }),
  );
}

function wire(form, handler) {
  const error = form.querySelector('.form-error');
  const btn = form.querySelector('button[type=submit]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    error.hidden = true;
    btn.disabled = true;
    try {
      await handler(form);
    } catch (err) {
      error.textContent = err?.message || 'Não foi possível concluir.';
      error.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
}

export function renderEntrar(root, { onAuthed }) {
  const store = state.store;
  if (store.mode === 'local') return renderLocal(root, { onAuthed });

  const form = h('form', { class: 'auth__form', novalidate: true },
    input('login-email', 'E-mail', { type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'voce@email.com', required: true }),
    h('div', { class: 'field' },
      h('div', { class: 'field__label-row' },
        h('label', { class: 'field__label', for: 'login-senha', text: 'Senha' }),
        h('button', { type: 'button', class: 'link text-xs', text: 'Esqueci a senha', onclick: forgot }),
      ),
      h('input', { class: 'input', id: 'login-senha', type: 'password', autocomplete: 'current-password', required: true }),
    ),
    h('p', { class: 'form-error', role: 'alert', hidden: true }),
    h('button', { class: 'btn btn--primary btn--block', type: 'submit', text: 'Entrar' }),
    h('p', { class: 'auth__switch' }, 'Ainda não tem conta? ', h('a', { class: 'link', href: '#cadastro', text: 'Criar conta' })),
  );
  wire(form, async () => {
    const email = $('#login-email', form).value.trim().toLowerCase();
    const pw = $('#login-senha', form).value;
    if (!email || !pw) throw new Error('Preencha e-mail e senha.');
    await store.signIn(email, pw);
    await onAuthed();
  });

  async function forgot() {
    const email = $('#login-email', form).value.trim().toLowerCase();
    if (!email) {
      $('#login-email', form).focus();
      toast('Digite seu e-mail primeiro.', { error: true });
      return;
    }
    await store.resetPassword(email).catch(() => {});
    toast('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.');
  }

  mount(root, h('div', { class: 'auth' }, hero('Troco Certo', 'Seu dinheiro.', 'Sem conta de cabeça.', 'Veja quanto dá pra gastar hoje, sem planilha.'), form));
}

export function renderCadastro(root, { onAuthed }) {
  const store = state.store;
  if (store.mode === 'local') return renderLocal(root, { onAuthed });

  const form = h('form', { class: 'auth__form', novalidate: true },
    input('cad-nome', 'Seu nome', { type: 'text', autocomplete: 'name', maxlength: 80, required: true }),
    input('cad-email', 'E-mail', { type: 'email', autocomplete: 'email', inputmode: 'email', placeholder: 'voce@email.com', required: true }),
    input('cad-senha', 'Senha', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true }, 'Mínimo de 8 caracteres. Evite senhas óbvias.'),
    input('cad-saldo', 'Saldo inicial', { money: true, optional: true }, 'Quanto você tem hoje. Dá pra mudar depois.'),
    h('p', { class: 'form-error', role: 'alert', hidden: true }),
    h('button', { class: 'btn btn--primary btn--block', type: 'submit', text: 'Criar conta' }),
    h('p', { class: 'auth__switch' }, 'Já tem conta? ', h('a', { class: 'link', href: '#entrar', text: 'Entrar' })),
  );
  wire(form, async () => {
    const name = $('#cad-nome', form).value.trim();
    const email = $('#cad-email', form).value.trim().toLowerCase();
    const pw = $('#cad-senha', form).value;
    const saldoRaw = $('#cad-saldo', form).value.trim();
    const opening = saldoRaw ? parseMoney(saldoRaw) : 0;
    if (!name) throw new Error('Diga seu nome.');
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('E-mail inválido.');
    if (pw.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    if (Number.isNaN(opening)) throw new Error('Saldo inicial inválido. Exemplo: 1.500,00');
    const { needsConfirmation } = await store.signUp({ name, email, password: pw, openingBalanceCents: opening });
    if (needsConfirmation) {
      mount(root, h('div', { class: 'auth' },
        hero('Quase lá', 'Confira seu e-mail.', 'Falta só confirmar.', `Enviamos um link para ${email}. Abra o link e depois entre com sua senha.`),
        h('div', { class: 'auth__form' }, h('a', { class: 'btn btn--primary btn--block', href: '#entrar', text: 'Ir para o login' })),
      ));
      return;
    }
    await onAuthed();
  });

  mount(root, h('div', { class: 'auth' }, hero('Criar conta', 'Comece leve.', 'Um minuto e pronto.'), form));
}

function renderLocal(root, { onAuthed }) {
  const store = state.store;
  const existing = store.hasLocalProfile;
  const form = h('form', { class: 'auth__form', novalidate: true },
    existing
      ? h('p', { class: 'auth__lead' }, 'Seus dados estão salvos neste navegador.')
      : [
        input('loc-nome', 'Seu nome', { type: 'text', autocomplete: 'name', maxlength: 80, required: true }),
        input('loc-saldo', 'Saldo inicial', { money: true, optional: true }, 'Quanto você tem hoje. Dá pra mudar depois.'),
      ],
    h('p', { class: 'form-error', role: 'alert', hidden: true }),
    h('button', { class: 'btn btn--primary btn--block', type: 'submit', text: existing ? `Continuar como ${store.localProfileName || 'você'}` : 'Começar' }),
    h('p', { class: 'auth__switch text-xs', text: 'Modo local: nada sai do seu navegador. Para sincronizar entre aparelhos, configure o Supabase.' }),
  );
  wire(form, async () => {
    if (!existing) {
      const name = $('#loc-nome', form).value.trim();
      const raw = $('#loc-saldo', form).value.trim();
      const opening = raw ? parseMoney(raw) : 0;
      if (!name) throw new Error('Diga seu nome.');
      if (Number.isNaN(opening)) throw new Error('Saldo inicial inválido. Exemplo: 1.500,00');
      await store.startLocal({ name, openingBalanceCents: opening });
    } else {
      await store.startLocal({});
    }
    await onAuthed();
  });
  mount(root, h('div', { class: 'auth' },
    hero('Troco Certo', existing ? 'Que bom te ver.' : 'Seu dinheiro.', existing ? 'Tudo como você deixou.' : 'Sem conta de cabeça.', existing ? null : 'Veja quanto dá pra gastar hoje, sem planilha.'),
    form));
}
