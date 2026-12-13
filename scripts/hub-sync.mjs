// scripts/hub-sync.mjs — AI OS
// Kullanım: npm run hub:sync (veya her GitHub/Vercel deploy sonrası çalıştır)
import { execSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';

function loadEnvLocal() {
  if (!existsSync('.env.local')) return;
  for (const line of readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#') || !s.includes('=')) continue;
    const [k, ...rest] = s.split('=');
    const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
    if (k && !(k in process.env)) process.env[k.trim()] = val;
  }
}

function categorizePath(p) {
  if (/\/api\//i.test(p) || /^api\//i.test(p) || p.includes('server.py')) return 'API';
  if (/website\//i.test(p) || /templates\//i.test(p)) return 'Sayfalar';
  if (/src\/core\//i.test(p)) return 'Kütüphane';
  if (/src\/updater\//i.test(p) || /scripts\//i.test(p)) return 'Otomasyon & OTA';
  if (/tests\//i.test(p)) return 'Testler';
  return 'Konfigürasyon';
}

function extractRole(filePath) {
  try {
    const lines = readFileSync(filePath, 'utf8').split(/\r?\n/).slice(0, 12);
    for (const line of lines) {
      const m = line.match(/^\s*(?:\/\*\*|\/\/|#)[*!\s]*(.+?)(?:\*\/)?$/);
      if (m && m[1]) {
        const text = m[1].replace(/^\s*\*\s?/, '').trim();
        if (text.length >= 6 && !/^import\b|^export\b|^"""|eslint|@ts-/i.test(text)) {
          return text.slice(0, 180);
        }
      }
    }
  } catch {}
  return `${categorizePath(filePath)} modülü`;
}

loadEnvLocal();
const origin = (process.env.AGENT_HUB_ORIGIN || 'https://emirhnnince.dev').replace(/\/+$/, '');
const projectId = process.env.AGENT_HUB_PROJECT_ID || 'dbb01229776168df75';
const token = process.env.AGENT_HUB_TOKEN || '';
if (!token) {
  console.error('AGENT_HUB_TOKEN bulunamadı (.env.local veya ortam değişkeni gerekli).');
  process.exit(1);
}

const run = (cmd) => { try { return execSync(cmd, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const files = run('git ls-files').split(/\r?\n/).filter(Boolean).slice(0, 300);
const codeMap = files
  .filter((f) => /\.(ts|tsx|js|mjs|astro|vue|py|go|html|cs|ps1|sh)$/i.test(f))
  .slice(0, 80)
  .map((f) => ({ path: f, category: categorizePath(f), role: extractRole(f) }));
const commit = run('git rev-parse --short HEAD');
const branch = run('git branch --show-current');
const subject = run('git log -1 --pretty=%s');

const res = await fetch(`${origin}/api/agent/hub/projects/${projectId}/sync`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    name: 'AI OS',
    kind: 'website',
    repoUrl: 'https://github.com/emirhnnince/ai-os',
    baseUrl: 'https://ai-os-website-mu.vercel.app',
    event: commit ? `commit:${commit}` : 'manual-sync',
    files,
    codeMap,
    runSeoAudit: true,
    handoff: {
      agentName: process.env.AGENT_NAME || 'cli-sync',
      branch,
      lastCommit: commit ? `${commit} ${subject}`.trim() : '',
      inProgress: '',
      knownIssues: '',
      note: subject ? `Son commit: ${subject}` : 'Otomatik hub-sync tamamlandı',
    },
  }),
});

const data = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error('Agent Hub sync hatası:', res.status, data);
  process.exit(1);
}
console.log('Agent Hub senkronize edildi:', { event: data.event, files: data.files, codeMap: codeMap.length, syncedAt: data.syncedAt });
