// Tabelas conhecidas pelo app e conversão camelCase <-> snake_case.

export const TABLES = [
  'categories',
  'recurring_rules',
  'installment_plans',
  'transactions',
  'budgets',
  'budget_items',
  'goals',
  'goal_movements',
];

/** Nome da tabela → chave no snapshot (budget_items → budgetItems). */
export const tableKey = (table) => table.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

const toSnakeKey = (k) => k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase());
const toCamelKey = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

export function toSnake(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[toSnakeKey(k)] = v;
  return out;
}

export function toCamel(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[toCamelKey(k)] = v;
  return out;
}

export const DEFAULT_CATEGORIES = [
  ['Alimentação', 'EXPENSE', 'food'],
  ['Transporte', 'EXPENSE', 'car'],
  ['Esporte', 'EXPENSE', 'ball'],
  ['Entretenimento e lazer', 'EXPENSE', 'ticket'],
  ['Contas', 'EXPENSE', 'receipt'],
  ['Saúde', 'EXPENSE', 'heart'],
  ['Educação', 'EXPENSE', 'book'],
  ['Moradia', 'EXPENSE', 'home'],
  ['Outros', 'EXPENSE', 'grid'],
  ['Salário', 'INCOME', 'briefcase'],
  ['Freelance', 'INCOME', 'laptop'],
  ['Outros', 'INCOME', 'grid'],
  ['Economia', 'BOTH', 'coins'],
];

export function emptySnapshot(profile) {
  const snap = { profile };
  for (const t of TABLES) snap[tableKey(t)] = [];
  return snap;
}

/** Erro com código e mensagem em PT-BR, no formato do contrato da API. */
export class AppError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details;
  }
}
