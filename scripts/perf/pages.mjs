// Page and interaction measurements with the locally installed Chrome
// (playwright-core drives it; no browser binary is downloaded or committed).
//
//   node scripts/perf/pages.mjs [--base https://evo-lovat.vercel.app] [--out docs/perf/pages.json]
//        [--runs 2] [--routes home,extinctions] [--profiles desktop,mobile]
//
// Per route and profile: LCP, CLS, TBT (long-task time over 50 ms after FCP),
// long-task count, requests and transferred bytes by kind (application-data,
// API, release data, assets), time to the first idle main thread and JS heap.
// The home route also measures frame times while dragging and zooming the
// geological timeline and dragging the map; the extinctions route measures
// timeline zoom. Mobile uses Lighthouse's slow-4G throttling and 4x CPU slowdown.
import { chromium } from 'playwright-core'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { existsSync } from 'node:fs'

const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1] }
const base = option('--base', 'https://evo-lovat.vercel.app').replace(/\/$/, '')
const out = option('--out', null)
const runs = Number(option('--runs', '2'))
const ROUTES = {
  home: '/evo/#/home',
  extinctions: '/evo/#/extinctions',
  events: '/evo/#/events',
  research: '/evo/#/research',
  info: '/evo/#/info',
}
const routes = option('--routes', Object.keys(ROUTES).join(',')).split(',')
const PROFILES = {
  desktop: { viewport: { width: 1440, height: 900 }, cpu: 1, network: null, mobile: false },
  mobile: { viewport: { width: 412, height: 823 }, cpu: 4, mobile: true,
    network: { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 } },
}
const profiles = option('--profiles', 'desktop,mobile').split(',')
const executable = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(path => path && existsSync(path))

const kindOf = url => {
  const { pathname, hostname } = new URL(url)
  if (pathname.startsWith('/evo/application-data/')) return 'applicationData'
  if (pathname.startsWith('/api/')) return 'api'
  if (pathname.startsWith('/evo/data/') || pathname.startsWith('/evo/node-map/')) return 'releaseData'
  if (pathname.startsWith('/evo/assets/')) return 'assets'
  if (!hostname.endsWith('vercel.app') && hostname !== 'localhost' && hostname !== '127.0.0.1') return 'thirdParty'
  return 'other'
}
const percentile = (values, p) => {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  return Number(sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))].toFixed(2))
}
const median = values => percentile(values, 50)

