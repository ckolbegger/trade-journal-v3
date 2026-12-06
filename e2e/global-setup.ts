import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startReleaseServer } from '../tools/release-server.ts';

// One release harness server on the assigned port for the whole run, shared by every worker. Each worker's browsers carry its lane
// cookie, and the worker switches or stops its lane's release through the folder named in TJ_RELEASE_LANES (tools/release-server.ts,
// `laneServer`), so workers run side by side on the one origin. Saved setups are built once for the run, in TJ_SAVED_SETUPS
// (e2e/d1/support.ts, `savedSetups`).
export default async function globalSetup(): Promise<() => Promise<void>> {
  const lanes = mkdtempSync(path.join(os.tmpdir(), 'tj-release-lanes-'));
  const setups = mkdtempSync(path.join(os.tmpdir(), 'tj-saved-setups-'));
  process.env['TJ_RELEASE_LANES'] = lanes;
  process.env['TJ_SAVED_SETUPS'] = setups;
  const server = await startReleaseServer({ root: process.cwd(), release: 'dist-faults', lanes });
  return async () => {
    await server.close();
    rmSync(lanes, { recursive: true, force: true });
    rmSync(setups, { recursive: true, force: true });
  };
}
