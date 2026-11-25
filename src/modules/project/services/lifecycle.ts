import { DatabaseSync } from 'node:sqlite';

import { mkdirSync } from 'node:fs';

import path from 'node:path';

import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { removeJobDirectory } from '../../../infrastructure/jobs/file-jobs';

import * as boxes from '../../organization';

import type { Project } from '../../../shared/models';

import { nameSchema } from '../validation';

import { databaseFile } from '../database';

import {
  additions,
  additionsV4,
  additionsV5,
  additionsV6,
  additionsV7,
  additionsV8,
  additionsV9,
  installChangeTriggers,
  installV11,
} from '../migrations/schema';

import { readProject } from '../repositories/read-project';

import { mutateProject } from '../transaction';

import { validateDocument } from '../../../shared/document';

export function createProject(root: string, nameInput: unknown): Project {
  const name = nameSchema.parse(nameInput);
  mkdirSync(root, {
    recursive: true,
  });
  const directoryName = `${randomUUID()}.watercut`;
  const directory = path.join(root, directoryName);
  mkdirSync(directory);
  try {
    const db = new DatabaseSync(databaseFile(directory));
    try {
      // Schema, revision triggers and the initial record share one durable commit.
      db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;');
      db.exec(`CREATE TABLE project (id TEXT PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE shots (id TEXT PRIMARY KEY, position INTEGER NOT NULL, description TEXT NOT NULL, duration_ms INTEGER NOT NULL);
      ${additions} ALTER TABLE shot_assets ADD COLUMN in_ms INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE shot_assets ADD COLUMN out_ms INTEGER; ${additionsV4} ${additionsV5} ${additionsV6} ${additionsV7} ${additionsV8} ${additionsV9} ${boxes.ideaBoxTables}`);
      installV11(db);
      installChangeTriggers(db);
      db.prepare('INSERT INTO project (id, name) VALUES (?, ?)').run(
        randomUUID(),
        name,
      );
      db.exec('COMMIT');
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    } finally {
      db.close();
    }
    return readProject(directory);
  } catch (error) {
    // mkdir above guarantees this is the new directory owned by this call.
    removeJobDirectory(directory, root, directoryName);
    throw error;
  }
}

export function renameProject(directory: string, nameInput: unknown): Project {
  const name = nameSchema.parse(nameInput);
  return mutateProject(directory, (db) => {
    db.prepare('UPDATE project SET name = ?').run(name);
  });
}

export function forkProjectIdentity(directory: string): Project {
  return mutateProject(directory, (db) => {
    db.prepare('UPDATE project SET id=?,revision=revision+1').run(randomUUID());
  });
}

export function archiveProject(directory: string, archived: boolean): Project {
  return mutateProject(directory, (db) => {
    db.prepare('UPDATE project SET archived=?').run(
      z.boolean().parse(archived) ? 1 : 0,
    );
  });
}

