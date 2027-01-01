// 서식 도구 위치 설정: 자동(데스크톱 고른 글 근처 · 터치 선택 시 아래) / 위에 고정 / 아래에 고정.
// 고정한 도구는 안드로이드 시스템 선택 메뉴와 겹치지 않고, 사이드바 · AI 단추를 가리지 않으며 '/' 단추로 슬래시 명령을 연다.
const H = require('./lib/harness'), { ok, eq } = H
;(async () => {
  const { browser, page, errs } = await H.open({ kind: 'empty+hook', edit: true })
  const ev = (f, a) => page.evaluate(f, a)
  const app = (src) => ev((s) => window.__ev(s), src)
  const w = (ms = 120) => page.waitForTimeout(ms)
  const box = (sel) => ev((s) => {
    const el = document.querySelector(s); if (!el) return null
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, vw: innerWidth, vh: innerHeight }
  }, sel)
  const overlap = (a, b) => !!a && !!b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
  const selectText = () => ev(() => {
    const e = [...document.querySelectorAll('.blk[data-type=p] [data-edit]')].find((x) => (x.textContent || '').length > 20)
    if (!e) return null
    e.focus(); getSelection().selectAllChildren(e)
    return e.dataset.edit
  })

  // ---- 데스크톱 자동: 고른 글 근처에 뜬다(기존 동작) ----
  eq('기본 설정값', await app('fmtBarSetting()'), 'auto')
  eq('데스크톱 기본 서식 도구 위치', await app('fmtBarMode()'), 'near')
  ok(!(await page.$('.fmtbar')), '선택이 없으면 서식 도구가 없다')
  ok(await selectText(), '문단을 고른다')
  await page.waitForSelector('.fmtbar')
  const near = await box('.fmtbar')
  ok(near && near.bottom < near.vh - 100, '자동(데스크톱): 고른 글 근처에 붙는다', near)
  ok(!(await ev(() => document.querySelector('.fmtbar').classList.contains('fmt-dock'))), '자동(데스크톱): 고정 클래스가 없다')

  // ---- 위에 고정: 선택 없이도 보이고, 상단 바 아래·사이드바 오른쪽에 붙는다 ----
  await app("setFmtDock('top')")
  await page.waitForSelector('.fmtbar.fmt-dock')
  await w()
  const dock = await box('.fmtbar.fmt-dock'), main = await box('#app > main.main')
  ok(dock && main && Math.abs(dock.top - 46) < 2 && Math.abs(dock.left - main.left) < 2 && Math.abs(dock.right - dock.vw) < 2,
    '위에 고정: 상단 바 아래, 본문 폭으로 붙는다', { dock, main })
  ok(await ev(() => document.querySelector('.fmtbar').classList.contains('fmt-top') && document.body.classList.contains('fmt-dock-top')), '위에 고정: 위쪽 고정')
  ok(!await overlap(dock, await box('.ai-fab')) && !await overlap(dock, await box('.ws-settings')), '위에 고정: AI 단추 · 사이드바 설정을 가리지 않는다')
  ok(await page.$('.fmtbar .fmt-slash'), '위에 고정: / 명령 단추가 있다')

  // ---- 고정 도구로 굵게: 선택이 유지되고 도구도 사라지지 않는다 ----
  const key = await selectText()
  await w()
  await page.click('.fmtbar button[title^="굵게"]')
  await w()
  ok(await page.$('.fmtbar.fmt-dock'), '고정 도구: 서식을 눌러도 도구가 남는다')
  ok(await ev((k) => {
    const e = document.querySelector(`[data-edit="${k}"]`)
    return !!e && !getSelection().isCollapsed && !!e.querySelector('b')
  }, key), '고정 도구: 고른 글에 굵게가 적용되고 선택이 남는다')
  ok(await ev(() => !!document.querySelector('.fmtbar button[title^="굵게"]').classList.contains('on')), '고정 도구: 굵게 단추 켜짐 상태가 갱신된다')

  // ---- '/' 단추: 새 줄에서 '/'를 쳤을 때와 같은 슬래시 명령 메뉴 ----
  await app("setFmtDock('top')")
  const pKey = await ev(() => {
    const e = [...document.querySelectorAll('.blk[data-type=p] [data-edit]')].find((x) => (x.textContent || '').length > 20)
    e.focus(); const r = document.createRange(); r.selectNodeContents(e); r.collapse(false)
    getSelection().removeAllRanges(); getSelection().addRange(r)
    return e.dataset.edit
  })
  await w()
  await page.click('.fmtbar .fmt-slash')
  await page.waitForSelector('.menu.menu-slash')
  ok(await ev(() => [...document.querySelectorAll('.menu.menu-slash .item .lb')].some((x) => /제목 1/.test(x.textContent))), '/ 단추: 슬래시 명령 목록이 열린다')
  await page.keyboard.type('제목')
  await w(160)
  const items = await ev(() => [...document.querySelectorAll('.menu.menu-slash .item .lb')].map((x) => x.textContent))
  ok(items.length && items.every((t) => /제목/.test(t)), '/ 단추: 입력으로 명령을 걸러 찾는다', items)
  await page.locator('.menu.menu-slash .item', { hasText: '제목 1' }).first().click()
  await w(160)
  ok(!(await page.$('.menu.menu-slash')), '/ 단추: 고르면 메뉴가 닫힌다')
  ok(await ev((k) => {
    const row = document.querySelector(`[data-edit="${k}"]`)?.closest('.blk')
    return row && !/제목/.test(row.textContent || '') && row.nextElementSibling?.dataset.type === 'h1'
  }, pKey), '/ 단추: 걸러 친 글자를 지우고 아래에 제목 블록을 넣는다')

  // ---- 링크 입력: '적용' 단추 · Escape · 페이지 추천 위치 ----
  const linkKey = await selectText()
  await w()
  await page.click('.fmtbar button[title^="링크"]')
  await page.waitForSelector('.fmtbar input')
  await page.fill('.fmtbar input', '시작하기')
  await w()
  const sug = await box('.fmtbar .fmt-sug')
  const dBox = await box('.fmtbar.fmt-dock')
  ok(sug && dBox && sug.height > 0 && sug.top >= dBox.bottom - 1, '위에 고정: 링크 추천 목록이 도구 아래로 열린다', { sug, dBox })
  await page.fill('.fmtbar input', 'example.net')
  await page.click('.fmtbar button:has-text("적용")')
  await w()
  ok(!(await page.$('.fmtbar input')) && !!(await page.$('.fmtbar.fmt-dock')), '적용: 링크 입력칸이 서식 단추로 돌아온다')
  ok(await ev((k) => /href="https:\/\/example\.net"/.test(document.querySelector(`[data-edit="${k}"]`)?.innerHTML || ''), linkKey), '적용: 고른 글에 링크가 걸린다')
  await page.click('.fmtbar button[title^="링크"]')
  await page.waitForSelector('.fmtbar input')
  await page.keyboard.press('Escape')
  await w()
  ok(!(await page.$('.fmtbar input')) && !!(await page.$('.fmtbar button[title^="굵게"]')), 'Escape: 링크 입력칸이 서식 단추로 돌아온다')

  // ---- 사이드바 토글 · 배너 · 엿보기 · 토스트/AI 패널에 따라 자리를 다시 잡는다 ----
  await app("setFmtDock('top')")
  const sbRight = (await box('.sidebar')).right
  await app('setSideHidden(true)')
  await w(420)
  const dockFull = await box('.fmtbar.fmt-dock')
  ok(dockFull && Math.abs(dockFull.left) < 2 && Math.abs(dockFull.width - dockFull.vw) < 2, '사이드바를 접으면 도구가 전체 폭으로 넓어진다', dockFull)
  await app('setSideHidden(false)')
  await w(420)
  const dockSide = await box('.fmtbar.fmt-dock')
  ok(dockSide && Math.abs(dockSide.left - sbRight) < 2, '사이드바를 펴면 도구가 사이드바 오른쪽으로 되돌아온다', { dockSide, sbRight })
  await app('ui.banner.hidden = false; ui.banner.textContent = "배너"')
  await w()
  const dockBanner = await box('.fmtbar.fmt-dock')
  ok(dockBanner && dockBanner.top > dockSide.top + 10, '배너가 나타나면 도구가 아래로 내려간다', { dockBanner, dockSide })
  await app('ui.banner.hidden = true')
  await w()
  await app("document.body.classList.add('side-peek')")
  await w()
  eq('데스크톱 엿보기 사이드바: 도구가 숨는다', await ev(() => getComputedStyle(document.querySelector('.fmtbar.fmt-dock')).display), 'none')
  await app("document.body.classList.remove('side-peek')")
  await w()

  // ---- 아래에 고정: 선택 없이도 보이고, 아래·본문 폭에 붙으며 AI 단추를 가리지 않는다 ----
  await app("setFmtDock('bottom')")
  await page.evaluate(() => getSelection().removeAllRanges())
  await w()
  const b = await box('.fmtbar.fmt-dock'), mainB = await box('#app > main.main')
  ok(b && Math.abs(b.bottom - b.vh) < 2 && Math.abs(b.left - mainB.left) < 2, '아래에 고정: 선택이 없어도 아래·본문 폭에 붙는다', { b, mainB })
  ok(!await overlap(b, await box('.ai-fab')) && !await overlap(b, await box('.ws-settings')), '아래에 고정: AI 단추 · 사이드바 설정을 가리지 않는다')
  ok(await page.$('.fmtbar .fmt-slash'), '아래에 고정: / 명령 단추가 있다')
  const sugB = await (async () => {
    await selectText(); await w()
    await page.click('.fmtbar button[title^="링크"]'); await page.waitForSelector('.fmtbar input')
    await page.fill('.fmtbar input', '시작하기'); await w()
    const r = await box('.fmtbar .fmt-sug'); await page.keyboard.press('Escape'); await w(); return r
  })()
  ok(sugB && sugB.height > 0 && sugB.bottom <= b.top + 1, '아래에 고정: 링크 추천 목록이 도구 위로 열린다', { sugB, b })

  // ---- 하단 상태 표시줄 + 토스트와 함께 쓸 때 ----
  await app("setStatusBar('bottom'); toast('알림')")
  await w()
  const withBot = await box('.fmtbar.fmt-dock'), fab = await box('.ai-fab'), toastBox = await box('.toast')
  ok(withBot && withBot.bottom <= withBot.vh - 27 && !overlap(withBot, fab) && !overlap(withBot, toastBox),
    '하단 상태 줄 + 토스트: 도구와 겹치지 않는다', { withBot, fab, toastBox })
  await app("setStatusBar('top')")
  await w()

  // ---- 자동으로 되돌리면 폭·여백이 정리된다 ----
  await selectText()
  await app("setFmtDock('auto')")
  await w()
  ok(await ev(() => {
    const e = document.querySelector('.fmtbar')
    return !!e && !e.classList.contains('fmt-dock') && !e.style.width && !document.body.classList.contains('fmt-dock-on')
  }), '자동으로 바꾸면 고정 폭·여백이 정리된다')

  // ---- 터치 기기: 자동은 선택 시 아래, 고정은 위·아래 모두 가능 + 좁은 화면 사이드바 열리면 숨김 ----
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
    await ctx.addInitScript(H.noPicker)
    const p = await ctx.newPage()
    const terrs = H.watchErrors(p)
    await p.goto(H.url(H.copy('mobile.html', 'empty+hook')))
    await p.waitForFunction(() => !!window.offidia)
    eq('터치 기기 기본 설정값', await p.evaluate(() => window.__ev('fmtBarSetting()')), 'auto')
    eq('터치 기기 자동 서식 도구 위치', await p.evaluate(() => window.__ev('fmtBarMode()')), 'auto-bottom')
    await p.evaluate(() => window.offidia.setMode('edit'))
    await p.waitForSelector('body.editing')
    await p.evaluate(() => {
      const e = [...document.querySelectorAll('.blk[data-type=p] [data-edit]')].find((x) => (x.textContent || '').length > 20)
      e.focus(); getSelection().selectAllChildren(e)
    })
    await p.waitForSelector('.fmtbar.fmt-dock')
    const autoB = await p.evaluate(() => {
      const e = document.querySelector('.fmtbar.fmt-dock'), r = e.getBoundingClientRect()
      return { bottom: Math.round(r.bottom), vh: innerHeight, slash: !!e.querySelector('.fmt-slash') }
    })
    ok(Math.abs(autoB.bottom - autoB.vh) < 2 && !autoB.slash, '터치 자동: 선택 시 아래에 붙고 / 단추는 없다', autoB)
    await p.evaluate(() => window.__ev("setFmtDock('top')"))
    await p.waitForTimeout(120)
    ok(await p.evaluate(() => document.querySelector('.fmtbar.fmt-dock')?.classList.contains('fmt-top')), '터치에서도 위에 고정을 고를 수 있다')
    await p.evaluate(() => window.__ev("setFmtDock('bottom')"))
    await p.waitForTimeout(120)
    const mb = await p.evaluate(() => {
      const e = document.querySelector('.fmtbar.fmt-dock'), f = document.querySelector('.ai-fab')
      const a = e.getBoundingClientRect(), c = f && f.getBoundingClientRect()
      return { bottom: Math.round(a.bottom), vh: innerHeight, topClass: e.classList.contains('fmt-top'),
        slash: !!e.querySelector('.fmt-slash'), fabClear: !c || c.bottom <= a.top + 1 }
    })
    ok(!mb.topClass && Math.abs(mb.bottom - mb.vh) < 2 && mb.slash && mb.fabClear, '터치 아래에 고정: 아래에 붙고 / 단추 · AI 단추 간격을 지킨다', mb)
    await p.evaluate(() => document.body.classList.remove('side-hidden'))
    await p.waitForTimeout(120)
    eq('좁은 화면: 사이드바를 열면 고정 도구가 숨는다', await p.evaluate(() => getComputedStyle(document.querySelector('.fmtbar.fmt-dock')).display), 'none')
    await ctx.close()
    ok(!terrs.length, '터치 기기: 콘솔 오류 없음', terrs.slice(0, 5))
  }

  // ---- 이전 시험 빌드의 저장값 이전 ----
  for (const [stored, want] of [['selection', 'auto'], ['dock', 'top'], ['unknown', 'auto']]) {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } })
    await ctx.addInitScript(H.noPicker)
    await ctx.addInitScript((v) => localStorage.setItem('offidia:fmt-dock', JSON.stringify(v)), stored)
    const p = await ctx.newPage()
    await p.goto(H.url(H.copy('legacy-' + stored + '.html', 'empty+hook')))
    await p.waitForFunction(() => !!window.offidia)
    eq(`이전 저장값 ${stored} → ${want}`, await p.evaluate(() => window.__ev('fmtBarSetting()')), want)
    await ctx.close()
  }

  ok(!errs.length, '콘솔 오류 없음', errs.slice(0, 5))
  await H.closeAll()
})()
