// 템플릿의 움직이는 날짜(이슈 #35): 노션처럼 템플릿 안의 날짜를 "오늘 — 복제하는 날짜" · "지금 — 복제 일시"로 둔다(template-dyn-dates.js).
const H = require('./lib/harness'), { chromium, ok, eq } = H
H.prep({ 'd.html': 'empty+hook' })

const DOC = { format: 'offidia/notes', version: 1, title: 'D', home: 'h', pages: [
  { id: 'h', title: 'Home', icon: '', parent: null, blocks: [{ id: 'b2', type: 'database', db: 'T' }] },
  { id: 'T', title: 'Tasks', parent: 'h', blocks: [], db: { props: [{ id: 'title', name: 'Name', type: 'title' }, { id: 'd', name: 'Due', type: 'date' }, { id: 'n', name: 'Logged', type: 'date' }], views: [{ id: 'v1', name: 'Table', type: 'table' }] } },
  { id: 'tp', title: 'Daily', parent: 'T', tpl: true, props: { d: '2020-01-01' }, dynDates: { n: 'now', zz: 'today', d: 'weird' }, blocks: [{ id: 'tb1', type: 'p', html: 'Due <time data-date="2020-01-01" data-dyn="today">x</time> · fixed <time data-date="2020-01-02">y</time>' }] },
  { id: 'r1', title: 'Row', parent: 'T', props: {}, dynDates: { d: 'today' }, blocks: [] },
] }

