// 버튼 블록의 노션식 단계(이슈 #27): 예전 단계 바꾸기 · 페이지 추가(속성 값) · 조건에 맞는 DB 페이지 편집 · 확인 창 ·
// 만든 페이지 열기 · 행 페이지 안의 버튼("이 페이지" = 그 행) · 실행 취소 · 보기 모드 · 설정 창 · 속성 이름 바꾸기/지우기 · 복제
const H = require('./lib/harness'), { chromium, ok } = H
H.prep({ 'test-ev.html': 'empty+hook' })
const path = require('path')
const V = (id, type, extra = {}) => ({ id, name: id, type, sorts: [], filters: [], hidden: [], widths: {}, ...extra })
const DOC = { format: 'offidia/notes', version: 1, docId: 'bb', title: 'X', home: 'home', pages: [
  { id: 'home', title: '홈', parent: null, blocks: [
    { id: 'tb', type: 'database', db: 'T' },
    // 예전 모양: 행 추가(열기) · URL · 페이지 열기 · 삽입(편집 중) — addrow가 두 단계가 되어 편집 중인 번호가 3 → 4
    { id: 'lg', type: 'button', label: '예전', actions: [
      { type: 'addrow', db: 'T', title: '새 {{date}}', open: true }, { type: 'url', url: 'example.com/a' }, { type: 'open', page: 'other' },
      { type: 'insert', where: 'below', blocks: [{ id: 'x1', type: 'p', html: '삽입' }] }], editing: 3 },
    { id: 'lgk', type: 'p', html: '펼친 템플릿', indent: 1 },
    { id: 'nb', type: 'button', label: '일 만들기', actions: [
      { id: 'a', type: 'add', db: 'T', sets: [{ prop: 'title', value: '일 {{date}}' }, { prop: 'st', value: 'o2' }, { prop: 'ck', value: 'true' }, { prop: 'prj', value: ['p1'] }] },
      { id: 'e', type: 'edit', target: 'db', db: 'T', where: [{ prop: 'ck', op: 'checked', value: '' }], sets: [{ prop: 'n', value: '+1' }] },
      { id: 'c', type: 'confirm', text: '열까요?', ok: '열기', cancel: '그만' },
      { id: 'o', type: 'open', target: 'made', from: 'a' }] },
    { id: 'end', type: 'p', html: '끝' },
  ] },
  { id: 'other', title: '다른', parent: null, blocks: [] },
  { id: 'T', title: '작업', parent: 'home', blocks: [], db: {
    props: [{ id: 'title', name: '이름', type: 'title' },
      { id: 'st', name: '상태', type: 'status', options: [{ id: 'o1', name: '대기', color: 'default', group: 'todo' }, { id: 'o2', name: '진행', color: 'blue', group: 'doing' }, { id: 'o3', name: '끝', color: 'green', group: 'done' }] },
      { id: 'ck', name: '체크', type: 'checkbox' }, { id: 'n', name: '수', type: 'number' }, { id: 'txt', name: '메모', type: 'text' },
      { id: 'prj', name: '프로젝트', type: 'relation', db: 'P' }],
    views: [V('v1', 'table')] } },
  { id: 'P', title: '프로젝트', parent: null, blocks: [], db: { props: [{ id: 'title', name: '이름', type: 'title' }], views: [V('pv', 'table')] } },
  { id: 'L', title: '기록', parent: null, blocks: [], db: {
    props: [{ id: 'title', name: '이름', type: 'title' }, { id: 'task', name: '작업', type: 'relation', db: 'T' }], views: [V('lv', 'table')] } },
  // 행 페이지 안의 버튼: "이 페이지"는 그 행
  { id: 't1', title: '알파', parent: 'T', props: { n: 1 }, blocks: [
    { id: 'rb', type: 'button', label: '끝내기', actions: [
      { id: 'e1', type: 'edit', target: 'this', sets: [{ prop: 'st', value: 'o3' }, { prop: 'txt', value: '{{이름}} 끝' }] },
      { id: 'a1', type: 'add', db: 'L', sets: [{ prop: 'title', value: '{{이름}} 기록' }, { prop: 'task', src: 'this' }] },
      { id: 'i1', type: 'icon', target: 'this', icon: '✅' }] }] },
  { id: 't2', title: '베타', parent: 'T', props: { n: 5, ck: true }, blocks: [] },
  { id: 'p1', title: '하나', parent: 'P', props: {}, blocks: [] },
] }
;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ viewport: { width: 1400, height: 1000 } })
  await ctx.addInitScript(() => { delete window.showOpenFilePicker; try { delete Window.prototype.showOpenFilePicker } catch {} })
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = []
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')))
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR|favicon|CORS/i.test(m.text())) errs.push('console: ' + m.text()) })
  await page.goto('file:///' + path.join(H.dir, 'test-ev.html').replace(/\\/g, '/'))
  const ev = (f, a) => page.evaluate(f, a)
  const E = (s) => page.evaluate((x) => window.__ev(x), s)
  const w = (ms = 200) => page.waitForTimeout(ms)
  const doc = () => ev(() => offidia.doc())
  const pg = async (id) => (await doc()).pages.find((p) => p.id === id)
  const goTo = async (id) => { await ev((i) => { location.hash = '#p/' + i }, id); await w(300) }
  const rowsOf = async (db) => (await doc()).pages.filter((p) => p.parent === db)
  const undo = async () => { await page.keyboard.press('Escape'); await ev(() => document.activeElement && document.activeElement.blur()); await page.keyboard.press('Control+z'); await w(250) }
  const today = new Date(), z = (n) => String(n).padStart(2, '0'), ymd = `${today.getFullYear()}-${z(today.getMonth() + 1)}-${z(today.getDate())}`
  try {
    ok(await ev((d) => offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    await ev(() => offidia.setMode('edit')); await w()
    await goTo('home')
    // ---- 1. 예전 단계 바꾸기
    const lg = (await pg('home')).blocks.find((b) => b.id === 'lg')
    ok(JSON.stringify(lg.actions.map((a) => a.type + (a.target ? ':' + a.target : ''))) === '["add","open:made","open:url","open:page","insert"]', 'legacy steps → add · open made · open url · open page · insert', lg.actions)
    ok(lg.actions[0].sets[0].prop === 'title' && lg.actions[0].sets[0].value === '새 {{date}}' && lg.actions[1].from === lg.actions[0].id && lg.actions[1].how === 'full', 'legacy addrow: title → value, open made full page', lg.actions.slice(0, 2))
    ok(lg.actions[2].url === 'https://example.com/a' && lg.actions[3].page === 'other' && lg.editing === 4 && new Set(lg.actions.map((a) => a.id)).size === 5, 'legacy url/open kept · editing index follows · unique ids', [lg.actions[2].url, lg.editing])
    ok(await page.locator('.ubtn').evaluateAll((els) => els.map((e) => e.title)).then((t) => /페이지 추가/.test(t[1]) && /조건 1개/.test(t[1]) && /확인/.test(t[1])), 'tooltip lists the steps')
    // ---- 2. 행이 아닌 페이지의 버튼: 페이지 추가(속성 값) → 조건에 맞는 DB 페이지 편집 → 확인 창(취소) → 열기는 안 함
    const n0 = (await rowsOf('T')).length
    await page.locator('.blk[data-id=nb] .ubtn').click(); await w(300)
    ok(await page.locator('.modal').filter({ hasText: '열까요?' }).count() === 1, 'confirm dialog shows the message')
    await page.locator('.modal .acts button', { hasText: '그만' }).click(); await w(300)
    let T = await rowsOf('T')
    const made = T.find((p) => !['t1', 't2'].includes(p.id))
    ok(T.length === n0 + 1 && made && made.title === '일 ' + ymd && made.props.st === 'o2' && made.props.ck === true && JSON.stringify(made.props.prj) === '["p1"]', 'add step: page with title ({{date}}) · status · checkbox · relation', made)
    ok((await pg('t2')).props.n === 6 && made.props.n === 1 && (await pg('t1')).props.n === 1, 'edit pages in DB: only checked rows (the new one too) got +1')
    ok(await ev(() => location.hash) === '#p/home', 'cancelled confirm: the open step did not run')
    // ---- 3. 확인 창 앞까지가 실행 취소 한 번
    await undo()
    ok((await rowsOf('T')).length === n0 && (await pg('t2')).props.n === 5, 'one undo reverts add + edit', [(await rowsOf('T')).length, (await pg('t2')).props.n])
    // ---- 4. 확인 → 만든 페이지를 전체 페이지로
    await page.locator('.blk[data-id=nb] .ubtn').click(); await w(300)
    await page.locator('.modal .acts button', { hasText: '열기' }).click(); await w(400)
    T = await rowsOf('T')
    const made2 = T.find((p) => !['t1', 't2'].includes(p.id))
    ok(made2 && await ev(() => location.hash) === '#p/' + made2.id, 'confirmed: opens the page made in step 1 (full page)', await ev(() => location.hash))
    await undo(); await goTo('home')
    // ---- 5. 행 페이지 안의 버튼: 이 페이지 편집({{이름}}) · 관계형 = 이 페이지 · 아이콘
    await goTo('t1')
    await page.locator('.blk[data-id=rb] .ubtn').click(); await w(300)
    const t1 = await pg('t1'), log = (await rowsOf('L'))[0]
    ok(t1.props.st === 'o3' && t1.props.txt === '알파 끝' && t1.icon === '✅', 'row page button: edits this row ({{이름}}) and its icon', [t1.props, t1.icon])
    ok(log && log.title === '알파 기록' && JSON.stringify(log.props.task) === '["t1"]', 'row page button: add with relation = this page', log)
    await undo()
    ok(!(await pg('t1')).props.st && !(await rowsOf('L')).length && !(await pg('t1')).icon, 'row page button: one undo')
    // ---- 6. 보기 모드에서는 막는다
    await ev(() => offidia.setMode('view')); await w()
    await page.locator('.blk[data-id=rb] .ubtn').click(); await w(200)
    ok((await page.locator('.toast').last().innerText()).includes('편집 모드') && !(await pg('t1')).props.st, 'view mode: changing button blocked')
    await ev(() => offidia.setMode('edit')); await w()
    // ---- 7. 설정 창(행 페이지): 이 페이지 · 관계형 대상 · 복사 · 수식
    await page.locator('.blk[data-id=rb]').hover(); await page.locator('.blk[data-id=rb] .ubtn-cfg').click(); await w(200)
    const heads = await page.locator('.bcfg-step .hd b').allInnerTexts()
    ok(heads.join('|') === '속성 편집|페이지 추가|페이지 아이콘 바꾸기', 'row dialog: step titles', heads)
    const tOpts = await page.locator('.bcfg-step').first().locator('.dbb-line select').first().evaluate((s) => [...s.options].map((o) => o.value))
    ok(tOpts.includes('this') && tOpts.includes('rel:prj') && tOpts.includes('db'), 'row dialog: edit targets include this page and its relations', tOpts)
    const srcOpts = await page.locator('.bcfg-step').first().locator('.dbb-src').first().evaluate((s) => [...s.options].map((o) => o.value))
    ok(srcOpts.includes('copy') && srcOpts.includes('fx'), 'row dialog: copy / formula sources', srcOpts)
    const adds = await page.locator('.bcfg-adds .mini.add').allInnerTexts()
    ok(adds.length === 7 && /블록 삽입/.test(adds[0]) && /새 하위 페이지 만들기/.test(adds[3]), 'dialog: block steps + database steps', adds)
    await page.locator('.modal .acts button', { hasText: '취소' }).click(); await w(150)
    // ---- 8. 설정 창(보통 페이지): "이 페이지"가 없고 새 편집 단계는 DB 대상 · 저장 왕복
    await goTo('home')
    await page.locator('.blk[data-id=end]').click()
    await page.locator('.blk[data-id=nb]').hover(); await page.locator('.blk[data-id=nb] .ubtn-cfg').click(); await w(200)
    const hOpts = await page.locator('.bcfg-step[data-type=edit] .dbb-line select').first().evaluate((s) => [...s.options].map((o) => o.value))
    ok(!hOpts.includes('this') && hOpts.includes('made:a') && hOpts.includes('db'), 'page dialog: no "this page" for edit, made page offered', hOpts)
    const hSrc = await page.locator('.bcfg-step[data-type=add] .dbb-src').first().evaluate((s) => [...s.options].map((o) => o.value))
    ok(!hSrc.includes('copy') && !hSrc.includes('fx'), 'page dialog: no copy / formula (no clicked row)', hSrc)
    await page.locator('.bcfg-adds .mini.add', { hasText: '속성 편집' }).click(); await w(150)
    const last = page.locator('.bcfg-step').last()
    ok(await last.locator('.dbb-line select').first().inputValue() === 'db' && await last.locator('.dbb-where').count() === 1, 'new edit step on a page: targets database pages with conditions')
    await page.locator('.bcfg-adds .mini.add', { hasText: '블록 삽입' }).click(); await w(150)
    await page.locator('.modal .acts button.primary').click(); await w(250)
    let nb = (await pg('home')).blocks.find((b) => b.id === 'nb')
    ok(nb.actions.length === 6 && nb.actions[4].type === 'edit' && nb.actions[4].target === 'db' && nb.actions[4].db === 'T' && nb.actions[5].type === 'insert' && new Set(nb.actions.map((a) => a.id)).size === 6, 'saved: new steps with ids', nb.actions.map((a) => [a.id, a.type, a.target]))
    // ---- 9. 속성 이름 바꾸기 · 지우기를 버튼 블록도 따라간다
    await E(`commit(() => renameProp(dbPageOf('T'), propById(dbPageOf('T'), 'title'), '제목'))`)
    ok((await pg('t1')).blocks[0].actions[0].sets[1].value === '{{제목}} 끝', 'rename: {{name}} in a row page button follows')
    await E(`commit(() => deleteProp('T', 'ck'))`)
    nb = (await pg('home')).blocks.find((b) => b.id === 'nb')
    ok(!nb.actions[0].sets.some((s) => s.prop === 'ck') && !nb.actions[1].where.length, 'delete: sets and conditions that used it are dropped', nb.actions.slice(0, 2))
    // ---- 10. 복제: 함께 복제된 DB를 가리킨다
    const before = new Set((await doc()).pages.map((p) => p.id))
    await E(`duplicatePage('home')`); await w(300)
    const after = (await doc()).pages.filter((p) => !before.has(p.id))
    const cHome = after.find((p) => p.title.startsWith('홈')), cT = after.find((p) => p.db), cnb = cHome && cHome.blocks.find((b) => b.type === 'button' && b.label === '일 만들기')
    ok(cT && cnb && cnb.actions[0].db === cT.id && cnb.actions[1].db === cT.id && JSON.stringify(cnb.actions[0].sets.find((s) => s.prop === 'prj').value) === '["p1"]', 'duplicate: button block steps follow the copied DB, other ids stay', cnb && cnb.actions.slice(0, 2))
  } catch (e) { H.bump(); console.log('EXC ' + (e.stack || e.message).slice(0, 900)) }
  ok(errs.length === 0, 'no console errors', errs.slice(0, 6))
  console.log(H.fails() ? `FAILS ${H.fails()}` : 'ALL OK')
  await br.close(); process.exit(0)
})()
