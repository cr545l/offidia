// Android 앱의 클라우드 문서(mobile/viewer.js · device-copy.js): 앱 묶음을 가짜 Capacitor · 가짜 Dropbox로 띄워, 앱을 껐다 켜도
// 문서가 남고 묻지 않고 다시 잇는지, 올리지 못한 변경이 남았다가 올라가는지, 양쪽이 바뀌면 묻는지, 앱 전용 HTML이 클라우드에 올라가지 않는지,
// 잠근 문서의 기기 사본에 평문이 없고 켤 때 암호를 묻는지, 문서를 바꿔도 연결과 암호가 섞이지 않는지 본다.
const { spawnSync } = require('child_process')
const fs = require('fs'), path = require('path')
const H = require('./lib/harness'), { ok, eq } = H
const { fakeDropbox, docBlock, until, sleep } = require('./lib/mirror-fakes')

const ORIGIN = 'https://localhost', PASS = '비밀번호-1234'
const DOC = (docId, title, text) => ({ format: 'offidia/notes', version: 1, docId, title, home: docId + '-h', pages: [
  { id: docId + '-h', title: title + ' 홈', icon: '', parent: null, blocks: [{ id: docId + '-b', type: 'p', html: text }] }] })
const OPEN = 'id="offidia-doc">'
const withDoc = (html, doc) => { const i = html.indexOf(OPEN) + OPEN.length; return html.slice(0, i) + '\n' + JSON.stringify(doc) + '\n' + html.slice(html.indexOf('</script>', i)) }
const mobileOnly = (s) => s.includes('<script src="viewer.js">') || s.includes('\nwindow.offidiaMobile.prepare.then(')

