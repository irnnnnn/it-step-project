import { classifySyncFailure } from './syncIssues';

/** Queue facts without any record content. */
export interface QueueOperationFacts {
  area: string;
  kind: 'edit' | 'cook' | 'undo-cook' | 'purchase' | 'menu-undo';
  failure?: { code: string; status: string; attempts?: number; autoRetryPending: boolean };
  sentParts: number;
  totalParts?: number;
  ageMinutes?: number;
}

export interface DiagnosticsInput {
  status: string;
  online: boolean;
  connection?: string;
  connectionAttempts: number;
  synced: boolean;
  lastSyncedAt?: string;
  migration: 'none' | 'in-progress' | 'complete' | 'unknown';
  operations: QueueOperationFacts[];
  schema: Record<string, number>;
  appVersion: string;
  now?: Date;
}

const areas = new Set(['pantry-shopping', 'menu', 'cookbook', 'settings', 'personal', 'cooking-progress', 'other']);

/**
 * A support report that is safe to copy: error codes, stages, counters and
 * versions only. It never includes tokens, API keys, email, UID, names,
 * notes or food data.
 */
export function buildSyncDiagnostics(input: DiagnosticsInput) {
  const now = input.now ?? new Date();
  return {
    generatedAt: now.toISOString(),
    appVersion: input.appVersion,
    schema: input.schema,
    network: input.online ? 'online' : 'offline',
    worker: {
      status: input.status,
      connectionIssue: input.connection ? classifySyncFailure(input.connection, input.online).code : null,
      connectionAttempts: input.connectionAttempts,
      initialSyncComplete: input.synced,
      lastSyncedAt: input.lastSyncedAt ?? null,
      pantryMigration: input.migration,
    },
    queue: {
      total: input.operations.length,
      failed: input.operations.filter(({ failure }) => failure).length,
      operations: input.operations.map((operation, index) => ({
        position: index + 1,
        area: areas.has(operation.area) ? operation.area : 'other',
        kind: operation.kind,
        stage: operation.failure ? 'failed' : operation.sentParts > 0 ? 'partly-sent' : 'queued',
        sentParts: operation.sentParts,
        totalParts: operation.totalParts ?? null,
        ageMinutes: operation.ageMinutes ?? null,
        error: operation.failure ? {
          code: classifySyncFailure(operation.failure.code, input.online).code,
          status: operation.failure.status,
          retries: operation.failure.attempts ?? 0,
          autoRetryPending: operation.failure.autoRetryPending,
        } : null,
      })),
    },
  };
}

export function syncArea(key: string) {
  if (key === 'smakota-cart') return 'pantry-shopping';
  if (key === 'smakota-planner') return 'menu';
  if (key === 'smakota-cookbook') return 'cookbook';
  if (key.startsWith('smakota-cooking:')) return 'cooking-progress';
  if (key === 'smakota-lang' || key === 'smakota-theme' || key === 'smakota-shopping-view' || key === 'smakota-account-display') return 'settings';
  if (key.startsWith('smakota-account-')) return 'personal';
  return 'other';
}
