// 이슈 #35: 시작 문서(데모)에서 작업 관리 기능을 바로 써 볼 수 있다 — 구성원 · 날짜 단위(주 · 월) · 목록 보기의 상태 체크박스 ·
// 버그 리포트 템플릿의 오늘 · 반복 템플릿(주간 점검) · 데이터베이스 도움말의 "작업 관리". 반복은 편집 모드에서만 만들고,
// 시작 문서의 주기는 설정 시각을 적지 않아 편집 모드에서 처음 확인한 때부터 센다(늦게 열어도 지난 회차를 한꺼번에 만들지 않고, 열기만 해서는 문서가 바뀌지 않는다).
// 구성원: 얼굴 · 메일, 팀원 DB의 구성원 열, 회의록 @멘션 · 댓글 쓴 사람, 작업 담당자(사람 속성) · 내 작업 보기.
const H = require('./lib/harness'), { chromium, ok, eq } = H
H.prep({ 'd.html': 'full+hook' })

;(async () => {
  const br = await chromium.launch()
  const ctx = await br.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1400, height: 950 } })
  await ctx.addInitScript(H.noPicker)
  const page = await ctx.newPage(); page.setDefaultTimeout(6000)
  const errs = H.watchErrors(page)
  await page.goto(H.url('d.html'))
  await page.waitForFunction(() => !!window.offidia)
  const ev = (f, a) => page.evaluate(f, a), x = (s) => ev((s) => window.__ev(s), s), w = (ms = 120) => page.waitForTimeout(ms)
  const go = async (id, sel) => { await ev((id) => { location.hash = '#p/' + id }, id); await page.waitForSelector(sel) }
  try {
    eq('구성원 셋', await x(`peopleOf().map((p) => p.name)`), ['김하늘', '박도윤', '이서아'])
    eq('주간 점검: 설정 시각 · 시간대를 적지 않은 주기(= 처음 확인한 때부터 · 현재 시간대)', await x(`(() => { const r = pageById('p-dm-tpl2').repeat; return ['since', 'tz', 'last', 'runs'].filter((k) => k in r) })()`), [])
    eq('보기 모드: 반복 행을 만들지 않는다', await x(`repeatTick(Date.now() + 30 * 864e5)`), 0)

    // ---- 작업 DB ----
    await go('p-dm-tasks', '.db-table .db-tr[data-row="p-dm-t9"]')
    const cell = (row) => ev((r) => document.querySelector(`.db-tr[data-row="${r}"] .db-td[data-prop="c-dm-date"]`).textContent.trim(), row)
    eq('주 단위(공개 전 점검)', await cell('p-dm-t8'), '2027년 3주')
    eq('월 단위(분석 도구 설정)', await cell('p-dm-t9'), '2027년 1월')
    await page.click('.db-tabs [data-view="v-dm-list"]')
    await page.waitForSelector('.db-list .li-ck .st-check')
    eq('목록 보기: 상태가 체크박스(완료 · 검토 중 · 시작 전)', await ev(() => ['p-dm-t1', 'p-dm-t4', 'p-dm-t9'].map((id) => { const c = document.querySelector(`.db-li[data-row="${id}"] .st-check`); return c && [c.checked, c.indeterminate] })),
      [[true, false], [false, true], [false, false]])

    // ---- 템플릿 ----
    await go('p-dm-tpl', '.db-tpl-banner')
    eq('버그 리포트: 기간은 오늘(복제하는 날짜)', await ev(() => document.querySelector('[data-prop="c-dm-date"] .db-date.dyn')?.textContent.trim()), '오늘')
    eq('본문 보고일: 템플릿 안에서는 "오늘"', await ev(() => document.querySelector('.page time.dyn')?.textContent), '오늘')
    await go('p-dm-tpl2', '.db-tpl-banner')
    eq('주간 점검: 띠의 복제 주기', await ev(() => document.querySelector('.db-tpl-repeat').textContent), '복제 주기: 매주 월요일')
    ok(/^다음 주기: /.test(await ev(() => document.querySelector('.db-tpl-rp .faint')?.textContent || '')), '다음 주기 표시')

    // ---- 편집 모드: 연 뒤 첫 월요일까지는 아무것도 만들지 않고, 그 뒤 하나 ----
    const rev0 = await x('S.rev')
    await ev(() => window.offidia.setMode('edit')); await page.waitForSelector('body.editing'); await w(300)
    const made = () => x(`S.doc.pages.filter((p) => p.repeatOf === 'p-dm-tpl2').map((p) => [p.title, p.props['c-dm-date'], p.props['c-dm-st']])`)
    eq('편집 모드에 들어와도 지난 회차는 없고 문서도 그대로', [await made(), await x('S.rev') === rev0, await x('dirty()')], [[], true, false])
    const next = await x(`rpNext(normRepeat(pageById('p-dm-tpl2').repeat), Date.now())`)
    ok(next && next.date, '다음 회차', next)
    eq('다음 월요일에 하나', await x(`repeatTick(${JSON.stringify(next.at)} + 60e3)`), 1)
    eq('만든 행: 템플릿 제목 · 그날 날짜 · 시작 전', await made(), [['주간 점검', next.date, 'o-dm-todo']])
    ok(await x(`!!pageById('p-dm-tpl2').repeat.since && pageById('p-dm-tpl2').repeat.last === ${JSON.stringify(next.date)}`), '회차를 만들 때 설정 시각 · 마지막 회차를 적는다')

    // ---- 상태 열 메뉴: "다음과 같이 표시"는 한 줄 ----
    await go('p-dm-tasks', '.db-tabs')
    await page.click('.db-tabs [data-view="v-dm-table"]'); await page.waitForSelector('.db-th[data-prop="c-dm-st"]')
    await page.click('.db-th[data-prop="c-dm-st"]'); await page.waitForSelector('.dbpop .st-show')
    const row = await ev(() => { const r = document.querySelector('.dbpop .st-show'), lb = r.querySelector('.lb'); return [lb.getBoundingClientRect().height < 24, r.querySelector('select').value] })
    eq('다음과 같이 표시: 한 줄 · 이 보기는 선택', row, [true, 'select'])
    await page.keyboard.press('Escape')

    // ---- 도움말 ----
    await go('p-help-db', '.page')
    const help = await ev(() => { const hs = [document.querySelector('.blk[data-id="b-help-tk0"]')?.textContent.trim()]; const links = [...document.querySelectorAll('.page a[data-page]')].map((a) => a.dataset.page); return [hs.includes('작업 관리'), ['p-dm-tasks', 'p-dm-tpl', 'p-dm-tpl2'].every((id) => links.includes(id))] })
    eq('데이터베이스 도움말: 작업 관리 · 예시로 가는 링크', help, [true, true])

    // ---- 구성원: 얼굴 · 메일, 팀원 DB의 구성원 열, 회의록의 @멘션 · 댓글 쓴 사람, 작업의 담당자 ----
    eq('구성원 얼굴 · 메일은 팀원 DB의 사진 · 메일', await x(`peopleOf().map((p) => [p.avatar, p.email])`), [['asset:avatar-1', 'haneul@example.com'], ['asset:avatar-2', 'doyun@example.com'], ['asset:avatar-3', 'seoa@example.com']])
    await go('p-dm-people', '.db-gallery .db-gcard[data-row="p-dm-pp1"]')
    eq('팀원 카드: 구성원(얼굴과 이름)', await ev(() => ['p-dm-pp1', 'p-dm-pp2', 'p-dm-pp3'].map((id) => { const c = document.querySelector(`.db-gcard[data-row="${id}"] .person`); return c && [c.dataset.person, !!c.querySelector('.pf.img'), c.textContent.trim()] })),
      [['u-dm-1', true, '김하늘'], ['u-dm-2', true, '박도윤'], ['u-dm-3', true, '이서아']])
    await go('p-dm-kickoff', '.page span[data-person]')
    eq('회의록: 참석자 · 할 일 담당은 @멘션(팀원 페이지 링크 없음)', await ev(() => [[...document.querySelectorAll('.page span[data-person]')].map((s) => s.textContent), document.querySelectorAll('.page a[data-page^="p-dm-pp"]').length]),
      [['@김하늘', '@박도윤', '@이서아', '@김하늘', '@이서아'], 0])
    eq('회의록 댓글: 쓴 사람', await x(`pageById('p-dm-kickoff').comments[0].items.map((c) => personName(c.by))`), ['이서아', '박도윤'])
    eq('모든 댓글에 쓴 사람', await x(`S.doc.pages.flatMap((p) => (p.comments || []).flatMap((t) => t.items)).filter((c) => !personById(c.by)).length`), 0)
    // 시작 문서 어디에도 구성원 이름을 평문으로 쓰지 않는다(이름 · 성 빼고 부른 이름 · 기록 사본까지). 팀원 페이지 제목과 구성원 목록만 예외
    eq('구성원 이름은 멘션으로만', await x(`(() => { const hits = [], names = /김하늘|박도윤|이서아|하늘 님|도윤 드림/
      const scan = (where, html) => { const d = document.createElement('div'); d.innerHTML = String(html || ''); d.querySelectorAll('[data-person]').forEach((e) => e.remove()); if (names.test(d.textContent)) hits.push(where) }
      const blocks = (where, bs) => (bs || []).forEach((b) => { scan(where + '/' + b.id, b.html); blocks(where, b.children); (b.cols || []).forEach((c) => blocks(where, Array.isArray(c) ? c : c.blocks)) })
      S.doc.pages.forEach((p) => { blocks(p.id, p.blocks); (p.comments || []).forEach((t) => t.items.forEach((c) => scan(p.id + '/' + c.id, c.text))) })
      ;(S.doc.history || []).forEach((h) => blocks(h.id, h.blocks)); (S.doc.templates || []).forEach((t) => t.pages.forEach((p) => blocks(t.id, p.blocks)))
      return hits })()`), [])
    await go('p-look-letter', '.page span[data-person]')
    eq('편지: 받는 사람 · 쓴 사람은 멘션', await ev(() => [...document.querySelectorAll('.page span[data-person]')].map((s) => s.dataset.person)), ['u-dm-1', 'u-dm-2'])
    await go('p-dm-pp2', '.db.inline .db-list')
    eq('팀원 페이지: 맡은 작업은 담당자가 이 구성원인 작업(페이지 멘션 + 목록)', await ev(() => [[...document.querySelectorAll('.page .blk[data-id="b-dm-pb"] a[data-page]')].map((a) => a.dataset.page), [...document.querySelectorAll('.db.inline [data-row]')].map((r) => r.dataset.row).sort()]),
      [['p-dm-t5', 'p-dm-t6'], ['p-dm-t3', 'p-dm-t5', 'p-dm-t6', 'p-dm-t8']])
    await go('p-dm-tasks', '.db-table .db-tr[data-row="p-dm-t1"]')
    await page.click('.db-tabs [data-view="v-dm-table"]'); await page.waitForSelector('.db-tr[data-row="p-dm-t1"] .db-td[data-prop="c-dm-who"] .person')
    eq('작업 담당자: 구성원', await ev(() => [...document.querySelectorAll('.db-tr[data-row="p-dm-t3"] .db-td[data-prop="c-dm-who"] .person')].map((e) => e.dataset.person)), ['u-dm-1', 'u-dm-2'])
    eq('하위 진척도: 하위 작업 진척도 평균', await ev(() => ['p-dm-t1', 'p-dm-t5'].map((id) => document.querySelector(`.db-tr[data-row="${id}"] .db-td[data-prop="c-dm-subprog"]`).textContent.trim())), ['100%', '40%'])
    await page.click('.db-tabs [data-view="v-dm-mine"]'); await page.waitForSelector('.db-me-hint')
    ok(await ev(() => /나/.test(document.querySelector('.db-me-hint').textContent)), '작업의 내 작업: 나를 정하지 않으면 안내')
    await x(`setMe('u-dm-2')`); await w(200)
    eq('작업의 내 작업(평면 목록): 박도윤이 담당인 작업', await ev(() => [...document.querySelectorAll('.db-table .db-tr[data-row]')].map((r) => r.dataset.row).sort()), ['p-dm-t3', 'p-dm-t5', 'p-dm-t6', 'p-dm-t8'])

    // ---- 나 → 작업 트래커: 샘플 작업의 담당자는 나, "내 작업" 보기에 그대로 보인다 ----
    await x('openNewDbDialog()'); await page.click('.ndb .ndb-tpl[data-tpl="tasks"]')
    await page.click('.ndb-next'); await page.click('.ndb-next'); await page.waitForSelector('.db-tabs')
    const dbId = await x('S.pageId')
    eq('샘플 작업 셋 모두 담당자 = 나', await x(`dbRows(dbPageOf('${dbId}')).map((r) => Object.values(r.props).find((v) => Array.isArray(v) && v[0] === 'u-dm-2') ? 1 : 0)`), [1, 1, 1])
    const mine = await ev(() => [...document.querySelectorAll('.db-tab')].find((b) => b.textContent.includes('내 작업')).dataset.view)
    await page.click(`.db-tabs [data-view="${mine}"]`); await w(200)
    eq('내 작업 보기: 샘플 작업 셋', await ev(() => document.querySelectorAll('.db-table .db-tr[data-row]').length), 3)

    ok(!errs.length, 'no console errors', errs)
  } catch (e) { ok(false, 'exception ' + e.message) } finally { await br.close() }
})().catch((e) => { console.error(e); process.exit(1) })
