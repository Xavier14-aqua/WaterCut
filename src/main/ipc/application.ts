import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

import type { ApplicationContext } from '../services/application-context';

export function registerApplicationIPC(context: ApplicationContext) {
  const { closeGuards, logUIError } = context;
  ipcMain.handle('app:show-in-folder', (_event, targetInput: unknown) => {
    const target = z.string().min(1).max(2048).parse(targetInput),
      resolved = path.resolve(target);
    if (!existsSync(resolved)) return false;
    if (!app.commandLine.hasSwitch('watercut-smoke'))
      shell.showItemInFolder(resolved);
    return true;
  });
  ipcMain.on('app:close-ready', (event, requestId: unknown, ok: unknown) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window && Number.isSafeInteger(requestId) && typeof ok === 'boolean')
      closeGuards.get(window.id)?.acknowledge(requestId as number, ok);
  });

  ipcMain.on('app:request-close', (event) =>
    BrowserWindow.fromWebContents(event.sender)?.close(),
  );

  ipcMain.on('app:ui-error', (event, input) => {
    const parsed = z
      .object({
        scope: z.enum(['app', 'inspector']),
        message: z.string().max(4000),
        stack: z.string().max(20000),
      })
      .safeParse(input);
    if (!parsed.success) return;
    logUIError(parsed.data.scope, parsed.data.message, parsed.data.stack);
    const window = BrowserWindow.fromWebContents(event.sender);
    if (window && parsed.data.scope === 'app')
      closeGuards.get(window.id)?.markUnavailable();
  });
}
