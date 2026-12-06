export function formatTND(
  amount: number,
  options?: {
    decimals?: number;
    showCurrency?: boolean;
    showSign?: boolean;
  }
): string {
  const decimals = options?.decimals ?? 3;
  const showCurrency = options?.showCurrency ?? true;
  const showSign = options?.showSign ?? false;

  const isNegative = amount < 0;
  const absVal = Math.abs(amount);
  const fixed = absVal.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const numStr = decimals > 0 ? `${formattedInt}.${decPart}` : formattedInt;

  let prefix = '';
  if (isNegative) {
    prefix = '-';
  } else if (showSign && amount > 0) {
    prefix = '+';
  }

  return showCurrency ? `${prefix}${numStr} TND` : `${prefix}${numStr}`;
}

export function formatShortDate(isoDate: string, lang: 'fr' | 'ar' = 'fr'): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTime(isoDate: string, lang: 'fr' | 'ar' = 'fr'): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(lang === 'ar' ? 'ar-TN' : 'fr-TN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPercent(value: number, decimals = 0): string {
  return `${value.toFixed(decimals)}%`;
}

export function sanitizePhoneTN(input: string): string {
  const digits = input.replace(/\D/g, '');
  return digits.slice(0, 8);
}

export function isValidPhoneTN(digits: string): boolean {
  return /^[24579]\d{7}$/.test(digits.replace(/\D/g, ''));
}
