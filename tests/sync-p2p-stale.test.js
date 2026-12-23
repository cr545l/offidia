// 기기 간 동기화 · 이슈 #40: 공유 링크로 휴대폰을 이으면 지운 시작 페이지가 되살아나고, 저장이 끝나지 않고, 문서가 통째로 사라지던 것.
// · 배포본의 시작 문서는 기기마다 다른 문서다. 같은 docId여도 손대지 않은 시작 문서는 합치지 않고 상대의 문서를 받는다
// · 저장하지 않고 닫았다가 옛 상태로 다시 연 기기가, 그 뒤에 생긴 페이지를 지운 것으로 전하지 않는다
// · 언어(날짜 표기)가 다른 두 기기 · 내용을 다르게 정리하는 두 기기가 같은 내용을 끝없이 주고받지 않는다
const fs = require('fs')
const H = require('./lib/harness'), { ok, eq } = H, relay = require('./lib/nostr-relay')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const st = `({ doc: S.doc.docId, title: S.doc.title, pages: S.doc.pages.map((p) => p.title).sort(), rev: S.rev, hash: p2pSnapHash(p2pSnapNow()) })`

;(async () => {
  const R = await relay(), RELAYS = JSON.stringify(['ws://127.0.0.1:' + R.port])
  const browser = await H.chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] })
  // kind: 'demo' 배포본 그대로 · 'mine' 배포본에 그대로 쓴 사용자의 저장본(docId는 예전처럼 offidia-demo) · 'own' 자기 docId의 문서
  // legacy: 예전 버전이 남긴 기록이 있어 시작 문서의 docId를 그대로 쓰는 브라우저
  const DOC = (id) => JSON.stringify({ format: 'offidia/notes', version: 1, docId: id, title: 'My doc', home: 'p-start', modified: '2026-12-20T00:00:00.000Z', pages: [
    { id: 'p-start', title: 'My home', icon: '', parent: null, blocks: [{ id: 'm1', type: 'p', html: 'MY DATA' }] },
    { id: 'p-mine', title: 'My notes', icon: '', parent: null, blocks: [{ id: 'm2', type: 'p', html: 'due <time data-date="2027-01-08">Jan 8, 2027</time>' }, { id: 'm3', type: 'code', text: '<time data-date="2027-01-08">x</time>', lang: 'html' }] }] }).replace(/</g, '\\u003c')
  let seq = 0
  async function device(kind, locale, dev, { hash = '', legacy = false } = {}) {
    const f = H.copy(`${kind}-${++seq}.html`, 'full+hook')
    if (kind !== 'demo') {
      const s = fs.readFileSync(f, 'utf8'), a = s.indexOf('id="offidia-doc">') + 'id="offidia-doc">'.length
      fs.writeFileSync(f, s.slice(0, a) + '\n' + DOC(kind === 'mine' ? 'offidia-demo' : 'own-doc') + '\n' + s.slice(s.indexOf('</script>', a)))
    }
    const ctx = await browser.newContext({ locale, viewport: { width: 1200, height: 800 } })
    await ctx.addInitScript(H.noPicker)
    await ctx.addInitScript(([r, d, old]) => { try {
      localStorage.setItem('offidia:p2p-relays', r); localStorage.setItem('offidia:p2p-device', JSON.stringify(d))
      if (old && !localStorage.getItem('t-old')) { localStorage.setItem('t-old', '1'); localStorage.setItem('offidia:draft:offidia-demo', '{"at":1}') }
    } catch {} }, [RELAYS, dev, legacy])
    const page = await ctx.newPage(); page.setDefaultTimeout(20000)
    await page.goto(H.url(f) + hash); await page.waitForFunction(() => !!window.offidia)
    const ev = (s) => page.evaluate((x) => window.__ev(x), s)
    return { ctx, page, ev, until: (c, ms = 20000) => page.waitForFunction((x) => { try { return !!window.__ev(x) } catch { return false } }, c, { timeout: ms }) }
  }
  const share = async (D) => { await D.ev(`void p2pStart(p2pNewCode(), false), 1`); return D.ev('p2pShowCode(P2P.code)') }
  const openLink = async (P) => { await P.page.waitForSelector('.modal .acts button.primary'); await P.page.click('.modal .acts button.primary') }
  /** 이어진 두 기기가 잠잠한가: 3초 동안 문서가 바뀌지 않고 채널로 보낸 메시지도 없다 */
  const count = `(() => { if (!P2P.tCount) { P2P.tCount = 1; P2P.tSent = 0; for (const p of P2P.peers.values()) { const f = p.dc.send.bind(p.dc); p.dc.send = (x) => { P2P.tSent++; return f(x) } } } return [S.rev, P2P.tSent] })()`
  const quiet = async (...Ds) => { await sleep(2000); const a = await Promise.all(Ds.map((D) => D.ev(count))); await sleep(3000); const b = await Promise.all(Ds.map((D) => D.ev(count))); return b.map((x, i) => [x[0] - a[i][0], x[1] - a[i][1]]) }
  const MINE = ['My home', 'My notes'], NONE = [[0, 0], [0, 0]]

  // ---- 1. 휴대폰이 공식 페이지(시작 문서)를 링크로 연다. 리더가 어느 쪽이든, 예전 기록이 남은 브라우저든 ----
  async function phone(name, lead, legacy) {
    const D = await device('mine', 'en-US', lead === 'desk' ? 'd-aaaaaaaa' : 'd-zzzzzzzz')
    const P = await device('demo', 'ko-KR', lead === 'desk' ? 'd-zzzzzzzz' : 'd-aaaaaaaa', { hash: '#p2p=' + (await share(D)), legacy })
    eq(`${name}: the untouched start document has its own id (kept when older data refers to it)`, (await P.ev('S.doc.docId')) === 'offidia-demo', legacy)
    await openLink(P)
    await P.until('p2pReadyPeers().length > 0'); await D.until('p2pReadyPeers().length > 0')
    eq(`${name}: both devices go quiet (no endless saving)`, await quiet(D, P), NONE)
    const [d, p] = [await D.ev(st), await P.ev(st)]
    eq(`${name}: no start pages come back; the phone shows the desktop's document`, [d.pages, p.pages, d.title, p.title, d.hash === p.hash], [MINE, MINE, 'My doc', 'My doc', true])
    // 새로고침: 휴대폰에는 파일이 없어 다시 시작 문서가 열린다
    await sleep(1800)
    await P.page.reload(); await P.page.waitForFunction(() => !!window.offidia)
    if (legacy) { // 같은 docId라 임시본을 묻고, 고른 뒤에 방에 다시 잇는다
      await P.page.waitForSelector('[data-kind=draft]'); await sleep(1000)
      eq(`${name}: after a reload it waits for the draft question before joining again`, await P.ev('P2P.code'), '')
      await P.page.click('[data-kind=draft] button:not(.primary)')
      await P.until('p2pReadyPeers().length > 0')
      eq(`${name}: quiet after rejoining`, await quiet(D, P), NONE)
      eq(`${name}: the phone gets the document again`, (await P.ev(st)).pages, MINE)
    } else await sleep(3000)
    eq(`${name}: reloading the phone deletes nothing on the desktop`, (await D.ev(st)).pages, MINE)
    await D.ctx.close(); await P.ctx.close()
  }
  // ---- 2. 자기 문서의 사본 둘(날짜 멘션, 언어가 다르다). 한쪽이 저장하지 않고 닫았다가 옛 상태로 다시 연다 ----
  async function copies(name, lead) {
    const D = await device('own', 'en-US', lead === 'desk' ? 'd-aaaaaaab' : 'd-zzzzzzzy'), P = await device('own', 'ko-KR', lead === 'desk' ? 'd-zzzzzzzy' : 'd-aaaaaaab')
    const code = await share(D)
    await P.ev(`void p2pStart(${JSON.stringify(code)}, true), 1`)
    await P.until('p2pReadyPeers().length > 0'); await D.until('p2pReadyPeers().length > 0')
    eq(`${name}: a date mention in two languages does not bounce forever`, await quiet(D, P), NONE)
    await D.ev(`commit(() => { const n = newPage('Later page'); S.doc.pages.push(n); pageById('p-mine').blocks[0].html += ' edited' })`)
    await P.until(`S.doc.pages.length === 3 && pageById('p-mine').blocks[0].html.includes('edited')`)
    eq(`${name}: quiet after an edit next to the date`, await quiet(D, P), NONE)
    const html = [await D.ev(`pageById('p-mine').blocks[0].html`), await P.ev(`pageById('p-mine').blocks[0].html`)]
    ok(html[0].includes('Jan 8, 2027') && html[1].includes('2027년 1월 8일'), `${name}: each device keeps the date in its own language`, html)
    eq(`${name}: text a user typed in a code block is left alone`, await P.ev(`pageById('p-mine').blocks[1].text`), '<time data-date="2027-01-08">x</time>')
    await sleep(1800)
    await P.page.reload(); await P.page.waitForFunction(() => !!window.offidia)
    await P.page.click('[data-kind=draft] button:not(.primary)') // 임시본을 버린다: 파일에 있던 옛 상태(2쪽)
    eq(`${name}: baseline — the reopened copy is the old state`, await P.ev('S.doc.pages.length'), 2)
    await P.until('p2pReadyPeers().length > 0')
    await P.until('S.doc.pages.length === 3')
    eq(`${name}: quiet after the old copy rejoins`, await quiet(D, P), NONE)
    eq(`${name}: an old copy brings nothing back to delete`, [(await D.ev(st)).pages, (await P.ev(st)).pages], [['Later page', ...MINE], ['Later page', ...MINE]])
    // 이은 채로 지우기는 그대로 전해진다
    await P.ev(`commit(() => { S.doc.pages = S.doc.pages.filter((p) => p.title !== 'Later page') })`)
    await D.until('S.doc.pages.length === 2')
    ok(true, `${name}: a real deletion still reaches the other device`)
    // 임시본 복구처럼 옛 문서를 방에 든 채 불러온다
    await D.ev(`commit(() => { S.doc.pages.push(newPage('After')) })`); await P.until('S.doc.pages.length === 3')
    await P.ev(`(() => { S.doc = bootDoc(); if (!pageById(S.pageId)) S.pageId = S.doc.home; p2pDocLoaded(); touched(); renderAll() })()`)
    await P.until(`p2pReadyPeers().length > 0 && S.doc.pages.some((p) => p.title === 'After')`)
    ok((await D.ev(st)).pages.includes('After'), `${name}: loading an old draft while connected deletes nothing`)
    await D.ctx.close(); await P.ctx.close()
  }
  // ---- 3. 두 기기가 내용을 다르게 정리한다(앱 버전이 다르다): 되풀이하지 않고, 진짜 고친 것은 건너간다 ----
  async function versions(name, lead) {
    const D = await device('own', 'en-US', lead === 'desk' ? 'd-aaaaaaac' : 'd-zzzzzzzx'), P = await device('own', 'en-US', lead === 'desk' ? 'd-zzzzzzzx' : 'd-aaaaaaac')
    for (const [X, v] of [[D, 'desk'], [P, 'phone']]) await X.ev(`(() => { const f = normalizeDoc; normalizeDoc = (r) => { const d = f(r); if (d) { d.pages.forEach((p) => { p.ver = '${v}' }); d.ver = '${v}' } return d }; S.doc = normalizeDoc(S.doc) })()`)
    const code = await share(D)
    await P.ev(`void p2pStart(${JSON.stringify(code)}, true), 1`)
    await P.until('p2pReadyPeers().length > 0'); await D.until('p2pReadyPeers().length > 0')
    eq(`${name}: devices that normalize differently go quiet`, await quiet(D, P), NONE)
    await D.ev(`commit(() => { blockById('m1', pageById('p-start')).html = 'from desk' })`); await P.until(`blockById('m1', pageById('p-start')).html === 'from desk'`)
    await P.ev(`commit(() => { blockById('m1', pageById('p-start')).html = 'from phone' })`); await D.until(`blockById('m1', pageById('p-start')).html === 'from phone'`)
    eq(`${name}: edits still cross both ways, then quiet`, await quiet(D, P), NONE)
    await D.ctx.close(); await P.ctx.close()
  }
  await Promise.all([phone('phone (desktop leads)', 'desk', false), phone('phone (phone leads)', 'phone', false), phone('phone with older data (desktop leads)', 'desk', true), phone('phone with older data (phone leads)', 'phone', true)])
  await Promise.all([copies('copies (desktop leads)', 'desk'), copies('copies (phone leads)', 'phone'), versions('versions (desktop leads)', 'desk'), versions('versions (phone leads)', 'phone')])

  // ---- 4. 시작 문서의 id: 다시 열어도 같고, 고친 것은 임시본으로 남는다 ----
  const Z = await device('demo', 'en-US', 'd-q')
  const id = await Z.ev('S.doc.docId')
  await Z.ev(`offidia.setMode('edit')`); await Z.ev(`commit(() => { S.doc.pages[0].title = 'Edited' })`); await sleep(1200)
  await Z.page.reload(); await Z.page.waitForFunction(() => !!window.offidia)
  eq('start document: the same id after a reload, so the draft is offered', [await Z.ev('S.doc.docId') === id, await Z.page.$$eval('[data-kind=draft]', (l) => l.length)], [true, 1])

  await browser.close(); R.srv.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
