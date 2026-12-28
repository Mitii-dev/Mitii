import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveEngineCommit, type SessionRunIdentity } from '@mitii/host';

import { readPackageVersion } from './packageVersion.js';
import type { ResolvedCliPorts } from './ports.js';

/** Model, provider and CLI build for the session log's `run_start`. */
export function resolveCliRunIdentity(
  ports: Pick<ResolvedCliPorts, 'providerLabel'> &
    Partial<Pick<ResolvedCliPorts, 'modelId' | 'providerHost'>>,
): SessionRunIdentity {
  return {
    ...(ports.modelId ? { model: ports.modelId } : {}),
    ...(ports.providerLabel ? { provider: ports.providerLabel } : {}),
    ...(ports.providerHost ? { providerHost: ports.providerHost } : {}),
    engineVersion: readPackageVersion(),
    ...resolveEngineCommit(dirname(fileURLToPath(import.meta.url))),
  };
}
