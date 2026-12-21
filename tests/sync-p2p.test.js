// 기기 간 동기화(이슈 #37의 4번, sync-p2p.js): 이 시험 안에 띄운 작은 Nostr 릴레이(웹소켓)로 신호를 주고받고, 브라우저 컨텍스트 둘(= 기기 둘)이
// WebRTC로 이어져 문서를 맞춘다. 방 만들기 · 코드로 들어가기, 양쪽 편집 · 같은 페이지 동시 편집 · 페이지 지우기 · 그림, 끊긴 동안 고친 것을
// 저장해 둔 기준으로 3방향 병합, 다른 문서가 열린 기기(바꿀지 묻기), 잠근 문서(상대 암호 묻기)를 본다. 병합 함수는 페이지 안에서 따로 본다.
const http = require('http'), crypto = require('crypto')
const H = require('./lib/harness'), { ok, eq } = H
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---- 아주 작은 Nostr 릴레이: REQ(kinds · #x · since) · EVENT를 받아 맞는 구독에 보낸다(서명 확인은 하지 않는다) ----
function relay() {
  const subs = new Set(), events = []
  const srv = http.createServer()
  srv.on('upgrade', (req, sock) => {
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
    sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n')
    const client = { sock, subs: new Map() }
    const send = (obj) => {
      const p = Buffer.from(JSON.stringify(obj)), n = p.length
      const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b })()])
      try { sock.write(Buffer.concat([head, p])) } catch {}
    }
    client.send = send
    subs.add(client)
    let buf = Buffer.alloc(0)
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d])
      for (;;) {
        if (buf.length < 2) return
        const op = buf[0] & 15, masked = buf[1] & 128
        let len = buf[1] & 127, off = 2
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10 }
        const mk = masked ? buf.subarray(off, off + 4) : null
        if (masked) off += 4
        if (buf.length < off + len) return
        const pay = Buffer.from(buf.subarray(off, off + len)); buf = buf.subarray(off + len)
        if (mk) for (let i = 0; i < pay.length; i++) pay[i] ^= mk[i & 3]
        if (op === 8) { subs.delete(client); sock.end(); return }
        if (op !== 1) continue
        let m; try { m = JSON.parse(pay.toString()) } catch { continue }
        if (m[0] === 'REQ') client.subs.set(m[1], m[2])
        else if (m[0] === 'EVENT') {
          const ev = m[1]
          events.push(ev)
          send(['OK', ev.id, true, ''])
          for (const c of subs) for (const [id, f] of c.subs) {
            if (f.kinds && !f.kinds.includes(ev.kind)) continue
            if (f['#x'] && !ev.tags.some((t) => t[0] === 'x' && f['#x'].includes(t[1]))) continue
            c.send(['EVENT', id, ev])
          }
        }
      }
    })
    sock.on('close', () => subs.delete(client)); sock.on('error', () => subs.delete(client))
  })
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port, events })))
}

