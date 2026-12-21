// 값 복사 단추(이슈 #30): 표 · 타임라인 칸, 보드 · 갤러리 카드의 줄, 행 페이지의 속성 줄에 마우스를 올리면 뜨고,
// 누르면 화면에 보이는 값 그대로를 복사한다(선택 · 관계형 · 체크박스 · 파일 · 제목까지 모든 유형). 빈 값 · 버튼에는 없다.
// 누를 때 행이 열리거나 칸 편집 · 칸 선택 · 카드 끌기가 시작되지 않고, 다른 칸을 고치는 중이면 그 입력 칸이 그대로 남는다.
const H = require('./lib/harness'), { ok, eq } = H

;(async () => {
  const T = await H.open({ kind: 'full', hash: '#p/p-dm-tasks' })
  const { page, ctx } = T
  // 클립보드 대신 받아 둔다(navigator.clipboard가 없을 때 쓰는 execCommand('copy')도)
  const stub = () => {
    window.__copied = null
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied = t; return Promise.resolve() } }, configurable: true })
    const ex = document.execCommand.bind(document)
    document.execCommand = (c, ...a) => { if (c === 'copy') { const el = document.activeElement; window.__copied = el && el.value; return true } return ex(c, ...a) }
  }
  await ctx.addInitScript(stub); await page.evaluate(stub)
  const ROW = 'p-dm-t1'
  await page.waitForSelector(`.db-table .db-tr[data-row="${ROW}"]`)
  const doc = await page.evaluate(() => window.offidia.doc())
  const db = doc.pages.find((p) => p.id === 'p-dm-tasks').db, t1 = doc.pages.find((p) => p.id === ROW)
  const opt = (pid, id) => db.props.find((p) => p.id === pid).options.find((o) => o.id === id).name
  const nameOf = (id) => doc.people.find((p) => p.id === id).name // 담당자는 사람 속성(구성원)

  const state = (sel) => page.evaluate((s) => {
    const box = document.querySelector(s), b = box && box.querySelector(':scope>.db-copy')
    if (!box) return { missing: true }
    if (!b) return { has: false }
    const cs = getComputedStyle(b), r = b.getBoundingClientRect(), c = box.getBoundingClientRect()
    return { has: true, shown: cs.display !== 'none' && cs.visibility !== 'hidden', inside: r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1,
      left: Math.round(r.left - c.left), right: Math.round(c.right - r.right), w: Math.round(r.width), text: box.textContent, label: b.getAttribute('aria-label') }
  }, sel)
  const away = () => page.mouse.move(2, 2)
  // 올리고 → 단추를 눌러 → 복사된 글
  const copyAt = async (sel, hoverSel = sel) => {
    await page.evaluate(() => { window.__copied = null })
    await page.hover(hoverSel)
    await page.click(`${sel} > .db-copy`)
    await page.waitForFunction(() => window.__copied !== null, null, { timeout: 3000 }).catch(() => {})
    return page.evaluate(() => window.__copied)
  }
  const opened = () => page.evaluate(() => ({ hash: location.hash, peek: !!document.querySelector('.peek'), input: !!document.querySelector('.db-cell-input'), csel: !!document.querySelector('.db-td.ca') }))

  // ---- 표(보기 모드) ----
  const cell = (pid) => `.db-table .db-tr[data-row="${ROW}"] .db-td[data-prop="${pid}"]`
  await away()
  const idle = await state(cell('c-dm-link'))
  ok(idle.has && !idle.shown, 'table: the copy button is hidden until the cell is hovered', idle)
  await page.hover(cell('c-dm-link'))
  const hov = await state(cell('c-dm-link'))
  ok(hov.shown && hov.inside && hov.right <= 10, 'table: hovering a cell shows the copy button inside its right edge', hov)
  ok(/클립보드에 복사|Copy to clipboard/.test(hov.label || ''), 'table: the button is labelled "Copy to clipboard"', hov.label)
  eq('table: the button adds no text to the cell', hov.text, idle.text)
  await page.hover(cell('c-dm-pri'))
  ok(!(await state(cell('c-dm-link'))).shown, 'table: moving to another cell hides the previous button')

  const want = {
    title: t1.title,
    'c-dm-st': opt('c-dm-st', t1.props['c-dm-st']),
    'c-dm-pri': opt('c-dm-pri', t1.props['c-dm-pri']),
    'c-dm-area': t1.props['c-dm-area'].map((id) => opt('c-dm-area', id)).join(', '),
    'c-dm-who': t1.props['c-dm-who'].map(nameOf).join(', '),
    'c-dm-ok': '✓',
    'c-dm-file': 'moodboard.svg',
    'c-dm-link': 'https://www.figma.com/',
  }
  for (const [pid, w] of Object.entries(want)) eq(`table: copies the ${pid} value as shown`, await copyAt(cell(pid)), w)
  // 글로 그려지는 값(날짜 · 숫자 · 수식 · ID)은 칸에 보이는 글 그대로
  for (const pid of ['c-dm-date', 'c-dm-est', 'c-dm-fx2', 'c-dm-id']) {
    const shown = (await state(cell(pid))).text
    eq(`table: copies the ${pid} value exactly as the cell shows it`, await copyAt(cell(pid)), shown)
  }
  const roll = await copyAt(cell('c-dm-subprog')) // 하위 작업 진척도 평균
  ok(roll && roll.length > 0, 'table: copies a rollup value', roll)
  const toast = await page.evaluate(() => { const t = document.querySelector('.toast'); return t && !t.hidden ? t.textContent : '' })
  ok(/클립보드에 복사했습니다|Copied to clipboard/.test(toast), 'table: a toast confirms the copy', toast)
  eq('table: no copy button on a button property', (await state(cell('c-dm-btn'))).has, false)
  eq('table: no copy button on an empty cell', (await state(cell('c-dm-blockedby'))).has, false)
  const after = await opened()
  ok(after.hash === '#p/p-dm-tasks' && !after.peek, 'table: clicking copy does not open the row', after)

  // 숫자 칸은 값이 오른쪽이라 단추가 왼쪽에
  await page.hover(cell('c-dm-est'))
  const num = await state(cell('c-dm-est'))
  ok(num.shown && num.left < num.right, 'table: in a number cell the button sits on the left', num)
  // 제목 칸: 제목 · 복사 · [열기]가 겹치지 않고 나란히
  await page.hover(cell('title'))
  const tl = await page.evaluate((s) => {
    const td = document.querySelector(s), tv = td.querySelector('.tv').getBoundingClientRect(), c = td.querySelector(':scope>.db-copy').getBoundingClientRect(), o = td.querySelector(':scope>.db-open').getBoundingClientRect(), b = td.getBoundingClientRect()
    return { tvRight: Math.round(tv.right), copyLeft: Math.round(c.left), copyRight: Math.round(c.right), openLeft: Math.round(o.left), openRight: Math.round(o.right), cellRight: Math.round(b.right), copyShown: c.width > 0 }
  }, cell('title'))
  ok(tl.copyShown && tl.tvRight <= tl.copyLeft && tl.copyRight <= tl.openLeft && tl.openRight <= tl.cellRight, 'table: in the title cell the copy button sits before [Open] without overlap', tl)

  // ---- 표(편집 모드): 칸 편집 · 칸 선택이 시작되지 않는다 ----
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
  await page.waitForSelector(cell('c-dm-link'))
  eq('edit: copy still works', await copyAt(cell('c-dm-link')), 'https://www.figma.com/')
  const e1 = await opened()
  ok(!e1.input && !e1.csel && !e1.peek, 'edit: clicking copy opens no cell editor and selects no cell', e1)
  // 다른 칸(제목)을 고치는 중에 복사해도 입력 칸과 포커스가 남는다
  await page.click(cell('title'), { position: { x: 30, y: 16 } })
  await page.waitForSelector(`${cell('title')} .db-cell-input`)
  await page.keyboard.type('X')
  eq('edit: copying while another cell is being edited', await copyAt(cell('c-dm-pri')), want['c-dm-pri'])
  const keep = await page.evaluate((s) => { const i = document.querySelector(`${s} .db-cell-input`); return { has: !!i, focused: !!i && document.activeElement === i, value: i && i.value } }, cell('title'))
  ok(keep.has && keep.focused && keep.value === t1.title + 'X', 'edit: the title being edited keeps its input and focus', keep)
  await page.keyboard.press('Escape')
  await page.waitForFunction((s) => !document.querySelector(`${s} .db-cell-input`), cell('title'))
  eq('edit: Escape still cancels that edit', await page.evaluate((id) => window.offidia.doc().pages.find((p) => p.id === id).title, ROW), t1.title)
  // 단추 위에서 눌러 다른 칸으로 끌면 칸에서 끈 것과 같이 범위가 잡힌다(복사는 하지 않는다)
  await page.evaluate(() => { window.__copied = null })
  await page.hover(cell('c-dm-link'))
  const from = await page.locator(`${cell('c-dm-link')} > .db-copy`).boundingBox()
  const next = await page.evaluate((r) => { const tr = document.querySelector(`.db-table .db-tr[data-row="${r}"]`).nextElementSibling; return tr && tr.dataset.row }, ROW)
  const to = await page.locator(`.db-table .db-tr[data-row="${next}"] .db-td[data-prop="c-dm-file"]`).boundingBox()
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 8 }); await page.waitForTimeout(60)
  await page.mouse.up(); await page.waitForTimeout(200)
  const rng = await page.evaluate(() => ({ cells: Array.from(document.querySelectorAll('.db-td.csel')).map((td) => td.dataset.row + ':' + td.dataset.prop), copied: window.__copied }))
  ok(rng.cells.includes(`${ROW}:c-dm-link`) && rng.cells.includes(`${next}:c-dm-file`) && rng.cells.length === 4 && rng.copied === null, 'edit: dragging from the copy button to another cell selects a cell range instead', rng)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.offidia.setMode('view')); await page.waitForSelector('body:not(.editing)')

  // ---- 보드: 카드의 줄마다 ----
  await page.click('.db-tab[data-view="v-dm-board"]')
  const crd = `.db-board .db-card[data-row="${ROW}"]`
  await page.waitForSelector(crd)
  await away()
  ok(!(await state(`${crd} > .cp.t-select`)).shown, 'board: hidden until a card line is hovered')
  await page.hover(`${crd} > .cp.t-select`)
  const bs = await state(`${crd} > .cp.t-select`)
  ok(bs.shown && bs.inside, 'board: hovering a property line shows its copy button', bs)
  eq('board: copies a select value', await copyAt(`${crd} > .cp.t-select`), want['c-dm-pri'])
  eq('board: copies a person value', await copyAt(`${crd} > .cp.t-person`), want['c-dm-who'])
  eq('board: copies the card title', await copyAt(`${crd} > .ct`), t1.title)
  const b1 = await opened()
  ok(!b1.peek && b1.hash === '#p/p-dm-tasks', 'board: clicking copy does not open the card', b1)
  // 편집 모드: 카드를 끌지도 열지도 않고, 오른쪽 위 ⋯와 겹치지 않는다
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
  await page.waitForSelector(`${crd} > .db-more`, { state: 'attached' })
  await page.hover(`${crd} > .ct`)
  const ov = await page.evaluate((s) => {
    const c = document.querySelector(`${s} > .ct > .db-copy`).getBoundingClientRect(), m = document.querySelector(`${s} > .db-more`).getBoundingClientRect()
    return { copy: [Math.round(c.left), Math.round(c.right)], more: [Math.round(m.left), Math.round(m.right)], shown: c.width > 0 && m.width > 0, apart: c.right <= m.left || c.left >= m.right || c.bottom <= m.top || c.top >= m.bottom }
  }, crd)
  ok(ov.shown && ov.apart, 'board (edit): the title copy button does not overlap the ⋯ button', ov)
  eq('board (edit): copy works on a card', await copyAt(`${crd} > .ct`), t1.title)
  const b2 = await page.evaluate(() => ({ peek: !!document.querySelector('.peek'), drag: document.body.classList.contains('db-dragging'), menu: !!document.querySelector('.menu') }))
  ok(!b2.peek && !b2.drag && !b2.menu, 'board (edit): clicking copy neither drags, opens nor shows a menu', b2)
  await page.evaluate(() => window.offidia.setMode('view')); await page.waitForSelector('body:not(.editing)')

  // ---- 갤러리: 같은 카드 ----
  await page.click('.db-tab[data-view="v-dm-gallery"]')
  const gc = `.db-gallery .db-gcard[data-row="${ROW}"]`
  await page.waitForSelector(`${gc} > .cp`)
  await page.hover(`${gc} > .cp.t-person`)
  const gs = await state(`${gc} > .cp.t-person`)
  ok(gs.shown && gs.inside, 'gallery: hovering a card line shows its copy button inside the card', gs)
  eq('gallery: copies the value', await copyAt(`${gc} > .cp.t-person`), want['c-dm-who'])

  // ---- 타임라인의 표 부분 ----
  await page.click('.db-tab[data-view="v-dm-tl"]')
  const tlc = (pid) => `.tl-row[data-row="${ROW}"] .tl-c[data-prop="${pid}"]`
  await page.waitForSelector(tlc('title'))
  await page.hover(tlc('title'))
  const tls = await state(tlc('title'))
  ok(tls.shown && tls.inside, 'timeline: the title cell shows a copy button', tls)
  eq('timeline: copies the title', await copyAt(tlc('title')), t1.title)
  const tlPid = await page.evaluate((r) => { const c = document.querySelector(`.tl-row[data-row="${r}"] .tl-c.t-select`); return c && c.dataset.prop }, ROW)
  if (tlPid) eq('timeline: copies a property cell', await copyAt(tlc(tlPid)), opt(tlPid, t1.props[tlPid]))

  // ---- 행 페이지의 속성 줄 ----
  await page.evaluate((id) => { location.hash = '#p/' + id }, ROW)
  const line = (pid) => `.db-props .db-prop[data-pid="${pid}"]`
  await page.waitForSelector(`${line('c-dm-link')} > .v`)
  await away()
  ok(!(await state(`${line('c-dm-link')} > .v`)).shown, 'row page: hidden until the property line is hovered')
  await page.hover(`${line('c-dm-link')} > .k`)
  const rp = await page.evaluate((s) => {
    const l = document.querySelector(s), b = l.querySelector(':scope>.v>.db-copy'), cs = getComputedStyle(b), r = b.getBoundingClientRect(), lr = l.getBoundingClientRect()
    return { shown: cs.display !== 'none', right: Math.round(lr.right - r.right), inside: r.top >= lr.top && r.bottom <= lr.bottom }
  }, line('c-dm-link'))
  ok(rp.shown && rp.inside && rp.right <= 10, 'row page: hovering anywhere on the line shows the copy button at its right end', rp)
  eq('row page: copies the value', await copyAt(`${line('c-dm-link')} > .v`, line('c-dm-link')), 'https://www.figma.com/')
  eq('row page: copies a person value', await copyAt(`${line('c-dm-who')} > .v`, line('c-dm-who')), want['c-dm-who'])
  const emptyLine = await state(`${line('c-dm-mail')} > .v`)
  ok(emptyLine.missing || emptyLine.has === false, 'row page: no copy button on an empty property', emptyLine)
  await page.evaluate(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
  await page.waitForSelector(`${line('c-dm-link')} > .v > .db-copy`, { state: 'attached' })
  eq('row page (edit): copy works', await copyAt(`${line('c-dm-link')} > .v`, line('c-dm-link')), 'https://www.figma.com/')
  ok(!(await opened()).input, 'row page (edit): clicking copy does not open the value editor')

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 6))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
