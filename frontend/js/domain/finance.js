// Fórmulas do produto (seção 8 do documento de arquitetura).
// Funções puras: recebem os dados já carregados e devolvem números em centavos.

import { addDays, addMonths, daysInMonth, diffDays, lastDayOfMonth, monthOf, monthRange } from './dates.js';
import { percentBp } from './money.js';

const sign = (t) => (t.type === 'INCOME' ? t.amountCents : -t.amountCents);
const notCanceled = (t) => t.status !== 'CANCELED';
const inMonth = (t, month) => t.date.slice(0, 7) === month;

export function goalSaved(data, goalId) {
  let saved = 0;
  for (const m of data.goalMovements) {
    if (m.goalId !== goalId) continue;
    saved += m.kind === 'DEPOSIT' ? m.amountCents : -m.amountCents;
  }
  return saved;
}

/** Saldo efetivado até uma data (inclusive). */
export function balanceAt(data, day) {
  let total = data.profile.openingBalanceCents || 0;
  for (const t of data.transactions) {
    if (t.status === 'POSTED' && t.date <= day) total += sign(t);
  }
  return total;
}

export function budgetFor(data, month) {
  return data.budgets.find((b) => b.month === `${month}-01`) || null;
}

/** Despesas do mês (efetivadas + pendentes) — base do orçamento. */
export function monthExpenseUsed(data, month, categoryId) {
  let used = 0;
  for (const t of data.transactions) {
    if (t.type !== 'EXPENSE' || !notCanceled(t) || !inMonth(t, month)) continue;
    if (categoryId && t.categoryId !== categoryId) continue;
    used += t.amountCents;
  }
  return used;
}

export function budgetStatus(bp) {
  if (bp == null) return 'NONE';
  if (bp < 8000) return 'OK';
  if (bp < 10000) return 'ATENCAO';
  return 'ESTOURADO';
}

/** "Quanto posso gastar?" — com a decomposição para a tela explicar o número. */
export function spendable(data, today, { until, includeExpectedIncome = false } = {}) {
  const month = monthOf(today);
  const end = until || lastDayOfMonth(month);

  const saldoTotal = balanceAt(data, today);
  let reservado = 0;
  for (const g of data.goals) if (!g.archivedAt) reservado += goalSaved(data, g.id);
  const disponivel = saldoTotal - reservado;

  let pendingExpenses = 0;
  let pendingIncome = 0;
  const commitments = [];
  for (const t of data.transactions) {
    if (t.status !== 'PENDING' || t.date > end) continue;
    if (t.type === 'EXPENSE') {
      pendingExpenses += t.amountCents;
      commitments.push(t);
    } else {
      pendingIncome += t.amountCents;
    }
  }
  const compromissos = pendingExpenses - (includeExpectedIncome ? pendingIncome : 0);
  const dinheiroLivre = Math.max(0, disponivel - compromissos);

  const budget = budgetFor(data, month);
  let livreParaGastar = dinheiroLivre;
  let limitadoPor = 'SALDO';
  let orcamentoRestante = null;
  if (budget && budget.totalLimitCents != null) {
    orcamentoRestante = budget.totalLimitCents - monthExpenseUsed(data, month);
    livreParaGastar = Math.max(0, Math.min(dinheiroLivre, orcamentoRestante));
    if (orcamentoRestante < dinheiroLivre) limitadoPor = 'ORCAMENTO';
  }

  const diasRestantes = Math.max(1, diffDays(today, end) + 1);
  return {
    saldoTotal,
    reservado,
    disponivel,
    compromissos,
    pendingIncome,
    commitments: commitments.sort((a, b) => a.date.localeCompare(b.date)),
    dinheiroLivre,
    orcamentoRestante,
    livreParaGastar,
    limitadoPor,
    diasRestantes,
    porDia: Math.floor(livreParaGastar / diasRestantes),
    fimDoPeriodo: end,
  };
}

