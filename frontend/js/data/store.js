// Estado do app + operações. As telas só leem `state.data` e chamam as ações daqui.

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config.js';
import { LocalStore } from './local.js';
import { SupabaseStore } from './supabase.js';
import { AppError } from './schema.js';
import { missingOccurrences } from '../domain/recurrence.js';
import { monthOf, todayISO } from '../domain/dates.js';

export const state = {
  store: null,
  user: null,
  data: null,
  today: todayISO(),
  month: monthOf(todayISO()),
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
const emit = () => listeners.forEach((fn) => fn(state));

export function createStore() {
  const configured = SUPABASE_URL && SUPABASE_ANON_KEY;
  if (configured && window.supabase?.createClient) {
    state.store = new SupabaseStore(SUPABASE_URL, SUPABASE_ANON_KEY);
  } else {
    state.store = new LocalStore();
  }
  return state.store;
}

/** Recarrega tudo do banco e gera as ocorrências de recorrência que faltam. */
export async function refresh({ materialize = true } = {}) {
  const store = state.store;
  let data = await store.load();
  state.today = todayISO(data.profile.timezone || 'America/Sao_Paulo');
  if (materialize) {
    const missing = missingOccurrences(data, state.today);
    if (missing.length) {
      await store.insertIgnore('transactions', missing);
      data = await store.load();
    }
  }
  state.data = data;
  emit();
  return data;
}

async function run(fn) {
  const result = await fn(state.store);
  await refresh();
  return result;
}

export const categoryById = (id) => state.data?.categories.find((c) => c.id === id) || null;

export function categoriesFor(type, { includeArchived = false } = {}) {
  return (state.data?.categories || []).filter(
    (c) => (includeArchived || !c.archivedAt) && (c.kind === 'BOTH' || c.kind === type),
  );
}

// ---------------------------------------------------------------------------
// Movimentações
// ---------------------------------------------------------------------------

/**
 * Cria a partir do formulário "Nova movimentação".
 * repeat → vira regra recorrente; installments → compra parcelada.
 */
export function saveNewTransaction(form) {
  return run(async (store) => {
    const base = {
      categoryId: form.categoryId,
      type: form.type,
      description: form.description.trim(),
      amountCents: form.amountCents,
      date: form.date,
      status: form.status,
      paymentMethod: form.paymentMethod,
      notes: form.notes?.trim() || null,
      isUnexpected: form.type === 'EXPENSE' && Boolean(form.isUnexpected),
    };

    if (form.installments && form.type === 'EXPENSE') {
      if (!(form.installmentsCount >= 2 && form.installmentsCount <= 72)) throw new AppError('VALIDATION_ERROR', 'Escolha de 2 a 72 parcelas.');
      if (form.amountCents < form.installmentsCount) throw new AppError('VALIDATION_ERROR', 'O valor total é pequeno demais para tantas parcelas.');
      return store.rpc('create_installment_plan', {
        p_category_id: base.categoryId,
        p_description: base.description,
        p_total_cents: base.amountCents,
        p_count: form.installmentsCount,
        p_first_due_date: base.date,
        p_payment_method: base.paymentMethod,
        p_first_status: base.status,
        p_is_unexpected: base.isUnexpected,
        p_notes: base.notes,
      });
    }

    if (form.repeat) {
      const rule = await store.insert('recurring_rules', {
        categoryId: base.categoryId,
        kind: form.recurringKind || 'OTHER',
        type: base.type,
        description: base.description,
        amountCents: base.amountCents,
        paymentMethod: base.paymentMethod,
        frequency: form.frequency || 'MONTHLY',
        interval: 1,
        dayOfMonth: form.frequency === 'MONTHLY' ? Number(base.date.slice(8, 10)) : null,
        startDate: base.date,
        endDate: form.endDate || null,
        active: true,
      });
      // a primeira ocorrência respeita o "já paguei"; as outras nascem pendentes
      await store.insertIgnore('transactions', [
        { ...base, recurringRuleId: rule.id, occurrenceKey: `rec:${rule.id}:${base.date}` },
      ]);
      return rule;
    }

    return store.insert('transactions', base);
  });
}

export function updateTransaction(id, patch) {
  return run((store) => store.update('transactions', id, patch));
}

export function settleTransaction(id, date) {
  const patch = { status: 'POSTED' };
  if (date) patch.date = date;
  return run((store) => store.update('transactions', id, patch));
}

/** Ocorrência gerada (recorrência/parcela) vira CANCELED para não ser recriada. */
export function deleteTransaction(tx) {
  return run((store) =>
    tx.occurrenceKey ? store.update('transactions', tx.id, { status: 'CANCELED' }) : store.remove('transactions', tx.id),
  );
}

export function restoreTransaction(tx) {
  return run((store) => {
    if (tx.occurrenceKey) return store.update('transactions', tx.id, { status: tx.status });
    const { id, userId, createdAt, updatedAt, ...rest } = tx;
    return store.insert('transactions', rest);
  });
}

// ---------------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------------

export function saveBudget(month, totalLimitCents, items) {
  return run(async (store) => {
    const monthDate = `${month}-01`;
    let budget = state.data.budgets.find((b) => b.month === monthDate);
    if (budget) budget = await store.update('budgets', budget.id, { totalLimitCents });
    else budget = await store.insert('budgets', { month: monthDate, totalLimitCents });
    const old = state.data.budgetItems.filter((i) => i.budgetId === budget.id).map((i) => i.id);
    await store.removeMany('budget_items', old);
    const rows = items.filter((i) => i.limitCents != null && i.limitCents >= 0).map((i) => ({ budgetId: budget.id, categoryId: i.categoryId, limitCents: i.limitCents }));
    if (rows.length) await store.insert('budget_items', rows);
    return budget;
  });
}

export function copyBudget(fromMonth, toMonth) {
  const src = state.data.budgets.find((b) => b.month === `${fromMonth}-01`);
  if (!src) throw new AppError('NOT_FOUND', 'O mês anterior não tem orçamento para copiar.');
  const items = state.data.budgetItems.filter((i) => i.budgetId === src.id).map((i) => ({ categoryId: i.categoryId, limitCents: i.limitCents }));
  return saveBudget(toMonth, src.totalLimitCents, items);
}

export function deleteBudget(month) {
  const b = state.data.budgets.find((x) => x.month === `${month}-01`);
  if (!b) return Promise.resolve();
  return run((store) => store.remove('budgets', b.id));
}

// ---------------------------------------------------------------------------
// Metas
// ---------------------------------------------------------------------------

export function createGoal(goal) {
  return run((store) => store.insert('goals', goal));
}

export function updateGoal(id, patch) {
  return run((store) => store.update('goals', id, patch));
}

export function addGoalMovement(goalId, kind, amountCents, note) {
  return run((store) => store.insert('goal_movements', { goalId, kind, amountCents, date: state.today, note: note || null }));
}

/** Excluir meta com saldo exige liberar o dinheiro (o histórico some junto). */
export function deleteGoal(id) {
  return run((store) => store.remove('goals', id));
}

// ---------------------------------------------------------------------------
// Recorrências e parcelas
// ---------------------------------------------------------------------------

export function setRuleActive(rule, active) {
  return run(async (store) => {
    await store.update('recurring_rules', rule.id, { active });
    const future = state.data.transactions.filter((t) => t.recurringRuleId === rule.id && t.date > state.today);
    if (!active) {
      await store.updateMany('transactions', future.filter((t) => t.status === 'PENDING').map((t) => t.id), { status: 'CANCELED' });
    } else {
      await store.updateMany('transactions', future.filter((t) => t.status === 'CANCELED').map((t) => t.id), { status: 'PENDING' });
    }
  });
}

export function deleteRule(rule) {
  return run(async (store) => {
    const pending = state.data.transactions.filter((t) => t.recurringRuleId === rule.id && t.status !== 'POSTED');
    await store.removeMany('transactions', pending.map((t) => t.id));
    await store.remove('recurring_rules', rule.id);
  });
}

export function cancelInstallmentPlan(plan) {
  return run(async (store) => {
    const pending = state.data.transactions.filter((t) => t.installmentPlanId === plan.id && t.status === 'PENDING');
    await store.updateMany('transactions', pending.map((t) => t.id), { status: 'CANCELED' });
    await store.update('installment_plans', plan.id, { canceledAt: new Date().toISOString() });
  });
}

// ---------------------------------------------------------------------------
// Categorias e perfil
// ---------------------------------------------------------------------------

export function createCategory(cat) {
  return run((store) => store.insert('categories', { isDefault: false, ...cat }));
}

export function updateCategory(id, patch) {
  return run((store) => store.update('categories', id, patch));
}

export function deleteCategory(id) {
  return run((store) => store.remove('categories', id));
}

export function updateProfile(patch) {
  return run((store) => store.updateProfile(patch));
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

const BACKUP_ORDER = ['categories', 'recurringRules', 'installmentPlans', 'transactions', 'budgets', 'budgetItems', 'goals', 'goalMovements'];
const TABLE_OF = {
  categories: 'categories', recurringRules: 'recurring_rules', installmentPlans: 'installment_plans', transactions: 'transactions',
  budgets: 'budgets', budgetItems: 'budget_items', goals: 'goals', goalMovements: 'goal_movements',
};

export function buildBackup() {
  const d = state.data;
  const strip = ({ userId, ...rest }) => rest;
  const out = { schemaVersion: 1, app: 'troco-certo', exportedAt: new Date().toISOString(), profile: { name: d.profile.name, openingBalanceCents: d.profile.openingBalanceCents, timezone: d.profile.timezone } };
  for (const k of BACKUP_ORDER) out[k] = d[k].map(strip);
  return out;
}

export function describeBackup(json) {
  if (!json || json.app !== 'troco-certo' || json.schemaVersion !== 1) throw new AppError('VALIDATION_ERROR', 'Esse arquivo não é um backup do Troco Certo.');
  for (const k of BACKUP_ORDER) if (!Array.isArray(json[k])) throw new AppError('VALIDATION_ERROR', `Backup incompleto: faltou "${k}".`);
  return Object.fromEntries(BACKUP_ORDER.map((k) => [k, json[k].length]));
}

const uuid = () => crypto.randomUUID();

/** Substitui todos os dados pelos do backup, gerando IDs novos e remapeando as referências. */
export function restoreBackup(json) {
  describeBackup(json);
  return run(async (store) => {
    const d = state.data;
    for (const k of [...BACKUP_ORDER].reverse()) {
      if (k === 'goalMovements' || k === 'budgetItems') continue; // caem em cascata
      await store.removeMany(TABLE_OF[k], d[k].map((r) => r.id));
    }
    const map = new Map();
    const id = (old) => (old ? (map.get(old) || map.set(old, uuid()).get(old)) : null);
    const refs = ['categoryId', 'recurringRuleId', 'installmentPlanId', 'budgetId', 'goalId'];
    for (const k of BACKUP_ORDER) {
      const rows = json[k].map(({ createdAt, updatedAt, ...r }) => {
        const out = { ...r, id: id(r.id) };
        for (const ref of refs) if (ref in r) out[ref] = id(r[ref]);
        if (out.occurrenceKey) out.occurrenceKey = out.occurrenceKey.replace(/(rec|inst):([0-9a-f-]{36})/, (_, p, old) => `${p}:${id(old)}`);
        return out;
      });
      if (rows.length) await store.insert(TABLE_OF[k], rows);
    }
    if (json.profile) await store.updateProfile({ name: json.profile.name, openingBalanceCents: json.profile.openingBalanceCents, timezone: json.profile.timezone });
  });
}

export async function deleteAccount() {
  await state.store.rpc('delete_my_account');
  state.user = null;
  state.data = null;
}
