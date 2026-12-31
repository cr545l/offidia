// 터치 기기: 안드로이드 시스템 선택 메뉴에 가리지 않도록 서식 도구를 보이는 화면 아래에 붙인다.
// 데스크톱은 고른 글 근처에 뜨는 기존 동작을 유지하고, 고정 도구는 사이드바 · AI 단추 · 알림을 가리지 않는다.
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { browser, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (p, f, a) => p.evaluate(f, a)
  const box = (p, sel) => ev(p, (s) => {
    const e = document.querySelector(s); if (!e) return null
    const r = e.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, vw: innerWidth, vh: innerHeight }
  }, sel)
  const overlap = (a, b) => !!a && !!b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
  const selectText = (p) => ev(p, () => {
    const e = [...document.querySelectorAll('.blk[data-type=p] [data-edit]')].find((x) => (x.textContent || '').length > 20)
    if (!e) return null
    e.focus(); getSelection().selectAllChildren(e)
    return e.dataset.edit
  })

  // ---- 데스크톱: 기존처럼 고른 글 근처 ----
  const { page } = await H.open({ kind: 'empty+hook', edit: true })
  ok(!(await page.$('.fmtbar')), '데스크톱: 선택이 없으면 서식 도구가 없다')
  ok(await selectText(page), '데스크톱: 문단을 고른다')
  await page.waitForSelector('.fmtbar')
  const near = await box(page, '.fmtbar')
  ok(near && near.bottom < near.vh - 100, '데스크톱: 고른 글 근처에 붙는다', near)
  ok(!(await ev(page, () => document.querySelector('.fmtbar').classList.contains('fmt-dock'))), '데스크톱: 아래 고정 클래스가 없다')
  await page.context().close()

  // ---- 터치 기기 ----
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await ctx.addInitScript(H.noPicker)
  const p = await ctx.newPage()
  const terrs = H.watchErrors(p)
  await p.goto(H.url(H.copy('mobile.html', 'empty+hook')))
  await p.waitForFunction(() => !!window.offidia)
  await ev(p, () => window.offidia.setMode('edit'))
  await p.waitForSelector('body.editing')
  eq('터치: 편집 모드', await ev(p, () => window.offidia.status().mode), 'edit')

  ok(!(await p.$('.fmtbar')), '터치: 선택이 없으면 서식 도구가 없다')
  const key = await selectText(p)
  ok(key, '터치: 문단을 고른다')
  await p.waitForSelector('.fmtbar.fmt-dock')
  const d = await box(p, '.fmtbar.fmt-dock'), fab = await box(p, '.ai-fab')
  ok(d && Math.abs(d.bottom - d.vh) < 2 && Math.abs(d.left) < 2 && Math.abs(d.width - d.vw) < 2, '터치: 화면 맨 아래 전체 폭에 붙는다', d)
  ok(!overlap(d, fab), '터치: AI 단추를 가리지 않는다', { d, fab })

  // 굵게를 눌러도 selection이 남고 도구가 닫히지 않는다(pointerdown 기본 동작 차단)
  await p.click('.fmtbar button[title^="굵게"]')
  await p.waitForTimeout(120)
  ok(await p.$('.fmtbar.fmt-dock'), '터치: 서식을 눌러도 도구가 남는다')
  ok(await ev(p, (k) => {
    const e = document.querySelector(`[data-edit="${k}"]`)
    return !!e && !getSelection().isCollapsed && !!e.querySelector('b')
  }, key), '터치: 고른 글에 굵게가 적용되고 선택이 남는다')

  // 링크 입력: 페이지 추천이 도구 위로 열리고, '적용'·Escape가 동작한다
  const linkKey = await selectText(p)
  await p.waitForTimeout(120)
  await p.click('.fmtbar button[title^="링크"]')
  await p.waitForSelector('.fmtbar input')
  await p.fill('.fmtbar input', '시작하기')
  await p.waitForTimeout(120)
  const sug = await box(p, '.fmtbar .fmt-sug'), d2 = await box(p, '.fmtbar.fmt-dock')
  ok(sug && d2 && sug.height > 0 && sug.bottom <= d2.top + 1, '터치: 링크 추천 목록이 도구 위로 열린다', { sug, d2 })
  await p.fill('.fmtbar input', 'example.net')
  await p.click('.fmtbar button:has-text("적용")')
  await p.waitForTimeout(120)
  ok(!(await p.$('.fmtbar input')) && !!(await p.$('.fmtbar.fmt-dock')), '터치: 적용 후 서식 단추로 돌아온다')
  ok(await ev(p, (k) => /href="https:\/\/example\.net"/.test(document.querySelector(`[data-edit="${k}"]`)?.innerHTML || ''), linkKey), '터치: 고른 글에 링크가 걸린다')
  await p.click('.fmtbar button[title^="링크"]')
  await p.waitForSelector('.fmtbar input')
  await p.keyboard.press('Escape')
  await p.waitForTimeout(120)
  ok(!(await p.$('.fmtbar input')) && !!(await p.$('.fmtbar button[title^="굵게"]')), '터치: Escape 후 서식 단추로 돌아온다')

  // 하단 상태 표시줄 + 토스트 + 사이드바 열기
  await ev(p, () => window.__ev("setStatusBar('bottom'); toast('알림')"))
  await p.waitForTimeout(120)
  const withBot = await box(p, '.fmtbar.fmt-dock'), fab2 = await box(p, '.ai-fab'), toastBox = await box(p, '.toast')
  ok(withBot && withBot.bottom <= withBot.vh - 27 && !overlap(withBot, fab2) && !overlap(withBot, toastBox),
    '터치: 하단 상태 줄 + 토스트 + AI 단추와 겹치지 않는다', { withBot, fab2, toastBox })
  await ev(p, () => window.__ev('setStatusBar("top")'))
  await p.waitForTimeout(120)
  await ev(p, "document.body.classList.remove('side-hidden')")
  await p.waitForTimeout(120)
  eq('터치: 사이드바를 열면 도구가 숨는다', await ev(p, () => getComputedStyle(document.querySelector('.fmtbar.fmt-dock')).display), 'none')
  await ev(p, "document.body.classList.add('side-hidden')")
  await p.waitForTimeout(120)
  ok(await p.$('.fmtbar.fmt-dock'), '터치: 사이드바를 닫으면 도구가 다시 보인다')

  ok(!terrs.length, '터치: 콘솔 오류 없음', terrs.slice(0, 5))
  await ctx.close()
  ok(!errs.length, '데스크톱: 콘솔 오류 없음', errs.slice(0, 5))
  await H.closeAll()
})()
