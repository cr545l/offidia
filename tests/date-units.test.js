// 날짜 단위(이슈 #35): 날 대신 주 · 월 · 분기 · 연. 값은 그 기간('시작/끝') 그대로, 단위는 row.dateUnit에 따로 적고
// 기간이 그 단위의 정확한 한 칸일 때만 유효하다(db-date-units.js).
const H = require('./lib/harness'), { chromium, ok, eq } = H
H.prep({ 'u.html': 'empty+hook' })

const row = (id, title, d, extra) => ({ id, title, parent: 'T', blocks: [], props: d ? { d } : {}, ...extra })
const DOC = { format: 'offidia/notes', version: 1, title: 'U', home: 'h', pages: [
  { id: 'h', title: 'Home', icon: '', parent: null, blocks: [{ id: 'b2', type: 'database', db: 'T' }] },
  { id: 'T', title: 'Tasks', parent: 'h', blocks: [], db: { props: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'd', name: 'Due', type: 'date' }, { id: 'e', name: 'Other', type: 'date' }], views: [
    { id: 'v1', name: 'Table', type: 'table' },
  ] } },
  row('r1', 'Week', '2027-08-16/2027-08-22', { dateUnit: { d: 'week' } }),
  row('r2', 'Month', '2027-06-01/2027-06-30', { dateUnit: { d: 'month', zz: 'month', e: 'decade' } }),
  row('r3', 'Broken', '2027-06-02/2027-06-30', { dateUnit: { d: 'month' } }),
  row('r4', 'Exact', '2027-01-05'),
] }

