// Drives the Chrome, Edge or Chromium that is already on this computer, over its debugging pipe: no packages, no open port.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';

const env = process.env, home = homedir(), ls = d => { try { return readdirSync(d).map(f => join(d, f)); } catch { return []; } };

export function findBrowser() {
  const mac = n => `${n}.app/Contents/MacOS/${n}`, os = platform();
  const usual = os === 'win32' ? [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean).flatMap(d => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe'].map(p => join(d, p)))
    : os === 'darwin' ? ['/Applications', join(home, 'Applications')].flatMap(d => ['Google Chrome', 'Microsoft Edge', 'Chromium', 'Brave Browser'].map(n => join(d, mac(n))))
    : (env.PATH || '').split(delimiter).flatMap(d => ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge-stable', 'microsoft-edge', 'brave-browser'].map(n => join(d, n)));
  // browsers that Playwright or Puppeteer have downloaded, as in most agent sandboxes
  const caches = [env.PLAYWRIGHT_BROWSERS_PATH, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ms-playwright'), join(home, '.cache/ms-playwright'), join(home, 'Library/Caches/ms-playwright'), '/opt/pw-browsers', join(home, '.cache/puppeteer/chrome')].filter(Boolean);
  const cached = caches.flatMap(ls).filter(d => /chromium-\d|chrome|[\\/](win|mac|linux)/.test(d) && !/headless_shell/.test(d)).flatMap(ls).flatMap(d => ['chrome.exe', 'chrome', mac('Chromium'), mac('Google Chrome for Testing')].map(n => join(d, n)));
  return [env.CHROME_PATH, ...usual, ...cached].find(p => p && existsSync(p)) || null;
}

export async function openPage(url, { width = 1152, height = 768, software = !!env.WALK_SOFTWARE, onProblem = () => {} } = {}) {
  const exe = findBrowser(); if (!exe) return null;
  const profile = mkdtempSync(join(tmpdir(), 'walkable-'));
  const gpu = software ? ['--use-angle=swiftshader'] : { win32: ['--use-angle=d3d11'], darwin: ['--use-angle=metal'] }[platform()] || [];   // WALK_SOFTWARE=1: without the graphics chip, slower but immune to its driver
  const child = spawn(exe, ['--headless=new', '--remote-debugging-pipe', `--user-data-dir=${profile}`, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', ...gpu, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-background-networking', '--disable-component-update', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--hide-scrollbars', '--mute-audio', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const waiting = new Map(), events = new Map(); let id = 0, chunks = [], gone = null;
  const fail = e => { gone ||= e; for (const w of waiting.values()) w.reject(gone); waiting.clear(); };
  child.on('error', fail); child.on('exit', () => fail(new Error('the browser closed'))); child.stdio[3].on('error', fail); child.stdio[4].on('error', fail);
  child.stdio[4].on('data', data => {
    for (let end; (end = data.indexOf(0)) >= 0; data = data.subarray(end + 1)) {
      chunks.push(data.subarray(0, end)); const m = JSON.parse(Buffer.concat(chunks).toString()); chunks = [];
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w?.reject(new Error(m.error.message)) : w?.resolve(m.result); } else events.get(m.method)?.(m.params);
    }
    if (data.length) chunks.push(data);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { if (gone) return reject(gone); waiting.set(++id, { resolve, reject }); child.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0'); });
  const close = async () => {
    const left = new Promise(r => child.exitCode === null ? child.once('exit', r) : r());
    await Promise.race([send('Browser.close').catch(() => { }), new Promise(r => setTimeout(r, 2000))]);
    await Promise.race([left, new Promise(r => setTimeout(r, 3000))]); if (child.exitCode === null) child.kill();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 }); } catch { /* the system clears its temp folder */ }
  };
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), on = (m, p) => send(m, p, sessionId);
    events.set('Runtime.exceptionThrown', p => onProblem(p.exceptionDetails.exception?.description || p.exceptionDetails.text));
    events.set('Runtime.consoleAPICalled', p => ['error', 'assert'].includes(p.type) && onProblem(p.args.map(a => a.value ?? a.description).join(' ')));
    events.set('Network.requestWillBeSent', p => /^(https?|wss?):/.test(p.request.url) && onProblem(`the page asks the internet for ${p.request.url}`));
    await on('Page.enable'); await on('Runtime.enable'); await on('Network.enable'); await on('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const loaded = new Promise(r => events.set('Page.loadEventFired', r)); await on('Page.navigate', { url }); await loaded;
    // runs a function in the page and brings back what it returns
    const run = async (fn, ...args) => {
      const r = await on('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
    };
    const shot = async () => 'data:image/png;base64,' + (await on('Page.captureScreenshot', { format: 'png' })).data;
    return { exe, run, shot, send: on, close };
  } catch (e) { await close(); throw e; }
}
