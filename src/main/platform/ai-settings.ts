import { app } from 'electron';
import path from 'node:path';
import { readFileSync } from 'node:fs';

export function aiFile() {
  return path.join(app.getPath('userData'), 'ai-settings.json');
}

export function readAISettings(): {
  model: string;
  baseUrl?: string;
  encryptedKey: string;
} {
  try {
    const parsed = JSON.parse(readFileSync(aiFile(), 'utf8'));
    return {
      model: typeof parsed.model === 'string' ? parsed.model : '',
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      encryptedKey:
        typeof parsed.encryptedKey === 'string' ? parsed.encryptedKey : '',
    };
  } catch {
    return {
      model: '',
      baseUrl: '',
      encryptedKey: '',
    };
  }
}