;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ locale: 'ko-KR', viewport: { width: 1300, height: 900 } })
  await ctx.addInitScript(H.noPicker)
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = H.watchErrors(page)
  await page.goto(H.url('u.html'))
  await page.waitForFunction(() => !!window.offidia)
  const ev = (f, a) => page.evaluate(f, a), x = (s) => ev((s) => window.__ev(s), s), w = (ms = 80) => page.waitForTimeout(ms)
  try {
    // ---- 순수 계산 ----
    eq('unitSpan: 주(일 · 월 시작) · 월 · 분기 · 연', await x(`[unitSpan('week', '2027-08-18', 0), unitSpan('week', '2027-08-18', 1), unitSpan('month', '2028-02-10'), unitSpan('quarter', '2027-08-18'), unitSpan('year', '2027-08-18')]`), [
      { start: '2027-08-15', end: '2027-08-21' }, { start: '2027-08-16', end: '2027-08-22' }, { start: '2028-02-01', end: '2028-02-29' }, { start: '2027-07-01', end: '2027-09-30' }, { start: '2027-01-01', end: '2027-12-31' }])
    eq('parseDateUnit: ISO 주 · 월 · 분기 · 연', await x(`['2027-W33', '2027w01', '2026-W53', '2027-W53', '2027-06', '2027-13', '2027-Q3', '2026', '999', '2027-06-01'].map((s) => parseDateUnit(s))`), [
      { unit: 'week', value: '2027-08-16/2027-08-22' }, { unit: 'week', value: '2027-01-04/2027-01-10' }, { unit: 'week', value: '2026-12-28/2027-01-03' }, null,
      { unit: 'month', value: '2027-06-01/2027-06-30' }, null, { unit: 'quarter', value: '2027-07-01/2027-09-30' }, { unit: 'year', value: '2026-01-01/2026-12-31' }, null, null])
    eq('글자: 주 번호는 시작 요일로(월 = ISO, 일 = 1월 1일이 든 주)', await x(`[fmtDateUnit('week', '2027-08-16'), fmtDateUnit('week', '2027-08-15'), fmtDateUnit('week', '2026-12-28'), fmtDateUnit('week', '2026-12-27'), fmtDateUnit('month', '2027-06-01'), fmtDateUnit('quarter', '2027-07-01'), fmtDateUnit('year', '2026-01-01')]`),
      ['2027년 33주', '2027년 34주', '2026년 53주', '2027년 1주', '2027년 6월', '2027년 3분기', '2026년'])
    eq('주고받는 글자: 일요일 주는 ISO 꼴이 없다', await x(`[dateUnitIso('week', '2027-08-16'), dateUnitIso('week', '2027-08-15'), dateUnitIso('month', '2027-06-01'), dateUnitIso('quarter', '2027-10-01'), dateUnitIso('year', '2026-01-01')]`),
      ['2027-W33', null, '2027-06', '2027-Q4', '2026'])
    eq('unitFits: 정확한 한 칸만', await x(`[unitFits('week', '2027-08-15/2027-08-21'), unitFits('week', '2027-08-17/2027-08-23'), unitFits('month', '2027-06-01/2027-06-29'), unitFits('month', '2027-06-01T09:00/2027-06-30'), unitFits('year', '2027-01-01/2027-12-31'), unitFits('quarter', '2027-02-01/2027-04-30')]`),
      [true, false, false, false, true, false])

    // ---- 문서 읽기 · 값 ----
    ok(await ev((d) => window.offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    eq('불러올 때 모르는 속성 · 단위는 버린다', await ev(() => window.offidia.doc().pages.find((p) => p.id === 'r2').dateUnit), { d: 'month' })
    const txt = (id) => x(`valText(pageById('${id}'), propById(dbPageOf('T'), 'd'))`)
    eq('보이는 글자: 주 · 월 · 어긋난 기간은 일반 기간', [await txt('r1'), await txt('r2'), await txt('r3'), await txt('r4')], ['2027년 33주', '2027년 6월', '2027년 6월 2일 → 6월 30일', '2027년 1월 5일'])
    await ev(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
    await ev(() => { location.hash = '#p/h' }); await page.waitForSelector('.db-tr[data-row="r1"]')
    eq('표 칸', await ev(() => ['r1', 'r2'].map((r) => document.querySelector(`.db-tr[data-row="${r}"] .db-td[data-prop="d"]`).textContent)), ['2027년 33주', '2027년 6월'])

    const R = (id) => ev((id) => { const r = window.offidia.doc().pages.find((p) => p.id === id); return { v: (r.props || {}).d || null, u: r.dateUnit || null } }, id)
    await x(`commit(() => setPropVal(pageById('r4'), propById(dbPageOf('T'), 'd'), '2027-Q1'))`)
    eq('setPropVal(단위 글자) → 기간 + 단위', await R('r4'), { v: '2027-01-01/2027-03-31', u: { d: 'quarter' } })
    await x(`commit(() => setPropVal(pageById('r4'), propById(dbPageOf('T'), 'd'), '2027-01-01/2027-03-30'))`)
    eq('맞지 않는 값으로 바꾸면 단위 표시를 지운다', await R('r4'), { v: '2027-01-01/2027-03-30', u: null })
    await x(`commit(() => { const r = pageById('r1'); r.props.d = shiftDateVal(r.props.d, 1) })`)
    eq('다른 곳에서 하루 옮기면(자리만 바꿈) 일반 기간으로 보인다', await txt('r1'), '2027년 8월 17일 → 8월 23일')
    await x(`commit(() => { const r = pageById('r1'); r.props.d = shiftDateVal(r.props.d, 6) })`)
    eq('다시 한 주의 정확한 칸이 되면 단위가 살아난다', await txt('r1'), '2027년 34주')

    // ---- 날짜 고르기 창 ----
    const cell = (r) => page.click(`.db-tr[data-row="${r}"] .db-td[data-prop="d"]`)
    await cell('r2'); await page.waitForSelector('.dbpop .dpop .dunit-seg')
    eq('단위 날짜: 단추 줄(월이 켜짐) · ‹ 2027년 6월 ›', await ev(() => ({ on: document.querySelector('.dunit-seg .on').textContent, seg: [...document.querySelectorAll('.dunit-seg button')].map((b) => b.textContent), label: document.querySelector('.dunit-label').textContent, span: document.querySelector('.dunit-span').textContent })),
      { on: '월', seg: ['날짜', '주', '월', '분기', '연'], label: '2027년 6월', span: '2027년 6월 1일 → 6월 30일' })
    await page.click('.dunit-nav .pb.x >> nth=1'); await w()
    eq('› 다음 달', await R('r2'), { v: '2027-07-01/2027-07-31', u: { d: 'month' } })
    await page.click('.dunit-seg button:text-is("분기")'); await w()
    eq('분기로: 시작일이 든 분기', await R('r2'), { v: '2027-07-01/2027-09-30', u: { d: 'quarter' } })
    await page.click('.dunit-seg button:text-is("주")'); await w()
    eq('주로: 시작일이 든 주(이 브라우저는 일요일 시작)', await R('r2'), { v: '2027-06-27/2027-07-03', u: { d: 'week' } })
    await page.fill('.dbpop .dunit-day .dq', '2027-12-01'); await page.press('.dbpop .dunit-day .dq', 'Enter'); await w()
    eq('그 날이 든 주를 고른다', await R('r2'), { v: '2027-11-28/2027-12-04', u: { d: 'week' } })
    await page.click('.dunit-seg button:text-is("연")'); await w()
    eq('연으로', await R('r2'), { v: '2027-01-01/2027-12-31', u: { d: 'year' } })
    await page.click('.dunit-seg button:text-is("날짜")'); await w()
    eq('정확한 날짜로: 그 기간의 첫날', await R('r2'), { v: '2027-01-01', u: null })
    ok(await ev(() => !!document.querySelector('.dbpop .dpop .dunit-seg .on') && document.querySelector('.dunit-seg .on').textContent === '날짜' && !!document.querySelector('.dbpop .dpop label.row input[type=checkbox]')), '정확한 날짜의 창: 날짜 켜짐 · 종료일 · 시간 포함')
    await page.click('.dunit-seg button:text-is("월")'); await w()
    eq('날짜 → 월', await R('r2'), { v: '2027-01-01/2027-01-31', u: { d: 'month' } })
    await page.click('.dbpop .pb:text-is("지우기")'); await w()
    eq('지우기', await R('r2'), { v: null, u: null })
    await page.keyboard.press('Escape'); await w()
    await x('commit(() => {}); undo(); undo()')
    eq('실행 취소(한 단계 = 한 번)', await R('r2'), { v: '2027-01-01/2027-01-31', u: { d: 'month' } })

    // ---- CSV · AI · 템플릿 ----
    await x(`commit(() => { setPropVal(pageById('r2'), propById(dbPageOf('T'), 'd'), '2027-06'); setPropVal(pageById('r3'), propById(dbPageOf('T'), 'd'), '2026'); setPropVal(pageById('r1'), propById(dbPageOf('T'), 'd'), '2027-W33') })`)
    const csv = await x(`csvOf('T', 'v1')`)
    ok(/Month,2027-06/.test(csv) && /Broken,2026/.test(csv) && /Week,2027-W33/.test(csv) && /Exact,2027-01-01 → 2027-03-30/.test(csv), 'CSV 내보내기: 단위 글자', csv)
    await x(`importCsv('T', 'Name,Due\\nCsvQ,2028-Q2\\nCsvR,2028-01-02 → 2028-01-05')`); await w()
    eq('CSV 가져오기: 단위 글자는 기간 + 단위, 기간은 그대로', await ev(() => window.offidia.doc().pages.filter((p) => p.parent === 'T' && /^Csv/.test(p.title)).map((p) => [p.title, p.props.d, p.dateUnit || null])),
      [['CsvQ', '2028-04-01/2028-06-30', { d: 'quarter' }], ['CsvR', '2028-01-02/2028-01-05', null]])
    eq('AI가 읽는 값', await x(`['r1', 'r2', 'r3'].map((id) => aiRowValue(pageById(id), propById(dbPageOf('T'), 'd')))`), ['2027-W33', '2027-06', '2026'])
    await x(`commit(() => { const t = newRowPage('T'); t.id = 'tp'; t.tpl = true; t.title = 'Tpl'; t.props.d = '2027-07-01/2027-09-30'; t.dateUnit = { d: 'quarter' }; insertRowPage('T', t) })`)
    await x(`addRow('T', 'v1', { tpl: 'tp' })`); await w()
    eq('템플릿의 단위 날짜도 새 행으로', await ev(() => { const r = window.offidia.doc().pages.filter((p) => p.parent === 'T' && !p.tpl).pop(); return [r.props.d, r.dateUnit] }), ['2027-07-01/2027-09-30', { d: 'quarter' }])
    ok(!errs.length, 'no console errors', errs.slice(0, 5))
  } finally { await br.close() }
})().catch((e) => { console.error(e); process.exit(1) })
