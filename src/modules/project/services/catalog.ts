import { withProjectDatabase } from '../database';

export function markCatalogSynced(directory: string, revision: number): void {
  withProjectDatabase(directory, (db) => {
    db.prepare('DELETE FROM outbox WHERE project_revision<=?').run(revision);
  });
}