const OBSERVER = () => {
  const state = window.__evoPerf = { lcp: 0, cls: 0, longTasks: [], fcp: 0 }
  new PerformanceObserver(list => { for (const entry of list.getEntries()) state.lcp = entry.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
  new PerformanceObserver(list => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) state.cls += entry.value }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver(list => { for (const entry of list.getEntries()) state.longTasks.push([entry.startTime, entry.duration]) }).observe({ type: 'longtask', buffered: true })
  new PerformanceObserver(list => { for (const entry of list.getEntries()) if (entry.name === 'first-contentful-paint') state.fcp = entry.startTime }).observe({ type: 'paint', buffered: true })
}

async function frameTimes(page, action) {
  await page.evaluate(() => {
    const frames = window.__evoFrames = []
    let last = performance.now()
    const tick = now => { frames.push(now - last); last = now; if (window.__evoFrames === frames) requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  await action()
  const frames = await page.evaluate(() => { const frames = window.__evoFrames; window.__evoFrames = null; return frames.slice(1) })
  return { frames: frames.length, p50: percentile(frames, 50), p95: percentile(frames, 95), p99: percentile(frames, 99) }
}

async function drag(page, box, dx, steps = 30) {
  const y = box.y + box.height / 2, x = box.x + box.width / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let step = 1; step <= steps; step++) await page.mouse.move(x + dx * step / steps, y)
  await page.mouse.up()
}

async function interactions(page, route) {
  const result = {}
  const timeline = page.locator('svg').filter({ has: page.locator('g[data-rank]') }).first()
  if (await timeline.count()) {
    const box = await timeline.boundingBox()
    if (box) {
      result.timelineDrag = await frameTimes(page, () => drag(page, { ...box, x: box.x + box.width * 0.2, width: 0 }, box.width * 0.4))
      result.timelineZoom = await frameTimes(page, async () => {
        for (const label of ['Zoom in geological timeline', 'Zoom in geological timeline', 'Zoom out geological timeline', 'Zoom out geological timeline']) {
          await page.getByRole('button', { name: label }).first().click().catch(() => {})
          await page.waitForTimeout(120)
        }
      })
    }
  }
  if (route === 'home') {
    const map = page.locator('.paleo-map canvas').first()
    if (await map.count()) {
      const box = await map.boundingBox()
      if (box) {
        result.mapDrag = await frameTimes(page, () => drag(page, box, -box.width * 0.3, 40))
        result.mapZoom = await frameTimes(page, async () => {
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
          for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, i < 4 ? -240 : 240); await page.waitForTimeout(60) }
        })
      }
    }
  }
  return result
}

async function measure(browser, route, profileName) {
  const profile = PROFILES[profileName]
  const context = await browser.newContext({ viewport: profile.viewport, isMobile: profile.mobile, hasTouch: profile.mobile, deviceScaleFactor: profile.mobile ? 2 : 1, serviceWorkers: 'block' })
  await context.addInitScript(OBSERVER)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Performance.enable')
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu })
  if (profile.network) await cdp.send('Network.emulateNetworkConditions', profile.network)
  const requests = new Map()
  cdp.on('Network.requestWillBeSent', ({ requestId, request, timestamp }) => requests.set(requestId, { url: request.url, start: timestamp, bytes: 0 }))
  cdp.on('Network.responseReceived', ({ requestId, response }) => { const entry = requests.get(requestId); if (entry) entry.status = response.status })
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength, timestamp }) => { const entry = requests.get(requestId); if (entry) { entry.bytes = encodedDataLength; entry.end = timestamp } })
  cdp.on('Network.loadingFailed', ({ requestId }) => { const entry = requests.get(requestId); if (entry) entry.failed = true })

  // In flight, counted from Playwright's events, which also cover dedicated workers: the
  // page's CDP session sees a worker's script request start but not finish, and does
  // not see the worker's own requests, so settling on it alone waited for the 45 s cap.
  let inFlight = 0
  page.on('request', () => inFlight++)
  for (const event of ['requestfinished', 'requestfailed']) page.on(event, () => inFlight--)
  const started = Date.now()
  await page.goto(base + ROUTES[route], { waitUntil: 'load', timeout: 120000 })
  // Settle: wait until no request has been in flight for 2 s (cap 45 s).
  let quietSince = Date.now()
  while (Date.now() - started < 45000) {
    const pending = inFlight > 0
    if (pending) quietSince = Date.now()
    else if (Date.now() - quietSince > 2000) break
    await page.waitForTimeout(200)
  }
  const settledMs = Date.now() - started
  const vitals = await page.evaluate(() => {
    const { lcp, cls, longTasks, fcp } = window.__evoPerf
    const navigation = performance.getEntriesByType('navigation')[0]
    let lastLongTaskEnd = fcp
    for (const [start, duration] of longTasks) lastLongTaskEnd = Math.max(lastLongTaskEnd, start + duration)
    return { fcp, lcp, cls, longTasks: longTasks.length,
      tbt: longTasks.filter(([start]) => start >= fcp).reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0),
      // Time to interactive approximation: the end of the last long task after FCP.
      tti: lastLongTaskEnd, domContentLoaded: navigation?.domContentLoadedEventEnd ?? null, load: navigation?.loadEventEnd ?? null }
  })
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({ name, value }) => [name, value]))
  const byKind = {}
  for (const entry of requests.values()) {
    const kind = kindOf(entry.url)
    const bucket = byKind[kind] ??= { requests: 0, bytes: 0, failed: 0, slowestMs: 0 }
    bucket.requests++
    bucket.bytes += entry.bytes
    if (entry.failed || entry.status >= 400) bucket.failed++
    if (entry.end) bucket.slowestMs = Math.max(bucket.slowestMs, Math.round((entry.end - entry.start) * 1000))
  }
  const applicationData = [...requests.values()].filter(entry => kindOf(entry.url) === 'applicationData')
    .map(entry => ({ path: new URL(entry.url).pathname.replace('/evo/application-data/', ''), bytes: entry.bytes, ms: entry.end ? Math.round((entry.end - entry.start) * 1000) : null, status: entry.status ?? null }))
  if (profile.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  const interaction = profileName === 'desktop' ? await interactions(page, route) : {}
  await context.close()
  return {
    ...Object.fromEntries(Object.entries(vitals).map(([key, value]) => [key, typeof value === 'number' ? Number(value.toFixed(key === 'cls' ? 4 : 0)) : value])),
    settledMs, requests: requests.size, transferBytes: [...requests.values()].reduce((sum, entry) => sum + entry.bytes, 0),
    jsHeapMB: Number((metrics.JSHeapUsedSize / 1048576).toFixed(1)), byKind, applicationData, interaction,
  }
}

