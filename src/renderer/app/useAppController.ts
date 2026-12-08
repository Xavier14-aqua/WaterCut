import { SaveCoordinator } from './save/SaveCoordinator';
import { createProjectEditors } from './editing/project-editors';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { projectDocument, type ProjectDocument } from '../../shared/document';
import {
  emptyPayload,
  type ImportProgress,
  type LibraryAsset,
  type LibraryPage,
  type Project,
  type ResourceDrag,
  type ShotListFilter,
  type StorageSettings,
} from '../../shared/models';
import { type Selection } from './selection';
import { suggestedIdeaOrder } from '../../shared/duration';
import { View } from './navigation';

import { friendly } from './errors';

// Coordinates navigation and shared project/library state. Saving and editors have separate owners.
export function useAppController() {
  const [mode, setMode] = useState<'journal' | 'home' | 'library' | 'project'>(
      () =>
        typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('smoke') === '1'
          ? 'home'
          : 'journal',
    ),
    [view, setView] = useState<View>('board'),
    [project, setProject] = useState<Project | null>(null),
    [library, setLibrary] = useState<LibraryPage | null>(null),
    [settings, setSettings] = useState<StorageSettings | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null),
    [selectedIdeas, setSelectedIdeas] = useState<string[]>([]),
    [globalSelection, setGlobalSelection] = useState<string[]>([]),
    [resourceScope, setResourceScope] = useState<'project' | 'library'>(
      'project',
    ),
    [resourceTab, setResourceTab] = useState<'ideas' | 'assets'>('ideas'),
    [resourceSearch, setResourceSearch] = useState('');
  const [libraryView, setLibraryView] = useState<'global' | 'project'>(
      'global',
    ),
    [libraryProject, setLibraryProject] = useState<Project | null>(null);
  const [shotListFilter, setShotListFilter] = useState<ShotListFilter>({
    onlyGaps: true,
  });
  const libraryProjectRef = useRef<Project | null>(null),
    lastLibraryProjectId = useRef('');
  function applyLibraryProject(next: Project | null) {
    const current = libraryProjectRef.current;
    if (next && current?.id === next.id && next.revision < current.revision)
      return;
    if (next && next.id !== lastLibraryProjectId.current) {
      setSelection(null);
      lastLibraryProjectId.current = next.id;
    }
    libraryProjectRef.current = next;
    setLibraryProject(next);
    if (next && projectRef.current?.id === next.id) applyProject(next);
  }
  const [refresh, setRefresh] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('就绪'),
    [progress, setProgress] = useState<ImportProgress | null>(null),
    [name, setName] = useState(''),
    [showSettings, setShowSettings] = useState(false),
    [showDelivery, setShowDelivery] = useState(false),
    [showArchived, setShowArchived] = useState(false),
    [editor, setEditor] = useState<'project' | 'library' | null>(null),
    [order, setOrder] = useState<string[] | null>(null),
    [orderWarning, setOrderWarning] = useState(false),
    [relationNote, setRelationNote] = useState('');
  const projectRef = useRef<Project | null>(null),
    busyRef = useRef(false),
    editorRef = useRef(editor),
    running = useRef<Promise<unknown>>(Promise.resolve());
  const reported = useRef(new Set<string>());
  const libraryIdRef = useRef('');
  const undoStack = useRef<ProjectDocument[]>([]),
    redoStack = useRef<ProjectDocument[]>([]),
    [, setHistoryTick] = useState(0);
  function bumpHistory() {
    setHistoryTick((n) => n + 1);
  }
  function recordUndoSnapshot(current: Project | null) {
    if (!current) return;
    try {
      const snap = projectDocument(current);
      undoStack.current.push(snap);
      if (undoStack.current.length > 30) undoStack.current.shift();
      redoStack.current = [];
      bumpHistory();
    } catch {
      /* Skip snapshot if intermediate state is not a complete document. */
    }
  }
  const coordinatorRef = useRef<SaveCoordinator | null>(null);
  const saveHandlers = {
    currentProjectId: () => projectRef.current?.id,
    apply: applyProject,
    notify: setMessage,
    formatError: friendly,
  };
  if (!coordinatorRef.current)
    coordinatorRef.current = new SaveCoordinator(saveHandlers);
  const saveCoordinator = coordinatorRef.current;
  saveCoordinator.updateHandlers(saveHandlers);
  editorRef.current = editor;
  function applyProject(remote: Project) {
    const local = projectRef.current;
    if (local?.id === remote.id && remote.revision < local.revision) return;
    if (local?.id === remote.id) {
      const localShots = new Map(local.shots.map((v) => [v.id, v])),
        localIdeas = new Map(local.ideas.map((v) => [v.id, v])),
        localShotAssets = new Map(local.shotAssets.map((v) => [v.shotId, v])),
        localBlocks = new Map(local.scriptBlocks.map((v) => [v.id, v]));
      remote = {
        ...remote,
        shots: remote.shots.map((s) =>
          saveCoordinator.hasPending(remote.id, `shot:${s.id}`) ||
          saveCoordinator.hasPending(remote.id, `meta:${s.id}`)
            ? (localShots.get(s.id) ?? s)
            : s,
        ),
        ideas: remote.ideas.map((i) =>
          saveCoordinator.hasPending(remote.id, `idea:${i.id}`)
            ? (localIdeas.get(i.id) ?? i)
            : i,
        ),
        shotAssets: remote.shotAssets.map((b) =>
          saveCoordinator.hasPending(remote.id, `trim:${b.shotId}`)
            ? (localShotAssets.get(b.shotId) ?? b)
            : b,
        ),
        scriptBlocks: remote.scriptBlocks.map((b) =>
          saveCoordinator.hasPending(remote.id, `block:${b.id}`)
            ? (localBlocks.get(b.id) ?? b)
            : b,
        ),
      };
    } else {
      setShotListFilter({ onlyGaps: true });
      setSelectedIdeas([]);
      setSelection(null);
      setOrder(null);
      undoStack.current = [];
      redoStack.current = [];
      bumpHistory();
    }
    projectRef.current = remote;
    setProject(remote);
    const paths = [
      remote.directory,
      ...readRecent().filter((p) => p !== remote.directory),
    ].slice(0, 8);
    localStorage.setItem('watercut:recentProjects', JSON.stringify(paths));
  }
  function optimistic(next: Project) {
    projectRef.current = next;
    setProject(next);
  }
  async function reloadLibrary() {
    const page = await window.watercut.readLibrary({
      limit: 100,
    });
    if (libraryIdRef.current !== page.id) {
      libraryIdRef.current = page.id;
      setGlobalSelection([]);
    }
    setLibrary(page);
    setRefresh((old) => old + 1);
    return page;
  }
  function refreshed() {
    void reloadLibrary().catch((e) => setMessage(friendly(e)));
  }

  function schedule(key: string, action: () => Promise<Project>) {
    const id = projectRef.current?.id;
    if (id) saveCoordinator.schedule(id, key, action);
  }
  async function runQuiet(
    action: () => Promise<unknown>,
    applyResult: (project: Project) => void = applyProject,
  ): Promise<boolean> {
    if (busyRef.current) return false;
    setMessage('保存中…');
    const prevOp = running.current;
    const operation = (async () => {
      await prevOp.catch(() => undefined);
      try {
        await flush();
        const before = projectRef.current;
        const result = await action();
        if (
          result &&
          typeof result === 'object' &&
          'shots' in result &&
          'directory' in result
        ) {
          const nextProj = result as Project;
          if (
            before &&
            before.id === nextProj.id &&
            nextProj.revision > before.revision
          )
            recordUndoSnapshot(before);
          applyResult(nextProj);
        }
        setMessage(result === null ? '已取消' : '已保存');
        return result !== null;
      } catch (error) {
        setMessage(`操作失败：${friendly(error)}`);
        return false;
      }
    })();
    running.current = operation;
    return operation;
  }

  async function performHistory(isUndo: boolean) {
    if (busyRef.current || !projectRef.current) return;
    const stack = isUndo ? undoStack.current : redoStack.current;
    if (!stack.length) return;
    busyRef.current = true;
    setBusy(true);
    setMessage(isUndo ? '正在撤回…' : '正在重做…');
    const prevOp = running.current;
    const operation = (async () => {
      await prevOp.catch(() => undefined);
      try {
        await flush();
        const current = projectRef.current;
        const target = stack.pop();
        if (!current || !target) return false;
        try {
          const currentDoc = projectDocument(current);
          if (isUndo) redoStack.current.push(currentDoc);
          else undoStack.current.push(currentDoc);
        } catch {}
        bumpHistory();
        const restored = await window.watercut.restoreProjectState(
          current.directory,
          target,
        );
        applyProject(restored);
        setMessage(isUndo ? '已撤回' : '已重做');
        return true;
      } catch (error) {
        setMessage(`操作失败：${friendly(error)}`);
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    })();
    running.current = operation;
    await operation;
  }

  function undo() {
    void performHistory(true);
  }
  function redo() {
    void performHistory(false);
  }
  function flush() {
    return saveCoordinator.flush();
  }
  async function run(
    action: () => Promise<unknown>,
    applyResult: (project: Project) => void = applyProject,
  ): Promise<boolean> {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setMessage('处理中…');
    const operation = (async () => {
      try {
        await flush();
        const before = projectRef.current;
        const result = await action();
        if (
          result &&
          typeof result === 'object' &&
          'shots' in result &&
          'directory' in result
        ) {
          const nextProj = result as Project;
          if (
            before &&
            before.id === nextProj.id &&
            nextProj.revision > before.revision
          )
            recordUndoSnapshot(before);
          applyResult(nextProj);
        }
        await reloadLibrary().catch(() => undefined);
        setMessage(result === null ? '已取消' : '已保存');
        return result !== null;
      } catch (error) {
        setMessage(`操作失败：${friendly(error)}`);
        return false;
      } finally {
        busyRef.current = false;
        setBusy(false);
        setProgress(null);
      }
    })();
    running.current = operation;
    return operation;
  }
  useEffect(() => {
    void window.watercut
      .getStorageSettings()
      .then(setSettings)
      .catch((e) => setMessage(friendly(e)));
    void reloadLibrary().catch((e) =>
      setMessage(`全局库无法打开：${friendly(e)}，可在存储设置中重新选择`),
    );
    const offProgress = window.watercut.onImportProgress(setProgress);
    const offClose = window.watercut.onCloseRequest(async () => {
      try {
        if (editorRef.current && !window.confirm('新灵感尚在编辑，确认退出？'))
          return false;
        if (busyRef.current) {
          await window.watercut.cancelImport();
          await running.current;
        }
        await flush();
        return true;
      } catch (error) {
        setMessage(`退出前保存失败：${friendly(error)}`);
        return false;
      }
    });
    return () => {
      offProgress();
      offClose();
      saveCoordinator.clearTimers();
    };
  }, []);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        busyRef.current ||
        !projectRef.current
      )
        return;
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      const key = event.key.toLowerCase();
      const isUndo = key === 'z' && !event.shiftKey;
      const isRedo = key === 'y' || (key === 'z' && event.shiftKey);
      if (!isUndo && !isRedo) return;
      const stack = isUndo ? undoStack.current : redoStack.current;
      if (!stack.length) return;
      event.preventDefault();
      void performHistory(isUndo);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  function readRecent(): string[] {
    try {
      return JSON.parse(
        localStorage.getItem('watercut:recentProjects') ?? '[]',
      );
    } catch {
      return [];
    }
  }
  async function changeMode(next: 'journal' | 'home' | 'library' | 'project') {
    if (busyRef.current) return;
    try {
      await flush();
      setMode(next);
      setSelection(null);
    } catch (e) {
      setMessage(friendly(e));
    }
  }
  async function changeView(next: View) {
    if (busyRef.current) return;
    try {
      await flush();
      setView(next);
    } catch (e) {
      setMessage(friendly(e));
    }
  }

  const { patchShot, patchMeta, patchIdea, patchTrim, patchBlock } = useMemo(
    () =>
      createProjectEditors({
        projectRef,
        busyRef,
        hasPending: (projectId, key) =>
          saveCoordinator.hasPending(projectId, key),
        recordUndo: recordUndoSnapshot,
        optimistic,
        schedule,
      }),
    [],
  );
  const select = useCallback(
    (
      scope: 'library' | 'project',
      kind: 'idea' | 'asset' | 'shot',
      id: string,
    ) => {
      setSelection({
        scope,
        kind,
        id,
      });
    },
    [],
  );
  const toggleGlobal = useCallback((id: string) => {
    setGlobalSelection((old) =>
      old.includes(id) ? old.filter((v) => v !== id) : [...old, id],
    );
  }, []);
  function duration(scope: 'library' | 'project', id: string, ms: number) {
    const known =
      scope === 'project'
        ? projectRef.current?.assets.find((a) => a.id === id)
        : library?.assets.find((a) => a.id === id);
    if (known?.metadata?.status === 'ready' && known.metadata.durationMs)
      return;
    const key = `${scope}:${scope === 'project' ? projectRef.current?.id : library?.id}:${id}:${ms}`;
    if (reported.current.has(key)) return;
    reported.current.add(key);
    if (scope === 'library')
      void window.watercut
        .updateLibraryAsset(id, {
          durationMs: ms,
        })
        .then(refreshed)
        .catch((e) => {
          reported.current.delete(key);
          setMessage(friendly(e));
        });
    else {
      const p = projectRef.current;
      if (!p) return;
      const asset = p.assets.find((a) => a.id === id);
      if (!asset || asset.durationMs === ms) return;
      void window.watercut
        .updateAssetDuration(p.directory, id, ms)
        .then((result) => {
          if (projectRef.current?.id === result.id) applyProject(result);
        })
        .catch((e) => {
          reported.current.delete(key);
          setMessage(friendly(e));
        });
    }
  }
  function browseDuration(
    scope: 'library' | 'project',
    id: string,
    ms: number,
  ) {
    if (scope === 'library') {
      duration(scope, id, ms);
      return;
    }
    const p = libraryProjectRef.current,
      a = p?.assets.find((a) => a.id === id);
    if (!p || !a || a.durationMs === ms || a.metadata?.durationMs) return;
    void run(
      () => window.watercut.updateAssetDuration(p.directory, id, ms),
      applyLibraryProject,
    );
  }
  async function attach(kind: 'idea' | 'asset', id: string, copy = false) {
    const p = projectRef.current;
    if (!p) {
      setMessage('先打开项目，或选择灵感后孵化新项目');
      return;
    }
    await run(async () => {
      const next =
        kind === 'idea'
          ? await window.watercut.attachLibraryIdeas(p.directory, [id], copy)
          : await window.watercut.attachLibraryAssets(p.directory, [id]);
      if (kind === 'idea') {
        const instances = next.ideas.filter((idea) => idea.sourceIdeaId === id);
        const instance = copy ? instances.at(-1) : instances[0];
        if (instance) {
          setSelectedIdeas([instance.id]);
          setSelection({
            scope: 'project',
            kind: 'idea',
            id: instance.id,
          });
        }
      }
      return next;
    });
  }
  async function dropResource(
    resource: ResourceDrag,
    shotId?: string,
    position?: {
      x: number;
      y: number;
    },
  ) {
    const p = projectRef.current;
    if (!p) return;
    await runQuiet(async () => {
      let next = p,
        assetId = resource.id,
        ideaId = resource.id;
      if (resource.kind === 'select') {
        if (!shotId) throw new Error('请把精华片段拖到分镜卡片上');
        return window.watercut.bindSelect(p.directory, shotId, resource.id);
      }
      if (resource.scope === 'library') {
        next =
          resource.kind === 'idea'
            ? await window.watercut.attachLibraryIdeas(p.directory, [
                resource.id,
              ])
            : await window.watercut.attachLibraryAssets(p.directory, [
                resource.id,
              ]);
        if (resource.kind === 'idea')
          ideaId = next.ideas.find((i) => i.sourceIdeaId === resource.id)!.id;
        else
          assetId = next.assets.find(
            (a) => a.sourceAssetId === resource.id,
          )!.id;
      }
      if (resource.kind === 'idea' && position)
        next = await window.watercut.moveIdea(
          p.directory,
          ideaId,
          position.x,
          position.y,
        );
      if (resource.kind === 'idea' && shotId)
        next = await window.watercut.addShotSource(p.directory, shotId, ideaId);
      if (resource.kind === 'asset' && shotId) {
        const asset = next.assets.find((a) => a.id === assetId);
        if (!asset) throw new Error('素材不存在');
        if (asset.kind === 'audio') {
          next = await window.watercut.linkAudio(p.directory, shotId, assetId);
        } else {
          next = await window.watercut.addCandidate(
            p.directory,
            shotId,
            assetId,
          );
          if (!next.shotAssets.some((b) => b.shotId === shotId)) {
            next = await window.watercut.linkAsset(
              p.directory,
              shotId,
              assetId,
            );
          }
        }
      }
      return next;
    });
  }

  async function ingestExternalFilesToLibrary(
    files: File[],
  ): Promise<LibraryAsset[]> {
    const localPaths: string[] = [];
    const memoryFiles: File[] = [];
    for (const file of files) {
      const filePath = window.watercut.getFilePath(file);
      if (filePath) localPaths.push(filePath);
      else memoryFiles.push(file);
    }
    const collected: LibraryAsset[] = [];
    if (localPaths.length) {
      const fromDisk = await window.watercut.importLibraryFiles(localPaths);
      collected.push(...fromDisk);
    }
    for (const file of memoryFiles) {
      const buffer = await file.arrayBuffer();
      const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const fileName =
        file.name && file.name !== 'image.png'
          ? file.name
          : `剪贴板_${Date.now()}.${ext}`;
      const asset = await window.watercut.importLibraryPaste({
        name: fileName,
        bytes: new Uint8Array(buffer),
      });
      collected.push(asset);
    }
    return collected;
  }

  async function dropExternalFiles(
    files: File[],
    target:
      | { scope: 'library' }
      | {
          scope: 'project';
          shotId?: string;
          boardPoint?: { x: number; y: number };
        },
  ) {
    if (!files.length || busyRef.current) return;
    await run(async () => {
      const imported = await ingestExternalFilesToLibrary(files);
      if (!imported.length) return null;
      if (target.scope === 'library') {
        return true;
      }
      const p = projectRef.current;
      if (!p) return true;
      let next = await window.watercut.attachLibraryAssets(
        p.directory,
        imported.map((a) => a.id),
      );
      const attachedAssets = imported
        .map((libAsset) =>
          next.assets.find((a) => a.sourceAssetId === libAsset.id),
        )
        .filter((a): a is NonNullable<typeof a> => !!a);

      if (target.shotId && attachedAssets.length) {
        let primaryBound = false;
        for (const asset of attachedAssets) {
          if (asset.kind === 'audio') {
            next = await window.watercut.linkAudio(
              p.directory,
              target.shotId,
              asset.id,
            );
          } else if (!primaryBound) {
            next = await window.watercut.linkAsset(
              p.directory,
              target.shotId,
              asset.id,
            );
            primaryBound = true;
          } else {
            next = await window.watercut.addCandidate(
              p.directory,
              target.shotId,
              asset.id,
            );
          }
        }
        setSelection({
          scope: 'project',
          kind: 'shot',
          id: target.shotId,
        });
      } else if (target.boardPoint && attachedAssets.length) {
        for (let i = 0; i < attachedAssets.length; i++) {
          const asset = attachedAssets[i];
          const libAsset = imported[i];
          const beforeIds = new Set(next.ideas.map((item) => item.id));
          next = await window.watercut.createIdea(p.directory, {
            kind: asset.kind === 'image' ? 'mood' : 'note',
            text: asset.name.replace(/\.[^.]+$/, '') || asset.name,
            tags: '',
            notes: '',
            payload: {
              ...emptyPayload,
              colors: libAsset?.palette.slice(0, 5) ?? [],
            },
            occurredAt: new Date().toISOString(),
            media: [
              {
                assetId: asset.id,
                role: asset.kind,
                position: 0,
                inMs: 0,
                outMs: null,
              },
            ],
          });
          const created = next.ideas.find((item) => !beforeIds.has(item.id));
          if (created) {
            next = await window.watercut.moveIdea(
              p.directory,
              created.id,
              Math.round(target.boardPoint.x + i * 36),
              Math.round(target.boardPoint.y + i * 28),
            );
          }
        }
      } else {
        setResourceScope('project');
        setResourceTab('assets');
      }
      return next;
    });
  }

  function moveIdeaOnBoard(id: string, x: number, y: number) {
    const p = projectRef.current;
    if (!p || busyRef.current) return;
    const currentIdea = p.ideas.find((item) => item.id === id);
    if (
      currentIdea &&
      Math.round(currentIdea.x) === Math.round(x) &&
      Math.round(currentIdea.y) === Math.round(y)
    )
      return;
    recordUndoSnapshot(p);
    optimistic({
      ...p,
      ideas: p.ideas.map((item) => (item.id === id ? { ...item, x, y } : item)),
    });
    schedule(`move-idea:${id}`, () =>
      window.watercut.moveIdea(p.directory, id, x, y),
    );
  }
  function prepareOrder() {
    const p = projectRef.current;
    if (!p || !selectedIdeas.length) return;
    const suggestion = suggestedIdeaOrder(p, selectedIdeas);
    setOrder(suggestion.ids);
    setOrderWarning(suggestion.ambiguous);
  }
  const normalizedSearch = useMemo(
    () => resourceSearch.normalize('NFKC').toLowerCase(),
    [resourceSearch],
  );
  const filteredIdeas = useMemo(
      () =>
        project?.ideas.filter((i) =>
          `${i.text} ${i.tags}`
            .normalize('NFKC')
            .toLowerCase()
            .includes(normalizedSearch),
        ) ?? [],
      [project?.ideas, normalizedSearch],
    ),
    filteredAssets = useMemo(
      () =>
        project?.assets.filter((a) =>
          `${a.name} ${a.tags}`
            .normalize('NFKC')
            .toLowerCase()
            .includes(normalizedSearch),
        ) ?? [],
      [project?.assets, normalizedSearch],
    );
  return {
    applyLibraryProject,
    applyProject,
    attach,
    browseDuration,
    busy,
    canRedo: redoStack.current.length > 0,
    canUndo: undoStack.current.length > 0,
    changeMode,
    changeView,
    dropExternalFiles,
    dropResource,
    duration,
    editor,
    filteredAssets,
    filteredIdeas,
    flush,
    globalSelection,
    library,
    libraryProject,
    libraryProjectRef,
    libraryView,
    message,
    mode,
    moveIdeaOnBoard,
    name,
    order,
    orderWarning,
    patchBlock,
    patchIdea,
    patchMeta,
    patchShot,
    patchTrim,
    prepareOrder,
    progress,
    project,
    projectRef,
    readRecent,
    redo,
    refresh,
    refreshed,
    relationNote,
    resourceScope,
    resourceSearch,
    resourceTab,
    run,
    runQuiet,
    select,
    selectedIdeas,
    selection,
    setEditor,
    setGlobalSelection,
    setLibraryView,
    setMessage,
    setMode,
    setName,
    setOrder,
    setRelationNote,
    setResourceScope,
    setResourceSearch,
    setResourceTab,
    setSelectedIdeas,
    setSelection,
    setSettings,
    setShotListFilter,
    setShowArchived,
    setShowDelivery,
    setShowSettings,
    setView,
    settings,
    shotListFilter,
    showArchived,
    showDelivery,
    showSettings,
    toggleGlobal,
    undo,
    view,
  };
}
export type AppModel = ReturnType<typeof useAppController>;
