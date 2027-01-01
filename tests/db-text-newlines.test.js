const { ok, boot, full } = require('./lib/db-full-env')

;(async () => {
  const t = await boot(), doc = full(), get = (id) => doc.pages.find((p) => p.id === id)
  const db = get('D').db
  db.props.push({ id: 'note', name: 'Note', type: 'text' },
    { id: 'lines', name: 'Lines', type: 'formula', expr: 'prop("Note").split("|").join("\\n")' },
    { id: 'styled', name: 'Styled', type: 'formula', expr: 'style(prop("Note").split("|").join("\\n"), "b")' })
  get('P').db.props.push({ id: 'details', name: 'Details', type: 'text' })
  db.props.push({ id: 'related', name: 'Related', type: 'rollup', rel: 'rel', target: 'details', calc: 'show' })
  get('r1').props.note = 'red|blue|green'
  get('r1').props.rel = ['q1']
  get('q1').props.details = 'red\nblue\ngreen'
  for (const v of db.views) v.hidden = db.props.filter((p) => !['title', 'note', 'lines', 'styled', 'related'].includes(p.id)).map((p) => p.id)
  await t.load(doc, '#p/D')

  const cell = (id) => t.page.locator(`.db-tr[data-row="r1"] [data-prop="${id}"]`)
  const displaysLines = (el) => el.evaluate((box) => {
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walk.nextNode()) && !node.data.includes('red\nblue\ngreen')) {}
    if (!node) return false
    const rects = ['red', 'blue', 'green'].map((s) => {
      const range = document.createRange(), from = node.data.indexOf(s)
      range.setStart(node, from); range.setEnd(node, from + s.length)
      return range.getBoundingClientRect()
    })
    return rects[0].top < rects[1].top && rects[1].top < rects[2].top && rects[2].bottom <= box.getBoundingClientRect().bottom + 1
  })
  for (const id of ['lines', 'styled', 'related']) ok(await displaysLines(cell(id)), 'table shows all three lines of ' + id)
  for (const [id, row] of [['v2', '.db-card'], ['v4', '.db-li']]) {
    await t.E(`DBUI.view.set('D', '${id}'); renderAll()`)
    for (const name of ['Lines', 'Styled', 'Related']) {
      const val = t.page.locator(`${row}[data-row="r1"] .cp[title="${name}"]`)
      ok(await displaysLines(val), id + ' shows all three lines of ' + name)
    }
  }
  await t.E("DBUI.view.set('D', 'v1'); renderAll()")
  const note = cell('note'), editor = note.locator('.db-cell-input')
  await note.click({ position: { x: 10, y: 10 } })
  await editor.fill('red')
  await editor.press('Shift+Enter')
  ok(await editor.count() === 1, 'Shift+Enter keeps the text editor open')
  if (await editor.count()) {
    await t.page.keyboard.insertText('blue\ngreen')
    await editor.press('Enter')
    ok((await t.pg('r1')).props.note === 'red\nblue\ngreen', 'Enter saves all lines')
    await editor.waitFor({ state: 'detached' })
    await note.scrollIntoViewIfNeeded()
    ok(await displaysLines(note), 'the edited text fits in the table row')
    await note.click({ position: { x: 10, y: 10 } })
    await editor.fill('discard')
    await editor.press('Escape')
    ok((await t.pg('r1')).props.note === 'red\nblue\ngreen', 'Escape preserves the saved value')
    const save = async (text) => {
      await note.click({ position: { x: 10, y: 10 } })
      await editor.fill(text)
      await editor.press('Enter')
      await editor.waitFor({ state: 'detached' })
      return (await t.pg('r1')).props.note
    }
    ok(await save('  red\n\n  blue \n') === 'red\n\n  blue', 'saving trims both ends and keeps the inner lines')
    await save('   ')
    ok(await t.E(`isEmptyVal(pageById('r1'), propById(dbPageOf('D'), 'note'))`), 'a cell with only spaces is saved as empty')
  }
  await t.done()
})().catch((e) => { console.error(e); process.exit(1) })
