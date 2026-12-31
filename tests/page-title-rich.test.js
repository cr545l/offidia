// 제목의 서식 · 멘션 · 링크(이슈 #19): 모델 규칙(titleHtml의 글자 = title) · 정화 · 멘션 이름 새로 고침(고리 · 자기 자신) ·
// 제목 편집([[ · @ · 인라인 서식 · 단축키 · 서식 막대 · 붙여넣기 · Enter · 실행 취소) · 백링크 · DB 칸(표시 · 고치면 행 열기) ·
// 내보내기(HTML · Markdown) · 복제 · 복제 나무 · 가져와 합치기 · 골라 가져오기 · 버전 기록 · 데이터베이스 페이지는 글자만.
const H = require('./lib/harness'), { ok, eq } = H
const DOC = { format: 'offidia/notes', version: 1, docId: 'title-rich', title: 'T', home: 'pA', people: [{ id: 'u1', name: 'Kim' }], pages: [
  { id: 'pA', title: 'Alpha', icon: '🎯', parent: null, blocks: [{ id: 'a1', type: 'p', html: 'alpha' }] },
  { id: 'pB', title: 'Alpha Check later', titleHtml: '<a href="#p/pA" data-page="pA">Alpha</a> Check later', icon: '', parent: null, blocks: [{ id: 'b1', type: 'p', html: 'body' }] },
  { id: 'pC', title: 'Changed elsewhere', titleHtml: 'Old <b>bold</b>', icon: '', parent: null, blocks: [] },
  { id: 'pD', title: 'Evil', titleHtml: '<b onclick="window.__pwned=1">Evil</b><img src="x" onerror="window.__pwned=2">', icon: '', parent: null, blocks: [] },
  { id: 'pE', title: 'Plain & simple', titleHtml: 'Plain &amp; simple', icon: '', parent: null, blocks: [] },
  { id: 'pX', title: 'Ycycle x', titleHtml: '<a href="#p/pY" data-page="pY">Ycycle</a> x', icon: '', parent: null, blocks: [] },
  { id: 'pY', title: 'Xcycle y', titleHtml: '<a href="#p/pX" data-page="pX">Xcycle</a> y', icon: '', parent: null, blocks: [] },
  { id: 'pS', title: 'Me and Me', titleHtml: 'Me and <a href="#p/pS" data-page="pS">Me</a>', icon: '', parent: null, blocks: [] },
  { id: 'pP', title: '@Kim meeting', titleHtml: '<span data-person="u1">@Kim</span> meeting', icon: '', parent: null, blocks: [] },
  { id: 'pG', title: 'Hello', icon: '', parent: null, blocks: [{ id: 'g1', type: 'p', html: '' }] },
  { id: 'pDB', title: 'Table', titleHtml: '<i>Table</i>', icon: '', parent: null, blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [{ id: 'v1', type: 'table', name: '표' }] } },
  { id: 'r1', title: 'Alpha row', titleHtml: '<a href="#p/pA" data-page="pA">Alpha</a> row', icon: '', parent: 'pDB', blocks: [], props: {} },
  { id: 'r2', title: 'Plain row', icon: '', parent: 'pDB', blocks: [], props: {} },
  { id: 'pH', title: 'Host', icon: '', parent: null, blocks: [{ id: 'h1', type: 'database', db: 'pDB' }] },
], trash: [{ id: 't0', at: new Date().toISOString() /* 고정 날짜면 30일 뒤 자동 정리로 사라진다 */, root: 'pT', pages: [{ id: 'pT', title: 'Gone', titleHtml: 'Not <b>it</b>', icon: '', parent: null, blocks: [] }] }] }
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const pg = async (id) => (await page.evaluate(() => window.offidia.doc())).pages.find((p) => p.id === id)
  const go = async (id) => { await page.evaluate((i) => { location.hash = '#p/' + i }, id); await page.waitForTimeout(150) }
  const titleEnd = async () => { await page.evaluate(() => { const t = document.querySelector('.page-head .page-title'); t.focus(); const r = document.createRange(); r.selectNodeContents(t); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r) }); await page.waitForTimeout(30) }
  const selectText = (text) => page.evaluate((x) => {
    const t = document.querySelector('.page-head .page-title'), w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT)
    while (w.nextNode()) { const n = w.currentNode, i = n.data.indexOf(x); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + x.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true } }
    return false
  }, text)
  ok(await page.evaluate((d) => window.offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')

  // ---- 불러오기: 규칙 · 정화 ----
  eq('kept: mention title', (await pg('pB')).titleHtml, '<a href="#p/pA" data-page="pA">Alpha</a> Check later')
  ok(!('titleHtml' in (await pg('pC'))) && (await pg('pC')).title === 'Changed elsewhere', 'dropped: text differs from title (plain write wins)')
  eq('sanitized: no handlers, no img', (await pg('pD')).titleHtml, '<b>Evil</b>')
  ok(!('titleHtml' in (await pg('pE'))) && (await pg('pE')).title === 'Plain & simple', 'dropped: no markup')
  ok(!('titleHtml' in (await pg('pDB'))), 'database page titles stay plain')
  ok(!('titleHtml' in (await page.evaluate(() => window.offidia.doc())).trash[0].pages[0]), 'trash pages follow the rule too')
  eq('normalize is idempotent', await ev("JSON.stringify(normalizeDoc(JSON.parse(JSON.stringify(S.doc))).pages.map((p) => [p.title, p.titleHtml || null])) === JSON.stringify(S.doc.pages.map((p) => [p.title, p.titleHtml || null]))"), true)

  // ---- 그리기 ----
  await go('pB')
  ok(await page.$('.page-head .page-title a.mention[data-page="pA"]'), 'page head shows the mention')
  eq('page head text', await page.$eval('.page-head .page-title', (e) => e.textContent), 'Alpha Check later')
  eq('mention in the title is a chip in edit mode', await page.$eval('.page-head .page-title a.mention', (e) => e.contentEditable), 'false')
  eq('sidebar/search use the plain title', await ev("pageById('pB').title"), 'Alpha Check later')
  eq('backlinks: a title mention counts', await ev("backlinksOf('pA').map((p) => p.id)"), ['pB', 'r1'])
  await go('pD')
  ok(!(await page.evaluate(() => window.__pwned)), 'no script ran from a stored title')

  // ---- 이름 새로 고침 ----
  await ev("commit(() => { pageById('pA').title = 'Alpha2' })")
  eq('renaming the mentioned page updates the title text', await ev("[pageById('pB').title, pageById('pB').titleHtml]"), ['Alpha2 Check later', '<a href="#p/pA" data-page="pA">Alpha2</a> Check later'])
  eq('rows too', await ev("pageById('r1').title"), 'Alpha2 row')
  await ev("commit(() => { peopleOf()[0].name = 'Lee' })")
  eq('renaming a person updates the title', await ev("pageById('pP').title"), '@Lee meeting')
  const cyc = await ev("[pageById('pX').title, pageById('pY').title]")
  await ev("commit(() => {})"); await ev("commit(() => {})")
  eq('mutual mentions settle and stay put', await ev("[pageById('pX').title, pageById('pY').title]"), cyc)
  ok(cyc[0].length < 30 && cyc[1].length < 30, 'mutual mentions do not grow', cyc)
  eq('self mention keeps its text', await ev("pageById('pS').title"), 'Me and Me')
  await ev("commit(() => { pageById('pB').title = 'Renamed in sidebar' })")
  ok(await ev("!('titleHtml' in pageById('pB')) && pageById('pB').title === 'Renamed in sidebar'"), 'a plain write drops the formatting')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  ok(await ev("pageById('pB').title === 'Alpha2 Check later' && !!pageById('pB').titleHtml"), 'undo brings the rich title back')

  // ---- 제목 편집 ----
  await go('pG')
  eq('page title is rich-editable', await page.$eval('.page-head .page-title', (e) => e.contentEditable), 'true')
  await titleEnd()
  await page.keyboard.type(' [[Alp')
  await page.waitForSelector('.menu .item')
  ok((await page.$$eval('.menu .item', (els) => els.map((e) => e.textContent))).some((t) => t.includes('Alpha2')), '[[ opens the page menu in the title')
  await page.keyboard.press('Enter'); await page.waitForTimeout(120)
  ok(await ev("/<a href=\"#p\\/pA\" data-page=\"pA\">Alpha2<\\/a>/.test(pageById('pG').titleHtml || '')"), '[[ inserts a page mention', await ev("pageById('pG').titleHtml"))
  ok(await ev("pageById('pG').title.startsWith('Hello Alpha2')"), 'plain title follows', await ev("pageById('pG').title"))
  ok(await ev("backlinksOf('pA').some((p) => p.id === 'pG')"), 'new title mention is a backlink')
  ok(await ev("pageById('pG').updated"), 'title edit touches the page')
  await page.keyboard.type('@오늘'); await page.waitForTimeout(80)
  await page.waitForSelector('.menu .item')
  await page.keyboard.press('Enter'); await page.waitForTimeout(120)
  ok(await ev("/<time data-date=\"\\d{4}-\\d{2}-\\d{2}\">/.test(pageById('pG').titleHtml)"), '@ inserts a date chip', await ev("pageById('pG').titleHtml"))
  ok(await ev("pageById('pG').title.includes(fmtDate(pageById('pG').titleHtml.match(/data-date=\"([^\"]+)\"/)[1]))"), 'plain title has the full date')
  await page.keyboard.type('`x`'); await page.waitForTimeout(80)
  ok(await ev("(pageById('pG').titleHtml || '').includes('<code>x</code>')"), 'inline `code` shortcut')
  await page.keyboard.type(' bold'); await page.waitForTimeout(30)
  ok(await selectText('bold'), 'select a word')
  await page.keyboard.press('Control+b'); await page.waitForTimeout(80)
  ok(await ev("(pageById('pG').titleHtml || '').includes('<b>bold</b>')"), 'Ctrl+B wraps in <b> (title font is already bold)', await ev("pageById('pG').titleHtml"))
  await page.waitForTimeout(150)
  ok(await page.$('.fmtbar'), 'format bar shows for a title selection')
  ok(await page.$eval('.fmtbar button[title^="굵게"]', (b) => b.classList.contains('on')), 'bold button is on inside <b>')
  ok(!(await page.$('.fmtbar button[title^="댓글"]')), 'no comment button in the title')
  await page.click('.fmtbar button[title^="굵게"]'); await page.waitForTimeout(80)
  ok(await ev("!(pageById('pG').titleHtml || '').includes('<b>')"), 'bold button unwraps')
  ok(await selectText('bold'), 'select again')
  await page.keyboard.press('Control+e'); await page.waitForTimeout(80)
  ok(await ev("(pageById('pG').titleHtml || '').includes('<code>bold</code>')"), 'Ctrl+E makes code', await ev("pageById('pG').titleHtml"))
  const before = await ev("pageById('pG').titleHtml")
  await titleEnd()
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', ' pasted\nline'); dt.setData('text/html', '<h2>pasted</h2><p>line</p>'); document.querySelector('.page-head .page-title').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })
  await page.waitForTimeout(80)
  ok(await ev("pageById('pG').title.endsWith(' pasted line') && !/<h2|<p>/.test(pageById('pG').titleHtml)"), 'paste is plain text on one line', await ev("pageById('pG').titleHtml"))
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  eq('undo the paste', await ev("pageById('pG').titleHtml"), before)
  await titleEnd()
  await page.keyboard.press('Enter'); await page.waitForTimeout(120)
  eq('Enter still moves into the body', await page.evaluate(() => document.activeElement && document.activeElement.closest('.blk') ? 'body' : 'other'), 'body')
  await titleEnd()
  for (let i = 0; i < 80; i++) await page.keyboard.press('Backspace')
  await page.waitForTimeout(80)
  ok(await ev("pageById('pG').title === '' && !('titleHtml' in pageById('pG'))"), 'erasing everything leaves a plain empty title', await ev("[pageById('pG').title, pageById('pG').titleHtml]"))
  ok(await page.$eval('.page-head .page-title', (e) => !e.innerHTML || e.innerHTML === ''), 'empty title shows the placeholder')
  await page.keyboard.type('a -> :smile:'); await page.waitForTimeout(80)
  eq('no auto text / emoji in the title (as before)', await ev("pageById('pG').title"), 'a -> :smile:')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150)

  // ---- 데이터베이스 ----
  await go('pDB')
  eq('database page title is plain-only', await page.$eval('.page-head .page-title', (e) => e.contentEditable), 'plaintext-only')
  await go('pH')
  ok(await page.$('.db [data-row="r1"][data-prop="title"] .rt a.mention[data-page="pA"]'), 'table title cell shows the mention')
  eq('plain row stays text', await page.$eval('.db [data-row="r2"][data-prop="title"]', (e) => !!e.querySelector('.rt')), false)
  await page.click('.db [data-row="r1"][data-prop="title"]', { position: { x: 4, y: 6 } }); await page.waitForTimeout(250)
  ok(!(await page.$('.db-cell-input')), 'rich title cell does not open a plain input')
  eq('it opens the row with the title focused', await page.evaluate(() => [window.__ev('S.pageId'), document.activeElement && document.activeElement.dataset.edit]), ['r1', 'title'])
  await page.keyboard.press('Escape'); await page.waitForTimeout(100); await ev("PEEK ? closePeek() : null"); await page.waitForTimeout(150)
  await go('pH')
  await page.click('.db [data-row="r2"][data-prop="title"]', { position: { x: 4, y: 6 } }); await page.waitForTimeout(150)
  ok(await page.$('.db-cell-input'), 'plain title cell still edits in place')
  await page.keyboard.press('Escape'); await page.waitForTimeout(100)
  await ev("commit(() => { const v = pageById('pDB').db.views[0]; v.type = 'gallery' })"); await page.waitForTimeout(150)
  ok(await page.$('.db-gcard .rt.nolink a.mention'), 'gallery/board card shows the mention (clicks go to the card)')
  eq('a card mention does not take the click', await page.$eval('.db-gcard .rt.nolink a.mention', (a) => getComputedStyle(a).pointerEvents), 'none')
  await ev("commit(() => { const v = pageById('pDB').db.views[0]; v.type = 'list' })"); await page.waitForTimeout(150)
  ok(await page.$('.db-li .lt .rt a.mention'), 'list row shows the mention')
  await ev("commit(() => { const v = pageById('pDB').db.views[0]; v.type = 'table' })")

  // ---- 내보내기 ----
  const html = await ev("exportPageHtml(pageById('pB'), { link: (id) => id === 'pA' ? 'Alpha.html' : null })")
  ok(html.includes('<h1 class="page-title"><a href="Alpha.html">Alpha2</a> Check later</h1>'), 'HTML export: title link to the exported page', html.slice(0, 400))
  const md = await ev("exportPageMd(pageById('pB'), { link: (id) => id === 'pA' ? 'Alpha.md' : null, asset: () => null })")
  ok(md.startsWith('# [Alpha2](Alpha.md) Check later'), 'Markdown export: title link', md.slice(0, 200))
  ok((await ev("pageToMarkdown(pageById('pB'))")).startsWith('# [Alpha2](#p/pA) Check later'), 'copy as Markdown keeps the link')
  eq('linked pages include title mentions', await ev("exportLinked([pageById('pB')]).map((p) => p.id)"), ['pA'])

  // ---- 복제 · 복제 나무 · 합치기 · 골라 가져오기 ----
  await ev("duplicatePage('pB')")
  const dup = await ev("(() => { const p = S.doc.pages.find((q) => q.id !== 'pB' && q.title.startsWith('Alpha2 Check later')); return p && [p.title, p.titleHtml] })()")
  eq('duplicate keeps the formatting with the copy suffix', dup, ['Alpha2 Check later (사본)', '<a href="#p/pA" data-page="pA">Alpha2</a> Check later (사본)'])
  const cl = await ev("(() => { const a = { id: 'k1', title: 'K2 top', titleHtml: '<a href=\"#p/k2\" data-page=\"k2\">K2</a> top', icon: '', parent: null, blocks: [] }, b = { id: 'k2', title: 'K2', icon: '', parent: 'k1', blocks: [] }; const { root, pages } = clonePageTree([a, b], 'k1'); return [root.titleHtml, pages[1].id] })()")
  eq('clone tree remaps a title mention to the copy', cl[0], `<a href="#p/${cl[1]}" data-page="${cl[1]}">K2</a> top`)
  const merged = await ev("(() => { const d = normalizeDoc({ format: 'offidia/notes', pages: [{ id: 'pA', title: 'Other A', icon: '', parent: null, blocks: [] }, { id: 'm2', title: 'Other A m', titleHtml: '<a href=\"#p/pA\" data-page=\"pA\">Other A</a> m', icon: '', parent: null, blocks: [] }] }); const out = importMergeDoc(d, null); const a = out.find((p) => p.title === 'Other A'), m = out.find((p) => p.title.endsWith(' m')); return [a.id !== 'pA', m.titleHtml.includes('data-page=\"' + a.id + '\"')] })()")
  eq('merge import remaps a title mention when ids collide', merged, [true, true])
  const sub = await ev("(() => { const d = offidiaSubset(S.doc, new Set(['pB']), {}, { skipped: [] }); const p = d.pages.find((q) => q.id === 'pB'); return [p.title, p.titleHtml || null] })()")
  eq('pick-import unlinks a title mention to a page left behind', sub, ['Alpha2 Check later', null])

  // ---- 버전 기록 ----
  await ev("addSnapshot(pageById('pB'), 'manual')")
  ok(await ev("historyOf().some((s) => s.page === 'pB' && (s.titleHtml || '').includes('data-page=\"pA\"'))"), 'a version keeps the title formatting')
  await ev("commit(() => setTitleHtml(pageById('pB'), '<i>Different</i>'))")
  ok(await ev("historyOf().filter((s) => s.page === 'pB').length >= 1"), 'history has the version')
  await ev("restoreVersion(historyOf().filter((s) => s.page === 'pB' && (s.titleHtml || '').includes('data-page')).pop().id)"); await page.waitForTimeout(100)
  eq('restoring a version brings the formatting back', await ev("[pageById('pB').title, pageById('pB').titleHtml]"), ['Alpha2 Check later', '<a href="#p/pA" data-page="pA">Alpha2</a> Check later'])

  // ---- 노션 가져오기: 제목의 멘션 · 서식 ----
  const notion = await ev(`(() => {
    const ann = (a = {}) => ({ bold: false, italic: false, strikethrough: false, underline: false, code: false, color: 'default', ...a })
    const n1 = 'a'.repeat(32), n2 = 'b'.repeat(32), n3 = 'c'.repeat(32)
    const node = (nid, title, tarr) => ({ kind: 'page', nid, id: 'np-' + nid[0], parentNid: null, root: true, title, icon: '', blocks: [], tarr })
    const A = node(n1, '2. Goals', [{ type: 'text', text: { content: '2. Goals', link: null }, annotations: ann(), plain_text: '2. Goals' }])
    const B = node(n2, '2. Goals Check later', [{ type: 'mention', mention: { type: 'page', page: { id: n1 } }, annotations: ann(), plain_text: '2. Goals' },
      { type: 'text', text: { content: ' Check ', link: null }, annotations: ann(), plain_text: ' Check ' }, { type: 'text', text: { content: 'later', link: null }, annotations: ann({ bold: true }), plain_text: 'later' }])
    const C3 = node(n3, 'Line one two', [{ type: 'text', text: { content: 'Line one\\ntwo', link: null }, annotations: ann(), plain_text: 'Line one\\ntwo' }])
    const C = { order: [A, B, C3], nodes: new Map([[n1, A], [n2, B], [n3, C3]]), dbs: new Map(), stats: { comments: 0 }, skipped: [] }
    const pages = notionBuild(C, { parent: null })
    const b = pages.find((p) => p.id === 'np-b'), a = pages.find((p) => p.id === 'np-a'), c = pages.find((p) => p.id === 'np-c')
    return [b.title, b.titleHtml, 'titleHtml' in a, 'titleHtml' in c]
  })()`)
  eq('Notion: a title mention becomes a page mention, bold stays', notion, ['2. Goals Check later', '<a href="#p/np-a" data-page="np-a">2. Goals</a> Check <b>later</b>', false, false])

  ok(!errs.length, 'no console errors', errs)
  await H.closeAll(); process.exit(0)
})().catch(async (e) => { console.log('EXC ' + e.message.slice(0, 800)); await H.closeAll(); process.exit(1) })
