// 클라우드에 (다시) 연결할 때 이 HTML 파일이 이어 온 그 파일에 잇는다. 예전에 다른 파일에 이어지던 길:
// 1) 끊었다가 다시 연결하면 "새 파일로 올리기"가 골라져 있어, [연결]만 누르면 같은 이름의 새 파일이 생겼다
// 2) 기록이 없는 HTML 파일이 같은 docId의 다른 파일이 남긴 기록(자동 연결까지)을 제 것으로 썼다
// 3) 다른 계정으로 로그인해 파일이 보이지 않으면 이어 둔 기록을 지웠다
// 4) Drive 파일 목록의 첫 쪽만 봐서 이어 둔 파일이 목록에 없었다
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs')
const API = 'https://www.googleapis.com/drive/v3'

;(async () => {
  const a = H.copy('right-a.html', 'empty+hook')
  const files = new Map(), S = { seq: 0, page: 100, account: 'me@gmail.com' }
  const put = (name, content, owner = 'me@gmail.com') => { const f = { id: 'F' + ++S.seq, name, content, rev: 1, at: Date.UTC(2026, 0, 1) + S.seq * 1000, owner }; files.set(f.id, f); return f }
  const meta = (f) => ({ id: f.id, name: f.name, size: String(Buffer.byteLength(f.content)), modifiedTime: new Date(f.at).toISOString(), headRevisionId: 'r' + f.rev, trashed: false })
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-upload-content-type', 'access-control-allow-methods': 'GET, POST, PATCH, PUT', 'access-control-expose-headers': 'location' }
  const br = await H.chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1300, height: 900 } })
  const sessions = new Map()
  await ctx.route(/^https?:\/\//, async (route) => {
    const req = route.request(), url = new URL(req.url()), m = req.method(), p = url.pathname
    const send = (status, body, extra = {}) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...extra }, body: typeof body === 'string' ? body : JSON.stringify(body) })
    if (url.hostname !== 'www.googleapis.com') return route.abort()
    if (m === 'OPTIONS') return send(204, '')
    if (p === '/drive/v3/files' && m === 'GET') {
      const all = [...files.values()].filter((f) => f.owner === S.account).sort((x, y) => y.at - x.at), from = +(url.searchParams.get('pageToken') || 0)
      return send(200, { files: all.slice(from, from + S.page).map(meta), ...(from + S.page < all.length ? { nextPageToken: String(from + S.page) } : null) })
    }
    if (p.startsWith('/upload/')) {
      const sid = url.searchParams.get('upload_id'), id = p.split('/files/')[1]
      if (sid) { const s = sessions.get(sid), text = req.postDataBuffer().toString('utf8'); if (!s.id) return send(200, meta(put(s.name, text, S.account))); const f = files.get(s.id); f.content = text; f.rev++; return send(200, meta(f)) }
      if (url.searchParams.get('uploadType') === 'resumable') { const k = 'U' + ++S.seq; sessions.set(k, { id, name: (JSON.parse(req.postData() || '{}')).name }); return send(200, '', { location: `${url.origin}${p}?upload_id=${k}` }) }
      const body = req.postDataBuffer().toString('utf8')
      if (id) { const f = files.get(id); f.content = body; f.rev++; return send(200, meta(f)) }
      const b = /boundary=([^;]+)/.exec(req.headers()['content-type'])[1], parts = body.split('--' + b).slice(1, 3).map((s) => s.slice(s.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, ''))
      return send(200, meta(put(JSON.parse(parts[0]).name, parts[1], S.account)))
    }
    const f = files.get(p.split('/').pop())
    if (!f || f.owner !== S.account) return send(404, { error: { code: 404, message: 'File not found' } })
    return url.searchParams.get('alt') === 'media' ? send(200, f.content) : send(200, meta(f))
  })
  const open = async (file) => {
    const page = await ctx.newPage(); page.setDefaultTimeout(10000)
    page.ev = (s) => page.evaluate((x) => window.__ev(x), s)
    await page.goto(H.url(file)); await page.waitForFunction(() => !!window.offidia)
    page.link = () => page.ev('(cloudLink() || {}).id')
    page.on_ = () => page.waitForFunction(() => window.offidia.status().cloud === 'gdrive')
    page.menu = async () => { void page.ev('void cloudConnectFlow(cloudLink(), null, true)'); await page.waitForSelector('.modal.cl-modal'); await page.selectOption('.cl-provider', 'gdrive'); await page.click('.modal .acts .primary'); await page.waitForSelector('.modal .cl-files') }
    page.picks = () => page.evaluate(() => ({ sel: document.querySelector('input[name="cl-file"]:checked').value, tag: [...document.querySelectorAll('.cl-file')].filter((e) => e.querySelector('.cl-fprev')).map((e) => e.querySelector('input').value), name: document.querySelector('.cl-newname').value }))
    page.done = async () => { await page.click('.modal .acts .primary'); await page.on_() }
    page.banner = () => page.evaluate(() => { const b = document.querySelector('.banner'); return b && !b.hidden ? { kind: b.dataset.kind, text: b.textContent } : null })
    return page
  }
  const login = (page, account) => page.evaluate((acc) => {
    localStorage.setItem('offidia:cloud-apps', JSON.stringify({ gdrive: { clientId: 'c', clientSecret: 's' } }))
    localStorage.setItem('offidia:cloud-auth:gdrive', JSON.stringify({ refresh: 'r', access: 'a', exp: Date.now() + 36e5, account: acc }))
  }, account)

  let A = await open(a)
  // 문서가 든 파일 a와 그 사본 b(docId가 같다)
  const html = await A.ev('docOutData(docOut(pristineShell(), S.doc))')
  await A.close(); fs.writeFileSync(a, html)
  const b = a.replace('right-a.html', 'right-b.html'); fs.copyFileSync(a, b)
  A = await open(a); await login(A, S.account)

  // ---- 1. 처음에는 새로 올리기, 끊었다가 다시 연결하면 그 파일 ----
  await A.menu()
  eq('처음: 새 파일로 올리기가 골라져 있다', (await A.picks()).sel, '')
  await A.done()
  const first = await A.link()
  ok(files.has(first) && files.size === 1, '새 파일을 만들어 이었다', [first, files.size])
  put('딴 문서.html', files.get(first).content) // 더 최근에 고친 다른 파일
  await A.ev('disconnect(true)')
  eq('끊으면 저절로 잇지 않는다', await A.link(), undefined)
  await A.menu()
  let p = await A.picks()
  eq('다시 연결: 이었던 파일이 골라져 있고 표가 붙는다', [p.sel, p.tag], [first, [first]])
  ok(/ \(2\)\.html$/.test(p.name), '새로 올려도 같은 이름을 쓰지 않는다', p.name)
  await A.done()
  eq('다시 연결: 같은 파일 · 새 파일을 만들지 않았다', [await A.link(), files.size], [first, 2])
  await A.ev('disconnect(false)')
  await A.menu()
  eq('이어 둔 채 메뉴에서 연결: 목록에서 확인한다', (await A.picks()).sel, first)
  await A.done()
  await A.ev('cloudSetAuto(true)')

  // 이었던 기록이 없어도 이름이 같은 파일이 있으면 그것을 먼저 고른다
  await A.ev('disconnect(true)'); await A.ev('lsSet(cloudPrevKey(), null)')
  await A.menu(); p = await A.picks()
  eq('같은 이름의 파일을 먼저 고른다(표는 없다)', [p.sel, p.tag], [first, []])
  await A.done(); await A.ev('cloudSetAuto(true)')

  // ---- 2. 기록이 없는 사본 ----
  const B = await open(b)
  await B.waitForSelector('.banner[data-kind="cloud-ask"]')
  const bn = await B.banner()
  ok(/이 위치의 HTML 파일에는 연결 기록이 없습니다/.test(bn.text), '사본: 자동 연결을 따라 하지 않고, 다른 파일의 기록임을 밝혀 묻는다', bn)
  await B.click('.banner .cl-bar-pick'); await B.waitForSelector('.modal .cl-files')
  const other = [...files.values()].find((f) => f.name === '딴 문서.html')
  await B.click('.cl-file:has-text("딴 문서.html")'); await B.done()
  eq('사본: 고른 파일에 잇고, 원래 파일의 기록은 그대로', [await B.link(), await A.link()], [other.id, first])
  await B.close(); await A.close()
  A = await open(a); await A.on_()
  eq('원래 파일은 묻지 않고 제 파일에 잇는다', await A.link(), first)

  // ---- 3. 다른 계정으로 로그인 ----
  await login(A, 'other@gmail.com'); await A.close()
  S.account = 'other@gmail.com'
  A = await open(a)
  await A.waitForSelector('.banner[data-kind="cloud-fail"] .cl-bar-pick')
  ok(/다른 계정/.test((await A.banner()).text), '다른 계정: 이유를 알린다', await A.banner())
  eq('다른 계정: 이어 둔 기록을 지우지 않는다', await A.link(), first)
  S.account = 'me@gmail.com'; await login(A, S.account)
  await A.click('.banner button.primary'); await A.on_()
  eq('원래 계정으로 돌아오면 같은 파일에 잇는다', await A.link(), first)

  // ---- 4. 목록이 여러 쪽 ----
  S.page = 1
  eq('목록: 다음 쪽까지 모두 받는다', await A.ev('CLOUD.gdrive.list().then((l) => l.length)'), files.size)

  // 같은 계정인데 정말 지워졌으면 예전처럼 기록을 지운다
  await A.close(); files.delete(first); A = await open(a)
  await A.waitForFunction(() => /연결을 지웠습니다/.test((document.querySelector('.toast') || {}).textContent || ''))
  eq('지워진 파일: 기록을 지운다', await A.link(), undefined)

  // ---- 5. 새로 받은 배포본은 다른 파일의 예전 시작 id를 물려받지 않는다 ----
  await A.evaluate(() => { for (const k of ['offidia:cloud-link:offidia-demo', 'offidia:cloud-link:offidia-demo:zzz']) localStorage.setItem(k, JSON.stringify({ p: 'gdrive', id: 'X', name: 'x.html', auto: true })) })
  const D = await open(H.copy('right-demo.html', 'full+hook'))
  eq('새 배포본: 연결 기록이 없다', [(await D.ev('S.doc.docId')) !== 'offidia-demo', await D.link()], [true, undefined])
  await br.close()
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외 ::', e && e.stack); process.exit(1) })
