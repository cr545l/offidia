// 이슈 #21 데이터베이스 불러오기 제한(노션의 Load limit): view.limit개까지만 그리고 "더 불러오기"로 limit개씩 더.
// 표 · 그룹마다 · 보드 열마다 · 갤러리 · 목록 · 피드, 보기 설정 › 레이아웃의 고르기, 개수 · 계산은 모든 행,
// 검색어를 바꾸면 처음으로, 새로 만든 · 복제한 행은 제한 밖이어도 보임, 붙여넣기는 가려진 행을 불러와서 채움, 하위 항목은 맨 위 행으로 셈
const { ok, boot } = require('./lib/db-full-env')
const ST = [{ id: 'o1', name: '할 일', color: 'default', group: 'todo' }, { id: 'o2', name: '진행', color: 'blue', group: 'doing' }]
const pad = (n) => String(n).padStart(2, '0')
const rows = Array.from({ length: 30 }, (_, i) => {
  const n = i + 1
  return { id: 'r' + pad(n), title: 'T' + n, icon: '', parent: 'D', blocks: [{ id: 'bb' + n, type: 'p', html: 'body ' + n }], props: { st: n <= 25 ? 'o1' : 'o2', num: n } }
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
    { id: 'H', title: 'Host', icon: '', parent: null, blocks: [{ id: 'b1', type: 'p', html: 'hello' }] },
    { id: 'D', title: 'Tasks', icon: '', parent: 'H', blocks: [], db: {
      props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'st', name: '상태', type: 'status', options: ST }, { id: 'num', name: '점수', type: 'number' }, { id: 'tx', name: '메모', type: 'text' }],
      views: [V('v1', 'table', { limit: 10, calc: { num: 'sum' } }), V('v2', 'table', { limit: 10, group: 'st' }), V('v3', 'board', { limit: 10, group: 'st' }),
        V('v4', 'gallery', { limit: 10 }), V('v5', 'list', { limit: 25 }), V('v6', 'feed', { limit: 10 }), V('v7', 'table'), V('v8', 'table', { limit: 7 })] } },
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
  const n = (sel) => J(`document.querySelectorAll(${JSON.stringify(sel)}).length`)
  const TR = '.db-body .db-tr[data-row]'
  const more = (scope = '') => page.locator(`${scope} .db-load-more`.trim()).first()
  const tab = async (id) => { await page.click(`.db-tab[data-view="${id}"]`); await w8(200) }
  const val = (r, p) => J(`(() => { const d = dbPageOf('D'), row = pageById(${JSON.stringify(r)}); return propVal(row, propById(d, ${JSON.stringify(p)})) ?? null })()`)
  const paste = (text) => E(`(() => { const dt = new DataTransfer(); dt.setData('text/plain', ${JSON.stringify(text)}); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) })()`)
  const cell = (r, p) => `.db-tr[data-row="${r}"] .db-td[data-prop="${p}"]`

  await t.load(DOC, '#p/D')
  // ---- 문서 정리: 제한은 10 · 25 · 50 · 100만 ----
  ok((await J(`dbPageOf('D').db.views.find((v) => v.id === 'v8').limit`)) === null, 'an unsupported limit (7) is dropped when the doc loads')
  ok((await J(`dbPageOf('D').db.views.find((v) => v.id === 'v1').limit`)) === 10, 'limit 10 is kept')

  // ---- 1. 표: 10개 + "더 불러오기", 계산은 모든 행 ----
  ok((await n(TR)) === 10, 'table: only 10 rows are drawn', await n(TR))
  ok((await n('.db-load-more')) === 1, 'table: one "Load more" button')
  ok(/더 불러오기/.test(await J(`document.querySelector('.db-load-more').textContent`)), 'button reads 더 불러오기')
  const calc = await J(`Array.from(document.querySelectorAll('.db-tf')).map((c) => c.textContent).join('|')`)
  ok(/465/.test(calc), 'calc row sums all 30 rows (465), not just the loaded ones', calc)
  const order = await J(`Array.from(document.querySelectorAll(${JSON.stringify(TR)})).map((tr) => tr.dataset.row).join()`)
  ok(order === rows.slice(0, 10).map((r) => r.id).join(), 'the first 10 rows in view order', order)
  await more().click(); await w8(200)
  ok((await n(TR)) === 20, 'Load more → 20 rows', await n(TR))
  await more().click(); await w8(200)
  ok((await n(TR)) === 30 && (await n('.db-load-more')) === 0, 'Load more again → all 30, button gone', [await n(TR), await n('.db-load-more')])

  // ---- 2. 검색어를 바꾸면 처음 개수로 ----
  await page.click('.db-sbox'); await w8(100)
  await page.fill('.db-search', 'T'); await w8(250)
  ok((await n(TR)) === 10, 'typing a search resets to the limit', await n(TR))
  await page.fill('.db-search', 'T2'); await w8(250)
  ok((await n(TR)) === 10 && (await n('.db-load-more')) === 1, 'search T2 matches 11 rows → 10 + button', [await n(TR)])
  await page.locator('.db-search').press('Escape'); await w8(250)
  ok((await n(TR)) === 10, 'clearing the search keeps the limit', await n(TR))

  // ---- 3. 키보드: 단추에서 Enter → 다음 "더 불러오기"에 초점 ----
  await more().focus(); await page.keyboard.press('Enter'); await w8(250)
  ok((await n(TR)) === 20 && (await J(`document.activeElement?.classList.contains('db-load-more')`)), 'Enter on the button loads more and keeps focus on the new button', [await n(TR), await J(`document.activeElement?.className`)])

  // ---- 4. 붙여넣기: 가려진 행을 불러와서 차례대로 채운다 ----
  await E(`DB_LOAD.clear()`); await E(`refreshDb('D', true)`); await w8(150)
  ok((await n(TR)) === 10, 'reset to 10 rows')
  await page.click(cell('r08', 'tx')); await w8(80); await page.keyboard.press('Escape'); await w8(80)
  await paste('a\nb\nc\nd\ne\n'); await w8(300)
  ok(JSON.stringify([await val('r08', 'tx'), await val('r09', 'tx'), await val('r10', 'tx'), await val('r11', 'tx'), await val('r12', 'tx')]) === '["a","b","c","d","e"]',
    'paste of 5 lines from row 8 fills rows 8–12 (hidden rows are loaded first)', [await val('r11', 'tx'), await val('r12', 'tx')])
  ok((await n(TR)) >= 12, 'pasted rows are now drawn', await n(TR))
  await page.keyboard.press('Escape'); await w8(80)

  // ---- 5. 그룹마다 따로 ----
  await tab('v2')
  ok((await n('.db-grp[data-g="o1"] .db-tr[data-row]')) === 10 && (await n('.db-grp[data-g="o2"] .db-tr[data-row]')) === 5, 'grouped table: group of 25 shows 10, group of 5 shows 5',
    [await n('.db-grp[data-g="o1"] .db-tr[data-row]'), await n('.db-grp[data-g="o2"] .db-tr[data-row]')])
  ok((await n('.db-grp[data-g="o1"] .db-load-more')) === 1 && (await n('.db-grp[data-g="o2"] .db-load-more')) === 0, 'grouped table: button only in the big group')
  ok(/25/.test(await J(`document.querySelector('.db-grp[data-g="o1"] .cnt')?.textContent || ''`)), 'group header still counts all 25', await J(`document.querySelector('.db-grp[data-g="o1"] .cnt')?.textContent`))
  // 그룹 안에서 붙여넣기: 다음 그룹(r26…)으로 건너뛰지 않는다
  await page.click(cell('r09', 'tx')); await w8(80); await page.keyboard.press('Escape'); await w8(80)
  await paste('x\ny\nz'); await w8(300)
  ok(JSON.stringify([await val('r09', 'tx'), await val('r10', 'tx'), await val('r11', 'tx'), await val('r26', 'tx')]) === '["x","y","z",null]',
    'grouped paste continues into the hidden rows of the same group, not the next group', [await val('r11', 'tx'), await val('r26', 'tx')])
  await page.keyboard.press('Escape'); await w8(80)
  const g1 = await n('.db-grp[data-g="o1"] .db-tr[data-row]')
  ok(g1 === 13, 'the paste loaded 3 more rows into that group', g1)
  await more('.db-grp[data-g="o1"]').click(); await w8(200)
  ok((await n('.db-grp[data-g="o1"] .db-tr[data-row]')) === g1 + 10 && (await n('.db-grp[data-g="o2"] .db-tr[data-row]')) === 5, 'Load more in one group leaves the other group alone',
    [await n('.db-grp[data-g="o1"] .db-tr[data-row]'), await n('.db-grp[data-g="o2"] .db-tr[data-row]')])

  // ---- 6. 보드: 열마다 ----
  await tab('v3')
  ok((await n('.db-col[data-col="o1"] .db-card')) === 10 && (await n('.db-col[data-col="o2"] .db-card')) === 5, 'board: each column is limited on its own',
    [await n('.db-col[data-col="o1"] .db-card'), await n('.db-col[data-col="o2"] .db-card')])
  ok((await n('.db-col[data-col="o1"] .db-load-more')) === 1 && (await n('.db-col[data-col="o2"] .db-load-more')) === 0, 'board: button only in the long column')
  ok(/25/.test(await J(`document.querySelector('.db-col[data-col="o1"] .cnt')?.textContent || ''`)), 'board column header still counts all 25')
  await more('.db-col[data-col="o1"]').click(); await w8(200)
  ok((await n('.db-col[data-col="o1"] .db-card')) === 20, 'board: Load more in the column → 20 cards')

  // ---- 7. 갤러리 · 목록 · 피드 ----
  await tab('v4')
  ok((await n('.db-gcard[data-row]')) === 10, 'gallery: 10 cards', await n('.db-gcard[data-row]'))
  ok(await J(`document.querySelector('.db-body.db-gallery').lastElementChild.classList.contains('db-load-more')`), 'gallery: the button is the last line of the grid (after the new card)')
  await tab('v5')
  ok((await n('.db-li[data-row]')) === 25 && (await n('.db-load-more')) === 1, 'list: limit 25', await n('.db-li[data-row]'))
  await tab('v6')
  ok((await n('.db-fcard[data-row]')) === 10 && (await n('.db-load-more')) === 1, 'feed: limit 10', await n('.db-fcard[data-row]'))
  await tab('v7')
  ok((await n(TR)) === 30 && (await n('.db-load-more')) === 0, 'no limit: all rows, no button')
  ok(/30/.test(await J(`document.querySelector('.db-count')?.textContent || ''`)), 'count shows all rows')

  // ---- 8. 보기 설정 › 레이아웃 › 불러오기 제한 ----
  await page.click('.db-tools .db-more'); await w8(200)
  await page.click('.vsetting[data-setting="layout"]'); await w8(200)
  const sel = page.locator('.vpop label.row', { hasText: '불러오기 제한' }).locator('select')
  ok((await sel.count()) === 1 && (await sel.inputValue()) === '', 'layout has a Load limit select, "no limit" by default')
  ok((await sel.locator('option').allTextContents()).join('|') === '제한 없음|페이지 10개|페이지 25개|페이지 50개|페이지 100개', 'options: no limit · 10 · 25 · 50 · 100 pages',
    await sel.locator('option').allTextContents())
  await sel.selectOption('25'); await w8(250)
  ok((await J(`dbPageOf('D').db.views.find((v) => v.id === 'v7').limit`)) === 25, 'choosing 25 saves view.limit = 25')
  ok((await n(TR)) === 25 && (await n('.db-load-more')) === 1, 'the view redraws with 25 rows', await n(TR))
  await sel.selectOption(''); await w8(250)
  ok((await J(`dbPageOf('D').db.views.find((v) => v.id === 'v7').limit`)) === null && (await n(TR)) === 30, '"no limit" removes view.limit and shows all rows')
  await page.keyboard.press('Escape'); await w8(150)
  // 캘린더처럼 행을 나열하지 않는 보기에는 없다
  await E(`commit(() => { const v = viewOf('D', 'v8'); v.type = 'calendar' })`); await w8(150)
  await tab('v8')
  await page.click('.db-tools .db-more'); await w8(200)
  await page.click('.vsetting[data-setting="layout"]'); await w8(200)
  ok((await page.locator('.vpop label.row', { hasText: '불러오기 제한' }).count()) === 0, 'calendar layout has no Load limit')
  await page.keyboard.press('Escape'); await w8(150)

  // ---- 9. 새로 만든 행 · 복제한 행은 제한 밖이어도 보인다 ----
  await tab('v1'); await E(`DB_LOAD.clear()`); await E(`refreshDb('D', true)`); await w8(150)
  ok((await n(TR)) === 10, 'back to 10 rows')
  await page.click('.db-table > .db-add-row'); await w8(300)
  const made = await J(`dbRows(dbPageOf('D')).at(-1).id`)
  ok(made && !/^r\d\d$/.test(made) && (await n(`.db-tr[data-row="${made}"]`)) === 1, 'a new row at the end is drawn even past the limit', made)
  ok((await J(`document.querySelector('.db-cell-input')?.closest('.db-tr')?.dataset.row || null`)) === made && !(await J(`document.querySelector('.peek')`)), 'its title cell is edited in place (no page opened)')
  await page.keyboard.press('Escape'); await w8(150)
  await E(`duplicateRow('r10')`); await w8(250)
  const copy = await J(`(() => { const i = S.doc.pages.findIndex((p) => p.id === 'r10'); return S.doc.pages[i + 1].id })()`)
  ok(copy !== 'r11' && (await n(`.db-tr[data-row="${copy}"]`)) === 1, 'a duplicate of the last loaded row is drawn', copy)

  // ---- 10. 하위 항목: 맨 위 행 10개(펼친 하위 항목은 그 행과 함께) ----
  await page.evaluate(() => { location.hash = '#p/SD' }); await w8(300)
  const subOrder = await J(`Array.from(document.querySelectorAll(${JSON.stringify(TR)})).map((tr) => tr.dataset.row).join()`)
  ok(subOrder === 's01,s02,s03,s04,s05,s06,s07,s08,s09,s10,s11,s12', 'nested sub-items: 10 top-level rows, children come along', subOrder)
  ok((await n('.db-load-more')) === 1, 'nested sub-items: button for the rest')

  await t.done()
})().catch((e) => { console.log('FAIL crashed :: ' + (e && e.stack || e)); process.exit(1) })
