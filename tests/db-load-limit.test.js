// 이슈 #21 데이터베이스 처음 불러오기(노션의 Load limit) — 2026-12-19 노션 실측과 같게:
// 페이지 안에 넣은 데이터베이스(인라인 · 링크된 보기)만 처음에 limit개 그리고 "↓ 더 불러오기 ···"로 limit개씩 더. 전체 페이지는 모두.
// 기본값은 표 · 목록 · 갤러리 · 타임라인 50, 보드 25(열마다), 피드 10. 고르는 곳: 레이아웃의 "처음 불러오기"(10 · 25 · 50 · 100), ··· 메뉴 "처음 불러오기에서 보기".
// 그룹마다 따로, 개수 · 계산은 모든 행, 검색어를 바꾸면 처음으로, 새로 만든 · 복제한 행은 불러온 행 뒤에 보임,
// 붙여넣기는 가려진 행을 불러와서 채움, 하위 항목은 맨 위 행으로 셈
const { ok, boot } = require('./lib/db-full-env')
const ST = [{ id: 'o1', name: '할 일', color: 'default', group: 'todo' }, { id: 'o2', name: '진행', color: 'blue', group: 'doing' }]
const pad = (n) => String(n).padStart(2, '0')
const rows = Array.from({ length: 60 }, (_, i) => {
  const n = i + 1
  return { id: 'r' + pad(n), title: 'T' + n, icon: '', parent: 'D', blocks: [{ id: 'bb' + n, type: 'p', html: 'body ' + n }], props: { st: n <= 50 ? 'o1' : 'o2', num: n } }
})
// 하위 항목이 있는 DB: s01의 하위 항목 s02 · s03(펼침)
const subs = Array.from({ length: 15 }, (_, i) => {
  const n = i + 1, props = n === 1 ? { cp: ['s02', 's03'] } : n <= 3 ? { pp: ['s01'] } : {}
  return { id: 's' + pad(n), title: 'S' + n, icon: '', parent: 'SD', blocks: [], props }
})
const V = (id, type, extra = {}) => ({ id, name: id, type, ...extra })
const DOC = {
  format: 'offidia/notes', version: 1, docId: 'loadlimit', title: 'T', home: 'H',
  pages: [
    { id: 'H', title: 'Host', icon: '', parent: null, blocks: [{ id: 'b1', type: 'p', html: 'hello' }, { id: 'b2', type: 'database', db: 'D' }, { id: 'b3', type: 'database', db: 'SD' }] },
    { id: 'D', title: 'Tasks', icon: '', parent: 'H', blocks: [], db: {
      props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'st', name: '상태', type: 'status', options: ST }, { id: 'num', name: '점수', type: 'number' }, { id: 'tx', name: '메모', type: 'text' }, { id: 'dt', name: '날짜', type: 'date' }],
      views: [V('v1', 'table'), V('v2', 'table', { limit: 10, group: 'st' }), V('v3', 'board', { group: 'st' }), V('v4', 'gallery', { limit: 10 }), V('v5', 'list', { limit: 25 }),
        V('v6', 'feed'), V('v7', 'table', { limit: 10, calc: { num: 'sum' } }), V('v8', 'table', { limit: 7 }), V('v9', 'timeline', { limit: 10, date: 'dt' })] } },
    ...rows,
    { id: 'SD', title: 'Subs', icon: '', parent: 'H', blocks: [], db: {
      subitems: { parent: 'pp', children: 'cp' },
      props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'pp', name: '상위 항목', type: 'relation', db: 'SD', pair: 'cp' }, { id: 'cp', name: '하위 항목', type: 'relation', db: 'SD', pair: 'pp' }],
      views: [V('sv1', 'table', { limit: 10, subOpen: ['s01'] })] } },
    ...subs,
  ],
}
;(async () => {
  const t = await boot({ w: 1300, h: 1000 })
  const { page, E, J, w8 } = t
  const DB = '.db[data-db="D"]'
  const n = (sel) => J(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const TR = `${DB} .db-body .db-tr[data-row]`
  const more = (scope = DB) => page.locator(`${scope} .db-load-more`).first()
  const tab = async (id) => { await page.click(`${DB} .db-tab[data-view="${id}"]`); await w8(200) }
  const view = (id) => J(`dbPageOf('D').db.views.find((v) => v.id === ${JSON.stringify(id)})`)
  const val = (r, p) => J(`(() => { const d = dbPageOf('D'), row = pageById(${JSON.stringify(r)}); return propVal(row, propById(d, ${JSON.stringify(p)})) ?? null })()`)
  const paste = (text) => E(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })()`)
  const cell = (r, p) => `${DB} .db-tr[data-row="${r}"] .db-td[data-prop="${p}"]`
  const fresh = async () => { await E(`DB_LOAD.clear()`); await E(`refreshDb('D', true)`); await w8(150) }
  const layout = async () => { await page.click(`${DB} .db-tools .db-more`); await w8(200); await page.click('.vsetting[data-setting="layout"]'); await w8(200) }
  const limitRow = () => page.locator('.vpop label.row', { hasText: '처음 불러오기' })

  await t.load(DOC, '#p/H')
  // ---- 문서 정리: 고른 값은 10 · 25 · 50 · 100만 ----
  ok((await view('v8')).limit == null, 'an unsupported limit (7) is dropped when the doc loads')
  ok((await view('v2')).limit === 10, 'limit 10 is kept')

  // ---- 1. 기본값: 표 50 · 보드 25(열마다) · 피드 10 ----
  ok((await n(TR)) === 50 && (await n(`${DB} .db-load-more`)) === 1, 'inline table without a limit: 50 rows (Notion default) + Load more', await n(TR))
  ok(/더 불러오기/.test(await J(`document.querySelector('${DB} .db-load-more').textContent`)), 'button reads 더 불러오기')
  ok((await n(`${DB} .db-load-row .db-load-pick`)) === 1, 'edit mode: a ··· button sits next to Load more')
  ok(/60/.test(await J(`document.querySelector('${DB} .db-count')?.textContent || ''`)), 'count still shows all 60 rows')
  await more().click(); await w8(200)
  ok((await n(TR)) === 60 && (await n(`${DB} .db-load-more`)) === 0, 'Load more → +50 → all 60, button gone', await n(TR))
  await tab('v3')
  const c1 = () => n(`${DB} .db-col[data-col="o1"] .db-card`), c2 = () => n(`${DB} .db-col[data-col="o2"] .db-card`)
  ok((await c1()) === 25 && (await c2()) === 10, 'board default: 25 cards per column', [await c1(), await c2()])
  ok((await n(`${DB} .db-col[data-col="o1"] .db-load-more`)) === 1 && (await n(`${DB} .db-col[data-col="o2"] .db-load-more`)) === 0, 'board: button only in the long column')
  ok(/50/.test(await J(`document.querySelector('${DB} .db-col[data-col="o1"] .cnt')?.textContent || ''`)), 'board column header still counts all 50')
  await more(`${DB} .db-col[data-col="o1"]`).click(); await w8(200)
  ok((await c1()) === 50, 'board: Load more in the column → +25', await c1())
  await tab('v6')
  ok((await n(`${DB} .db-fcard[data-row]`)) === 10 && (await n(`${DB} .db-load-more`)) === 1, 'feed default: 10', await n(`${DB} .db-fcard[data-row]`))

  // ---- 2. 전체 페이지는 모두(노션처럼) ----
  await page.evaluate(() => { location.hash = '#p/D' }); await w8(300)
  await tab('v7')
  ok((await n(TR)) === 60 && (await n(`${DB} .db-load-more`)) === 0, 'full-page database draws every row even with limit 10', await n(TR))
  await layout()
  ok((await limitRow().count()) === 0, 'full-page layout settings have no 처음 불러오기 (as in Notion)')
  await page.keyboard.press('Escape'); await w8(150)
  await page.evaluate(() => { location.hash = '#p/H' }); await w8(300)

  // ---- 3. 표: 고른 10개, 계산은 모든 행 ----
  await tab('v7')
  ok((await n(TR)) === 10, 'table limit 10: only 10 rows are drawn', await n(TR))
  const calc = await J(`Array.from(document.querySelectorAll('${DB} .db-tf')).map((c) => c.textContent).join('|')`)
  ok(/1,?830/.test(calc), 'calc row sums all 60 rows (1830), not just the loaded ones', calc)
  const order = await J(`Array.from(document.querySelectorAll(${JSON.stringify(TR)})).map((tr) => tr.dataset.row).join()`)
  ok(order === rows.slice(0, 10).map((r) => r.id).join(), 'the first 10 rows in view order', order)
  await more().click(); await w8(200)
  ok((await n(TR)) === 20, 'Load more → 20 rows', await n(TR))

  // ---- 4. 검색어를 바꾸면 처음 개수로 ----
  await page.click(`${DB} .db-sbox`); await w8(100)
  await page.fill(`${DB} .db-search`, 'T'); await w8(250)
  ok((await n(TR)) === 10, 'typing a search resets to the limit', await n(TR))
  await page.fill(`${DB} .db-search`, 'T2'); await w8(250)
  ok((await n(TR)) === 10 && (await n(`${DB} .db-load-more`)) === 1, 'search T2 matches 11 rows → 10 + button', [await n(TR)])
  await page.locator(`${DB} .db-search`).press('Escape'); await w8(250)
  ok((await n(TR)) === 10, 'clearing the search keeps the limit', await n(TR))

  // ---- 5. 키보드: 단추에서 Enter → 다음 "더 불러오기"에 초점 ----
  await more().focus(); await page.keyboard.press('Enter'); await w8(250)
  ok((await n(TR)) === 20 && (await J(`document.activeElement?.classList.contains('db-load-more')`)), 'Enter on the button loads more and keeps focus on the new button', [await n(TR), await J(`document.activeElement?.className`)])

  // ---- 6. ··· 메뉴: 처음 불러오기에서 보기 ----
  await fresh()
  await page.click(`${DB} .db-load-pick`); await w8(200)
  ok(/처음 불러오기에서 보기/.test(await J(`document.querySelector('.menu .sec')?.textContent || ''`)), '··· opens "처음 불러오기에서 보기"')
  const items = await J(`Array.from(document.querySelectorAll('.menu .item .lb')).map((x) => x.textContent).join('|')`)
  ok(items === '10 페이지|25 페이지|50 페이지|100 페이지', 'menu: 10 · 25 · 50 · 100 페이지', items)
  ok((await J(`document.querySelector('.menu .item[aria-checked="true"] .lb')?.textContent`)) === '10 페이지', 'the current limit is checked')
  await page.locator('.menu .item', { hasText: '25 페이지' }).click(); await w8(250)
  ok((await view('v7')).limit === 25 && (await n(TR)) === 25, 'choosing 25 페이지 saves view.limit = 25 and redraws', [(await view('v7')).limit, await n(TR)])

  // ---- 7. 보기 설정 › 레이아웃 › 처음 불러오기 ----
  await layout()
  const sel = limitRow().locator('select')
  ok((await sel.count()) === 1 && (await sel.inputValue()) === '25', 'inline layout has 처음 불러오기 showing the current value')
  ok((await sel.locator('option').allTextContents()).join('|') === '10|25|50|100', 'options: 10 · 25 · 50 · 100 (no unlimited, as in Notion)', await sel.locator('option').allTextContents())
  await sel.selectOption('10'); await w8(250)
  ok((await view('v7')).limit === 10 && (await n(TR)) === 10, 'choosing 10 saves view.limit = 10', [(await view('v7')).limit, await n(TR)])
  await page.keyboard.press('Escape'); await w8(150)
  await tab('v1') // 고르지 않은 보기는 레이아웃의 기본값이 골라져 보인다
  await layout()
  ok((await limitRow().locator('select').inputValue()) === '50', 'unset table shows the default 50')
  await page.keyboard.press('Escape'); await w8(150)
  // 캘린더처럼 행을 나열하지 않는 보기에는 없다
  await E(`commit(() => { const v = viewOf('D', 'v8'); v.type = 'calendar'; v.date = 'dt' })`); await w8(150)
  await tab('v8')
  await layout()
  ok((await limitRow().count()) === 0, 'calendar layout has no 처음 불러오기')
  await page.keyboard.press('Escape'); await w8(150)

  // ---- 8. 붙여넣기: 가려진 행을 불러와서 차례대로 채운다 ----
  await tab('v7'); await fresh()
  ok((await n(TR)) === 10, 'reset to 10 rows')
  await page.click(cell('r08', 'tx')); await w8(80); await page.keyboard.press('Escape'); await w8(80)
  await paste('a\nb\nc\nd\ne\n'); await w8(300)
  ok(JSON.stringify([await val('r08', 'tx'), await val('r09', 'tx'), await val('r10', 'tx'), await val('r11', 'tx'), await val('r12', 'tx')]) === '["a","b","c","d","e"]',
    'paste of 5 lines from row 8 fills rows 8–12 (hidden rows are loaded first)', [await val('r11', 'tx'), await val('r12', 'tx')])
  ok((await n(TR)) >= 12, 'pasted rows are now drawn', await n(TR))
  await page.keyboard.press('Escape'); await w8(80)

  // ---- 9. 그룹마다 따로 ----
  await tab('v2')
  const g1 = () => n(`${DB} .db-grp[data-g="o1"] .db-tr[data-row]`), g2 = () => n(`${DB} .db-grp[data-g="o2"] .db-tr[data-row]`)
  ok((await g1()) === 10 && (await g2()) === 10, 'grouped table: each group shows 10', [await g1(), await g2()])
  ok((await n(`${DB} .db-grp[data-g="o1"] .db-load-more`)) === 1 && (await n(`${DB} .db-grp[data-g="o2"] .db-load-more`)) === 0, 'grouped table: button only in the group with more')
  ok(/50/.test(await J(`document.querySelector('${DB} .db-grp[data-g="o1"] .cnt')?.textContent || ''`)), 'group header still counts all 50')
  // 그룹 안에서 붙여넣기: 다음 그룹(r51…)으로 건너뛰지 않는다
  await page.click(cell('r09', 'tx')); await w8(80); await page.keyboard.press('Escape'); await w8(80)
  await paste('x\ny\nz'); await w8(300)
  ok(JSON.stringify([await val('r09', 'tx'), await val('r10', 'tx'), await val('r11', 'tx'), await val('r51', 'tx')]) === '["x","y","z",null]',
    'grouped paste continues into the hidden rows of the same group, not the next group', [await val('r11', 'tx'), await val('r51', 'tx')])
  await page.keyboard.press('Escape'); await w8(80)
  const before = await g1()
  ok(before === 13, 'the paste loaded 3 more rows into that group', before)
  await more(`${DB} .db-grp[data-g="o1"]`).click(); await w8(200)
  ok((await g1()) === before + 10 && (await g2()) === 10, 'Load more in one group leaves the other group alone', [await g1(), await g2()])

  // ---- 10. 갤러리 · 목록 · 타임라인 ----
  await tab('v4')
  ok((await n(`${DB} .db-gcard[data-row]`)) === 10, 'gallery: 10 cards', await n(`${DB} .db-gcard[data-row]`))
  ok(await J(`document.querySelector('${DB} .db-body.db-gallery').lastElementChild.classList.contains('db-load-row')`), 'gallery: the Load more line is last in the grid (after the new card)')
  await tab('v5')
  ok((await n(`${DB} .db-li[data-row]`)) === 25 && (await n(`${DB} .db-load-more`)) === 1, 'list: limit 25', await n(`${DB} .db-li[data-row]`))
  await tab('v9')
  ok((await n(`${DB} .tl-row[data-row]`)) === 10 && (await n(`${DB} .tl-row.tl-more .db-load-more`)) === 1, 'timeline: 10 rows + a Load more row', await n(`${DB} .tl-row[data-row]`))
  ok(/60/.test(await J(`document.querySelector('${DB} .db-count')?.textContent || ''`)), 'timeline count still shows all rows')
  await more().click(); await w8(250)
  ok((await n(`${DB} .tl-row[data-row]`)) === 20, 'timeline: Load more → 20', await n(`${DB} .tl-row[data-row]`))

  // ---- 11. 새로 만든 행 · 복제한 행은 불러온 행 바로 뒤에 보인다(노션처럼) ----
  await tab('v7'); await fresh()
  ok((await n(TR)) === 10, 'back to 10 rows')
  await page.click(`${DB} .db-table > .db-add-row`); await w8(300)
  const made = await J(`dbRows(dbPageOf('D')).at(-1).id`)
  ok(made && !/^r\d\d$/.test(made) && (await n(`${DB} .db-tr[data-row="${made}"]`)) === 1, 'a new row at the end is drawn even past the limit', made)
  ok((await J(`Array.from(document.querySelectorAll(${JSON.stringify(TR)})).at(-1).dataset.row`)) === made, 'it sits right after the loaded rows, before Load more')
  ok((await J(`document.querySelector('.db-cell-input')?.closest('.db-tr')?.dataset.row || null`)) === made && !(await J(`document.querySelector('.peek')`)), 'its title cell is edited in place (no page opened)')
  await page.keyboard.press('Escape'); await w8(150)
  await E(`duplicateRow('r10')`); await w8(250)
  const copy = await J(`(() => { const i = S.doc.pages.findIndex((p) => p.id === 'r10'); return S.doc.pages[i + 1].id })()`)
  ok(copy !== 'r11' && (await n(`${DB} .db-tr[data-row="${copy}"]`)) === 1, 'a duplicate of the last loaded row is drawn', copy)

  // ---- 12. 하위 항목: 맨 위 행 10개(펼친 하위 항목은 그 행과 함께) ----
  const SDB = '.db[data-db="SD"]'
  const subOrder = await J(`Array.from(document.querySelectorAll('${SDB} .db-body .db-tr[data-row]')).map((tr) => tr.dataset.row).join()`)
  ok(subOrder === 's01,s02,s03,s04,s05,s06,s07,s08,s09,s10,s11,s12', 'nested sub-items: 10 top-level rows, children come along', subOrder)
  ok((await n(`${SDB} .db-load-more`)) === 1, 'nested sub-items: button for the rest')

  // ---- 13. 보기 모드: 더 불러오기는 있고 ···는 없다 ----
  await page.evaluate(() => window.offidia.setMode('view')); await w8(200)
  ok((await n(`${DB} .db-load-more`)) === 1 && (await n(`${DB} .db-load-pick`)) === 0, 'view mode: Load more without ···', [await n(`${DB} .db-load-more`), await n(`${DB} .db-load-pick`)])

  await t.done()
})().catch((e) => { console.log('FAIL crashed :: ' + (e && e.stack || e)); process.exit(1) })
