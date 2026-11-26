// Início do app: escolhe o banco (Supabase ou local), cuida da sessão e das rotas (#carteira, #extrato…).

import { $, $$, h, mount } from './ui/dom.js';
import { createStore, onChange, refresh, state } from './data/store.js';
import { toast, toastError } from './ui/feedback.js';
import { renderCarteira } from './screens/carteira.js';
import { renderExtrato } from './screens/extrato.js';
import { renderOrcamento } from './screens/orcamento.js';
import { renderMetas } from './screens/metas.js';
import { renderRelatorios } from './screens/relatorios.js';
import { renderRecorrentes } from './screens/recorrentes.js';
import { renderAjustes } from './screens/ajustes.js';
import { renderCadastro, renderEntrar } from './screens/auth.js';
import { openTransactionSheet } from './screens/sheet.js';
import { skeletonList } from './ui/components.js';

const AUTH_ROUTES = ['entrar', 'cadastro'];
const APP_ROUTES = ['carteira', 'extrato', 'orcamento', 'metas', 'relatorios', 'recorrentes', 'ajustes', 'mais'];

const renderers = {
  carteira: renderCarteira,
  extrato: renderExtrato,
  orcamento: renderOrcamento,
  metas: renderMetas,
  relatorios: renderRelatorios,
  recorrentes: renderRecorrentes,
  ajustes: (root) => renderAjustes(root, { onSignOut: signOut }),
  mais: () => {},
  entrar: (root) => renderEntrar(root, { onAuthed }),
  cadastro: (root) => renderCadastro(root, { onAuthed }),
};

function currentRoute() {
  const r = location.hash.replace(/^#/, '');
  if ([...AUTH_ROUTES, ...APP_ROUTES].includes(r)) return r;
  return state.user ? 'carteira' : 'entrar';
}

function render() {
  let route = currentRoute();
  if (!state.user && !AUTH_ROUTES.includes(route)) route = 'entrar';
  if (state.user && AUTH_ROUTES.includes(route)) route = 'carteira';
  if (state.user && !state.data) return;

  document.body.dataset.route = route;
  document.body.classList.toggle('is-auth', AUTH_ROUTES.includes(route));
  for (const screen of $$('.screen')) screen.classList.toggle('is-active', screen.id === route);
  for (const link of $$('[data-nav]')) {
    const active = link.dataset.nav === route || (link.classList.contains('tab') && link.dataset.nav === 'mais' && ['metas', 'relatorios', 'recorrentes', 'ajustes', 'mais'].includes(route));
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const root = $(`#${route} [data-body]`) || $(`#${route}`);
  try {
    renderers[route]?.(root);
  } catch (err) {
    console.error(err);
    mount(root, h('div', { class: 'panel' }, h('p', { class: 'form-error', text: 'Esta tela não carregou. Recarregue a página.' })));
  }
  document.title = `${route === 'carteira' ? 'Carteira' : $(`#${route} h1`)?.textContent || 'Troco Certo'} · Troco Certo`;
}

let lastRoute = null;
function onRoute() {
  const route = currentRoute();
  render();
  if (route !== lastRoute) {
    window.scrollTo({ top: 0 });
    lastRoute = route;
  }
}

async function onAuthed() {
  state.user = await state.store.getUser();
  showLoading();
  await refresh();
  if (AUTH_ROUTES.includes(location.hash.slice(1)) || !location.hash) location.hash = '#carteira';
  else render();
}

async function signOut(silent) {
  await state.store.signOut().catch(() => {});
  state.user = null;
  state.data = null;
  if (silent !== true) toast('Você saiu.');
  location.hash = '#entrar';
  render();
}

function showLoading() {
  const root = $('#carteira [data-body]');
  if (root && !state.data) {
    mount(root, h('div', { class: 'loading', 'aria-busy': 'true', 'aria-label': 'Carregando' },
      h('div', { class: 'skeleton skeleton--card' }),
      skeletonList(4)));
    document.body.dataset.route = 'carteira';
    for (const screen of $$('.screen')) screen.classList.toggle('is-active', screen.id === 'carteira');
  }
}

async function boot() {
  const store = createStore();
  document.body.dataset.mode = store.mode;
  const modeLabel = $('[data-mode-label]');
  if (modeLabel) modeLabel.textContent = store.mode === 'local' ? 'Modo local · dados neste navegador' : 'Dados salvos na nuvem';

  // botões "+" abrem a folha de nova movimentação
  document.addEventListener('click', (e) => {
    const add = e.target.closest('[data-action="new-transaction"]');
    if (!add) return;
    e.preventDefault();
    if (state.user && state.data) openTransactionSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && state.data && !document.querySelector('dialog[open]') && !/input|textarea|select/i.test(document.activeElement?.tagName)) {
      e.preventDefault();
      openTransactionSheet();
    }
  });

  onChange(() => render());
  window.addEventListener('hashchange', onRoute);

  store.onAuthChange?.((event) => {
    if (event === 'SIGNED_OUT' && state.user) {
      state.user = null;
      state.data = null;
      location.hash = '#entrar';
    }
    if (event === 'PASSWORD_RECOVERY') {
      location.hash = '#ajustes';
      toast('Defina sua nova senha em Ajustes → Trocar senha.', { duration: 8000 });
    }
  });

  try {
    state.user = await store.getUser();
    if (state.user) {
      showLoading();
      await refresh();
    }
  } catch (err) {
    toastError(err);
    if (err?.code === 'UNAUTHENTICATED') state.user = null;
  }
  document.body.classList.remove('is-booting');
  onRoute();
}

// recarrega quando a aba volta a ficar visível (outra aba/aparelho pode ter mudado algo)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.user && state.data && state.store.mode === 'supabase') {
    refresh().catch(() => {});
  }
});

boot();
