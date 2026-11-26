// Testes das regras de negócio (node --test). Rodar: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCents, parseMoney, percentBp, splitCents } from '../frontend/js/domain/money.js';
import { addMonthsToDate, diffDays, lastDayOfMonth } from '../frontend/js/domain/dates.js';
import { budgetView, monthSummary, spendable, statement } from '../frontend/js/domain/finance.js';
import { missingOccurrences, occurrencesBetween } from '../frontend/js/domain/recurrence.js';

const cat = (id, kind) => ({ id, name: id, kind, icon: 'grid' });
const tx = (o) => ({ id: Math.random().toString(36).slice(2), status: 'POSTED', paymentMethod: 'PIX', isUnexpected: false, createdAt: '2026-11-01T00:00:00Z', ...o });

/** Exemplo de referência da seção 8.2 do documento de arquitetura. */
function exemplo() {
  return {
    profile: { openingBalanceCents: 0, timezone: 'America/Sao_Paulo' },
    categories: [cat('salario', 'INCOME'), cat('moradia', 'EXPENSE'), cat('alimentacao', 'EXPENSE'), cat('lazer', 'EXPENSE'), cat('outros', 'EXPENSE')],
    transactions: [
      tx({ type: 'INCOME', categoryId: 'salario', description: 'Salário', amountCents: 330000, date: '2026-11-05' }),
      tx({ type: 'EXPENSE', categoryId: 'alimentacao', description: 'Mercado', amountCents: 30000, date: '2026-11-08' }),
      tx({ type: 'EXPENSE', categoryId: 'moradia', description: 'Aluguel', amountCents: 120000, date: '2026-11-15', status: 'PENDING' }),
      tx({ type: 'EXPENSE', categoryId: 'lazer', description: 'Netflix', amountCents: 5590, date: '2026-11-18', status: 'PENDING', recurringRuleId: 'r1', occurrenceKey: 'rec:r1:2026-11-18' }),
      tx({ type: 'EXPENSE', categoryId: 'outros', description: 'Fone (3/10)', amountCents: 15000, date: '2026-11-25', status: 'PENDING', installmentPlanId: 'p1', installmentNumber: 3, occurrenceKey: 'inst:p1:3' }),
    ],
    budgets: [{ id: 'b1', month: '2026-11-01', totalLimitCents: 200000 }],
    budgetItems: [{ id: 'i1', budgetId: 'b1', categoryId: 'moradia', limitCents: 125000 }],
    goals: [{ id: 'g1', name: 'Notebook', targetCents: 400000, archivedAt: null }],
    goalMovements: [{ id: 'm1', goalId: 'g1', kind: 'DEPOSIT', amountCents: 50000, date: '2026-11-06' }],
    recurringRules: [],
    installmentPlans: [],
  };
}

test('exemplo 8.2: livre pra gastar = R$ 294,10, limitado pelo orçamento, R$ 14,70 por dia', () => {
  const sp = spendable(exemplo(), '2026-11-11');
  assert.equal(sp.saldoTotal, 300000);
  assert.equal(sp.reservado, 50000);
  assert.equal(sp.disponivel, 250000);
  assert.equal(sp.compromissos, 140590);
  assert.equal(sp.dinheiroLivre, 109410);
  assert.equal(sp.orcamentoRestante, 29410);
  assert.equal(sp.livreParaGastar, 29410);
  assert.equal(sp.limitadoPor, 'ORCAMENTO');
  assert.equal(sp.diasRestantes, 20);
  assert.equal(sp.porDia, 1470);
});

test('sem orçamento, limita pelo saldo e nunca fica negativo', () => {
  const d = exemplo();
  d.budgets = [];
  assert.equal(spendable(d, '2026-11-11').livreParaGastar, 109410);
  assert.equal(spendable(d, '2026-11-11').limitadoPor, 'SALDO');
  d.transactions.push(tx({ type: 'EXPENSE', categoryId: 'moradia', description: 'Grande', amountCents: 999999, date: '2026-11-20', status: 'PENDING' }));
  assert.equal(spendable(d, '2026-11-11').livreParaGastar, 0);
});

