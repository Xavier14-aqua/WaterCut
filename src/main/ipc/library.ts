import { dialog, ipcMain } from 'electron';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import type { LibraryAsset } from '../../shared/models';
import type { ApplicationContext } from '../services/application-context';

export function registerLibraryIPC(context: ApplicationContext) {
  const {
    libraryResult,
    data,
    activeLibraryRoot,
    registerLibraryAsset,
    allowedProject,
    projectResult,
    importJob,
    thumbnail,
  } = context;
  ipcMain.handle('library:read', (_event, query) => libraryResult(query));

  ipcMain.handle('library:save-idea', async (_event, input) =>
    data.call('library', 'saveLibraryIdea', [activeLibraryRoot(), input]),
  );

  ipcMain.handle('library:box-save', (_event, input) =>
    data.call('library', 'saveLibraryIdeaBox', [activeLibraryRoot(), input]),
  );

  ipcMain.handle('library:box-delete', (_event, id) =>
    data.call('library', 'deleteLibraryIdeaBox', [activeLibraryRoot(), id]),
  );

  ipcMain.handle('library:box-move', (_event, ids, boxId) =>
    data.call('library', 'moveLibraryIdeasToBox', [
      activeLibraryRoot(),
      ids,
      boxId,
    ]),
  );

  ipcMain.handle('library:get-idea', async (_event, id) => {
    const root = activeLibraryRoot(),
      idea = await data.call('library', 'getLibraryIdea', [root, id]);
    for (const media of idea.media) {
      const asset = await data.call('library', 'getLibraryAsset', [
        root,
        media.assetId,
      ]);
      registerLibraryAsset(asset, root);
    }
    return idea;
  });

  ipcMain.handle('library:get-asset', async (_event, id) => {
    const asset = await data.call('library', 'getLibraryAsset', [
      activeLibraryRoot(),
      id,
    ]);
    registerLibraryAsset(asset, activeLibraryRoot());
    return asset;
  });

  ipcMain.handle('library:related', (_event, id) =>
    data.call('library', 'relatedIdeas', [activeLibraryRoot(), id]),
  );

  ipcMain.handle('library:usage', (_event, id, range) =>
    data.call('library', 'listUsage', [activeLibraryRoot(), id, range]),
  );

  ipcMain.handle('select:list', (_event, id) =>
    data.call('library', 'listAssetSelects', [activeLibraryRoot(), id]),
  );

  ipcMain.handle('select:save', (_event, input) =>
    data.call('library', 'saveAssetSelect', [activeLibraryRoot(), input]),
  );

  ipcMain.handle('select:hide', (_event, id) =>
    data.call('library', 'hideAssetSelect', [activeLibraryRoot(), id]),
  );

  ipcMain.handle('select:bind', async (event, directory, shotId, selectId) => {
    const dir = await allowedProject(directory);
    await data.call('workspace', 'bindSelect', [
      dir,
      activeLibraryRoot(),
      shotId,
      selectId,
    ]);
    return projectResult(dir, event.sender);
  });

  ipcMain.handle('library:hide', (_event, kind, id, hidden) =>
    data.call('library', 'setLibraryHidden', [
      activeLibraryRoot(),
      z.enum(['idea', 'asset']).parse(kind),
      id,
      z.boolean().parse(hidden),
    ]),
  );

  ipcMain.handle('library:asset-update', (_event, id, input) =>
    data.call('library', 'updateLibraryAsset', [
      activeLibraryRoot(),
      id,
      input,
    ]),
  );

  ipcMain.handle('library:connect', (_event, source, target, kind, note) =>
    data.call('library', 'connectLibraryIdeas', [
      activeLibraryRoot(),
      source,
      target,
      kind,
      note,
    ]),
  );

  ipcMain.handle('library:disconnect', (_event, id) =>
    data.call('library', 'disconnectLibraryIdeas', [activeLibraryRoot(), id]),
  );

  ipcMain.handle('library:reconcile', async () => {
    await data.call('workspace', 'reconcileCatalog', [activeLibraryRoot()]);
    return libraryResult();
  });

  async function ingestLibraryPaths(
    sender: Electron.WebContents,
    filePaths: string[],
  ): Promise<LibraryAsset[]> {
    const cleanPaths = z
      .array(z.string().min(1).max(2048))
      .min(1)
      .max(24)
      .parse(filePaths)
      .map((item) => path.resolve(item));
    for (const target of cleanPaths) {
      if (!statSync(target).isFile()) throw new Error('仅支持导入普通文件');
    }
    const result = await importJob(sender, async (options) => {
      const root = activeLibraryRoot();
      const imported: LibraryAsset[] = [];
      for (let index = 0; index < cleanPaths.length; index++) {
        if (options.signal.aborted) throw new Error('导入已取消');
        let asset = await data.call(
          'library',
          'importLibraryAsset',
          [root, cleanPaths[index]],
          {
            ...options,
            onProgress: (p) =>
              options.onProgress({
                ...p,
                phase: `${index + 1}/${cleanPaths.length}`,
              }),
          },
        );
        registerLibraryAsset(asset, root);
        await data.call(
          'media',
          'probeLibraryAsset',
          [root, asset.id],
          options,
        );
        if (asset.kind !== 'audio') {
          const palette = await thumbnail(
            path.resolve(root, asset.relativePath),
            path.join(root, 'thumbnails', `${asset.id}.png`),
          );
          if (palette.length)
            asset = await data.call('library', 'updateLibraryAsset', [
              root,
              asset.id,
              { palette },
            ]);
          else
            asset = await data.call('library', 'getLibraryAsset', [
              root,
              asset.id,
            ]);
        } else {
          asset = await data.call('library', 'getLibraryAsset', [
            root,
            asset.id,
          ]);
        }
        registerLibraryAsset(asset, root);
        imported.push(asset);
      }
      return imported;
    });
    return result ?? [];
  }

  ipcMain.handle('library:import', async (event) => {
    const choice = await dialog.showOpenDialog({
      title: '导入图片、视频或音频到全局库',
      properties: ['openFile', 'multiSelections'],
    });
    if (choice.canceled) return null;
    const imported = await ingestLibraryPaths(event.sender, choice.filePaths);
    if (!imported.length) return null;
    return libraryResult();
  });

  ipcMain.handle('library:pick-files', async (event) => {
    const choice = await dialog.showOpenDialog({
      title: '选择附件图片、视频或音频',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '媒体文件',
          extensions: [
            'png',
            'jpg',
            'jpeg',
            'webp',
            'gif',
            'mp4',
            'mov',
            'webm',
            'mp3',
            'wav',
            'm4a',
          ],
        },
      ],
    });
    if (choice.canceled || !choice.filePaths.length) return [];
    return ingestLibraryPaths(event.sender, choice.filePaths);
  });

  ipcMain.handle('library:import-files', async (event, paths) =>
    ingestLibraryPaths(event.sender, paths),
  );

  ipcMain.handle('library:import-paste', async (event, rawInput) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(200),
        bytes: z.instanceof(Uint8Array),
      })
      .parse(rawInput);
    if (!parsed.bytes.byteLength || parsed.bytes.byteLength > 64 * 1024 * 1024)
      throw new Error('粘贴媒体为空或超过 64 MB');
    const safeBase = path
      .basename(parsed.name)
      .replace(/[<>:"/\\|?*]/g, '_')
      .replace(/\p{Cc}/gu, '_');
    const ext = path.extname(safeBase).toLowerCase() || '.png';
    const fileName = path.extname(safeBase) ? safeBase : `${safeBase}${ext}`;
    const tempDir = path.join(os.tmpdir(), `watercut-paste-${randomUUID()}`);
    mkdirSync(tempDir, { recursive: true });
    const tempPath = path.join(tempDir, fileName);
    try {
      writeFileSync(tempPath, parsed.bytes);
      const [asset] = await ingestLibraryPaths(event.sender, [tempPath]);
      if (!asset) throw new Error('导入已取消');
      return asset;
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  ipcMain.handle('library:relink', async (event, id) => {
    const choice = await dialog.showOpenDialog({
      title: '重新定位全局库原件（内容需与原件一致）',
      properties: ['openFile'],
    });
    if (choice.canceled) return null;
    return importJob(event.sender, async (options) => {
      const asset = await data.call(
        'library',
        'relinkLibraryAsset',
        [activeLibraryRoot(), id, choice.filePaths[0]],
        options,
      );
      registerLibraryAsset(asset, activeLibraryRoot());
      return asset;
    });
  });

  ipcMain.handle('library:echoes', async (_event, input) =>
    data.call('library', 'ideaEchoes', [activeLibraryRoot(), input]),
  );
}
