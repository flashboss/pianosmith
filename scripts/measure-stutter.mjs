#!/usr/bin/env node
/** Measure playback frame cost / stutter on :5199 via Comet CDP. */
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

const APP_URL = process.argv[2] || `http://127.0.0.1:5199/?stutter=${Date.now()}`
const CDP_PORT = Number(process.env.CDP_PORT || 9261)
const CHROME = process.env.CHROME_PATH || '/Applications/Comet.app/Contents/MacOS/Comet'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function summarize(frames, skip = 30) {
  const sample = frames.slice(skip)
  if (!sample.length) return null
  const sorted = [...sample].sort((a, b) => a - b)
  const avg = sample.reduce((a, b) => a + b, 0) / sample.length
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
  return {
    frames: sample.length,
    fps: +(1000 / avg).toFixed(1),
    avgMs: +avg.toFixed(2),
    p50Ms: +q(0.5).toFixed(2),
    p95Ms: +q(0.95).toFixed(2),
    p99Ms: +q(0.99).toFixed(2),
    maxMs: +Math.max(...sample).toFixed(2),
    over16ms: sample.filter((d) => d > 16.7).length,
    over33ms: sample.filter((d) => d > 33.3).length,
    over50ms: sample.filter((d) => d > 50).length,
  }
}

async function openCdp(wsUrl) {
  const ws = new WebSocket(wsUrl)
  await new Promise((res, rej) => {
    ws.onopen = res
    ws.onerror = rej
  })
  let nextId = 0
  const pending = new Map()
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) reject(new Error(JSON.stringify(msg.error)))
      else resolve(msg.result)
    }
  }
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve, reject })
      const payload = { id, method, params }
      if (sessionId) payload.sessionId = sessionId
      ws.send(JSON.stringify(payload))
    })
  return { send, close: () => ws.close() }
}

async function waitForChrome(port) {
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (res.ok) return res.json()
    } catch {
      /* retry */
    }
    await sleep(200)
  }
  throw new Error('Chrome CDP did not start')
}

