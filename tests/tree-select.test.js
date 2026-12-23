// 이슈 #39: 사이드바에서 페이지 여러 개 고르기(Ctrl/⌘+클릭 · Shift+클릭) → 한꺼번에 삭제 · 옮기기 · 즐겨찾기.
// 부모와 함께 고른 하위 페이지는 부모를 따라가고, 보이지 않게 된 줄은 고르기에서 빠진다. 작업마다 실행 취소 한 번.
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const app = (src) => page.evaluate((s) => window.__ev(s), src)
  const row = (id) => `.tree .tnode[data-id="${id}"]`
  const click = (id, ...modifiers) => page.click(row(id) + ' > .tt', { modifiers })
  const sel = () => page.evaluate(() => [...document.querySelectorAll('.tree .tnode.sel')].map((n) => n.dataset.id))
  const cur = () => app('S.pageId')
  const has = (...ids) => app(`${JSON.stringify(ids)}.map((id) => !!pageById(id))`)
  const parents = (...ids) => app(`${JSON.stringify(ids)}.map((id) => pageById(id).parent)`)
  const menuText = () => page.evaluate(() => [...document.querySelectorAll('.menu > *')].map((n) => (n.querySelector('.lb')?.firstChild || n).textContent))
  const ctx = (id) => page.click(row(id) + ' > .tt', { button: 'right' })
  const pick = (label) => page.click(`.menu .item:has-text("${label}")`)
  const reset = async () => { await app(`(() => {
    treeSelClear()
    commit(() => {
      S.doc.pages = []; delete S.doc.trash
      const mk = (id, parent) => { const p = newPage(id.toUpperCase()); p.id = id; p.parent = parent || null; S.doc.pages.push(p) }
      mk('home'); mk('a'); mk('a1', 'a'); mk('a2', 'a'); mk('b'); mk('c'); mk('d'); mk('e')
      S.doc.home = 'home'
    }, { render: false })
    S.expanded.clear(); S.expanded.add('a'); go('home')
  })()`); await page.waitForTimeout(350) }

  // ---- 고르기 ----
  await reset()
  await click('b', 'Control'); await click('d', 'Control')
  eq('Ctrl+클릭: 하나씩 더한다', await sel(), ['b', 'd'])
  eq('Ctrl+클릭: 페이지를 열지 않는다', await cur(), 'home')
  await click('b', 'Control')
  eq('Ctrl+클릭: 다시 누르면 뺀다', await sel(), ['d'])
  await page.keyboard.press('Escape')
  eq('Esc: 푼다', await sel(), [])
  await click('a', 'Shift')
  eq('Shift+클릭: 기준이 없으면 지금 페이지부터', await sel(), ['home', 'a'])
  await page.keyboard.press('Escape')
  await click('b', 'Control'); await click('e', 'Shift')
  eq('Shift+클릭: 범위', await sel(), ['b', 'c', 'd', 'e'])
  await click('c', 'Shift')
  eq('Shift+클릭: 다시 누르면 범위가 바뀐다', await sel(), ['b', 'c'])
  await click('a1', 'Shift')
  eq('Shift+클릭: 위쪽으로', await sel(), ['a1', 'a2', 'b'])
  await click('e', 'Meta')
  eq('⌘+클릭도 같다', await sel(), ['a1', 'a2', 'b', 'e'])
  await page.click(row('a') + ' > .tw'); await page.waitForTimeout(400)
  await page.click(row('a') + ' > .tw'); await page.waitForTimeout(400)
  eq('접으면 보이지 않는 줄은 고르기에서 빠진다', await sel(), ['b', 'e'])
  await click('c')
  eq('보통 클릭: 풀고 페이지를 연다', [await sel(), await cur()], [[], 'c'])
  await click('b', 'Control'); await click('d', 'Control')
  await page.click('.page-title')
  eq('본문을 누르면 푼다', await sel(), [])

  // ---- 메뉴 ----
  await click('b', 'Control'); await click('d', 'Control')
  await ctx('d')
  eq('고른 줄 오른쪽 클릭: 여러 페이지 메뉴', await menuText(), ['페이지 2개', '옮기기', '즐겨찾기에 추가', '선택 해제', '삭제'])
  await page.keyboard.press('Escape')
  eq('Esc: 메뉴부터 닫는다', [await sel(), await page.locator('.menu').count()], [['b', 'd'], 0])
  await page.hover(row('b')); await page.click(row('b') + ' .ta button:last-child')
  ok((await menuText())[0] === '페이지 2개', '⋯ 단추도 여러 페이지 메뉴')
  await page.keyboard.press('Escape')
  await ctx('e')
  ok((await menuText()).includes('이름 바꾸기') && !(await sel()).length, '고르지 않은 줄: 고르기를 풀고 그 페이지의 메뉴')
  await page.keyboard.press('Escape')

  // ---- 삭제 ----
  await reset()
  await click('a1'); await page.waitForTimeout(350)
  await click('a', 'Control'); await click('a1', 'Control'); await click('c', 'Control')
  const u0 = await app('S.undo.length')
  await ctx('c'); await pick('삭제')
  eq('삭제: 고른 페이지와 하위가 없어진다', await has('a', 'a1', 'a2', 'c', 'b'), [false, false, false, false, true])
  eq('삭제: 휴지통 항목은 부모마다 하나, 실행 취소 한 번', [await app('trashOf().map((t) => [t.root, t.pages.length])'), await app('S.undo.length') - u0], [[['c', 1], ['a', 3]], 1])
  eq('삭제: 보던 페이지가 지워지면 시작 페이지로', [await cur(), await sel()], ['home', []])
  const toastText = await page.evaluate(() => document.querySelector('.toast')?.textContent || '')
  ok(/페이지 2개.*휴지통/.test(toastText), '삭제: 알림', toastText)
  await page.click('.toast button')
  eq('삭제: 되돌리기로 원래 자리에', [await app("S.doc.pages.filter((p) => !p.parent).map((p) => p.id)"), await parents('a1', 'a2')], [['home', 'a', 'b', 'c', 'd', 'e'], ['a', 'a']])

  await reset()
  await click('a1'); await page.waitForTimeout(350)
  await click('a1', 'Control'); await click('a2', 'Control'); await ctx('a1'); await pick('삭제')
  eq('삭제: 남아 있는 부모로 간다', await cur(), 'a')

  await reset()
  await app("commit(() => { pageById('b').locked = true })")
  await click('b', 'Control'); await click('c', 'Control'); await ctx('b'); await pick('삭제')
  await page.waitForSelector('.modal')
  await page.click('.modal .acts button:has-text("취소")')
  eq('잠긴 페이지: 취소하면 그대로', await has('b', 'c'), [true, true])
  await ctx('b'); await pick('삭제'); await page.click('.modal .acts button:has-text("휴지통으로")')
  await page.waitForFunction(() => !document.querySelector('.modal'))
  eq('잠긴 페이지: 한 번 묻고 모두 삭제', await has('b', 'c'), [false, false])

  await reset()
  await click('home', 'Control'); await click('e', 'Shift'); await ctx('e'); await pick('삭제')
  eq('모두 삭제: 새 페이지 하나가 남고 그리로 간다', await app('[S.doc.pages.length, S.pageId === S.doc.pages[0].id, S.doc.home === S.doc.pages[0].id]'), [1, true, true])

  // ---- 옮기기 ----
  await reset()
  await click('a', 'Control'); await click('a1', 'Control'); await click('d', 'Control')
  await ctx('d'); await pick('옮기기')
  await page.waitForSelector('.mv-list')
  const dests = await page.evaluate(() => [...document.querySelectorAll('.mv-list .mv-t')].map((n) => n.textContent))
  eq('옮길 곳: 고른 페이지와 그 아래 · 모두 이미 있는 최상위는 뺀다', dests, ['HOME', 'B', 'C', 'E'])
  const u1 = await app('S.undo.length')
  await page.click('.mv-list .oi:has-text("B")')
  eq('옮기기: 부모와 함께 고른 하위 페이지는 계층을 지킨다', await parents('a', 'a1', 'd'), ['b', 'a', 'b'])
  eq('옮기기: 차례를 지키고 실행 취소 한 번', [await app("childPages('b').map((p) => p.id)"), await app('S.undo.length') - u1], [['a', 'd'], 1])
  await app('undo()')
  eq('옮기기: 실행 취소', await parents('a', 'a1', 'd'), [null, 'a', null])

  // ---- 즐겨찾기 ----
  await reset()
  await click('b', 'Control'); await click('d', 'Control'); await ctx('b'); await pick('즐겨찾기에 추가')
  eq('즐겨찾기에 추가', await app('favPages().map((p) => p.id)'), ['b', 'd'])
  await ctx('b'); await pick('즐겨찾기에서 제거')
  eq('즐겨찾기에서 제거', await app('favPages().length'), 0)

  // ---- 보기 모드 ----
  await app('toggleEditMode()'); await page.waitForFunction(() => window.__ev('S.mode') !== 'edit')
  eq('보기 모드로 바꾸면 풀린다', await sel(), [])
  eq('오류 없음', errs || [], [])
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL 예외 ' + (e && e.stack || e)); process.exit(1) })
