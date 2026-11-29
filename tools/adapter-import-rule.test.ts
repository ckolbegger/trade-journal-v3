import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The configuration is plain JavaScript with no declaration file.
import mergedConfig from '../eslint.config.js';
// @ts-expect-error The configuration is plain JavaScript with no declaration file.
import depsConfig from '../eslint.deps.config.js';

const hitsWith = (config: Linter.Config[], path: string, source: string) =>
  new Linter({ configType: 'flat' })
    .verify(source, config, { filename: path })
    .filter((m) => m.ruleId === 'no-restricted-imports' || m.ruleId === 'pricing-adapter/no-dynamic-import')
    .map((m) => m.message);
const importRuleEntries = (config: Linter.Config[]) =>
  config.filter((entry) => Object.keys(entry.rules ?? {}).some((id) => id === 'no-restricted-imports' || id === 'pricing-adapter/no-dynamic-import'));
const adapterImport = "import { create } from '../../../adapters/pricing/marketdata-app';";

describe('pricing adapter import rule in the merged lint configuration', () => {
  it('should fail the dependency lint when a file outside the adapters folder imports an adapter folder with a dynamic import()', () => {
    const dynamic = "const load = () => import('../../../adapters/pricing/marketdata-app');";
    const merged: Linter.Config[] = [
      { files: ['**/*.{ts,tsx}'], languageOptions: { parser: tseslint.parser } },
      ...importRuleEntries(mergedConfig as Linter.Config[]),
    ];
    const depsOnly = depsConfig as Linter.Config[];
    for (const config of [merged, depsOnly]) {
      expect(hitsWith(config, 'src/app/X.ts', dynamic)).toHaveLength(1);
      expect(hitsWith(config, 'src/ui/cockpit/drawers/X.tsx', dynamic)).toHaveLength(1);
      expect(hitsWith(config, 'src/ui/cockpit/drawers/x.props.ts', dynamic)).toHaveLength(1);
      expect(hitsWith(config, 'src/app/X.ts', 'const load = () => import(`../adapters/pricing/marketdata-app/index`);')).toHaveLength(1);
      expect(hitsWith(config, 'src/app/X.ts', "const load = () => import('../adapters/pricing/registry');")).toEqual([]);
      expect(hitsWith(config, 'src/adapters/pricing/registry.ts', "const load = () => import('./marketdata-app');")).toEqual([]);
      expect(hitsWith(config, 'src/adapters/pricing/marketdata-app/a.test.ts', "const load = () => import('./index');")).toEqual([]);
    }
  });

  it('should fail the dependency lint when a cockpit props file imports an adapter folder', () => {
    const config = (mergedConfig as Linter.Config[]).filter((entry) => entry.rules?.['no-restricted-imports'] !== undefined);
    const withParser: Linter.Config[] = [{ files: ['**/*.{ts,tsx}'], languageOptions: { parser: tseslint.parser } }, ...config];
    expect(hitsWith(withParser, 'src/ui/cockpit/drawers/x.props.ts', adapterImport)).toHaveLength(1);
  });

  it('should fail lint deps using the dependency config alone when a cockpit file imports an adapter folder', () => {
    const config = depsConfig as Linter.Config[];
    expect(hitsWith(config, 'src/ui/cockpit/drawers/x.props.ts', adapterImport)).toHaveLength(1);
    expect(hitsWith(config, 'src/ui/cockpit/drawers/X.tsx', adapterImport)).toHaveLength(1);
  });

  it('should fail the dependency lint when a file outside src/adapters/pricing and the registry imports an adapter folder', () => {
    // The merged repository configuration, linting a planted source string, as tools/condition-rules.test.ts does.
    const linter = new Linter({ configType: 'flat' });
    const config: Linter.Config[] = [
      { files: ['**/*.{ts,tsx}'], languageOptions: { parser: tseslint.parser } },
      ...(mergedConfig as Linter.Config[]).filter((entry) => entry.rules?.['no-restricted-imports'] !== undefined),
    ];
    const hits = (path: string, source: string) =>
      linter
        .verify(source, config, { filename: path })
        .filter((m) => m.ruleId === 'no-restricted-imports')
        .map((m) => m.message);

    expect(hits('src/modules/market-data/X.ts', "import { descriptor } from '../../adapters/pricing/marketdata-app';")).toHaveLength(1);
    expect(hits('src/app/X.ts', "import { create } from '../adapters/pricing/marketdata-app/index';")).toHaveLength(1);
    expect(hits('src/ui/cockpit/X.tsx', "import { create } from '../../adapters/pricing/marketdata-app';")).toHaveLength(1);
    expect(hits('src/app/X.ts', "import { adapters } from '../adapters/pricing/registry';")).toEqual([]);
    expect(hits('src/adapters/pricing/marketdata-app/adapter.test.ts', "import { create } from './index';")).toEqual([]);
    expect(hits('src/adapters/pricing/registry.ts', "import { create } from './marketdata-app';")).toEqual([]);
  });
});
