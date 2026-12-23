// Güvenlik ve performans testlerinin ortak parçaları: geçici veri klasöründe sunucu açar, gerçek veritabanına dokunmaz.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(import.meta.dirname, '../src');
const FLAGS = ['--disable-warning=ExperimentalWarning'];

export async function startServer(port, { https = false, dataDir = path.resolve(import.meta.dirname, `.data-${process.pid}-${port}`), seed = true } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const env = { ...process.env, PORT: String(port), DATA_DIR: dataDir };
  if (seed) execFileSync(process.execPath, [...FLAGS, path.join(SRC, 'seed.js')], { env });
  const proc = spawn(process.execPath, [...FLAGS, path.join(SRC, 'index.js'), ...(https ? ['--https'] : [])], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  for (let i = 0; !log.includes('çalışıyor'); i++) {
    if (i > 150 || proc.exitCode !== null) throw new Error('sunucu başlamadı\n' + log);
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    dataDir,
    origin: `http${https ? 's' : ''}://localhost:${port}`,
    pid: proc.pid,
    log: () => log,
    /** Elektrik kesilmiş gibi aniden kapatır, veriyi silmez */
    async crash() {
      const exited = new Promise((r) => proc.once('exit', r));
      proc.kill('SIGKILL');
      await exited;
    },
    async stop() {
      if (proc.exitCode === null) {
        const exited = new Promise((r) => proc.once('exit', r));
        proc.kill();
        await exited;
      }
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    },
  };
}

/** Kendi çerezini tutan istemci. Yanıt: { status, headers, body, text } */
export function client(origin, cookie = '') {
  const call = async (method, url, body, { form, headers = {} } = {}) => {
    const h = { ...(cookie && { cookie }), ...headers };
    let payload = form;
    if (!form && body !== undefined) {
      h['content-type'] ??= 'application/json';
      payload = typeof body === 'string' ? body : JSON.stringify(body);
    }
    const res = await fetch(`${origin}/api${url}`, { method, headers: h, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch { /* JSON değil */ }
    return { status: res.status, headers: res.headers, body: json, text };
  };
  call.cookie = () => cookie;
  return call;
}

/** Kaynak koddaki bütün API uçları: yeni eklenen uç da kendiliğinden test edilir */
export function allRoutes() {
  const dir = path.join(SRC, 'routes');
  return fs.readdirSync(dir).filter((f) => f !== 'auth.js').flatMap((f) =>
    [...fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/^r\.(get|post|put|patch|delete)\('([^']+)'/gm)]
      .map((m) => ({ method: m[1].toUpperCase(), url: m[2].replace(/:\w+/g, '1') })));
}