test('despesa efetivada não entra em compromissos; cancelada é ignorada; aporte em meta não muda saldo total', () => {
  const d = exemplo();
  d.transactions[2].status = 'POSTED';
  d.transactions[2].date = '2026-11-10';
  const sp = spendable(d, '2026-11-11');
  assert.equal(sp.saldoTotal, 180000);
  assert.equal(sp.compromissos, 20590);
  d.transactions[3].status = 'CANCELED';
  assert.equal(spendable(d, '2026-11-11').compromissos, 15000);
  d.goalMovements.push({ id: 'm2', goalId: 'g1', kind: 'DEPOSIT', amountCents: 10000, date: '2026-11-11' });
  assert.equal(spendable(d, '2026-11-11').saldoTotal, 180000);
});

test('orçamento: status OK / ATENCAO / ESTOURADO', () => {
  const v = budgetView(exemplo(), '2026-11');
  assert.equal(v.used, 170590);
  assert.equal(v.bp, 8529);
  assert.equal(v.status, 'ATENCAO');
  assert.equal(v.items[0].status, 'ATENCAO'); // moradia 1200/1250 = 96%
});

test('resumo do mês e extrato agrupado com saldo do dia', () => {
  const d = exemplo();
  const s = monthSummary(d, '2026-11');
  assert.equal(s.savings, 300000);
  const st = statement(d, '2026-11-11', { month: '2026-11' });
  assert.equal(st.groups[0].date, '2026-11-25');
  assert.equal(st.groups.find((g) => g.date === '2026-11-15').balance, 180000);
  assert.equal(st.groups.find((g) => g.date === '2026-11-08').balance, 300000);
});

test('dinheiro: parcelas somam o total, parse e formatação', () => {
  assert.deepEqual(splitCents(1000, 3), [334, 333, 333]);
  assert.equal(splitCents(150001, 10).reduce((a, b) => a + b, 0), 150001);
  assert.equal(parseMoney('1.234,56'), 123456);
  assert.equal(parseMoney('R$ 12'), 1200);
  assert.equal(parseMoney('12.5'), 1250);
  assert.equal(parseMoney('1.234'), 123400);
  assert.ok(Number.isNaN(parseMoney('abc')));
  assert.equal(formatCents(123456), 'R$ 1.234,56');
  assert.equal(formatCents(-500, { sign: true }), '− R$ 5,00');
  assert.equal(percentBp(1705, 2000), 8525);
  assert.equal(percentBp(1, 0), null);
});

test('datas: dia 31 em fevereiro vira o último dia; diferença de dias', () => {
  assert.equal(addMonthsToDate('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsToDate('2026-01-31', 2), '2026-03-31');
  assert.equal(addMonthsToDate('2028-01-31', 1), '2028-02-29');
  assert.equal(lastDayOfMonth('2026-11'), '2026-11-30');
  assert.equal(diffDays('2026-11-11', '2026-11-30'), 19);
});

test('recorrência: mensal no dia 31 e materialização idempotente', () => {
  const rule = { id: 'r9', frequency: 'MONTHLY', interval: 1, dayOfMonth: 31, startDate: '2026-01-31', active: true, categoryId: 'x', type: 'EXPENSE', description: 'Conta', amountCents: 100, paymentMethod: 'PIX' };
  assert.deepEqual(occurrencesBetween(rule, '2026-01-01', '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  const data = { transactions: [], recurringRules: [rule] };
  const first = missingOccurrences(data, '2026-03-10');
  assert.equal(first.length, 4); // jan, fev, mar e abr (horizonte = fim do mês seguinte)
  data.transactions = first;
  assert.equal(missingOccurrences(data, '2026-03-10').length, 0);
  const weekly = { ...rule, frequency: 'WEEKLY', startDate: '2026-11-02', dayOfMonth: null };
  assert.deepEqual(occurrencesBetween(weekly, '2026-11-01', '2026-11-20'), ['2026-11-02', '2026-11-09', '2026-11-16']);
});
