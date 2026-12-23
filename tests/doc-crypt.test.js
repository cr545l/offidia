// 암호로 잠근 문서(이슈 #37의 3번, doc-crypt.js): 저장은 문서 블록에 봉투(AES-256-GCM, PBKDF2)를, 그림 · 파일은 하나씩 따로 암호화한 자산 블록을 쓴다.
// 파일에 평문(제목 · 글 · 자산 키)이 남지 않는지, 같은 탭은 다시 묻지 않고 읽는지(외부 변경 견주기), 다시 열면 잠금 화면이 묻는지,
// 예전 앱이 봉투를 문서로 읽지 않는지, 임시본도 잠기는지, 암호 바꾸기 · 풀기, 모르는 키 · 고친 봉투를 확인한다.
const fs = require('fs')
const H = require('./lib/harness'), { ok, eq } = H

const TAG = '<script type="application/offidia' + '+asset"'
const count = (s, sub) => s.split(sub).length - 1
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC'
const SVG = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="6" height="6"><rect width="6" height="6" fill="orange"/></svg>'
const SECRET = '비밀 회의록 내용 XYZZY-42'
const SETUP = `window.__mkFile = (name, data, mod = 1000) => {
  const st = { data: data instanceof Blob ? data : new Blob([data]), mod, writes: 0 }
  const handle = { kind: 'file', name, queryPermission: async () => 'granted', requestPermission: async () => 'granted',
    getFile: async () => new File([st.data], name, { lastModified: st.mod }),
    createWritable: async () => { const parts = []; return { write: async (d) => { parts.push(d) }, close: async () => { st.data = new Blob(parts); st.mod += 1000; st.writes++ }, abort: async () => {} } } }
  window.__st = st
  return handle
}
window.__text = () => window.__st.data.text()
'ready'`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// 파일에서 문서가 든 자리(문서 블록 + 자산 블록)와 <title>: 앱 코드에는 색 이름 · 형식 이름 같은 글자가 원래 있다
const dataPart = (s) => { const a = s.indexOf('id="offidia-doc">'), e = s.lastIndexOf('</script>', s.indexOf('<style>', a) > 0 ? s.indexOf('<style>', a) : s.length); return s.slice(a, e) + s.slice(s.indexOf('<title>'), s.indexOf('</title>')) }

