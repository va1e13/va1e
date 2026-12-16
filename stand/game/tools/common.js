// Общее для запускателя (tg-run.js) и подключения домена (setup-domain.js): .env и поиск cloudflared.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.join(import.meta.dirname, '..');
export const ENV_FILE = path.join(ROOT, '.env');

export function readEnv() {
  const env = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

export function setEnv(key, value) {
  let text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
  const re = new RegExp(`^\\s*${key}\\s*=.*$`, 'm');
  text = re.test(text) ? text.replace(re, `${key}=${value}`) : `${text.replace(/\s*$/, '')}\n${key}=${value}\n`;
  fs.writeFileSync(ENV_FILE, text);
}

export function findCloudflared() {
  const w = spawnSync('where', ['cloudflared'], { encoding: 'utf8' });
  if (w.status === 0) return w.stdout.split(/\r?\n/)[0].trim();
  const local = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'cloudflared', 'cloudflared.exe'),
    path.join(local, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
  ];
  const pk = path.join(local, 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(pk)) {
    for (const d of fs.readdirSync(pk)) if (/cloudflared/i.test(d)) candidates.push(path.join(pk, d, 'cloudflared.exe'));
  }
  return candidates.find((p) => fs.existsSync(p)) || null;
}