;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ locale: 'ko-KR', viewport: { width: 1300, height: 900 } })
  await ctx.addInitScript(H.noPicker)
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = H.watchErrors(page)
  await page.goto(H.url('d.html'))
  await page.waitForFunction(() => !!window.offidia)
  const ev = (f, a) => page.evaluate(f, a), x = (s) => ev((s) => window.__ev(s), s), w = (ms = 80) => page.waitForTimeout(ms)
  const P = (id) => ev((id) => window.offidia.doc().pages.find((p) => p.id === id), id)
  try {
    ok(await ev((d) => window.offidia.loadDoc(JSON.stringify(d)), DOC), 'loadDoc')
    eq('불러올 때: 모르는 속성 · 종류는 버리고, 템플릿이 아닌 행에서는 지운다', [(await P('tp')).dynDates, (await P('r1')).dynDates || null], [{ n: 'now' }, null])
    await ev(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing')

    // ---- 템플릿 페이지: 속성 · 본문 ----
    await ev(() => { location.hash = '#p/tp' }); await page.waitForSelector('.page-props, .row-props, [data-prop="n"]')
    await w(150)
    const chip = () => ev(() => [...document.querySelectorAll('time.date-chip')].map((t) => [t.textContent, t.classList.contains('dyn'), t.title]))
    eq('본문: 움직이는 날짜는 "오늘"(말풍선 복제하는 날짜), 고정된 것은 그 날', await chip(), [['오늘', true, '복제하는 날짜'], ['2020년 1월 2일', false, '2020년 1월 2일']])
    eq('속성 글자: 지금', await x(`valText(pageById('tp'), propById(dbPageOf('T'), 'n'))`), '지금')
    const nCell = await ev(() => { const e = document.querySelector('[data-prop="n"] .db-date.dyn'); return e && [e.textContent, e.title] })
    eq('속성 칸: ↻ 지금', nCell, ['지금', '복제 일시'])

    // 날짜 고르기 창: 맨 위에 지금 · 오늘
    await page.click('[data-prop="d"]'); await page.waitForSelector('.dbpop .dpop .dyn-dates')
    eq('템플릿의 날짜 고르기: 맨 위 지금 — 복제 일시 · 오늘 — 복제하는 날짜', await ev(() => [...document.querySelectorAll('.dyn-dates .dyn-date')].map((b) => b.textContent)), ['지금 — 복제 일시', '오늘 — 복제하는 날짜'])
    await page.click('.dyn-date[data-dyn="today"]'); await w()
    eq('오늘을 고르면 고정 값은 비우고 dynDates에', [(await P('tp')).props.d || null, (await P('tp')).dynDates], [null, { n: 'now', d: 'today' }])
    eq('창 머리', await ev(() => document.querySelector('.dpop .cur-date').textContent), '오늘 — 복제하는 날짜')
    await page.fill('.dbpop .dq', '2027-03-04'); await page.press('.dbpop .dq', 'Enter'); await w()
    eq('날짜를 고르면 움직이는 날짜는 풀린다', [(await P('tp')).props.d, (await P('tp')).dynDates], ['2027-03-04', { n: 'now' }])
    await page.click('.dyn-date[data-dyn="today"]'); await w()
    await page.keyboard.press('Escape'); await w()
    ok(await ev(() => !document.querySelector('.dbpop')), '닫힘')

    // 본문 @: 템플릿 안에서는 "오늘 — 복제하는 날짜"가 먼저
    await x(`(() => { const p = pageById('tp'); commit(() => { p.blocks.push(newBlock('p', { id: 'tb2', html: '' })) }) })()`); await w(150)
    await page.click('[data-edit="tb2"]'); await page.keyboard.type('@오늘'); await w(200)
    const items = await ev(() => [...document.querySelectorAll('.menu .item .lb')].slice(0, 2).map((e) => e.textContent))
    ok(items[0] === '오늘복제하는 날짜' && /^오늘\d{4}년/.test(items[1]), '@오늘: 움직이는 오늘이 먼저, 고정된 오늘이 다음', items)
    await page.keyboard.press('Enter'); await w(150)
    eq('넣은 칩: data-dyn="today"', await ev(() => { const t = document.querySelector('.blk[data-id="tb2"] time'); return t && [t.getAttribute('data-dyn'), t.textContent] }), ['today', '오늘'])
    ok((await P('tp')).blocks.find((b) => b.id === 'tb2').html.includes('data-dyn="today"'), '저장된 글에도 data-dyn')

    // ---- 템플릿으로 행 만들기: 지금 시각으로 굳힌다 ----
    const today = await x('ymd(new Date())')
    await x(`addRow('T', 'v1', { tpl: 'tp' })`); await w()
    const made = await ev(() => window.offidia.doc().pages.filter((p) => p.parent === 'T' && !p.tpl && p.id !== 'r1').pop())
    eq('새 행: 오늘 · 지금 → 오늘 날짜 · 지금 일시, dynDates 없음', [made.props.d, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(made.props.n) && made.props.n.slice(0, 10), made.dynDates || null], [today, today, null])
    ok(!/data-dyn/.test(JSON.stringify(made.blocks)) && JSON.stringify(made.blocks).includes(`data-date=\\"${today}\\"`), '본문 멘션도 그 날로 굳는다', made.blocks)
    eq('정해진 시각으로(반복 템플릿이 쓰는 길)', await x(`(() => { const r = { props: {}, blocks: [] }; applyTemplate(r, pageById('tp'), new Date(2027, 4, 6, 7, 30)); return [r.props.d, r.props.n, r.blocks[0].html.match(/data-date="([^"]+)"/)[1]] })()`), ['2027-05-06', '2027-05-06T07:30', '2027-05-06'])

    // ---- 템플릿 밖으로 옮긴 칩은 고정된 날짜로 보인다 ----
    await ev(() => { location.hash = '#p/h' }); await w(200)
    await x(`commit(() => { pageById('h').blocks.unshift(newBlock('p', { id: 'hb', html: '<time data-date="2020-01-01" data-dyn="today">x</time>' })) })`); await w(150)
    eq('템플릿 밖: 그 날짜', await ev(() => { const t = document.querySelector('[data-id="hb"] time'); return [t.textContent, t.classList.contains('dyn')] }), ['2020년 1월 1일', false])

    // ---- 페이지 템플릿 ----
    await x(`commit(() => setExtra('templates', [{ id: 'pt', name: 'PT', icon: '', created: nowIso(), root: 'ptr', pages: [{ id: 'ptr', title: 'PT', parent: null, blocks: [{ id: 'pb', type: 'p', html: 'On <time data-date="2020-01-01" data-dyn="today">x</time>' }] }] }]))`)
    const nid = await x(`newPageFromTemplate(templatesOf()[0], null)`); await w(150)
    ok(await ev(([id, t]) => { const p = window.offidia.doc().pages.find((q) => q.id === id); const s = JSON.stringify(p.blocks); return !s.includes('data-dyn') && s.includes(`data-date=\\"${t}\\"`) }, [nid, today]), '페이지 템플릿으로 만든 페이지: 오늘로 굳는다')
    ok(!errs.length, 'no console errors', errs.slice(0, 5))
  } finally { await br.close() }
})().catch((e) => { console.error(e); process.exit(1) })