;(async () => {
  const R = await relay()
  const RELAYS = JSON.stringify(['ws://127.0.0.1:' + R.port])
  const browser = await H.chromium.launch({ args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] })
  const file = H.copy('p2p.html', 'full+hook')
  const errs = []
  // fsa: 파일 선택 창을 쓸 수 있는 브라우저(편집을 켜면 저장할 파일을 묻는다) — 보기 모드로 연다
  // hash: 주소 뒤에 붙일 것(공유 링크 #p2p=코드로 열기)
  async function device(name, kind = 'full+hook', { fsa = false, hash = '' } = {}) {
    const f = kind === 'full+hook' ? file : H.copy(name + '.html', kind)
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } })
    if (!fsa) await ctx.addInitScript(H.noPicker)
    await ctx.addInitScript((r) => { try { localStorage.setItem('offidia:p2p-relays', r) } catch {} }, RELAYS)
    const page = await ctx.newPage(); page.setDefaultTimeout(15000)
    errs.push(...[]); const e = H.watchErrors(page); errs.push({ name, e })
    await page.goto(H.url(f) + hash)
    await page.waitForFunction(() => !!window.offidia)
    if (!fsa) { await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing') }
    const ev = (s) => page.evaluate((x) => window.__ev(x), s)
    return { ctx, page, ev, name }
  }
  const A = await device('A'), B = await device('B')
  const ready = (D, n = 1) => D.page.waitForFunction((k) => window.__ev(`p2pReadyPeers().length >= ${k}`), n, { timeout: 30000 })
  const until = (D, cond, ms = 15000) => D.page.waitForFunction((c) => { try { return !!window.__ev(c) } catch { return false } }, cond, { timeout: ms })

  // ---- 0. 병합 함수 ----
  const merged = await A.ev(`(() => {
    const B = [{ id: 'a', t: 1 }, { id: 'b', t: 1 }, { id: 'c', t: 1 }]
    const X = [{ id: 'a', t: 2 }, { id: 'b', t: 1 }, { id: 'x', t: 1 }, { id: 'c', t: 1 }] // a 고침, x 넣음
    const Y = [{ id: 'a', t: 1 }, { id: 'c', t: 3 }, { id: 'y', t: 1 }] // b 지움, c 고침, y 넣음
    const r1 = p2pMergeList(B, X, Y, true).map((b) => b.id + b.t).join(' ')
    const r2 = p2pMergeList(B, Y, X, false).map((b) => b.id + b.t).join(' ')
    const conflict = p2pMergeList([{ id: 'a', t: 1 }], [{ id: 'a', t: 2 }], [{ id: 'a', t: 3 }], true)[0].t
    const delEdit = p2pMergeList([{ id: 'a', t: 1 }], [], [{ id: 'a', t: 5 }], false).length
    const props = p2pMergeObj({ props: { p1: 1, p2: 1 } }, { props: { p1: 2, p2: 1 } }, { props: { p1: 1, p2: 3 } }, true).props
    return { r1, r2, conflict, delEdit, props }
  })()`)
  eq('merge: both sides\' edits, inserts and deletes survive; result is the same from either side', [merged.r1, merged.r1 === merged.r2], ['a2 x1 c3 y1', true])
  eq('merge: same block changed on both sides → the preferred side', merged.conflict, 3)
  eq('merge: deleted on one side but edited on the other → kept', merged.delEdit, 1)
  eq('merge: row properties merge per property', merged.props, { p1: 2, p2: 3 })

  // ---- 1. 상단 바의 공유 단추: A가 링크 복사로 공유를 시작하고, B는 받은 코드를 넣어 들어간다 ----
  const clip = (D) => D.page.evaluate(() => { navigator.clipboard.writeText = (t) => { window.__clip = t; return Promise.resolve() } })
  const shareState = (D) => D.page.evaluate(() => {
    const q = (s) => document.querySelector('.share-pop ' + s)
    return { acc: q('.sh-acc-btn') && q('.sh-acc-btn').textContent, join: !!q('.sh-code-in'), code: q('.sh-code') && q('.sh-code').textContent,
      peers: [...document.querySelectorAll('.share-pop .sh-peer')].map((x) => x.className.replace('sh-peer ', '')) }
  })
  await clip(A)
  eq('share button: not shared yet → a globe and "공유" on one line', await A.page.$eval('.share-btn', (b) => {
    const [i, l] = [b.querySelector('svg').getBoundingClientRect(), b.querySelector('.sh-lbl').getBoundingClientRect()]
    return [b.classList.contains('on'), b.querySelector('svg').dataset.icon, b.textContent, Math.abs((i.top + i.bottom) - (l.top + l.bottom)) < 4 && i.right <= l.left]
  }), [false, 'globe', '공유', true])
  await A.page.click('.share-btn')
  await A.page.waitForSelector('.share-pop')
  eq('share popover: this device only, a box for a received code, me in the list', await shareState(A), { acc: '이 기기만', join: true, code: null, peers: ['me'] })
  await A.page.click('.share-pop .sh-copy') // 링크 복사: 공유를 시작하고 링크를 복사한다
  await until(A, '!!P2P.code && !!P2P.room')
  const code = await A.ev('P2P.code')
  ok(/^[2-9A-HJ-NP-Z]{12}$/.test(code), 'room code: 12 unambiguous characters', code)
  eq('copy link on a local file: starts sharing and copies a link to the official page', await A.page.evaluate(() => window.__clip), 'https://cr545l.github.io/offidia/#p2p=' + p2pShow(code))
  await A.page.waitForSelector('.share-pop .sh-code')
  eq('share popover while sharing: the code, anyone with the link or code', await shareState(A), { acc: '링크나 코드가 있는 모든 기기', join: false, code: p2pShow(code), peers: ['me'] })
  await A.page.click('.share-pop .sh-code-row .xb:last-child') // QR 코드
  ok(await A.page.$('.share-pop .sh-qr svg'), 'QR code of the link on demand')
  await A.ev('closePop()')
  await B.page.click('.share-btn')
  await B.page.waitForSelector('.share-pop .sh-code-in')
  await B.page.fill('.share-pop .sh-code-in', p2pShow(code).toLowerCase())
  await B.page.click('.share-pop .sh-join .primary')
  const dbg = async (D) => D.ev(`JSON.stringify({ state: P2P.state, err: P2P.err, relays: P2P.sig && P2P.sig.relays(), peers: [...P2P.peers.values()].map((p) => ({ s: p.state, pc: p.pc.connectionState, sig: p.pc.signalingState, dc: p.dc && p.dc.readyState })) })`)
  try { await ready(A); await ready(B) } catch (e) { console.log('A', await dbg(A)); console.log('B', await dbg(B)); console.log('relay events', R.events.length); throw e }
  ok(true, 'two devices connect through the relay (WebRTC)')
  ok(R.events.length > 0 && R.events.every((e) => e.kind === 25078 && /^[0-9a-f]{64}$/.test(e.id) && /^[0-9a-f]{128}$/.test(e.sig) && !e.content.includes('offer') && !e.content.includes('sdp')),
    'the relay only sees signed ephemeral events with encrypted content', R.events.slice(0, 1))
  eq('one leader, one follower', [await A.ev('p2pReadyPeers()[0].leader'), await B.ev('p2pReadyPeers()[0].leader')].sort(), [false, true])
  eq('top bar share button shows connected devices', [await A.page.$eval('.share-btn', (b) => b.className), await A.page.$eval('.share-btn .sh-n', (x) => x.textContent)], ['share-btn on live', '1'])
  await B.page.waitForSelector('.share-pop .sh-peer.ready')
  eq('the joined device\'s popover lists the other device as connected', (await shareState(B)).peers, ['me', 'ready'])
  await B.ev('closePop()')

  // ---- 2. 양쪽 편집이 건너간다 ----
  const home = await A.ev('S.doc.home')
  await A.ev(`commit(() => { pageById('${home}').blocks.push(normalizeBlock({ type: 'p', html: 'A가 씀' }, 'p2p-a1')) })`)
  await until(B, `!!blockById('p2p-a1', pageById('${home}'))`)
  eq('A → B', await B.ev(`blockById('p2p-a1', pageById('${home}')).html`), 'A가 씀')
  const other = await B.ev(`S.doc.pages.find((p) => !p.db && p.id !== S.doc.home && !(pageById(p.parent) || {}).db && !childPages(p.id).length).id`)
  await B.ev(`commit(() => { pageById('${other}').blocks.push(normalizeBlock({ type: 'p', html: 'B가 씀' }, 'p2p-b1')) })`)
  await until(A, `!!blockById('p2p-b1', pageById('${other}'))`)
  ok(true, 'B → A')

  // 같은 페이지를 동시에(다른 블록)
  await Promise.all([
    A.ev(`commit(() => { pageById('${home}').blocks.push(normalizeBlock({ type: 'p', html: 'A 동시' }, 'p2p-a2')) })`),
    B.ev(`commit(() => { pageById('${home}').blocks.unshift(normalizeBlock({ type: 'p', html: 'B 동시' }, 'p2p-b2')) })`),
  ])
  await until(A, `!!blockById('p2p-b2', pageById('${home}')) && !!blockById('p2p-a2', pageById('${home}'))`)
  await until(B, `!!blockById('p2p-b2', pageById('${home}')) && !!blockById('p2p-a2', pageById('${home}'))`)
  await sleep(800)
  const same = async () => [await A.ev('p2pSnapHash(p2pSnapNow())'), await B.ev('p2pSnapHash(p2pSnapNow())')]
  let hs = await same()
  eq('concurrent edits on one page: both kept, both devices end up identical', hs[0], hs[1])
  // 같은 블록을 동시에
  await Promise.all([A.ev(`(() => { blockById('p2p-a1', pageById('${home}')).html = 'A판'; touched() })()`), B.ev(`(() => { blockById('p2p-a1', pageById('${home}')).html = 'B판'; touched() })()`)])
  await sleep(2500)
  hs = await same()
  eq('same block on both: converges to one version', [hs[0] === hs[1], ['A판', 'B판'].includes(await A.ev(`blockById('p2p-a1', pageById('${home}')).html`))], [true, true])

  // 페이지 지우기 · 그림
  await A.ev(`(() => { trashPage('${other}'); return 1 })()`)
  await until(B, `!pageById('${other}')`)
  ok(true, 'deleting a page reaches the other device')
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP4z8CAB+GTG8HSALfKY52fTcuYAAAAAElFTkSuQmCC'
  await B.ev(`commit(() => { S.doc.assets['img-p2p'] = '${PNG}'; pageById('${home}').blocks.push(normalizeBlock({ type: 'image', src: 'asset:img-p2p' }, 'p2p-img')) })`)
  await until(A, `S.doc.assets['img-p2p'] === '${PNG}' && !!blockById('p2p-img', pageById('${home}'))`)
  ok(true, 'images travel with the page that uses them')

  // ---- 3. 끊긴 동안 양쪽에서 고치고 다시 잇기(남겨 둔 기준으로 3방향) ----
  await sleep(1800) // 기준이 IndexedDB에 남을 틈
  await B.ev('p2pStop(false)')
  await until(A, 'p2pReadyPeers().length === 0')
  await A.ev(`commit(() => { pageById('${home}').blocks = pageById('${home}').blocks.filter((b) => b.id !== 'p2p-b2'); pageById('${home}').blocks.push(normalizeBlock({ type: 'p', html: '끊긴 동안 A' }, 'p2p-a3')) })`)
  await B.ev(`commit(() => { pageById('${home}').blocks.push(normalizeBlock({ type: 'p', html: '끊긴 동안 B' }, 'p2p-b3')) })`)
  await B.ev(`p2pBoot('')`) // 이 문서에 기억한 방으로 다시
  await ready(A); await ready(B)
  await until(A, `!!blockById('p2p-b3', pageById('${home}'))`)
  await until(B, `!!blockById('p2p-a3', pageById('${home}')) && !blockById('p2p-b2', pageById('${home}'))`)
  await sleep(800)
  hs = await same()
  eq('offline edits on both sides merge with the saved base (A\'s delete wins over B\'s untouched copy)', hs[0], hs[1])

  // ---- 4. 다른 문서가 열린 기기: 들어온 쪽이 바꿀지 정한다 ----
  // 먼저 거절: 그 문서는 그대로, 다시 묻지 않는다(양쪽이 서로의 세션을 건너뛴다)
  const D = await device('D', 'empty+hook')
  const dDoc = await D.ev('S.doc.docId')
  await D.ev(`void p2pStart(${JSON.stringify(code)}, true), 1`)
  await D.page.waitForSelector('.modal .acts button:not(.primary)', { timeout: 30000 })
  await D.page.click('.modal .acts button:not(.primary)')
  await until(D, 'P2P.skip.size >= 1 && P2P.peers.size === 0')
  await until(A, 'P2P.skip.size >= 1')
  await sleep(1500)
  eq('declining keeps this device\'s document and does not ask again', [await D.ev('S.doc.docId') === dDoc, await D.page.$$eval('.modal', (l) => l.length)], [true, 0])
  await D.ev('p2pStop(true)'); await D.ctx.close()
  const C = await device('C', 'empty+hook')
  const cDoc = await C.ev('S.doc.docId')
  await C.ev(`void p2pStart(${JSON.stringify(code)}, true), 1`)
  await C.page.waitForSelector('.modal .acts button.primary', { timeout: 30000 })
  ok((await C.page.textContent('.modal')).includes('다른 문서'), 'a device with another document is asked before replacing')
  await C.page.click('.modal .acts button.primary')
  await until(C, `S.doc.docId !== '${cDoc}' && !!blockById('p2p-a3', pageById(S.doc.home))`, 30000)
  await until(C, 'p2pReadyPeers().length >= 1', 30000)
  ok(true, 'after accepting it gets the other device\'s document and keeps syncing')
  await C.ev(`commit(() => { pageById(S.doc.home).blocks.push(normalizeBlock({ type: 'p', html: 'C도 씀' }, 'p2p-c1')) })`)
  await until(A, `!!blockById('p2p-c1', pageById('${home}'))`, 20000)
  await until(B, `!!blockById('p2p-c1', pageById('${home}'))`, 20000)
  ok(true, 'three devices: an edit on one reaches both others')
  await C.ctx.close()

  // ---- 4b. 방에 든 기기에서 편집을 켜면: 저장할 파일을 묻지 않고, 함께 편집한다고 알린 뒤 바로 편집 ----
  const E = await device('E', 'full+hook', { fsa: true })
  eq('baseline: outside a room, turning on editing asks where to save', [await E.ev('hasFsa'), await E.page.evaluate(() => { void window.offidia.setMode('edit'); return 1 }).then(() => E.page.waitForSelector('.modal', { timeout: 5000 })).then(() => true, () => false)], [true, true])
  await E.page.keyboard.press('Escape'); await E.page.waitForSelector('.modal', { state: 'detached' })
  eq('baseline: cancelling stays in view mode', await E.ev('S.mode'), 'view')
  await E.ev(`p2pStart(${JSON.stringify(code)}, true)`)
  await ready(E, 2)
  await E.page.evaluate(() => window.offidia.setMode('edit'))
  await E.page.waitForSelector('body.editing')
  eq('in a room: editing starts without asking for a file', await E.page.$$eval('.modal', (l) => l.length), 0)
  ok((await E.page.textContent('.toast')).includes('함께 편집합니다'), 'in a room: a note says the room edits this document together', await E.page.textContent('.toast'))
  eq('in a room: the status says editing together instead of "not connected · unsaved"', [await E.page.textContent('.status'), await E.page.$eval('.status', (x) => x.classList.contains('warn'))].map((x, i) => i ? x : x.includes('함께 편집 중') && !x.includes('연결 안 됨')), [true, false])
  await E.ev(`commit(() => { pageById(S.doc.home).blocks.push(normalizeBlock({ type: 'p', html: 'E가 씀' }, 'p2p-e1')) })`)
  await until(A, `!!blockById('p2p-e1', pageById('${home}'))`, 20000)
  ok(true, 'in a room: an edit from that device reaches the others')
  await E.page.evaluate(() => { const t = document.querySelector('.toast'); t.textContent = ''; t.hidden = true }) // 알림 칸은 하나를 다시 쓴다
  await E.page.evaluate(() => window.offidia.setMode('view')); await E.page.waitForSelector('body:not(.editing)')
  await E.page.evaluate(() => window.offidia.setMode('edit')); await E.page.waitForSelector('body.editing'); await sleep(300)
  eq('in a room: leaving editing does not warn about unsaved changes, and the note shows once per room', [await E.page.$$eval('.toast:not([hidden])', (l) => l.map((t) => t.textContent)), await E.page.$$eval('.modal', (l) => l.length)], [[], 0])
  await E.page.click('.share-btn'); await E.page.waitForSelector('.share-pop .sh-acc-btn')
  await E.page.click('.share-pop .sh-acc-btn'); await E.page.waitForSelector('.share-access-menu')
  await E.page.click('.share-access-menu .item:first-of-type') // 이 기기만 = 방에서 나가기
  await until(E, `!P2P.code && P2P.peers.size === 0`)
  eq('access "this device only" leaves the room', [await E.page.$eval('.share-btn', (b) => b.classList.contains('on')), (await shareState(E)).acc], [false, '이 기기만'])
  await E.ctx.close()
  await until(A, 'p2pReadyPeers().length === 1'); await until(B, 'p2pReadyPeers().length === 1')

  // ---- 4c. 공유 링크로 연 페이지(다른 문서): 들어갈지 한 번만 묻고, 상대 문서로 바꿀지는 다시 묻지 않는다 ----
  const aDoc = await A.ev('S.doc.docId')
  const L = await device('L', 'empty+hook', { hash: '#p2p=' + p2pShow(code) })
  await L.page.waitForSelector('.modal .acts button.primary', { timeout: 15000 })
  ok((await L.page.textContent('.modal')).includes('공유받은'), 'opening a share link asks once whether to join', await L.page.textContent('.modal'))
  await L.page.click('.modal .acts button.primary')
  await until(L, `S.doc.docId === '${aDoc}' && p2pReadyPeers().length >= 1`, 30000)
  eq('the shared document opens without a second question', [await L.ev(`!!blockById('p2p-a3', pageById(S.doc.home))`), await L.page.$$eval('.modal', (l) => l.length)], [true, 0])
  await L.ev('p2pStop(true)'); await L.ctx.close()
  await until(A, 'p2pReadyPeers().length === 1')

  // ---- 5. 잠근 문서: 다른 기기는 그 암호를 물어 같은 키로 ----
  await A.ev(`(async () => { const salt = crypto.getRandomValues(new Uint8Array(16)); await encUse(await encDerive('p2p secret pass', salt, 1000), salt, 1000); touched(null) })()`)
  await B.ev('p2pStop(false)'); await sleep(300)
  await B.ev(`void p2pStart(${JSON.stringify(code)}, false), 1`)
  await B.page.waitForSelector('.enc-modal', { timeout: 30000 })
  await B.page.fill('.enc-modal .enc-in', 'wrong')
  await B.page.click('.enc-modal button[type=submit]')
  await B.page.waitForSelector('.enc-err:not([hidden])')
  await B.page.fill('.enc-modal .enc-in', 'p2p secret pass')
  await B.page.click('.enc-modal button[type=submit]')
  await ready(B)
  eq('locked document: the other device enters the passphrase and uses the same key', await B.ev('ENC.kid') === (await A.ev('ENC.kid')), true)

  for (const { name, e } of errs.filter((x) => x && x.e)) ok(!e.filter((m) => !/ERR_|WebSocket/.test(m)).length, `${name}: no console errors`, e.slice(0, 5))
  await browser.close(); R.srv.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
function p2pShow(c) { return c.replace(/(.{4})(?=.)/g, '$1-') }
