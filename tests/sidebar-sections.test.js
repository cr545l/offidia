// 사이드바 구획(노션처럼): 머리 줄에 마우스를 올리면 ↗ · ••• · +, 머리를 누르면 접고 펴기(페이지 구획 포함),
// 구획 메뉴(정렬 · 표시 개수 · 위/아래로 이동 · 사이드바에서 숨기기), 넘친 줄의 "더 보기", 라이브러리(탭 · 찾기 · 정렬 · 다시 추가)
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { browser, page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (f, a) => page.evaluate(f, a)
  const app = (src) => page.evaluate((s) => window.__ev(s), src) // 앱 스코프에서 평가
  const cur = () => ev(() => decodeURIComponent(location.hash.slice(3)))
  const secs = () => ev(() => [...document.querySelectorAll('.side-scroll > .side-sec')].map((s) => s.dataset.sec))
  const treeTop = () => ev(() => [...document.querySelectorAll('.tree .tnode[data-id]')].filter((n) => n.style.getPropertyValue('--d') === '0').map((n) => n.dataset.id))
  const head = (sec) => `.side-label[data-sec="${sec}"]`
  const menuItems = () => ev(() => [...document.querySelectorAll('.menu .item')].map((r) => ({ t: r.querySelector('.lb').firstChild.textContent, off: r.classList.contains('off'), on: r.getAttribute('aria-checked') === 'true' })))
  const openSecMenu = async (sec) => { await page.hover(head(sec)); await page.click(`${head(sec)} .sl-menu`) }
  const pick = async (label) => { await page.click(`.menu .item:has(.lb:text-is("${label}"))`) }

  // 준비: 최상위 페이지를 7개 더(수정 시각을 하나씩 다르게), 즐겨찾기 둘
  await app(`commit(() => {
    for (let i = 1; i <= 7; i++) { const p = newPage('추가 ' + i); p.id = 'x' + i; p.updated = new Date(Date.UTC(2026, 0, i)).toISOString(); S.doc.pages.push(p) }
  })`)
  await page.click('.fav-btn')
  await page.click('.tree .tnode[data-id="p-demo"]'); await page.click('.fav-btn')
  await app(`pageById('p-start').updated = new Date(Date.UTC(2025, 0, 1)).toISOString()`) // 즐겨찾기를 켤 때 지금 페이지의 수정 시각이 바뀐다: 시작 페이지를 가장 오래된 것으로
  eq('구획: 즐겨찾기 · 최근 · 페이지 차례', await secs(), ['fav', 'recent', 'pages'])
  ok(await ev(() => getComputedStyle(document.querySelector('.side-scroll')).overflowY === 'auto' && [...document.querySelectorAll('.side-sec, .tree')].every((el) => getComputedStyle(el).overflowY === 'visible')), '구획들은 한 스크롤 안에 선다')

  // 머리 줄: 평소에는 단추가 숨고, 마우스를 올리면 바탕과 함께 나온다
  const look = (sec) => ev((s) => { const el = document.querySelector(s); return { bg: getComputedStyle(el).backgroundColor, a: getComputedStyle(el.querySelector('.sl-a')).opacity, fold: getComputedStyle(el.querySelector('.fold')).opacity,
    btns: [...el.querySelectorAll('.sl-a button')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.title) } }, head(sec))
  await page.mouse.move(700, 450)
  let l = await look('fav')
  ok(l.a === '0' && l.fold === '0' && l.bg === 'rgba(0, 0, 0, 0)', '머리 줄: 평소에는 단추 · 화살표가 숨고 바탕이 없다', l)
  await page.hover(head('fav')); await page.waitForTimeout(200)
  l = await look('fav')
  ok(l.a === '1' && l.fold === '1' && l.bg !== 'rgba(0, 0, 0, 0)', '머리 줄: 마우스를 올리면 바탕 · 화살표 · 단추가 나온다', l)
  eq('즐겨찾기 머리: 모두 펼치기 · ↗ · •••', l.btns, ['모두 펼치기', '라이브러리에서 열기', '구획 메뉴'])
  await page.hover(head('pages')); await page.waitForTimeout(200)
  eq('페이지 머리: 모두 접기 · ↗ · ••• · +', (await look('pages')).btns, ['모두 접기', '라이브러리에서 열기', '구획 메뉴', '새 페이지'])

  // 페이지 구획 접기 · 펴기(브라우저에 기억)
  await page.click(head('pages'))
  ok(await ev(() => !document.querySelector('.side-sec[data-sec="pages"] .tree') && !document.querySelector('.side-sec[data-sec="pages"] .tnode')), '페이지 머리를 누르면 트리가 접힌다')
  ok(await ev(() => document.querySelector('.side-label[data-sec="pages"] .sl-name').getAttribute('aria-expanded')) === 'false', '접힌 머리: aria-expanded=false')
  ok(await ev(() => JSON.parse(localStorage.getItem('offidia:side-fold')).pages === true), '접힘을 기억한다')
  // 접힌 동안 오른쪽 클릭 메뉴의 이름 바꾸기는 자리가 없는 트리 줄이 아니라 누른 자리에 붙는다
  const favRow = await page.locator('.side-sec[data-sec="fav"] .tnode[data-id="p-start"]').boundingBox()
  await page.mouse.click(favRow.x + 80, favRow.y + 15, { button: 'right' })
  await page.click('.menu .item:has-text("이름 바꾸기")')
  const popTop = await ev(() => { const p = document.querySelector('.dbpop'); return p ? p.getBoundingClientRect().top : -1 })
  ok(popTop > favRow.y, '접힌 트리 대신 누른 자리에 이름 바꾸기 창', { popTop, row: favRow.y })
  await page.keyboard.press('Escape')
  await page.click(head('pages'))
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="pages"] > .tree .tnode[data-id="p-start"]')), '다시 누르면 트리가 펴진다')

  // 즐겨찾기 머리의 ↗ → 라이브러리(즐겨찾기 탭)
  await page.hover(head('fav')); await page.click(`${head('fav')} [title="라이브러리에서 열기"]`)
  await page.waitForSelector('.modal.lib')
  ok(await ev(() => document.querySelector('.lib-tabs [aria-selected="true"]').dataset.sec) === 'fav', '↗: 그 구획의 탭으로 라이브러리가 열린다')
  eq('라이브러리 즐겨찾기: 즐겨찾기 차례', await ev(() => [...document.querySelectorAll('.lib-row')].map((r) => r.dataset.id)), ['p-start', 'p-demo'])
  await page.click('.lib-tabs [data-sec="pages"]')
  const all = await ev(() => [...document.querySelectorAll('.lib-row')].map((r) => r.dataset.id))
  ok(all.length === 10 && all.includes('x7') && all.includes('p-demo'), '라이브러리 페이지: 트리의 모든 페이지(하위 포함)', all)
  await page.fill('.lib input[type="search"]', '추가 3')
  eq('라이브러리: 제목으로 찾기', await ev(() => [...document.querySelectorAll('.lib-row')].map((r) => r.dataset.id)), ['x3'])
  ok(await ev(() => document.querySelector('.lib-row mark').textContent) === '추가', '찾은 낱말 표시')
  await page.fill('.lib input[type="search"]', '')
  await page.selectOption('.lib select', 'edited')
  const byEdit = await ev(() => [...document.querySelectorAll('.lib-row')].map((r) => r.dataset.id))
  ok(byEdit[0] === 'p-demo' && byEdit.indexOf('x7') < byEdit.indexOf('x6') && byEdit.indexOf('x2') < byEdit.indexOf('x1') && byEdit.at(-1) === 'p-start', '라이브러리: 최근 수정순', byEdit)
  await page.selectOption('.lib select', 'name')
  ok(await ev(() => { const t = [...document.querySelectorAll('.lib-row .main b')].map((b) => b.textContent); return t.join() === [...t].sort((a, b) => a.localeCompare(b, 'ko', { numeric: true })).join() }), '라이브러리: 이름순')
  await page.focus('.lib input[type="search"]')
  await page.keyboard.press('ArrowDown')
  const second = await ev(() => document.querySelectorAll('.lib-row')[1].dataset.id)
  ok(await ev(() => document.querySelectorAll('.lib-row')[1].classList.contains('active')), '↓로 다음 줄')
  await page.keyboard.press('Enter')
  ok(await cur() === second && !(await page.$('.modal.lib')), 'Enter로 그 페이지를 열고 라이브러리를 닫는다', await cur())

  // 구획 메뉴: 페이지 구획
  await openSecMenu('pages')
  let items = await menuItems()
  eq('페이지 구획 메뉴', items.map((i) => i.t), ['정렬', '표시', '위로 이동', '아래로 이동', '사이드바에서 숨기기'])
  ok(items[3].off && !items[2].off, '맨 아래 구획: 아래로 이동은 꺼져 있다')
  ok(await ev(() => document.querySelector('.side-label[data-sec="pages"] .sl-menu').getAttribute('aria-expanded')) === 'true', '메뉴가 떠 있는 동안 머리 줄을 켜 둔다')
  await pick('정렬')
  items = await menuItems()
  eq('정렬 고르기: 수동이 기본', items.map((i) => [i.t, i.on]), [['수동', true], ['최근 편집', false]])
  await pick('최근 편집')
  eq('최근 편집순: 최상위 페이지가 수정 시각 차례로', (await treeTop()).slice(0, 3), ['x7', 'x6', 'x5'])
  ok((await treeTop()).at(-1) === 'p-start', '가장 오래 전에 고친 페이지가 맨 아래')
  ok(await ev(() => JSON.parse(localStorage.getItem('offidia:side-secs')).sort.pages === 'edited'), '정렬을 기억한다')
  await openSecMenu('pages'); await pick('정렬'); await pick('수동')
  eq('수동: 문서 차례로 돌아온다', (await treeTop()).slice(0, 2), ['p-start', 'x1'])

  // 표시 개수 → "더 보기"
  await openSecMenu('pages'); await pick('표시')
  eq('표시 고르기: 페이지는 모두가 기본', (await menuItems()).map((i) => [i.t, i.on]), [['5개', false], ['10개', false], ['15개', false], ['20개', false], ['모두', true]])
  await pick('5개')
  eq('표시 5개: 최상위 다섯 줄만', await treeTop(), ['p-start', 'x1', 'x2', 'x3', 'x4'])
  ok(await ev(() => document.querySelector('.tree .side-more').textContent) === '3개 더 보기', '넘친 개수를 알리는 "더 보기" 줄')
  await page.click('.tree .side-more')
  await page.waitForSelector('.modal.lib')
  ok(await ev(() => document.querySelector('.lib-tabs [aria-selected="true"]').dataset.sec) === 'pages', '"더 보기"는 라이브러리의 그 구획으로')
  await page.keyboard.press('Escape')
  await openSecMenu('pages'); await pick('표시'); await pick('모두')
  ok(await ev(() => !document.querySelector('.tree .side-more')) && (await treeTop()).length === 8, '모두: "더 보기"가 사라진다')

  // 최근 구획: 기본 5개
  for (const id of ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7']) await page.click(`.tree .tnode[data-id="${id}"]`)
  const recent = await ev(() => [...document.querySelectorAll('.side-sec[data-sec="recent"] .tnode')].map((n) => n.dataset.id))
  eq('최근: 지금 페이지를 빼고 다섯 줄', recent, ['x6', 'x5', 'x4', 'x3', 'x2'])
  ok(await ev(() => /^\d+개 더 보기$/.test(document.querySelector('.side-sec[data-sec="recent"] .side-more').textContent)), '최근에도 "더 보기"')

  // 위/아래로 이동
  await openSecMenu('fav')
  ok((await menuItems())[1].off, '맨 위 구획: 위로 이동은 꺼져 있다')
  await pick('아래로 이동')
  eq('아래로 이동: 즐겨찾기가 최근 아래로', await secs(), ['recent', 'fav', 'pages'])
  await openSecMenu('pages'); await pick('위로 이동')
  eq('위로 이동: 페이지가 즐겨찾기 위로', await secs(), ['recent', 'pages', 'fav'])
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="pages"] > .tree .tnode')), '옮긴 페이지 구획에도 트리가 그대로')

  // 사이드바에서 숨기기 → 되돌리기, 라이브러리에서 다시 추가
  await openSecMenu('recent'); await pick('사이드바에서 숨기기')
  eq('숨기기: 최근 구획이 사라진다', await secs(), ['pages', 'fav'])
  ok((await ev(() => document.querySelector('.toast').textContent)).includes('라이브러리에서 다시 추가'), '숨긴 뒤 알림')
  await page.click('.toast .toast-act')
  eq('되돌리기: 제자리로', await secs(), ['recent', 'pages', 'fav'])
  await openSecMenu('pages'); await pick('사이드바에서 숨기기')
  eq('페이지 구획도 숨길 수 있다', await secs(), ['recent', 'fav'])
  await page.click('.side-btn.side-lib')
  await page.waitForSelector('.modal.lib')
  eq('라이브러리 탭은 구획 차례', await ev(() => [...document.querySelectorAll('.lib-tabs button')].map((b) => b.dataset.sec)), ['recent', 'pages', 'fav'])
  await page.click('.lib-tabs [data-sec="pages"]')
  ok(await ev(() => document.querySelector('.lib-pin').textContent) === '사이드바에 추가', '숨긴 구획 탭: 사이드바에 추가 단추')
  await page.click('.lib-pin')
  ok(await ev(() => document.querySelector('.lib-pin').textContent) === '사이드바에서 숨기기', '추가하면 단추가 바뀐다')
  // 라이브러리의 별: 즐겨찾기 켜고 끄기
  await page.hover('.lib-row[data-id="x3"]')
  await page.click('.lib-row[data-id="x3"] .lib-star')
  ok(await app(`isFav(pageById('x3'))`) && await ev(() => document.querySelector('.lib-row[data-id="x3"] .lib-star').classList.contains('on')), '라이브러리의 별로 즐겨찾기')
  await page.keyboard.press('Escape')
  eq('다시 추가한 구획이 원래 자리에', await secs(), ['recent', 'pages', 'fav'])
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="fav"] .tnode[data-id="x3"]')), '즐겨찾기 구획에 바로 보인다')

  // 페이지 머리의 +: 최상위에 새 페이지
  const n0 = await app('S.doc.pages.length')
  await page.hover(head('pages')); await page.click(`${head('pages')} [title="새 페이지"]`)
  ok(await app('S.doc.pages.length') === n0 + 1 && await app('!curPage().parent'), '+: 최상위에 새 페이지를 만들어 연다')

  // 보기 모드: +는 숨고 ↗ · •••는 그대로
  await ev(() => offidia.setMode('view'))
  await page.waitForFunction(() => offidia.status().mode === 'view')
  await page.hover(head('pages')); await page.waitForTimeout(150)
  eq('보기 모드: 새 페이지 단추는 숨는다', (await look('pages')).btns, ['모두 접기', '라이브러리에서 열기', '구획 메뉴'])
  await ev(() => offidia.setMode('edit'))

  ok(!errs.length, 'no page errors', errs)
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
