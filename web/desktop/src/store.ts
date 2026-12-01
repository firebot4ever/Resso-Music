import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

let cache: Record<string, unknown> | null = null;

function storePath(): string {
  return path.join(app.getPath('userData'), 'desktop-prefs.json');
}

function loadAll(): Record<string, unknown> {
  if (cache) return cache;
  try {
    const raw = fs.readFileSync(storePath(), 'utf8');
    const parsed = JSON.parse(raw);
    cache = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    cache = {};
  }
  return cache;
}

export function getPref<T>(key: string, fallback: T): T {
  const all = loadAll();
  return key in all ? (all[key] as T) : fallback;
}

export function setPref(key: string, value: unknown): void {
  const all = loadAll();
  all[key] = value;
  try {
    const target = storePath();
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, JSON.stringify(all, null, 2), 'utf8');
  } catch {
    // Ignore disk write failure on read-only environments
  }
}
