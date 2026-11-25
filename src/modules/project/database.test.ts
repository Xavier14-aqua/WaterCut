import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import {
  archiveProject,
  closePooledDatabases,
  createProject,
  readProject,
  renameProject,
  setConnectionReuse,
} from './index';

const roots: string[] = [];
function project() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'watercut-pool-'));
  roots.push(root);
  return createProject(root, '连接复用');
}
const journal = (directory: string) => {
  const db = new DatabaseSync(path.join(directory, 'project.sqlite'));
  try {
    return (db.prepare('PRAGMA journal_mode').get() as any).journal_mode;
  } finally {
    db.close();
  }
};

afterEach(() => {
  setConnectionReuse(false);
  closePooledDatabases();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe('pooled project connections', () => {
  it('keeps fresh connections and the default journal when reuse is off', () => {
    const p = project();
    archiveProject(p.directory, true);
    expect(existsSync(path.join(p.directory, 'project.sqlite-wal'))).toBe(
      false,
    );
    expect(journal(p.directory)).toBe('delete');
  });

  it('reuses one WAL connection and returns to a plain file when closed', () => {
    const p = project();
    setConnectionReuse(true);
    const archived = archiveProject(p.directory, true);
    expect(archived.archived).toBe(true);
    expect(existsSync(path.join(p.directory, 'project.sqlite-wal'))).toBe(true);
    // Writes through a separate connection stay visible to the pooled reader.
    renameProject(p.directory, '改名后');
    expect(readProject(p.directory).name).toBe('改名后');
    closePooledDatabases();
    expect(existsSync(path.join(p.directory, 'project.sqlite-wal'))).toBe(
      false,
    );
    expect(journal(p.directory)).toBe('delete');
    // Folder is released: the project directory can be removed immediately.
    expect(() => rmSync(p.directory, { recursive: true })).not.toThrow();
  });

  it('reads the same project with and without reuse', () => {
    const p = project();
    archiveProject(p.directory, true);
    const fresh = readProject(p.directory);
    setConnectionReuse(true);
    expect(readProject(p.directory)).toEqual(fresh);
  });
});
