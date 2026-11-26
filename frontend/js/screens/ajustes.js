// Ajustes: perfil, categorias, segurança, exportação, backup, perguntas frequentes e conta.

import { download, h, icon, mount } from '../ui/dom.js';
import { centsToInput, formatCents, parseMoney } from '../domain/money.js';
import { formatBR } from '../domain/dates.js';
import {
  buildBackup, categoryById, createCategory, deleteAccount, deleteCategory, describeBackup, restoreBackup, state, updateCategory, updateProfile,
} from '../data/store.js';
import { CATEGORY_ICONS, PAYMENT_LABEL, catIcon } from '../ui/components.js';
import { confirmDialog, field, moneyInput, openDialog, toast, toastError } from '../ui/feedback.js';

const KIND_LABEL = { EXPENSE: 'Despesa', INCOME: 'Receita', BOTH: 'Receita e despesa' };
const STATUS_LABEL = { POSTED: 'Efetivada', PENDING: 'Pendente', CANCELED: 'Cancelada' };
const TIMEZONES = [
  ['America/Sao_Paulo', 'Brasília (São Paulo)'], ['America/Manaus', 'Manaus'], ['America/Cuiaba', 'Cuiabá'], ['America/Belem', 'Belém'],
  ['America/Fortaleza', 'Fortaleza'], ['America/Recife', 'Recife'], ['America/Bahia', 'Salvador'], ['America/Rio_Branco', 'Rio Branco'], ['America/Noronha', 'Fernando de Noronha'],
];

export function renderAjustes(root, { onSignOut }) {
  const p = state.data.profile;
  const local = state.store.mode === 'local';
  const tzLabel = TIMEZONES.find(([v]) => v === p.timezone)?.[1] || p.timezone;
  const activeCats = state.data.categories.filter((c) => !c.archivedAt).length;

  const row = (iconName, cls, title, value, onclick, meta) => h('li', null,
    h('button', { type: 'button', class: 'list-item', onclick },
      h('span', { class: `cat-icon ${cls}` }, icon(iconName)),
      h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: title }), meta && h('span', { class: 'list-item__meta' }, h('span', { text: meta }))),
      value != null && h('span', { class: 'list-item__value', text: value }),
      icon('chev-right', 'list-item__chev'),
    ));

  mount(root,
    h('header', { class: 'screen-header' }, h('div', null, h('p', { class: 'eyebrow', text: 'Sua conta' }), h('h1', { id: 't-ajustes', text: 'Ajustes' }))),
    h('div', { class: 'settings' },
      h('div', { class: 'settings__col' },
        h('div', { class: 'profile panel' },
          h('span', { class: 'avatar avatar--lg', 'aria-hidden': 'true', text: initials(p.name) }),
          h('div', null,
            h('p', { class: 'profile__name', text: p.name || 'Sem nome' }),
            h('p', { class: 'text-2 text-sm', text: local ? 'Modo local · dados só neste navegador' : p.email }),
          ),
        ),
        local && h('div', { class: 'callout' }, icon('alert'), h('p', null, 'Você está no modo local: os dados ficam só neste navegador. Para guardar na nuvem e usar em vários aparelhos, configure o Supabase (veja o README do projeto).')),
        h('div', { class: 'list-group' },
          h('h2', { class: 'list-group__title', text: 'Perfil' }),
          h('ul', null,
            row('user', 'cat--other', 'Nome', p.name || '—', () => editText('Nome', p.name, 80, (v) => updateProfile({ name: v }))),
            row('wallet', 'cat--savings', 'Saldo inicial', formatCents(p.openingBalanceCents || 0), editOpening, 'Quanto você tinha ao começar'),
            row('globe', 'cat--transport', 'Fuso horário', tzLabel, editTimezone),
            row('grid', 'cat--home', 'Categorias', String(activeCats), manageCategories),
          ),
        ),
        !local && h('div', { class: 'list-group' },
          h('h2', { class: 'list-group__title', text: 'Segurança' }),
          h('ul', null, row('lock', 'cat--bills', 'Trocar senha', null, changePassword, 'Use pelo menos 8 caracteres')),
        ),
        h('div', { class: 'list-group' },
          h('h2', { class: 'list-group__title', text: 'Seus dados' }),
          h('ul', null,
            row('download', 'cat--savings', 'Exportar movimentações', null, () => exportCsv(state.data.transactions.filter((t) => t.status !== 'CANCELED'), 'troco-certo-movimentacoes.csv'), 'CSV, abre no Excel'),
            row('archive', 'cat--transport', 'Baixar backup', null, backupDownload, 'Todos os seus dados, em JSON'),
            row('upload', 'cat--edu', 'Restaurar backup', null, backupRestore, 'Mostra o que muda antes de aplicar'),
          ),
        ),
      ),
      h('div', { class: 'settings__col' },
        faq(),
        h('div', { class: 'list-group' }, h('ul', null,
          h('li', null, h('button', { type: 'button', class: 'list-item', onclick: onSignOut },
            h('span', { class: 'cat-icon cat--other' }, icon('logout')),
            h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: local ? 'Trocar de perfil' : 'Sair' }))),
          ),
        )),
        h('div', { class: 'danger-zone' },
          h('button', { type: 'button', class: 'btn btn--danger btn--block', onclick: () => removeAccount(onSignOut) }, icon('trash', 'icon--sm'), local ? 'Apagar dados deste navegador' : 'Excluir conta'),
          h('p', { class: 'text-xs text-2', text: 'Apaga todos os seus dados de forma permanente. Baixe um backup antes, se quiser guardar.' }),
        ),
        h('p', { class: 'app-version text-xs text-2', text: `Troco Certo · versão 2.0 · ${local ? 'modo local' : 'Supabase'}` }),
      ),
    ),
  );
}

