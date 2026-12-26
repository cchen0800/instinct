// Drives a separate Google Chrome window with its own empty profile, so the normal browser and its
// settings are never touched. Used for screenshots, checks and the speed test.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface Page {
  send(method: string, params?: object): Promise<any>;
  eval<T = unknown>(js: string): Promise<T>;
  goto(url: string): Promise<void>;
  until(js: string, ms?: number): Promise<void>;
  shot(file: string): Promise<void>;
  key(code: string, key: string, down: boolean): Promise<void>;
  /** Browser errors and warnings since the last goto. */
  errors: string[];
  close(): void;
}

export async function chrome(o: { width?: number; height?: number; headless?: boolean; flags?: string[]; emulate?: boolean; dpr?: number } = {}): Promise<Page> {
  const w = o.width ?? 1920;
  const h = o.height ?? 1080;
  const dir = mkdtempSync(join(tmpdir(), 'instinct-chrome-'));
  const args = [
    `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-sync', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    `--window-size=${Math.min(w, 1440)},${Math.min(h, 860)}`, '--window-position=0,0', ...(o.headless ? ['--headless=new'] : []), ...(o.flags ?? []), 'about:blank',
  ];
  const p: ChildProcess = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', args, { stdio: ['ignore', 'ignore', 'pipe'] });
  // However the test ends, its browser goes with it. A time limit from outside (alarm) arrives as a signal.
  process.on('exit', () => p.kill());
  for (const sig of ['SIGALRM', 'SIGTERM', 'SIGINT'] as const) process.on(sig, () => process.exit(1));
  const ws = await new Promise<string>((ok, bad) => {
    let buf = '';
    const t = setTimeout(() => bad(new Error('Chrome did not start: ' + buf)), 20000);
    p.stderr?.on('data', (d) => {
      buf += d;
      const m = buf.match(/ws:\/\/127\.0\.0\.1:(\d+)\/\S+/);
      if (m) { clearTimeout(t); ok(m[1]); }
    });
  });
  const list = (await (await fetch(`http://127.0.0.1:${ws}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
  const sock = new WebSocket(list.find((x) => x.type === 'page')!.webSocketDebuggerUrl);
  await new Promise((ok) => sock.addEventListener('open', ok, { once: true }));
  let id = 0;
  const wait = new Map<number, [(v: any) => void, (e: Error) => void]>();
  const errors: string[] = [];
  sock.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.id) {
      const [ok, bad] = wait.get(m.id) ?? [];
      wait.delete(m.id);
      if (m.error) bad?.(new Error(m.error.message)); else ok?.(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) errors.push(`${m.params.type}: ` + m.params.args.map((a: any) => a.value ?? a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url ?? ''));
  });
  const send = (method: string, params: object = {}) => new Promise<any>((ok, bad) => { wait.set(++id, [ok, bad]); sock.send(JSON.stringify({ id, method, params })); });
  for (const d of ['Page', 'Runtime', 'Log']) await send(d + '.enable');
  if (o.emulate !== false) await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: o.dpr ?? 1, mobile: false });
  const page: Page = {
    send, errors,
    async eval(js) {
      const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async goto(url) { errors.length = 0; await send('Page.navigate', { url }); await new Promise((r) => setTimeout(r, 150)); await page.until('document.readyState === "complete"'); },
    async until(js, ms = 20000) {
      const end = Date.now() + ms;
      for (;;) {
        if (await page.eval(`!!(${js})`).catch(() => false)) return;
        if (Date.now() > end) throw new Error('timed out waiting for: ' + js + '\n' + errors.join('\n'));
        await new Promise((r) => setTimeout(r, 60));
      }
    },
    async shot(file) { const r = await send('Page.captureScreenshot', { format: file.endsWith('png') ? 'png' : 'jpeg', ...(file.endsWith('png') ? {} : { quality: 92 }) }); writeFileSync(file, Buffer.from(r.data, 'base64')); },
    async key(code, key, down) { await send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : key === 'Enter' ? 13 : 0 }); },
    close() { sock.close(); p.kill(); },
  };
  return page;
}
