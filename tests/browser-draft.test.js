// 임시본(browser-draft.js, 이슈 #44): 파일에 쓸 수 없는 브라우저에서 변경을 잃지 않는다.
// 큰 그림은 IndexedDB로 · 고르지 않은 임시본을 덮지 않기 · 내려받기 취소 · 그 사이 바뀐 파일 · 남기지 못하면 알리기 · 잠근 문서
const H = require('./lib/harness'), { ok, eq } = H
const fs = require('fs')
;(async () => {
  const { browser, page: p0 } = await H.open({ kind: 'empty+hook' })
  await p0.close()
  let n = 0
  // 경우마다 새 저장소와 새 파일
  const start = async (init) => {
    const file = H.copy('draft-' + (++n) + '.html', 'empty+hook'), ctx = await browser.newContext({ acceptDownloads: true, locale: 'ko-KR' })
    await ctx.addInitScript(() => { try { delete window.showOpenFilePicker; delete window.showSaveFilePicker } catch {} })
    if (init) await ctx.addInitScript(init)
    const T = { file, ctx, errs: null, page: null }
    T.open = async () => {
      if (T.page) await T.page.close()
      T.page = await ctx.newPage(); T.errs = H.watchErrors(T.page)
      await T.page.goto(H.url(file)); await T.page.waitForFunction(() => !!window.offidia)
    }
    T.ev = (s) => T.page.evaluate((x) => window.__ev(x), s)
    T.add = (text) => T.ev(`(setMode('edit'), commit(() => { pageById(S.doc.home).blocks.push(newBlock('p', { html: ${JSON.stringify(text)} })) }), 1)`)
    T.pic = (id, size) => T.ev(`(setMode('edit'), commit(() => { S.doc.assets[${JSON.stringify(id)}] = 'data:image/png;base64,' + 'A'.repeat(${size}); pageById(S.doc.home).blocks.push(newBlock('image', { src: 'asset:${id}' })) }), 1)`)
    T.has = (text) => T.ev(`docText(S.doc, true).includes(${JSON.stringify(text)})`)
    T.kept = () => T.ev('draftPut().then(() => DRAFT.state)')
    T.banner = () => T.page.waitForSelector('.banner[data-kind="draft"]:not([hidden])', { timeout: 5000 }).then((e) => e.textContent()).catch(() => '')
    T.noBanner = async () => { await T.page.waitForTimeout(400); return T.ev(`bannerKind() !== 'draft'`) }
    T.press = (label) => T.page.click(`.banner button:text-is("${label}")`)
    T.end = async (name) => { ok(!T.errs.length, name + ': no console errors', T.errs.slice(0, 3)); await ctx.close() }
    await T.open()
    fs.writeFileSync(file, await T.ev('docOutText(docOut(pristineShell(), S.doc))')) // 문서가 든 파일로 바꿔 다시 연다
    await T.open()
    return T
  }
  try {
    { // 1. localStorage보다 큰 그림
      const T = await start()
      await T.add('BEFORE'); await T.kept(); await T.pic('big', 7e6); await T.add('AFTER')
      eq('big: kept', await T.kept(), '')
      ok(await T.ev(`(({ idb, body }) => idb === 1 && body === undefined)(lsGet(draftKey(), {}))`), 'big: localStorage only holds a marker')
      await T.open()
      ok(await T.banner(), 'big: offered after reopening'); await T.press('복구')
      eq('big: text and image are back', [await T.has('AFTER'), await T.ev(`(S.doc.assets.big || '').length`)], [true, 7e6 + 22])
      await T.add('MORE'); await T.kept(); await T.open(); await T.banner(); await T.press('복구')
      eq('big: editing a restored draft keeps both', [await T.has('MORE'), await T.ev(`(S.doc.assets.big || '').length`)], [true, 7e6 + 22])
      await T.kept(); await T.open(); await T.banner(); await T.press('버리기')
      await T.ev('DRAFT.chain')
      eq('big: discarding empties IndexedDB', await T.ev(`draftTx('readonly', (d, a) => [d.count(), a.count()]).then((r) => r.map((x) => x.result))`), [0, 0])
      await T.open(); ok(await T.noBanner(), 'big: not offered again'); await T.end('big')
    }
    { // 2. 고르지 않은 임시본은 새 편집이 덮지 않는다
      const T = await start()
      await T.add('OLD-DRAFT'); await T.kept(); await T.open(); ok(await T.banner(), 'ignored: offered')
      await T.add('NEW-DRAFT'); await T.page.waitForTimeout(1100); await T.open(); await T.banner()
      await T.press('복구'); ok(await T.has('NEW-DRAFT') && !(await T.has('OLD-DRAFT')), 'ignored: the newest comes first')
      ok(await T.banner(), 'ignored: then the older one'); await T.press('복구'); ok(await T.has('OLD-DRAFT'), 'ignored: the older one was not overwritten')
      await T.end('ignored')
    }
    { // 3. 내려받기: 취소했을 수 있으니 지우지 않는다. 내려받은 파일을 열면 저절로 지운다
      const T = await start()
      await T.add('DOWNLOADED')
      const [dl] = await Promise.all([T.page.waitForEvent('download'), T.page.keyboard.press('Control+s')])
      const got = H.tmp('got.html'); await dl.saveAs(got)
      ok(!(await T.ev('dirty()')), 'download: not dirty')
      await T.ev(`histFlush(S.pageId)`); await T.page.waitForTimeout(1100); await T.open() // 숨길 때 쌓이는 버전 기록
      ok(/내려받은/.test(await T.banner()), 'download: still offered when the old file is opened')
      fs.copyFileSync(got, T.file); await T.open()
      ok(await T.noBanner() && await T.has('DOWNLOADED'), 'download: opening the saved copy asks nothing')
      eq('download: the draft is gone', await T.ev('draftList(S.doc.docId).length'), 0); await T.end('download')
    }
    { // 4. 임시본을 남긴 뒤 파일이 바뀌었다
      const T = await start()
      await T.add('MINE'); await T.kept(); await T.open(); ok(!/다른 곳에서 바뀌었습니다/.test(await T.banner()), 'moved: same file, plain question')
      const other = await T.ev(`docOutText(docOut(pristineShell(), { ...S.doc, title: 'ELSEWHERE' }))`)
      fs.writeFileSync(T.file, other)
      await T.open(); ok(/다른 곳에서 바뀌었습니다/.test(await T.banner()), 'moved: says the file changed')
      await T.press('파일 내용 남기기'); eq('moved: the file stays', await T.ev('S.doc.title'), 'ELSEWHERE')
      await T.open(); ok(await T.noBanner(), 'moved: not asked again'); await T.end('moved')
    }
    { // 5. 어디에도 남기지 못하면 알린다
      const T = await start(() => { Object.defineProperty(window, 'indexedDB', { value: { open() { throw new Error('no idb') } } }) })
      await T.pic('big', 7e6); eq('no storage: images missing is noticed', await T.kept(), 'text')
      ok(/임시 보관 실패/.test(await T.page.textContent('.status')) && /그림/.test(await T.page.textContent('.toast')), 'no storage: status and toast say so')
      await T.ev(`(Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') }, 1)`)
      eq('no storage: nothing kept', await T.kept(), 'fail'); await T.ctx.close()
    }
    { // 6. 잠근 문서: IndexedDB에도 평문이 남지 않고, 고르지 않은 평문 임시본도 다시 잠근다
      const T = await start(), iter = 'ENC_ITER'
      await T.add('SECRET-OLD'); await T.pic('old', 2e6); await T.kept(); await T.open(); await T.banner()
      await T.ev(`(async () => { const l = await draftReadOthers(), salt = crypto.getRandomValues(new Uint8Array(16)); await encUse(await encDerive('correct horse', salt, ${iter}), salt, ${iter}); await draftRewrite(l) })()`)
      await T.add('SECRET-NEW'); await T.pic('sec', 2e6); eq('locked: kept', await T.kept(), '')
      const raw = await T.ev(`draftTx('readonly', (d, a) => [d.getAll(), a.getAll()]).then((r) => JSON.stringify(r.map((x) => x.result)))`)
      ok(!/SECRET|data:image|AAAAAAAA/.test(raw) && (raw.match(/offidia\/encrypted/g) || []).length === 2, 'locked: both drafts are ciphertext')
      ok(await T.ev(`!JSON.stringify(localStorage).includes('SECRET')`), 'locked: no plaintext in localStorage')
      eq('locked: reads back', await T.ev(`draftIdbGet(draftKey()).then((x) => [x.body.includes('SECRET-NEW'), x.assets.sec.length])`), [true, 2e6 + 22])
      await T.end('locked')
    }
    { // 7. 저장(지우기)이 쓰는 중인 임시본을 되살리지 않는다 · Brave 안내
      const T = await start(() => { Object.defineProperty(navigator, 'brave', { value: {} }) })
      await T.ev('void enterEdit()'); await T.page.waitForSelector('.toast')
      ok((await T.page.textContent('.toast')).includes('brave://flags'), 'brave: tells how to turn file saving on')
      await T.pic('big', 7e6)
      eq('race: a cleared draft stays cleared', await T.ev(`(async () => { const p = draftPut(); await new Promise((r) => setTimeout(r)); clearDraft(); await p; await DRAFT.chain; const c = await draftTx('readonly', (d, a) => [d.count(), a.count()]); return [draftList(S.doc.docId).length, ...c.map((x) => x.result)] })()`), [0, 0, 0])
      await T.end('race')
    }
    { // 8. 기기 간 동기화 방(sync-p2p.js): 큰 임시본은 읽는 데 시간이 걸린다. 고를 때까지 방에 다시 들어가지 않고, 물을 것이 없으면 들어간다
      const T = await start(() => { localStorage.setItem('offidia:p2p-relays', '["ws://127.0.0.1:9"]') }) // 아무도 없는 릴레이
      await T.ev(`lsSet(P2P_ROOM_KEY(), { code: p2pNewCode(), on: true })`)
      await T.pic('big', 7e6); await T.add('ROOM'); eq('room: kept', await T.kept(), '')
      await T.open(); ok(await T.banner(), 'room: offered'); await T.page.waitForTimeout(500)
      eq('room: not joined before the choice', await T.ev('P2P.code'), '')
      await T.ev(`(window.__n = 0, (() => { const f = p2pDocLoaded; p2pDocLoaded = () => { window.__n++; f() } })(), 1)`)
      await T.press('복구'); await T.page.waitForTimeout(500)
      eq('room: joined after restoring, and the room hears about it', [await T.has('ROOM'), await T.ev('!!P2P.code'), await T.ev('window.__n')], [true, true, 1])
      await T.ev(`(DRAFT.state = 'fail', renderStatus(), 1)`)
      ok(/임시 보관 실패/.test(await T.page.textContent('.status')), 'room: a failed draft shows in the status there too', await T.page.textContent('.status'))
      await T.ev(`(DRAFT.state = '', 1)`); await T.kept()
      fs.writeFileSync(T.file, Buffer.from(await T.ev('docOutData(docOut(pristineShell(), S.doc)).then((d) => new Blob([d]).text())')))
      await T.open(); ok(await T.noBanner(), 'room: the saved copy asks nothing'); await T.page.waitForTimeout(500)
      eq('room: joined when there was nothing to ask', await T.ev('!!P2P.code'), true); await T.ctx.close()
    }
  } catch (e) { ok(false, 'test ran without throwing', e.stack || String(e)) }
  await browser.close()
  process.exit(H.fails() ? 1 : 0)
})()
