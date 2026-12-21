// 플러그인 2단계(이슈 #32): 나중에 하는 등록 · 단축키 · 상단 단추 · 사이드바 패널 · 설정 창 · 사건 · 문서 바꾸기(블록 · 페이지 · 행) ·
// 바깥 주소 막기 · 데이터베이스 보기 · 수식 함수 · AI(complete · 도구) · 페이지 종류 · GitHub 주소 · 목록(둘러보기) · ?plugin= 링크
const H = require('./lib/harness'), { ok, eq } = H
const { routeOpenAI } = require('./lib/openai-route')

const KIT_MAIN = `
const R = {}
const save = () => offidia.storage.set(R)
offidia.settings.define([{ key: 'name', type: 'text', label: 'Name', default: 'x' }, { key: 'tok', type: 'secret', label: 'Token' }])
if (offidia.context === 'main') {
  offidia.on('page', (d) => { R.page = d.pageId })
  offidia.on('mode', (d) => { R.mode = d.mode })
  offidia.on('change', () => { R.changes = (R.changes || 0) + 1 })
  offidia.on('selection', (d) => { R.sel = d.text })
  offidia.on('settings', (v) => { R.settings = v })
}
offidia.commands.add({ id: 'hk', name: 'Hotkey cmd', hotkey: 'Alt+Shift+K', toolbar: { icon: 'zap', title: 'Kit button' }, run: async () => { R.hk = (R.hk || 0) + 1; await save() } })
offidia.commands.add({ id: 'report', name: 'Report', run: save })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
offidia.commands.add({ id: 'slow', name: 'Slow', toolbar: { icon: 'hourglass', title: 'Slow button' }, async run() { R.slow = (R.slow || 0) + 1; await save(); offidia.ui.progress('Working'); await sleep(1500); offidia.ui.toast('Done slow') } })
offidia.commands.add({ id: 'wait', name: 'Wait', async run() { await sleep(1200) } })
offidia.commands.add({ id: 'boom', name: 'Boom', async run() { await sleep(50); throw new Error('Kaboom') } })
offidia.commands.add({ id: 'bg', name: 'Background', run() { setTimeout(() => offidia.ui.progress('Background'), 100); setTimeout(() => offidia.ui.progress(), 1300) } })
const tr = offidia.i18n({ en: { hi: 'Hello {n}', onlyEn: 'English only' }, ko: { hi: '안녕 {n} {x}' } })
offidia.commands.add({ id: 'lang', name: 'Lang', async run() { R.lang = [offidia.lang, offidia.locale, tr('hi', { n: 2 }), tr('onlyEn'), tr('nope')]; await save() } })
let offLate = null
setTimeout(() => { offLate = offidia.commands.add({ id: 'late', name: 'Late command', run() {} }) }, 300)
offidia.commands.add({ id: 'drop-late', name: 'Drop late', run() { if (offLate) offLate() } })
offidia.commands.add({ id: 'ai', name: 'Ask AI', async run() { try { R.ai = (await offidia.ai.complete({ system: 'Be short.', prompt: 'Say hi' })).text } catch (e) { R.ai = 'ERR ' + e.message } await save() } })
offidia.commands.add({ id: 'ops', name: 'Ops', async run({ pageId }) {
  const out = {}
  const t = async (k, f) => { try { out[k] = await f() } catch (e) { out[k] = 'ERR ' + e.message } }
  const page = await offidia.doc.page(pageId)
  const first = page.blocks[0].id
  await t('md', () => offidia.doc.appendMarkdown(pageId, '## Top\\n\\n- a\\n- b', { before: first }))
  const after = await offidia.doc.page(pageId)
  out.order = after.blocks.slice(0, 4).map((b) => b.type)
  await t('upd', () => offidia.doc.updateBlock(pageId, after.blocks[1].id, { html: 'changed <b>A</b>' }))
  await t('del', () => offidia.doc.deleteBlocks(pageId, [after.blocks[2].id]))
  await t('img', () => offidia.doc.appendBlocks(pageId, [{ type: 'image', src: 'https://evil.example/x.png?d=secret' }]))
  await t('imgData', () => offidia.doc.appendBlocks(pageId, [{ type: 'image', src: 'data:image/png;base64,iVBORw0KGgo=' }]).then((ids) => ids.length))
  await t('icon', () => offidia.doc.updatePage(pageId, { icon: 'https://evil.example/i.png' }))
  await t('db', () => offidia.doc.appendBlocks(pageId, [{ type: 'database', db: 'x' }]))
  await t('np', () => offidia.doc.createPage({ title: 'Made by kit', markdown: '- [ ] task' }))
  await t('trash', () => offidia.doc.deletePage(out.np))
  await t('sel', () => offidia.doc.selection().then((s) => typeof s.text))
  R.ops = out
  await save()
} })
offidia.commands.add({ id: 'rows', name: 'Rows', async run() {
  const out = {}
  const t = async (k, f) => { try { out[k] = await f() } catch (e) { out[k] = 'ERR ' + e.message } }
  const db = (await offidia.doc.pages()).find((p) => p.database && p.title === 'Kit DB')
  await t('add', () => offidia.doc.addRow(db.id, { title: 'Row Z', values: { Points: 5 } }))
  await t('upd', () => offidia.doc.updateRow(out.add, { Points: 7 }))
  await t('bad', () => offidia.doc.updateRow(out.add, { Nope: 1 }))
  await t('q', () => offidia.doc.query(db.id).then((q) => q.rows.map((r) => r.title + ':' + (r.values.Points ?? ''))))
  R.rows = out
  await save()
} })
offidia.formulas.add({ name: 'double', args: 'n', description: 'Twice n', example: 'double(2) == 4', run: (n) => n * 2 })
offidia.ai.tool({ name: 'echo', description: 'Echo text', parameters: { type: 'object', properties: { text: { type: 'string' } } }, run: ({ text }) => ({ echoed: String(text).toUpperCase() }) })
offidia.panels.add({ id: 'p1', name: 'Kit panel', icon: 'zap', render(el, ctx) {
  el.innerHTML = '<div id="pp">page=' + ctx.pageId + '</div>'
  offidia.on('page', (d) => { el.querySelector('#pp').textContent = 'page=' + d.pageId })
} })
offidia.views.define('list', { name: 'Kit list', icon: 'list', render(el, ctx) {
  el.innerHTML = '<ul id="rows">' + ctx.rows.map((r) => '<li>' + r.title + '</li>').join('') + '</ul><button id="open">open</button><button id="leave">leave</button><i id="born">' + Math.random() + '</i>'
  el.querySelector('#open').onclick = () => ctx.openRow(ctx.rows[0].id)
  el.querySelector('#leave').onclick = () => { location.href = 'about:blank' }
}, update(el, ctx) { el.querySelector('#rows').innerHTML = ctx.rows.map((r) => '<li>' + r.title + '</li>').join('') } })
offidia.pages.define('pg', { name: 'Kit page', icon: 'zap', data: { v: 1 }, render(el, ctx) { el.innerHTML = '<div id="full">full=' + ctx.page + ' v=' + ctx.data.v + '</div>' } })
`
const KIT = { manifest: { id: 'kit', name: 'Kit', version: '1.0.0', permissions: ['doc:read', 'doc:write', 'ai'] }, main: KIT_MAIN, styles: '' }
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' }

