// 업데이트 적용 · 언어 바꾸기로 앱이 이 탭을 다시 열어도 클라우드 연결이 끊기지 않는다(app-update.js · cloud-core.js).
// 클라우드는 가짜 Dropbox, GitHub 릴리즈는 라우트, 이 HTML 파일은 디스크의 사본에 읽고 쓰는 가짜 파일 핸들(선택 창 대신)로 흉내 낸다.
// 사본에 실제로 쓰므로 [적용] 뒤 다시 열면 새 앱(9.9.9)과 그 파일에 쓴 문서로 열린다.
// 확인하는 것:
// - 클라우드에 연결된 채 [적용] → 다시 연 뒤 묻지 않고 같은 클라우드 파일에 다시 잇는다(자동 연결 설정은 그대로)
// - 클라우드에 이어 두었지만 아직 잇지 않았을 때(열 때 묻는 띠) [적용] → 이 파일에 연결하지 않고 앱만 바꾼다: 연결 기록이 남고 다시 묻는다
//   연결 없이 편집한 변경은 파일에 넣지 않고 임시본으로 남는다
// - 클라우드에서 이 파일과 다른 문서(docId)를 불러온 채 [적용] → 다시 열면 그 문서의 docId로도 같은 클라우드 파일을 찾아 잇는다
// - 새 버전 사본 다운로드: 사본(다른 docId)을 열어도 같은 클라우드 파일을 찾는다
// - 클라우드에 연결된 채 언어를 바꿔 다시 열어도 묻지 않고 잇는다
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs'), crypto = require('crypto')
const APP_KEY = 'dbx-app-key-update'
const IGNORE = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|status of (400|401|404|409|503)/
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, dropbox-api-arg',
  'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-expose-headers': 'dropbox-api-result' }
const API = 'https://api.github.com/repos/cr545l/offidia/releases/latest'
const RAW = /^https:\/\/raw\.githubusercontent\.com\/cr545l\/offidia\/([^/]+)\/offidia\.html$/
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(40) } return false }
const asciiJson = (o) => JSON.stringify(o).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
const send = (route, status, body, extra = {}) => route.fulfill({ status, headers: { ...CORS, 'content-type': typeof body === 'string' ? 'application/octet-stream' : 'application/json', ...extra },
  body: typeof body === 'string' ? body : JSON.stringify(body) })
const DOC_OPEN = 'id="offidia-doc">'
function docBlock(html) { const i = html.indexOf(DOC_OPEN); if (i < 0) return null; const a = i + DOC_OPEN.length; return html.slice(a, html.indexOf('</script>', a)).trim() }
function withDoc(html, doc) { const i = html.indexOf(DOC_OPEN) + DOC_OPEN.length, j = html.indexOf('</script>', i); return html.slice(0, i) + '\n' + JSON.stringify(doc).replace(/</g, '\\u003c') + '\n' + html.slice(j) }
const versionOf = (html) => (/\nconst APP_VERSION = '([^'\n]+)'/.exec(html) || [])[1]