function initials(name) {
  const parts = (name || 'Você').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function editText(label, value, max, save) {
  const input = h('input', { class: 'input', id: 'aj-texto', maxlength: max, value: value || '' });
  return openDialog({
    title: label,
    body: field({ id: 'aj-texto', label, input }),
    onSubmit: async () => {
      if (!input.value.trim()) throw new Error('Esse campo não pode ficar vazio.');
      await save(input.value.trim());
      toast('Salvo.');
    },
  }).catch(toastError);
}

function editOpening() {
  const p = state.data.profile;
  openDialog({
    title: 'Saldo inicial',
    body: field({ id: 'aj-saldo', label: 'Quanto você tinha ao começar', hint: 'Use o sinal de menos se começou devendo. Muda o saldo total, não as movimentações.', input: moneyInput('aj-saldo', centsToInput(p.openingBalanceCents || 0)) }),
    onSubmit: async (form) => {
      const cents = parseMoney(form.querySelector('#aj-saldo').value || '0');
      if (Number.isNaN(cents)) throw new Error('Valor inválido. Exemplo: 1.500,00');
      await updateProfile({ openingBalanceCents: cents });
      toast('Saldo inicial atualizado.');
    },
  }).catch(toastError);
}

function editTimezone() {
  const select = h('select', { class: 'input', id: 'aj-fuso' }, TIMEZONES.map(([v, l]) => h('option', { value: v, selected: v === state.data.profile.timezone, text: l })));
  openDialog({
    title: 'Fuso horário',
    body: field({ id: 'aj-fuso', label: 'Usado para saber que dia é "hoje"', input: select }),
    onSubmit: async () => { await updateProfile({ timezone: select.value }); toast('Fuso atualizado.'); },
  }).catch(toastError);
}

function changePassword() {
  const pw = h('input', { class: 'input', id: 'aj-senha', type: 'password', autocomplete: 'new-password', minlength: 8 });
  const pw2 = h('input', { class: 'input', id: 'aj-senha2', type: 'password', autocomplete: 'new-password', minlength: 8 });
  openDialog({
    title: 'Trocar senha',
    body: h('div', { class: 'dialog-stack' },
      field({ id: 'aj-senha', label: 'Nova senha', hint: 'Pelo menos 8 caracteres.', input: pw }),
      field({ id: 'aj-senha2', label: 'Repita a nova senha', input: pw2 }),
    ),
    onSubmit: async () => {
      if (pw.value.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
      if (pw.value !== pw2.value) throw new Error('As senhas não são iguais.');
      await state.store.changePassword(pw.value);
      toast('Senha alterada.');
    },
  }).catch(toastError);
}

function manageCategories() {
  const list = h('ul', { class: 'list-group list-group--plain cat-manage' });
  const draw = () => {
    const cats = state.data.categories.slice().sort((a, b) => (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0) || a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
    list.replaceChildren(...cats.map((c) => h('li', { class: ['list-item', c.archivedAt && 'is-paused'] },
      catIcon(c),
      h('span', { class: 'list-item__main' }, h('span', { class: 'list-item__title', text: c.name }), h('span', { class: 'list-item__meta' }, h('span', { text: KIND_LABEL[c.kind] }), c.archivedAt && h('span', { text: 'arquivada' }))),
      h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Editar', onclick: () => editCategory(c).then(draw) }),
    )));
  };
  draw();
  openDialog({
    title: 'Categorias',
    submitLabel: 'Fechar',
    body: h('div', { class: 'dialog-stack' },
      h('button', { type: 'button', class: 'btn btn--secondary btn--block', onclick: () => editCategory().then(draw) }, icon('plus', 'icon--sm'), 'Nova categoria'),
      list,
    ),
    onSubmit: async () => {},
  }).catch(toastError);
}

/** Editar/criar categoria abre por cima do diálogo atual; usamos um segundo <dialog>. */
function editCategory(c) {
  const dialog = document.querySelector('#modal2');
  const name = h('input', { class: 'input', id: 'cat-nome', maxlength: 40, value: c?.name || '' });
  const kind = h('select', { class: 'input', id: 'cat-tipo', disabled: Boolean(c) }, Object.entries(KIND_LABEL).map(([v, l]) => h('option', { value: v, selected: (c?.kind || 'EXPENSE') === v, text: l })));
  const iconGrid = h('div', { class: 'icon-pick' }, CATEGORY_ICONS.map((ic) => h('label', null,
    h('input', { type: 'radio', name: 'cat-icone', value: ic, checked: (c?.icon || 'grid') === ic }), icon(ic), h('span', { class: 'visually-hidden', text: ic }))));
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  return new Promise((resolve) => {
    const form = h('form', { class: 'sheet__panel sheet__panel--modal', novalidate: true },
      h('div', { class: 'sheet__header' },
        h('button', { type: 'button', class: 'btn btn--ghost btn--sm', text: 'Voltar', onclick: () => dialog.close() }),
        h('h2', { text: c ? 'Editar categoria' : 'Nova categoria' }), h('span')),
      h('div', { class: 'sheet__body' },
        field({ id: 'cat-nome', label: 'Nome', input: name }),
        field({ id: 'cat-tipo', label: 'Usada em', input: kind }),
        h('fieldset', { class: 'field' }, h('legend', { class: 'field__label', text: 'Ícone' }), iconGrid),
        error,
        c && h('div', { class: 'sheet__extra' },
          h('button', {
            type: 'button', class: 'btn btn--secondary btn--block', text: c.archivedAt ? 'Desarquivar' : 'Arquivar (some dos formulários)',
            onclick: async () => { try { await updateCategory(c.id, { archivedAt: c.archivedAt ? null : new Date().toISOString() }); dialog.close(); } catch (e) { error.textContent = e.message; error.hidden = false; } },
          }),
          h('button', {
            type: 'button', class: 'btn btn--danger btn--block', text: 'Excluir',
            onclick: async () => {
              try { await deleteCategory(c.id); dialog.close(); toast('Categoria excluída.'); } catch (e) { error.textContent = e.code === 'CATEGORY_IN_USE' ? 'Essa categoria tem movimentações, orçamentos ou recorrências. Arquive em vez de excluir.' : e.message; error.hidden = false; }
            },
          }),
        ),
      ),
      h('div', { class: 'sheet__footer' }, h('button', { class: 'btn btn--primary btn--block', type: 'submit', text: 'Salvar' })),
    );
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        if (!name.value.trim()) throw new Error('Dê um nome para a categoria.');
        const payload = { name: name.value.trim(), icon: form.querySelector('input[name=cat-icone]:checked')?.value || 'grid' };
        if (c) await updateCategory(c.id, payload);
        else await createCategory({ ...payload, kind: kind.value });
        dialog.close();
        toast('Categoria salva.');
      } catch (err) {
        error.textContent = err.code === 'CONFLICT' ? 'Já existe uma categoria com esse nome.' : err.message;
        error.hidden = false;
      }
    });
    dialog.replaceChildren(h('div', { class: 'sheet__backdrop', onclick: () => dialog.close() }), form);
    dialog.addEventListener('close', () => resolve(), { once: true });
    dialog.showModal();
    name.focus();
  });
}

