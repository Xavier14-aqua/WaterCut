import type { IdeaInput, ScriptBlock, Shot } from '../../../shared/models';
import type { Project } from '../../../shared/models';

interface EditorContext {
  projectRef: { current: Project | null };
  busyRef: { current: boolean };
  hasPending: (projectId: string, key: string) => boolean;
  recordUndo: (current: Project) => void;
  optimistic: (next: Project) => void;
  schedule: (key: string, action: () => Promise<Project>) => void;
}

export function createProjectEditors({
  projectRef,
  busyRef,
  hasPending,
  recordUndo,
  optimistic,
  schedule,
}: EditorContext) {
  function patchShot(_shot: Shot, patch: Partial<Shot>) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const old = p.shots.find((s) => s.id === _shot.id);
    if (!old) return;
    const key = `shot:${old.id}`;
    if (!hasPending(p.id, key)) recordUndo(p);
    const next = {
      ...old,
      ...patch,
    };
    optimistic({
      ...p,
      shots: p.shots.map((s) => (s.id === next.id ? next : s)),
    });
    schedule(key, () => window.watercut.updateShot(p.directory, next.id, next));
  }

  function patchMeta(_shot: Shot, patch: Partial<Shot>) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const old = p.shots.find((s) => s.id === _shot.id);
    if (!old) return;
    const key = `meta:${old.id}`;
    if (!hasPending(p.id, key)) recordUndo(p);
    const next = {
      ...old,
      ...patch,
    };
    optimistic({
      ...p,
      shots: p.shots.map((s) => (s.id === next.id ? next : s)),
    });
    schedule(key, () =>
      window.watercut.updateShotMetadata(p.directory, next.id, next),
    );
  }

  function patchIdea(id: string, input: IdeaInput) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const key = `idea:${id}`;
    if (!hasPending(p.id, key)) recordUndo(p);
    optimistic({
      ...p,
      ideas: p.ideas.map((i) =>
        i.id === id
          ? {
              ...i,
              ...input,
              id,
            }
          : i,
      ),
    });
    schedule(key, () => window.watercut.updateIdea(p.directory, id, input));
  }

  function patchTrim(
    id: string,
    patch: {
      inMs?: number;
      outMs?: number | null;
    },
  ) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const old = p.shotAssets.find((b) => b.shotId === id);
    if (!old) return;
    const key = `trim:${id}`;
    if (!hasPending(p.id, key)) recordUndo(p);
    const value = {
      ...old,
      ...patch,
    };
    optimistic({
      ...p,
      shotAssets: p.shotAssets.map((b) => (b.shotId === id ? value : b)),
    });
    schedule(key, () =>
      window.watercut.updateTrim(p.directory, id, value.inMs, value.outMs),
    );
  }

  function patchBlock(block: ScriptBlock, text: string) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const key = `block:${block.id}`;
    if (!hasPending(p.id, key)) recordUndo(p);
    optimistic({
      ...p,
      scriptBlocks: p.scriptBlocks.map((b) =>
        b.id === block.id
          ? {
              ...b,
              text,
            }
          : b,
      ),
    });
    schedule(key, () =>
      window.watercut.saveScriptBlock(p.directory, {
        id: block.id,
        kind: block.kind,
        text,
      }),
    );
  }
  return { patchShot, patchMeta, patchIdea, patchTrim, patchBlock };
}
