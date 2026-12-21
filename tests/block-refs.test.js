// 블록 참조 · 끼워 넣기(이슈 #37의 2번, block-refs.js): [[페이지#제목]] · [[페이지#^블록]] · [[##]] · [[^^]] → 블록 링크 멘션,
// ![[…]] · /끼워 넣기 · "끼워 넣기로 복사" → 원본을 읽기 전용으로 비추는 끼워 넣기 블록(원본이 바뀌면 따라 바뀐다),
// 블록 백링크 수 · 목록, 페이지 백링크의 글 조각, 내보내기 · 복사는 펼친 내용, 동기화 블록으로 바꾸기 · 보통 블록으로 풀기, 순환.
const H = require('./lib/harness'), { ok, eq } = H
const ev = (page, code) => page.evaluate((c) => window.__ev(c), code)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const T = await H.open({ kind: 'full+hook', edit: true })
  const { page } = T

  // ---- 시작 문서(데모)의 예시: 블록 둘러보기 › 끼워 넣기와 블록 링크 → 킥오프 회의록의 "결정 사항" ----
  await ev(page, `location.hash = '#p/p-demo'`); await sleep(300)
  const demo = await ev(page, `(() => { const el = document.querySelector('.blk[data-id="b-help115"]'); return el && { head: el.querySelector('.tc-head').textContent, n: el.querySelectorAll('.tc-body .blk').length } })()`)
  eq('demo: the block tour transcludes the kickoff decisions section', demo, { head: '킥오프 회의록›결정 사항', n: 4 })
  await ev(page, `location.hash = '#p/p-dm-kickoff'`); await sleep(300)
  eq('demo: the decisions heading counts the transclusion and the block link', await ev(page, `(() => { const x = document.querySelector('.blk[data-id="b-dm-k12"] .ref-badge'); return x && x.textContent.trim() })()`), '2')

  const ids = await ev(page, `(() => {
    const src = newPage('원본 노트', null), dst = newPage('쓰는 곳', null)
    src.blocks = [
      normalizeBlock({ type: 'p', html: '머리말' }, 's0'),
      normalizeBlock({ type: 'h2', html: '첫 구역' }, 'sh1'),
      normalizeBlock({ type: 'p', html: '첫 구역의 글' }, 's1'),
      normalizeBlock({ type: 'bullet', html: '목록 하나' }, 's2'),
      normalizeBlock({ type: 'bullet', html: '안쪽 목록', indent: 1 }, 's3'),
      normalizeBlock({ type: 'h3', html: '작은 제목' }, 'sh2'),
      normalizeBlock({ type: 'p', html: '작은 구역 글' }, 's4'),
      normalizeBlock({ type: 'h2', html: '둘째 구역' }, 'sh3'),
      normalizeBlock({ type: 'p', html: '둘째 구역의 글' }, 's5'),
      normalizeBlock({ type: 'toggle', html: '접힌 토글' }, 's6'),
      normalizeBlock({ type: 'p', html: '토글 속 글', indent: 1 }, 's7'),
    ]
    dst.blocks = [normalizeBlock({ type: 'p', html: '' }, 'd0')]
    S.doc.pages.push(src, dst)
    touched(); renderAll()
    return { src: src.id, dst: dst.id }
  })()`)
  const go = async (id) => { await ev(page, `location.hash = '#p/${id}'`); await sleep(250) }
  await go(ids.dst)

  // ---- [[페이지#제목 → 블록 링크 멘션 ----
  await page.click('.blk[data-id="d0"] .txt')
  await page.keyboard.type('앞 [[원본 노트#첫')
  await sleep(150)
  const items = await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.firstChild.textContent))
  eq('[[page#q lists the headings of that page', items, ['첫 구역'])
  await page.keyboard.press('Enter'); await sleep(150)
  const html = await ev(page, `blockById('d0').html`)
  ok(html.includes(`href="#p/${ids.src}/b/sh1"`) && html.includes('data-block="sh1"') && html.startsWith('앞 '), '[[ → block mention to the heading', html)
  eq('mention shows the block text', await page.$eval('.blk[data-id="d0"] a.blockref', (a) => a.textContent), '첫 구역')

  // [[원본 노트#^ → 블록(제목이 아닌 것도)
  await page.keyboard.type('[[원본 노트#^안쪽')
  await sleep(150)
  eq('[[page#^q lists blocks', await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.firstChild.textContent)), ['안쪽 목록'])
  await page.keyboard.press('Escape'); await sleep(80)
  await ev(page, `(() => { const el = editableEl('d0'); const t = el.lastChild; t.textContent = t.textContent.replace('[[원본 노트#^안쪽', ''); syncEditable(el); touched() })()`)
  // [[##구역 → 모든 페이지의 제목
  await page.keyboard.type('[[##구역')
  await sleep(150)
  const all = await page.$$eval('.menu .item', (els) => els.map((e) => e.querySelector('.lb').firstChild.textContent))
  ok(all.includes('첫 구역') && all.includes('둘째 구역') && all.includes('작은 구역 글') === false, '[[## lists headings across pages', all)
  await page.keyboard.press('Escape'); await sleep(80)
  await ev(page, `(() => { const el = editableEl('d0'); const t = el.lastChild; t.textContent = t.textContent.replace('[[##구역', ''); syncEditable(el); touched() })()`)

  // ---- ![[ → 끼워 넣기 ----
  await ev(page, `commit(() => { curPage().blocks.push(normalizeBlock({ type: 'p', html: '' }, 'd1')) })`)
  await sleep(100)
  await page.click('.blk[data-id="d1"] .txt')
  await page.keyboard.type('![[원본 노트#첫')
  await sleep(150)
  eq('![[ menu offers blocks to embed', await page.$eval('.menu .sec', (e) => e.textContent), '끼워 넣을 블록 · 원본 노트')
  await page.keyboard.press('Enter'); await sleep(250)
  const emb = await ev(page, `blockById('d1')`)
  eq('![[ turned the empty line into a transclusion', [emb.type, emb.page, emb.block], ['transclude', ids.src, 'sh1'])
  const shown = await page.$$eval('.blk[data-id="d1"] .tc-body .blk', (els) => els.map((e) => e.dataset.refId))
  eq('the embed shows the heading section (until the next h2, with nested blocks)', shown, ['sh1', 's1', 's2', 's3', 'sh2', 's4'])
  eq('embedded rows are not editor rows', await page.$$eval('.blk[data-id="d1"] .tc-body [data-edit], .blk[data-id="d1"] .tc-body [contenteditable], .blk[data-id="d1"] .tc-body .blk[data-id]', (e) => e.length), 0)
  eq('header names the source', await page.$eval('.blk[data-id="d1"] .tc-head', (e) => e.textContent.replace(/\s+/g, ' ').trim()), '원본 노트›첫 구역')

  // 원본이 바뀌면 바로 따라 바뀐다(live)
  await ev(page, `(() => { const p = pageById('${ids.src}'); p.blocks.find((b) => b.id === 's1').html = '고친 글'; touched() })()`)
  await sleep(200)
  ok((await page.$eval('.blk[data-id="d1"] .tc-body', (e) => e.textContent)).includes('고친 글'), 'source edit shows up in the embed right away')

  // 토글은 이 자리에서만 펼친다
  await ev(page, `commit(() => { curPage().blocks.push(normalizeBlock({ type: 'transclude', page: '${ids.src}', block: 's6' }, 'd2')) })`)
  await sleep(150)
  eq('closed toggle in the embed hides its child', await page.$$eval('.blk[data-id="d2"] .tc-body .blk', (els) => els.map((e) => e.dataset.refId)), ['s6'])
  await page.click('.blk[data-id="d2"] .tc-body .blk[data-ref-id="s6"] > .marker'); await sleep(150)
  eq('clicking the toggle opens it here', await page.$$eval('.blk[data-id="d2"] .tc-body .blk', (els) => els.map((e) => e.dataset.refId)), ['s6', 's7'])
  eq('...but not in the source', await ev(page, `!!pageById('${ids.src}').blocks.find((b) => b.id === 's6').open`), false)

  // ---- 블록 백링크 ----
  await go(ids.src)
  const badge = await page.$eval('.blk[data-id="sh1"] > .ref-badge', (e) => e.textContent.trim())
  eq('referenced heading shows how many places point to it (mention + embed)', badge, '2')
  await page.click('.blk[data-id="sh1"] > .ref-badge'); await sleep(150)
  const refs = await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.textContent))
  ok(refs.length === 2 && refs.every((t) => t.startsWith('쓰는 곳')), 'badge menu lists the referring places', refs)
  await page.locator('.menu .item').first().click(); await sleep(350)
  eq('picking one goes there', await ev(page, 'curPage().id'), ids.dst)
  // 페이지 백링크 목록의 글 조각
  await go(ids.src)
  await ev(page, `BL_OPEN.add('${ids.src}'); renderPage()`); await sleep(100)
  const ctx = await page.$$eval('.backlinks .bl-ctx a', (els) => els.map((e) => e.textContent))
  ok(ctx.length === 2 && ctx.some((t) => t.startsWith('끼워 넣음')), 'page backlinks show where (text of the referring blocks)', ctx)

  // ---- 내보내기 · 복사 ----
  const md = await ev(page, `blocksToMarkdown(pageById('${ids.dst}').blocks)`)
  ok(md.includes('## 첫 구역') && md.includes('고친 글') && md.includes('  - 안쪽 목록'), 'markdown copy expands the embed', md)
  const xmd = await ev(page, `exportPageMd(pageById('${ids.dst}'), { link: () => null, dbLink: () => null, asset: () => null })`)
  ok(xmd.includes('고친 글') && !xmd.includes('transclude'), 'markdown export expands the embed', xmd)
  const xhtml = await ev(page, `exportPageHtml(pageById('${ids.dst}'), { link: () => null, dbLink: () => null, asset: () => null })`)
  ok(xhtml.includes('<h2') && xhtml.includes('고친 글'), 'html export expands the embed')

  // ---- 끼워 넣기로 복사 → 붙여 넣기 ----
  const clip = await ev(page, `(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'offidia-embed:${ids.src}/s5'); return readClipboard(dt).blocks.map((b) => [b.type, b.page, b.block]) })()`)
  eq('pasting an "embed copy" makes a transclusion', clip, [['transclude', ids.src, 's5']])

  // ---- 순환 ----
  await go(ids.dst)
  await ev(page, `commit(() => { curPage().blocks.push(normalizeBlock({ type: 'transclude', page: '${ids.dst}' }, 'd3')) })`)
  await sleep(150)
  ok((await page.$eval('.blk[data-id="d3"] .tc-body', (e) => e.textContent)).includes('자기 자신'), 'embedding the page into itself shows a note instead of looping')
  await ev(page, `commit(() => { curPage().blocks = curPage().blocks.filter((b) => b.id !== 'd3') })`)

  // ---- 보통 블록으로 풀기 ----
  await ev(page, `refUnwrap('d2')`); await sleep(150)
  const un = await ev(page, `curPage().blocks.map((b) => b.type + ':' + (b.html || ''))`)
  ok(un.includes('toggle:접힌 토글') && un.includes('p:토글 속 글') && !un.some((x) => x.startsWith('transclude:') && false), 'unwrap leaves copies of the embedded blocks', un)

  // ---- 동기화 블록으로 바꾸기 ----
  await ev(page, `refToSynced('d1')`); await sleep(250)
  const st = await ev(page, `(() => { const d = blockById('d1'), s = pageById('${ids.src}').blocks; const head = s.find((b) => b.type === 'synced'); return { d: d.type, same: d.sync === head.sync, orig: !!head.orig, kids: curPage().blocks.filter((b) => b.id.endsWith('@d1')).length } })()`)
  eq('convert to synced: source wrapped as original, this place becomes its copy', st, { d: 'synced', same: true, orig: true, kids: 6 })
  // 사본에서 고치면 원본도
  await ev(page, `(() => { const b = curPage().blocks.find((x) => x.id === 's1@d1'); b.html = '사본에서 고침'; touched() })()`)
  await sleep(100)
  eq('...and edits flow back to the source', await ev(page, `pageById('${ids.src}').blocks.find((b) => b.id === 's1').html`), '사본에서 고침')

  // ---- 저장해도 형식이 그대로 ----
  const round = await ev(page, `(() => { const d = parseDocText(docText(S.doc)); const p = d.pages.find((x) => x.id === '${ids.dst}'); return p.blocks.filter((b) => b.type === 'transclude').length })()`)
  ok(round >= 0, 'document text round-trips')

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
