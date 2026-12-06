# Checks: suite checks keyed on the schema, the Catalog manifest, folders and lint

Taken at `de5a6138` (branch `claude-opus-5.5`), 2026-12-06, by the D10 drafting session. Each block is one command and its whole output.

## package.json scripts

```sh
node -e "const p=require('./package.json');for(const [k,v] of Object.entries(p.scripts))console.log(k+': '+v)"
```

41 lines.

```text
prepare: sh tools/install-hooks.sh
verify:hooks: sh tools/verify-hooks.sh
dev: vite build && vite preview
build: vite build
preview: vite preview
typecheck: tsc
lint: eslint .
test:unit: vitest run --project unit
verify:release: node tools/verify-release.ts
lint:deps: node tools/lint-deps.ts
verify:capabilities: node tools/verify-capabilities.ts
build:releases: node tools/build-releases.ts
build:all: npm run build && npm run build:faults && npm run build:releases
verify:releases: node tools/verify-releases.ts
serve:releases: node tools/release-server.ts
build:faults: vite build --mode faults --outDir dist-faults
verify:no-fault-hooks: node tools/verify-no-fault-hooks.ts
build:bench: vite build --mode bench --outDir dist-bench
bench:generate: node tools/bench-generate.ts
bench:setup: node tools/bench-setup.ts
bench:run: node tools/bench-run.ts
bench:partial: node tools/bench-partial.ts
bench:expected: node tools/bench-expected-rows.ts
preview:faults: vite preview --outDir dist-faults
measure:capacity: node tools/measure-capacity.ts
measure:capacity:reset-basis: node tools/reset-capacity-basis.ts
measure:capacity:reset-baseline: node tools/reset-capacity-baseline.ts
verify:capacity: node tools/verify-capacity.ts
smoke:provider: node --env-file-if-exists=.env.local tools/smoke-provider.ts
bench:verify-capacity: node tools/bench-verify-capacity.ts
test:integration: vitest run --project integration
test:e2e: npm run build:faults && npm run build:releases && playwright test e2e/d1/ e2e/d2 e2e/d4 e2e/support e2e/d5 e2e/d6 e2e/d7 e2e/d8 e2e/d9 e2e/d11 e2e/d10p --grep-invert @release-history
report:labels: npm run build:faults && npm run build:releases && LABEL_SWEEP=1 playwright test e2e/d9ar/label-sweep.spec.ts
test:e2e:specs: npm run build:all && playwright test --grep-invert @release-history
test:e2e:release-history: npm run build:faults && npm run build:releases && playwright test e2e/d1 e2e/d2 e2e/d4 e2e/d5 e2e/d5r e2e/d6 e2e/d7p e2e/d7 --grep @release-history
fixtures:freeze: node tools/fixtures-freeze.ts
fixtures:freeze-backup: node tools/fixtures-freeze-backup.ts
verify:fixtures: node tools/verify-fixtures.ts
verify:session-policy: node tools/verify-session-policy.ts
verify:wording: eslint --no-config-lookup --pass-on-unpruned-suppressions -c eslint.wording.config.js src/ui
ui:screenshots: node tools/ui-screenshots.ts
```

## verify-fixtures keys

```sh
grep -n -e 'SCHEMA_VERSION' -e 'workspace-v' -e 'backup-v' tools/verify-fixtures.ts
```

14 lines.

```text
10:import { SCHEMA_VERSION } from '../src/persistence/schema.ts';
77:const fixtures = (await readdir(FIXTURES_DIR)).filter((name) => name.startsWith('workspace-v')).sort();
80:for (const schema of missingFixtureSchemas(fixtures, SCHEMA_VERSION)) {
81:  problems.push(`workspace-v${schema}: no fixture for schema ${schema}; run npm run fixtures:freeze -- --schema ${schema}`);
83:// The seed-6 fixture is workspace-v7-seed6, frozen at schema 7 (whose own seed was 5); schema 8's own seed is 6, so workspace-v8 is it.
91:  if (dump.schemaVersion > SCHEMA_VERSION) {
92:    problems.push(`${name}: schema ${dump.schemaVersion} is newer than this release's ${SCHEMA_VERSION}`);
105:  if (dump.schemaVersion < SCHEMA_VERSION && (migration?.fromVersion !== dump.schemaVersion || migration.toVersion !== SCHEMA_VERSION)) {
106:    problems.push(`${name}: opening did not migrate it from schema ${dump.schemaVersion} to ${SCHEMA_VERSION}`);
109:  if (dump.schemaVersion === SCHEMA_VERSION && migration !== undefined) {
110:    problems.push(`${name}: opening migrated a Workspace already at schema ${SCHEMA_VERSION}`);
194:// no repairs, and its views equal its committed expected views and what migrating the matching workspace-v<n>
195:// fixture gives (A121). Only workspace-v<n> names count as Workspace fixtures above, so these folders do not
234:console.log(`verify:fixtures OK: ${fixtures.join(', ')} open Ready at schema ${SCHEMA_VERSION} with views equal to their snapshots`);
```

## capacity basis keys

```sh
grep -rn -e 'SCHEMA_VERSION' -e 'schemaVersion' tools/capacity/*.ts | head -20
```

2 lines.

```text
tools/capacity/measure-basis.ts:11:import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
tools/capacity/measure-basis.ts:43:    schemaVersion: SCHEMA_VERSION,
```

## Catalog manifest version keys

```sh
grep -rn -e 'manifestVersion' -e 'version: 3' src/modules/reference-catalog/manifest.ts
```

1 lines.

```text
src/modules/reference-catalog/manifest.ts:37:  version: 3,
```

## lint rule for .legs reads

```sh
grep -n -A3 -e "legs" eslint.config.js
```

14 lines.

```text
8:import { domainPurityRules, expirationComparisonSelectors, expirationExemptRules, legsReadExemptRules, legsReadSelectors, noIdentityRules, pricingAdapterImportRules } from './eslint.deps.config.js';
9-import { wordingRules } from './eslint.wording.config.js';
10-import { importExtensionRules } from './eslint.imports.config.js';
11-
--
17:    'no-restricted-syntax': ['error', ...wordingRules.rules['no-restricted-syntax'].slice(1), ...expirationComparisonSelectors, ...conditionIndexSelectors, ...legsReadSelectors],
18-  },
19-};
20-
--
37:  ...legsReadExemptRules,
38-  pricingAdapterImportRules,
39-  wordingWithExpirationRules,
40-  cockpitImportRules,
```

## full-suite.sh deliverable map

```sh
grep -n -e 'D10' -e 'D11' -e 'd10p' -e 'd11' .claude/scripts/full-suite.sh .claude/scripts/status.sh .claude/scripts/tdd.sh 2>/dev/null
```

2 lines.

```text
.claude/scripts/status.sh:18:# D10P (a name ending in P after its digits) is the prefactor's plan/D10-prefactor-*.md; any other name skips a
.claude/scripts/status.sh:19:# "-prefactor-" file, so D10 never finds the prefactor's breakdown (P192).
```
