import { conceptLikePattern, normalizeConcept } from '../../../src/utils/concept-match.js';

describe('normalizeConcept', () => {
  it('ignores case, accents and extra spaces', () => {
    expect(normalizeConcept('  Café   de  la Mañana ')).toBe('cafe de la manana');
  });

  it('returns an empty string for blank concepts', () => {
    expect(normalizeConcept('   ')).toBe('');
  });
});

describe('conceptLikePattern', () => {
  it('turns accent-prone letters and LIKE wildcards into single-character wildcards', () => {
    expect(conceptLikePattern('uber 50%_off\\')).toBe('_b_r%50___ff_');
  });

  it('lets any run of spaces separate the words', () => {
    expect(conceptLikePattern('gym pass')).toBe('gym%p_ss');
  });
});