/** CSV com BOM, separador ";" e proteção contra fórmula (= + - @ no começo do texto). */
export function exportCsv(rows, filename) {
  const esc = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Situação', 'Forma de pagamento', 'Valor', 'Imprevisto', 'Observação'];
  const lines = rows
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [
      formatBR(t.date),
      esc(t.description),
      esc(categoryById(t.categoryId)?.name || ''),
      t.type === 'INCOME' ? 'Receita' : 'Despesa',
      STATUS_LABEL[t.status],
      PAYMENT_LABEL[t.paymentMethod] || '',
      ((t.type === 'INCOME' ? 1 : -1) * t.amountCents / 100).toFixed(2).replace('.', ','),
      t.isUnexpected ? 'Sim' : 'Não',
      esc(t.notes || ''),
    ].join(';'));
  download(filename, '﻿' + [head.join(';'), ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  toast(`${rows.length} movimentações exportadas.`);
}

function backupDownload() {
  const json = buildBackup();
  download(`troco-certo-backup-${state.today}.json`, JSON.stringify(json, null, 2), 'application/json');
  toast('Backup baixado.');
}

function backupRestore() {
  const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  document.body.append(input);
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.remove();
    if (!file) return;
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('Arquivo maior que 5 MB.');
      const json = JSON.parse(await file.text());
      const counts = describeBackup(json);
      await confirmDialog({
        title: 'Restaurar backup',
        text: `Isso troca TODOS os seus dados atuais pelos do arquivo: ${counts.transactions} movimentações, ${counts.categories} categorias, ${counts.goals} metas, ${counts.budgets} orçamentos e ${counts.recurringRules} recorrências. Não dá para desfazer.`,
        confirmLabel: 'Substituir meus dados',
        onConfirm: async () => { await restoreBackup(json); toast('Backup restaurado.'); },
      });
    } catch (e) {
      toastError(e instanceof SyntaxError ? new Error('Esse arquivo não é um JSON válido.') : e);
    }
  });
  input.click();
}

