// 데이터베이스 페이지 레이아웃(이슈 #6 · #18): 정규화(예전 panel: true 포함) · 행 페이지(고정 · 섹션 · 숨김 · 패널 · 모듈 · 탭) ·
// 속성 메뉴의 "페이지에서" · 노션식 레이아웃 편집기(임시본 · 취소 확인 · 적용 한 번에 · 되돌리기) — 제목 · 속성 그룹 · 모듈 · 끌기 ·
// 페이지 설정(구조 · 토론 · 아이콘 · 전체 너비 · 템플릿) · 탭 구조(데이터 소스 · 관계형 걸러 보기 · 새 관계형) · 복제 · 왕복
const H = require('./lib/harness'), { chromium, ok } = H
H.prep({ 'test-ev.html': 'empty+hook' })
const path = require('path')
const V = (id, type, extra = {}) => ({ id, name: id, type, sorts: [], filters: [], hidden: [], widths: {}, ...extra })
const DOC = { format: 'offidia/notes', version: 1, docId: 'rl', title: 'X', home: 'home', pages: [
  { id: 'home', title: '홈', parent: null, blocks: [{ id: 'b1', type: 'database', db: 'T' }, { id: 'b2', type: 'database', db: 'P' }, { id: 'b3', type: 'database', db: 'N' }] },
  { id: 'T', title: '작업', parent: 'home', blocks: [], db: {
    props: [{ id: 'title', name: '이름', type: 'title' },
      { id: 'st', name: '상태', type: 'status', options: [{ id: 'o1', name: '대기', color: 'default', group: 'todo' }, { id: 'o2', name: '끝', color: 'green', group: 'done' }] },
      { id: 'dt', name: '마감', type: 'date' }, { id: 'n', name: '점수', type: 'number' }, { id: 'tx', name: '메모', type: 'text' },
      { id: 'ck', name: '확인', type: 'checkbox' }, { id: 'u', name: '주소', type: 'url' }, { id: 'pj', name: '프로젝트', type: 'relation', db: 'P', pair: 'tk' }],
    views: [V('v1', 'table')],
    layout: { pin: ['st', 'dt', 'zz', 'st'], hide: { tx: 'empty', u: 'always', title: 'always', no: 'empty' }, sections: [{ id: 'g1', name: '세부', props: ['n', 'st', 'zz'] }, { name: '', props: [] }], main: ['ck', 'pj'], bogus: 1,
      page: ['zz', 'title'], side: 7, tabs: [{ db: '' }, 5], discuss: 'no', tabbed: 1 } } },
  { id: 'P', title: '프로젝트', parent: 'home', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'tk', name: '작업', type: 'relation', db: 'T', pair: 'pj' }], views: [V('pv', 'table')] } },
  { id: 'N', title: '노트', parent: 'home', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [V('nv', 'table')] } },
  { id: 'L', title: '예전', parent: 'home', blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'a', name: 'A', type: 'text' }], views: [V('lv', 'table')], layout: { panel: true, icons: false } } },
  { id: 'r1', title: '하나', parent: 'T', props: { st: 'o1', n: 3, pj: ['q1'] }, blocks: [{ id: 'x1', type: 'text', html: '본문' }] },
  { id: 'r2', title: '둘', parent: 'T', props: { tx: '메모 있음' }, blocks: [] },
  { id: 'q1', title: '가', parent: 'P', props: { tk: ['r1'] }, blocks: [] },
  { id: 'q2', title: '나', parent: 'P', props: {}, blocks: [] },
] }
;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1600, height: 1000 } })
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {} })
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|CORS/i.test(m.text())) errs.push('console: ' + m.text()) })
  await page.goto('file:///' + path.join(H.dir, 'test-ev.html').replace(/\\/g, '/'))
  const ev = (f, a) => page.evaluate(f, a)
  const E = (s) => page.evaluate((x) => window.__ev(x), s)
  const J = async (s) => JSON.parse(await E(`JSON.stringify(${s})`) || 'null')
  const w = (ms = 200) => page.waitForTimeout(ms)
  const doc = () => ev(() => offidia.doc())
  const pg = async (id) => (await doc()).pages.find((p) => p.id === id)
  const lay = async () => (await pg('T')).db.layout
  const goTo = async (id) => { await ev((i) => { location.hash = '#p/' + i }, id); await w(300) }
  const draft = () => J('LAY && LAY.draft')
  const isOpen = () => ev(() => !!document.getElementById('lay-ed'))
  /** 편집기 열기(행 페이지 머리의 단추) */
  const openEd = async () => { await page.hover('.scroller > .page .page-head'); await w(100); await page.click('.page-tools button[data-mo="tool:layout"]'); await w(300) }
  const mod = (key) => `#lay-ed .lay-mod[data-mod="${key}"]`
  const clickMod = async (key) => { await page.click(mod(key) + ' .lay-mod-hd', { position: { x: 60, y: 10 } }); await w(250) }
  const popBtnText = async (re) => { await ev((r) => [...document.querySelectorAll('.dbpop.lay-pop button')].find((b) => new RegExp(r).test(b.textContent)).click(), re); await w(250) }
  const menuItem = async (re) => { await ev((r) => [...document.querySelectorAll('.menu .item')].find((b) => new RegExp(r).test(b.textContent)).click(), re); await w(250) }
  /** 드래그: from 선택자의 손잡이를 to 좌표로 */
  const drag = async (from, to) => {
    const b = await page.locator(from).boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 12, { steps: 3 }); await page.mouse.move(to.x, to.y, { steps: 6 }); await page.mouse.up(); await w(450)
  }
  /** 지금 페이지의 모습 */
  const look = () => ev(() => {
    const pg = document.querySelector('.scroller > .page')
    const pins = pg.querySelector('.page-head .db-pins')
    const grp = pg.querySelector('.db-props.row-group'), panel = pg.querySelector(':scope > .row-panel')
    return {
      pins: pins ? [...pins.querySelectorAll('.db-pin')].map((x) => x.dataset.pid) : [],
      pinLabels: pins ? [...pins.querySelectorAll('.db-pin .k')].filter((k) => getComputedStyle(k).display !== 'none').length : 0,
      main: grp ? [...grp.querySelectorAll(':scope > .db-prop')].map((x) => x.dataset.pid) : null,
      secs: grp ? [...grp.querySelectorAll('.db-sec')].map((s) => [s.querySelector('.db-sec-hd span').textContent, [...s.querySelectorAll('.db-prop')].map((x) => x.dataset.pid)]) : [],
      more: grp && grp.querySelector('.db-more-props') ? grp.querySelector('.db-more-props').textContent : '',
      inPanel: !!(grp && grp.closest('.row-panel')), panel: !!panel, withPanel: pg.classList.contains('with-panel'), narrow: pg.classList.contains('panel-narrow'),
      panelPos: panel ? getComputedStyle(panel).position : '', show: pg.querySelector('.row-panel-show') ? pg.querySelector('.row-panel-show').textContent : '',
      icons: grp ? [...grp.querySelectorAll('.db-prop .k .pi')].filter((k) => getComputedStyle(k).display !== 'none').length : -1,
      mods: [...pg.querySelectorAll(':scope > .db-props.row-mod')].map((x) => x.dataset.mod),
      side: panel ? [...panel.querySelectorAll(':scope > .db-props')].map((x) => x.dataset.mod || 'group') : [],
      tabs: [...pg.querySelectorAll(':scope > .row-tabs .row-tab')].map((x) => x.dataset.tab),
      blocks: !!pg.querySelector(':scope > .blocks:not([hidden])'), tabview: !!pg.querySelector(':scope > .row-tabview'),
      full: pg.classList.contains('full-width'), comment: !!pg.querySelector('.page-tools button[data-mo="tool:comment"]'), layoutBtn: !!pg.querySelector('.page-tools button[data-mo="tool:layout"]'),
    }
  })
  try {
    ok(await ev((d) => offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    await ev(() => offidia.setMode('edit')); await w()
    // ---- 0. 정규화: 없는 속성 · 겹침 · 제목 · 이상한 값은 걷고, 고정한 속성은 섹션에서 빠진다. 예전 panel: true는 패널의 속성 그룹
    const L0 = await lay()
    ok(JSON.stringify(L0.pin) === '["st","dt"]' && JSON.stringify(L0.hide) === '{"tx":"empty","u":"always"}' && JSON.stringify(L0.sections.map((s) => s.props)) === '[["n"],[]]' && L0.sections[1].id && !('bogus' in L0) && JSON.stringify(L0.main) === '["ck","pj"]', 'normalize layout', L0)
    ok(!('page' in L0) && !('side' in L0) && !('tabs' in L0) && !('discuss' in L0) && !('tabbed' in L0), 'normalize: bad modules · tabs · flags dropped', L0)
    const LL = (await pg('L')).db.layout
    ok(JSON.stringify(LL) === '{"page":[],"side":["@group"],"icons":false}', 'legacy panel:true → side group (page keeps no group)', LL)
    // ---- 1. 행 페이지: 고정 · 섹션 밖 순서 · 섹션 · 숨김
    await goTo('r1')
    let lk = await look()
    ok(JSON.stringify(lk.pins) === '["st","dt"]' && lk.pinLabels === 2, 'pinned properties under the title with labels', lk)
    ok(JSON.stringify(lk.main) === '["ck","pj"]' && JSON.stringify(lk.secs) === '[["세부",["n"]],["새 섹션",[]]]', 'main order and sections', lk)
    ok(/속성 2개 더 보기/.test(lk.more) && lk.blocks && !lk.tabs.length && lk.layoutBtn, 'empty text + always-hidden url collapse into "2 more"; body shown; layout button', lk)
    await page.click('.db-more-props'); await w(200)
    lk = await look()
    ok(/속성 2개 숨기기/.test(lk.more) && JSON.stringify(lk.main) === '["ck","pj","tx","u"]', 'expand hidden properties', lk)
    await page.click('.db-more-props'); await w(200)
    await page.click('.db-sec[data-sec="g1"] .db-sec-hd'); await w(200)
    ok(await ev(() => document.querySelector('.db-sec[data-sec="g1"]').classList.contains('fold')), 'fold a section')
    await page.click('.db-sec[data-sec="g1"] .db-sec-hd'); await w(200)
    await goTo('r2')
    lk = await look()
    ok(JSON.stringify(lk.main) === '["ck","pj","tx"]' && /속성 1개 더 보기/.test(lk.more), 'hide-when-empty shows a filled value', lk)
    // ---- 2. 속성 메뉴의 "페이지에서": 고정 해제 · 항상 숨기기 · 고정
    await goTo('r1')
    await page.click('.page-head .db-pins .db-pin[data-pid="dt"] .k'); await w(250)
    ok(await ev(() => { const r = document.querySelector('.dbpop .rl-vis select'); return r && r.value }) === 'pin', 'property menu shows "pinned"')
    await ev(() => { const s = document.querySelector('.dbpop .rl-vis select'); s.value = 'always'; s.dispatchEvent(new Event('change')) }); await w(250)
    await E('closePop()'); await w(100)
    let L1 = await lay()
    ok(JSON.stringify(L1.pin) === '["st"]' && L1.hide.dt === 'always', 'menu: unpin + always hide', L1)
    // ---- 3. 레이아웃 편집기: 열기 · 임시본(문서는 그대로) · 취소 확인
    const before = JSON.stringify(await lay())
    await openEd()
    ok(await isOpen() && await E('LAY.rowId') === 'r1' && await ev(() => document.querySelector('#lay-ed .lay-preview').textContent.includes('하나')), 'editor opens from the row page head with this row as preview')
    ok(await ev(() => [...document.querySelectorAll('#lay-ed .lay-page > .lay-mod')].map((m) => m.dataset.mod).join()) === 'head,@group,discuss,content', 'canvas modules: title · group · discussion · content')
    // 제목: 고정 · 해제 · 라벨
    await clickMod('head')
    ok(await ev(() => document.querySelector(`#lay-ed .lay-mod[data-mod="head"]`).classList.contains('sel') && !!document.querySelector('.dbpop.lay-pop')), 'click a module: selected + settings popover')
    await page.click('.dbpop.lay-pop .lay-row[data-pid="ck"] .lay-ic'); await w(200)
    ok(JSON.stringify((await draft()).pin) === '["st","ck"]' && JSON.stringify(await lay()) === before, 'pin in the draft only (document unchanged)', await draft())
    await page.click('.dbpop.lay-pop .lay-opt .st-sw'); await w(200)
    ok((await draft()).pinLabels === false && await ev(() => document.querySelector('#lay-ed .db-pins').classList.contains('no-labels')), 'property labels off (preview follows)')
    // 고정 순서 끌기: 확인(ck)을 상태(st) 앞으로
    const stRow = await page.locator('.dbpop.lay-pop .lay-row[data-pid="st"]').boundingBox()
    await drag('.dbpop.lay-pop .lay-row[data-pid="ck"] .lay-grip', { x: stRow.x + 40, y: stRow.y + 3 })
    ok(JSON.stringify((await draft()).pin) === '["ck","st"]', 'drag to reorder pinned properties', (await draft()).pin)
    // 바뀐 것이 있으면 취소는 확인 → 삭제
    await page.click('#lay-ed .lay-cancel'); await w(250)
    ok(await ev(() => !!document.querySelector('.modal-back .modal')), 'cancel with changes asks first')
    await ev(() => [...document.querySelectorAll('.modal-back .modal button')].find((b) => b.textContent.includes('삭제')).click()); await w(300)
    ok(!(await isOpen()) && JSON.stringify(await lay()) === before && !(await E('LAY')), 'discard: editor closed, document unchanged')
    // 바뀐 것이 없으면 Esc로 바로 닫힌다
    await openEd()
    await page.keyboard.press('Escape'); await w(250)
    ok(!(await isOpen()), 'Escape closes a clean editor')
    // 편집기가 떠 있는 동안 아래 페이지의 단축키는 돌지 않는다(고른 행 지우기)
    await openEd()
    await E(`(DBSEL.db = 'T', DBSEL.lk = '', DBSEL.ids.add('r2'), 1)`)
    await page.focus(mod('@group')); await page.keyboard.press('Backspace'); await w(150)
    await ev(() => document.activeElement.blur()); await page.keyboard.press('Delete'); await w(150)
    ok(!!(await pg('r2')) && await isOpen(), 'keys in the editor do not reach the page (selected rows stay)')
    await E(`(DBSEL.ids.clear(), 1)`)
    await page.keyboard.press('Escape'); await w(250)
    // ---- 4. 속성 그룹: 섹션 추가(처음은 전부 · 다음은 맨 위 빈 섹션) · 이름 · 섹션 메뉴 · 눈 · 끌기 · 패널로
    await E(`commit(() => { const d = dbPageOf('T'); delete d.db.layout.sections; d.db.layout.main = ['pj', 'ck'] })`); await w(200)
    await openEd()
    await clickMod('@group')
    await page.click('.dbpop.lay-pop .lay-sec-add'); await w(250)
    let D = await draft()
    ok(D.sections.length === 1 && JSON.stringify(D.sections[0].props) === '["pj","ck","dt","n","tx","u"]' && !D.main && await ev(() => document.activeElement && document.activeElement.classList.contains('lay-sec-name')), 'first section takes every property, name field focused', D)
    await page.keyboard.press('Control+A'); await page.keyboard.type('기본'); await page.keyboard.press('Enter'); await w(250)
    await page.click('.dbpop.lay-pop .lay-sec-add'); await w(250)
    await page.keyboard.type('기타'); await page.click('.dbpop.lay-pop .lay-done'); await w(250)
    D = await draft()
    ok(JSON.stringify(D.sections.map((s) => [s.name, s.props.length])) === '[["기타",0],["기본",6]]', 'next section on top, empty; names', D.sections)
    // 메모(tx)를 "기타"로 끌기
    const empty = await page.locator('.dbpop.lay-pop .lay-list[data-sec]').first().boundingBox()
    await drag('.dbpop.lay-pop .lay-row[data-pid="tx"] .lay-grip', { x: empty.x + 60, y: empty.y + empty.height / 2 })
    D = await draft()
    ok(JSON.stringify(D.sections[0].props) === '["tx"]' && !D.sections[1].props.includes('tx'), 'drag a property into another section', D.sections)
    // 눈 메뉴: 점수(n) 항상 숨기기
    await page.click('.dbpop.lay-pop .lay-row[data-pid="n"] .lay-eye'); await w(200)
    await menuItem('^항상 숨기기')
    ok((await draft()).hide.n === 'always' && await ev(() => document.querySelector('#lay-ed .lay-mod[data-mod="@group"] .db-prop[data-pid="n"]').classList.contains('lay-hidden')), 'eye menu: always hide (shown faded in the editor)')
    // 섹션 메뉴: 아래로 이동 · 삭제(속성은 위 섹션으로)
    await page.click('.dbpop.lay-pop .lay-sec-btn'); await w(200)
    await menuItem('아래로 이동')
    D = await draft()
    ok(JSON.stringify(D.sections.map((s) => s.name)) === '["기본","기타"]', 'section menu: move down', D.sections)
    await ev(() => [...document.querySelectorAll('.dbpop.lay-pop .lay-sec-btn')].pop().click()); await w(200)
    await menuItem('삭제')
    D = await draft()
    ok(D.sections.length === 1 && D.sections[0].props.includes('tx'), 'section menu: delete keeps properties', D.sections)
    // ---- 5. 모듈: + 로 속성 모듈 · 패널로 · 위/아래 · 레이아웃에서 제거 · 끌기
    await E('closePop()'); await w(100)
    await page.click('#lay-ed .lay-page .lay-ins.last .lay-ins-btn'); await w(250)
    ok(await ev(() => !document.querySelector('.dbpop.lay-pop .lay-pick[data-pid="title"]') && !!document.querySelector('.dbpop.lay-pop .lay-pick[data-pid="st"]')), 'add list: existing properties incl. pinned, no title')
    await page.click('.dbpop.lay-pop .lay-pick[data-pid="u"]'); await w(250)
    D = await draft()
    ok(JSON.stringify(D.page) === '["@group","u"]' && !D.sections[0].props.includes('u') && await ev(() => !!document.querySelector('#lay-ed .lay-mod[data-mod="u"]')), 'property becomes its own module (leaves the group)', D)
    await clickMod('u')
    await popBtnText('위로 이동')
    ok(JSON.stringify((await draft()).page) === '["u","@group"]', 'module: move up')
    await popBtnText('패널로 옮기기')
    D = await draft()
    ok(JSON.stringify(D.side) === '["u"]' && JSON.stringify(D.page || ['@group']) === '["@group"]', 'module: move to panel', D)
    // 속성 그룹을 패널로 끌기(u 아래)
    await E('closePop()'); await w(100)
    const uBox = await page.locator(mod('u')).boundingBox()
    await drag(mod('@group') + ' .lay-grip', { x: uBox.x + uBox.width / 2, y: uBox.y + uBox.height + 4 })
    D = await draft()
    ok(JSON.stringify(D.side) === '["u","@group"]' && JSON.stringify(D.page) === '[]', 'drag the group into the panel', D)
    await clickMod('u')
    await popBtnText('레이아웃에서 제거')
    D = await draft()
    ok(JSON.stringify(D.side) === '["@group"]' && D.sections[0].props.includes('u'), 'remove from layout → back to the group', D)
    // 토론 · 콘텐츠: 둘 사이에서만
    await clickMod('discuss')
    await menuItem('아래로 이동')
    ok((await draft()).bottom === 'content' && await ev(() => [...document.querySelectorAll('#lay-ed .lay-page > .lay-mod')].map((m) => m.dataset.mod).slice(-2).join()) === 'content,discuss', 'discussion below content')
    // ---- 6. 페이지 설정: 토론 끄기 · 아이콘 · 전체 너비 · 템플릿
    const sw = async (label) => { await ev((l) => [...document.querySelectorAll('#lay-ed .lay-opt')].find((x) => x.firstChild.textContent === l).querySelector('.st-sw').click(), label); await w(200) }
    await sw('페이지 토론'); await sw('속성 아이콘'); await sw('전체 너비'); await sw('데이터베이스 템플릿')
    D = await draft()
    ok(D.discuss === false && D.icons === false && D.fullWidth === true && D.tpl === false && await ev(() => !document.querySelector('#lay-ed .lay-mod[data-mod="discuss"]')), 'page settings switches', D)
    // 적용: 한 번에, 실행 취소 한 번
    const applied = JSON.stringify(D)
    await page.click('#lay-ed .lay-apply'); await w(400)
    ok(!(await isOpen()) && JSON.stringify(await lay()) === applied, 'apply puts the draft into the document', await lay())
    lk = await look()
    ok(lk.panel && lk.inPanel && lk.withPanel && lk.panelPos === 'absolute' && lk.full && lk.icons === 0 && !lk.comment && lk.show === '세부 정보 숨기기', 'applied: group in the right panel, full width, no icons, no discussion button', lk)
    await E('undo()'); await w(250)
    ok(JSON.stringify(await lay()) !== applied && !(await look()).panel, 'one undo restores the previous layout')
    await E('redo()'); await w(250)
    // 패널: 좁으면 제목 아래 · 숨기기/보기 · 가운데 창
    await page.setViewportSize({ width: 900, height: 1000 }); await w(300)
    lk = await look()
    ok(lk.panel && lk.narrow && lk.panelPos !== 'absolute', 'narrow window: panel falls back under the title', lk)
    await page.setViewportSize({ width: 1600, height: 1000 }); await w(300)
    await page.click('.row-panel-x'); await w(250)
    lk = await look()
    ok(!lk.panel && lk.show === '세부 정보 보기' && !lk.withPanel, 'hide the panel → "세부 정보 보기"', lk)
    await page.click('.row-panel-show'); await w(250)
    ok((await look()).panel, 'show the panel again')
    await goTo('T')
    await E(`openRow('r1', { dbId: 'T', viewId: '', mode: 'center' })`); await w(300)
    const pk = await ev(() => { const p = document.querySelector('.peek .page'); return { panel: !!p.querySelector(':scope > .row-panel .row-group'), narrow: p.classList.contains('panel-narrow'), pins: !!p.querySelector('.page-head .db-pins') } })
    ok(pk.panel && pk.narrow && pk.pins, 'center peek: panel under the title, pins shown', pk)
    await E('closePeek()'); await w(200)
    // ---- 7. 탭 구조: 데이터 소스 연결(기존 관계형으로 걸러 보기) · 새 관계형
    await goTo('T')
    await E('openMoreMenu(document.body)'); await w(200)
    await menuItem('레이아웃 사용자 지정')
    ok(await isOpen() && await E('LAY.rowId') === 'r1', 'editor opens from the database page menu with the first row')
    await page.click('#lay-ed .lay-card:nth-child(2)'); await w(200)
    ok((await draft()).tabbed === true && await ev(() => !!document.querySelector('#lay-ed .lay-tabs')), 'tabbed structure shows the tab bar')
    await page.click('#lay-ed .lay-tab-add'); await w(250)
    await page.click('.dbpop .oi:has-text("프로젝트")'); await w(300)
    ok(await ev(() => document.querySelector('.dbpop.lay-pop select').value) === 'tk', 'new tab: existing relation preselected')
    await page.click('.dbpop.lay-pop .lay-go'); await w(300)
    D = await draft()
    const t1 = D.tabs[0]
    ok(D.tabs.length === 1 && t1.db === 'P' && t1.rel === 'tk' && t1.views.length === 1 && await E('LAY.tab') === t1.id, 'tab added and shown', D.tabs)
    ok(await ev(() => [...new Set([...document.querySelectorAll('#lay-ed .row-tabview .db [data-row]')].map((x) => x.dataset.row))].join()) === 'q1', 'tab preview: only rows related to the preview row')
    await page.click('#lay-ed .lay-tab-add'); await w(250)
    await page.click('.dbpop .oi:has-text("노트")'); await w(300)
    await ev(() => { const s = document.querySelector('.dbpop.lay-pop select'); s.value = '@new'; s.dispatchEvent(new Event('change')) }); await w(100)
    await page.fill('.dbpop.lay-pop .pname', '메모들'); await page.click('.dbpop.lay-pop .lay-go'); await w(300)
    ok((await draft()).tabs[1].relNew === true && (await draft()).tabs[1].name === '메모들', 'second tab with a new relation (draft)')
    await page.click('#lay-ed .lay-apply'); await w(400)
    L1 = await lay()
    const nRel = (await pg('N')).db.props.find((p) => p.type === 'relation'), tPair = (await pg('T')).db.props.find((p) => p.type === 'relation' && p.db === 'N')
    ok(L1.tabs.length === 2 && !L1.tabs[1].relNew && nRel && L1.tabs[1].rel === nRel.id && nRel.db === 'T' && tPair && tPair.pair === nRel.id, 'apply: new two-way relation made for the tab', [L1.tabs, nRel, tPair])
    await goTo('r1')
    lk = await look()
    ok(JSON.stringify(lk.tabs) === JSON.stringify(['', t1.id, L1.tabs[1].id]) && lk.blocks && !lk.tabview, 'row page: tab bar, content tab first', lk)
    await page.click(`.row-tabs .row-tab[data-tab="${t1.id}"]`); await w(300)
    lk = await look()
    ok(lk.tabview && !lk.blocks && await ev(() => [...new Set([...document.querySelectorAll('.row-tabview .db [data-row]')].map((x) => x.dataset.row))].join()) === 'q1', 'tab view shows related rows only, body hidden', lk)
    const vid = L1.tabs[0].views[0].id
    const nid = await E(`addRow('P', '${vid}').id`); await w(250)
    ok(JSON.stringify((await pg(nid)).props.tk) === '["r1"]' && (await pg('r1')).props.pj.includes(nid), 'a row added in the tab is related to this page (both ways)', (await pg(nid)).props)
    // 다른 행에서는 그 행과 이어진 것만
    await goTo('r2'); await w(100)
    ok(await ev(() => document.querySelectorAll('.row-tabview .db [data-row]').length) === 0, 'tab view on another row: no related rows')
    await page.click('.row-tabs .row-tab[data-tab=""]'); await w(250)
    // ---- 8. 복제: 탭 id는 문서 안에서 하나뿐 · 보기 설정 왕복
    await E(`duplicatePage('T')`); await w(300)
    const copies = (await doc()).pages.filter((p) => p.db && p.id !== 'T' && p.title.startsWith('작업'))
    const ids = (await doc()).pages.flatMap((p) => (p.db && p.db.layout && p.db.layout.tabs || []).map((t) => t.id))
    ok(copies.length === 1 && copies[0].db.layout.tabs.length === 2 && new Set(ids).size === ids.length, 'duplicated database: tab ids stay unique', ids)
    // ---- 9. 되돌리기(적용 메뉴) · 속성 지우기 · 보기 모드 · 왕복
    await goTo('r1')
    await openEd()
    await page.click('#lay-ed .lay-apply-more'); await w(200)
    await menuItem('원래 페이지 레이아웃으로')
    ok(!(await isOpen()) && !('layout' in (await pg('T')).db), 'revert to the original layout (applied at once)')
    await E('undo()'); await w(250)
    ok(!!(await lay()) && (await lay()).tabs.length === 2, 'undo brings the layout back')
    await E(`commit(() => deleteProp('T', 'st'))`); await w(200)
    ok(!JSON.stringify(await lay()).includes('"st"'), 'delete property removes it from the layout')
    // 편집기 안의 속성 메뉴에는 "페이지에서"가 없다(편집기가 맡는다)
    await openEd()
    await clickMod('head')
    await page.click('.dbpop.lay-pop .lay-row[data-pid="dt"] .lay-ic'); await w(200)
    await E(`openPropMenu('T', 'dt', document.querySelector('${mod('head')}'), null)`); await w(250)
    ok(await ev(() => !!document.querySelector('.dbpop') && !document.querySelector('.dbpop .rl-vis')), 'property menu inside the editor has no page-visibility select')
    await E('closePop()'); await page.click('#lay-ed .lay-cancel'); await w(250)
    await ev(() => [...document.querySelectorAll('.modal-back .modal button')].find((b) => b.textContent.includes('삭제')).click()); await w(300)
    await ev(() => offidia.setMode('view')); await w(250)
    lk = await look()
    ok(!lk.layoutBtn && lk.tabs.length === 3 && lk.panel, 'view mode: layout applied, no layout button', lk)
    ok(await ev(() => { const a = offidia.serialize(); const b = JSON.stringify(offidia.doc().pages); offidia.loadDoc(a); return b === JSON.stringify(offidia.doc().pages) }), 'serialize → loadDoc roundtrip identical')
  } catch (e) { H.bump(); console.log('EXC ' + (e.stack || e.message).slice(0, 900)) }
  ok(errs.length === 0, 'no console errors', errs.slice(0, 6))
  console.log(H.fails() ? `FAILS ${H.fails()}` : 'ALL OK')
  await br.close(); process.exit(0)
})()
