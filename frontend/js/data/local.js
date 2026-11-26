// Modo local: mesma interface do Supabase, guardando tudo no localStorage deste navegador.
// Serve para usar o app (e o deploy da Vercel) antes de configurar o banco.

import { AppError, DEFAULT_CATEGORIES, TABLES, emptySnapshot, tableKey } from './schema.js';
import { addMonthsToDate } from '../domain/dates.js';
import { splitCents } from '../domain/money.js';

const KEY = 'troco-certo:local:v1';

const uuid = () =>
  globalThis.crypto?.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

export class LocalStore {
  constructor() {
    this.mode = 'local';
    this.db = this.read();
  }

  read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      /* armazenamento bloqueado: segue só em memória */
    }
    return { session: false, snapshot: null };
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.db));
    } catch {
      /* sem armazenamento: os dados vivem só nesta aba */
    }
  }

  get hasLocalProfile() {
    return Boolean(this.db.snapshot?.profile);
  }

  get localProfileName() {
    return this.db.snapshot?.profile?.name || '';
  }

  async getUser() {
    if (!this.db.session || !this.db.snapshot) return null;
    const p = this.db.snapshot.profile;
    return { id: p.id, email: p.email || '' };
  }

  onAuthChange() {}

  /** Cria (ou retoma) o perfil local. */
  async startLocal({ name, openingBalanceCents = 0 }) {
    if (!this.db.snapshot) {
      const id = uuid();
      const now = new Date().toISOString();
      const snap = emptySnapshot({ id, name, email: '', openingBalanceCents, timezone: 'America/Sao_Paulo', createdAt: now });
      snap.categories = DEFAULT_CATEGORIES.map(([n, kind, icon]) => ({
        id: uuid(), userId: id, name: n, kind, icon, color: null, isDefault: true, archivedAt: null, createdAt: now,
      }));
      this.db.snapshot = snap;
    }
    this.db.session = true;
    this.save();
    return this.getUser();
  }

  async signOut() {
    this.db.session = false;
    this.save();
  }

  async load() {
    if (!this.db.snapshot) throw new AppError('UNAUTHENTICATED', 'Sessão encerrada.');
    const snap = structuredClone(this.db.snapshot);
    for (const t of TABLES) snap[tableKey(t)] ||= [];
    return snap;
  }

  rows(table) {
    const key = tableKey(table);
    this.db.snapshot[key] ||= [];
    return this.db.snapshot[key];
  }

  check(table, row) {
    const snap = this.db.snapshot;
    if (row.categoryId) {
      const cat = snap.categories.find((c) => c.id === row.categoryId);
      if (!cat) throw new AppError('NOT_FOUND', 'Categoria não encontrada.');
      const type = table === 'installment_plans' ? 'EXPENSE' : row.type;
      if ((table === 'transactions' || table === 'recurring_rules' || table === 'installment_plans') && type && cat.kind !== 'BOTH' && cat.kind !== type) {
        throw new AppError('CATEGORY_KIND_MISMATCH', 'Essa categoria não serve para esse tipo de movimentação.');
      }
    }
    if (table === 'goal_movements' && row.kind === 'WITHDRAW') {
      const saved = snap.goalMovements
        .filter((m) => m.goalId === row.goalId)
        .reduce((s, m) => s + (m.kind === 'DEPOSIT' ? m.amountCents : -m.amountCents), 0);
      if (row.amountCents > saved) throw new AppError('INSUFFICIENT_GOAL_BALANCE', 'O resgate é maior que o valor guardado na meta.');
    }
    if (table === 'transactions' && !(row.amountCents >= 1 && row.amountCents <= 2_000_000_000)) {
      throw new AppError('VALIDATION_ERROR', 'O valor precisa ser maior que zero.');
    }
  }

  async insert(table, input) {
    const list = Array.isArray(input) ? input : [input];
    const now = new Date().toISOString();
    const userId = this.db.snapshot.profile.id;
    const out = list.map((r) => ({ id: uuid(), userId, createdAt: now, ...r }));
    out.forEach((r) => this.check(table, r));
    if (table === 'transactions') {
      const keys = new Set(this.rows(table).map((t) => t.occurrenceKey).filter(Boolean));
      for (const r of out) {
        if (r.occurrenceKey && keys.has(r.occurrenceKey)) throw new AppError('CONFLICT', 'Essa ocorrência já existe.');
      }
    }
    this.rows(table).push(...out);
    this.save();
    return Array.isArray(input) ? out : out[0];
  }

  /** Insere ignorando ocorrências que já existem (mesmo occurrenceKey). */
  async insertIgnore(table, list) {
    const keys = new Set(this.rows(table).map((t) => t.occurrenceKey).filter(Boolean));
    const fresh = list.filter((r) => !keys.has(r.occurrenceKey));
    if (!fresh.length) return [];
    return this.insert(table, fresh);
  }

  async update(table, id, patch) {
    return (await this.updateMany(table, [id], patch))[0];
  }

  async updateMany(table, ids, patch) {
    const set = new Set(ids);
    const changed = [];
    for (const row of this.rows(table)) {
      if (!set.has(row.id)) continue;
      const next = { ...row, ...patch };
      this.check(table, next);
      Object.assign(row, patch, { updatedAt: new Date().toISOString() });
      changed.push(row);
    }
    if (ids.length && !changed.length) throw new AppError('NOT_FOUND', 'Item não encontrado.');
    this.save();
    return changed;
  }

  async remove(table, id) {
    return this.removeMany(table, [id]);
  }

  async removeMany(table, ids) {
    const set = new Set(ids);
    const snap = this.db.snapshot;
    if (table === 'categories') {
      const inUse = [...snap.transactions, ...snap.budgetItems, ...snap.recurringRules, ...snap.installmentPlans].some((r) => set.has(r.categoryId));
      if (inUse) throw new AppError('CATEGORY_IN_USE', 'Essa categoria tem movimentações. Arquive em vez de excluir.');
    }
    const key = tableKey(table);
    snap[key] = snap[key].filter((r) => !set.has(r.id));
    // cascatas equivalentes às do banco
    if (table === 'goals') snap.goalMovements = snap.goalMovements.filter((m) => !set.has(m.goalId));
    if (table === 'budgets') snap.budgetItems = snap.budgetItems.filter((i) => !set.has(i.budgetId));
    if (table === 'installment_plans') snap.transactions = snap.transactions.filter((t) => !set.has(t.installmentPlanId));
    if (table === 'recurring_rules') for (const t of snap.transactions) if (set.has(t.recurringRuleId)) t.recurringRuleId = null;
    this.save();
  }

  async updateProfile(patch) {
    Object.assign(this.db.snapshot.profile, patch);
    this.save();
    return this.db.snapshot.profile;
  }

  async rpc(name, args) {
    if (name === 'create_installment_plan') {
      const plan = await this.insert('installment_plans', {
        categoryId: args.p_category_id,
        description: args.p_description.trim(),
        totalCents: args.p_total_cents,
        installmentsCount: args.p_count,
        firstDueDate: args.p_first_due_date,
        paymentMethod: args.p_payment_method,
        canceledAt: null,
      });
      const parts = splitCents(args.p_total_cents, args.p_count);
      await this.insert(
        'transactions',
        parts.map((amountCents, i) => ({
          categoryId: args.p_category_id,
          type: 'EXPENSE',
          description: `${args.p_description.trim().slice(0, 110)} (${i + 1}/${args.p_count})`,
          amountCents,
          date: addMonthsToDate(args.p_first_due_date, i),
          status: i === 0 ? args.p_first_status : 'PENDING',
          paymentMethod: args.p_payment_method,
          notes: args.p_notes || null,
          isUnexpected: Boolean(args.p_is_unexpected) && i === 0,
          installmentPlanId: plan.id,
          installmentNumber: i + 1,
          occurrenceKey: `inst:${plan.id}:${i + 1}`,
        })),
      );
      return plan.id;
    }
    if (name === 'delete_my_account') {
      this.db = { session: false, snapshot: null };
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* nada a apagar */
      }
      return null;
    }
    throw new AppError('NOT_FOUND', `Função ${name} não existe no modo local.`);
  }
}
