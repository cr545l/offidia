// 글 안 보통 링크(멘션 아님)를 노션처럼(2026-12-19 실측): 편집 중에도 한 번 누르면 이동(문서 안은 이 탭, 다른 주소는 새 탭),
// 끌어 고르기 · Shift+클릭은 편집. 마우스를 올리면 작은 창(대상 · 복사 · 편집), 편집 창(페이지 또는 URL · 링크 제목 · 링크 제거),
// 링크 입력(Ctrl+K)의 페이지 찾기. 멘션은 그대로(창 없음, 누르면 이동).
const H = require('./lib/harness'), { ok, eq } = H
const ev = (page, code) => page.evaluate((c) => window.__ev(c), code)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

;(async () => {
  const T = await H.open({ kind: 'full+hook', edit: true })
  const { page } = T
  const ids = await ev(page, `(() => {
    const t = newPage('기술 기록 대상', null), t2 = newPage('두 번째 대상', null)
    S.doc.pages.push(t, t2)
    const home = curPage().id
    commit(() => {
      const bl = curPage().blocks
      bl.push(normalizeBlock({ type: 'p', html: '앞 <a href="#p/' + t.id + '">기술 기록</a> 뒤' }, 'li'))
      bl.push(normalizeBlock({ type: 'p', html: '앞 <a href="https://example.com/">예시 사이트</a> 뒤' }, 'le'))
      bl.push(normalizeBlock({ type: 'p', html: '앞 <a href="#p/' + t.id + '" data-page="' + t.id + '">x</a> 뒤' }, 'lm'))
      bl.push(normalizeBlock({ type: 'p', html: '링크를 걸 글자' }, 'lp'))
    })
    window.__opened = []; window.open = (...a) => { window.__opened.push(a.map(String)); return null }
    window.__copied = []; copyText = (text, msg) => { window.__copied.push(text) }
    return { t: t.id, t2: t2.id, home }
  })()`)
  await sleep(300)
  const LI = '.blk[data-id="li"] .txt a', LE = '.blk[data-id="le"] .txt a', LM = '.blk[data-id="lm"] .txt a'
  const at = () => ev(page, 'curPage().id')
  const html = (id) => ev(page, `blockById('${id}').html`)
  const home = async () => {
    await page.mouse.move(5, 5)
    await ev(page, `location.hash = '#p/${ids.home}'`); await sleep(250)
    if (await ev(page, 'S.mode') !== 'edit') { await ev(page, "window.offidia.setMode('edit')"); await sleep(150) }
  }
  // 스크롤하면 창을 걷으므로(그 알림은 한 박자 늦게 온다) 먼저 보이게 해 두고 올린다
  const hoverPop = async (sel) => {
    await page.mouse.move(5, 5); await page.locator(sel).scrollIntoViewIfNeeded(); await sleep(350)
    await page.hover(sel); await sleep(650); return page.$('.lnk-pop:not(.lnk-edit)')
  }

  // ---- 누르기 ----
  await page.click(LI); await sleep(250)
  eq('edit mode: one click on an in-document link opens the page', await at(), ids.t)
  await home()
  await page.click(LE); await sleep(200)
  eq('edit mode: one click on a web link opens a new tab, this page stays', [await ev(page, 'window.__opened'), await at()], [[['https://example.com/', '_blank', 'noopener']], ids.home])
  await ev(page, 'window.__opened = []')
  await page.click(LI, { modifiers: ['Shift'] }); await sleep(200)
  eq('edit mode: Shift+click stays (extends the selection)', await at(), ids.home)
  {
    const b = await page.locator(LI).boundingBox()
    await page.mouse.move(b.x + 2, b.y + b.height / 2); await page.mouse.down()
    await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 5 }); await page.mouse.up(); await sleep(200)
    eq('edit mode: dragging across the link selects text instead of opening', [await at(), (await ev(page, 'String(getSelection())')).length > 0], [ids.home, true])
  }
  await page.click(LM); await sleep(250)
  eq('mention: one click still opens the page', await at(), ids.t)
  await home()
  eq('edit mode: link cursor is a pointer like Notion', await page.$eval(LI, (a) => getComputedStyle(a).cursor), 'pointer')

  // ---- 마우스를 올리면 뜨는 창 ----
  let pop = await hoverPop(LI)
  ok(pop, 'hover: a small window appears under an in-document link')
  const pi = await page.evaluate(() => { const p = document.querySelector('.lnk-pop'); return { t: p.querySelector('.lp-go .lp-t').textContent, icon: !!p.querySelector('.lp-go .lp-ic > *'), btns: [...p.querySelectorAll('button')].map((b) => b.className) } })
  eq('hover: shows the target page title with its icon, copy and edit', pi, { t: '기술 기록 대상', icon: true, btns: ['lp-go', 'lp-copy', 'lp-edit'] })
  {
    const lr = await page.locator(LI).boundingBox(), pr = await page.locator('.lnk-pop').boundingBox()
    ok(pr.y >= lr.y + lr.height && pr.y - (lr.y + lr.height) < 12 && Math.abs(pr.x - lr.x) < 4, 'hover: the window sits right under the link', { lr, pr })
  }
  await page.click('.lnk-pop .lp-copy'); await sleep(100)
  ok((await ev(page, 'window.__copied'))[0] === (await ev(page, 'location.href.split("#")[0]')) + '#p/' + ids.t, 'hover: copy gives the page address', await ev(page, 'window.__copied'))
  eq('hover: copy closes the window', !!(await page.$('.lnk-pop')), false)
  pop = await hoverPop(LI)
  await page.click('.lnk-pop .lp-go'); await sleep(250)
  eq('hover: the page name opens the page', await at(), ids.t)
  await home()
  pop = await hoverPop(LE)
  eq('hover: web link shows the address', await page.$eval('.lnk-pop .lp-go .lp-t', (e) => e.textContent), 'https://example.com/')
  await page.mouse.move(900, 700); await sleep(500)
  eq('hover: moving away closes the window', !!(await page.$('.lnk-pop')), false)
  pop = await hoverPop(LM)
  eq('hover: mentions get no link window', !!pop, false)

  // ---- 편집 창 ----
  await hoverPop(LI)
  await page.click('.lnk-pop .lp-edit'); await sleep(150)
  const ed = await page.evaluate(() => { const b = document.querySelector('.lnk-edit'); return b && { chip: (b.querySelector('.le-chip .lp-t') || {}).textContent, title: b.querySelector('.le-title').value, focus: document.activeElement === b.querySelector('.le-title'), del: !!b.querySelector('.le-del') } })
  eq('edit: page chip, link title (focused) and remove', ed, { chip: '기술 기록 대상', title: '기술 기록', focus: true, del: true })
  await page.keyboard.type('새 제목'); await page.keyboard.press('Enter'); await sleep(150)
  eq('edit: Enter puts the new title, keeps the address', await html('li'), `앞 <a href="#p/${ids.t}">새 제목</a> 뒤`)
  eq('edit: the window closes', !!(await page.$('.lnk-edit')), false)
  await ev(page, 'undo()'); await sleep(150)
  eq('edit: one undo brings the old title back', await html('li'), `앞 <a href="#p/${ids.t}">기술 기록</a> 뒤`)

  await hoverPop(LI); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.click('.lnk-edit .le-chip'); await sleep(100)
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('le-url')), 'edit: the chip turns into a search field')
  await page.keyboard.type('두 번째'); await sleep(150)
  eq('edit: typing finds pages by title', await page.$$eval('.lnk-edit .lnk-sug .item .lb', (xs) => xs.map((x) => x.firstChild.textContent)), ['두 번째 대상'])
  await page.keyboard.press('Enter'); await sleep(100)
  eq('edit: Enter picks the page and moves to the title', [await page.$eval('.lnk-edit .le-chip .lp-t', (e) => e.textContent), await page.evaluate(() => document.activeElement.className)], ['두 번째 대상', 'le-title'])
  await page.keyboard.press('Enter'); await sleep(150)
  eq('edit: the link now goes to the other page (still a plain link)', await html('li'), `앞 <a href="#p/${ids.t2}">기술 기록</a> 뒤`)

  await hoverPop(LE); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.fill('.lnk-edit .le-url', 'example.org/a'); await page.focus('.lnk-edit .le-url'); await page.keyboard.press('Enter'); await sleep(150)
  eq('edit: a typed address replaces the web link', await html('le'), '앞 <a href="https://example.org/a">예시 사이트</a> 뒤')

  await hoverPop(LE); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.keyboard.type('버릴 제목'); await page.keyboard.press('Escape'); await sleep(150)
  eq('edit: Esc closes without changes', [await html('le'), !!(await page.$('.lnk-edit'))], ['앞 <a href="https://example.org/a">예시 사이트</a> 뒤', false])

  await hoverPop(LE); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.keyboard.type('바깥 누르기'); await page.mouse.click(900, 760); await sleep(150)
  eq('edit: clicking outside keeps the changes', await html('le'), '앞 <a href="https://example.org/a">바깥 누르기</a> 뒤')

  await hoverPop(LI); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.click('.lnk-edit .le-chip'); await sleep(100); await page.mouse.click(900, 760); await sleep(150)
  eq('edit: leaving the address field empty keeps the link (only “remove link” removes it)', await html('li'), `앞 <a href="#p/${ids.t2}">기술 기록</a> 뒤`)
  await hoverPop(LE); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.fill('.lnk-edit .le-url', 'javascript:alert(1)'); await page.focus('.lnk-edit .le-url'); await page.keyboard.press('Enter'); await sleep(150)
  eq('edit: an unsafe address is ignored', await html('le'), '앞 <a href="https://example.org/a">바깥 누르기</a> 뒤')

  await hoverPop(LE); await page.click('.lnk-pop .lp-edit'); await sleep(150)
  await page.click('.lnk-edit .le-del'); await sleep(150)
  eq('edit: remove link keeps the words', await html('le'), '앞 바깥 누르기 뒤')

  // ---- 링크 입력(Ctrl+K): 페이지 찾기 ----
  await ev(page, `(() => { const el = document.querySelector('.blk[data-id="lp"] [data-edit]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r) })()`)
  await sleep(150)
  await page.keyboard.press('Control+k'); await sleep(150)
  ok(await page.$('.fmtbar input'), 'Ctrl+K: link field opens')
  await page.keyboard.type('기술 기록'); await sleep(150)
  eq('Ctrl+K: typing a title lists matching pages', await page.$$eval('.fmtbar .fmt-sug .item.active .lb', (xs) => xs.map((x) => x.firstChild.textContent)), ['기술 기록 대상'])
  await page.keyboard.press('Enter'); await sleep(150)
  eq('Ctrl+K: Enter links the words to that page (plain link, words kept)', await html('lp'), `<a href="#p/${ids.t}">링크를 걸 글자</a>`)
  await ev(page, `(() => { const el = document.querySelector('.blk[data-id="lp"] [data-edit]'); el.focus(); const r = document.createRange(); r.selectNodeContents(el.querySelector('a')); getSelection().removeAllRanges(); getSelection().addRange(r) })()`)
  await sleep(150)
  await page.keyboard.press('Control+k'); await sleep(150)
  await page.fill('.fmtbar input', 'example.net'); await sleep(100)
  await page.keyboard.press('Enter'); await sleep(150)
  ok(/href="https:\/\/example\.net"/.test(await html('lp')), 'Ctrl+K: an address-looking entry stays an address', await html('lp'))

  // ---- 보기 모드 · 잠긴 페이지 ----
  await ev(page, "window.offidia.setMode('view')"); await sleep(250)
  await hoverPop(LI)
  eq('view mode: the window has no edit button', await page.$$eval('.lnk-pop button', (bs) => bs.map((b) => b.className)), ['lp-go', 'lp-copy'])
  await page.mouse.move(5, 5); await sleep(400)
  await page.click(LI); await sleep(250)
  eq('view mode: one click opens the page', await at(), ids.t2)
  await home()
  await ev(page, 'curPage().locked = true; renderAll()'); await sleep(250)
  await hoverPop(LI)
  eq('locked page: no edit button', await page.$$eval('.lnk-pop button', (bs) => bs.map((b) => b.className)), ['lp-go', 'lp-copy'])
  await ev(page, 'delete curPage().locked; renderAll()'); await sleep(200)

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 5))
  await T.browser.close(); process.exit(H.fails() ? 1 : 0)
})().catch(async (e) => { console.log('FAIL exception: ' + (e && e.stack || e)); await H.closeAll(); process.exit(1) })