const userData = await mkdtemp(path.join(os.tmpdir(), 'ps-stutter-'))
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${userData}`,
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)
const cleanup = async () => {
  try {
    chrome.kill('SIGKILL')
  } catch {
    /* ignore */
  }
  await rm(userData, { recursive: true, force: true }).catch(() => undefined)
}

try {
  const version = await waitForChrome(CDP_PORT)
  const browser = await openCdp(version.webSocketDebuggerUrl)
  await browser.send('Target.setDiscoverTargets', { discover: true })
  const created = await browser.send('Target.createTarget', { url: APP_URL })
  const attached = await browser.send('Target.attachToTarget', {
    targetId: created.targetId,
    flatten: true,
  })
  const sid = attached.sessionId
  const s = (method, params = {}) => browser.send(method, params, sid)
  await s('Runtime.enable')
  await s('Page.enable')
  await s('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  }).catch(() => undefined)

  const evalV = async (expression) => {
    const r = await s('Runtime.evaluate', {
      returnByValue: true,
      awaitPromise: true,
      expression,
    })
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
    return r.result?.value
  }

  for (let i = 0; i < 60; i++) {
    if (await evalV(`!!document.querySelector('#demo')`)) break
    await sleep(200)
  }

  await evalV(`(() => {
    window.__st = { frames: [], longTasks: [], clears: 0, renderMs: [] };
    let last = performance.now();
    const tick = (now) => {
      window.__st.frames.push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (window.__st.longTasks.length < 300) window.__st.longTasks.push(e.duration);
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
    const c = document.querySelector('canvas');
    const ctx = c && c.getContext('2d');
    if (ctx && !ctx.__wrapped) {
      const clear = ctx.clearRect.bind(ctx);
      ctx.clearRect = (...a) => {
        window.__st.clears++;
        return clear(...a);
      };
      ctx.__wrapped = true;
    }
    return true;
  })()`)

  await s('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: 120,
    y: 120,
    button: 'left',
    clickCount: 1,
  })
  await s('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: 120,
    y: 120,
    button: 'left',
    clickCount: 1,
  })
  await sleep(100)

  const demoBox = await evalV(`(() => {
    const b = document.querySelector('#demo');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`)
  if (demoBox) {
    for (let i = 0; i < 2; i++) {
      await s('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: demoBox.x,
        y: demoBox.y,
        button: 'left',
        clickCount: 1,
      })
      await s('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: demoBox.x,
        y: demoBox.y,
        button: 'left',
        clickCount: 1,
      })
      await sleep(350)
    }
  }

  let loaded = false
  for (let i = 0; i < 60; i++) {
    const st = await evalV(`({
      gateHidden: !!document.querySelector('#gate')?.hidden,
      clock: document.querySelector('#clock')?.textContent || '',
      play: document.querySelector('#play')?.textContent || '',
    })`)
    if (i % 10 === 0) console.error('load', JSON.stringify(st))
    if (st.gateHidden && st.clock.includes('/') && st.clock !== '0:00 / 0:00') {
      loaded = true
      break
    }
    await sleep(200)
  }

  await evalV(`(() => {
    const hands = document.querySelector('#hands');
    if (hands && hands.getAttribute('aria-pressed') !== 'true') hands.click();
    const play = document.querySelector('#play');
    if (play && !/pause|pausa/i.test(play.textContent || '')) play.click();
    const ps = window.pianoSmith;
    if (ps?.viz && !ps.viz.__timed) {
      const orig = ps.viz.render.bind(ps.viz);
      ps.viz.render = (t, dt) => {
        const a = performance.now();
        const out = orig(t, dt);
        window.__st.renderMs.push(performance.now() - a);
        return out;
      };
      ps.viz.__timed = true;
    }
    return true;
  })()`)
  await sleep(600)

  const samplePhase = async (name, ms) => {
    await evalV(`Object.assign(window.__st, { frames: [], longTasks: [], clears: 0, renderMs: [] })`)
    await sleep(ms)
    const data = await evalV(`(() => {
      const s = window.__st;
      const renders = s.renderMs.slice();
      const avgR = renders.length ? renders.reduce((a,b)=>a+b,0)/renders.length : 0;
      const sorted = [...renders].sort((a,b)=>a-b);
      return {
        clock: document.querySelector('#clock')?.textContent || '',
        play: document.querySelector('#play')?.textContent || '',
        clears: s.clears,
        longTaskCount: s.longTasks.length,
        longTaskMaxMs: s.longTasks.length ? +Math.max(...s.longTasks).toFixed(1) : 0,
        longTaskSumMs: +s.longTasks.reduce((a,b)=>a+b,0).toFixed(1),
        renderCount: renders.length,
        renderAvgMs: +avgR.toFixed(2),
        renderP95Ms: renders.length ? +sorted[Math.floor(sorted.length*0.95)].toFixed(2) : 0,
        renderMaxMs: renders.length ? +Math.max(...renders).toFixed(2) : 0,
        frames: s.frames.slice(),
        hands: document.querySelector('#hands')?.getAttribute('aria-pressed'),
        view: document.querySelector('#view-sheet')?.getAttribute('aria-pressed') === 'true' ? 'sheet' : 'falling',
      };
    })()`)
    return { phase: name, ...data }
  }

  const falling = await samplePhase('falling_playing', 5000)
  await evalV(`document.querySelector('#view-sheet')?.click()`)
  await sleep(400)
  const sheet = await samplePhase('sheet_playing', 4500)

  const report = {
    url: APP_URL,
    loaded,
    falling: { ...falling, raf: summarize(falling.frames), frames: undefined },
    sheet: { ...sheet, raf: summarize(sheet.frames), frames: undefined },
  }
  const out = '/tmp/pianosmith-stutter-report.json'
  await writeFile(out, JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report, null, 2))
  console.error('wrote', out)
  console.error('MEASURE_DONE')
  browser.close()
  await cleanup()
} catch (error) {
  console.error('FAIL', error)
  await cleanup()
  process.exit(1)
}