function removeAccount(onSignOut) {
  const local = state.store.mode === 'local';
  const confirmInput = h('input', { class: 'input', id: 'aj-confirma', autocomplete: 'off', placeholder: 'EXCLUIR' });
  openDialog({
    title: local ? 'Apagar dados' : 'Excluir conta',
    danger: true,
    submitLabel: local ? 'Apagar tudo' : 'Excluir minha conta',
    body: h('div', { class: 'dialog-stack' },
      h('p', { class: 'dialog-text', text: 'Todas as movimentações, metas, orçamentos e categorias serão apagados para sempre.' }),
      field({ id: 'aj-confirma', label: 'Digite EXCLUIR para confirmar', input: confirmInput }),
    ),
    onSubmit: async () => {
      if (confirmInput.value.trim().toUpperCase() !== 'EXCLUIR') throw new Error('Digite EXCLUIR para confirmar.');
      await deleteAccount();
      await state.store.signOut().catch(() => {});
      onSignOut(true);
    },
  }).catch(toastError);
}

function faq() {
  const item = (q, ...answer) => h('details', null, h('summary', null, q, icon('chev-down', 'icon--sm')), h('div', { class: 'faq__answer' }, answer));
  return h('div', { class: 'list-group' },
    h('h2', { class: 'list-group__title', text: 'Perguntas e respostas' }),
    h('div', { class: 'faq' },
      item('Como é calculado o “Livre pra gastar”?',
        h('p', { text: 'Começamos pelo que você tem, tiramos o que está guardado em metas e o que ainda vai vencer até o fim do mês. Se você tem orçamento, ficamos com o menor dos dois valores.' }),
        h('code', { text: 'Saldo − Metas = Disponível\nDisponível − Compromissos = Dinheiro livre\nLivre pra gastar = menor entre\n  Dinheiro livre e Restante do orçamento' }),
        h('p', { text: 'O valor por dia é esse número dividido pelos dias que faltam no mês, contando hoje.' })),
      item('Guardar numa meta é uma despesa?', h('p', { text: 'Não. O dinheiro continua no seu saldo total, só deixa de aparecer como disponível. Resgatar faz o caminho de volta.' })),
      item('O que é um imprevisto?', h('p', { text: 'Uma despesa que você não esperava, como farmácia ou conserto. Ela desconta do saldo normalmente e aparece em destaque na Carteira e no Extrato.' })),
      item('Por que algo aparece como pendente ou previsto?', h('p', { text: 'É uma conta que ainda vai vencer (ou uma ocorrência de recorrência). Não mexe no saldo até você marcar como paga, mas já reduz o “Livre pra gastar”.' })),
      item('Onde meus dados ficam guardados?',
        h('p', { text: state.store.mode === 'local'
          ? 'No modo local, só neste navegador. Limpar os dados do site apaga tudo, então baixe um backup de vez em quando.'
          : 'No banco de dados do Troco Certo (Supabase). Cada conta só enxerga os próprios dados, e não há integração com bancos.' })),
    ),
  );
}