export function restoreProjectState(
  directory: string,
  input: unknown,
): Project {
  const doc = validateDocument(input);
  return mutateProject(directory, (db) => {
    for (const table of [
      'audio_clips',
      'idea_box_items',
      'idea_boxes',
      'shot_sources',
      'script_blocks',
      'idea_media',
      'board_edges',
      'shot_audio',
      'shot_candidates',
      'shot_assets',
      'ideas',
      'shots',
    ])
      db.exec(`DELETE FROM ${table}`);
    const settings = doc.timelineSettings;
    db.prepare(
      'UPDATE timeline_settings SET width=?,height=?,fps_num=?,fps_den=?,video_gain=?,bgm_gain=? WHERE id=1',
    ).run(
      settings.width,
      settings.height,
      settings.fpsNum,
      settings.fpsDen,
      settings.videoGain,
      settings.bgmGain,
    );
    const existingAssets = new Set(
      (db.prepare('SELECT id FROM assets').all() as Array<{ id: string }>).map(
        (a) => a.id,
      ),
    );
    for (const box of doc.ideaBoxes)
      db.prepare('INSERT INTO idea_boxes VALUES (?,?,?)').run(
        box.id,
        box.name,
        box.position,
      );
    for (const i of doc.ideas) {
      db.prepare(
        'INSERT INTO ideas(id,text,tags,notes,source_asset_id,x,y,kind,payload_json,recorded_at,occurred_at,source_library_id,source_idea_id,source_version) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        i.id,
        i.text,
        i.tags,
        i.notes,
        i.sourceAssetId && existingAssets.has(i.sourceAssetId)
          ? i.sourceAssetId
          : null,
        i.x,
        i.y,
        i.kind,
        JSON.stringify(i.payload),
        i.recordedAt,
        i.occurredAt,
        i.sourceLibraryId,
        i.sourceIdeaId,
        i.sourceVersion,
      );
      if (i.boxId)
        db.prepare('INSERT INTO idea_box_items VALUES (?,?)').run(
          i.id,
          i.boxId,
        );
      for (const m of i.media)
        if (existingAssets.has(m.assetId))
          db.prepare('INSERT INTO idea_media VALUES (?,?,?,?,?,?)').run(
            i.id,
            m.assetId,
            m.role,
            m.position,
            m.inMs,
            m.outMs,
          );
    }
    for (const e of doc.boardEdges)
      db.prepare(
        'INSERT INTO board_edges(id,source,target,source_handle,target_handle,label,relation_kind) VALUES (?,?,?,?,?,?,?)',
      ).run(
        e.id,
        e.source,
        e.target,
        e.sourceHandle,
        e.targetHandle,
        e.label,
        e.kind,
      );
    for (const s of doc.shots)
      db.prepare(
        'INSERT INTO shots(id,position,description,duration_ms,action_dialogue,scene,time_of_day,shot_size,movement,status,needs_review,review_note,props,production_state) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      ).run(
        s.id,
        s.position,
        s.description,
        s.durationMs,
        s.actionDialogue,
        s.scene,
        s.timeOfDay,
        s.shotSize,
        s.movement,
        s.status,
        s.needsReview ? 1 : 0,
        s.reviewNote,
        s.props,
        s.productionState,
      );
    db.exec('DELETE FROM script_blocks');
    for (const b of doc.scriptBlocks)
      db.prepare('INSERT INTO script_blocks VALUES (?,?,?,?,?)').run(
        b.id,
        b.position,
        b.kind,
        b.shotId ? null : b.text,
        b.shotId,
      );
    for (const b of doc.shotCandidates)
      if (existingAssets.has(b.assetId))
        db.prepare('INSERT INTO shot_candidates VALUES (?,?)').run(
          b.shotId,
          b.assetId,
        );
    for (const b of doc.shotAssets)
      if (existingAssets.has(b.assetId))
        db.prepare(
          'INSERT INTO shot_assets(shot_id,asset_id,in_ms,out_ms,source_select_id,source_select_version,source_select_name) VALUES (?,?,?,?,?,?,?)',
        ).run(
          b.shotId,
          b.assetId,
          b.inMs,
          b.outMs,
          b.sourceSelectId ?? null,
          b.sourceSelectVersion ?? null,
          b.sourceSelectName ?? null,
        );
    for (const c of doc.audioClips)
      if (existingAssets.has(c.assetId))
        db.prepare('INSERT INTO audio_clips VALUES (?,?,?,?,?,?,?,?)').run(
          c.id,
          c.assetId,
          c.timelineStartMs,
          c.inMs,
          c.outMs,
          c.gain,
          c.fadeInMs,
          c.fadeOutMs,
        );
    for (const b of doc.shotAudio)
      if (existingAssets.has(b.assetId))
        db.prepare('INSERT INTO shot_audio VALUES (?,?)').run(
          b.shotId,
          b.assetId,
        );
    for (const s of doc.shotSources)
      db.prepare('INSERT INTO shot_sources VALUES (?,?,?,?)').run(
        randomUUID(),
        s.shotId,
        s.ideaId,
        s.excerpt,
      );
  });
}