;(async () => {
  const T = await H.open({ kind: 'empty+hook', edit: true })
  const { page, ctx } = T
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  await ev(SETUP)
  await page.evaluate(([png, svg, secret]) => window.__ev(`(() => {
    checkpoint()
    S.doc.title = '극비 노트'
    const home = pageById(S.doc.home)
    S.doc.assets['img-red'] = ${JSON.stringify(png)}; S.doc.assets['img-svg'] = ${JSON.stringify(svg)}
    home.blocks.push(newBlock('p', { html: ${JSON.stringify(secret)} }), newBlock('image', { src: 'asset:img-red' }), newBlock('image', { src: 'asset:img-svg' }))
    touched(); renderAll()
  })()`), [PNG, SVG, SECRET])

  // ---- 1. 설정 › 암호에서 잠그기(창에 암호 두 번) ----
  await ev(`openSettings('crypt'), 1`)
  await sleep(300)
  await page.locator('.st-btn', { hasText: '암호 정하기' }).click()
  await page.waitForSelector('.enc-modal')
  const ins = page.locator('.enc-modal .enc-in')
  await ins.nth(0).fill('short'); await ins.nth(1).fill('short')
  await page.click('.enc-modal button[type=submit]')
  eq('too short a passphrase is refused', await page.$eval('.enc-err', (e) => e.textContent), '암호는 8자 이상으로 정하세요')
  await ins.nth(0).fill('correct horse battery'); await ins.nth(1).fill('correct horse battery')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForFunction(() => window.__ev('encOn()'), null, { timeout: 15000 })
  ok(true, 'settings: passphrase set → document is encrypted from now on')
  eq('a save is pending (content unchanged but the file must be rewritten)', await ev('dirty()'), true)
  await page.keyboard.press('Escape'); await sleep(150)
  ok(await page.$('.status .st-lock'), 'status shows a lock')

  // ---- 2. 저장: 봉투 + 자산 블록마다 암호문, 평문이 남지 않는다 ----
  eq('attached to a fake file', await ev(`adopt(__mkFile('secret.html', pristineShell()), false)`), true)
  await ev('flush()')
  await page.waitForFunction(() => window.__ev('__st.writes > 0 && !dirty()'), null, { timeout: 15000 })
  const html = await ev('__text()')
  const body = await ev(`extractDocBlock(${JSON.stringify(html)})`)
  ok(await ev(`encIs(${JSON.stringify(body)})`), 'document block holds the envelope')
  const env = JSON.parse(body)
  eq('envelope fields', [env.format, env.version, env.cipher, env.kdf, env.iter, env.zip], ['offidia/encrypted', 1, 'AES-256-GCM', 'PBKDF2-SHA256', 600000, 'gzip'])
  const data = dataPart(html)
  ok(data.length > 500 && !html.includes(SECRET) && !html.includes('XYZZY') && !html.includes('극비') && !data.includes('img-red') && !data.includes('orange') && !data.includes('svg'), 'no plaintext (text, title, asset keys, svg) in the document part of the file', data.slice(0, 300))
  ok(html.includes('<title>offidia</title>'), 'the HTML title is neutral')
  eq('one encrypted asset block per asset, opaque keys', [count(html, TAG), html.includes('data-key="e1"'), html.includes('data-key="e2"')], [2, true, true])
  eq('old apps cannot read the envelope as a document (they treat it as unreadable, not empty)', await ev(`parseDocText(${JSON.stringify(body)})`), null)

  // 같은 탭: 다시 묻지 않고 푼다 → 견주기는 평문으로
  const back = await ev(`readDocFile(new Blob([${JSON.stringify(html)}])).then((r) => [normBlock(r.body) === normBlock(F.lastBody), sameAssets(r.assets, F.lastAssets), r.assets['img-svg'] === S.doc.assets['img-svg']])`)
  eq('same tab reads it back silently (plaintext compare works)', back, [true, true, true])
  // 바뀌지 않은 자산은 지난번 암호문을 다시 쓴다
  await ev(`(() => { pageById(S.doc.home).blocks.push(newBlock('p', { html: 'more' })); touched() })()`)
  await ev('flush()')
  await page.waitForFunction(() => window.__ev('__st.writes > 1 && !dirty()'), null, { timeout: 15000 })
  const html2 = await ev('__text()')
  const blk = (s) => s.slice(s.indexOf(TAG), s.lastIndexOf('</script>', s.indexOf('data-key="e2"')))
  eq('unchanged assets reuse their ciphertext; the envelope gets a fresh IV', [blk(html2) === blk(html), JSON.parse(await ev(`extractDocBlock(${JSON.stringify(html2)})`)).iv !== env.iv], [true, true])

  // 봉투의 docId를 바꾸면 풀리지 않는다(AAD)
  const tampered = html2.replace(`"docId":"${env.docId}"`, '"docId":"someone-else"')
  eq('tampered docId → cannot open (stays locked)', await ev(`readDocFile(new Blob([${JSON.stringify(tampered)}]), { ask: false }).then((r) => [!!r.locked, encIs(r.body)])`), [true, true])
  // 모르는 키: 묻지 않으면 잠긴 채
  eq('unknown key with ask:false → locked, body stays the envelope', await ev(`(async () => { const keys = new Map(ENC_KEYS); ENC_KEYS.clear(); const r = await readDocFile(new Blob([${JSON.stringify(html2)}]), { ask: false }); for (const [k, v] of keys) ENC_KEYS.set(k, v); return [!!r.locked, r.locked && r.locked.docId === S.doc.docId] })()`), [true, true])

  // ---- 3. 임시본도 잠근다 ----
  // 연결을 끊고 고친다(이어져 있으면 저장하면서 임시본을 지운다)
  await ev(`(() => { disconnect(false); pageById(S.doc.home).blocks.push(newBlock('p', { html: 'draft-only ${SECRET}' })); touched(); draftPut() })()`)
  await page.waitForFunction(() => window.__ev(`!!(lsGet(draftKey(), null) || {}).enc`), null, { timeout: 5000 })
  const draft = await ev('JSON.stringify(lsGet(draftKey(), null))')
  ok(!draft.includes('XYZZY') && !draft.includes('draft-only') && draft.includes('offidia/encrypted'), 'the browser draft is encrypted too')

  // ---- 4. 다시 열기: 잠금 화면 ----
  const saved = H.tmp('reopen.html')
  fs.writeFileSync(saved, html2)
  const p2 = await ctx.newPage(); p2.setDefaultTimeout(15000)
  const errs2 = H.watchErrors(p2)
  await p2.goto(H.url(saved))
  await p2.waitForSelector('.enc-lock')
  eq('lock screen before anything else (no app shell yet)', [await p2.$('.sidebar'), await p2.title()], [null, 'offidia'])
  await p2.fill('.enc-lock .enc-in', 'wrong passphrase')
  await p2.click('.enc-go')
  await p2.waitForSelector('.enc-err:not([hidden])')
  eq('wrong passphrase → error, stays locked', await p2.$eval('.enc-err', (e) => e.textContent), '암호가 맞지 않습니다')
  await p2.fill('.enc-lock .enc-in', 'correct horse battery')
  await p2.click('.enc-go')
  await p2.waitForFunction(() => !!document.querySelector('.blk') && !document.querySelector('.enc-lock'))
  const ev2 = (s) => p2.evaluate((x) => window.__ev(x), s)
  eq('unlocked: the document, its title and assets are back', await ev2(`[S.doc.title, S.doc.assets['img-red'] === ${JSON.stringify(PNG)}, S.doc.assets['img-svg'] === ${JSON.stringify(SVG)}, pageById(S.doc.home).blocks.some((b) => b.html === 'more'), encOn()]`),
    ['극비 노트', true, true, true, true])
  ok((await p2.textContent('.blocks')).includes(SECRET), 'text renders')
  await p2.waitForSelector('[data-kind="draft"]', { timeout: 5000 }).catch(() => null)
  ok(await p2.$('[data-kind="draft"]'), 'the encrypted draft is offered for recovery after unlocking')
  eq('this page knows its own file (plaintext compare against the unlocked block)', await ev2(`isOwnBlock(extractDocBlock(${JSON.stringify(html2)}) && encBootPlain)`), true)
  ok(!errs2.length, 'reopened page: no console errors', errs2.slice(0, 5))
  await p2.close()

  // ---- 5. 암호 바꾸기 → 풀기 ----
  const oldKid = await ev('ENC.kid')
  eq('attached to another fake file', await ev(`adopt(__mkFile('secret2.html', pristineShell()), false)`), true)
  await ev(`void encSetFlow(), 1`)
  await page.waitForSelector('.enc-modal')
  await page.fill('.enc-modal .enc-in', 'nope nope nope')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForSelector('.enc-err:not([hidden])')
  eq('change: the current passphrase is checked first', await page.$eval('.enc-err', (e) => e.textContent), '암호가 맞지 않습니다')
  await page.fill('.enc-modal .enc-in', 'correct horse battery')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForFunction(() => document.querySelectorAll('.enc-modal .enc-in').length === 2)
  await page.locator('.enc-modal .enc-in').nth(0).fill('another passphrase')
  await page.locator('.enc-modal .enc-in').nth(1).fill('another passphrase')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForFunction((k) => window.__ev('ENC.kid') !== k, oldKid, { timeout: 15000 })
  await ev('flush()')
  await page.waitForFunction(() => window.__ev('!dirty()'), null, { timeout: 15000 })
  const html3 = await ev('__text()')
  eq('change: new salt in the file', JSON.parse(await ev(`extractDocBlock(${JSON.stringify(html3)})`)).salt !== env.salt, true)

  await ev(`void encOffFlow(), 1`)
  await page.waitForSelector('.enc-modal')
  await page.fill('.enc-modal .enc-in', 'another passphrase')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForFunction(() => !window.__ev('encOn()'), null, { timeout: 15000 })
  await ev('flush()')
  await page.waitForFunction(() => window.__ev('!dirty()'), null, { timeout: 15000 })
  const plain = await ev('__text()')
  ok(plain.includes(SECRET) && !dataPart(plain).includes('offidia/encrypted') && plain.includes('<title>극비 노트</title>'), 'off: the file is plain again', dataPart(plain).slice(0, 200))
  ok(!(await page.$('.status .st-lock')), 'off: no lock in the status')

  // ---- 6. 다른 기기가 암호를 걸어 올린 파일: 암호를 넣지 않은 것은 깨진 JSON이 아니다 ----
  // 다른 기기의 저장을 흉내 낸다: 이 탭이 모르는 키로 잠근 같은 문서(제목만 바꿈)를 파일에 둔다
  await ev(`(window.__remote = async (pass, title) => {
    const salt = crypto.getRandomValues(new Uint8Array(16)), d = { ...cloneJson(S.doc), assets: S.doc.assets, title }
    const data = await docOutData(docOut(pristineShell(), d, PLG.list, { key: await encDerive(pass, salt, 1000), salt, iter: 1000, kid: encKid(salt, 1000) }))
    __st.data = new Blob([data]); __st.mod += 5000; __st.writes = 0; pollDisk()
  }, 1)`)
  await ev(`void __remote('remote password', '다른 기기 제목'), 1`)
  await page.waitForSelector('.enc-modal')
  await page.locator('.enc-modal .acts button').first().click()
  await page.waitForFunction(() => window.__ev('!!F.conflict'))
  const banner = await page.textContent('[data-kind="conflict"]')
  eq('cancelled passphrase → "locked", not broken JSON', [await ev('F.conflict.kind'), banner.includes('암호로 잠겨 있어'), banner.includes('JSON'), banner.includes('덮어쓰기')], ['locked', true, false, false])
  ok((await page.textContent('.status')).includes('암호를 넣어야 동기화됩니다'), 'status says a passphrase is needed')
  await ev(`(() => { pageById(S.doc.home).blocks.push(newBlock('p', { html: 'local edit' })); touched() })()`)
  await sleep(800)
  eq('saving stays paused: the locked file is not overwritten', await ev('__st.writes'), 0)
  await ev(`(() => { pageById(S.doc.home).blocks.pop(); S.savedRev = S.rev })()`)
  // 띠의 [암호 넣기]로 다시 묻고 잇는다
  await page.click('[data-kind="conflict"] button.primary')
  await page.waitForSelector('.enc-modal')
  await page.fill('.enc-modal .enc-in', 'remote password')
  await page.click('.enc-modal button[type=submit]')
  await page.waitForFunction(() => window.__ev('S.doc.title') === '다른 기기 제목', null, { timeout: 15000 })
  await page.waitForFunction(() => !document.querySelector('[data-kind="conflict"]'))
  eq('entering it later loads the change and keeps the document locked', await ev('[F.conflict, encOn(), !dirty()]'), [null, true, true])
  // 암호를 풀었는데도 읽을 수 없는 봉투는 여전히 깨진 파일이다
  await ev(`(async () => { const t = await __text(); __st.data = new Blob([t.replace(/"docId":"[^"]*","cipher"/, '"docId":"tampered","cipher"')]); __st.mod += 5000; pollDisk() })()`)
  await page.waitForFunction(() => window.__ev('!!F.conflict'))
  eq('a damaged envelope is still reported as unreadable', await ev('F.conflict.kind'), 'invalid')

  // 저장하는 동안 암호가 바뀌어도 문서 블록과 자산은 같은 키로 잠긴다
  eq('passphrase changed mid-save: envelope, salt and assets still match', await ev(`(async () => {
    const mk = async (p) => { const salt = crypto.getRandomValues(new Uint8Array(16)); return [await encDerive(p, salt, 1000), salt, 1000] }
    const a = await mk('first pass'), b = await mk('second pass')
    await encUse(...a)
    const saving = docOutData(docOut(pristineShell(), S.doc)); await encUse(...b)
    const r = await readDocFile(new Blob([await saving]), { ask: false })
    return [r.enc && r.enc.salt === encB64(a[1]), !!parseDocText(r.body, r.assets), Object.keys(r.assets).length]
  })()`), [true, true, 2])

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
