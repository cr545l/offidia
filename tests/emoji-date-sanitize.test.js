// :이모지, @날짜 · 알림, 정규화 · 정화(인라인 수식 span 보존), HTML 가져오기 되읽기, 옆 창
const H = require('./lib/harness'), { chromium, ok } = H
H.prep({'test.html':'empty'})
const fs = require('fs'), path = require('path'), os = require('os')
const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const now = new Date(), today = ymd(now), tomorrow = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), yest = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))
// 넉넉히 뒤의 날(두 달 뒤 25일): 고정한 날짜를 쓰면 그날이 가까워질 때 칩이 '내일 · 오늘 · 어제'로 바뀌고, 지나면 알림이 기한이 되어 깨진다
const farAt = new Date(now.getFullYear(), now.getMonth() + 2, 25), far = ymd(farAt), farMD = `${farAt.getMonth() + 1}월 25일`, farYMD = `${farAt.getFullYear()}년 ${farMD}`
const farNext = new Date(farAt.getFullYear(), farAt.getMonth() + 1, 1)
// 해를 쓰지 않은 날짜는 올해로 읽는다: 올해 안에서 오늘과 먼 쪽 끝
const [endM, endD] = now.getMonth() < 6 ? [12, 31] : [1, 2]
const SVG = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="300"><rect width="600" height="300" fill="#4a90d9"/></svg>').toString('base64')
const V = (id, type, extra = {}) => ({ id, name: id, type, sorts: [], filters: [], hidden: [], widths: {}, ...extra })
const DOC = { format: 'offidia/notes', version: 1, docId: 'test-w03b-2', title: 'T', home: 'pA', pages: [
  { id: 'pA', title: 'Alpha', icon: '', parent: null, blocks: [
    { id: 'b1', type: 'p', html: '' },
    { id: 'b2', type: 'p', html: '' },
    { id: 'b3', type: 'p', html: `due <time data-date="${yest}" data-remind="0" onclick="x()" class="zz">junk</time> <span data-tex="x^2">x^2</span> <time data-date="2026-13-45">bad</time>` },
    { id: 'c1', type: 'code', lang: 'js', text: 'a', wrap: 1, caption: 'cc <i>x</i><script>1</script>' },
    { id: 'i1', type: 'image', src: SVG, caption: 'pic', width: 240.4, align: 'center' },
    { id: 'i2', type: 'image', src: SVG, caption: '', width: 5, align: 'bogus' },
    { id: 'bd', type: 'database', db: 'db1' },
  ] },
  { id: 'pL', title: 'Locked', parent: null, locked: true, blocks: [{ id: 'l1', type: 'p', html: `locked <time data-date="${far}">x</time>` }, { id: 'lc', type: 'code', text: 'zz', lang: '' }, { id: 'li', type: 'image', src: SVG, caption: '' }] },
  { id: 'db1', title: 'DB', parent: 'pA', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [V('v1', 'table')] } },
  { id: 'r1', title: '가행', parent: 'db1', props: {}, blocks: [{ id: 'rb1', type: 'p', html: '' }, { id: 'rb2', type: 'image', src: SVG, caption: '' }, { id: 'rb3', type: 'code', text: 'peekcode', lang: '' }] },
] }
;(async () => {   const br = await chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1400, height: 900 } })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {} })
  const page = await ctx.newPage(); page.setDefaultTimeout(5000)
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message))
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()) })
  await page.goto('file:///' + path.join(H.dir, 'test.html').replace(/\\/g, '/'))
  const ev = (f, a) => page.evaluate(f, a)
  const w = (ms) => page.waitForTimeout(ms)
  const pg = async (id) => (await ev(() => offidia.doc())).pages.find((p) => p.id === id)
  const blk = async (id, p = 'pA') => (await pg(p)).blocks.find((b) => b.id === id)
  const typeIn = async (id, text) => { await page.click(`[data-edit="${id}"]`); await w(150); await page.keyboard.press('End'); await page.keyboard.type(text); await w(150) }
  try {
  ok(await ev((d) => offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
  // 정규화·정화
  let b = await blk('b3')
  ok(b.html === `due <time data-date="${yest}" data-remind="0">${yest.replace(/^(\d+)-(\d+)-(\d+)$/, (m, y, mo, d) => `${+y}년 ${+mo}월 ${+d}일`)}</time> <span data-tex="x^2">x^2</span> bad`, 'sanitize date chip (inline math kept)', b.html)
  b = await blk('c1'); ok(b.wrap === true && b.caption === 'cc <i>x</i>', 'normalize code', b)
  b = await blk('i1'); ok(b.width === 240 && b.align === 'center', 'normalize image', b)
  b = await blk('i2'); ok(!('width' in b) && !('align' in b), 'normalize image bad values', b)
  // 보기 모드 표시
  let r = await ev(() => { const t = document.querySelector('.blk[data-id=b3] time'); return [t.textContent, t.className, t.title] })
  ok(r[0] === '어제' && r[1].includes('remind') && r[1].includes('due'), 'chip relative label + due', r)
  await w(900)
  ok(await ev(() => !document.querySelector('.remind-banner').hidden && document.querySelector('.remind-banner').textContent.includes('어제') && !document.querySelector('.remind-btn').hidden && document.querySelector('.remind-btn').textContent.includes('1')), 'due reminder: banner + sidebar', await ev(() => document.querySelector('.remind-banner').outerHTML.slice(0, 300)))
  ok(await ev(() => !!document.querySelector('.tnode.has-remind')), 'tree dot')
  await page.click('.blk[data-id=b3] time'); await w(100)
  ok(!(await page.$('.datepop')), 'view mode: chip click does nothing')
  await ev(() => offidia.setMode('edit')); await w(200)
  // ---- @ 멘션 메뉴
  await typeIn('b1', '@')
  r = await ev(() => document.querySelector('.menu').textContent)
  ok(r.includes('오늘') && r.includes('내일') && r.includes('어제') && r.includes('페이지 링크'), '@ menu has pages + dates', r)
  const initialMention = await ev(() => [...document.querySelectorAll('.menu .sec, .menu .item.active')].map((el) => el.textContent.trim()))
  ok(initialMention[0] === '날짜' && initialMention[1].startsWith('오늘') && initialMention[2] === '페이지 링크', '@ menu puts dates and the default Today choice before page links', initialMention)
  await page.keyboard.type('오늘'); await w(120)
  r = await ev(() => { const a = document.querySelector('.menu .item.active'); return (a.querySelector('.ic svg') ? a.querySelector('.ic svg').dataset.icon + ':' : '') + a.querySelector('.lb').textContent }); ok(r.startsWith('calendar:오늘'), '@오늘 date first', r)
  await page.keyboard.press('Enter'); await w(150)
  b = await blk('b1'); ok(b.html.startsWith(`<time data-date="${today}">`) && b.html.endsWith('</time> '), '@오늘 → chip', b.html)
  ok(await ev(() => { const t = document.querySelector('.blk[data-id=b1] time'); return t.textContent === '오늘' && t.contentEditable === 'false' }), 'chip shows 오늘')
  await page.keyboard.type('and @내일'); await w(120); await page.keyboard.press('Enter'); await w(120)
  await page.keyboard.type('@어제'); await w(120); await page.keyboard.press('Enter'); await w(120)
  await page.keyboard.type('@' + far); await w(150)
  r = await ev(() => document.querySelector('.menu') ? document.querySelector('.menu .item.active').textContent : null); ok(r && r.includes(farYMD), '@YYYY-MM-DD item', r)
  await page.keyboard.press('Enter'); await w(120)
  await page.keyboard.type(`@${endM}월 ${endD}일 15:30`); await w(150); await page.keyboard.press('Enter'); await w(120)
  b = await blk('b1')
  ok(b.html.includes(`data-date="${tomorrow}"`) && b.html.includes(`data-date="${yest}"`) && b.html.includes(`data-date="${far}"`) && b.html.includes(`data-date="${now.getFullYear()}-${pad(endM)}-${pad(endD)}T15:30"`), 'more chips', b.html)
  r = await ev(() => [...document.querySelectorAll('.blk[data-id=b1] time')].map((t) => t.textContent)); ok(r[1] === '내일' && r[2] === '어제' && r[3].endsWith(farMD) && r[4] === `${endM}월 ${endD}일 오후 3:30`, 'labels', r)
  // 이메일 같은 @는 그대로
  await typeIn('b2', 'mail a@b.com @zzzqqqxxx done'); 
  ok((await blk('b2')).html === 'mail a@b.com @zzzqqqxxx done', 'plain @ untouched', (await blk('b2')).html)
  // ---- 칩 팝오버
  await page.click(`.blk[data-id=b1] time[data-date="${far}"]`); await w(150)
  ok(!!(await page.$('.datepop .dc-grid')), 'chip click opens calendar')
  ok(await ev(() => document.querySelector('.datepop .dc-day.on').textContent) === '25', 'selected day')
  await page.click('.datepop .dc-day:not(.out):text-is("24")'); await w(150)
  ok((await blk('b1')).html.includes(`data-date="${far.slice(0, 8)}24"`) && !!(await page.$('.datepop')), 'pick day changes date, pop stays')
  await page.keyboard.press('Control+z'); await w(150)
  ok((await blk('b1')).html.includes(`data-date="${far}"`), 'undo date change')
  // 팝오버가 열린 채 칩을 다시 누르면 닫히기만 한다(다시 열리며 펼침 움직임을 되풀이하지 않는다) → 한 번 더 누르면 연다
  await page.click(`.blk[data-id=b1] time[data-date="${far}"]`); await w(150)
  ok(!(await page.$('.datepop')), 'chip click on open pop closes it')
  await page.click(`.blk[data-id=b1] time[data-date="${far}"]`); await w(150)
  ok(!!(await page.$('.datepop .dc-grid')), 'next chip click opens it again')
  await page.click('.datepop input[type=checkbox]'); await w(150)
  ok((await blk('b1')).html.includes(`data-date="${far}T09:00"`), 'time on')
  await page.fill('.datepop .dc-time', '14:05'); await page.dispatchEvent('.datepop .dc-time', 'change'); await w(150)
  ok((await blk('b1')).html.includes(`data-date="${far}T14:05"`), 'time change', (await blk('b1')).html)
  await page.selectOption('.datepop select', '1d'); await w(150)
  ok((await blk('b1')).html.includes(`data-date="${far}T14:05" data-remind="1d"`), 'remind set', (await blk('b1')).html)
  ok(await ev(() => document.querySelector('.blk[data-id=b1] time[data-remind]').classList.contains('remind')), 'chip remind class')
  await page.click('.datepop .dc-head .pb:last-child'); await w(100)
  ok(await ev(() => document.querySelector('.datepop .dc-head span').textContent) === `${farNext.getFullYear()}년 ${farNext.getMonth() + 1}월`, 'month nav')
  await page.keyboard.press('Escape'); await w(100)
  ok(!(await page.$('.datepop')), 'Esc closes pop')
  // 오늘 칩에 당일 알림 → 9시가 지났으면 기한
  await page.click(`.blk[data-id=b1] time[data-date="${yest}"]`); await w(150)
  await page.selectOption('.datepop select', '0'); await w(900)
  r = await ev(() => document.querySelector('.remind-btn').textContent); ok(/2/.test(r), 'second due reminder counted', r)
  await page.keyboard.press('Escape'); await w(50)
  await page.click('.remind-btn'); await w(120)
  r = await ev(() => document.querySelector('.menu').textContent); ok(r.includes('기한이 된 알림') && r.includes('예정된 알림') && r.includes('모두 확인'), 'reminder list', r)
  await page.keyboard.press('Escape'); await w(50)
  await page.click('.remind-banner button.primary'); await w(200)
  ok(await ev(() => document.querySelector('.remind-banner').hidden && !document.querySelector('.tnode.has-remind') && !document.querySelector('.remind-btn').hidden), 'ack hides banner, keeps sidebar entry (upcoming)')
  // 삭제
  await page.click(`.blk[data-id=b1] time[data-date="${tomorrow}"]`); await w(150)
  await page.click('.datepop .pb.danger'); await w(150)
  ok(!(await blk('b1')).html.includes(tomorrow) && !(await page.$('.datepop')), 'delete chip')
  // 댓글 인라인 마크와 공존: 칩을 포함한 글에 마크
  r = await ev(() => { const d = document.createElement('div'); return 0 })
  // 내보내기
  r = await ev(async () => { const f = await offidia.exportFiles({ format: 'md', scope: 'page' }); return typeof f[0].data === 'string' ? f[0].data : new TextDecoder().decode(f[0].data) })
  ok(r.includes(farYMD + ' 14:05') && !r.includes('<time') && r.includes('cc *x*'), 'md export: date text + code caption', r.slice(0, 500))
  r = await ev(async () => { const f = await offidia.exportFiles({ format: 'html', scope: 'page', images: true }); return typeof f[0].data === 'string' ? f[0].data : new TextDecoder().decode(f[0].data) })
  ok(new RegExp(`<time data-date="${far}T14:05"[^>]*>${farYMD} 14:05</time>`).test(r), 'html export: date', (r.match(/<time[^>]*>[^<]*<\/time>/g) || []).slice(0, 3))
  ok(/<figure style="text-align:center"><img src="data:[^"]+" alt="pic" width="240" data-align="center" style="display:block;width:240px;max-width:100%;height:auto;margin-left:auto;margin-right:auto;">/.test(r), 'html export: image width+align', (r.match(/<figure[^>]*><img (?:(?!src)[^>])*/g) || []).slice(0, 2).concat((r.match(/alt="pic"[^>]*>/) || [])))
  ok(r.includes('style="white-space:pre-wrap"') && r.includes('<p class="code-cap"><small>cc <i>x</i></small></p>'), 'html export: code wrap + caption')
  // HTML 가져오기: 너비·정렬 되읽기
  r = await ev(async (html) => { const pr = offidia.importFiles([new File([html], 're.html', { type: 'text/html' })]); const tm = setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => /확인|가져오기/.test(x.textContent)); if (b) b.click() }, 100); const res = await Promise.race([pr, new Promise((r) => setTimeout(r, 4000))]); clearInterval(tm); const d = offidia.doc(); const p = d.pages[d.pages.length - 1]; return d.pages.flatMap((q) => q.blocks).filter((x) => x.type === 'image' && x.caption === 'pic').map((x) => [x.width, x.align]) }, r)
  ok(r.length === 2 && r[1][0] === 240 && r[1][1] === 'center', 'html import restores width+align', r)
  await page.keyboard.press('Control+z'); await w(200); await ev(() => { location.hash = '#p/pA' }); await w(200)
  // 검색: 날짜 글자와 코드 캡션
  await page.keyboard.press('Control+p'); await page.keyboard.type(farMD); await w(150)
  r = await ev(() => [...document.querySelectorAll('.search .res')].map((e) => e.textContent)); ok(r.some((x) => x.includes(farMD)), 'search finds date text', r)
  await page.keyboard.press('Escape'); await w(80)
  // 복제·전환
  await page.click('[data-edit="c1"]'); await page.keyboard.press('Control+d'); await w(150)
  r = (await pg('pA')).blocks.filter((x) => x.type === 'code'); ok(r.length === 2 && r[1].wrap === true && r[1].caption === 'cc <i>x</i>', 'duplicate keeps wrap/caption', r)
  await page.keyboard.press('Control+Alt+0'); await w(150)
  r = (await pg('pA')).blocks.filter((x) => x.type === 'code'); 
  const conv = (await pg('pA')).blocks.find((x) => x.html === 'a'); ok(r.length === 1 && conv && !('wrap' in conv) && !('caption' in conv), 'convert drops code props', conv)
  // Ctrl+/ 블록 명령에 코드 항목
  await page.click('[data-edit="c1"]'); await page.keyboard.press('Control+/'); await w(150); await page.keyboard.type('줄 바꿈'); await w(120)
  r = await ev(() => document.querySelector('.menu') ? document.querySelector('.menu').textContent : ''); ok(r.includes('줄 바꿈 끄기'), 'block cmd has wrap', r)
  await page.keyboard.press('Enter'); await w(150); ok(!(await blk('c1')).wrap, 'block cmd toggles wrap')
  // ---- 잠긴 페이지
  await ev(() => { location.hash = '#p/pL' }); await w(250)
  await page.click('.blk[data-id=l1] time'); await w(120)
  ok(!(await page.$('.datepop')), 'locked: chip click no pop')
  ok(await ev(() => [...document.querySelectorAll('.blk[data-id=lc] .code-tools button')].map((x) => x.textContent).join('|') === '복사' && !document.querySelector('.blk[data-id=li] .img-rs') && document.querySelectorAll('.blk[data-id=li] .img-tools button').length === 2), 'locked: read-only tools')
  await page.click('.blk[data-id=li] img'); await w(120); ok(!!(await page.$('.lightbox')), 'locked: lightbox works'); await page.keyboard.press('Escape'); await w(80)
  // ---- 옆 창(peek)
  await ev(() => { location.hash = '#p/pA' }); await w(250)
  await page.hover('.db[data-db="db1"] .db-tr[data-row="r1"] .db-td.title'); await page.click('.db[data-db="db1"] .db-tr[data-row="r1"] .db-open'); await w(300)
  ok(!!(await page.$('.peek')), 'peek open', r)
  await typeIn('rb1', 'p -> q :smile: @내일'); await page.keyboard.press('Enter'); await w(150)
  b = await blk('rb1', 'r1'); ok(b.html.startsWith('p → q 😄 <time data-date="' + tomorrow + '">') && !!(await page.$('.peek')), 'peek: auto text, emoji, date chip', b.html)
  await page.click('.peek .blk[data-id=rb1] time'); await w(150)
  ok(!!(await page.$('.datepop')), 'peek: chip pop'); await page.selectOption('.datepop select', '1d'); await w(150)
  ok((await blk('rb1', 'r1')).html.includes('data-remind="1d"') && !!(await page.$('.peek')), 'peek: remind set, window kept')
  await page.keyboard.press('Escape'); await w(100); ok(!(await page.$('.datepop')) && !!(await page.$('.peek')), 'peek: Esc closes pop only')
  await page.keyboard.type(' /노랑'); await w(150); await page.keyboard.press('Enter'); await w(150)
  ok((await blk('rb1', 'r1')).color === 'yellow', 'peek: slash color', await blk('rb1', 'r1'))
  await page.hover('.peek .blk[data-id=rb2] img'); await w(250)
  await page.click('.peek .blk[data-id=rb2] .img-tools button[title="가운데 정렬"]'); await w(150)
  ok((await blk('rb2', 'r1')).align === 'center' && !!(await page.$('.peek')), 'peek: image align')
  await page.hover('.peek .blk[data-id=rb2] img'); await w(250)
  await page.click('.peek .blk[data-id=rb2] .img-tools button[title="전체 화면으로 보기"]'); await w(150)
  ok(!!(await page.$('.lightbox')), 'peek: lightbox'); await page.keyboard.press('Escape'); await w(100)
  ok(!(await page.$('.lightbox')) && !!(await page.$('.peek')), 'peek: Esc closes lightbox only')
  await page.hover('.peek .blk[data-id=rb3] .body'); await w(200)
  await page.click('.peek .blk[data-id=rb3] .code-tools button:has-text("줄 바꿈")'); await w(150)
  ok((await blk('rb3', 'r1')).wrap === true && !!(await page.$('.peek')), 'peek: code wrap')
  await page.screenshot({ path: path.join(H.dir, 'shot-peek.png') })
  } catch (e) { H.bump(); console.log('EXC ' + e.stack) }
  ok(!errs.length, 'no console errors', errs)
  await br.close()
  console.log(H.fails() ? 'FAILS ' + H.fails() : 'ALL OK'); process.exit(H.fails() ? 1 : 0)
})()
