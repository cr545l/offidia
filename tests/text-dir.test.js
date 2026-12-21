// 글 방향(이슈 #36): 노션처럼 블록마다 첫 글자로 방향을 정한다 — 아랍어 · 히브리어 블록은 오른쪽에서 왼쪽(글머리표 · 들여쓰기도 오른쪽),
// 빈 블록은 dir 없이 페이지 · 화면을 따르고, 칠 때마다 다시 판정한다. 인라인 코드 안의 글자는 판정에서 뺀다. 코드 블록은 늘 왼쪽에서 오른쪽.
// 블록 메뉴 › 글 방향(설정 › "방향 컨트롤 항상 보이기"를 켜거나 이미 방향을 정한 블록이 있을 때)으로 b.dir을 정해 저장한다.
// 좌우 방향키는 블록의 글 방향을 따르고(오른쪽에서 왼쪽 블록에서는 →가 앞으로), 손잡이는 화면 방향(한국어 화면 = 왼쪽)에 남는다.
const { H, check, fails } = require('./lib/blocks-env')
;(async () => {
  const { browser, ctx, page, errs: errors } = await H.open({ kind: 'empty+hook', name: 'test.html', timeout: 30000, ignore: null })
  await ctx.addInitScript(H.noPicker)
  await page.waitForSelector('.page-title')
  await page.evaluate(() => window.offidia.setMode('edit'))
  await page.waitForSelector('body.editing')
  const ev = (s) => page.evaluate((s) => window.__ev(s), s)
  const blocks = () => page.evaluate(() => window.offidia.doc().pages.find((p) => p.id === 'p1').blocks)
  const load = async (bl, title = '테스트') => {
    if (!(await page.evaluate(([bl, title]) => window.offidia.loadDoc({ format: 'offidia/notes', version: 1, title: 'T', home: 'p1', pages: [{ id: 'p1', title, icon: '', parent: null, blocks: bl }] }), [bl, title]))) throw new Error('loadDoc failed')
    await page.evaluate(() => { location.hash = '#p/p1' })
    await page.waitForTimeout(80)
  }
  const dirs = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.page .blocks .blk')].map((b) => [b.dataset.id, (b.getAttribute('dir') || '') + '/' + getComputedStyle(b).direction])))
  try {
    // ---- 판정 함수 ----
    const td = await ev(`[textDirOf('مرحبا'), textDirOf('שלום'), textDirOf('Hello مرحبا'), textDirOf('١٢٣ 123 !?'), textDirOf(''), textDirOf('  مرحبا Hello'), textDirOf('안녕 مرحبا')]`)
    check('textDirOf: first letter decides, none → null', JSON.stringify(td) === JSON.stringify(['rtl', 'rtl', 'ltr', null, null, 'rtl', 'ltr']), td)

    // ---- 블록마다 자동 방향 ----
    await load([
      { id: 'ar', type: 'p', html: 'هذا نص عربي' },
      { id: 'he', type: 'p', html: 'שלום עולם' },
      { id: 'en', type: 'p', html: 'Obsidian هو تطبيق رائع' },
      { id: 'cd', type: 'p', html: '<code>Ctrl+Z</code> تراجع' },
      { id: 'em', type: 'p', html: '' },
      { id: 'b1', type: 'bullet', html: 'عنصر' },
      { id: 'b2', type: 'bullet', html: 'عنصر متداخل', indent: 1 },
      { id: 'code', type: 'code', text: 'const a = "مرحبا"', lang: 'javascript' },
      { id: 'fix', type: 'p', html: 'Hello', dir: 'rtl' },
    ], 'مرحبا')
    let d = await dirs()
    check('Arabic / Hebrew blocks are rtl', d.ar === 'rtl/rtl' && d.he === 'rtl/rtl', d)
    check('block starting with a Latin word is ltr (first letter, like Notion)', d.en === 'ltr/ltr', d)
    check('inline code is skipped when deciding', d.cd === 'rtl/rtl', d)
    check('empty block has no dir (follows the page)', d.em === '/ltr', d)
    check('code block is always ltr', d.code === 'ltr/ltr', d)
    check('saved b.dir wins over auto', d.fix === 'rtl/rtl', d)
    check('page title gets a direction too', (await page.evaluate(() => document.querySelector('.page-title').getAttribute('dir'))) === 'rtl')
    // 글머리표와 들여쓰기가 오른쪽으로 간다
    const geo = await page.evaluate(() => {
      const r = (id, sel) => { const e = document.querySelector(`.blk[data-id="${id}"]` + (sel ? ' ' + sel : '')); return e.getBoundingClientRect() }
      return { marker: Math.round(r('b1', '.marker').left), txt: Math.round(r('b1', '.txt').right), b1: Math.round(r('b1', '.txt').right), b2: Math.round(r('b2', '.txt').right), row: Math.round(r('b1').right) }
    })
    check('rtl bullet: marker sits right of the text', geo.marker > geo.txt - 2, geo)
    check('rtl nested bullet indents from the right', geo.b2 < geo.b1 - 15, geo)

    // ---- 칠 때 다시 판정 ----
    await page.click('[data-edit="em"]')
    await page.keyboard.insertText('مرحبا')
    await page.waitForTimeout(50)
    d = await dirs()
    check('typing Arabic in an empty block turns it rtl', d.em === 'rtl/rtl', d)
    await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace')
    await page.waitForTimeout(50)
    d = await dirs()
    check('clearing it drops the dir again', d.em === '/ltr', d)
    await page.keyboard.insertText('Hello')
    await page.waitForTimeout(50)
    check('typing English makes it ltr', (await dirs()).em === 'ltr/ltr')

    // ---- 좌우 방향키: 블록의 글 방향을 따른다 ----
    await page.click('[data-edit="he"]')
    await ev(`setCaret(document.querySelector('[data-edit="he"]'), 0)`)
    await page.keyboard.press('ArrowRight') // 오른쪽에서 왼쪽 블록의 맨 앞에서 → = 앞 블록으로
    let f = await page.evaluate(() => document.activeElement.dataset.edit)
    check('rtl block: → at the start goes to the previous block', f === 'ar', f)
    await ev(`setCaret(document.querySelector('[data-edit="ar"]'), 'end')`)
    await page.keyboard.press('ArrowLeft') // 맨 끝에서 ← = 다음 블록으로
    f = await page.evaluate(() => document.activeElement.dataset.edit)
    check('rtl block: ← at the end goes to the next block', f === 'he', f)
    await ev(`setCaret(document.querySelector('[data-edit="en"]'), 0)`)
    await page.keyboard.press('ArrowLeft')
    f = await page.evaluate(() => document.activeElement.dataset.edit)
    check('ltr block: ← at the start still goes back', f === 'he', f)

    // ---- 손잡이는 화면 방향(한국어 = 왼쪽)에 ----
    const bb = await page.evaluate(() => { const r = document.querySelector('.blk[data-id="ar"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 8, left: r.left } })
    await page.mouse.move(bb.x, bb.y); await page.waitForTimeout(150)
    const g = await page.evaluate(() => { const g = document.querySelector('.gutter'); return { hidden: g.hidden, right: Math.round(g.getBoundingClientRect().right) } })
    check('LTR UI: gutter stays left of an rtl block', !g.hidden && g.right <= bb.left + 2, { g, bb })

    // ---- 블록 메뉴 › 글 방향 ----
    const items = async (id) => {
      await ev(`selectBlocks(['${id}']); openBlockMenu(document.querySelector('.blk[data-id="${id}"]'))`)
      await page.waitForTimeout(100)
      const t = await page.evaluate(() => [...document.querySelectorAll('.menu .item')].map((x) => x.textContent))
      await page.keyboard.press('Escape'); await page.waitForTimeout(80)
      return t
    }
    check('menu hides “글 방향” by default', !(await items('ar')).some((t) => t.includes('글 방향')))
    check('…but shows it on a block with a saved direction', (await items('fix')).some((t) => t.includes('글 방향')))
    await ev(`setDirControls(true)`)
    check('…and everywhere with “always show direction controls”', (await items('ar')).some((t) => t.includes('글 방향')))
    // 고르기: 영어 블록을 오른쪽에서 왼쪽으로, 다시 자동으로
    await ev(`setBlockDir(['en'], 'rtl')`)
    let bl = await blocks()
    check('setBlockDir saves b.dir', bl.find((b) => b.id === 'en').dir === 'rtl')
    check('…and the block turns rtl', (await dirs()).en === 'rtl/rtl')
    await page.keyboard.press('Control+z'); await page.waitForTimeout(80)
    check('undo restores auto', !(await blocks()).find((b) => b.id === 'en').dir)
    await ev(`setBlockDir(['en'], 'rtl')`)
    await ev(`setBlockDir(['en'], '')`)
    check('auto removes b.dir', !(await blocks()).find((b) => b.id === 'en').dir)
    // 메뉴에서 직접
    await ev(`selectBlocks(['en']); openBlockMenu(document.querySelector('.blk[data-id="en"]'))`); await page.waitForTimeout(100)
    await page.evaluate(() => [...document.querySelectorAll('.menu .item')].find((x) => x.textContent.includes('글 방향')).click()); await page.waitForTimeout(120)
    const sub = await page.evaluate(() => [...document.querySelectorAll('.menu .item')].map((x) => x.textContent))
    check('submenu: auto · ltr · rtl', sub.some((t) => t.includes('자동')) && sub.some((t) => t.includes('왼쪽에서 오른쪽')) && sub.some((t) => t.includes('오른쪽에서 왼쪽')), sub)
    await page.evaluate(() => [...document.querySelectorAll('.menu .item')].find((x) => x.textContent.includes('오른쪽에서 왼쪽')).click()); await page.waitForTimeout(120)
    check('picking from the menu saves rtl', (await blocks()).find((b) => b.id === 'en').dir === 'rtl')
    await ev(`setDirControls(false)`)

    // ---- 저장 · 불러오기: 잘못된 값은 버린다 ----
    const norm = await ev(`JSON.stringify(normalizeDoc({ format: 'offidia/notes', version: 1, title: 'T', home: 'p', pages: [{ id: 'p', title: '', parent: null, blocks: [{ id: 'a', type: 'p', html: 'x', dir: 'rtl' }, { id: 'b', type: 'p', html: 'y', dir: 'sideways' }] }] }).pages[0].blocks.map((b) => b.dir || ''))`)
    check('normalizeDoc keeps ltr/rtl, drops others', norm === '["rtl",""]', norm)

    // ---- HTML로 내보내기 · 가져오기: 정해 둔 방향과 오른쪽에서 왼쪽 글은 dir로, 가져올 때는 첫 글자와 다를 때만 b.dir로 ----
    const rt = JSON.parse(await ev(`(() => { const list = [{ id: 'x', type: 'p', html: 'Hello', dir: 'rtl' }, { id: 'y', type: 'h2', html: 'مرحبا' }, { id: 'z', type: 'bullet', html: 'Hi' }]
      const h = blocksToHtml(list); return JSON.stringify({ h, back: htmlToBlocks(h).map((b) => b.type + ':' + (b.dir || '')) }) })()`))
    check('blocksToHtml writes dir only where it matters', rt.h === '<p dir="rtl">Hello</p><h2 dir="rtl">مرحبا</h2><ul><li>Hi</li></ul>', rt.h)
    check('htmlToBlocks keeps a dir that differs from the first letter', JSON.stringify(rt.back) === JSON.stringify(['p:rtl', 'h2:', 'bullet:']), rt.back)

    // ---- 날짜 · 색 명령의 아랍어 · 히브리어 낱말(화면 언어와 상관없이) ----
    const dates = await ev(`(() => { const now = new Date(2026, 11, 14); return ['غدًا', 'أمس', 'بعد غد', 'أول أمس', 'اليوم', '25 ديسمبر', 'מחר', 'שלשום', '25 בדצמבר 2027', 'غدًا 15:00'].map((w) => parseMentionDate(w, now)) })()`)
    check('Arabic / Hebrew date words and month names', JSON.stringify(dates) === JSON.stringify(['2026-12-15', '2026-12-13', '2026-12-16', '2026-12-12', '2026-12-14', '2026-12-25', '2026-12-15', '2026-12-12', '2027-12-25', '2026-12-15T15:00']), dates)
    const colors = await ev(`['أحمر', 'خلفية زرقاء', 'حمراء', 'אדום', 'רקע כחול', 'افتراضي', 'ברירת מחדל'].map((q) => (withColorSlash(q, {}, [])[0] || {}).hint || '')`)
    check('Arabic / Hebrew color commands', JSON.stringify(colors) === JSON.stringify(['글자 색', '배경 색', '글자 색', '글자 색', '배경 색', '글자 색 · 배경 색 지우기', '글자 색 · 배경 색 지우기']), colors)
  } catch (e) { console.log('EXC', e.stack); check('no exception', false) }
  check('no console errors', errors.length === 0, errors)
  await browser.close()
  process.exit(fails() ? 1 : 0)
})()
