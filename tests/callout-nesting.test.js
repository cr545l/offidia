// 콜아웃 안의 블록(이슈 #26): 노션처럼 자식 블록은 상자 안에 그리고, 콜아웃 안에서의 Enter·Backspace·Tab·슬래시·마크다운 단축키·
// 붙여넣기·끌기가 노션(2026-12-19 실측)과 같게 움직인다. Markdown·HTML로 내보냈다 가져와도 안쪽 블록이 그대로다.
const { H, check, fails } = require('./lib/blocks-env')
;(async () => {
  // blocks-env와 같되 앱 스코프 훅(window.__ev)을 심은 사본: 내보내기·가져오기 함수를 직접 부른다
  const { browser, ctx, page, errs: errors } = await H.open({ kind: 'empty+hook', name: 'test.html', timeout: 30000, ignore: null })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {})
  await page.waitForSelector('.page-title')
  await page.evaluate(() => window.offidia.setMode('edit'))
  await page.waitForSelector('body.editing')
  const blocks = () => page.evaluate(() => window.offidia.doc().pages.find((p) => p.id === 'p1').blocks)
  const load = async (bl) => {
    if (!(await page.evaluate((bl) => window.offidia.loadDoc({ format: 'offidia/notes', version: 1, title: 'T', home: 'p1', pages: [{ id: 'p1', title: '테스트', icon: '', parent: null, blocks: bl }] }), bl))) throw new Error('loadDoc failed')
    await page.evaluate(() => { location.hash = '#p/p1' })
    await page.waitForTimeout(80)
  }
  const ev = (s) => page.evaluate((s) => window.__ev(s), s)
  const types = (bl) => bl.map((b) => b.type + (b.indent ? ':' + b.indent : '')).join(' ')
  const settle = () => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect && a.effect.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))))
  const focusId = () => page.evaluate(() => { const el = document.activeElement; return el && el.dataset ? el.dataset.edit || '' : '' })
  const slash = async (q, label) => {
    await page.keyboard.type('/' + q)
    await page.waitForSelector('.menu')
    const labels = await page.$$eval('.menu .item .lb', (els) => els.map((e) => e.firstChild.textContent))
    const idx = labels.indexOf(label)
    if (idx < 0) throw new Error('no slash item ' + label + ' in ' + labels.join('|'))
    for (let k = 0; k < idx; k++) await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(50)
  }
  try {
    // --- 그리기: 자식은 콜아웃 상자 안, 다음 블록은 밖
    await load([{ id: 'c', type: 'callout', html: 'Title', icon: '💡' }, { id: 'k1', type: 'p', html: 'kid', indent: 1 }, { id: 'k2', type: 'callout', html: 'inner', indent: 1 }, { id: 'k3', type: 'p', html: 'deep', indent: 2 }, { id: 'z', type: 'p', html: 'after' }])
    const inside = await page.evaluate(() => {
      const c = document.querySelector('.blk[data-id="c"]'), box = c.querySelector('.c-kids'), q = (id) => document.querySelector(`.blk[data-id="${id}"]`)
      const r = c.querySelector(':scope > .body').getBoundingClientRect(), kr = q('k1').getBoundingClientRect(), ic = c.querySelector('.c-icon').getBoundingClientRect()
      return { k1: box.contains(q('k1')), k2: box.contains(q('k2')), k3: q('k2').querySelector('.c-kids').contains(q('k3')), z: c.contains(q('z')), inBox: kr.top >= r.top && kr.bottom <= r.bottom, rightOfIcon: kr.left >= ic.right - 1 }
    })
    check('kids render inside the callout box', inside.k1 && inside.k2 && inside.k3 && !inside.z && inside.inBox && inside.rightOfIcon, inside)
    // 글이 빈 콜아웃은 첫 줄을 그리지 않는다(노션: 콜아웃의 내용은 모두 안쪽 블록)
    await load([{ id: 'c', type: 'callout', html: '', icon: '💡' }, { id: 'k1', type: 'h1', html: 'Head', indent: 1 }])
    check('empty-text callout hides its text line', await page.evaluate(() => document.querySelector('.blk[data-id="c"]').classList.contains('c-notitle') && !document.querySelector('[data-edit="c"]')))
    // 손잡이: 안쪽 줄 위면 그 줄, 상자 왼쪽 바깥이면 콜아웃(글 줄이 없어도 콜아웃째 잡을 수 있다)
    const hb = await (await page.$('.blk[data-id="k1"]')).boundingBox(), cb = await (await page.$('.blk[data-id="c"]')).boundingBox()
    await page.mouse.move(hb.x + 30, hb.y + hb.height / 2); await page.waitForTimeout(60)
    const g1 = await ev('gutterId')
    await page.mouse.move(cb.x - 20, hb.y + hb.height / 2); await page.waitForTimeout(60)
    const g2 = await ev('gutterId')
    check('gutter: child inside, callout from outside the box', g1 === 'k1' && g2 === 'c', [g1, g2])

    // --- 슬래시로 만들고 Enter로 줄 잇기, 마지막 빈 줄에서 Enter로 나가기
    await load([{ id: 'a', type: 'p', html: '' }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="a"]')
    await slash('콜아웃', '콜아웃')
    await page.keyboard.type('hello'); await page.keyboard.press('Enter'); await page.keyboard.type('world')
    let bl = await blocks()
    check('enter in callout text makes a line inside', types(bl) === 'callout p:1 p' && bl[0].html === 'hello' && bl[1].html === 'world', types(bl))
    await page.keyboard.press('Enter')
    bl = await blocks(); check('enter in callout child stays inside', types(bl) === 'callout p:1 p:1 p', types(bl))
    await page.keyboard.press('Enter')
    bl = await blocks(); check('enter on empty last line moves it out', types(bl) === 'callout p:1 p p' && (await focusId()) === bl[2].id, types(bl))
    await page.keyboard.type('outside')
    check('caret is in the moved-out line', (await blocks())[2].html === 'outside')
    // 빈 가운데 줄에서 Enter는 안에 줄을 하나 더
    await load([{ id: 'c', type: 'callout', html: 'T' }, { id: 'k1', type: 'p', html: '', indent: 1 }, { id: 'k2', type: 'p', html: 'last', indent: 1 }])
    await page.click('[data-edit="k1"]'); await page.keyboard.press('Enter')
    bl = await blocks(); check('enter on empty middle line stays inside', types(bl) === 'callout p:1 p:1 p:1', types(bl))
    // 빈 목록 항목에서 Enter: 안에서 문단으로(나가지 않는다)
    await load([{ id: 'c', type: 'callout', html: 'T' }, { id: 'k1', type: 'bullet', html: '', indent: 1 }])
    await page.click('[data-edit="k1"]'); await page.keyboard.press('Enter')
    bl = await blocks(); check('empty bullet inside becomes text, inside', types(bl) === 'callout p:1', types(bl))
    // 빈 콜아웃(글·자식 없음)에서 Enter: 빈 줄이 콜아웃 밖 아래로, 콜아웃은 남는다
    await load([{ id: 'c', type: 'callout', html: '' }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="c"]'); await page.keyboard.press('Enter')
    bl = await blocks(); check('enter in empty callout adds a line below it', types(bl) === 'callout p p' && bl[1].html === '' && (await focusId()) === bl[1].id, types(bl))
    // 글 맨 앞에서 Enter: 위에 빈 줄(콜아웃 안)
    await load([{ id: 'c', type: 'callout', html: 'Title' }])
    await page.click('[data-edit="c"]'); await page.keyboard.press('Home'); await page.keyboard.press('Enter')
    bl = await blocks(); check('enter at start of callout text: blank line above, inside', types(bl) === 'callout p:1 p:1' && bl[0].html === '' && bl[1].html === '' && bl[2].html === 'Title', bl)

    // --- Backspace
    await load([{ id: 'c', type: 'callout', html: 'T' }, { id: 'k1', type: 'p', html: 'one', indent: 1 }, { id: 'k2', type: 'p', html: '', indent: 1 }, { id: 'k3', type: 'p', html: 'three', indent: 1 }])
    await page.click('[data-edit="k2"]'); await page.keyboard.press('Backspace')
    bl = await blocks(); check('backspace on empty line deletes it', types(bl) === 'callout p:1 p:1' && (await focusId()) === 'k1', types(bl))
    await page.keyboard.type('!')
    check('caret at end of previous line', (await blocks())[1].html === 'one!')
    // 첫 줄 맨 앞 Backspace: 콜아웃 앞 블록에 잇는다. 마지막 줄이 빠지면 콜아웃이 사라진다
    await load([{ id: 'a', type: 'p', html: 'before' }, { id: 'c', type: 'callout', html: '' }, { id: 'k1', type: 'p', html: 'only', indent: 1 }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="k1"]'); await page.keyboard.press('Home'); await page.keyboard.press('Backspace')
    bl = await blocks(); check('backspace at first line merges out and drops the empty callout', types(bl) === 'p p' && bl[0].html === 'beforeonly', types(bl))
    // 글이 있는 콜아웃의 글 맨 앞: 글만 앞 블록으로, 안쪽 블록은 콜아웃에 남는다
    await load([{ id: 'a', type: 'p', html: 'before' }, { id: 'c', type: 'callout', html: 'Title' }, { id: 'k1', type: 'p', html: 'kid', indent: 1 }])
    await page.click('[data-edit="c"]'); await page.keyboard.press('Home'); await page.keyboard.press('Backspace')
    bl = await blocks(); check('backspace at callout text start keeps the callout and its kids', types(bl) === 'p callout p:1' && bl[0].html === 'beforeTitle' && bl[1].html === '', types(bl))
    check('callout without text shows kids only', await page.evaluate(() => document.querySelector('.blk[data-id="c"]').classList.contains('c-notitle')))
    // 하나뿐인 빈 줄에서 Backspace: 콜아웃째 지운다
    await load([{ id: 'a', type: 'p', html: 'before' }, { id: 'c', type: 'callout', html: '' }])
    await page.click('[data-edit="c"]'); await page.keyboard.press('Backspace')
    bl = await blocks(); check('backspace in the only empty line deletes the callout', types(bl) === 'p' && (await focusId()) === 'a', types(bl))
    // 콜아웃 앞 블록 끝에서 Delete: 콜아웃의 글을 당겨 온다(콜아웃과 자식은 남는다)
    await load([{ id: 'a', type: 'p', html: 'x' }, { id: 'c', type: 'callout', html: 'T' }, { id: 'k1', type: 'p', html: 'kid', indent: 1 }])
    await page.click('[data-edit="a"]'); await page.keyboard.press('End'); await page.keyboard.press('Delete')
    bl = await blocks(); check('delete before a callout pulls its text, keeps kids', types(bl) === 'p callout p:1' && bl[0].html === 'xT' && bl[1].html === '', types(bl))

    // --- Tab / Shift+Tab
    await load([{ id: 'c', type: 'callout', html: 'T' }, { id: 'k1', type: 'p', html: 'one', indent: 1 }, { id: 'k2', type: 'p', html: 'two', indent: 1 }])
    await page.click('[data-edit="k1"]'); await page.keyboard.press('Shift+Tab')
    bl = await blocks(); check('shift+tab cannot leave the callout', types(bl) === 'callout p:1 p:1', types(bl))
    await page.click('[data-edit="k2"]'); await page.keyboard.press('Tab')
    bl = await blocks(); check('tab nests under the previous line', types(bl) === 'callout p:1 p:2', types(bl))
    await page.click('[data-edit="c"]'); await page.keyboard.press('Tab')
    bl = await blocks(); check('tab in callout text does nothing', types(bl) === 'callout p:1 p:2', types(bl))

    // --- 슬래시 · 마크다운 단축키 · Ctrl+Alt+숫자: 그 줄만 바뀐다(콜아웃은 그대로)
    await load([{ id: 'c', type: 'callout', html: '' }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="c"]')
    await slash('제목 1', '제목 1')
    bl = await blocks(); check('slash in callout makes a line inside', types(bl) === 'callout h1:1 p' && (await focusId()) === bl[1].id, types(bl))
    await page.keyboard.type('Head')
    check('empty text line hidden after slash', await page.evaluate(() => document.querySelector('.blk[data-id="c"]').classList.contains('c-notitle')))
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z')
    bl = await blocks(); check('undo reverts the slash in one step', types(bl) === 'callout p', bl)
    await load([{ id: 'c', type: 'callout', html: '' }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="c"]')
    await slash('콜아웃', '콜아웃')
    bl = await blocks(); check('callout inside callout', types(bl) === 'callout callout:1 p', types(bl))
    await page.keyboard.type('nested'); await page.keyboard.press('Enter'); await page.keyboard.type('deep')
    bl = await blocks(); check('enter inside nested callout', types(bl) === 'callout callout:1 p:2 p' && bl[2].html === 'deep', types(bl))
    await load([{ id: 'c', type: 'callout', html: '' }])
    await page.click('[data-edit="c"]'); await page.keyboard.type('- item')
    bl = await blocks(); check('markdown shortcut in callout text', types(bl) === 'callout bullet:1' && bl[0].html === '' && bl[1].html === 'item', bl)
    await load([{ id: 'c', type: 'callout', html: 'Big' }])
    await page.click('[data-edit="c"]'); await page.keyboard.press('Control+Alt+Digit2')
    bl = await blocks(); check('turn key in callout text', types(bl) === 'callout h2:1' && bl[1].html === 'Big', bl)

    // --- 붙여넣기: 여러 블록은 상자 안으로
    await load([{ id: 'c', type: 'callout', html: '' }, { id: 'z', type: 'p', html: 'after' }])
    await page.click('[data-edit="c"]')
    await page.evaluate(() => {
      const dt = new DataTransfer(); dt.setData('text/plain', '- a\n- b')
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    })
    await page.waitForTimeout(50)
    bl = await blocks(); check('paste blocks into callout', types(bl) === 'callout bullet:1 bullet:1 p', types(bl))

    // --- 끌어 넣기: 상자 안에 놓으면 안쪽 블록
    await load([{ id: 'c', type: 'callout', html: 'Title' }, { id: 'k1', type: 'p', html: 'kid', indent: 1 }, { id: 'z', type: 'p', html: 'after' }])
    const fb = await (await page.$('.blk[data-id="z"]')).boundingBox()
    await page.mouse.move(fb.x + 30, fb.y + fb.height / 2)
    await page.waitForSelector('.gutter:not([hidden])')
    const g = await (await page.$('.g-handle')).boundingBox()
    const kb = await (await page.$('.blk[data-id="k1"]')).boundingBox()
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down()
    await page.mouse.move(g.x + 10, g.y - 10, { steps: 3 }); await page.mouse.move(g.x + 30, kb.y + kb.height - 3, { steps: 8 }); await page.mouse.up()
    await page.waitForTimeout(60); await settle()
    bl = await blocks(); check('drag into callout box', types(bl) === 'callout p:1 p:1' && bl[2].id === 'z', types(bl))
    check('dragged block drawn inside', await page.evaluate(() => document.querySelector('.blk[data-id="c"] .c-kids').contains(document.querySelector('.blk[data-id="z"]'))))

    // --- 내보내기·가져오기 왕복(Markdown · HTML)
    const sample = [{ id: 'c', type: 'callout', html: 'Title', icon: '🔥' }, { id: 'k1', type: 'p', html: 'kid', indent: 1 }, { id: 'k2', type: 'bullet', html: 'li', indent: 1 }, { id: 'k3', type: 'bullet', html: 'sub', indent: 2 },
      { id: 'k4', type: 'callout', html: '', icon: '💡', indent: 1 }, { id: 'k5', type: 'h2', html: 'inner', indent: 2 }, { id: 'z', type: 'p', html: 'after' }]
    const rt = JSON.parse(await ev(`(() => {
      const list = ${JSON.stringify(sample)}
      const md = blocksToMarkdown(list), m = mdToBlocks(md, { join: true }), h = htmlToBlocks(blocksToHtml(list))
      const sig = (bl) => bl.map((b) => b.type + ':' + (b.indent || 0) + ':' + (b.html || '') + (b.icon ? ':' + b.icon : '')).join('|')
      return JSON.stringify({ md, m: sig(m), h: sig(h), want: sig(list) })
    })()`))
    check('markdown roundtrip keeps callout kids', rt.m === rt.want, rt)
    check('html roundtrip keeps callout kids', rt.h === rt.want, rt)
    // 예전 모양("> 💡 글" 한 줄, 이어지는 줄)도 그대로 읽는다
    const old = await ev(`mdToBlocks('> 💡 one\\n> two\\n\\nafter', { join: true }).map((b) => b.type + ':' + (b.indent || 0) + ':' + b.html).join('|')`)
    check('old callout markdown still reads', old === 'callout:0:one<br>two|p:0:after', old)
  } catch (e) { console.log('EXC', e.stack); check('no exception', false) }
  check('no console errors', errors.length === 0, errors)
  await browser.close()
  process.exit(fails() ? 1 : 0)
})()
