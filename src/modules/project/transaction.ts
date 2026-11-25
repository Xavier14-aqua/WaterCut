import { DatabaseSync } from 'node:sqlite';

import type { Project } from '../../shared/models';

import { withProjectDatabase } from './database';

import { readProject } from './repositories/read-project';

export function mutateProject(
  directory: string,
  action: (db: DatabaseSync) => void,
): Project {
  withProjectDatabase(directory, (db) => {
    try {
      db.exec('BEGIN IMMEDIATE');
      action(db);
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    }
  });
  return readProject(directory);
}
