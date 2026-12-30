const COMBINING_MARKS = /[\u0300-\u036f]/g;
const ACCENT_SENSITIVE_OR_WILDCARD = /[aeioun%_\\]/g;

export const normalizeConcept = (concept: string): string =>
  concept.normalize('NFD').replace(COMBINING_MARKS, '').toLowerCase().trim().split(/\s+/).join(' ');

// SQL lower() does not fold accents, so letters that may carry one match any single character and the caller re-checks.
export const conceptLikePattern = (normalizedConcept: string): string =>
  normalizedConcept.replace(ACCENT_SENSITIVE_OR_WILDCARD, '_').split(' ').join('%');