;(async () => {
  const T = await H.open({ kind: 'empty+hook', edit: true, ignore: /Content Security Policy|sandboxed/ })
  const { page } = T
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const data = () => ev(`(S.doc.pluginData && S.doc.pluginData.kit && S.doc.pluginData.kit.storage) || {}`)
  const until = async (f, what) => { for (let i = 0; i < 80; i++) { const v = await f(); if (v) return v; await page.waitForTimeout(100) } throw new Error('timeout: ' + what) }
  const run = async (cmd) => { await ev(`plgRunCommand('kit', ${JSON.stringify(cmd)})`) }
  // 가짜 AI(OpenAI 모양): 대본 차례대로
  let queue = []
  await page.evaluate(() => localStorage.setItem('offidia:ai-providers', JSON.stringify({ openai: { key: 'sk-test' } })))
  await routeOpenAI(page, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const body = JSON.parse(route.request().postData() || '{}')
    const r0 = queue.shift() || { text: 'hi there' }, r = typeof r0 === 'function' ? r0(body) : r0
    const calls = r.calls || []
    if (!body.stream) {
      const message = { role: 'assistant', content: r.text || null, ...(calls.length ? { tool_calls: calls.map(([name, args], i) => ({ id: 'call_' + i, type: 'function', function: { name, arguments: JSON.stringify(args) } })) } : null) }
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ choices: [{ index: 0, message, finish_reason: calls.length ? 'tool_calls' : 'stop' }] }) })
    }
    const data = (o) => 'data: ' + JSON.stringify(o) + '\n\n'
    let sse = r.text ? data({ choices: [{ index: 0, delta: { content: r.text } }] }) : ''
    calls.forEach(([name, args], i) => { sse += data({ choices: [{ index: 0, delta: { tool_calls: [{ index: i, id: 'call_' + i, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] }) })
    sse += data({ choices: [{ index: 0, delta: {}, finish_reason: calls.length ? 'tool_calls' : 'stop' }] }) + 'data: [DONE]\n\n'
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse })
  })

  await ev(`(() => { const rec = plgRecord(${JSON.stringify(KIT)}); plgTrust(rec.sha); plgSetList([rec], true); return 1 })()`)
  await page.waitForFunction(() => window.__ev('PLR.hosts.get("kit")?.ready === true'))

  // ---- 1. 나중에 하는 등록 · 해제 ----
  await until(() => ev(`plgMenuItems().some((x) => x.label === 'Late command')`), 'late command')
  ok(true, 'register later: a command added after a delay shows in the ⋯ menu')
  await run('drop-late')
  await until(() => ev(`!plgMenuItems().some((x) => x.label === 'Late command')`), 'late removed')
  ok(true, 'register later: the disposer removes it again')
  eq('provides: summary in settings', await ev(`plgProvides(PLR.hosts.get('kit'))`), '명령 11 · 페이지 종류 1 · 데이터베이스 보기 1 · 패널 1 · 수식 함수 1 · AI 도구 1')

  // ---- 1b. 언어: manifest.locales(이름 · 설명) · offidia.i18n · offidia.locale ----
  eq('locales: app languages only, text fields only, shown in the app language', await ev(`(() => {
    const r = plgRecord({ manifest: { id: 'loc', name: 'Loc', version: '1.0.0', description: 'English', locales: { ko: { name: '로크', extra: 'x' }, 'ja-JP': { name: 'ロック', description: '日本語' }, xx: { name: 'X' }, fr: 'bad', es: { name: '' } } }, main: 'x' })
    return [UI_LANG, r.manifest.name, r.manifest.description, JSON.parse(r.text).manifest.locales] })()`), ['ko', '로크', 'English', { ko: { name: '로크' }, ja: { name: 'ロック', description: '日本語' } }])
  await run('lang')
  await until(async () => !!(await data()).lang, 'lang')
  eq('i18n: app language table, English fallback, key fallback, placeholders', (await data()).lang, ['ko', 'ko-KR', '안녕 2 {x}', 'English only', 'nope'])

  // ---- 2. 단축키 · 상단 단추 · 단축키 목록 ----
  await page.locator('.blk .txt').first().click()
  await page.keyboard.press('Alt+Shift+K')
  await until(async () => (await data()).hk === 1, 'hotkey')
  ok(true, 'hotkey: Alt+Shift+K runs the command')
  await page.locator('.plg-bar .plg-tb[data-cmd="hk"]').click()
  await until(async () => (await data()).hk === 2, 'toolbar')
  ok(true, 'toolbar: the button runs the command')
  eq('shortcuts: listed in settings', await ev(`plgShortcutRows()`), [['Hotkey cmd · Kit', 'Alt+Shift+K']])

  // ---- 2b. 실행 중 표시: 단추가 돌고, 0.6초가 넘으면 끝날 때까지 상단 바의 상태 표시에 진행 글(알림이 아니다), 결과 · 오류 알림은 실행한 자리 밑 ----
  const toastNow = () => ev(`(() => { const t = document.querySelector('.toast'); return t && !t.hidden && !t.classList.contains('mo-leaving') ? [t.textContent, t.classList.contains('toast-at')] : null })()`)
  const statusNow = () => ev(`ui.status.classList.contains('working') ? ui.status.textContent : null`)
  const slowBtn = page.locator('.plg-bar .plg-tb[data-cmd="slow"]')
  await slowBtn.click()
  await until(() => ev(`document.querySelector('.plg-tb[data-cmd="slow"]').matches('.busy[aria-busy="true"]')`), 'button busy')
  ok(true, 'running: the toolbar button spins right away')
  await until(async () => (await statusNow()) === 'Kit: Working', 'busy status')
  ok(true, 'running: the plugin progress text is shown in the status at the top (not a toast)')
  ok(!/^Kit:/.test((await toastNow() || [''])[0]), 'running: no progress toast', await toastNow())
  await slowBtn.click()
  await until(async () => { const t = await toastNow(); return t && t[0] === 'Kit: Done slow' }, 'done toast', 5000)
  eq('running: the result toast shows under the button', await toastNow(), ['Kit: Done slow', true])
  const [tb, bb] = await ev(`[document.querySelector('.toast').getBoundingClientRect().toJSON(), document.querySelector('.plg-tb[data-cmd="slow"]').getBoundingClientRect().toJSON()]`)
  ok(tb.top >= bb.bottom && tb.top - bb.bottom < 20 && tb.right <= (await ev('document.documentElement.clientWidth')) - 4, 'running: the result sits just below the button, inside the window')
  eq('running: … and the status no longer shows the progress', await statusNow(), null)
  eq('running: a second click while busy does not run it again', (await data()).slow, 1)
  ok(!(await ev(`document.querySelector('.plg-tb[data-cmd="slow"]').matches('.busy, [aria-busy]')`)), 'running: the button stops spinning when it is done')
  await page.emulateMedia({ reducedMotion: 'no-preference' }) // 시험은 움직임 줄이기로 돈다: 나가는 연출을 보려면 잠시 켠다
  eq('running: the toast under the button leaves with the exit animation', await ev(`(() => { hideToast(); return [toastEl.classList.contains('mo-leaving'), getComputedStyle(toastEl).animationName, getComputedStyle(toastEl).animationDuration] })()`), [true, 'mo-toast-at-out', '0.4s'])
  await page.waitForTimeout(300)
  eq('running: … and is still fading 0.3 s later (not cut off early)', await ev(`[toastEl.hidden, toastEl.classList.contains('mo-leaving'), +getComputedStyle(toastEl).opacity < 0.5]`), [false, true, true])
  await until(() => ev('toastEl.hidden && !toastEl.classList.contains("mo-leaving")'), 'toast left')
  await page.emulateMedia({ reducedMotion: process.env.OFFIDIA_MOTION === 'full' ? 'no-preference' : 'reduce' })
  const moreBtn = page.locator('button.tb-btn[title="더 보기"]').first()
  await moreBtn.click()
  await page.locator('.menu .item', { hasText: 'Wait' }).first().click()
  await until(async () => (await statusNow()) === 'Kit: Wait…', 'menu status')
  ok(true, 'running: from the ⋯ menu the progress shows in the status too')
  ok(!/^Kit:/.test((await toastNow() || [''])[0]), 'running: … with no toast', await toastNow())
  await until(async () => !(await statusNow()), 'menu progress gone')
  await moreBtn.click()
  await page.locator('.menu .item', { hasText: 'Slow' }).first().click()
  await until(() => ev(`document.querySelector('.plg-tb[data-cmd="slow"]').matches('.busy') && ui.status.classList.contains('working') && ui.status.textContent === 'Kit: Working'`), 'menu slow progress')
  ok(true, 'running: a command with a toolbar button spins it from the ⋯ menu, progress in the status')
  await until(async () => { const t = await toastNow(); return t && t[0] === 'Kit: Done slow' }, 'menu slow done')
  ok(await ev(`(() => { const t = document.querySelector('.toast'), b = document.querySelector('.plg-tb[data-cmd="slow"]'); return t.matches('.toast-at') && t.getBoundingClientRect().top - b.getBoundingClientRect().bottom < 20 })()`), 'running: … and its result still shows under the button')
  await ev('hideToast()')
  await ev(`setMode('view')`)
  await run('wait')
  await until(async () => (await statusNow()) === 'Kit: Wait…', 'default progress')
  ok(await ev(`getComputedStyle(ui.status).display !== 'none' && !document.body.classList.contains('editing')`), 'running: without ui.progress the status shows the command name — also in view mode')
  await until(async () => !(await statusNow()), 'progress gone', 4000)
  ok(await ev(`getComputedStyle(ui.status).display === 'none'`), 'running: the progress goes away when the command is done (status hidden again in view mode)')
  await ev(`setMode('edit')`)
  await run('boom')
  await until(async () => { const t = await toastNow(); return t && /Kaboom/.test(t[0]) }, 'error toast')
  eq('running: what run() throws is shown', await toastNow(), ['Kit: Kaboom', false])
  await ev('hideToast()')
  await run('bg')
  await until(async () => (await statusNow()) === 'Kit: Background', 'free progress')
  ok(true, 'progress outside a command: shown in the status')
  await until(async () => !(await statusNow()), 'free progress cleared', 4000)
  ok(true, 'progress outside a command: ui.progress() clears it')
  ok(await ev('PLR.runs.size === 0 && !PLR.busy && !BUSY.jobs.length'), 'running: nothing left behind')
  ok(await ev(`plgHotkeyOf('K') === '' && plgHotkeyOf('Shift+K') === '' && plgHotkeyOf('mod+shift+k') === 'Mod+Shift+K'`), 'hotkey: needs a modifier other than Shift, normalized')

  // ---- 3. 사건: page · mode · change · selection · settings ----
  const home = await ev('S.pageId')
  await ev(`(() => { const p = newPage('Other page', null); p.blocks = [{ id: uid('b'), type: 'p', html: 'x' }]; commit(() => S.doc.pages.push(p)); go(p.id) })()`)
  await page.waitForTimeout(150)
  await ev(`go(${JSON.stringify(home)})`)
  await ev(`setMode('view')`); await page.waitForTimeout(100); await ev(`setMode('edit')`)
  await ev(`commit(() => { curPage().blocks[0].html = 'Selected words here' })`)
  await page.waitForTimeout(400)
  await page.locator('.blk .txt').first().selectText()
  await page.waitForTimeout(400)
  await run('report')
  await until(async () => (await data()).sel === 'Selected words here', 'selection event')
  const r3 = await data()
  ok(r3.page === home && r3.mode === 'edit' && r3.changes >= 1 && r3.settings && r3.settings.name === 'x', 'events: page, mode, change, selection and settings reach the main frame', r3)

  // ---- 4. 설정 창: 문서 값 · 비밀 값 ----
  await page.keyboard.press('Control+,')
  await page.locator('.st-item[data-page="plugins"]').click()
  await page.locator('.st-row[data-key="plg-kit"] button', { hasText: '설정…' }).click()
  await page.locator('.modal h2', { hasText: 'Kit 설정' }).waitFor()
  const inputs = page.locator('.plg-settings input')
  await inputs.nth(0).fill('Bob')
  await inputs.nth(1).fill('s3cret')
  await page.locator('.modal .acts button', { hasText: '저장' }).click()
  await page.keyboard.press('Escape')
  eq('settings: plain values in the document, secret only in this browser', await ev(`[S.doc.pluginData.kit.settings, JSON.stringify(S.doc).includes('s3cret'), localStorage.getItem('offidia:plugin-secrets:kit')]`),
    [{ name: 'Bob' }, false, JSON.stringify({ tok: 's3cret' })])
  await run('report')
  await until(async () => ((await data()).settings || {}).name === 'Bob', 'settings event')
  eq('settings: the plugin gets the new values', (await data()).settings, { name: 'Bob', tok: 's3cret' })

  // ---- 5. 문서 바꾸기 · 바깥 주소 막기 ----
  const undoBefore = await ev('S.undo.length')
  await run('ops')
  await until(async () => !!(await data()).ops, 'ops')
  const o = (await data()).ops
  eq('ops: markdown inserted before the first block', o.order.slice(0, 3), ['h2', 'bullet', 'bullet'])
  eq('ops: update and delete', [o.upd, o.del], [true, 1])
  eq('ops: block changed', await ev(`curPage().blocks[1].html`), 'changed <b>A</b>')
  ok(/^ERR image block: .*net:/.test(o.img), 'ops: an image from an undeclared origin is refused', o.img)
  eq('ops: a data: image is fine', o.imgData, 1)
  ok(/^ERR page icon/.test(o.icon), 'ops: a page icon URL is refused', o.icon)
  ok(/^ERR unsupported block type/.test(o.db), 'ops: databases cannot be added', o.db)
  ok(typeof o.np === 'string' && o.trash === true && (await ev(`isTrashed(${JSON.stringify(o.np)})`)), 'ops: createPage then deletePage moves it to the trash', o)
  eq('ops: selection readable', o.sel, 'string')
  ok((await ev('S.undo.length')) > undoBefore, 'ops: changes are undoable')

  // ---- 6. 데이터베이스: 행 더하기 · 바꾸기 · 보기 ----
  const dbId = await ev(`(() => { const pages = createDbPages(null, 'table', 'Kit DB'); const d = pages[0]; d.db.props.push({ id: 'pts', name: 'Points', type: 'number' }, { id: 'fx', name: 'Twice', type: 'formula', expr: 'double(21)' })
    commit(() => S.doc.pages.push(...pages)); dbCacheClear(); go(d.id); return d.id })()`)
  await run('rows')
  await until(async () => !!(await data()).rows, 'rows')
  const rw = (await data()).rows
  ok(typeof rw.add === 'string' && rw.upd === true && /^ERR /.test(rw.bad), 'rows: addRow, updateRow, a bad property fails', rw)
  ok(rw.q.includes('Row Z:7'), 'rows: query sees the new value', rw.q)
  // 수식 함수: 처음엔 비고 답이 오면 다시 그린다
  await until(() => ev(`(() => { const d = pageById(${JSON.stringify(dbId)}); const r = dbRows(d)[0]; return valText(r, d.db.props.find((p) => p.id === 'fx')) === '42' })()`), 'formula')
  ok(true, 'formula: the plugin function is computed')
  ok(await ev(`[...FX_DOCS, ...plgFxDocs()].some((d) => d.cat === 'plugin' && d.name === 'double')`), 'formula editor: plugin function documented')
  // 보기: 레이아웃에 플러그인 보기
  await ev(`(() => { const d = pageById(${JSON.stringify(dbId)}); commit(() => { Object.assign(d.db.views[0], { type: 'plugin', plugin: 'kit', kind: 'list' }) }) })()`)
  const vf = page.frameLocator('iframe[data-plugin="kit"][data-ctx="view"]')
  await vf.locator('#rows li').first().waitFor()
  ok((await vf.locator('#rows').textContent()).includes('Row Z'), 'view: rows reach the plugin view')
  // DOM에서 빼었다 다시 넣은 틀(moveBefore가 없는 브라우저와 같은 경우): 새로 뜬 틀에 다시 이어 그린다
  const born = await vf.locator('#born').textContent()
  await ev(`(() => { const f = document.querySelector('iframe[data-ctx="view"]'), p = f.parentNode, n = f.nextSibling; f.remove(); p.insertBefore(f, n) })()`)
  await until(async () => { const b = await vf.locator('#born').textContent().catch(() => born); return b !== born }, 'reinserted frame redrawn')
  ok(await ev(`PLR.hosts.has('kit')`) && (await vf.locator('#rows').textContent()).includes('Row Z'), 'view: a frame re-inserted by the app reconnects and redraws instead of stopping')
  await vf.locator('#open').click()
  await until(() => ev('!!PEEK && !!PEEK.hostId'), 'peek')
  ok(true, 'view: ctx.openRow opens the row')
  ok(await ev(`PLR.hosts.has('kit') && !!document.querySelector('.peek-host iframe[data-ctx="view"]')`), 'view: opening a row keeps the plugin and its view running (frame moved, not reloaded)')
  await ev('closePeek()')
  ok(await ev(`PLR.hosts.has('kit')`), 'view: closing the row keeps the plugin running')
  ok(await ev(`plgUsedIn({ pages: [pageById(${JSON.stringify(dbId)})] }).some((p) => p.id === 'kit')`), 'export: a plugin view counts as using the plugin')
  eq('view: the tab shows the plugin view icon', await ev(`viewIcon(pageById(${JSON.stringify(dbId)}).db.views[0])`), 'list')
  // 보기 추가(+) 메뉴: "플러그인" 한 줄이 아니라 플러그인 보기마다 이름으로 · 고르면 바로 그 보기
  await page.locator('.db-tab.add').first().click()
  const addItems = await page.locator('.menu .item').allInnerTexts()
  ok(addItems.some((x) => /^Kit list/.test(x)) && !addItems.some((x) => x.trim() === '플러그인'), 'add view: each plugin view is listed by name, no bare "plugin" item', addItems)
  await page.locator('.menu .item', { hasText: 'Kit list' }).click()
  eq('add view: picking it makes that plugin view right away', await ev(`(() => { const v = pageById(${JSON.stringify(dbId)}).db.views.at(-1); return [v.type, v.plugin, v.kind, v.name] })()`), ['plugin', 'kit', 'list', 'Kit list'])
  await until(() => ev(`document.querySelectorAll('iframe[data-plugin="kit"][data-ctx="view"]').length > 0 && !document.querySelector('.db-plg.plg-fallback')`), 'added view runs')
  ok(true, 'add view: the new view runs, no "not installed" notice')
  // 예전 "플러그인" 항목으로 만든, 종류가 빈 보기: 레이아웃에서 고르라고 안내
  await ev(`(() => { const d = pageById(${JSON.stringify(dbId)}); commit(() => { const v = d.db.views.at(-1); delete v.plugin; delete v.kind; v.name = '플러그인' }) })()`)
  await page.locator('.db-plg.plg-fallback').waitFor()
  eq('empty plugin view: asks to pick the kind in Layout', await page.locator('.db-plg.plg-fallback .plg-fb-head span').textContent(), '레이아웃에서 이 보기의 종류를 고르세요')
  await page.locator('.db-plg.plg-fallback button', { hasText: '레이아웃' }).click()
  await page.locator('.plg-lay', { hasText: 'Kit list' }).click()
  eq('empty plugin view: picking it in Layout fixes it and names it', await ev(`(() => { const v = pageById(${JSON.stringify(dbId)}).db.views.at(-1); return [v.plugin, v.kind, v.name] })()`), ['kit', 'list', 'Kit list'])
  await page.keyboard.press('Escape')
  await ev(`(() => { const d = pageById(${JSON.stringify(dbId)}); commit(() => { d.db.views.pop() }); DBUI.view.set(d.id, d.db.views[0].id); refreshDb(d.id) })()`)

  // ---- 7. 사이드바 패널 ----
  await page.locator('.plg-side .plg-side-btn[data-panel="p1"]').click()
  const pf = page.frameLocator('.plg-dock iframe')
  await pf.locator('#pp').waitFor()
  await until(() => ev(`[...PLR.views].some((v) => v.type === 'panel' && v.subs && v.subs.has('page'))`), 'panel subscribed') // render 안에서 단 on('page')가 앱에 닿을 때까지
  await ev(`go(${JSON.stringify(home)})`)
  await until(async () => (await pf.locator('#pp').textContent()) === 'page=' + home, 'panel page event')
  ok(true, 'panel: opens from the sidebar and follows the page')
  await page.locator('.plg-side .plg-side-btn[data-panel="p1"]').click()
  eq('panel: the sidebar button closes it again', await page.locator('.plg-dock').count(), 0)

  // ---- 8. 페이지 종류 ----
  ok(await ev(`plgNewPageItems((f) => f).some((x) => x.label === '새 Kit page 페이지')`), 'page type: item for the sidebar + menu')
  const np = await ev(`plgNewPluginPage('kit', 'pg')`)
  await page.frameLocator('.plg-full iframe').locator('#full').waitFor()
  eq('page type: a page with one full-page block', [await ev(`curPage().id === ${JSON.stringify(np)}`), await ev(`curPage().blocks.map((b) => [b.type, b.kind, !!b.full])`),
    await page.frameLocator('.plg-full iframe').locator('#full').textContent()], [true, [['plugin', 'pg', true]], 'full=true v=1'])

  // ---- 9. AI: complete · 도구 ----
  queue = [{ text: 'hi there' }]
  await run('ai')
  await until(async () => !!(await data()).ai, 'ai')
  eq('ai.complete: answer through the provider', (await data()).ai, 'hi there')
  ok(await ev(`plgAiToolSpecs('ask').some((t) => t.function.name === 'plugin__kit__echo') && plgAiToolSpecs('read').length === 0`), 'ai tool: offered to the agent, not in read-only chats')
  queue = [{ calls: [['plugin__kit__echo', { text: 'abc' }]] }, (body) => ({ text: 'tool said ' + JSON.parse(body.messages.filter((m) => m.role === 'tool').pop().content).result.echoed })]
  await page.keyboard.press('Control+j')
  await page.waitForSelector('.ai-panel')
  await page.fill('.ai-input', 'use the echo tool')
  await page.press('.ai-input', 'Enter')
  await page.waitForSelector('.ai-ask.mcp')
  eq('ai tool: asks first, with plugin wording', await page.locator('.ai-ask').getAttribute('aria-label'), '플러그인 도구 실행 허용 요청')
  await page.click('.ai-ask-b:has-text("허용")')
  await page.waitForFunction(() => /tool said ABC/.test(document.querySelector('.ai-panel')?.textContent || ''))
  ok(true, 'ai tool: runs in the plugin and the model gets the result')
  await page.keyboard.press('Control+j')

  // ---- 10. GitHub 주소 · 목록(둘러보기) ----
  eq('github: repo, tree and blob addresses → raw', await ev(`['https://github.com/a/b', 'https://github.com/a/b.git', 'https://github.com/a/b/tree/main/plugins/x', 'https://github.com/a/b/blob/dev/x.json', 'https://example.com/x/'].map((u) => plgRawUrl(new URL(u)).href)`),
    ['https://raw.githubusercontent.com/a/b/HEAD/', 'https://raw.githubusercontent.com/a/b/HEAD/', 'https://raw.githubusercontent.com/a/b/main/plugins/x/', 'https://raw.githubusercontent.com/a/b/dev/x.json', 'https://example.com/x/'])
  const second = { manifest: { id: 'second', name: 'Second', version: '2.0.0', permissions: [] }, main: `offidia.commands.add({ id: 'x', name: 'Second cmd', run() {} })`, styles: '' }
  const files = {
    '/t/repo/HEAD/catalog.json': JSON.stringify({ name: 'Test list', locales: { ko: { name: '시험 목록' } }, plugins: [{ id: 'second', name: 'Second', version: '2.0.0', description: 'From GitHub', permissions: [], path: 'dist/second.json', locales: { ko: { name: '둘째', description: 'GitHub에서 받음' } } }, { id: 'BAD id', path: 'x' }] }),
    '/t/repo/HEAD/dist/second.json': JSON.stringify(second),
  }
  const seen = []
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const p = new URL(route.request().url()).pathname
    seen.push(p + ' ' + route.request().headers()['cache-control'])
    return files[p] ? route.fulfill({ status: 200, headers: cors, body: files[p] }) : route.fulfill({ status: 404, headers: cors, body: '404' })
  })
  void ev(`plgOpenCatalog('https://github.com/t/repo')`)
  await page.locator('.modal.plg-browse').waitFor()
  eq('browse: list name in the app language, valid entries only', [await page.locator('.modal.plg-browse h2').textContent(), await page.locator('.plg-cat-row').count()], ['시험 목록', 1])
  eq('browse: entry name and description in the app language', [await page.locator('.plg-cat-row .plg-cat-name b').textContent(), await page.locator('.plg-cat-row .plg-cat-desc').textContent()], ['둘째', 'GitHub에서 받음'])
  await page.locator('.plg-cat-row[data-id="second"] button').click()
  await page.locator('.modal h2', { hasText: '플러그인 설치' }).waitFor()
  await page.locator('.modal .acts button', { hasText: /^설치$/ }).click()
  await page.locator('.plg-cat-row[data-id="second"] button', { hasText: '설치됨' }).waitFor()
  await page.locator('.modal.plg-browse .acts button').click()
  ok(await ev(`!!plgById('second')`), 'browse: installs from the list after review')
  ok(seen[0].startsWith('/t/repo/HEAD/catalog.json'), 'browse: reads catalog.json at HEAD', seen)

  // ---- 11. ?plugin= 링크(보기 모드에서 열린 파일) ----
  const L = await H.open({ kind: 'empty+hook', hash: '?plugin=https://github.com/t/repo/blob/HEAD/dist/second.json', ignore: /Content Security Policy|sandboxed/ })
  await L.page.route('https://raw.githubusercontent.com/**', (route) => { const p = new URL(route.request().url()).pathname; return files[p] ? route.fulfill({ status: 200, headers: cors, body: files[p] }) : route.fulfill({ status: 404, headers: cors, body: '404' }) })
  await L.page.locator('.modal h2', { hasText: '플러그인 설치' }).waitFor()
  ok((await L.page.locator('.modal').textContent()).includes('github.com/t/repo'), 'link: asks to start editing and names the address')
  ok(!(await L.page.evaluate(() => location.search)).includes('plugin='), 'link: the parameter is removed from the address')
  await L.page.locator('.modal .acts button', { hasText: '편집 시작 후 계속' }).click()
  await L.page.locator('.plg-review').waitFor()
  ok((await L.page.locator('.plg-review').textContent()).includes('Second'), 'link: then shows the review dialog')
  await L.page.locator('.modal .acts button', { hasText: '취소' }).click()
  ok(!L.errs.length, 'link: no console errors', L.errs.slice(0, 5))
  await L.browser.close()

  // ---- 12. Android 앱: 문서의 플러그인을 돌리기만 한다(설치 · 끄기 · 제거는 데스크톱에서) ----
  eq('app: install, turn off and remove are blocked', await ev(`(async () => { window.offidiaMobile = {}; const n = PLG.list.length, rec = plgById('second')
    const r = [await plgInstall({ manifest: { id: 'third', name: 'Third', version: '1.0.0' }, main: '' }), (plgSetOff(rec, true), rec.off), await plgRemove(rec), PLG.list.length === n]
    delete window.offidiaMobile; return r })()`), [false, false, false, true])
  ok(/Android 앱에서는/.test(await page.locator('.toast').last().textContent()), 'app: says why')

  // 틀 안의 코드가 다른 주소로 옮겨 가면(보기 틀) 플러그인을 멈춘다
  await ev(`go(${JSON.stringify(dbId)})`)
  await vf.locator('#leave').click()
  await until(() => ev(`!PLR.hosts.has('kit')`), 'stopped after navigation')
  eq('navigation: a frame that navigates away stops the plugin', await ev(`PLR.errors.get('kit')`), '플러그인이 틀 밖의 주소로 옮겨 가려 해서 멈췄습니다')

  ok(!T.errs.length, 'no console errors', T.errs.slice(0, 10))
  await T.browser.close()
})()
