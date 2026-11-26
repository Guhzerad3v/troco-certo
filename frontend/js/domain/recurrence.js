// Recorrências: quais datas uma regra gera e quais ocorrências ainda faltam criar.
// A chave rec:{regra}:{data} é única no banco, então rodar duas vezes nunca duplica.

import { addDays, addMonths, addMonthsToDate, daysInMonth, lastDayOfMonth, monthOf } from './dates.js';

export function occurrenceKey(ruleId, date) {
  return `rec:${ruleId}:${date}`;
}

/** Datas da regra dentro de [from, to]. */
export function occurrencesBetween(rule, from, to) {
  const dates = [];
  const start = rule.startDate;
  const end = rule.endDate && rule.endDate < to ? rule.endDate : to;
  const step = Math.max(1, rule.interval || 1);
  if (!start || start > end) return dates;

  if (rule.frequency === 'WEEKLY') {
    for (let d = start; d <= end; d = addDays(d, 7 * step)) {
      if (d >= from) dates.push(d);
    }
    return dates;
  }

  if (rule.frequency === 'YEARLY') {
    const day = Number(start.slice(8, 10));
    for (let i = 0; ; i += 12 * step) {
      const d = addMonthsToDate(start, i, day);
      if (d > end) break;
      if (d >= from) dates.push(d);
    }
    return dates;
  }

  // MONTHLY
  const day = rule.dayOfMonth || Number(start.slice(8, 10));
  for (let month = monthOf(start); month <= monthOf(end); month = addMonths(month, step)) {
    const d = `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`;
    if (d < start || d > end) continue;
    if (d >= from) dates.push(d);
  }
  return dates;
}

/** Horizonte de geração: fim do mês seguinte. */
export function horizonFor(today) {
  return lastDayOfMonth(addMonths(monthOf(today), 1));
}

/** Transações PENDING que ainda não existem para as regras ativas. */
export function missingOccurrences(data, today) {
  const horizon = horizonFor(today);
  const existing = new Set(data.transactions.map((t) => t.occurrenceKey).filter(Boolean));
  const result = [];
  for (const rule of data.recurringRules) {
    if (!rule.active) continue;
    for (const date of occurrencesBetween(rule, rule.startDate, horizon)) {
      const key = occurrenceKey(rule.id, date);
      if (existing.has(key)) continue;
      result.push({
        categoryId: rule.categoryId,
        type: rule.type,
        description: rule.description,
        amountCents: rule.amountCents,
        date,
        status: 'PENDING',
        paymentMethod: rule.paymentMethod,
        isUnexpected: false,
        recurringRuleId: rule.id,
        occurrenceKey: key,
      });
    }
  }
  return result;
}

/** Próxima data da regra a partir de hoje (para mostrar "próx. 18/11"). */
export function nextOccurrence(rule, today) {
  const dates = occurrencesBetween(rule, today, addMonthsToDate(today, 13 * (rule.interval || 1)));
  return dates[0] || null;
}
