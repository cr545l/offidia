// 페이지 태그(이슈 #5): 이름 다듬기 · 제목 아래 태그 줄 · 고르기 창 · 검색(#태그) · Markdown/HTML 내보내기와 다시 가져오기 ·
// 옵시디언 태그 · 휴지통 · 복제 · 템플릿 채우기 · AI 도구 · 잠긴 페이지.
const H = require('./lib/harness'), { ok, eq } = H
const DOC = { format: 'offidia/notes', version: 1, docId: 'tags-doc', title: 'T', home: 'pA', pages: [
  { id: 'pA', title: 'Alpha', icon: '', parent: null, blocks: [{ id: 'a1', type: 'p', html: 'alpha text' }] },
  { id: 'pB', title: 'Beta', icon: '', parent: null, tags: [' #Work ', 'work', 'Area /  Sub /', '', 123, 'x'.repeat(80), 'a: b'], blocks: [{ id: 'b1', type: 'p', html: 'beta' }] },
  { id: 'pC', title: 'Gamma', icon: '', parent: null, tags: ['work/sub'], blocks: [] },
  { id: 'pD', title: 'Delta', icon: '', parent: null, tags: ['workshop'], blocks: [] },
  { id: 'pL', title: 'Locked', icon: '', parent: null, locked: true, tags: ['work'], blocks: [] },
  { id: 'pE', title: 'Empty', icon: '', parent: null, tags: [], blocks: [] },
  { id: 'pF', title: 'NotArray', icon: '', parent: null, tags: 'work', blocks: [] },
], trash: [{ id: 't0', at: new Date().toISOString() /* 고정 날짜면 30일 뒤 자동 정리로 사라진다 */, root: 'pT', pages: [{ id: 'pT', title: 'Trashed', icon: '', parent: null, tags: [' #Old ', 'old'], blocks: [] }] }] }
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const pg = async (id) => (await page.evaluate(() => window.offidia.doc())).pages.find((p) => p.id === id)
  const go = async (id) => { await page.evaluate((i) => { location.hash = '#p/' + i }, id); await page.waitForTimeout(150) }
  ok(await page.evaluate((d) => window.offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')

  // ---- 이름 다듬기 ----
  eq('normalize: # · spaces · case dupes · empty · number · 60 chars', (await pg('pB')).tags, ['Work', 'Area/Sub', '123', 'x'.repeat(60), 'a: b'])
  ok(!('tags' in (await pg('pE'))) && !('tags' in (await pg('pF'))), 'empty or non-array tags are dropped')
  eq('trash pages are normalized too', (await page.evaluate(() => window.offidia.doc())).trash[0].pages[0].tags, ['Old'])
  eq('normalize is idempotent', await ev("JSON.stringify(normalizeDoc(JSON.parse(JSON.stringify(S.doc))).pages.map((p) => p.tags || null)) === JSON.stringify(S.doc.pages.map((p) => p.tags || null))"), true)

  // ---- 제목 아래 태그 줄 ----
  await go('pB')
  eq('tag row under the title', await page.$$eval('.page-head > .page-tags .ptag', (els) => els.map((e) => e.firstChild.textContent)), ['Work', 'Area/Sub', '123', 'x'.repeat(60), 'a: b'])
  ok(await page.$eval('.page-head', (head) => { const t = head.querySelector('.page-title'), r = head.querySelector('.page-tags'); return t.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING }), 'row comes after the title')
  const colors = await page.$$eval('.page-head .ptag', (els) => els.map((e) => e.dataset.c))
  ok(colors.every((c) => ['blue', 'green', 'purple', 'orange', 'pink', 'yellow', 'red', 'brown'].includes(c)), 'tags get a color', colors)
  eq('same tag same color everywhere', await ev("tagColor('Work') === tagColor('work')"), true)
  await go('pA')
  ok(!(await page.$('.page-head > .page-tags')), 'no row without tags')
  await page.hover('.page-title')
  ok(await page.$('.page-tools button[data-mo="tool:tags"]'), '"Add tag" button above the title')

  // 고르기 창: 만들기 · 고르기(문서의 모양으로) · Backspace · 닫기
  await page.click('.page-tools button[data-mo="tool:tags"]')
  await page.waitForSelector('.dbpop .opop .oq')
  ok(await page.$('.page-head > .page-tags .ptag-add'), 'button opens an empty tag row')
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('oq')), 'picker input focused')
  await page.keyboard.type('New one')
  ok((await page.$$eval('.dbpop .oi', (els) => els.map((e) => e.textContent))).some((t) => t.includes('만들기') && t.includes('New one')), 'offers to create')
  await page.keyboard.press('Enter'); await page.waitForTimeout(80)
  eq('created tag', (await pg('pA')).tags, ['New one'])
  ok(await page.$('.dbpop .opop'), 'picker stays open for more tags')
  await page.keyboard.type('WOR'); await page.waitForTimeout(50)
  const opts = await page.$$eval('.dbpop .oi .ptag', (els) => els.map((e) => e.textContent))
  eq('ranked: exact > prefix > inside; existing spelling', opts.slice(0, 3), ['Work', 'workshop', 'work/sub'])
  await page.keyboard.type('K'); await page.waitForTimeout(50)
  ok(!(await page.$$eval('.dbpop .oi', (els) => els.map((e) => e.textContent))).some((t) => t.includes('만들기')), 'no create for an existing tag (case-insensitive)')
  await page.keyboard.press('Enter'); await page.waitForTimeout(80)
  eq('picked the existing spelling', (await pg('pA')).tags, ['New one', 'Work'])
  await page.keyboard.type('new one'); await page.waitForTimeout(50)
  ok(await page.$eval('.dbpop .olist', (el) => el.textContent.includes('이미 붙은 태그입니다')), 'already on the page: says so')
  await page.fill('.dbpop .oq', ''); await page.keyboard.press('Backspace'); await page.waitForTimeout(80)
  eq('Backspace on empty input removes the last tag', (await pg('pA')).tags, ['New one'])
  await page.keyboard.press('Escape'); await page.waitForTimeout(80)
  ok(!(await page.$('.dbpop')), 'Escape closes')
  // × 로 빼기, 실행 취소
  await page.click('.page-head .ptag .x'); await page.waitForTimeout(80)
  ok(!('tags' in (await pg('pA'))) && !(await page.$('.page-head > .page-tags')), '× removes the tag (row goes away)')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120)
  eq('undo brings it back', (await pg('pA')).tags, ['New one'])
  // 비어 있는 채로 열었다 닫으면 줄도 걷힌다
  await go('pD'); await ev("commit(() => setPageTags(curPage(), []))")
  await page.hover('.page-title'); await page.click('.page-tools button[data-mo="tool:tags"]'); await page.waitForSelector('.dbpop .oq')
  await page.keyboard.press('Escape'); await page.waitForTimeout(250)
  ok(!(await page.$('.page-head > .page-tags')), 'closing without a tag removes the empty row')
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120)
  // 잠긴 페이지 · 보기 모드
  await go('pL')
  ok(await page.$('.page-head .ptag') && !(await page.$('.page-head .ptag .x')) && !(await page.$('.page-head .ptag-add')), 'locked page: tags without edit controls')
  await page.evaluate(() => window.offidia.setMode('view')); await go('pB')
  ok(await page.$('.page-head .ptag') && !(await page.$('.page-head .ptag .x')) && !(await page.$('.page-tools button[data-mo="tool:tags"]')), 'view mode: tags without edit controls')

  // ---- 검색 ----
  const searchTitles = async (q) => {
    await page.fill('.modal.search > input', q); await page.waitForTimeout(80)
    return page.$$eval('.search .res .rb', (els) => els.map((e) => e.firstChild.textContent).sort())
  }
  await page.click('.page-head .ptag-b'); await page.waitForSelector('.modal.search')
  eq('clicking a tag searches for it', await page.$eval('.modal.search > input', (e) => e.value), '#Work ')
  eq('#work: the tag and its nested tags', await page.$$eval('.search .res .rb', (els) => els.map((e) => e.firstChild.textContent).sort()), ['Beta', 'Gamma', 'Locked'])
  ok(await page.$('.search .res .rtags .ptag'), 'results show their tags')
  eq('#wor (no such tag yet): prefix', await searchTitles('#wor'), ['Beta', 'Delta', 'Gamma', 'Locked'])
  eq('#work/sub', await searchTitles('#work/sub'), ['Gamma'])
  eq('-#work excludes', (await searchTitles('#wor -#work')), ['Delta'])
  eq('#"two words" and plain words', await searchTitles('#"new one" alpha'), ['Alpha'])
  ok(await page.$('.search .sf .sf-tag.on'), 'tag filter button is on while a tag is in the query')
  eq('tag names are words too', await searchTitles('workshop'), ['Delta'])
  ok(!(await page.$('.search .sf .sf-tag.on')), 'tag filter button is off without a tag')
  await page.fill('.modal.search > input', 'beta'); await page.click('.search .sf .sf-tag'); await page.waitForSelector('.dbpop.search-tag .oi')
  await page.keyboard.type('area'); await page.keyboard.press('Enter'); await page.waitForTimeout(80)
  eq('tag button adds #tag to the query', await page.$eval('.modal.search > input', (e) => e.value), '#Area/Sub beta ')
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')

  // ---- 내보내기 · 다시 가져오기 ----
  await page.evaluate(() => { window.__closer = setInterval(() => { const b = [...document.querySelectorAll('.modal .acts button')].find((x) => x.textContent === '확인'); if (b) b.click() }, 50) }) // 가져오기 결과 창 닫기
  const files = await page.evaluate(async () => (await window.offidia.exportFiles({ format: 'md', scope: 'all' })).map((f) => ({ name: f.name, data: typeof f.data === 'string' ? f.data : '' })))
  const md = files.find((f) => /Beta/.test(f.name))
  ok(md && md.data.startsWith('---\ntags:\n  - Work\n  - Area/Sub\n  - "123"\n'), 'Markdown: tags in front matter', md && md.data.slice(0, 120))
  ok(md && md.data.includes('  - "a: b"\n---\n\n# Beta'), 'Markdown: quotes what YAML needs quoted', md && md.data.slice(0, 200))
  ok(!files.find((f) => /Empty/.test(f.name)).data.startsWith('---'), 'no front matter without tags')
  const html = await page.evaluate(async () => (await window.offidia.exportFiles({ format: 'html', scope: 'all' })).find((f) => /Beta/.test(f.name)).data)
  ok(/<div class="page-tags"><span class="tag" data-tag="Work" data-c="\w+">Work<\/span>/.test(html), 'HTML: tag row', html.slice(html.indexOf('page-title'), html.indexOf('page-title') + 200))
  const back = await page.evaluate(async ({ md, html }) => {
    await window.offidia.importFiles([new File([md], 'Beta.md'), new File([html], 'BetaH.html')], {})
    return window.offidia.doc().pages.filter((p) => p.title === 'Beta' && p.id !== 'pB').map((p) => p.tags)
  }, { md: md.data, html })
  eq('re-import: Markdown and HTML keep the tags', back, [['Work', 'Area/Sub', '123', 'x'.repeat(60), 'a: b'], ['Work', 'Area/Sub', '123', 'x'.repeat(60), 'a: b']])
  // 옵시디언: 프런트매터(목록 · 글) + 본문의 #태그(코드 · 숫자만은 아님)
  const obs = await page.evaluate(async () => {
    const note = '---\ntags: [proj/x, Idea]\n---\nBody #inline and #2024 and `#code` and #proj/x\n'
    const note2 = '---\ntag: one, two\n---\ntext\n'
    await window.offidia.importFiles([new File([note], 'Note.md'), new File([note2], 'Second.md')], { obsidian: true })
    const ps = window.offidia.doc().pages
    return [ps.find((p) => p.title === 'Note').tags, ps.find((p) => p.title === 'Second').tags]
  })
  eq('Obsidian: front matter and inline #tags', obs, [['proj/x', 'Idea', 'inline'], ['one', 'two']])
  const plain = await page.evaluate(async () => { await window.offidia.importFiles([new File(['---\ntags:\n  - alpha\n---\n# Plain\nhas #notatag\n'], 'Plain.md')], {}); return window.offidia.doc().pages.find((p) => p.title === 'Plain').tags })
  eq('plain Markdown: front matter only', plain, ['alpha'])

  await page.evaluate(() => clearInterval(window.__closer))

  // ---- 복제 · 휴지통 · 템플릿 채우기 ----
  eq('duplicate keeps tags', await ev("(() => { duplicatePage('pC'); return S.doc.pages.find((p) => p.title.startsWith('Gamma') && p.id !== 'pC').tags })()"), ['work/sub'])
  eq('trash and restore keep tags', await ev("(() => { trashPage('pC'); return [S.doc.pages.some((p) => p.id === 'pC'), S.doc.trash.find((t) => t.root === 'pC').pages[0].tags] })()"), [false, ['work/sub']])
  await ev("window.offidia.trash.restore(S.doc.trash.find((t) => t.root === 'pC').id)")
  eq('restored page has its tags', (await pg('pC')).tags, ['work/sub'])
  eq('template fill adds the template tags', await ev("(() => { const tpl = { id: 'tx', name: 'X', root: 'r1', pages: [{ id: 'r1', title: 'R', icon: '', parent: null, tags: ['tpl', 'Work'], blocks: [{ id: 'rb', type: 'p', html: 'from tpl' }] }] }; fillFromTemplate(tpl, 'pD'); return S.doc.pages.find((p) => p.id === 'pD').tags })()"), ['workshop', 'tpl', 'Work'])

  // ---- AI 도구 ----
  const tool = (name, args) => ev(`(() => { const t = AI_TOOLS.find((x) => x.name === '${name}'); if (t.run) return t.run(${JSON.stringify(args)}, {}); const p = t.prep(${JSON.stringify(args)}, { chat: { messages: [] } }); return p.apply() })()`)
  await tool('update_page', { page_id: 'pA', add_tags: ['WORK', 'ai'], remove_tags: ['NEW ONE'] })
  eq('AI update_page: add (existing spelling) and remove', (await pg('pA')).tags, ['Work', 'ai'])
  await tool('update_page', { page_id: 'pA', tags: [] })
  ok(!('tags' in (await pg('pA'))), 'AI update_page: tags [] clears')
  const made = await tool('create_page', { title: 'From AI', tags: ['workshop', 'Fresh'] })
  eq('AI create_page: tags', (await pg(made.page_id)).tags, ['workshop', 'Fresh'])
  const listed = await tool('list_pages', { tag: 'work' })
  eq('AI list_pages: tag filter includes nested tags', listed.pages.map((p) => p.title).sort(), ['Beta', 'Beta', 'Beta', 'Delta', 'Gamma', 'Gamma (사본)', 'Locked']) // Delta: 템플릿 채우기로 Work가 붙었다
  eq('AI read_page: tags', (await tool('read_page', { page_id: 'pC' })).tags, ['work/sub'])
  let lockedErr = ''
  try { await tool('update_page', { page_id: 'pL', add_tags: ['x'] }) } catch (e) { lockedErr = e.message }
  ok(/locked/i.test(lockedErr), 'AI cannot tag a locked page', lockedErr)

  // ---- 데이터베이스 행 ----
  await ev("(() => { const [db, ...rows] = createDbPages(null, 'table', 'DB'); commit(() => { S.doc.pages.push(db, ...rows); rows[0].tags = ['row tag'] }); go(rows[0].id) })()")
  await page.waitForTimeout(150)
  ok(await page.$('.page-head > .page-tags .ptag') && await page.$('.db-props'), 'row pages show their tags above the properties')

  ok(!errs.length, 'no console errors', errs)
  await H.closeAll(); process.exit(0)
})().catch(async (e) => { console.log('EXC ' + e.message.slice(0, 800)); await H.closeAll(); process.exit(1) })
