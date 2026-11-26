// Dinheiro sempre em centavos inteiros. Aqui só formatamos e lemos o que a pessoa digita.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** 129050 → "R$ 1.290,50". Negativo vira "− R$ 1.290,50". */
export function formatCents(cents, { sign = false } = {}) {
  const text = brl.format(Math.abs(cents) / 100).replace(/ /g, ' ');
  if (sign && cents !== 0) return (cents < 0 ? '− ' : '+ ') + text;
  return cents < 0 ? '− ' + text : text;
}

/** Versão curta para eixos de gráfico: 350000 → "3,5 mil". */
export function formatCompact(cents) {
  const reais = cents / 100;
  const abs = Math.abs(reais);
  const signal = reais < 0 ? '−' : '';
  if (abs >= 1_000_000) return signal + (abs / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
  if (abs >= 1000) return signal + (abs / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  return signal + Math.round(abs).toLocaleString('pt-BR');
}

/** Valor para campo de formulário: 129050 → "1.290,50". */
export function centsToInput(cents) {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Lê o que a pessoa digitou: "1.234,56", "1234,5", "1234.56", "R$ 12".
 * Devolve centavos inteiros ou NaN.
 */
export function parseMoney(input) {
  if (input == null) return NaN;
  let text = String(input).trim().replace(/[R$\s ]/g, '');
  if (!text) return NaN;
  if (!/^-?[\d.,]+$/.test(text)) return NaN;
  if (text.includes(',')) {
    text = text.replace(/\./g, '').replace(',', '.');
  } else if ((text.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(text)) {
    // "1.234" ou "1.234.567" → separador de milhar
    text = text.replace(/\./g, '');
  }
  const value = Number(text);
  if (!Number.isFinite(value)) return NaN;
  return Math.round(value * 100);
}

/** Divide em n parcelas inteiras; o resto vai para as primeiras. A soma é sempre o total. */
export function splitCents(total, n) {
  const base = Math.floor(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < rest ? 1 : 0));
}

/** Percentual em pontos-base (8500 = 85,00%). Limite 0 → null. */
export function percentBp(used, limit) {
  if (!limit || limit <= 0) return null;
  return Math.floor((used * 10000) / limit);
}

/** 1250 → "12,5%". */
export function formatBp(bp) {
  if (bp == null) return '—';
  return (bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
}
