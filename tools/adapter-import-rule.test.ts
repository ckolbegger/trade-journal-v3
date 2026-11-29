import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
// @ts-expect-error The configuration is plain JavaScript with no declaration file.
import mergedConfig from '../eslint.config.js';

describe('pricing adapter import rule in the merged lint configuration', () => {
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
