// 데이터베이스 페이지 레이아웃(이슈 #6): 제목 아래 고정 속성(이름 숨기기) · 비어 있으면/항상 숨기기 → "속성 N개 더 보기" ·
// 이름 있는 섹션(접기) · 기본 섹션 순서 · 속성 아이콘 · 오른쪽 세부 정보 패널(좁으면 제목 아래, 숨기기/보기) ·
// 설정 팝오버 · 속성 메뉴의 "페이지에서" · 속성 지우기 · 정규화 · 초기화
const H = require('./lib/harness'), { chromium, ok } = H
H.prep({ 'test-ev.html': 'empty+hook' })
const path = require('path')
const V = (id, type, extra = {}) => ({ id, name: id, type, sorts: [], filters: [], hidden: [], widths: {}, ...extra })
const DOC = { format: 'offidia/notes', version: 1, docId: 'rl', title: 'X', home: 'home', pages: [
  { id: 'home', title: '홈', parent: null, blocks: [{ id: 'b1', type: 'database', db: 'T' }] },
  { id: 'T', title: '작업', parent: 'home', blocks: [], db: {
    props: [{ id: 'title', name: '이름', type: 'title' },
      { id: 'st', name: '상태', type: 'status', options: [{ id: 'o1', name: '대기', color: 'default', group: 'todo' }, { id: 'o2', name: '끝', color: 'green', group: 'done' }] },
      { id: 'dt', name: '마감', type: 'date' }, { id: 'n', name: '점수', type: 'number' }, { id: 'tx', name: '메모', type: 'text' },
      { id: 'ck', name: '확인', type: 'checkbox' }, { id: 'u', name: '주소', type: 'url' }],
    views: [V('v1', 'table')],
    layout: { pin: ['st', 'dt', 'zz', 'st'], hide: { tx: 'empty', u: 'always', title: 'always', no: 'empty' }, sections: [{ id: 'g1', name: '세부', props: ['n', 'st', 'zz'] }, { name: '', props: [] }], main: ['ck'], bogus: 1 } } },
  { id: 'r1', title: '하나', parent: 'T', props: { st: 'o1', n: 3 }, blocks: [{ id: 'x1', type: 'p', html: '본문' }] },
  { id: 'r2', title: '둘', parent: 'T', props: { tx: '메모 있음' }, blocks: [] },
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
  const J = async (s) => JSON.parse(await E(`JSON.stringify(${s})`))
  const w = (ms = 200) => page.waitForTimeout(ms)
  const doc = () => ev(() => offidia.doc())
  const pg = async (id) => (await doc()).pages.find((p) => p.id === id)
  const goTo = async (id) => { await ev((i) => { location.hash = '#p/' + i }, id); await w(300) }
  /** 지금 페이지의 모습: 고정 속성 · 속성 그룹 줄 · 섹션 · 더 보기 */
  const look = () => ev(() => {
    const pg = document.querySelector('.scroller > .page') || document.querySelector('.page')
    const pins = pg.querySelector('.page-head .db-pins')
    const grp = pg.querySelector(':scope > .db-props')
    return {
      pins: pins ? [...pins.querySelectorAll('.db-pin')].map((x) => x.dataset.pid) : [],
      pinLabels: pins ? [...pins.querySelectorAll('.db-pin .k')].filter((k) => getComputedStyle(k).display !== 'none').length : 0,
      main: grp ? [...grp.querySelectorAll(':scope > .db-prop')].map((x) => x.dataset.pid) : null,
      secs: grp ? [...grp.querySelectorAll('.db-sec')].map((s) => [s.querySelector('.db-sec-hd span').textContent, [...s.querySelectorAll('.db-prop')].map((x) => x.dataset.pid)]) : [],
      more: grp && grp.querySelector('.db-more-props') ? grp.querySelector('.db-more-props').textContent : '',
      panel: !!(grp && grp.classList.contains('row-panel')), withPanel: pg.classList.contains('with-panel'), narrow: pg.classList.contains('panel-narrow'),
      panelPos: grp ? getComputedStyle(grp).position : '', show: !!pg.querySelector('.row-panel-show'),
      icons: grp ? [...grp.querySelectorAll('.db-prop .k .pi')].filter((k) => getComputedStyle(k).display !== 'none').length : 0,
    }
  })
  try {
    ok(await ev((d) => offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    await ev(() => offidia.setMode('edit')); await w()
    // ---- 정규화: 없는 속성 · 겹침 · 제목 · 이상한 값은 걷고, 고정한 속성은 섹션에서 빠진다
    const L0 = (await pg('T')).db.layout
    ok(JSON.stringify(L0.pin) === '["st","dt"]' && JSON.stringify(L0.hide) === '{"tx":"empty","u":"always"}' && JSON.stringify(L0.sections.map((s) => s.props)) === '[["n"],[]]' && L0.sections[1].id && !('bogus' in L0) && JSON.stringify(L0.main) === '["ck"]', 'normalize layout', L0)
    // ---- 1. 행 페이지: 고정 · 기본 섹션 순서 · 섹션 · 숨김
    await goTo('r1')
    let lk = await look()
    ok(JSON.stringify(lk.pins) === '["st","dt"]' && lk.pinLabels === 2, 'pinned properties under the title with labels', lk)
    ok(JSON.stringify(lk.main) === '["ck"]' && JSON.stringify(lk.secs) === '[["세부",["n"]],["새 섹션",[]]]', 'main order (main first) and sections', lk)
    ok(/속성 2개 더 보기/.test(lk.more), 'empty text + always-hidden url collapse into "2 more"', lk.more)
    ok(await ev(() => document.querySelector('.page-head .db-pins .db-pin[data-pid="st"] .v').textContent.includes('대기')), 'pinned value shows the value')
    // 고정 속성 값 편집(상태 고르기)
    await page.click('.page-head .db-pins .db-pin[data-pid="dt"] .v'); await w(250)
    ok(await ev(() => !!document.querySelector('.dbpop')), 'clicking a pinned value opens its editor')
    await E('closePop()'); await w(100)
    // 더 보기 펼치기
    await page.click('.db-more-props'); await w(200)
    lk = await look()
    ok(/속성 2개 숨기기/.test(lk.more) && JSON.stringify(lk.main) === '["ck","tx","u"]', 'expand hidden properties', lk)
    await page.click('.db-more-props'); await w(200)
    // 섹션 접기
    await page.click('.db-sec[data-sec="g1"] .db-sec-hd'); await w(200)
    lk = await look()
    ok(JSON.stringify(lk.secs[0]) === '["세부",[]]' && await ev(() => document.querySelector('.db-sec[data-sec="g1"]').classList.contains('fold')), 'fold a section', lk)
    await page.click('.db-sec[data-sec="g1"] .db-sec-hd'); await w(200)
    // 비어 있지 않으면 보인다
    await goTo('r2')
    lk = await look()
    ok(JSON.stringify(lk.main) === '["ck","tx"]' && /속성 1개 더 보기/.test(lk.more), 'hide-when-empty shows a filled value', lk)
    // ---- 2. 속성 메뉴의 "페이지에서": 고정 해제 · 항상 숨기기 · 고정
    await goTo('r1')
    await page.click('.page-head .db-pins .db-pin[data-pid="dt"] .k'); await w(250)
    const sel = await ev(() => { const r = document.querySelector('.dbpop .rl-vis select'); return r && r.value })
    ok(sel === 'pin', 'property menu shows "pinned" for a pinned property', sel)
    await ev(() => { const s = document.querySelector('.dbpop .rl-vis select'); s.value = 'always'; s.dispatchEvent(new Event('change')) }); await w(250)
    await E('closePop()'); await w(100)
    let L1 = (await pg('T')).db.layout
    lk = await look()
    ok(JSON.stringify(L1.pin) === '["st"]' && L1.hide.dt === 'always' && JSON.stringify(lk.pins) === '["st"]' && /속성 3개 더 보기/.test(lk.more), 'menu: unpin + always hide', [L1, lk])
    await page.click('.scroller > .page > .db-props .db-prop[data-pid="ck"] .k'); await w(250)
    await ev(() => { const s = document.querySelector('.dbpop .rl-vis select'); s.value = 'pin'; s.dispatchEvent(new Event('change')) }); await w(250)
    await E('closePop()'); await w(100)
    lk = await look()
    ok(JSON.stringify(lk.pins) === '["st","ck"]' && !lk.main.includes('ck'), 'menu: pin moves it under the title', lk)
    // ---- 3. 설정 팝오버: 이름 숨기기 · 아이콘 · 섹션 추가/옮기기 · 순서
    await page.click('.db-layout-btn'); await w(250)
    ok(await ev(() => !!document.querySelector('.dbpop.row-layout-pop .rlay')), 'layout popover opens from the row page')
    // 속성 줄의 이름(PR #25): .dbpop의 max-width가 창 폭을 막고 이름 칸 기준이 0이라 선택 상자 옆에서 이름이 0px이던 문제
    const rlNames = await ev(() => ({ w: document.querySelector('.dbpop.row-layout-pop').offsetWidth,
      pn: [...document.querySelectorAll('.rlay .rl-prop .pn')].map((x) => [x.textContent, x.clientWidth, x.scrollWidth]) }))
    ok(rlNames.w > 340 && rlNames.pn.length > 1 && rlNames.pn.every(([, cw, sw]) => cw > 0 && sw <= cw), 'layout popover: wider than .dbpop cap, property names not clipped', rlNames)
    const tog = async (label) => { await ev((l) => { const c = [...document.querySelectorAll('.rlay label.ptog')].find((x) => x.textContent.includes(l)).querySelector('input'); c.click() }, label); await w(200) }
    await tog('속성 이름 보이기')
    await tog('속성 아이콘 보이기')
    lk = await look()
    ok(lk.pinLabels === 0 && lk.icons === 0, 'hide pin labels and property icons', lk)
    await tog('속성 이름 보이기'); await tog('속성 아이콘 보이기')
    await tog('모든 페이지를 전체 너비로')
    ok((await pg('T')).db.layout.fullWidth === true && await ev(() => document.querySelector('.scroller > .page').classList.contains('full-width')), 'full width for all pages of the database')
    await tog('모든 페이지를 전체 너비로')
    ok(await ev(() => !document.querySelector('.scroller > .page').classList.contains('full-width')), 'full width off again')
    // 점수(n)를 기본 섹션으로, 메모를 "세부"로
    const setSel = async (pid, idx, value) => { await ev(([p, i, v]) => { const s = document.querySelectorAll(`.rlay .rl-prop[data-pid="${p}"] select`)[i]; s.value = v; s.dispatchEvent(new Event('change')) }, [pid, idx, value]); await w(200) }
    await setSel('n', 0, '')
    await setSel('tx', 0, 'g1')
    L1 = (await pg('T')).db.layout
    ok(JSON.stringify(L1.sections[0].props) === '["tx"]', 'popover: move properties between sections', L1.sections)
    // 기본 섹션에서 점수를 위로
    const mainNow = await ev(() => [...document.querySelectorAll('.rlay .rl-prop')].map((x) => x.dataset.pid))
    await ev(() => document.querySelector('.rlay .rl-prop[data-pid="n"] button[title="위로"]').click()); await w(200)
    L1 = (await pg('T')).db.layout
    ok(L1.main.indexOf('n') >= 0 && L1.main.indexOf('n') < L1.main.indexOf('u'), 'popover: reorder in main section', [mainNow, L1.main])
    // 섹션 추가 · 이름
    const nSec = (await pg('T')).db.layout.sections.length
    await ev(() => [...document.querySelectorAll('.rlay button')].find((b) => /섹션 추가/.test(b.textContent)).click()); await w(200)
    ok((await pg('T')).db.layout.sections.length === nSec + 1, 'popover: add section')
    await ev(() => { const i = [...document.querySelectorAll('.rlay .rl-sec input')].pop(); i.value = '기타'; i.dispatchEvent(new Event('change')); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); i.blur() }); await w(200)
    ok((await pg('T')).db.layout.sections.slice(-1)[0].name === '기타', 'popover: rename section', (await pg('T')).db.layout.sections)
    // ---- 4. 세부 정보 패널: 넓으면 오른쪽, 좁으면 제목 아래
    await tog('오른쪽 세부 정보 패널에 두기')
    await E('closePop()'); await w(150)
    lk = await look()
    ok(lk.panel && lk.withPanel && !lk.narrow && lk.panelPos === 'absolute', 'panel on the right on a wide page', lk)
    const geo = await ev(() => { const p = document.querySelector('.scroller > .page > .row-panel').getBoundingClientRect(), b = document.querySelector('.scroller > .page > .blocks').getBoundingClientRect(); return { pl: p.left, br: b.right } })
    ok(geo.pl >= geo.br, 'panel does not overlap the page body', geo)
    await page.setViewportSize({ width: 900, height: 1000 }); await w(300)
    lk = await look()
    ok(lk.panel && lk.narrow && lk.panelPos !== 'absolute', 'narrow window: panel falls back under the title', lk)
    await page.setViewportSize({ width: 1600, height: 1000 }); await w(300)
    await page.click('.row-panel-x'); await w(250)
    lk = await look()
    ok(!lk.main && lk.show && !lk.withPanel, 'hide the panel → "세부 정보 보기"', lk)
    await page.click('.row-panel-show'); await w(250)
    lk = await look()
    ok(lk.panel && lk.withPanel, 'show the panel again', lk)
    // 가운데 창(좁음)에서도 제목 아래
    await goTo('T')
    await E(`openRow('r1', { dbId: 'T', viewId: '', mode: 'center' })`); await w(300)
    const pk = await ev(() => { const g = document.querySelector('.peek .page > .db-props'); const p = document.querySelector('.peek .page'); return { panel: g && g.classList.contains('row-panel'), narrow: p.classList.contains('panel-narrow'), pos: g && getComputedStyle(g).position, pins: !!document.querySelector('.peek .page-head .db-pins') } })
    ok(pk.panel && pk.narrow && pk.pos !== 'absolute' && pk.pins, 'center peek: panel stays under the title, pins shown', pk)
    await E('closePeek()'); await w(200)
    // ---- 5. 보기 설정 → 페이지 레이아웃: 첫 행을 가운데 창으로 열고 팝오버
    await E(`openRowLayout('T')`); await w(300)
    ok(await E('!!PEEK && PEEK.mode') === 'center' && await ev(() => !!document.querySelector('.dbpop.row-layout-pop')), 'layout from the DB opens a row in center peek with the popover')
    await E('closePop()'); await E('closePeek()'); await w(200)
    // ---- 6. 속성 지우기 · 초기화 · 실행 취소
    await E(`commit(() => deleteProp('T', 'st'))`)
    L1 = (await pg('T')).db.layout
    ok(!(L1.pin || []).includes('st') && !JSON.stringify(L1).includes('"st"'), 'delete property removes it from the layout', L1)
    await goTo('r1')
    await page.click('.db-layout-btn'); await w(250)
    await ev(() => document.querySelector('.rlay .rl-reset').click()); await w(250)
    ok(!('layout' in (await pg('T')).db), 'reset removes the layout')
    await E('closePop()'); await E('undo()'); await w(200)
    ok(!!(await pg('T')).db.layout, 'undo brings the layout back')
    // 보기 모드에서도 같은 모습(편집 단추 없음)
    await ev(() => offidia.setMode('view')); await w(200)
    ok(await ev(() => !document.querySelector('.db-layout-btn') && !!document.querySelector('.page-head .db-pins')), 'view mode: layout applied, no layout button')
    // 직렬화 왕복
    ok(await ev(() => { const a = offidia.serialize(); const before = JSON.stringify(offidia.doc().pages); offidia.loadDoc(a); return before === JSON.stringify(offidia.doc().pages) }), 'serialize → loadDoc roundtrip identical')
  } catch (e) { H.bump(); console.log('EXC ' + (e.stack || e.message).slice(0, 900)) }
  ok(errs.length === 0, 'no console errors', errs.slice(0, 6))
  console.log(H.fails() ? `FAILS ${H.fails()}` : 'ALL OK')
  await br.close(); process.exit(0)
})()
