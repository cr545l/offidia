// 반복 템플릿(이슈 #35): 노션의 "복제 주기". 주기가 되면 템플릿으로 새 행을 만든다(db-template-repeat.js).
const H = require('./lib/harness'), { chromium, ok, eq } = H
H.prep({ 'r.html': 'empty+hook' })

const DOC = { format: 'offidia/notes', version: 1, title: 'R', home: 'h', pages: [
  { id: 'h', title: 'Home', icon: '', parent: null, blocks: [{ id: 'b2', type: 'database', db: 'T' }] },
  { id: 'T', title: 'Tasks', parent: 'h', blocks: [], db: { props: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'd', name: 'Due', type: 'date' }, { id: 's', name: 'Status', type: 'select', options: [{ id: 'o1', name: 'Todo', color: 'blue' }] }], views: [{ id: 'v1', name: 'Table', type: 'table' }] } },
  { id: 'tp', title: 'Standup', parent: 'T', tpl: true, props: { s: 'o1' }, dynDates: { d: 'today' }, blocks: [{ id: 'tb', type: 'p', html: 'On <time data-date="2020-01-01" data-dyn="today">x</time>' }] },
  { id: 'np', title: 'Not a template', parent: 'T', props: {}, repeat: { every: 1, unit: 'day', start: '2027-01-01' }, blocks: [] },
] }

