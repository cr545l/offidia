// Mobile: database/property dropdowns open as bottom sheets on phones (full width, anchored to the bottom,
// height capped so the page above stays visible), while desktop placement and non-database menus stay as before.
const H = require('./lib/harness'), { ok } = H

;(async () => {
  const { browser } = await H.open({ hash: '#p/p-dm-tasks', edit: true })
  const file = H.copy('sheet.html', 'full+hook')
  const start = async (opts = {}, hash = '#p/p-dm-tasks') => {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, reducedMotion: 'reduce', ...opts })
    await ctx.addInitScript(H.noPicker)
    const p = await ctx.newPage(); p.setDefaultTimeout(8000)
    const errs = H.watchErrors(p)
    await p.goto(H.url(file) + hash)
    await p.waitForFunction(() => !!window.offidia)
    await p.evaluate(() => { window.offidia.setMode('edit'); document.body.classList.add('side-hidden') })
    await p.waitForTimeout(500)
    return { p, errs, end: async (name) => { ok(!errs.length, name + ': no page errors', errs); await ctx.close() } }
  }
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
  const near = (a, b, d = 2) => Math.abs(a - b) <= d
  const geo = (p, sel) => p.evaluate((s) => {
    const e = document.querySelector(s); if (!e) return null
    const r = e.getBoundingClientRect(), cs = getComputedStyle(e)
    return { cls: e.className, sheet: e.classList.contains('mobile-sheet'), left: r.left, top: r.top, right: r.right, bottom: r.bottom,
      width: r.width, height: r.height, vw: innerWidth, vh: innerHeight, position: cs.position,
      radiusTop: parseFloat(cs.borderTopLeftRadius) || 0, radiusBottom: parseFloat(cs.borderBottomLeftRadius) || 0,
      overflowY: cs.overflowY, scrollH: e.scrollHeight, clientH: e.clientHeight }
  }, sel)
  const isSheet = (g, vw = 390, vh = 844) => !!g && g.sheet && g.position === 'fixed' && near(g.left, 0) && near(g.right, vw) &&
    near(g.bottom, vh) && g.top >= -1 && g.top < vh - 40 && g.radiusTop > 0 && g.radiusBottom === 0
  const closeAll = async (p) => { for (let i = 0; i < 5; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(40) } }

  // ---- Phone: property cell popovers -------------------------------------------------------------
  {
    const { p, end } = await start(phone)
    const cell = async (prop) => { await p.click(`.db-tr[data-row="p-dm-t1"] .db-td[data-prop="${prop}"]`) }

    // status/select: picker sheet, touch-visible option edit button, nested option menu and rename prompt
    await cell('c-dm-st'); await p.waitForSelector('.dbpop.mobile-sheet .oq'); await p.waitForTimeout(120)
    let g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: status picker opens as a bottom sheet', g)
    const oe = await p.evaluate(() => { const b = document.querySelector('.dbpop.mobile-sheet .oi .oe'); return b ? getComputedStyle(b).opacity : null })
    ok(oe === '1', 'phone: option edit button is visible without hover in the sheet', { oe })
    await p.click('.dbpop.mobile-sheet .oi .oe'); await p.waitForSelector('.menu.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: option edit menu opens as a bottom sheet', g)
    const rename = await p.evaluate(() => [...document.querySelectorAll('.menu .item')].some((i) => i.textContent.includes('이름 바꾸기')))
    ok(rename, 'phone: option edit menu has its actions', { rename })
    await p.click('.menu .item'); await p.waitForSelector('.dbpop.mobile-sheet .pq'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: option rename prompt opens as a bottom sheet', g)
    await closeAll(p)

    for (const [prop, label, sel] of [['c-dm-area', 'multi-select', '.oq'], ['c-dm-who', 'person', '.oq'], ['c-dm-file', 'files', '.pb']]) {
      await cell(prop); await p.waitForSelector(`.dbpop.mobile-sheet ${sel}`); await p.waitForTimeout(80)
      g = await geo(p, '.dbpop'); ok(isSheet(g), `phone: ${label} picker opens as a bottom sheet`, g)
      await closeAll(p)
    }

    // relation picker (opened from the row/cell)
    await p.evaluate(() => __ev(`openRelationPicker('p-dm-tasks', ['p-dm-t1'], 'c-dm-parent', document.querySelector('.db-tr[data-row="p-dm-t1"] .db-td.title'))`))
    await p.waitForSelector('.dbpop.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: relation picker opens as a bottom sheet', g)
    await closeAll(p)

    // date picker sheet and its calendar menu
    await cell('c-dm-date'); await p.waitForSelector('.dbpop.mobile-sheet input[type=date]'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: date property popover opens as a bottom sheet', g)
    await p.click('.dbpop.mobile-sheet input[type=date]'); await p.waitForSelector('.menu-cal.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu-cal'); ok(isSheet(g), 'phone: calendar inside a property sheet also opens as a bottom sheet', g)
    ok(g.width >= 389, 'phone: calendar sheet spans the full width', g)
    await closeAll(p)

    // property menu: stacked panels, capped height and scrolling
    await p.click('.db-th[data-prop="c-dm-st"]'); await p.waitForSelector('.dbpop.property-pop.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: property menu opens as a bottom sheet', g)
    const mainW = await p.evaluate(() => document.querySelector('.dbpop .property-main').getBoundingClientRect().width)
    ok(mainW >= 350, 'phone: property menu main panel uses the sheet width', { mainW })
    await p.click('.dbpop .property-type-change'); await p.waitForSelector('.dbpop .property-types'); await p.waitForTimeout(120)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: property menu stays a bottom sheet after opening the type panel', g)
    const stack = await p.evaluate(() => {
      const pop = document.querySelector('.dbpop'), a = pop.querySelector('.property-main').getBoundingClientRect(), b = pop.querySelector('.property-types').getBoundingClientRect()
      return { aBottom: a.bottom, bTop: b.top, bWidth: b.width, maxH: pop.getBoundingClientRect().height, limit: Math.round(innerHeight * 0.85), scrollH: pop.scrollHeight, clientH: pop.clientHeight, overflowY: getComputedStyle(pop).overflowY }
    })
    ok(stack.bWidth >= 350 && stack.bTop >= stack.aBottom - 2, 'phone: property type panel stacks below the main panel at full width', stack)
    ok(stack.maxH <= stack.limit + 1 && stack.overflowY === 'auto' && stack.scrollH > stack.clientH, 'phone: tall property menu is capped at 85% of the screen and scrolls', stack)
    await closeAll(p)

    // select inside the property menu (status "show as")
    await p.click('.db-th[data-prop="c-dm-st"]'); await p.waitForSelector('.dbpop.property-pop.mobile-sheet')
    await p.click('.dbpop .st-show select'); await p.waitForSelector('.menu.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: property select dropdown opens as a bottom sheet', g)
    await closeAll(p)

    // filter popover + its property select (search head stays pinned; filtering keeps the sheet anchored)
    await p.click('.db-filter'); await p.waitForSelector('.dbpop.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: filter popover opens as a bottom sheet', g)
    await p.click('.dbpop .fadd .pb'); await p.waitForSelector('.dbpop .prop-sel'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: filter popover stays a bottom sheet after adding a condition', g)
    await p.click('.dbpop .prop-sel'); await p.waitForSelector('.menu.mobile-sheet .menu-q .lay-q'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: filter property dropdown opens as a bottom sheet', g)
    const beforeItems = await p.evaluate(() => document.querySelectorAll('.menu.mobile-sheet .item').length)
    await p.fill('.menu.mobile-sheet .menu-q .lay-q', '담당'); await p.waitForTimeout(150)
    const after = await geo(p, '.menu')
    const afterItems = await p.evaluate(() => document.querySelectorAll('.menu.mobile-sheet .item').length)
    ok(isSheet(after) && afterItems < beforeItems && afterItems > 0, 'phone: searching in a property dropdown keeps the sheet anchored to the bottom', { beforeItems, afterItems, after })
    await p.keyboard.press('Escape'); await p.waitForTimeout(100)
    ok(!!(await p.$('.dbpop.mobile-sheet')), 'phone: closing the property dropdown leaves the filter sheet open')
    await closeAll(p)

    // sort popover (with a property select)
    await p.evaluate(() => __ev(`openSortPop('p-dm-tasks', document.querySelector('.db[data-db="p-dm-tasks"]').dataset.view, document.querySelector('.db-sort'))`))
    await p.waitForSelector('.dbpop.mobile-sheet .spop'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: sort popover opens as a bottom sheet', g)
    if (!(await p.$('.dbpop.mobile-sheet .spop .prop-sel'))) { await p.click('.dbpop.mobile-sheet .spop .pb.wide'); await p.waitForSelector('.dbpop.mobile-sheet .spop .prop-sel') }
    await p.click('.dbpop.mobile-sheet .spop .prop-sel'); await p.waitForSelector('.menu.mobile-sheet .menu-q .lay-q'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: sort property dropdown opens as a bottom sheet', g)
    await closeAll(p)

    // view settings: rebuild keeps sheet anchoring; visibility search field stays usable
    await p.click('.db-more'); await p.waitForSelector('.dbpop.view-settings.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: view settings opens as a bottom sheet', g)
    await p.click('.dbpop [data-setting="visibility"]'); await p.waitForSelector('.dbpop.mobile-sheet .lay-q'); await p.waitForTimeout(100)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: view settings stays a bottom sheet after switching section', g)
    await p.fill('.dbpop.mobile-sheet .lay-q', '상태'); await p.waitForTimeout(100)
    g = await geo(p, '.dbpop'); ok(isSheet(g), 'phone: filtering properties in view settings keeps the sheet anchored', g)
    await closeAll(p)

    // add-view menu, row menu, calc menu
    await p.click('.db-tab.add'); await p.waitForSelector('.menu.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: add-view menu opens as a bottom sheet', g)
    ok((await p.evaluate(() => document.querySelectorAll('.menu.mobile-sheet .item').length)) >= 4, 'phone: add-view sheet lists the view types')
    await closeAll(p)
    await p.evaluate(() => __ev(`rowMenu('p-dm-t1', document.querySelector('.db-tr[data-row="p-dm-t1"]'))`))
    await p.waitForSelector('.menu.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: row menu opens as a bottom sheet', g)
    await closeAll(p)
    await p.evaluate(() => __ev(`openCalcMenu('p-dm-tasks', document.querySelector('.db[data-db="p-dm-tasks"]').dataset.view, 'c-dm-est', document.querySelector('.db-th[data-prop="c-dm-est"]'))`))
    await p.waitForSelector('.menu.mobile-sheet'); await p.waitForTimeout(80)
    g = await geo(p, '.menu'); ok(isSheet(g), 'phone: calculation menu opens as a bottom sheet', g)
    await closeAll(p)

    await end('phone property sheets')
  }

  // ---- Phone: non-database menus are not turned into sheets -------------------------------------
  {
    const { p, end } = await start(phone, '#p/p-demo')
    await p.click('.page-icon'); await p.waitForSelector('.menu.epick input'); await p.waitForTimeout(120)
    const g = await geo(p, '.menu.epick')
    ok(g && !g.sheet && g.width <= 375 && g.left >= 7, 'phone: emoji picker (not a database dropdown) is not a bottom sheet', g)
    await end('phone non-db menu')
  }

  // ---- Desktop: property dropdowns keep their anchored popover placement ------------------------
  {
    const { p, end } = await start({})
    await p.click('.db-tr[data-row="p-dm-t1"] .db-td[data-prop="c-dm-st"]'); await p.waitForSelector('.dbpop'); await p.waitForTimeout(80)
    let g = await geo(p, '.dbpop')
    ok(g && !g.sheet && g.width <= 480 && g.radiusTop < 16 && g.bottom < 900 - 40, 'desktop: status picker stays an anchored popover', g)
    await closeAll(p)
    await p.click('.db-filter'); await p.waitForSelector('.dbpop'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop')
    ok(g && !g.sheet && g.right <= 1300 - 7 && g.width < 1000, 'desktop: filter popover stays inside the window and is not a sheet', g)
    await closeAll(p)
    await p.click('.db-th[data-prop="c-dm-st"]'); await p.waitForSelector('.dbpop.property-pop'); await p.waitForTimeout(80)
    g = await geo(p, '.dbpop')
    ok(g && !g.sheet && g.width <= 500 && g.radiusTop < 16, 'desktop: property menu is not a sheet', g)
    await p.click('.dbpop .st-show select'); await p.waitForSelector('.menu'); await p.waitForTimeout(80)
    g = await geo(p, '.menu')
    ok(g && !g.sheet && g.width < 400 && g.left > 0 && g.bottom < 900 - 40, 'desktop: property select dropdown stays anchored, not a sheet', g)
    await closeAll(p)
    await p.click('.db-tab.add'); await p.waitForSelector('.menu'); await p.waitForTimeout(80)
    g = await geo(p, '.menu')
    ok(g && !g.sheet && g.width < 400, 'desktop: add-view menu is not a sheet', g)
    await end('desktop unchanged')
  }

  await browser.close()
  process.exit(H.fails() ? 1 : 0)
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1) })
