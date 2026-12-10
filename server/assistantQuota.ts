import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

interface Limits { perUser: number; service: number; intervalMs: number; parallel: number }
export const freeLimits: Limits = { perUser: 12, service: 500, intervalMs: 3500, parallel: 4 };
const leaseDuration = 65_000;

export function openAssistantQuota(path: string, limits = freeLimits) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS usage(day TEXT, owner TEXT, count INTEGER, last INTEGER, PRIMARY KEY(day, owner));
    CREATE TABLE IF NOT EXISTS leases(owner TEXT PRIMARY KEY, token TEXT, until INTEGER);
  `);
  const usage = db.prepare('SELECT count, last FROM usage WHERE day = ? AND owner = ?');
  const inc = db.prepare('INSERT INTO usage VALUES(?, ?, 1, ?) ON CONFLICT(day, owner) DO UPDATE SET count=count+1, last=excluded.last');
  const prune = db.prepare('DELETE FROM leases WHERE until <= ?');
  const expiredUsage = db.prepare('DELETE FROM usage WHERE day < ?');
  const getLease = db.prepare('SELECT until FROM leases WHERE owner=?');
  const countLeases = db.prepare('SELECT COUNT(*) AS count FROM leases');
  const start = db.prepare('INSERT INTO leases VALUES(?, ?, ?)');
  const finish = db.prepare('DELETE FROM leases WHERE owner=? AND token=?');
  return {
    acquire(uid: string, now = Date.now()) {
      const owner = createHash('sha256').update(uid).digest('hex');
      const day = new Date(now).toISOString().slice(0, 10);
      const previousDay = new Date(now - 86_400_000).toISOString().slice(0, 10);
      const token = randomUUID();
      db.exec('BEGIN IMMEDIATE');
      try {
        prune.run(now);
        expiredUsage.run(previousDay);
        const service = Number(usage.get(day, '*')?.count ?? 0);
        const user = usage.get(day, owner);
        const previous = user ?? usage.get(previousDay, owner);
        if (service >= limits.service || Number(user?.count ?? 0) >= limits.perUser) {
          db.exec('COMMIT');
          return { error: 'quota' } as const;
        }
        if (getLease.get(owner) || Number(countLeases.get()?.count ?? 0) >= limits.parallel ||
            (previous && now - Number(previous.last) < limits.intervalMs)) {
          db.exec('COMMIT');
          return { error: 'rate' } as const;
        }
        start.run(owner, token, now + leaseDuration);
        inc.run(day, owner, now);
        inc.run(day, '*', now);
        db.exec('COMMIT');
        return { release: () => { finish.run(owner, token); } } as const;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => db.close(),
  };
}
