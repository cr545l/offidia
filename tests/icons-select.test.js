// 아이콘 · 고르기 칸: 화면 아이콘이 한 벌의 SVG로 그려지고, <select>가 운영체제 목록 대신 앱 메뉴로 펼쳐지는지
const H = require('./lib/harness'), { ok } = H

;(async () => {
  const { browser, page, errs } = await H.open({ hash: '#p/p-help-tasks', edit: true })
  const ev = (fn, arg) => page.evaluate(fn, arg)
  const sleep = (ms) => page.waitForTimeout(ms)
  const doc = () => ev(() => window.offidia.doc())
  const db = 'p-help-tasks'

  // ---- 화면 아이콘: 글리프가 아니라 SVG ----
  ok(await ev(() => [...document.querySelectorAll('.side-btn .si')].every((s) => s.querySelector('svg.icn') && !s.textContent.trim())), '사이드바 단추 아이콘은 SVG')
  ok(await ev(() => [...document.querySelectorAll('.topbar>.tb-btn')].every((b) => b.querySelector('svg.icn') && !b.textContent.trim())), '위 막대 단추는 SVG')
  ok(await ev(() => { const th = [...document.querySelectorAll('.db-th .pi')]; return th.length > 2 && th.every((s) => s.querySelector('svg.icn') && !s.textContent.trim()) }), '표 머리 속성 아이콘은 SVG')
  ok(await ev(() => [...document.querySelectorAll('.db-tab .vi')].every((s) => s.querySelector('svg.icn'))), '보기 탭 아이콘은 SVG')
  ok(await ev(() => { const s = document.querySelector('.tree .tnode .tw svg'); return !!s && s.getBoundingClientRect().width > 0 }), '트리 펼침 화살표는 SVG')

  // ---- 속성 메뉴: 동작 단추 글이 한 세로줄에서 시작한다(아이콘 칸 고정 폭) ----
  await page.click('.db-th[data-prop="c-help-date"]')
  await page.waitForSelector('.dbpop .acts .pb')
  const xs = await ev(() => [...document.querySelectorAll('.dbpop .acts .pb')].map((b) => {
    const r = document.createRange(), t = [...b.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim())
    if (!t) return null
    r.selectNodeContents(t); return Math.round(r.getBoundingClientRect().left)
  }))
  ok(xs.length >= 5 && xs.every((x) => x != null && Math.abs(x - xs[0]) <= 1), '속성 메뉴: 동작 글자의 시작 위치가 같다', xs)
  ok(await ev(() => [...document.querySelectorAll('.dbpop .acts .pb .bi')].every((s) => s.querySelector('svg.icn'))), '속성 메뉴: 아이콘 칸은 SVG')

  // ---- 유형 변경: 옆에 펼치는 목록. 모든 줄이 SVG 아이콘, 지금 유형에 표시, 고르면 바뀐다 ----
  const GLYPH = '[◉☰◔📅☑🔗☏🕒Σ⇄⌕📎▸№]'
  const typeOf = async () => (await doc()).pages.find((p) => p.id === db).db.props.find((p) => p.id === 'c-help-date').type
  await page.click('.dbpop .property-type-change')
  await page.waitForSelector('.property-types-list')
  const ty = await ev((g) => {
    const items = [...document.querySelectorAll('.property-type-option')]
    return { n: items.length, icons: items.filter((i) => i.querySelector('svg.icn')).length,
      on: items.filter((i) => i.getAttribute('aria-pressed') === 'true').map((i) => i.dataset.type), glyph: items.some((i) => new RegExp(g, 'u').test(i.textContent)) }
  }, GLYPH)
  ok(ty.n > 10 && ty.icons === ty.n, '유형 목록: 모든 줄에 SVG 아이콘', ty)
  ok(ty.on.length === 1 && ty.on[0] === 'date', '유형 목록: 지금 유형(날짜)에 표시', ty.on)
  ok(!ty.glyph, '유형 목록: 기호 글자가 섞이지 않는다', ty)
  await page.click('.property-type-option[data-type="text"]'); await sleep(80)
  ok(await typeOf() === 'text', '목록에서 고르면 유형이 바뀐다', await typeOf())
  ok(!(await page.$('.property-types-list')) && !!(await page.$('.dbpop')), '고르면 목록만 닫히고 팝오버는 그대로')
  await page.keyboard.press('Escape'); await sleep(60)
  await page.keyboard.press('Control+z'); await sleep(80) // 되돌려 둔다(차트의 X축 후보)
  ok(await typeOf() === 'date', '실행 취소로 유형을 되돌린다', await typeOf())

  // ---- 고르기 칸(<select>): 차트 보기의 X축. 클릭하면 앱 메뉴, 지금 값에 체크, 고르면 change ----
  const chart = async () => (await doc()).pages.find((p) => p.id === db).db.views.find((v) => v.type === 'chart')
  const sel = '.dbpop label.row:has(.lb:text-is("X축")) select'
  const openChart = async () => {
    await page.click('.db-more'); await page.waitForSelector('.dbpop .vpop')
    await page.click('.dbpop [data-setting="layout"]'); await page.waitForSelector(sel)
  }
  const now = () => page.$eval(sel, (x) => ({ value: x.value, label: x.selectedOptions[0].textContent, i: x.selectedIndex, opts: [...x.options].map((o) => [o.value, o.textContent]) }))
  await page.click('.db-tab:has-text("차트")'); await sleep(100)
  await openChart()
  const s0 = await now()
  ok(s0.opts.length > 2, 'X축 후보가 여럿', s0)
  ok(await page.$eval(sel, (x) => x.classList.contains('has-ic')), '닫힌 고르기 칸에도 아이콘')
  await page.click(sel)
  await page.waitForSelector('.menu.menu-sel')
  const m = await ev((g) => {
    const items = [...document.querySelectorAll('.menu-sel .item')]
    return { n: items.length, icons: items.filter((i) => i.querySelector('.ic svg.icn')).length,
      checked: items.filter((i) => i.getAttribute('aria-checked') === 'true').map((i) => i.querySelector('.lb').textContent),
      glyph: items.some((i) => new RegExp(g, 'u').test(i.textContent)) }
  }, GLYPH)
  ok(m.n === s0.opts.length && m.icons === m.n, '고르기 목록: 모든 줄에 SVG 아이콘', m)
  ok(m.checked.length === 1 && m.checked[0] === s0.label, '고르기 목록: 지금 값에 체크', [m.checked, s0.label])
  ok(!m.glyph, '고르기 목록: 기호 글자가 섞이지 않는다', m)
  ok(await ev(() => { const a = document.querySelector('.menu-sel'), b = document.querySelector('.dbpop'); return +getComputedStyle(a).zIndex > +getComputedStyle(b).zIndex }), '고르기 목록이 팝오버 위에 뜬다')
  const other0 = s0.opts.findIndex((o, i) => i !== s0.i)
  await page.locator('.menu-sel .item').nth(other0).click(); await sleep(80)
  ok((await chart()).chart.x === s0.opts[other0][0], '목록에서 고르면 값이 바뀐다', [(await chart()).chart, s0.opts[other0]])
  ok(!(await page.$('.menu-sel')), '고르면 목록이 닫힌다')
  ok(!!(await page.$('.dbpop')), '팝오버는 그대로')

  // ---- 키보드: Enter로 펼치고 화살표·Enter로 고르기, Esc는 목록만 닫는다 ----
  await page.selectOption(sel, s0.opts[0][0]); await sleep(80) // 첫 후보에서 시작한다
  await page.keyboard.press('Escape'); await sleep(60)
  if (await page.$('.dbpop')) { await page.keyboard.press('Escape'); await sleep(60) }
  await openChart()
  ok((await now()).value === s0.opts[0][0], '다시 연 고르기 칸은 고른 값', await now())
  await page.focus(sel)
  await page.keyboard.press('Enter')
  ok(!!(await page.waitForSelector('.menu.menu-sel').catch(() => null)), 'Enter로 펼친다')
  await page.keyboard.press('Escape'); await sleep(60)
  ok(!(await page.$('.menu-sel')) && !!(await page.$('.dbpop')), 'Esc는 목록만 닫는다')
  await page.focus(sel)
  await page.keyboard.press('Alt+ArrowDown')
  await page.waitForSelector('.menu.menu-sel')
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(80)
  ok((await chart()).chart.x === s0.opts[1][0], '화살표 + Enter로 다음 값', [(await chart()).chart, s0.opts[1]])

  // ---- 다시 누르면 닫힌다 · selectOption(자동화)도 그대로 ----
  await page.click(sel); await page.waitForSelector('.menu.menu-sel')
  await page.click(sel); await sleep(60)
  ok(!(await page.$('.menu-sel')), '펼친 칸을 다시 누르면 닫힌다')
  await page.selectOption(sel, s0.opts[2][0]); await sleep(80)
  ok((await chart()).chart.x === s0.opts[2][0], 'selectOption 으로도 바뀐다', (await chart()).chart)
  await page.keyboard.press('Escape'); await sleep(60)
  if (await page.$('.dbpop')) { await page.keyboard.press('Escape'); await sleep(60) }

  // ---- 대화상자 안의 고르기 칸: 목록이 대화상자 위에, Esc는 목록만 ----
  await page.click('.ws-name'); await page.click('.menu .item:has-text("내보내기")')
  await page.waitForSelector('.modal-back select')
  const ms = '.modal-back select'
  await page.click(ms)
  await page.waitForSelector('.menu.menu-sel')
  ok(await ev(() => +getComputedStyle(document.querySelector('.menu-sel')).zIndex > +getComputedStyle(document.querySelector('.modal-back')).zIndex), '대화상자 위에 목록이 뜬다')
  const before = await ev((s) => document.querySelector(s).value, ms)
  const other = await ev((s) => [...document.querySelector(s).options].find((o) => !o.selected && !o.disabled).textContent, ms)
  await page.click(`.menu-sel .item:has-text("${other}")`); await sleep(60)
  ok(await ev((s) => document.querySelector(s).value, ms) !== before, '대화상자 안에서 고르면 값이 바뀐다')
  await page.click(ms); await page.waitForSelector('.menu.menu-sel')
  await page.keyboard.press('Escape'); await sleep(60)
  ok(!(await page.$('.menu-sel')) && !!(await page.$('.modal-back')), '대화상자 안에서 Esc는 목록만 닫는다')
  await page.keyboard.press('Escape'); await sleep(60)

  // ---- 메뉴 아이콘: 슬래시 · 블록 메뉴 · 더 보기의 아이콘 칸에 글리프가 남지 않는다 ----
  await ev(() => { location.hash = '#p/p-demo' }); await sleep(200)
  // 아이콘 칸에 글자(기호)가 그대로 든 것. 색 견본 같은 요소는 의도한 것이라 뺀다
  const glyphLeft = () => ev(() => [...document.querySelectorAll('.menu .item .ic')].filter((s) => s.firstChild && s.firstChild.nodeType === 3 && s.textContent.trim()).map((s) => s.textContent.trim()))
  await page.click('.topbar .tb-btn[title="더 보기"]'); await page.waitForSelector('.menu')
  ok((await glyphLeft()).length === 0, '더 보기 메뉴: 아이콘이 모두 SVG', await glyphLeft())
  await page.keyboard.press('Escape'); await sleep(60)
  const p1 = page.locator('.blocks > .blk[data-type=p] [contenteditable]').first()
  await p1.click(); await page.keyboard.press('End'); await page.keyboard.press('Enter'); await page.keyboard.type('/')
  await page.waitForSelector('.menu.menu-slash')
  const slashLeft = await ev(async () => {
    const m = document.querySelector('.menu-slash'), out = new Set()
    for (let i = 0; i < 40; i++) { for (const s of m.querySelectorAll('.item .ic')) if (s.firstChild && s.firstChild.nodeType === 3 && s.textContent.trim()) out.add(s.textContent.trim()); m.scrollTop += 200; await new Promise((r) => setTimeout(r, 10)) }
    return [...out]
  })
  ok(slashLeft.length === 0, '슬래시 메뉴: 아이콘이 모두 SVG', slashLeft)
  await page.keyboard.press('Escape'); await sleep(60)
  await page.hover('.blocks > .blk[data-type=quote]'); await sleep(80)
  await page.click('.gutter .g-handle'); await page.waitForSelector('.menu')
  ok((await glyphLeft()).length === 0, '블록 메뉴: 아이콘이 모두 SVG', await glyphLeft())
  await page.keyboard.press('Escape')

  ok(errs.length === 0, '오류 없음', errs)
  console.log(H.fails() ? `FAILS ${H.fails()}` : 'ALL OK')
  await browser.close()
})().catch((e) => { console.error(e); process.exit(1) })
