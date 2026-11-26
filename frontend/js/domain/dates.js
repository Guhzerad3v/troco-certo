// Datas sempre como texto ISO ("2026-11-11"); contas feitas em UTC para não sofrer com fuso.

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function toUTC(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d || 1));
}

function fromUTC(date) {
  return date.toISOString().slice(0, 10);
}

/** "Hoje" no fuso da pessoa. */
export function todayISO(timeZone = 'America/Sao_Paulo') {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  } catch {
    return fromUTC(new Date(Date.now() - new Date().getTimezoneOffset() * 60000));
  }
}

export const monthOf = (iso) => iso.slice(0, 7);

export function addDays(iso, n) {
  const d = toUTC(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

/** "2026-11" + 1 → "2026-12". */
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

export function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function lastDayOfMonth(month) {
  return `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
}

/** Soma meses mantendo o dia; dia 31 em mês curto vira o último dia. */
export function addMonthsToDate(iso, n, day = Number(iso.slice(8, 10))) {
  const month = addMonths(monthOf(iso), n);
  const d = Math.min(day, daysInMonth(month));
  return `${month}-${String(d).padStart(2, '0')}`;
}

/** Dias de a até b (b − a). */
export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

export function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  const name = MONTHS[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}

export function monthName(month) {
  return MONTHS[Number(month.slice(5, 7)) - 1];
}

export function monthShort(month) {
  return MONTHS[Number(month.slice(5, 7)) - 1].slice(0, 3);
}

/** "8 nov". */
export function formatShort(iso) {
  return `${Number(iso.slice(8, 10))} ${monthShort(iso)}`;
}

/** "08/11/2026". */
export function formatBR(iso) {
  if (!iso) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

/** "Quarta, 25 de novembro" — ou "Hoje, 11 de novembro" / "Ontem, …" / "Amanhã, …". */
export function formatDayLong(iso, today) {
  const date = toUTC(iso);
  const diff = today ? diffDays(today, iso) : null;
  const prefix = diff === 0 ? 'Hoje' : diff === -1 ? 'Ontem' : diff === 1 ? 'Amanhã' : WEEKDAYS[date.getUTCDay()];
  const yearPart = today && iso.slice(0, 4) !== today.slice(0, 4) ? ` de ${iso.slice(0, 4)}` : '';
  return `${prefix}, ${date.getUTCDate()} de ${MONTHS[date.getUTCMonth()]}${yearPart}`;
}

/** "Hoje", "Ontem" ou "8 nov". */
export function formatRelative(iso, today) {
  const diff = diffDays(today, iso);
  if (diff === 0) return 'Hoje';
  if (diff === -1) return 'Ontem';
  if (diff === 1) return 'Amanhã';
  return formatShort(iso);
}

export function weekdayLong(iso) {
  return WEEKDAYS[toUTC(iso).getUTCDay()];
}

/** Lista de meses terminando em endMonth: ["2026-06", …, "2026-11"]. */
export function monthRange(endMonth, count) {
  return Array.from({ length: count }, (_, i) => addMonths(endMonth, i - count + 1));
}