;(async () => {
  const www = path.join(H.dir, 'www')
  const built = spawnSync(process.execPath, [path.join(H.ROOT, 'mobile', 'build.mjs'), www], { encoding: 'utf8' })
  ok(built.status === 0, '앱 묶음을 만든다', built.stderr)
  const desktop = fs.readFileSync(path.join(www, 'desktop.html'), 'utf8'), index = fs.readFileSync(path.join(www, 'index.html'), 'utf8')
  const hooked = index.replace('\nvoid window.offidiaMobile.start({', () => '\nwindow.__ev = (s) => eval(s)\nvoid window.offidiaMobile.start({')
  const aged = desktop.replace(/\nconst APP_VERSION = '[^']+'/, "\nconst APP_VERSION = '1.4.100'")
  const browser = await H.chromium.launch(), errs = []

  /** 기기 하나: 네이티브 저장소 · 브라우저 저장소가 앱을 다시 켜도 남는다 */
  async function device() {
    const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, locale: 'ko-KR' }), D = fakeDropbox()
    const X = { D, ctx, page: null, offline: false, prefs: {}, files: {}, puts: [] }
    await ctx.route(ORIGIN + '/**', (r) => { const n = new URL(r.request().url()).pathname.slice(1) || 'index.html'
      return r.fulfill(n === 'index.html' ? { contentType: 'text/html', body: hooked } : fs.existsSync(path.join(www, n)) ? { path: path.join(www, n) } : { status: 404, body: '' }) })
    await ctx.route(/dropboxapi\.com/, (r) => (X.offline ? r.abort() : D.handle(r)))
    await ctx.exposeFunction('__native', (op, k, v) => {
      if (op === 'get') return X.prefs[k] ?? null
      if (op === 'set') X.prefs[k] = v
      if (op === 'read') { if (!(k in X.files)) throw new Error('missing'); return X.files[k] }
      if (op === 'write') X.files[k] = v
      if (op === 'del') delete X.files[k]
      if (op === 'put') X.puts.push(k)
    })
    await ctx.addInitScript(() => {
      if (!localStorage['offidia:cloud-apps']) {
        localStorage['offidia:cloud-apps'] = JSON.stringify({ dropbox: { appKey: 'k' } })
        localStorage['offidia:cloud-auth:dropbox'] = JSON.stringify({ refresh: 'r', access: 'dbx-acc-0', exp: Date.now() + 9e7 })
      }
      const N = window.__native, st = async () => ({ on: true, allowed: false, canAsk: false, exact: true })
      window.Capacitor = { Plugins: { App: { addListener: async () => {} }, CapacitorHttp: {}, OffidiaCredentials: {},
        Preferences: { get: async ({ key }) => ({ value: await N('get', key) }), set: ({ key, value }) => N('set', key, value) },
        Filesystem: { readFile: async ({ path }) => ({ data: await N('read', path) }), writeFile: ({ path, data }) => N('write', path, data), deleteFile: ({ path }) => N('del', path) },
        OffidiaUpdate: { source: async () => ({ source: 'play' }), check: async () => ({}) },
        OffidiaReminders: { addListener: async () => {}, status: st, known: async () => ({ stamps: {} }), setChannelName: async () => {}, put: (x) => N('put', x), request: st, setOn: st, openSettings: async () => {} } } }
    })
    X.start = async () => {
      if (X.page) await X.page.close({ runBeforeUnload: false }) // 앱이 죽는다
      X.page = await ctx.newPage(); errs.push(H.watchErrors(X.page, { ignore: /ERR_FAILED|status of (409|503)/ }))
      await X.page.goto(ORIGIN + '/'); await X.page.waitForSelector('#app .page, .enc-lock')
    }
    X.ev = (s) => X.page.evaluate((s) => window.__ev(s), s)
    X.title = () => X.ev('S.doc.title')
    X.lib = () => JSON.parse(X.prefs['offidia-library'] || '{"documents":[]}')
    X.linked = () => until(() => X.ev('!!F.handle && !F.writing && !cloudResuming'))
    X.kept = () => until(() => X.ev('deviceSig() === DEVICE.kept'))
    X.connect = async (name) => {
      await X.page.evaluate(() => { window.offidiaMobile.connectionMenu().filter(Boolean)[0].action() })
      await X.page.waitForSelector('.cl-modal'); await X.page.selectOption('.cl-provider', 'dropbox'); await X.page.click('.cl-modal .acts .primary')
      await X.page.waitForSelector('.cl-pick')
      if (name) await X.page.locator('.cl-file:not(.new)', { hasText: name }).locator('input').check()
      else await X.page.locator('.cl-file.new input[type=radio]').check()
      await X.page.locator('.modal:has(.cl-pick) .acts .primary').click()
      if (name) await X.page.waitForSelector('[data-pick=load]').then((b) => b.click())
      await X.linked(); await X.kept()
    }
    X.type = async (text) => {
      if (!(await X.ev("S.mode === 'edit'"))) { await X.page.click('.mode-btn'); await X.page.waitForSelector('body.editing') }
      const at = `[data-id="${await X.ev('S.doc.home.replace(/-h$/, "-b")')}"] [contenteditable=true]`
      await X.page.click(at); await X.page.keyboard.press('End'); await X.page.keyboard.type(text)
    }
    return X
  }

  // ---- 1. 연결 → 다시 켜기 ----
  const A = await device(), f = A.D.put('note.html', withDoc(aged, DOC('doc-r', '원격', '처음 내용'))), body = () => docBlock(f.content)
  await A.start(); await A.connect('note.html')
  ok(await until(() => !f.content.includes("APP_VERSION = '1.4.100'")), '옛 버전 파일의 앱을 새 앱으로 바꾼다')
  ok(!mobileOnly(f.content), '앱 전용 HTML은 클라우드에 올라가지 않는다')
  eq('보관함에 남는다', A.lib().documents.map((d) => [d.docId, d.store, d.cloud, d.title]), [['doc-r', 'db', true, '원격']])
  await A.type(' 하나'); ok(await until(() => body().includes('처음 내용 하나')), '편집이 올라간다'); await A.kept()
  A.offline = true; await A.start()
  eq('오프라인으로 다시 켜도 마지막 문서가 보인다', [await A.title(), await A.ev('S.doc.pages[0].blocks[0].html'), await A.ev('S.mode')], ['원격', '처음 내용 하나', 'edit'])
  ok(await until(() => A.ev("bannerKind() === 'cloud-fail'")), '못 이었다고 알린다')

  // ---- 2. 올리지 못한 변경 ----
  await A.type(' 둘'); await A.kept()
  ok((await A.page.innerText('.status')).includes('기기에 저장됨 · 동기화 대기'), '상태: 기기에 저장 · 동기화 대기', await A.page.innerText('.status'))
  await A.start(); ok((await A.ev('S.doc.pages[0].blocks[0].html')).endsWith('하나 둘'), '올리지 못한 변경이 다시 켜도 남는다')
  await until(() => A.ev("bannerKind() === 'cloud-fail'")); A.offline = false
  await A.page.evaluate(() => { dispatchEvent(new Event('online')) })
  ok(await until(() => body().includes('하나 둘')), '온라인이 되면 묻지 않고 올린다')
  await A.linked(); await A.kept(); A.offline = true; await A.type(' 셋'); await A.kept(); A.offline = false; await A.start()
  ok(await until(() => body().includes('하나 둘 셋')), '이어진 채 끊겼던 변경도 다시 켜면 올라간다')

  // ---- 3. 다른 기기의 변경 · 양쪽 변경 ----
  await A.linked(); await A.kept(); await A.page.close(); A.page = null
  const remote = (t) => { f.content = withDoc(f.content, DOC('doc-r', '원격', t)); f.rev += 'a'; f.mtime = Date.now() }
  remote('다른 기기'); await A.start()
  ok(await until(() => A.ev("S.doc.pages[0].blocks[0].html === '다른 기기'")), '여기 변경이 없으면 클라우드의 새 내용을 불러온다')
  ok(await A.ev('!S.carried'), '“이어 온 문서 버리기”를 보이지 않는다')
  await A.linked(); await A.kept(); A.offline = true; await A.type(' 내 것'); await A.kept(); await A.page.close(); A.page = null
  remote('남의 것'); A.offline = false; await A.start()
  ok(await until(() => A.ev("bannerKind() === 'cloud-fail'")), '양쪽이 바뀌면 말없이 덮지 않는다')
  eq('둘 다 그대로다', [await A.ev('S.doc.pages[0].blocks[0].html'), body().includes('남의 것')], ['다른 기기 내 것', true])
  await A.page.click('.banner .primary'); await A.page.click('[data-pick=overwrite]')
  ok(await until(() => body().includes('다른 기기 내 것')), '고른 쪽으로 맞춘다')

  // ---- 4. 문서 바꾸기 · 앱 전용 HTML이 올라간 파일 되살리기 ----
  await A.linked(); await A.kept(); await A.page.evaluate(() => window.offidiaMobile.newDocument())
  eq('새 문서는 클라우드에 이어지지 않는다', [await A.ev('!!F.handle'), await A.ev('!!cloudLink()'), A.lib().documents.length], [false, false, 2])
  await A.connect('') // 새 파일로 올리기
  const made = [...A.D.files.values()].pop()
  ok(made !== f && !mobileOnly(made.content), '새 파일로 올려도 앱 전용 HTML이 아니다')
  eq('기기 문서가 클라우드 문서로 바뀐다', [A.lib().documents.length, A.lib().documents.map((d) => d.store), Object.keys(A.files)], [2, ['db', 'db'], []])
  f.content = withDoc(index, DOC('doc-r', '원격', '다른 기기 내 것')); f.rev += 'b'
  await A.page.evaluate(() => { window.offidiaMobile.documentMenu().filter(Boolean).find((x) => x.label === '원격').action() })
  ok(await until(async () => (await A.title()) === '원격'), '목록에서 고르면 그 문서가 열린다'); await A.linked()
  ok(await until(() => !mobileOnly(f.content)), '빈 화면이 되던 파일을 되살린다'); eq('내용은 그대로', JSON.parse(body()).pages[0].blocks[0].html, '다른 기기 내 것')
  fs.writeFileSync(H.tmp('cloud.html'), f.content)
  const pc = await (await browser.newContext()).newPage(); await pc.goto(H.url('cloud.html'))
  ok(await pc.waitForSelector('#app .page', { timeout: 8000 }).catch(() => null), '되살린 파일이 브라우저에서 열린다'); await pc.close()

  // ---- 5. 기기에서 삭제 · 연결 끊기 ----
  await A.linked(); await A.kept(); const before = f.content
  await A.page.evaluate(() => { window.offidiaMobile.documentMenu().filter(Boolean).find((x) => x.icon === 'trash-2').action() })
  await A.page.click('.modal .acts .danger'); await until(() => A.lib().documents.length === 1); await A.start(); await sleep(500)
  eq('지운 문서는 다시 켜도 돌아오지 않고, 클라우드 파일은 남는다', [await A.ev('!!F.handle'), await A.ev("!!linkRead('offidia:cloud-link:doc-r')"), f.content === before], [false, false, true])

  // ---- 6. 예전 앱이 남긴 것: 시작 문서에 붙은 연결 · 임시본 ----
  const B = await device(), g = B.D.put('old.html', withDoc(desktop, DOC('doc-o', '예전', '클라우드 내용')))
  await B.start()
  await B.page.evaluate(({ id, draft }) => { window.__ev(`linkWrite(cloudLinkKey(), { p: 'dropbox', id: '${id}', name: 'old.html' })`); localStorage['offidia:draft:doc-o'] = JSON.stringify({ at: Date.now(), body: draft }) },
    { id: g.id, draft: JSON.stringify(DOC('doc-o', '예전', '못 올린 내용')) })
  await B.start(); ok(await until(async () => (await B.title()) === '예전'), '업데이트한 앱도 이어 둔 파일을 찾는다')
  ok(await until(() => B.ev("bannerKind() === 'draft'")), '예전에 올리지 못한 임시본을 복구할지 묻는다')
  await B.page.click('.banner .primary'); ok(await until(() => docBlock(g.content).includes('못 올린 내용')), '복구하면 클라우드에 올라간다')
  await B.kept(); eq('연결은 문서의 것으로 옮겨진다', await B.ev("[cloudHome, Object.keys(localStorage).filter((k) => k.startsWith('offidia:cloud-link:') && localStorage[k] !== 'false').every((k) => k.includes('doc-o'))]"), ['doc-o', true])

  // ---- 7. 잠근 문서 ----
  const C = await device(), k = C.D.put('locked.html', withDoc(desktop, DOC('doc-l', '비밀제목', '비밀내용')))
  await C.start(); await C.connect('locked.html')
  await C.ev(`(async () => { const s = crypto.getRandomValues(new Uint8Array(16)); await encUse(await encDerive('${PASS}', s, 2000), s, 2000); encChanged('잠금') })()`)
  ok(await until(() => k.content.includes('offidia/encrypted')), '클라우드 파일이 잠긴다'); await C.type(' 추가비밀'); await sleep(2500); await C.linked(); await C.kept()
  const raw = () => C.ev(`(async () => JSON.stringify((await draftTx('readonly', (d) => d.getAll())).result))()`)
  const plain = async () => ['비밀제목', '비밀내용', '추가비밀'].filter((t) => ((X) => X.includes(t))(JSON.stringify([C.prefs, C.files]) + JSON.stringify(C.lib())))
  eq('기기 어디에도 평문이 없다', [(await raw()).includes('offidia/encrypted'), /비밀제목|비밀내용|추가비밀/.test(await raw()), await plain(), await C.ev("Object.values({ ...localStorage }).some((v) => /비밀제목|비밀내용/.test(v))")], [true, false, [], false])
  await C.start()
  ok(await C.page.isVisible('.enc-lock'), '켜면 암호를 묻는다')
  await C.page.fill('.enc-in', '틀린 암호'); await C.page.click('.enc-go'); ok(await until(() => C.page.isVisible('.enc-err')), '틀리면 열지 않는다')
  await C.page.fill('.enc-in', PASS); await C.page.click('.enc-go'); await C.page.waitForSelector('#app .page')
  eq('맞으면 내용이 보인다', await C.ev('S.doc.pages[0].blocks[0].html'), '비밀내용 추가비밀')
  ok(await C.linked(), '묻지 않고 다시 잇는다'); eq('암호를 두 번 묻지 않는다', await C.page.locator('.enc-modal').count(), 0)
  await C.kept(); await C.start(); await C.page.click('.enc-later'); await C.page.waitForSelector('#app .page')
  eq('“나중에”: 시작 문서로 열고 잠근 문서는 그대로', [await C.title() !== '비밀제목', await C.ev('!!F.handle'), C.lib().documents.length, C.lib().active === C.lib().documents[0].id], [true, false, 1, true])
  await C.page.evaluate(() => window.offidiaMobile.newDocument()); await C.type('').catch(() => {})
  eq('다른 문서에 암호가 옮겨 붙지 않는다', [await C.ev('encOn()'), C.lib().documents.map((d) => d.store || 'file')], [false, ['db', 'file']])
  await C.page.evaluate(() => { window.offidiaMobile.documentMenu().filter(Boolean).find((x) => x.icon === 'lock').action() })
  await C.page.waitForSelector('.enc-modal'); await C.page.fill('.enc-modal .enc-in', PASS); await C.page.click('.enc-modal .primary')
  ok(await until(async () => (await C.title()) === '비밀제목'), '목록에서 고르면 암호를 묻고 연다'); ok(await C.ev('encOn()'), '계속 잠근다')

  const bad = errs.flat(); ok(!bad.length, 'no console errors', bad.slice(0, 8))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외 ' + (e && e.stack)); process.exit(1) })