let browser = await chromium.launch({ executablePath: executable, headless: true })
// A crashed or closed browser is relaunched and the sample retried once.
async function sample(route, profile) {
  try { return await measure(browser, route, profile) } catch (error) {
    console.error(`retrying ${route}/${profile}: ${error.message.split('\n')[0]}`)
    await browser.close().catch(() => {})
    browser = await chromium.launch({ executablePath: executable, headless: true })
    return measure(browser, route, profile)
  }
}
// Results are written after every route so an interrupted run keeps what it measured;
// --resume skips routes already in the output file.
const results = out && process.argv.includes('--resume') && existsSync(out) ? JSON.parse(await readFile(out, 'utf8')).results : {}
const save = () => out && mkdir(dirname(out), { recursive: true }).then(() => writeFile(out, JSON.stringify({ base, measuredAt: new Date().toISOString(), runs, results }, null, 1) + '\n'))
for (const route of routes) for (const profile of profiles) {
  if (results[`${route}/${profile}`]) continue
  const samples = []
  for (let run = 0; run < runs; run++) samples.push(await sample(route, profile))
  const pick = key => median(samples.map(sample => sample[key]))
  const key = `${route}/${profile}`
  results[key] = {
    fcp: pick('fcp'), lcp: pick('lcp'), cls: pick('cls'), tbt: pick('tbt'), longTasks: pick('longTasks'), tti: pick('tti'),
    settledMs: pick('settledMs'), requests: pick('requests'), transferBytes: pick('transferBytes'), jsHeapMB: pick('jsHeapMB'),
    byKind: samples.at(-1).byKind, applicationData: samples.at(-1).applicationData, interaction: samples.at(-1).interaction, samples: samples.length,
  }
  const r = results[key]
  console.log(`${key.padEnd(20)} FCP ${r.fcp} LCP ${r.lcp} CLS ${r.cls} TBT ${r.tbt} long ${r.longTasks} TTI ${r.tti} settled ${r.settledMs} req ${r.requests} KB ${(r.transferBytes / 1024).toFixed(0)} heap ${r.jsHeapMB}MB app-data ${r.byKind.applicationData?.requests ?? 0}/${((r.byKind.applicationData?.bytes ?? 0) / 1024).toFixed(0)}KB api ${r.byKind.api?.requests ?? 0}`)
  for (const [name, value] of Object.entries(r.interaction)) console.log(`   ${name} frames ${value.frames} p50 ${value.p50} p95 ${value.p95} p99 ${value.p99}`)
  await save()
}
await browser.close()
await save()
