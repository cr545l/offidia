// 이슈 #38: 명령 팔레트(Ctrl+P에서 >)와 그 명령 "사이드바에서 지금 페이지 찾기"(조상 · 구획을 펴고 그 줄로 스크롤해 깜빡임, 감춰진 줄은 라이브러리에서),
// 구획 머리의 모두 접기/펼치기 단추(페이지 · 즐겨찾기), 펼침 화살표 · 구획 이름을 Alt+클릭하면 그 아래까지 모두 펼치기/접기(데이터베이스는 보기 줄을 편다)
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (f, a) => page.evaluate(f, a)
  const app = (src) => page.evaluate((s) => window.__ev(s), src) // 앱 스코프에서 평가
  const head = (sec) => `.side-label[data-sec="${sec}"]`
  const tw = (id, sec = 'pages') => `.side-sec[data-sec="${sec}"] .tnode[data-id="${id}"] > .tw`
  const shown = (id) => ev((i) => !!document.querySelector(`.tree .tnode[data-id="${i}"]`), id)
  const expanded = async () => (await app('[...S.expanded]')).sort()
  const stored = () => app('lsGet(expandKey(), null)')
  const favStored = () => app('lsGet(favOpenKey(), [])')
  const settle = () => page.waitForTimeout(300) // 접기 움직임이 끝나기를
  const btns = (sec) => ev((s) => [...document.querySelectorAll(s + ' .sl-a button')].filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.title), head(sec))
  const foldAll = (sec) => ev((s) => document.querySelector(s + ' .sl-fold-all')?.title || null, head(sec))
  const clickFoldAll = async (sec) => { await page.hover(head(sec)); await page.click(`${head(sec)} .sl-fold-all`) }
  const openPalette = async (text) => {
    await page.keyboard.press('Control+KeyP')
    await page.waitForSelector('.modal.search')
    if (text != null) await page.keyboard.type(text)
  }
  const cmdRows = () => ev(() => [...document.querySelectorAll('.search .res-cmd')].map((r) => ({
    t: [...r.querySelector('.rb').childNodes].filter((n) => n.nodeName !== 'SMALL').map((n) => n.textContent).join(''), k: r.querySelector('.rd')?.textContent || '' })))
  const reveal = async () => { await openPalette('>지금 페이지 찾기'); await page.keyboard.press('Enter') }

  // 준비: a > b > c > d, a > e, a > 데이터베이스(행 셋), 채움 40개, z > y
  const [dbId, rowId] = await app(`(() => {
    let ids
    commit(() => {
      const mk = (id, title, parent) => { const p = newPage(title); p.id = id; p.parent = parent || null; S.doc.pages.push(p); return p }
      mk('a', 'A'); mk('b', 'B', 'a'); mk('c', 'C', 'b'); mk('d', 'D', 'c'); mk('e', 'E', 'a')
      const [db, ...rows] = createDbPages('a', 'table', 'DB')
      S.doc.pages.push(db, ...rows)
      ids = [db.id, rows[0].id]
      for (let i = 0; i < 40; i++) mk('f' + i, '채움 ' + i)
      mk('z', 'Z'); mk('y', 'Y', 'z'); mk('orphan', '고아', 'no-such-page')
    })
    S.expanded.clear(); renderTree(false)
    return ids
  })()`)

  // ---- 명령 팔레트: Ctrl+P에서 > ----
  await openPalette('>')
  ok(await ev(() => getComputedStyle(document.querySelector('.search .sf')).display === 'none'), '>: 필터 줄이 숨는다')
  ok(await ev(() => document.querySelector('.search .results .sec').textContent) === '명령', '>: "명령" 머리')
  let rows = await cmdRows()
  ok(rows.length >= 19 && rows[0].t === '사이드바에서 지금 페이지 찾기', '>: 명령 목록(첫 줄은 지금 페이지 찾기)', rows.map((r) => r.t))
  ok(rows.some((r) => r.t === '편집 모드 켜기/끄기' && r.k === 'Ctrl+Alt+E'), '단축키가 있는 명령은 오른쪽에 키')
  await page.keyboard.type('다크')
  eq('>다크: 이름으로 거른다', (await cmdRows()).map((r) => r.t), ['다크 모드 전환'])
  ok(await ev(() => document.querySelector('.search .res-cmd mark')?.textContent) === '다크', '찾은 낱말 표시')
  await page.fill('.search input', '> dark mode')
  eq('> dark mode: 영어 id로도 찾는다', (await cmdRows()).map((r) => r.t), ['다크 모드 전환'])
  await page.fill('.search input', '>없는 명령어')
  ok(await ev(() => document.querySelector('.search .results').textContent.includes('결과 없음')), '맞는 명령이 없으면 결과 없음')
  await page.fill('.search input', '설정')
  ok(await ev(() => getComputedStyle(document.querySelector('.search .sf')).display !== 'none' && !document.querySelector('.search .res-cmd')), '> 없이는 페이지 검색 그대로(명령이 섞이지 않는다)')
  // 필터 줄 끝의 "> 명령" 단추
  await page.click('.search .sf-cmd')
  ok(await ev(() => document.querySelector('.search input').value) === '> ' && (await cmdRows()).length >= 19, '"> 명령" 단추: 명령 모드로 바꾼다')
  ok(await ev(() => document.activeElement === document.querySelector('.search input')), '단추를 눌러도 검색 칸에 머문다')
  // Enter로 실행: 검색 창을 닫고 명령을 실행한다
  await page.keyboard.type('단축키 도움말')
  await page.keyboard.press('Enter')
  await page.waitForSelector('.keys')
  ok(!(await page.$('.modal.search')), 'Enter: 검색 창을 닫고 실행(단축키 도움말이 열린다)')
  ok(await ev(() => [...document.querySelectorAll('.keys .kr')].some((r) => r.textContent.includes('명령 실행') && r.textContent.includes('Ctrl+P 뒤 >'))), '단축키 도움말: 명령 실행 줄')
  ok(await ev(() => [...document.querySelectorAll('.keys .kr')].some((r) => r.textContent.includes('하위 페이지까지 모두 펼치기/접기') && r.textContent.includes('Alt+클릭') && !r.textContent.includes('Ctrl'))), '단축키 도움말: Alt+클릭')
  await page.keyboard.press('Escape')
  // 눌러서 실행
  await openPalette('>라이브러리')
  await page.click('.search .res-cmd')
  await page.waitForSelector('.modal.lib')
  ok(!(await page.$('.modal.search')), '누르기: 검색 창을 닫고 실행(라이브러리가 열린다)')
  await page.keyboard.press('Escape')

  // ---- 구획 머리의 모두 접기/펼치기 ----
  await page.hover(head('pages')); await page.waitForTimeout(150)
  eq('페이지 머리: 모두 펼치기 · ↗ · ••• · +', await btns('pages'), ['모두 펼치기', '라이브러리에서 열기', '구획 메뉴', '새 페이지'])
  ok(await ev(() => !!document.querySelector('.side-label[data-sec="pages"] .sl-fold-all svg[data-icon="chevrons-up-down"] path')), '모두 펼치기 아이콘')
  ok(!(await ev(() => document.querySelector('.side-label[data-sec="pages"] [data-icon="locate-fixed"]'))), '과녁 단추는 없다')
  await clickFoldAll('pages')
  let all = await expanded()
  ok(['a', 'b', 'c', 'z', dbId].every((id) => all.includes(id)) && !all.includes('d'), '모두 펼치기: 하위 페이지가 있는 줄과 데이터베이스를 모두 편다', all)
  ok(await ev((id) => !!document.querySelector(`.tree .tnode.tview[data-db="${id}"]`), dbId), '모두 펼치기: 데이터베이스의 보기 줄이 보인다')
  ok(await shown('d') && await shown('y'), '모두 펼치기: 맨 아래까지 보인다')
  eq('펼친 뒤: 단추가 모두 접기로', await foldAll('pages'), '모두 접기')
  ok(await ev(() => !!document.querySelector('.side-label[data-sec="pages"] .sl-fold-all svg[data-icon="chevrons-down-up"]')), '모두 접기 아이콘')
  await clickFoldAll('pages')
  eq('모두 접기: 펼침을 모두 지운다', await expanded(), [])
  eq('모두 접기를 기억한다', await stored(), [])
  eq('접은 뒤: 단추가 모두 펼치기로', await foldAll('pages'), '모두 펼치기')
  // 펼친 것이 데이터베이스 하나뿐이어도 모두 접기
  await app(`S.expanded.add('${dbId}'); S.expanded.add('a'); renderTree(false)`)
  eq('데이터베이스를 펼쳐 두면 모두 접기', await foldAll('pages'), '모두 접기')
  await clickFoldAll('pages')
  eq('모두 접기: 데이터베이스도 접는다', await expanded(), [])
  // 접힌 구획에서 모두 펼치기: 구획도 편다
  await page.click(`${head('pages')} .sl-name`); await settle()
  await clickFoldAll('pages')
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="pages"] .tree .tnode')) && !(await app('sideFolds().pages')), '접힌 구획에서 모두 펼치기: 구획도 편다')
  await clickFoldAll('pages')

  // ---- 화살표 Alt+클릭: 그 아래까지 모두 펼치기(데이터베이스도) ----
  await page.click(tw('a'), { modifiers: ['Alt'] }); await settle()
  eq('Alt+클릭: a와 그 아래 하위 페이지가 있는 줄 · 데이터베이스를 모두 편다', await expanded(), ['a', 'b', 'c', dbId].sort())
  ok(await shown('d') && await shown('e') && await shown(dbId), '맨 아래 d까지 보인다')
  ok(await ev((id) => !!document.querySelector(`.tree .tnode.tview[data-db="${id}"]`), dbId), '아래의 데이터베이스도 펼쳐 보기 줄을 보인다')
  eq('펼침을 기억한다', (await stored()).sort(), ['a', 'b', 'c', dbId].sort())
  await page.click(tw('a'), { modifiers: ['Alt'] }); await settle()
  eq('다시 Alt+클릭: a와 그 아래를 모두 접는다', await expanded(), [])
  ok(!(await shown('b')), '하위 줄이 사라진다')
  await page.click(tw('a')); await settle()
  ok(await shown('b') && !(await shown('c')), '그냥 클릭은 한 단만 편다(아래는 접힌 채)', await expanded())
  // Ctrl+클릭은 그냥 클릭과 같다(하위까지는 Alt만)
  await page.click(tw('b'), { modifiers: ['Control'] }); await settle()
  eq('Ctrl+클릭: b만 편다', await expanded(), ['a', 'b'])
  await page.click(tw('b')); await settle()
  await page.click(tw('b'), { modifiers: ['Alt'] }); await settle()
  eq('Alt+클릭: b와 그 아래를 모두 편다', await expanded(), ['a', 'b', 'c'])
  ok(await shown('d'), 'Alt+클릭으로 d까지 보인다')
  await page.click(tw(dbId), { modifiers: ['Alt'] }); await settle()
  ok(await ev((id) => !!document.querySelector(`.tree .tnode.tview[data-db="${id}"]`), dbId), 'Alt+클릭한 데이터베이스 자신은 펼쳐 보기 줄을 보인다')
  // 구획 이름 Alt+클릭: 구획을 접으며 모두 접기 → 다시 누르면 구획을 펴며 모두 펼치기
  await page.click(`${head('pages')} .sl-name`, { modifiers: ['Alt'] }); await settle()
  ok(await ev(() => !document.querySelector('.side-sec[data-sec="pages"] .tree')), '구획 이름 Alt+클릭: 구획이 접힌다')
  eq('구획 이름 Alt+클릭: 트리의 펼침을 모두 지운다', await expanded(), [])
  await page.click(`${head('pages')} .sl-name`, { modifiers: ['Alt'] }); await settle()
  all = await expanded()
  ok(['a', 'b', 'c', 'z', dbId].every((id) => all.includes(id)), '다시 Alt+클릭: 구획을 펴며 모두 펼친다(데이터베이스도)', all)
  await page.click(`${head('pages')} .sl-name`); await settle()
  await page.click(`${head('pages')} .sl-name`); await settle()
  eq('그냥 클릭은 펼침을 바꾸지 않는다', await expanded(), all)

  // ---- 사이드바에서 지금 페이지 찾기(명령) ----
  await app(`go('y')`)
  await page.click(`${head('pages')} .sl-name`, { modifiers: ['Alt'] }); await settle() // 구획도 접고 펼침도 모두 지운다
  await app('toggleSidebar()'); await page.waitForTimeout(450) // 사이드바도 닫는다
  ok(await ev(() => document.body.classList.contains('side-hidden')) && !(await shown('y')), '준비: 사이드바 · 구획이 닫혀 y가 안 보인다')
  await reveal()
  await page.waitForTimeout(700) // 사이드바 · 부드러운 스크롤
  ok(await ev(() => !document.body.classList.contains('side-hidden')), '찾기: 닫힌 사이드바를 연다')
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="pages"] .tree')) && !(await app('sideFolds().pages')), '찾기: 접힌 페이지 구획을 편다')
  ok((await expanded()).includes('z') && (await stored()).includes('z'), '찾기: 조상을 펴고 기억한다')
  const vis = await ev(() => {
    const sc = document.querySelector('.side-scroll'), row = document.querySelector('.tree .tnode[data-id="y"]')
    const r = row.getBoundingClientRect(), b = sc.getBoundingClientRect()
    return { top: sc.scrollTop, inside: r.top >= b.top && r.bottom <= b.bottom, flash: row.classList.contains('flash'), on: row.classList.contains('on') }
  })
  ok(vis.top > 0 && vis.inside, '찾기: 화면 밖의 줄로 스크롤한다', vis)
  ok(vis.flash && vis.on, '찾기: 지금 줄이 깜빡인다', vis)
  await page.waitForTimeout(1500)
  ok(await ev(() => !document.querySelector('.tree .tnode.flash')), '깜빡임은 잠깐뿐')
  // 영어 id로도: >reveal
  await openPalette('>reveal')
  eq('>reveal: 영어로 찾는다', (await cmdRows()).map((r) => r.t), ['사이드바에서 지금 페이지 찾기'])
  await page.keyboard.press('Escape')
  // 데이터베이스의 행: 트리에는 그 데이터베이스 줄까지
  await app(`go('${rowId}')`)
  await app('S.expanded.clear(); renderTree(false)')
  await reveal()
  ok(await ev((id) => document.querySelector(`.tree .tnode[data-id="${id}"]`)?.classList.contains('flash'), dbId), '행 페이지: 그 데이터베이스 줄을 찾는다')
  ok((await expanded()).includes('a') && !(await expanded()).includes(dbId), '행 페이지: 데이터베이스의 조상만 편다', await expanded())
  // 펼친 데이터베이스를 보고 있으면 지금 보기 줄이 깜빡인다
  await app(`go('${dbId}')`)
  await app(`S.expanded.add('${dbId}'); renderTree(false)`)
  await reveal()
  ok(await ev(() => document.querySelector('.tree .tnode.tview.on')?.classList.contains('flash')), '펼친 데이터베이스: 지금 보기 줄을 찾는다')
  // 표시 개수로 감춰진 줄: 라이브러리의 페이지 탭에서 그 줄을 고른 채로
  await app(`setSideSecs((c) => { c.show.pages = 5 }); go('y')`)
  ok(!(await shown('z')), '준비: 표시 5개라 z가 감춰진다')
  await reveal()
  await page.waitForSelector('.modal.lib')
  ok(await ev(() => document.querySelector('.lib-tabs [aria-selected="true"]').dataset.sec) === 'pages', '감춰진 줄: 라이브러리 페이지 탭이 열린다')
  ok(await ev(() => document.querySelector('.lib-row.active')?.dataset.id) === 'y', '감춰진 줄: 그 페이지 줄을 고른 채로')
  await page.keyboard.press('Escape')
  await app(`setSideSecs((c) => { c.show.pages = null }); renderTree(false)`)
  // 트리에 없는 페이지: 알림만
  await app(`go('orphan')`)
  await reveal()
  ok((await ev(() => document.querySelector('.toast')?.textContent || '')).includes('사이드바의 페이지 목록에 없습니다'), '트리에 없는 페이지: 알림')
  ok(!(await page.$('.modal.lib')), '트리에 없는 페이지: 라이브러리는 열지 않는다')

  // ---- 즐겨찾기 · 최근 ----
  await app(`go('a'); toggleFav('a')`)
  await page.hover(head('fav')); await page.waitForTimeout(150)
  eq('즐겨찾기 머리: 모두 펼치기 · ↗ · •••', await btns('fav'), ['모두 펼치기', '라이브러리에서 열기', '구획 메뉴'])
  await clickFoldAll('fav')
  eq('즐겨찾기 모두 펼치기(데이터베이스도)', (await favStored()).sort(), ['a', 'b', 'c', dbId].sort())
  ok(await ev(() => !!document.querySelector('.side-sec[data-sec="fav"] .tnode[data-id="d"]')), '즐겨찾기: d까지 보인다')
  eq('즐겨찾기: 단추가 모두 접기로', await foldAll('fav'), '모두 접기')
  await clickFoldAll('fav')
  ok(!(await favStored()).length && await ev(() => document.querySelectorAll('.side-sec[data-sec="fav"] .tnode').length === 1), '즐겨찾기 모두 접기')
  await page.click(tw('a', 'fav'), { modifiers: ['Alt'] }); await settle()
  eq('즐겨찾기: 화살표 Alt+클릭으로 그 아래까지 편다', (await favStored()).sort(), ['a', 'b', 'c', dbId].sort())
  await page.click(`${head('fav')} .sl-name`, { modifiers: ['Alt'] }); await settle()
  ok(!(await favStored()).length && await ev(() => !document.querySelector('.side-sec[data-sec="fav"] .tnode')), '즐겨찾기 이름 Alt+클릭: 접으며 모두 접기')
  await page.click(`${head('fav')} .sl-name`, { modifiers: ['Alt'] }); await settle()
  eq('즐겨찾기 이름 다시 Alt+클릭: 펴며 모두 펼치기', (await favStored()).sort(), ['a', 'b', 'c', dbId].sort())
  await page.hover(head('recent')); await page.waitForTimeout(150)
  eq('최근 머리: 펼칠 줄이 없어 모두 접기/펼치기가 없다', await btns('recent'), ['라이브러리에서 열기', '구획 메뉴'])

  ok(!errs.length, 'no page errors', errs)
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.error(e); process.exit(1) })
