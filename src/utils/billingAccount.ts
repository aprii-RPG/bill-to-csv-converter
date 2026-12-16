import type { BillingAccountMatchStatus } from '../types/schema.ts';

export const EXPECTED_BILLING_ACCOUNT_NAME =
  'SHRI DHANLAXMI GENERIC MEDICAL STORE PVT LTD';

function isCloseMatch(value: string, expected: string): boolean {
  if (value === expected) return true;
  if (Math.abs(value.length - expected.length) > 1) return false;

  let mismatches = 0;
  let valueIndex = 0;
  let expectedIndex = 0;
  while (valueIndex < value.length && expectedIndex < expected.length) {
    if (value[valueIndex] === expected[expectedIndex]) {
      valueIndex++;
      expectedIndex++;
      continue;
    }

    mismatches++;
    if (mismatches > 1) return false;
    if (value.length > expected.length) valueIndex++;
    else if (expected.length > value.length) expectedIndex++;
    else {
      valueIndex++;
      expectedIndex++;
    }
  }

  return mismatches + (value.length - valueIndex) + (expected.length - expectedIndex) <= 1;
}

function normalizeNameTokens(name: string): Set<string> {
  const aliases: Record<string, string> = {
    SRI: 'SHRI',
    SHREE: 'SHRI',
    GEN: 'GENERIC',
    MED: 'MEDICAL',
    ST: 'STORE',
    STORES: 'STORE',
  };
  const tokens = name
    .toUpperCase()
    .replace(/1/g, 'I')
    .replace(/0/g, 'O')
    .replace(/[^A-Z]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => aliases[token] ?? token);

  for (let index = 0; index < tokens.length - 1; index++) {
    if (tokens[index] === 'DHAN' && tokens[index + 1] === 'LAXMI') {
      tokens.splice(index, 2, 'DHANLAXMI');
    }
  }
  return new Set(tokens);
}

function hasExpectedToken(tokens: Set<string>, expected: string): boolean {
  return [...tokens].some(
    (token) => token === expected || isCloseMatch(token, expected)
  );
}

export function isExpectedBillingAccountName(name: string): boolean {
  const tokens = normalizeNameTokens(name);
  const hasDhanlaxmi = hasExpectedToken(tokens, 'DHANLAXMI');
  const matchedBusinessTerms = ['GENERIC', 'MEDICAL', 'STORE'].filter((term) =>
    hasExpectedToken(tokens, term)
  ).length;

  return hasDhanlaxmi && matchedBusinessTerms >= 1;
}

export function getBillingAccountMatchStatus(
  name: string
): BillingAccountMatchStatus {
  if (!name.trim()) return 'unknown';

  const normalizeFullName = (value: string) =>
    value
      .toUpperCase()
      .replace(/1/g, 'I')
      .replace(/0/g, 'O')
      .replace(/[^A-Z0-9]/g, '');

  if (
    normalizeFullName(name) ===
    normalizeFullName(EXPECTED_BILLING_ACCOUNT_NAME)
  ) {
    return 'exact';
  }
  return isExpectedBillingAccountName(name) ? 'recognized' : 'mismatch';
}