// ---- 가짜 Dropbox(cloud-mirror.test.js의 것과 같다: 로그인은 토큰을 미리 넣어 건너뛴다) ----
function fakeDropbox() {
  const D = { files: new Map(), seq: 1, access: new Set(['dbx-acc-0']), log: [] }
  const rev = () => (D.seq++).toString(16).padStart(9, '0')
  const meta = (f) => ({ '.tag': 'file', id: f.id, name: f.name, path_lower: '/' + f.name.toLowerCase(), path_display: '/' + f.name, rev: f.rev,
    size: Buffer.byteLength(f.content), server_modified: new Date(f.mtime).toISOString().replace(/\.\d+Z$/, 'Z') })
  D.put = (name, content) => { const f = { id: 'id:' + crypto.randomBytes(6).toString('hex'), name, content, rev: rev(), mtime: Date.now() }; D.files.set(f.id, f); return f }
  const find = (p) => D.files.get(p) || [...D.files.values()].find((f) => '/' + f.name.toLowerCase() === String(p).toLowerCase())
  const notFound = { error_summary: 'path/not_found/..', error: { '.tag': 'path', path: { '.tag': 'not_found' } } }
  D.handle = async (route) => {
    const req = route.request(), url = new URL(req.url())
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const hdr = req.headers(), auth = (hdr.authorization || '').replace(/^Bearer /, ''), path = url.pathname
    D.log.push(path)
    if (!D.access.has(auth)) return send(route, 401, { error_summary: 'expired_access_token/..', error: { '.tag': 'expired_access_token' } })
    const json = () => { try { return JSON.parse(req.postData() || 'null') } catch { return null } }
    if (path === '/2/files/get_metadata') { const f = find((json() || {}).path); return f ? send(route, 200, meta(f)) : send(route, 409, notFound) }
    if (path === '/2/files/download') {
      const f = find(JSON.parse(hdr['dropbox-api-arg']).path)
      return f ? send(route, 200, f.content, { 'dropbox-api-result': asciiJson(meta(f)) }) : send(route, 409, notFound)
    }
    if (path === '/2/files/upload') {
      const arg = JSON.parse(hdr['dropbox-api-arg']), body = req.postDataBuffer().toString('utf8'), mode = arg.mode['.tag']
      if (mode === 'add') return send(route, 200, meta(D.put(arg.path.replace(/^\//, ''), body)))
      const f = find(arg.path)
      if (mode === 'update' && (!f || f.rev !== arg.mode.update)) return send(route, 409, { error_summary: 'path/conflict/file/..', error: { '.tag': 'path', reason: { '.tag': 'conflict', conflict: { '.tag': 'file' } } } })
      f.content = body; f.rev = rev(); f.mtime = Date.now()
      return send(route, 200, meta(f))
    }
    return send(route, 404, { error_summary: 'unknown endpoint' })
  }
  return D
}

// ---- 이 HTML 파일: 선택 창 대신 디스크의 사본을 읽고 쓰는 가짜 핸들. window.__pickOK가 참일 때만 고른 것으로 돌려준다 ----
const FAKE_PICKER = () => {
  window.__pickCalls = 0
  window.__pickOK = false
  const name = decodeURIComponent(location.pathname.split('/').pop())
  const handle = { kind: 'file', name,
    queryPermission: async () => 'granted', requestPermission: async () => 'granted', isSameEntry: async () => false,
    getFile: async () => { const r = await window.__localRead(); return new File([r.text], name, { lastModified: r.mtime }) },
    createWritable: async () => {
      const parts = []
      return { write: async (d) => { parts.push(typeof d === 'string' ? d : await d.text()) }, close: async () => { await window.__localWrite(parts.join('')) }, abort: async () => {} }
    } }
  window.showOpenFilePicker = async () => {
    window.__pickCalls++
    if (!window.__pickOK) { const e = new Error('The user aborted a request.'); e.name = 'AbortError'; throw e }
    return [handle]
  }
}

;(async () => {
  const file = H.copy('cloud-update.html', 'full+hook')
  const BASE = fs.readFileSync(file, 'utf8') // 지금 앱(훅 포함) + 시작 문서
  const CUR = versionOf(BASE)
  const NEXT = BASE.replace(`\nconst APP_VERSION = '${CUR}'`, "\nconst APP_VERSION = '9.9.9'") // 새 릴리즈: 훅을 그대로 두어 다시 연 뒤에도 안을 본다
  ok(CUR && NEXT !== BASE, '빌드에 APP_VERSION 줄이 있다', CUR)
  let mtime = 1000
  const D = fakeDropbox(), srv = { raw: 0 }
  const br = await H.chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true })
  await ctx.exposeBinding('__localRead', () => ({ text: fs.readFileSync(file, 'utf8'), mtime }))
  await ctx.exposeBinding('__localWrite', (src, text) => { fs.writeFileSync(file, text); mtime += 1000 })
  await ctx.addInitScript(FAKE_PICKER)
  await ctx.route(/^https:\/\/(api|content)\.dropboxapi\.com\//, D.handle)
  await ctx.route(API, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' },
    body: JSON.stringify({ tag_name: 'v9.9.9', name: 'offidia v9.9.9', body: '- 수정', html_url: 'https://github.com/cr545l/offidia/releases/tag/v9.9.9', published_at: '2026-12-22T03:00:00Z' }) }))
  await ctx.route(RAW, (r) => { srv.raw++; return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'text/plain; charset=utf-8' }, body: NEXT }) })
  const page = await ctx.newPage(); page.setDefaultTimeout(10000)
  const errs = H.watchErrors(page, { ignore: IGNORE })
  await page.goto(H.url(file)); await page.waitForFunction(() => !!window.offidia)
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const status = () => page.evaluate(() => window.offidia.status())
  const version = () => page.evaluate(() => window.offidia.version)
  const ls = (k) => page.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k)
  const lsPut = (k, v) => page.evaluate(([a, b]) => (b == null ? localStorage.removeItem(a) : localStorage.setItem(a, JSON.stringify(b))), [k, v])
  const banner = () => page.evaluate(() => { const b = document.querySelector('.banner'); return b && !b.hidden ? b.dataset.kind : '' })
  const homeDoc = await page.evaluate(() => window.offidia.doc())
  const homeId = homeDoc.docId
  const linkKey = 'offidia:cloud-link:' + homeId
  await page.evaluate((k) => {
    localStorage.setItem('offidia:cloud-apps', JSON.stringify({ dropbox: { appKey: k } }))
    localStorage.setItem('offidia:cloud-auth:dropbox', JSON.stringify({ refresh: 'dbx-ref-0', access: 'dbx-acc-0', exp: Date.now() + 36e5, account: 'me@example.com' }))
    localStorage.setItem('offidia:update-auto', 'false')
  }, APP_KEY)
  const updRecord = { at: Date.now(), tag: 'v9.9.9', version: '9.9.9', name: 'offidia v9.9.9', notes: '- 수정', url: 'https://github.com/cr545l/offidia/releases/tag/v9.9.9', published: '2026-12-22T03:00:00Z' }
  // 디스크의 이 파일을 옛 앱 + doc으로 되돌리고, 클라우드 파일 · 이어 둔 기록을 놓은 뒤 다시 연다
  const fresh = async ({ doc = homeDoc, cloudDoc = doc, links = {} } = {}) => {
    fs.writeFileSync(file, withDoc(BASE, doc)); mtime += 1000
    const f = D.put('노트 ' + D.seq + '.html', withDoc(BASE, cloudDoc))
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^offidia:(cloud-link|draft|mode):/.test(k)) localStorage.removeItem(k) })
    for (const id of [homeId, ...Object.keys(links)]) await lsPut('offidia:cloud-link:' + id, { p: 'dropbox', id: f.id, name: f.name, path: '/' + f.name, ...(links[id] || null) })
    await lsPut('offidia:update:cr545l/offidia', updRecord)
    await page.evaluate(() => { window.__ev && (window.__ev('S.reloading = true')) })
    await page.goto(H.url(file)); await page.waitForFunction(() => !!window.offidia)
    return f
  }
  // 열 때 묻는 띠에서 [연결]
  const connectFromBar = async () => {
    await page.waitForSelector('.banner[data-kind="cloud-ask"]')
    await page.click('.banner[data-kind="cloud-ask"] button.primary')
    ok(await until(async () => (await status()).cloud === 'dropbox'), '띠의 [연결]로 클라우드에 이었다')
  }
  // 배지 → [적용] → (선택 창에서 이 파일) → 다시 열림. between: 다시 열리기 전에 뜨는 대화상자를 처리한다
  const applyUpdate = async (between = null) => {
    await page.waitForSelector('.topbar .upd-badge:not([hidden])')
    await page.click('.topbar .upd-badge')
    await page.waitForSelector('.modal h2:text-is("새 버전 9.9.9")')
    const note = await page.locator('.modal').last().innerText()
    await page.evaluate(() => { window.__pickOK = true })
    const load = page.waitForEvent('load', { timeout: 15000 })
    await page.click('.modal .acts button.primary:has-text("적용")')
    if (between) await between()
    await load
    await page.waitForFunction(() => !!window.offidia)
    return note
  }

  // ---- 1. 클라우드에 연결된 채 [적용] → 다시 연 뒤 묻지 않고 다시 잇는다 ----
  {
    await fresh()
    await connectFromBar()
    const before = await page.evaluate(() => window.offidia.docText())
    const note = await applyUpdate()
    ok(note.includes('클라우드에 있는 파일의 앱도 함께 바꿉니다'), '연결 중: [적용]이 이 파일을 고르라고 안내', note)
    eq('다시 연 앱은 새 버전', await version(), '9.9.9')
    ok(await until(async () => (await status()).cloud === 'dropbox'), '다시 연 뒤 묻지 않고 클라우드에 다시 잇는다', [await status(), await banner()])
    ok((await banner()) !== 'cloud-ask', '연결할지 묻는 띠를 띄우지 않는다', await banner())
    eq('문서는 그대로', await page.evaluate(() => window.offidia.docText()), before)
    eq('자동 연결 설정은 바꾸지 않는다', (await ls(linkKey)).auto, undefined)
    ok(versionOf(fs.readFileSync(file, 'utf8')) === '9.9.9', '이 파일 = 새 앱')
    // 다음에 사용자가 직접 새로고침하면 예전처럼 묻는다(한 번만)
    await ev('S.reloading = true'); await page.reload(); await page.waitForFunction(() => !!window.offidia)
    await page.waitForSelector('.banner[data-kind="cloud-ask"]')
    eq('직접 새로고침: 다시 묻는다(이어 가기는 한 번만)', (await status()).connected, false)
  }

  // ---- 2. 이어 두었지만 아직 잇지 않았을 때(열 때 묻는 띠) [적용] → 이 파일에 연결하지 않고 앱만 바꾼다 ----
  {
    await fresh()
    await page.waitForSelector('.banner[data-kind="cloud-ask"]')
    const before = await page.evaluate(() => window.offidia.docText())
    const note = await applyUpdate()
    ok(note.includes('클라우드에 있는 파일의 앱도 함께 바꿉니다'), '잇기 전: 이 파일에 연결한다고 하지 않고 클라우드 파일의 앱도 함께 바꾼다고 안내', note)
    eq('다시 연 앱은 새 버전', await version(), '9.9.9')
    ok(!!(await ls(linkKey)), '클라우드 연결 기록이 남아 있다(예전: 이 파일에 연결하며 지웠다)')
    await page.waitForSelector('.banner[data-kind="cloud-ask"]')
    eq('업데이트 전처럼 연결할지 묻는다 · 이 파일에 연결하지 않았다', (await status()).connected, false)
    eq('문서는 그대로', await page.evaluate(() => window.offidia.docText()), before)
    await page.click('.banner[data-kind="cloud-ask"] button.primary')
    ok(await until(async () => (await status()).cloud === 'dropbox'), '띠에서 [연결]하면 같은 클라우드 파일에 잇는다')
  }

  // ---- 2b. 연결 없이 편집한 변경은 파일에 넣지 않고 임시본으로 남는다 ----
  {
    await fresh()
    await page.waitForSelector('.banner[data-kind="cloud-ask"]')
    const before = await page.evaluate(() => window.offidia.docText())
    await page.evaluate(() => { void window.offidia.setMode('edit') })
    await page.click('.modal .acts button:has-text("연결 없이 편집")')
    await page.waitForSelector('body.editing')
    await page.evaluate(() => { const d = window.offidia.doc(); d.pages.find((q) => q.id === d.home).blocks.unshift({ id: 'u-edit', type: 'p', html: '연결 없이 쓴 줄' }); return window.offidia.loadDoc(d) })
    ok((await status()).dirty, '연결 없이 편집: 저장 안 된 변경')
    await applyUpdate()
    eq('다시 연 앱은 새 버전', await version(), '9.9.9')
    ok(!docBlock(fs.readFileSync(file, 'utf8')).includes('연결 없이 쓴 줄'), '파일에 연결 없이 쓴 변경을 넣지 않았다')
    eq('파일의 문서는 그대로', await page.evaluate(() => window.offidia.docText()), before)
    ok(!!(await ls(linkKey)), '클라우드 연결 기록이 남아 있다')
    await page.waitForSelector('.banner[data-kind="draft"]')
    ok(true, '연결 없이 쓴 변경은 임시본 띠로 묻는다')
    await page.click('.banner[data-kind="draft"] button.primary') // 복구
    ok(await page.evaluate(() => window.offidia.docText().includes('연결 없이 쓴 줄')), '임시본을 복구하면 변경이 돌아온다')
  }

  // ---- 3. 클라우드에서 다른 문서(docId)를 불러온 채 [적용] → 다시 열면 그 docId로도 같은 클라우드 파일을 찾는다 ----
  {
    const other = { ...homeDoc, docId: 'cloud-other-doc', title: '클라우드 문서' }
    const f = await fresh({ cloudDoc: other })
    await connectFromBar()
    eq('클라우드의 다른 문서를 불러왔다', await page.evaluate(() => window.offidia.doc().docId), other.docId)
    await applyUpdate(async () => {
      await page.waitForSelector('.modal h2:text-is("다른 문서가 들어 있는 파일입니다")')
      await page.click('.modal .acts button:has-text("적용")')
    })
    eq('다시 연 앱은 새 버전', await version(), '9.9.9')
    eq('이 파일에는 클라우드의 문서', await page.evaluate(() => window.offidia.doc().docId), other.docId)
    ok(await until(async () => (await status()).cloud === 'dropbox'), '다시 연 뒤 같은 클라우드 파일에 잇는다(예전: 그 docId로는 기록이 없어 끊겼다)', [await status(), await banner()])
    eq('그 docId로 이어 둔 파일', (await ls('offidia:cloud-link:' + other.docId) || {}).id, f.id)
  }

  // ---- 4. 새 버전 사본 다운로드: 클라우드의 다른 문서를 담은 사본을 열어도 같은 클라우드 파일을 찾는다 ----
  {
    const other = { ...homeDoc, docId: 'cloud-other-doc-2', title: '클라우드 문서 2' }
    const f = await fresh({ cloudDoc: other })
    await connectFromBar()
    await page.click('.topbar .upd-badge')
    await page.waitForSelector('.modal h2:text-is("새 버전 9.9.9")')
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal .acts button:has-text("새 버전 사본 다운로드")')])
    await page.waitForSelector('.modal h2:text-is("새 버전 사본을 내려받았습니다")')
    const copyPath = H.tmp('cloud-update-copy.html')
    await dl.saveAs(copyPath)
    const copy = fs.readFileSync(copyPath, 'utf8')
    ok(versionOf(copy) === '9.9.9' && JSON.parse(docBlock(copy)).docId === other.docId, '사본 = 새 앱 + 클라우드에서 불러온 문서')
    eq('사본의 docId로 이어 둔 파일', (await ls('offidia:cloud-link:' + other.docId) || {}).id, f.id)
    await page.click('.modal .acts button.primary')
    // 연결을 끊으면(잊기) 이번에 남긴 자리도 걷는다
    await ev('cloudForget()')
    eq('연결을 잊으면 사본 자리도 걷는다', await ls('offidia:cloud-link:' + other.docId), null)
  }

  // ---- 5. 클라우드에 연결된 채 언어를 바꿔 다시 열어도 묻지 않고 잇는다 ----
  {
    await fresh()
    await connectFromBar()
    const load = page.waitForEvent('load', { timeout: 15000 })
    void ev('setUiLang("en")')
    await load
    await page.waitForFunction(() => !!window.offidia)
    ok(await until(async () => (await status()).cloud === 'dropbox'), '언어를 바꿔 다시 열어도 클라우드에 다시 잇는다', [await status(), await banner()])
    ok((await banner()) !== 'cloud-ask', '연결할지 묻지 않는다')
    await page.evaluate(() => localStorage.removeItem('offidia:lang'))
  }

  eq('새 버전은 GitHub에서 받았다', srv.raw > 0, true)
  ok(!errs.length, '콘솔 오류 없음', errs)
  await br.close()
  await H.closeAll()
})()
