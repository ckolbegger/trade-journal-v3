// Purity and no-identity rules (D1 A17). Used by `npm run lint:deps` on its own and merged into
// the main ESLint configuration so `npm run lint` enforces them too.
import tseslint from 'typescript-eslint';
import { conditionIndexSelectors } from './eslint.conditions.config.js';

const identity = 'userAgent|userAgentData|platform|vendor';

// ESLint replaces a rule's options when a later config entry sets the rule again, so every entry that sets
// no-restricted-syntax for files under src/ repeats this selector.
export const noIdentitySelector = {
  selector: `MemberExpression[property.name=/^(${identity})$/]`,
  message: 'no-identity: support is decided by functional checks, never browser or OS identity.',
};

// P82: a relational comparison with an .expiration member on one side and anything else on the other is the
// expiration rule written by hand. A comparison of two expirations (a sort) passes.
const relational = 'BinaryExpression[operator=/^(<|<=|>|>=)$/]';
const expirationMessage =
  'expiration-comparison: ask the instrument module (expiredOn, settlementDueOn in src/domain/instrument/), never compare a date with .expiration.';
// An operand wrapped in as, !, satisfies, <T> or ?. is still that operand: TSAsExpression, TSNonNullExpression,
// TSSatisfiesExpression, TSTypeAssertion and ChainExpression all hold it in .expression (the same looking-through
// as wrapperPaths in eslint.wording.config.js). Up to three wrappers deep.
// The member is x.expiration (not computed, identifier) or x['expiration'] (computed, string literal); a computed
// key that is a variable named expiration (dates[expiration]) is neither.
const isExpiration = (side) =>
  `:matches(${[0, 1, 2, 3]
    .flatMap((depth) => {
      const member = `${side}${'.expression'.repeat(depth)}`;
      return [`[${member}.computed=false][${member}.property.name='expiration']`, `[${member}.computed=true][${member}.property.value='expiration']`];
    })
    .join(', ')})`;
export const expirationComparisonSelectors = [
  {
    selector: `${relational}${isExpiration('left')}:not(${isExpiration('right')})`,
    message: expirationMessage,
  },
  {
    selector: `${relational}${isExpiration('right')}:not(${isExpiration('left')})`,
    message: expirationMessage,
  },
];

// D10P (design 3.9): only Trade Analysis, Trade Record and tests read a Plan's legs; everything else takes the
// Planned Legs from derive's answer. Reads only: an object literal that builds a Plan, a spread of a whole Plan and a
// local variable named legs pass. Merged into every non-exempt no-restricted-syntax entry (src/ and tools/), the way
// expirationComparisonSelectors is; the two allowed folders repeat their entry's options without it (legsReadExemptRules).
const legsMessage =
  "legs-read: Read the Planned Legs from derive's answer (holdings.plannedLegs / derivation.plannedLegs); only Trade Analysis and Trade Record read a Plan's legs.";
export const legsReadSelectors = [
  { selector: "MemberExpression[computed=false][property.name='legs']", message: legsMessage },
  { selector: "MemberExpression[computed=true][property.value='legs']", message: legsMessage },
  { selector: "ObjectPattern > Property[key.name='legs'], ObjectPattern > Property[key.value='legs']", message: legsMessage },
  { selector: "TSIndexedAccessType[indexType.type='TSLiteralType'][indexType.literal.value='legs']", message: legsMessage },
];

const domainPuritySelectors = [
  {
    selector: "MemberExpression[object.name='Date'][property.name='now']",
    message: 'domain-purity: read time from an injected clock, never Date.now.',
  },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: 'domain-purity: read time from an injected clock, never new Date().',
  },
  {
    selector: "MemberExpression[object.name='Math'][property.name='random']",
    message: 'domain-purity: no randomness in pure analysis.',
  },
  {
    selector: "MemberExpression[object.name='Temporal'][property.name='Now']",
    message: 'domain-purity: read time from an injected clock, never Temporal.Now.',
  },
  {
    selector: "MemberExpression[property.name='randomUUID']",
    message: 'domain-purity: identities are injected, never generated in pure analysis.',
  },
];

const domainPurityGlobals = {
  'no-restricted-globals': [
    'error',
    ...['indexedDB', 'localStorage', 'sessionStorage', 'caches', 'fetch', 'navigator'].map((name) => ({
      name,
      message: `domain-purity: pure analysis performs no I/O (${name}).`,
    })),
  ],
};

