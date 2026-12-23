// 날짜 칩: 날짜 고르기 창, 동기화 블록 안의 칩, 어두운 화면 · 라이트박스
const H = require('./lib/harness'), { chromium, ok } = H
H.prep({'test.html':'empty'})
const fs = require('fs'), path = require('path'), os = require('os')
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const now = new Date(), today = ymd(now), yest = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
// 넉넉히 뒤의 날(두 달 뒤 25일): 고정한 날짜를 쓰면 그날이 가까워질 때 칩이 '내일 · 오늘 · 어제'로 바뀌고, 지나면 알림이 기한이 되어 깨진다
const farAt = new Date(now.getFullYear(), now.getMonth() + 2, 25), far = ymd(farAt), farMD = `${farAt.getMonth() + 1}월 ${farAt.getDate()}일`
const SVG = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="400"><rect width="900" height="400" fill="#4a90d9"/><circle cx="450" cy="200" r="120" fill="#fff"/></svg>').toString('base64')
const DOC = { format: 'offidia/notes', version: 1, docId: 'test-w03b-3', title: 'T', home: 'pA', pages: [
  { id: 'pA', title: 'Alpha', icon: '', parent: null, blocks: [
    { id: 'b1', type: 'p', html: `회의는 <time data-date="${today}T23:59" data-remind="0">x</time> 그리고 <time data-date="${far}">x</time> 까지 <span data-tex="x^2">x^2</span>` },
    { id: 'c1', type: 'code', lang: 'javascript', text: 'function hello() {\n  return "world" // ' + 'long '.repeat(60) + '\n}', wrap: true, caption: '코드 캡션입니다' },
    { id: 'c2', type: 'code', lang: 'mermaid', text: 'graph TD\nA-->B' },
    { id: 'i1', type: 'image', src: SVG, caption: '가운데 정렬 이미지', width: 360, align: 'center' },
    { id: 's1', type: 'synced', sync: 'g1', orig: true },
    { id: 's1k', type: 'p', html: 'synced child', indent: 1 },
    { id: 'b9', type: 'p', html: 'tail' },
  ] },
  { id: 'pB', title: 'Beta', parent: null, blocks: [{ id: 'o1', type: 'p', html: 'other' }, { id: 's2', type: 'synced', sync: 'g1' }] },
] }
;(async () => {   const br = await chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1300, height: 1000 } })
  await ctx.addInitScript(() => {
    delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {}
    window.__notes = []
    window.Notification = class { constructor(t, o) { window.__notes.push([t, o && o.body]) } static get permission() { return 'granted' } static requestPermission() { return Promise.resolve('granted') } }
  })
  const page = await ctx.newPage(); page.setDefaultTimeout(5000)
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  await page.goto('file:///' + path.join(H.dir, 'test.html').replace(/\\/g, '/'))
  const ev = (f, a) => page.evaluate(f, a)
  const w = (ms) => page.waitForTimeout(ms)
  const pg = async (id) => (await ev(() => offidia.doc())).pages.find((p) => p.id === id)
  const blk = async (id, p = 'pA') => (await pg(p)).blocks.find((b) => b.id === id)
  const shot = (n) => page.screenshot({ path: path.join(H.dir, n) })
  try {
  ok(await ev((d) => offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
  await ev(() => offidia.setMode('edit')); await w(300)
  ok((await blk('b1')).html.includes('x^2'), 'unknown inline kept as text at least')
  await page.hover('.blk[data-id=c1] .body'); await w(250); await shot('shot-code.png')
  await page.hover('.blk[data-id=i1] img'); await w(250); await shot('shot-image.png')
  // 동기화 블록 안에서 날짜 칩 넣기 → 사본에도
  await page.click('[data-edit="s1k"]'); await w(150); await page.keyboard.press('End'); await page.keyboard.type(' @어제'); await w(150); await page.keyboard.press('Enter'); await w(200)
  await page.click('.blk[data-id=s1k] time'); await w(150); await page.selectOption('.datepop select', '0'); await w(200); await shot('shot-datepop.png'); await page.keyboard.press('Escape'); await w(900)
  const cp = (await pg('pB')).blocks.find((b) => b.html && b.html.includes('synced child'))
  ok(cp && cp.html.includes(`data-date="${yest}" data-remind="0"`), 'synced copy has chip', (await pg('pB')).blocks)
  let r = await ev(() => document.querySelector('.remind-btn').textContent); ok(/1/.test(r) && !/2/.test(r), 'synced copies count once', r)
  ok(await ev(() => window.__notes.length === 1 && window.__notes[0][0].includes('어제')), 'Notification fired once', await ev(() => window.__notes))
  await shot('shot-remind.png')
  // 댓글 인라인 마크: 칩을 낀 글을 골라 댓글
  await ev(() => { const el = document.querySelector('[data-edit="b1"]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r) }); await w(200)
  await page.keyboard.press('Control+Shift+m'); await w(250)
  if (await page.$('.cm-input')) { await page.keyboard.type('note on chip'); await page.keyboard.press('Enter'); await w(300) }
  let b = await blk('b1')
  ok(b.html.includes('data-comment') && b.html.includes(`<time data-date="${today}T23:59" data-remind="0">`) && b.html.includes(`<time data-date="${far}">`), 'inline comment mark keeps chips', b.html)
  await page.keyboard.press('Escape'); await w(100)
  await page.click(`.blk[data-id=b1] time[data-date="${far}"]`); await w(200)
  ok(!!(await page.$('.datepop')), 'chip inside comment mark still opens pop', await ev(() => document.querySelector('.dbpop') ? document.querySelector('.dbpop').className : 'none'))
  await page.keyboard.press('Escape'); await w(100)
  // 날이 바뀌면 갱신: 표기를 망가뜨려 두면 주기 확인이 고친다
  await ev((d) => { document.querySelector(`.blk[data-id=b1] time[data-date="${d}"]`).textContent = '낡은 표기' }, far)
  // 다크 모드 + 라이트박스
  await page.keyboard.press('Control+Shift+l'); await w(200)
  await page.hover('.blk[data-id=c2] .body'); await w(250); await shot('shot-dark.png')
  await page.hover('.blk[data-id=i1] img'); await w(250)
  await page.click('.blk[data-id=i1] .img-tools button[title="전체 화면으로 보기"]'); await w(200); await page.click('.lb-stage img'); await w(150); await shot('shot-lightbox.png')
  r = await ev(() => { const s = document.querySelector('.lb-stage'); return [s.scrollWidth > s.clientWidth || s.scrollHeight > s.clientHeight, document.querySelector('.lb-pct').textContent] }); ok(r[1] === '200%', 'zoomed', r)
  await page.keyboard.press('Escape'); await w(21500)
  ok(await ev(([d, md]) => document.querySelector(`.blk[data-id=b1] time[data-date="${d}"]`).textContent.endsWith(md), [far, farMD]), 'periodic refresh re-labels chips')
  // 복사·붙여넣기 대신: 블록 나누기(Enter)에서 칩 유지
  await page.click('[data-edit="b9"]'); await w(100); await page.keyboard.press('Home'); await page.keyboard.type('@오늘'); await w(150); await page.keyboard.press('Enter'); await w(150); await page.keyboard.press('Enter'); await w(200)
  const bl = (await pg('pA')).blocks; const i9 = bl.findIndex((x) => x.id === 'b9')
  ok(bl[i9].html.includes(`<time data-date="${today}">`) && bl[i9 + 1] && bl[i9 + 1].html === 'tail', 'split keeps chip', bl.slice(i9, i9 + 2))
  await page.keyboard.press('Backspace'); await w(150); await page.keyboard.press('Backspace'); await w(150); await page.keyboard.press('Backspace'); await w(150)
  r = (await pg('pA')).blocks.find((x) => x.id === 'b9'); ok(r && !r.html.includes('<time'), 'Backspace removes chip as a unit', r)
  } catch (e) { H.bump(); console.log('EXC ' + e.stack) }
  ok(!errs.length, 'no console errors', errs)
  await br.close()
  console.log(H.fails() ? 'FAILS ' + H.fails() : 'ALL OK'); process.exit(H.fails() ? 1 : 0)
})()