;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1300, height: 900 } })
  await ctx.addInitScript(H.noPicker)
  // 페이지의 오늘은 2026-12-22 정오(서울)에서 시작해 흐른다: 앱도 스스로 repeatTick()을 부르므로, 진짜 오늘이 아래 회차(2027-01-04 9시 …)를 지나면 시험보다 먼저 행을 만든다
  await ctx.addInitScript((start) => {
    const D = Date, off = start - D.now()
    window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + off) } static now() { return D.now() + off } }
  }, Date.parse('2026-12-22T12:00:00+09:00'))
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = H.watchErrors(page)
  await page.goto(H.url('r.html'))
  await page.waitForFunction(() => !!window.offidia)
  const ev = (f, a) => page.evaluate(f, a), x = (s) => ev((s) => window.__ev(s), s), w = (ms = 80) => page.waitForTimeout(ms)
  const P = (id) => ev((id) => window.offidia.doc().pages.find((p) => p.id === id), id)
  try {
    // ---- 회차 계산 ----
    const dates = (rp, from, n = 6) => x(`(() => { const out = []; for (const d of rpDates(normRepeat(${JSON.stringify(rp)}), ${JSON.stringify(from || null)})) { out.push(d); if (out.length >= ${n}) break } return out })()`)
    eq('매일', await dates({ every: 1, unit: 'day', start: '2027-01-30' }, null, 3), ['2027-01-30', '2027-01-31', '2027-02-01'])
    eq('3일마다, 중간부터', await dates({ every: 3, unit: 'day', start: '2027-01-01' }, '2027-01-05', 2), ['2027-01-07', '2027-01-10'])
    eq('주중(월~금): 2027-01-01은 금요일', await dates({ every: 1, unit: 'week', days: [1, 2, 3, 4, 5], start: '2027-01-01' }, null, 4), ['2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06'])
    eq('2주마다 월 · 일(주는 월요일부터: 일요일은 그 주 끝)', await dates({ every: 2, unit: 'week', days: [0, 1], start: '2027-01-04' }, null, 4), ['2027-01-04', '2027-01-10', '2027-01-18', '2027-01-24'])
    eq('매월 31일: 짧은 달은 마지막 날', await dates({ every: 1, unit: 'month', on: { n: 31, dow: null }, start: '2027-01-15' }, null, 3), ['2027-01-31', '2027-02-28', '2027-03-31'])
    eq('3개월마다 마지막 금요일', await dates({ every: 3, unit: 'month', on: { n: -1, dow: 5 }, start: '2027-01-01' }, null, 3), ['2027-01-29', '2027-04-30', '2027-07-30'])
    eq('매월 2번째 화요일', await dates({ every: 1, unit: 'month', on: { n: 2, dow: 2 }, start: '2027-01-20' }, null, 2), ['2027-02-09', '2027-03-09'])
    eq('매년 2월 29일 → 평년은 28일', await dates({ every: 1, unit: 'year', start: '2028-02-29' }, null, 3), ['2028-02-29', '2029-02-28', '2030-02-28'])
    eq('종료일(날짜)까지', await dates({ every: 1, unit: 'day', start: '2027-01-01', end: { date: '2027-01-02' } }, null, 5), ['2027-01-01', '2027-01-02'])
    eq('시간대: 서울 자정 = UTC 전날 15시 · 뉴욕 9시(서머타임)', await x(`[new Date(rpInstant('2027-01-01', '', 'Asia/Seoul')).toISOString(), new Date(rpInstant('2027-07-01', '09:00', 'America/New_York')).toISOString()]`), ['2026-12-31T15:00:00.000Z', '2027-07-01T13:00:00.000Z'])
    eq('정리: 잘못된 값', await x(`[normRepeat({ unit: 'hour', start: '2027-01-01' }), normRepeat({ unit: 'day', start: 'x' }), normRepeat({ every: 500, unit: 'week', days: [9, 1, 1], start: '2027-01-01', time: '03:10', tz: 'Mars/Base', end: { count: 0 } })]`),
      [null, null, { every: 99, unit: 'week', time: '', start: '2027-01-01', tz: 'Asia/Seoul', days: [1] }])
    eq('요약', await x(`[{ every: 1, unit: 'day' }, { every: 1, unit: 'week', days: [5, 1, 2, 3, 4] }, { every: 1, unit: 'week', days: [1] }, { every: 2, unit: 'week', days: [1, 3] }, { every: 1, unit: 'month', on: { n: 15, dow: null } }, { every: 3, unit: 'month', on: { n: -1, dow: 5 } }, { every: 1, unit: 'year' }].map((r) => rpSummary(normRepeat({ start: '2027-01-01', ...r })))`),
      ['매일', '주중', '매주 월요일', '2주마다 월, 수', '매월 15일', '3개월마다 마지막 금요일', '매년'])

    // ---- 실행기 ----
    ok(await ev((d) => window.offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    eq('템플릿이 아닌 페이지의 주기는 버린다', (await P('np')).repeat || null, null)
    const T0 = await x(`rpInstant('2027-01-04', '09:00', 'Asia/Seoul')`) // 월요일 9시
    await x(`commit(() => { pageById('tp').repeat = normRepeat({ every: 1, unit: 'week', days: [1, 3, 5], time: '09:00', start: '2027-01-04', tz: 'Asia/Seoul', end: { count: 4 }, since: new Date(${T0} - 3600e3).toISOString() }) })`)
    const rows = () => ev(() => window.offidia.doc().pages.filter((p) => p.parent === 'T' && !p.tpl).map((p) => [p.id, p.title, (p.props || {}).d, (p.props || {}).s, p.repeatOf]))
    eq('보기 모드에서는 만들지 않는다(문서를 읽기만)', [await x(`repeatTick(${T0})`), (await rows()).length], [0, 1])
    await ev(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')
    eq('9시 전: 아직', [await x(`repeatTick(${T0} - 60e3)`), (await rows()).length], [0, 1])
    eq('월 9시: 하나', await x(`repeatTick(${T0})`), 1)
    eq('만든 행: 템플릿 제목 · 값 · 오늘은 그 회차 날 · 정해진 id', (await rows()).filter((r) => r[4]), [['tp-r20270104', 'Standup', '2027-01-04', 'o1', 'tp']])
    ok((await P('tp-r20270104')).blocks[0].html.includes('data-date="2027-01-04"') && !(await P('tp-r20270104')).blocks[0].html.includes('data-dyn'), '본문의 오늘도 그 회차 날')
    eq('다시 불러도 같은 회차는 만들지 않는다', await x(`repeatTick(${T0} + 60e3)`), 0)
    eq('닫혀 있던 동안 지난 회차(수 · 금 · 다음 월)는 열 때 모두, 횟수 4에서 멈춤', [await x(`repeatTick(${T0} + 30 * 864e5)`), (await rows()).filter((r) => r[4]).map((r) => r[2])], [3, ['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11']])
    eq('적어 둔 진행', [(await P('tp')).repeat.last, (await P('tp')).repeat.runs], ['2027-01-11', 4])
    eq('다음 주기 없음', await x(`rpNext(normRepeat(pageById('tp').repeat), ${T0} + 30 * 864e5)`), null)

    // 실행 취소: 실행기는 단계를 만들지 않고, 되돌린 뒤 같은 id로 다시 만든다
    await x(`commit(() => { pageById('tp').repeat = normRepeat({ every: 1, unit: 'day', time: '', start: '2027-03-01', tz: 'Asia/Seoul', since: '2027-02-28T00:00:00Z' }) })`)
    const T1 = await x(`rpInstant('2027-03-02', '', 'Asia/Seoul')`)
    eq('3월 1 · 2일', await x(`repeatTick(${T1})`), 2)
    await x(`commit(() => { pageById('h').title = 'Home 2' })`)
    await x('undo()')
    eq('실행 취소 한 번: 제목만 되돌아가고 만든 행은 남는다', [(await P('h')).title, !!(await P('tp-r20270302'))], ['Home', true])
    await x('undo()')
    eq('주기를 바꾸기 전으로 되돌리면 그 뒤 만든 행도 없다', [!!(await P('tp-r20270301')), (await P('tp')).repeat.unit], [false, 'week'])
    await x(`commit(() => { pageById('tp').repeat = normRepeat({ every: 1, unit: 'day', time: '', start: '2027-03-01', tz: 'Asia/Seoul', since: '2027-02-28T00:00:00Z' }) })`)
    eq('다시 정하고 확인하면 같은 id로 만든다', [await x(`repeatTick(${T1})`), (await rows()).filter((r) => /tp-r202703/.test(r[0])).map((r) => r[0])], [2, ['tp-r20270301', 'tp-r20270302']])
    await x(`commit(() => { pageById('h').title = 'Home 3' })`)
    await x('undo()'); await x('redo()')
    eq('되돌리기 · 다시 실행 뒤 확인해도 두 번 쌓이지 않는다', [await x(`repeatTick(${T1})`), (await rows()).filter((r) => /tp-r202703/.test(r[0])).length], [0, 2])

    // ---- 화면: 템플릿 ⋯ 메뉴 · 주기 편집 창 ----
    await x(`commit(() => { delete pageById('tp').repeat })`)
    await ev(() => { location.hash = '#p/tp' }); await page.waitForSelector('.db-tpl-banner')
    eq('템플릿 띠: 복제 주기: 사용 안 함', await ev(() => document.querySelector('.db-tpl-repeat').textContent), '복제 주기: 사용 안 함')
    await page.click('.db-tpl-repeat'); await page.waitForSelector('.menu .item')
    eq('프리셋', await ev(() => [...document.querySelectorAll('.menu .item .lb')].map((e) => e.textContent)), ['사용 안 함', '일', '주중', '주', '2주', '월', '3개월', '6개월', '년'])
    await page.click('.menu .item:has-text("주중")'); await page.waitForSelector('.rp-dlg')
    const tomorrow = await x('rpTomorrow()')
    eq('주기 편집: 매 1 주 · 월~금 켜짐 · 시작은 내일', await ev(() => ({ every: document.querySelector('.rp-every').value, unit: document.querySelector('.rp-dlg select').value,
      on: [...document.querySelectorAll('.rp-day.on')].map((b) => b.textContent), start: document.querySelector('.rp-start').value })), { every: '1', unit: 'week', on: ['월', '화', '수', '목', '금'], start: tomorrow })
    ok(/^다음 주기: /.test(await ev(() => document.querySelector('.rp-next').textContent)), '다음 주기 표시', await ev(() => document.querySelector('.rp-next').textContent))
    for (const d of ['월', '화', '수', '목', '금']) await page.click(`.rp-day:text-is("${d}")`)
    eq('요일을 모두 끄면 빨간 경고', await ev(() => { const e = document.querySelector('.rp-next .rp-never'); return e && e.textContent }), '이 자동화는 절대 실행되지 않습니다.')
    await page.click('.rp-day:text-is("화")')
    await page.selectOption('.rp-dlg select >> nth=0', 'month'); await w()
    eq('개월: 지정 날짜 칸', await ev(() => [...document.querySelectorAll('.rp-dlg .rp-lb')].map((e) => e.textContent)), ['매', '지정 날짜', '시간', '시작 시간', '종료일', '시간대'])
    await page.selectOption('.rp-dlg select >> nth=2', '1'); await w() // 월요일
    eq('요일을 고르면 n번째 칸(1~4 · 마지막)', await ev(() => [...document.querySelectorAll('.rp-dlg select')[1].options].map((o) => o.textContent)), ['1번째', '2번째', '3번째', '4번째', '마지막'])
    await page.selectOption('.rp-dlg select >> nth=1', '-1'); await w()
    await page.selectOption('.rp-time', '09:00')
    await page.selectOption('.rp-end', 'count'); await w()
    await page.fill('.rp-count', '3')
    ok(await ev(() => document.querySelector('.rp-dlg .rp-count').nextSibling.textContent === '회 실행 후'), '실행 횟수: N회 실행 후')
    eq('시간 목록: 자정 전후, 오전 3:15부터 15분마다 오후 11:45까지', await ev(() => { const o = [...document.querySelector('.rp-time').options].map((e) => e.textContent); return [o.length, o[0], o[1], o[o.length - 1]] }), [84, '자정 전후 — 자정~오전 3시', '오전 3:15', '오후 11:45'])
    ok(await ev(() => /^현재 시간대 — Seoul \(GMT\+9:00\)$/.test(document.querySelector('.rp-tz').options[0].textContent)), '시간대: 현재 시간대 — Seoul (GMT+9:00)')
    // 저장하지 않고 닫기 → 확인
    await page.keyboard.press('Escape'); await w(150)
    eq('저장하지 않고 닫으면 묻는다', await ev(() => [...document.querySelectorAll('.modal h2')].map((e) => e.textContent).pop()), '저장되지 않은 변경 사항을 삭제할까요?')
    await page.click('.modal-back:last-child .acts button:text-is("취소")'); await w()
    ok(await ev(() => !!document.querySelector('.rp-dlg')), '취소하면 편집 창은 그대로')
    await page.click('.rp-save'); await w(150)
    eq('저장', await ev(() => { const r = window.offidia.doc().pages.find((p) => p.id === 'tp').repeat; return [r.every, r.unit, r.on, r.time, r.end, r.tz, !!r.since] }), [1, 'month', { n: -1, dow: 1 }, '09:00', { count: 3 }, 'Asia/Seoul', true])
    eq('띠: 매월 마지막 월요일 · 다음 주기', await ev(() => [document.querySelector('.db-tpl-repeat').textContent, /^다음 주기: /.test(document.querySelector('.db-tpl-rp .faint').textContent)]), ['복제 주기: 매월 마지막 월요일', true])
    await x('undo()'); await w(150)
    eq('저장은 실행 취소 한 번', (await P('tp')).repeat || null, null)
    await x('redo()'); await w(150)
    // 템플릿 ⋯ 메뉴
    await ev(() => { location.hash = '#p/h' }); await page.waitForSelector('.db-new-tpl, .db-tpl-btn, [title="템플릿"]').catch(() => {})
    await x(`openTemplateMenu('T', 'v1', document.querySelector('.db'))`); await page.waitForSelector('.tpop')
    ok(await ev(() => !!document.querySelector('.tpop .tpl-rp svg')), '템플릿 목록에 ↻ 표시')
    await page.click('.tpop .row .pb.x'); await page.waitForSelector('.menu .item')
    eq('템플릿 ⋯ 메뉴 맨 위: 복제 주기 · 요약', await ev(() => document.querySelector('.menu .item .lb').textContent), '복제 주기매월 마지막 월요일')
    await page.click('.menu .item:has-text("복제 주기")'); await page.waitForSelector('.menu .item:has-text("주기 편집")')
    await page.click('.menu .item:has-text("사용 안 함")'); await w()
    eq('사용 안 함 → 주기 지움', (await P('tp')).repeat || null, null)
    ok(!errs.length, 'no console errors', errs.slice(0, 5))
  } finally { await br.close() }
})().catch((e) => { console.error(e); process.exit(1) })