export function monthSummary(data, month) {
  const s = { incomePosted: 0, incomePending: 0, expensePosted: 0, expensePending: 0, unexpectedCents: 0, unexpectedCount: 0 };
  for (const t of data.transactions) {
    if (!notCanceled(t) || !inMonth(t, month)) continue;
    const posted = t.status === 'POSTED';
    if (t.type === 'INCOME') s[posted ? 'incomePosted' : 'incomePending'] += t.amountCents;
    else s[posted ? 'expensePosted' : 'expensePending'] += t.amountCents;
    if (t.isUnexpected && t.type === 'EXPENSE') {
      s.unexpectedCents += t.amountCents;
      s.unexpectedCount += 1;
    }
  }
  s.savings = s.incomePosted - s.expensePosted;
  return s;
}

export function dashboard(data, today) {
  const month = monthOf(today);
  const sp = spendable(data, today);
  const summary = monthSummary(data, month);
  const budget = budgetView(data, month);
  const latest = data.transactions
    .filter((t) => t.status === 'POSTED' && t.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 5);
  const upcoming = data.transactions
    .filter((t) => t.status === 'PENDING' && t.date <= addDays(today, 30))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);
  const goals = data.goals.filter((g) => !g.archivedAt).map((g) => goalView(data, g));
  return { month, spendable: sp, summary, budget, latest, upcoming, goals };
}

export function goalView(data, goal) {
  const saved = goalSaved(data, goal.id);
  const bp = percentBp(saved, goal.targetCents);
  const movements = data.goalMovements
    .filter((m) => m.goalId === goal.id)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  return { ...goal, saved, bp: Math.min(bp ?? 0, 10000), rawBp: bp, remaining: Math.max(0, goal.targetCents - saved), movements };
}

/** Orçamento do mês com status por categoria (calculado a partir das transações). */
export function budgetView(data, month) {
  const budget = budgetFor(data, month);
  const used = monthExpenseUsed(data, month);
  const items = [];
  const withLimit = new Set();
  if (budget) {
    for (const item of data.budgetItems.filter((i) => i.budgetId === budget.id)) {
      const u = monthExpenseUsed(data, month, item.categoryId);
      const bp = percentBp(u, item.limitCents);
      withLimit.add(item.categoryId);
      items.push({ ...item, used: u, bp, status: item.limitCents === 0 ? (u > 0 ? 'ESTOURADO' : 'OK') : budgetStatus(bp), remaining: item.limitCents - u });
    }
  }
  const unplanned = [];
  const byCat = new Map();
  for (const t of data.transactions) {
    if (t.type !== 'EXPENSE' || !notCanceled(t) || !inMonth(t, month) || withLimit.has(t.categoryId)) continue;
    byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amountCents);
  }
  for (const [categoryId, u] of byCat) unplanned.push({ categoryId, used: u });
  items.sort((a, b) => (b.bp ?? 0) - (a.bp ?? 0));
  unplanned.sort((a, b) => b.used - a.used);
  const total = budget?.totalLimitCents ?? null;
  const bp = percentBp(used, total);
  return { budget, month, used, total, bp, status: total == null ? 'NONE' : budgetStatus(bp), remaining: total == null ? null : total - used, items, unplanned };
}

/** Extrato: filtra, agrupa por dia e calcula o saldo de cada dia. */
export function statement(data, today, filters) {
  const q = normalize(filters.q || '');
  const from = filters.from || `${filters.month}-01`;
  const to = filters.to || lastDayOfMonth(filters.month);
  const catNames = new Map(data.categories.map((c) => [c.id, normalize(c.name)]));
  const rows = data.transactions.filter((t) => {
    if (t.date < from || t.date > to) return false;
    if (filters.status ? t.status !== filters.status : t.status === 'CANCELED') return false;
    if (filters.type && t.type !== filters.type) return false;
    if (filters.categoryId && t.categoryId !== filters.categoryId) return false;
    if (filters.unexpected && !t.isUnexpected) return false;
    if (filters.paymentMethod && t.paymentMethod !== filters.paymentMethod) return false;
    if (q && !normalize(t.description).includes(q) && !(catNames.get(t.categoryId) || '').includes(q)) return false;
    return true;
  });
  rows.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''));

  const summary = { income: 0, expense: 0, pending: 0 };
  for (const t of rows) {
    if (t.status === 'POSTED') summary[t.type === 'INCOME' ? 'income' : 'expense'] += t.amountCents;
    else if (t.status === 'PENDING' && t.type === 'EXPENSE') summary.pending += t.amountCents;
  }
  summary.result = summary.income - summary.expense;

  const groups = [];
  for (const t of rows) {
    let g = groups[groups.length - 1];
    if (!g || g.date !== t.date) {
      g = { date: t.date, items: [], future: t.date > today };
      groups.push(g);
    }
    g.items.push(t);
  }
  for (const g of groups) g.balance = g.future ? projectedBalanceAt(data, today, g.date) : balanceAt(data, g.date);
  return { rows, groups, summary };
}

