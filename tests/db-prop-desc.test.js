// 속성 설명(이슈 #29, 노션의 property description): 속성 메뉴의 ⓘ · 설명 칸, 표 머리 · 행 페이지의 ⓘ와 말풍선,
// 양식 도움말, 불러올 때 정리, 복제 · 유형 바꾸기, AI 도구(읽기 · 고치기). 노션 실측(2026-12-19)과 같게:
// 메뉴의 ⓘ는 이름 칸 안 오른쪽, 누르면 이름 아래 설명 칸(최대 280자, Enter 저장 · Shift+Enter 줄바꿈), 다시 열면 접혀 있다.
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', viewport: { width: 1400, height: 900 } })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const T = async () => (await page.evaluate(() => window.offidia.doc())).pages.find((p) => p.id === 'T')
  const P = async (id) => (await T()).db.props.find((p) => p.id === id)
  const tip = () => page.evaluate(() => { const t = document.querySelector('.hint-tip'); return t && { cls: t.className, b: (t.querySelector('b') || {}).textContent || null, text: (t.querySelector('.pd-text') || t).textContent, bInText: !!t.querySelector('.pd-text b'), r: t.getBoundingClientRect().toJSON() } })
  const LONG = 'ㄱ'.repeat(300)
  await page.evaluate((LONG) => window.offidia.loadDoc({ format: 'offidia/notes', version: 1, title: 't', home: 'h', pages: [
    { id: 'h', title: 'home', blocks: [{ id: 'b1', type: 'database', db: 'T' }] },
    { id: 'T', title: '작업', parent: 'h', blocks: [], db: { props: [
      { id: 'title', name: '이름', type: 'title' },
      { id: 'nt', name: '메모', type: 'text', desc: '  첫 줄\r\n<b>둘째</b> 줄  ' },
      { id: 'n', name: '점수', type: 'number' },
      { id: 'bad', name: '잘못', type: 'text', desc: 123 },
      { id: 'lg', name: '긴', type: 'text', desc: LONG },
      { id: 'd', name: '날짜', type: 'date' },
    ], views: [{ id: 'v1', type: 'table' }, { id: 'v2', type: 'form', form: { fields: [{ prop: 'nt' }, { prop: 'n', desc: '질문 도움말' }] } },
      { id: 'v3', type: 'timeline', date: 'd', timeline: { cols: ['nt', 'n'] } }] } },
    { id: 'r1', title: '하나', parent: 'T', blocks: [], props: { nt: 'x', n: 3, d: '2026-12-10' } },
  ] }), LONG)
  await page.waitForSelector('.db-table')

  // 불러올 때 정리: 앞뒤 공백 · CRLF, 글자가 아닌 값은 버리고, 280자에서 자른다
  eq('normalize: trimmed, CRLF → LF', (await P('nt')).desc, '첫 줄\n<b>둘째</b> 줄')
  ok(!('desc' in (await P('bad'))), 'normalize: non-string description dropped', await P('bad'))
  eq('normalize: cut at 280', (await P('lg')).desc.length, 280)
  ok(!('desc' in (await P('n'))), 'no description → no field')

  // 보기 모드 표 머리: 설명이 있는 열만 이름 뒤 ⓘ, 기본 말풍선(title) 대신 aria-description
  const th = (id) => `.db-th[data-prop="${id}"]`
  eq('view: info icon only where a description is set', await page.$$eval('.db-th .pdi', (xs) => xs.map((x) => x.closest('.db-th').dataset.prop)), ['nt', 'lg'])
  eq('view: header has aria-description, no title', await page.$eval(th('nt'), (e) => [e.getAttribute('aria-description'), e.hasAttribute('title')]), ['첫 줄\n<b>둘째</b> 줄', false])
  eq('view: header without description keeps its title', await page.$eval(th('n'), (e) => e.getAttribute('title')), '점수')
  // 마우스를 올리면 머리 위에 이름(굵게) + 설명 — 설명 글의 태그는 글자 그대로
  await page.hover(th('nt') + ' .pn')
  await page.waitForSelector('.hint-tip.pd')
  let t = await tip()
  eq('hover header: name bold + description as text', [t.b, t.text, t.bInText], ['메모', '첫 줄\n<b>둘째</b> 줄', false])
  const thr = await page.$eval(th('nt'), (e) => e.getBoundingClientRect().toJSON())
  ok(t.r.bottom <= thr.top + 1 && Math.abs(t.r.left - thr.left) < 2, 'hover header: tip sits above the header, left-aligned (like Notion)', { tip: t.r, th: thr })
  ok(await page.$eval('.hint-tip .pd-text', (e) => getComputedStyle(e).whiteSpace === 'pre-wrap'), 'tip keeps line breaks')
  await page.mouse.move(5, 500)
  await page.waitForFunction(() => !document.querySelector('.hint-tip'))
  // 보기 모드에서는 ⓘ를 눌러도(터치) 뜬다
  await page.click(th('nt') + ' .pdi')
  await page.waitForSelector('.hint-tip.pd')
  eq('view: clicking ⓘ shows the description', (await tip()).text, '첫 줄\n<b>둘째</b> 줄')
  ok(!(await page.$('.dbpop')), 'view: no property menu in view mode')
  await page.mouse.click(5, 500)

  // 양식(작성): 질문 설명이 없으면 속성 설명, 있으면 질문 설명
  await page.click('.db-tab[data-view="v2"]')
  await page.waitForSelector('.fm-card.fill')
  eq('form fill: help falls back to the property description', await page.$$eval('.fm-field', (xs) => xs.map((x) => [x.dataset.prop, (x.querySelector('.fm-help') || {}).textContent || null])), [['nt', '첫 줄\n<b>둘째</b> 줄'], ['n', '질문 도움말']])

  // 타임라인의 표 머리에도 ⓘ — 이 머리는 메뉴가 없어 누르면 설명
  await page.click('.db-tab[data-view="v3"]')
  await page.waitForSelector('.tl-sh .tl-c')
  eq('timeline table head: ⓘ only where set', await page.$$eval('.tl-sh .tl-c', (xs) => xs.map((x) => !!x.querySelector('.pdi'))), [false, true, false])
  await page.click('.tl-sh .tl-c .pdi')
  await page.waitForSelector('.hint-tip.pd')
  eq('timeline: clicking ⓘ shows the description', (await tip()).b, '메모')
  await page.mouse.click(5, 500)

  // 편집 모드
  await page.evaluate(() => window.offidia.setMode('edit'))
  await page.waitForSelector('body.editing')
  await page.click('.db-tab[data-view="v2"]')
  await page.click('.fm-mode[data-mode="build"]')
  await page.waitForSelector('.fm-card.build')
  eq('form build: question description shows the property description as placeholder', await page.$eval('.fm-q[data-prop="nt"] .fm-qd', (e) => [e.value, e.placeholder]), ['', '첫 줄 <b>둘째</b> 줄'])
  eq('form build: no property description → default placeholder', await page.$eval('.fm-q[data-prop="n"] .fm-qd', (e) => e.placeholder), '설명 (선택)')
  await page.click('.db-tab[data-view="v1"]')
  await page.waitForSelector('.db-table')

  // 속성 메뉴: ⓘ는 이름 칸 안, 설명이 있어도 처음엔 접혀 있다
  await page.click(th('nt') + ' .pn')
  await page.waitForSelector('.dbpop .pname')
  ok(await page.$eval('.dbpop .pname-wrap', (w) => !!w.querySelector('.pname') && !!w.querySelector('.pdesc-btn.on')), 'menu: ⓘ inside the name field, marked when set')
  ok(!(await page.$('.dbpop .pdesc')), 'menu: description box collapsed on open')
  const nameR = await page.$eval('.dbpop .pname', (e) => e.getBoundingClientRect().toJSON()), btnR = await page.$eval('.dbpop .pdesc-btn', (e) => e.getBoundingClientRect().toJSON())
  ok(btnR.right <= nameR.right && btnR.left > nameR.left + nameR.width / 2 && btnR.top >= nameR.top - 1 && btnR.bottom <= nameR.bottom + 1, 'menu: ⓘ sits at the right end inside the name field', { nameR, btnR })
  await page.hover('.dbpop .pdesc-btn')
  await page.waitForSelector('.hint-tip')
  t = await tip()
  eq('menu: hovering ⓘ shows the description (no name)', [t.b, t.text], [null, '첫 줄\n<b>둘째</b> 줄'])
  // 누르면 이름 아래 설명 칸이 펴지고 커서가 들어간다. Shift+Enter 줄바꿈, Enter 저장
  await page.click('.dbpop .pdesc-btn')
  await page.waitForSelector('.dbpop textarea.pdesc:focus')
  eq('menu: box has the description, max 280', await page.$eval('.dbpop .pdesc', (e) => [e.value, e.maxLength, e.placeholder]), ['첫 줄\n<b>둘째</b> 줄', 280, '설명 추가…'])
  ok(await page.$eval('.dbpop', (p) => { const a = p.querySelector('.property-name'), b = p.querySelector('.pdesc'); return a.nextElementSibling === b }), 'menu: box right under the name row')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('새 설명')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('둘째')
  eq('menu: Shift+Enter makes a new line (not saved yet)', [await page.$eval('.dbpop .pdesc', (e) => e.value), (await P('nt')).desc], ['새 설명\n둘째', '첫 줄\n<b>둘째</b> 줄'])
  await page.keyboard.press('Enter')
  eq('menu: Enter saves', (await P('nt')).desc, '새 설명\n둘째')
  ok(await page.$('.dbpop textarea.pdesc:focus'), 'menu: box stays open and focused after Enter')
  eq('header updated', await page.$eval(th('nt'), (e) => e.getAttribute('aria-description')), '새 설명\n둘째')
  // 저장하지 않고 바깥을 눌러 닫아도 남는다
  await page.keyboard.type(' 끝')
  await page.mouse.click(700, 800)
  await page.waitForFunction(() => !document.querySelector('.dbpop'))
  eq('outside click keeps the typed description', (await P('nt')).desc, '새 설명\n둘째 끝')

  // 설명 없는 속성: ⓘ 말풍선은 "속성 설명 추가", 쓰고 Esc로 닫아도 저장 → 머리에 ⓘ
  await page.click(th('n') + ' .pn')
  await page.waitForSelector('.dbpop .pname')
  ok(await page.$eval('.dbpop .pdesc-btn', (b) => !b.classList.contains('on')), 'menu: ⓘ not marked without a description')
  await page.hover('.dbpop .pdesc-btn')
  await page.waitForSelector('.hint-tip')
  eq('menu: hover ⓘ → "속성 설명 추가"', (await tip()).text, '속성 설명 추가')
  await page.click('.dbpop .pdesc-btn')
  await page.waitForSelector('.dbpop textarea.pdesc:focus')
  await page.keyboard.type('0~10 사이')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.dbpop'))
  eq('Esc keeps the typed description', (await P('n')).desc, '0~10 사이')
  ok(await page.$(th('n') + ' .pdi'), 'header gets ⓘ once a description is set')
  // 편집 모드에서 머리의 ⓘ를 누르면(노션처럼) 속성 메뉴
  await page.click(th('n') + ' .pdi')
  await page.waitForSelector('.dbpop .pname')
  ok(await page.$eval('.dbpop .pdesc-btn', (b) => b.classList.contains('on')), 'edit: clicking header ⓘ opens the property menu')
  // 지우면 필드가 없어지고 ⓘ도 사라진다
  await page.click('.dbpop .pdesc-btn')
  await page.waitForSelector('.dbpop textarea.pdesc:focus')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await page.keyboard.press('Enter')
  ok(!('desc' in (await P('n'))), 'clearing removes the field', await P('n'))
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !document.querySelector('.dbpop'))
  ok(!(await page.$(th('n') + ' .pdi')), 'header ⓘ gone after clearing')
  // 되돌리기
  await ev('undo(); renderAll()')
  eq('undo brings the description back', (await P('n')).desc, '0~10 사이')

  // 복제 · 유형 바꾸기에도 남는다
  await ev(`commit(() => duplicateProp('T', 'nt'))`)
  eq('duplicate keeps the description', (await T()).db.props.filter((p) => p.name.startsWith('메모')).map((p) => p.desc), ['새 설명\n둘째 끝', '새 설명\n둘째 끝'])
  await ev(`commit(() => { const d = dbPageOf('T'); convertProp(d, propById(d, 'nt'), 'number'); viewsAfterConvert(d, propById(d, 'nt')) })`)
  eq('type change keeps the description', [(await P('nt')).type, (await P('nt')).desc], ['number', '새 설명\n둘째 끝'])

  // 행 페이지: 속성 이름 뒤 ⓘ, 마우스를 올리면 이름 왼쪽에 말풍선(노션처럼)
  await page.evaluate(() => { location.hash = '#p/r1' })
  await page.waitForSelector('.db-prop[data-pid="nt"] .k')
  eq('row page: ⓘ only where set', await page.$$eval('.db-props .db-prop', (xs) => xs.filter((x) => ['nt', 'n', 'bad', 'lg'].includes(x.dataset.pid)).map((x) => [x.dataset.pid, !!x.querySelector('.k .pdi')])), [['nt', true], ['n', true], ['bad', false], ['lg', true]])
  ok(await page.$eval('.db-prop[data-pid="nt"] .k', (k) => !k.hasAttribute('title') && k.getAttribute('aria-description') === '새 설명\n둘째 끝'), 'row page: key has aria-description, no title')
  await page.hover('.db-prop[data-pid="nt"] .k .pn')
  await page.waitForSelector('.hint-tip.pd')
  t = await tip()
  const kr = await page.$eval('.db-prop[data-pid="nt"] .k', (e) => e.getBoundingClientRect().toJSON())
  eq('row page: tip = name + description', [t.b, t.text], ['메모', '새 설명\n둘째 끝'])
  ok(t.r.right <= kr.left + 1 || t.r.top >= kr.bottom - 1, 'row page: tip on the left (or below when there is no room)', { tip: t.r, k: kr })
  await page.mouse.move(5, 800)
  // 보기 모드에서는 ⓘ를 눌러 본다
  await page.evaluate(() => window.offidia.setMode('view'))
  await page.waitForFunction(() => !document.body.classList.contains('editing'))
  await page.waitForSelector('.db-prop[data-pid="nt"] .k .pdi')
  await page.click('.db-prop[data-pid="nt"] .k .pdi')
  await page.waitForSelector('.hint-tip.pd')
  eq('row page view mode: clicking ⓘ shows the description', (await tip()).text, '새 설명\n둘째 끝')
  await page.mouse.click(5, 800)

  // 저장 → 다시 불러오기
  const saved = await page.evaluate(() => JSON.stringify(window.offidia.doc()))
  await page.evaluate((s) => window.offidia.loadDoc(JSON.parse(s)), saved)
  eq('round trip keeps descriptions', (await T()).db.props.filter((p) => p.desc).map((p) => p.id).length, 4)

  // AI 도구: 읽기에 description, 만들기 · 고치기에서 쓰고 지우기
  eq('ai: read shows description', await ev(`aiPropInfo(propById(dbPageOf('T'), 'n'), dbPageOf('T')).description`), '0~10 사이')
  eq('ai: no description → no field', await ev(`'description' in aiPropInfo(propById(dbPageOf('T'), 'title'), dbPageOf('T'))`), false)
  eq('ai: schema has description', await ev(`AI_PROP_PARAMS.description.type`), 'string')
  const upd = (args) => ev(`(() => { const t = AI_TOOLS.find((x) => x.name === 'update_database_properties'); const r = t.prep(${JSON.stringify({ database_id: 'T', ...args })}); const prev = JSON.stringify(r.blocks); r.apply(); return prev })()`)
  const prev1 = await upd({ update: [{ property: '점수', description: '  1~5점\n소수 없음 ' }], add: [{ name: '담당', type: 'text', description: '이름만' }] })
  ok(/설명 → 1~5점 소수 없음/.test(prev1), 'ai: update preview mentions the description', prev1)
  eq('ai: update sets, add sets', [(await P('n')).desc, (await T()).db.props.find((p) => p.name === '담당').desc], ['1~5점\n소수 없음', '이름만'])
  const prev2 = await upd({ update: [{ property: '점수', description: '' }] })
  ok(/설명 지움/.test(prev2), 'ai: clear preview', prev2)
  ok(!('desc' in (await P('n'))), 'ai: "" removes the description')
  await upd({ update: [{ property: '담당', name: '담당자' }] })
  eq('ai: other updates keep the description', (await T()).db.props.find((p) => p.name === '담당자').desc, '이름만')

  ok(!errs.length, 'no console errors', errs.slice(0, 5))
  await H.closeAll()
})().catch(async (e) => { H.bump('EXC ' + (e && e.stack || e)); await H.closeAll() })