export const noIdentityRules = {
  files: ['**/src/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-syntax': ['error', noIdentitySelector, ...expirationComparisonSelectors, ...conditionIndexSelectors, ...legsReadSelectors],
  },
};

export const domainPurityRules = {
  files: ['**/src/domain/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-syntax': ['error', noIdentitySelector, ...expirationComparisonSelectors, ...conditionIndexSelectors, ...legsReadSelectors, ...domainPuritySelectors],
    ...domainPurityGlobals,
  },
};

// The expiration rule's exemptions (P82): test files, and src/domain/instrument/ where the rule lives. Domain
// files among them keep the purity rules.
export const expirationExemptRules = [
  {
    files: ['**/src/**/*.test.{ts,tsx}'],
    ignores: ['**/src/domain/**'],
    rules: { 'no-restricted-syntax': ['error', noIdentitySelector] },
  },
  {
    files: ['**/src/domain/instrument/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', noIdentitySelector, ...conditionIndexSelectors, ...legsReadSelectors, ...domainPuritySelectors],
      ...domainPurityGlobals,
    },
  },
  {
    files: ['**/src/domain/**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', noIdentitySelector, ...domainPuritySelectors], ...domainPurityGlobals },
  },
];

// The places that read a Plan's legs (D10P design 3.9): Trade Analysis keeps its domain entry's options, Trade Record its
// src entry's, each without the legs selectors; tools/ has no other no-restricted-syntax entry and is not exempt.
// Placed after the entries above so it replaces them for these files.
export const legsReadExemptRules = [
  {
    files: ['**/src/domain/trade-analysis/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': ['error', noIdentitySelector, ...expirationComparisonSelectors, ...conditionIndexSelectors, ...domainPuritySelectors],
      ...domainPurityGlobals,
    },
  },
  {
    files: ['**/src/modules/trade-record/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', noIdentitySelector, ...expirationComparisonSelectors, ...conditionIndexSelectors] },
  },
  {
    files: ['tools/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-restricted-syntax': ['error', ...legsReadSelectors] },
  },
];

// P187 (decision 14): an adapter folder under src/adapters/pricing/ is reached only through registry.ts, which finds it
// at build time. Only the folders themselves (and their tests) import one directly. The pattern is exported because
// the cockpit's rule sets no-restricted-imports for its non-props files too, and a later entry replaces another's
// options; props files and lint:deps (this config alone) get this entry.
export const pricingAdapterPattern = {
  group: ['**/adapters/pricing/*', '!**/adapters/pricing/registry', '!**/adapters/pricing/registry.ts', '**/adapters/pricing/*/**'],
  message: 'adapter-import: a pricing adapter is found through src/adapters/pricing/registry.ts (P187), never imported by its folder.',
};

// no-restricted-imports ignores dynamic import(), so a small rule of our own reads the string literal of an import().
// It has its own rule name, so the cockpit's no-restricted-imports entry never replaces it. A computed specifier is out
// of scope.
const adapterFolder = /adapters\/pricing\/(?!registry(\.ts)?$)[^/]+/;
const noDynamicAdapterImport = {
  meta: { type: 'problem', schema: [], messages: { restricted: '{{ text }}' } },
  create(context) {
    return {
      ImportExpression(node) {
        const s = node.source;
        let value;
        if (s.type === 'Literal') value = s.value;
        else if (s.type === 'TemplateLiteral' && s.expressions.length === 0) value = s.quasis[0].value.cooked;
        if (typeof value === 'string' && adapterFolder.test(value)) {
          context.report({ node, messageId: 'restricted', data: { text: pricingAdapterPattern.message } });
        }
      },
    };
  },
};

export const pricingAdapterImportRules = {
  files: ['**/src/**/*.{ts,tsx}'],
  ignores: ['**/src/adapters/pricing/**'],
  plugins: { 'pricing-adapter': { rules: { 'no-dynamic-import': noDynamicAdapterImport } } },
  rules: {
    'no-restricted-imports': ['error', { patterns: [pricingAdapterPattern] }],
    'pricing-adapter/no-dynamic-import': 'error',
  },
};

export default [
  { files: ['**/*.{ts,tsx}'], languageOptions: { parser: tseslint.parser } },
  noIdentityRules,
  domainPurityRules,
  ...expirationExemptRules,
  ...legsReadExemptRules,
  pricingAdapterImportRules,
];