/** Saldo previsto num dia futuro: efetivado até hoje + tudo que vence até lá. */
export function projectedBalanceAt(data, today, day) {
  let total = balanceAt(data, today);
  for (const t of data.transactions) {
    if (!notCanceled(t) || t.date > day) continue;
    if (t.status === 'PENDING' || (t.status === 'POSTED' && t.date > today)) total += sign(t);
  }
  return total;
}

// ---------------------------------------------------------------------------
// Relatórios (formato de gráfico: labels + séries em centavos)
// ---------------------------------------------------------------------------

export function incomeVsExpense(data, months) {
  const income = months.map(() => 0);
  const expense = months.map(() => 0);
  const index = new Map(months.map((m, i) => [m, i]));
  for (const t of data.transactions) {
    if (t.status !== 'POSTED') continue;
    const i = index.get(t.date.slice(0, 7));
    if (i == null) continue;
    if (t.type === 'INCOME') income[i] += t.amountCents;
    else expense[i] += t.amountCents;
  }
  return {
    labels: months,
    series: [
      { key: 'income', label: 'Receitas', values: income },
      { key: 'expense', label: 'Despesas', values: expense },
    ],
    savings: months.map((_, i) => income[i] - expense[i]),
  };
}

/** Saldo no fim de cada mês (ou hoje, no mês corrente). */
export function balanceEvolution(data, months, today) {
  return months.map((m) => {
    const end = lastDayOfMonth(m);
    return balanceAt(data, end < today ? end : today);
  });
}

export function byCategory(data, month, type = 'EXPENSE', { includePending = false } = {}) {
  const totals = new Map();
  let total = 0;
  for (const t of data.transactions) {
    if (t.type !== type || !inMonth(t, month)) continue;
    if (t.status === 'CANCELED' || (!includePending && t.status !== 'POSTED')) continue;
    totals.set(t.categoryId, (totals.get(t.categoryId) || 0) + t.amountCents);
    total += t.amountCents;
  }
  const items = [...totals]
    .map(([categoryId, value]) => ({ categoryId, value, bp: percentBp(value, total) }))
    .sort((a, b) => b.value - a.value);
  return { total, items };
}

export function compareMonths(data, a, b) {
  const ca = byCategory(data, a);
  const cb = byCategory(data, b);
  const ids = new Set([...ca.items, ...cb.items].map((i) => i.categoryId));
  const rows = [...ids].map((categoryId) => {
    const va = ca.items.find((i) => i.categoryId === categoryId)?.value || 0;
    const vb = cb.items.find((i) => i.categoryId === categoryId)?.value || 0;
    return { categoryId, a: va, b: vb, diff: vb - va, bp: va > 0 ? Math.round(((vb - va) * 10000) / va) : null };
  });
  rows.sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
  return {
    rows,
    total: { a: ca.total, b: cb.total, diff: cb.total - ca.total, bp: ca.total > 0 ? Math.round(((cb.total - ca.total) * 10000) / ca.total) : null },
  };
}

/** Gasto acumulado dia a dia no mês (despesas efetivadas). Dias futuros ficam null. */
export function dailyCumulative(data, month, today) {
  const n = daysInMonth(month);
  const perDay = Array(n).fill(0);
  for (const t of data.transactions) {
    if (t.type !== 'EXPENSE' || t.status !== 'POSTED' || !inMonth(t, month)) continue;
    perDay[Number(t.date.slice(8, 10)) - 1] += t.amountCents;
  }
  const lastDay = monthOf(today) === month ? Number(today.slice(8, 10)) : month < monthOf(today) ? n : 0;
  let acc = 0;
  return perDay.map((v, i) => {
    acc += v;
    return i < lastDay ? acc : null;
  });
}

export function lastMonths(today, count) {
  return monthRange(monthOf(today), count);
}

export function previousMonth(month) {
  return addMonths(month, -1);
}

export function normalize(text) {
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
