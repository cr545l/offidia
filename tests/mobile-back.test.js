// Android 앱의 백 버튼(mobile/viewer.js): 앱 묶음을 가짜 Capacitor로 띄워, 떠 있는 창 · 메뉴를 위에서부터 하나씩 닫고
// 떠 있는 것이 없을 때만 페이지 기록의 뒤로 가는지 본다.
const { spawnSync } = require('child_process')
const path = require('path')
const H = require('./lib/harness'), { ok, eq } = H
const page1 = (id, title) => ({ id, title, icon: '', parent: null, blocks: [{ id: id + '-b', type: 'p', html: 'Text' }] })
const doc = { format: 'offidia/notes', version: 1, docId: 'doc-a', title: 'Alpha', home: 'home', pages: [page1('home', 'Alpha'), page1('two', 'Second')] }

;(async () => {
  const www = path.join(H.dir, 'www')
  const built = spawnSync(process.execPath, [path.join(H.ROOT, 'mobile', 'build.mjs'), www], { encoding: 'utf8' })
  ok(built.status === 0, '앱 묶음을 만든다', built.stderr)
  const browser = await H.chromium.launch()
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage(); page.setDefaultTimeout(8000)
  const errs = H.watchErrors(page)
  await page.addInitScript((doc) => {
    const prefs = { 'offidia-library': JSON.stringify({ documents: [{ id: 'A', docId: 'doc-a', title: 'Alpha', snapshot: 'sa' }], active: 'A', settings: {}, auto: false }) }
    const files = { 'library/sa.json': JSON.stringify(doc) }
    const status = async () => ({ on: true, allowed: true, canAsk: false, exact: true })
    window.Capacitor = { Plugins: {
      App: { addListener: async (name, fn) => { if (name === 'backButton') window.__back = () => fn({ canGoBack: true }) } },
      Preferences: { get: async ({ key }) => ({ value: prefs[key] ?? null }), set: async ({ key, value }) => { prefs[key] = value } },
      Filesystem: {
        readFile: async ({ path }) => { if (!(path in files)) throw new Error('missing ' + path); return { data: files[path] } },
        writeFile: async ({ path, data }) => { files[path] = data }, deleteFile: async ({ path }) => { delete files[path] } },
      CapacitorHttp: {}, OffidiaCredentials: {}, OffidiaUpdate: { source: async () => ({ source: 'apk' }), check: async () => ({}) },
      OffidiaReminders: { addListener: async () => {}, status, known: async () => ({ stamps: {} }), setChannelName: async () => {}, put: async () => {} },
    } }
  }, doc)
  await page.goto('file:///' + path.join(www, 'index.html').replace(/\\/g, '/'))
  await page.waitForSelector('#app .page'); await page.waitForFunction(() => !!window.__back)
  const ev = (f, a) => page.evaluate(f, a)
  const back = async () => { await ev(() => window.__back()); await page.waitForTimeout(200) }
  const has = (sel) => ev((s) => !!document.querySelector(s), sel)
  const hash = () => ev(() => location.hash)
  const openSettings = async () => {
    await page.click('.ws-title'); await page.waitForSelector('.menu')
    await page.locator('.menu .item', { hasText: /^설정/ }).first().click(); await page.waitForSelector('.st-full')
  }

  await ev(() => { document.body.classList.remove('side-hidden'); history.pushState(null, '', '#p/two'); dispatchEvent(new PopStateEvent('popstate')) })
  await page.waitForTimeout(200)
  eq('두 번째 페이지로 옮겼다', await hash(), '#p/two')

  await ev(() => document.body.classList.remove('side-hidden'))
  await page.click('.ws-title'); await page.waitForSelector('.menu')
  await back()
  ok(!(await has('.menu')), '메뉴: 백 버튼으로 닫힌다')

  await openSettings()
  await page.click('.st-item[data-page="appearance"]'); await page.waitForSelector('.st-full.st-cat')
  await page.locator('.st-full select').first().click(); await page.waitForSelector('.menu')
  await back()
  ok(!(await has('.menu')) && await has('.st-full.st-cat'), '설정: 펼친 고르기 칸만 먼저 닫힌다')
  await back()
  ok(await has('.st-full') && !(await has('.st-full.st-cat')), '설정: 분류에서는 분류 목록으로 돌아간다')
  await back()
  ok(!(await has('.modal-back')), '설정: 분류 목록에서는 창을 닫는다')
  eq('창을 닫는 동안 뒤의 페이지는 그대로다', await hash(), '#p/two')

  await back()
  eq('떠 있는 것이 없으면 이전 페이지로 간다', await hash(), '#p/home')
  ok(!errs.length, 'no console errors', errs.slice(0, 5))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
