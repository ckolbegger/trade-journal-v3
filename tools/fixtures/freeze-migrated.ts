// The schema-8 Workspace fixture (D11 T11.6.2): the frozen workspace-v7 (never touched) opened by this release, whose own Workspace.initialize
// migrates it to schema 8 and delivers Journal manifest 6. Its Manual Marks, acknowledgment and every other record are workspace-v7's own;
// no provider content is in it (T11.32 freezes that as workspace-v8-provider). The content freezer's from-scratch build cannot run at
// schema 8: this release's Journal rejects its schema-5 era Sells (a Plan Departure Reason is now asked).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { SCHEMA_VERSION } from '../../src/persistence/schema.ts';
import { sequentialIds } from '../../tests/support/workspace.ts';
import { dumpDatabases, FIXTURES_DIR, GENERATOR_VERSION, launchOn, loadDump, viewsOf, type WorkspaceDump } from './workspace-fixture.ts';

export async function freezeMigrated(dir: string, fromSchema: number): Promise<void> {
  const base = JSON.parse(await readFile(path.join(FIXTURES_DIR, `workspace-v${fromSchema}`, 'dump.json'), 'utf8')) as WorkspaceDump;
  if (base.schemaVersion !== fromSchema) throw new Error(`workspace-v${fromSchema} holds schema ${base.schemaVersion}`);
  const factory = await loadDump(base);
  const app = await launchOn(factory, base.asOf, sequentialIds('fx8'));
  const opened = await app.Workspace.initialize({});
  if (opened.kind !== 'Opened') throw new Error(`initialize: ${opened.kind}`);
  const migration = opened.receipt.migration;
  if (migration?.fromVersion !== fromSchema || migration.toVersion !== SCHEMA_VERSION) throw new Error(`opening did not migrate ${fromSchema} to ${SCHEMA_VERSION}`);
  console.log(`fixtures:freeze migrated: ${fromSchema} to ${SCHEMA_VERSION} into ${migration.databaseName}`);
  const dump: WorkspaceDump = { schemaVersion: SCHEMA_VERSION, generatorVersion: GENERATOR_VERSION, asOf: base.asOf, databases: await dumpDatabases(factory) };
  const views = await viewsOf(app, SCHEMA_VERSION, base.asOf);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'dump.json'), `${JSON.stringify(dump, null, 2)}\n`);
  await writeFile(path.join(dir, 'expected-views.json'), `${JSON.stringify(views, null, 2)}\n`);
  console.log(`fixtures:freeze OK: ${dir} (schema ${SCHEMA_VERSION}, workspace-v${fromSchema} migrated, databases ${Object.keys(dump.databases).join(', ')})`);
}
