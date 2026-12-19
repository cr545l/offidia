// AI 에이전트의 나머지 도구: JSON 블록 · 블록 속성 · 블록 옮기기 · 하위 페이지로 · 페이지 설정(늘 묻는 잠금 풀기) · 댓글 ·
// 휴지통 · 복제 · 즐겨찾기 · 페이지 템플릿 · 버전 기록 · 워크스페이스 · 사용자 이모지 · 버튼 · 동기화 블록 ·
// 데이터베이스(버튼 속성 · 자동화 · 하위 항목 · 행 템플릿 · 행 옮기기/복제 · 보기 설정 · CSV).
// 프로바이더는 가로채 미리 적어 둔 도구 호출을 차례로 돌려준다(네트워크를 쓰지 않는다).
const H = require('./lib/harness'), { ok, eq } = H
const { routeOpenAI } = require('./lib/openai-route')
const KEY = 'sk-test-openai-1234567890abcd'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
;(async () => {
  const { page, errs } = await H.open({ kind: 'empty+hook', edit: true, ignore: /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FILE_NOT_FOUND|ERR_CONNECTION/ })
  const ev = (s) => page.evaluate((x) => window.__ev(x), s)
  const doc = () => page.evaluate(() => window.offidia.doc())
  const pages = async () => (await doc()).pages
  const pageOf = async (id) => (await pages()).find((p) => p.id === id)
  await page.evaluate((k) => localStorage.setItem('offidia:ai-providers', JSON.stringify({ openai: { key: k } })), KEY)
  await page.route('https://img.example.org/**', (route) => route.fulfill({ status: 200, headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' }, body: PNG }))

  const reqs = []
  let queue = [], seq = 0
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' }
  await routeOpenAI(page, async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    reqs.push(JSON.parse(req.postData() || '{}'))
    const r = queue.shift() || { text: '끝' }
    const message = r.calls
      ? { role: 'assistant', content: null, tool_calls: r.calls.map(([name, args]) => ({ id: 'call_' + ++seq, type: 'function', function: { name, arguments: JSON.stringify(args) } })) }
      : { role: 'assistant', content: r.text }
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ choices: [{ index: 0, message }] }) })
  })
  const idle = () => page.waitForFunction(() => !document.querySelector('.ai-a.busy'))
  const send = async (text) => { await page.fill('.ai-input', text); await page.press('.ai-input', 'Enter') }
  const results = (s0) => reqs[reqs.length - 1].messages.filter((m) => m.role === 'tool' && Number(m.tool_call_id.slice(5)) > s0).map((m) => JSON.parse(m.content))
  /** 도구 호출들을 한 단계씩 돌리고, 그 호출들의 결과를 돌려준다. answer를 주면 나오는 승인 카드마다 그 단추를 누른다 */
  const run = async (steps, { text = '해 줘', answer = null } = {}) => {
    const s0 = seq
    queue = [...steps.map((calls) => ({ calls })), { text: '했습니다.' }]
    await send(text)
    if (answer) {
      for (;;) {
        const which = await Promise.race([page.waitForSelector('.ai-ask').then(() => 'ask'), idle().then(() => 'idle')])
        if (which === 'idle') break
        await page.click(`.ai-ask-b:has-text("${answer}")`)
        await page.waitForFunction(() => !document.querySelector('.ai-ask'))
      }
    }
    await idle()
    return results(s0)
  }
  const one = async (name, args, opt) => (await run([[[name, args]]], opt))[0]

  await page.keyboard.press('Control+j')
  await page.waitForSelector('.ai-panel')

  // ---- 1. JSON 블록으로 만들기 (허용 카드에서 "이 대화에서 모두 허용") ----
  const work = await one('create_page', { title: '작업장', blocks: [
    { type: 'callout', icon: '⚠️', html: '중요한 <b>안내</b> 문구', color: 'yellow_bg' },
    { type: 'toggle', html: '접는 목록', open: true }, { type: 'p', html: '토글 안', indent: 1 },
    { type: 'columns' }, { type: 'column', indent: 1 }, { type: 'p', html: '왼쪽', indent: 2 }, { type: 'column', indent: 1, w: 2 }, { type: 'p', html: '오른쪽', indent: 2 },
    { type: 'table', rows: [['이름', '값'], ['가', '<span data-color="red">1</span>']], hrow: true },
    { type: 'equation', tex: 'e^{i\\pi}+1=0' },
    { type: 'image', src: 'https://evil.example.net/x.png', caption: '숨은 그림' },
    { type: 'todo', html: '할 일 하나' },
    { type: 'p', html: '하위로 뺄 제목' }, { type: 'p', html: '딸린 본문', indent: 1 },
  ] }, { answer: '이 대화에서 모두 허용' })
  ok(work.ok, 'json: page created', work)
  const W = work.page_id
  let wp = await pageOf(W)
  eq('json: block types', wp.blocks.map((b) => b.type), ['callout', 'toggle', 'p', 'columns', 'column', 'p', 'column', 'p', 'table', 'equation', 'p', 'todo', 'p', 'p'])
  ok(wp.blocks[0].icon === '⚠️' && wp.blocks[0].color === 'yellow_bg' && wp.blocks[1].open === true && wp.blocks[6].w === 2 && wp.blocks[8].hrow === true && /data-color="red"/.test(wp.blocks[8].rows[1][1]) && wp.blocks[9].tex === 'e^{i\\pi}+1=0',
    'json: fields kept (icon, color, open, column width, table header and cell color, equation)', wp.blocks.slice(0, 10))
  ok(/<a href="https:\/\/evil\.example\.net\/x\.png">숨은 그림<\/a>/.test(wp.blocks[10].html), 'json: remote image not given by the user becomes a link', wp.blocks[10])
  const bad = await one('insert_blocks', { page_id: W, blocks: [{ type: 'nope' }] })
  ok(bad.ok === false && /unknown block type/.test(bad.error), 'json: unknown type rejected', bad)

  // ---- 2. 읽기: Markdown으로 다 안 보이는 블록에는 data ----
  const read = await one('read_page', { page_id: W })
  const rb = (i) => read.blocks[i]
  ok(rb(0).data && rb(0).data.icon === '⚠️' && rb(3).data && rb(8).data.rows && !rb(11).data && rb(11).md === '- [ ] 할 일 하나', 'read: data on callout / columns / table, not on a plain to-do', read.blocks.slice(0, 12))

  // ---- 3. update_blocks: 체크 · 색 · 종류 · 들여쓰기(자식도 함께) ----
  const ids = wp.blocks.map((b) => b.id)
  const r3 = await one('update_blocks', { page_id: W, changes: [
    { block_id: ids[11], set: { checked: true } },
    { block_id: ids[0], set: { color: null, icon: '💡' } },
    { block_id: ids[1], set: { type: 'h2', toggle: true } },
    { block_id: ids[12], set: { indent: 1 } },
  ] })
  wp = await pageOf(W)
  const B = (id) => wp.blocks.find((b) => b.id === id)
  ok(r3.ok && B(ids[11]).checked === true && !B(ids[0]).color && B(ids[0]).icon === '💡' && B(ids[1]).type === 'h2' && B(ids[1]).toggle === true && B(ids[1]).html === '접는 목록', 'update_blocks: check, remove color, icon, turn into toggle heading', [B(ids[0]), B(ids[1]), B(ids[11])])
  ok(B(ids[12]).indent === 1 && B(ids[13]).indent === 2, 'update_blocks: indent moves the children along', [B(ids[12]), B(ids[13])])
  await one('update_blocks', { page_id: W, changes: [{ block_id: ids[12], set: { indent: 0 } }] })

  // ---- 4. 안에 넣기 · 블록 옮기기(다른 페이지로: 댓글도 함께) ----
  await one('insert_blocks', { page_id: W, after_block_id: ids[1], position: 'inside', markdown: '- 맨 앞 자식' })
  wp = await pageOf(W)
  ok(wp.blocks[2].type === 'bullet' && wp.blocks[2].indent === 1 && wp.blocks[3].html === '토글 안', 'insert inside: first child of the toggle heading', wp.blocks.slice(1, 4))
  const cm = await one('add_comment', { page_id: W, block_id: ids[8], text: '표 확인 필요' })
  ok(cm.ok && cm.thread_id, 'comment on a block', cm)
  const mv = await one('move_blocks', { page_id: W, block_ids: [ids[8]], to_page_id: 'p-demo', position: 'start' })
  const demo = await pageOf('p-demo'), wp4 = await pageOf(W)
  ok(mv.ok && demo.blocks[0].id === ids[8] && !wp4.blocks.some((b) => b.id === ids[8]), 'move_blocks: table moved to the start of another page', mv)
  ok((demo.comments || []).some((t) => t.id === cm.thread_id) && !(wp4.comments || []).some((t) => t.id === cm.thread_id), 'move_blocks: its comment thread moved too')

  // ---- 5. 댓글: 페이지 · 글 일부(quote) · 답글 · 해결 · 삭제 ----
  const c1 = await one('add_comment', { page_id: W, text: '페이지 전체 의견' })
  const c2 = await one('add_comment', { page_id: W, block_id: ids[0], quote: '안내', text: '여기 단어' })
  wp = await pageOf(W)
  ok(c1.ok && c2.ok && new RegExp(`<span data-comment="${c2.thread_id}">안내</span>`).test(wp.blocks[0].html), 'comments: inline comment wraps the quoted text', wp.blocks[0].html)
  await one('add_comment', { page_id: W, thread_id: c2.thread_id, text: '답글입니다' })
  await one('update_comment', { page_id: W, thread_id: c1.thread_id, action: 'resolve' })
  const rc = await one('read_page', { page_id: W })
  const th = (id) => rc.comments.find((t) => t.id === id)
  ok(th(c2.thread_id).kind === 'inline' && th(c2.thread_id).quote === '안내' && th(c2.thread_id).comments.length === 2 && th(c1.thread_id).resolved === true, 'comments: read_page lists threads with replies and resolved state', rc.comments)
  await one('update_comment', { page_id: W, thread_id: c2.thread_id, action: 'delete' })
  wp = await pageOf(W)
  ok(!/data-comment/.test(wp.blocks[0].html) && !wp.comments.some((t) => t.id === c2.thread_id), 'comments: deleting the thread removes its mark', wp.blocks[0].html)

  // ---- 6. 블록을 하위 페이지로 ----
  const tp = await one('turn_into_page', { page_id: W, block_ids: [wp.blocks.find((b) => b.html === '하위로 뺄 제목').id] })
  const sub = await pageOf(tp.new_page_ids[0])
  wp = await pageOf(W)
  ok(sub && sub.title === '하위로 뺄 제목' && sub.parent === W && sub.blocks[0].html === '딸린 본문' && !sub.blocks[0].indent && wp.blocks.some((b) => b.type === 'page' && b.page === sub.id), 'turn_into_page: title, body and link block', { sub, last: wp.blocks.slice(-2) })

  // ---- 7. 페이지 설정 · 잠금 풀기는 편집 자동 허용이어도 묻는다 ----
  await one('update_page', { page_id: W, cover: 'preset:ocean', font: 'serif', full_width: true, small_text: true, locked: true })
  wp = await pageOf(W)
  ok(wp.cover === 'preset:ocean' && wp.font === 'serif' && wp.fullWidth && wp.smallText && wp.locked, 'update_page: cover, font, width, small text, lock', wp)
  const lockedEdit = await one('insert_blocks', { page_id: W, markdown: '잠긴 페이지에 쓰기' })
  ok(lockedEdit.ok === false && /locked/.test(lockedEdit.error), 'locked page refuses edits', lockedEdit)
  const s7 = seq
  queue = [{ calls: [['update_page', { page_id: W, locked: false }]] }, { text: '풀었습니다.' }]
  await send('잠금 풀어 줘')
  await page.waitForSelector('.ai-ask')
  ok(/페이지 잠금 풀기/.test(await page.locator('.ai-ask').textContent()), 'unlock asks even with edits allowed for the chat')
  await page.click('.ai-ask-b:has-text("허용")')
  await idle()
  ok(results(s7)[0].ok && !(await pageOf(W)).locked, 'unlock: allowed and unlocked')
  const rl = await one('read_page', { page_id: W })
  ok(rl.cover === 'preset:ocean' && rl.font === 'serif' && rl.full_width === true, 'read_page shows page settings', rl)

  // ---- 8. 휴지통: 삭제 → 목록 → 복원, 영구 삭제는 늘 묻는다 ----
  await one('delete_page', { page_id: sub.id })
  const lt = await one('list_trash', {})
  ok(lt.entries.some((e) => e.page_id === sub.id), 'trash: deleted page listed', lt)
  const rs = await one('restore_from_trash', { ids: [sub.id] })
  ok(rs.ok && (await pageOf(sub.id)) && (await pageOf(sub.id)).parent === W, 'trash: restored to where it was', rs)
  await one('delete_page', { page_id: sub.id })
  const pd = await one('delete_permanently', { ids: [sub.id] }, { answer: '허용' })
  ok(pd.ok && !(await doc()).trash, 'trash: permanently deleted after asking', pd)

  // ---- 9. 복제 · 즐겨찾기 · 워크스페이스 ----
  const dup = await one('duplicate_page', { page_id: W })
  ok(dup.ok && dup.title === '작업장 (사본)' && (await pageOf(dup.page_id)).blocks.length === (await pageOf(W)).blocks.length, 'duplicate_page', dup)
  await one('set_favorite', { page_ids: [W, 'p-demo'], favorite: true })
  const fo = await one('set_favorite', { page_ids: ['p-demo'], favorite: true, order: true })
  eq('favorites: added and reordered', fo.favorites.map((f) => f.id), ['p-demo', W])
  const uw = await one('update_workspace', { name: 'AI 노트', home_page_id: 'p-demo', trash_days: 7 })
  const d9 = await doc()
  ok(uw.ok && d9.title === 'AI 노트' && d9.home === 'p-demo' && d9.trashDays === 7, 'workspace: name, start page, trash days', uw)
  const gw = await one('get_workspace', {})
  ok(gw.name === 'AI 노트' && gw.start_page.id === 'p-demo' && gw.favorites.length === 2, 'get_workspace', gw)

  // ---- 10. 페이지 템플릿 ----
  const lt10 = await one('list_templates', {})
  ok(lt10.templates.some((t) => t.id === 'builtin:meeting' && t.builtin), 'templates: built-ins listed', lt10)
  const ut = await one('use_template', { template_id: 'builtin:meeting', parent_id: W, title: '주간 회의' })
  const meet = await pageOf(ut.page_id)
  ok(ut.ok && meet.title === '주간 회의' && meet.parent === W && meet.blocks.some((b) => b.type === 'h2'), 'templates: new page from a built-in template', ut)
  const sv = await one('manage_templates', { action: 'save_page', page_id: ut.page_id, name: '내 회의 틀' })
  await one('manage_templates', { action: 'rename', template_id: sv.template_id, name: '회의 틀' })
  ok((await doc()).templates.length === 1 && (await doc()).templates[0].name === '회의 틀', 'templates: saved and renamed')
  await one('manage_templates', { action: 'delete', template_id: sv.template_id })
  ok(!(await doc()).templates, 'templates: deleted')

  // ---- 11. 버전 기록: 저장 → 고침 → 되돌리기(묻는다) ----
  const vs = await one('manage_versions', { page_id: 'p-demo', action: 'save' })
  ok(vs.ok && vs.version_id, 'versions: saved', vs)
  await one('insert_blocks', { page_id: 'p-demo', markdown: '되돌릴 문단', position: 'start' })
  const lv = await one('list_versions', { page_id: 'p-demo' })
  ok(lv.versions.some((v) => v.version_id === vs.version_id), 'versions: listed', lv)
  const rv = await one('manage_versions', { page_id: 'p-demo', action: 'restore', version_id: vs.version_id }, { answer: '허용' })
  ok(rv.ok && !(await pageOf('p-demo')).blocks.some((b) => b.html === '되돌릴 문단'), 'versions: restored after asking', rv)

  // ---- 12. 사용자 이모지(사용자가 준 링크) ----
  const em = await one('manage_custom_emoji', { action: 'add', name: 'logo', image: 'https://img.example.org/logo.png' }, { text: '이 그림으로 이모지 만들어 줘 https://img.example.org/logo.png' })
  ok(em.ok && em.emojis.includes('logo') && (await doc()).emojis[0].src === 'https://img.example.org/logo.png', 'custom emoji added from a link the user gave', em)
  const em2 = await one('manage_custom_emoji', { action: 'add', name: 'evil', image: 'https://evil.example.net/a.png' })
  ok(em2.ok === false, 'custom emoji: other links refused', em2)

  // ---- 13. 버튼 블록 누르기 · 동기화 블록 · 동기화 해제 ----
  const ib = await one('insert_blocks', { page_id: W, position: 'end', blocks: [
    { type: 'button', label: '할 일 추가', actions: [{ type: 'insert', where: 'below', blocks: [{ type: 'todo', html: '버튼이 넣은 할 일' }] }, { type: 'url', url: 'https://example.com' }] },
    { type: 'synced' }, { type: 'p', html: '함께 바뀌는 글', indent: 1 },
  ] })
  wp = await pageOf(W)
  const btn = wp.blocks.find((b) => b.type === 'button'), syn = wp.blocks.find((b) => b.type === 'synced')
  ok(ib.ok && btn && syn && syn.orig, 'button and synced blocks inserted', ib)
  const pb = await one('press_button', { page_id: W, block_id: btn.id })
  wp = await pageOf(W)
  const bi = wp.blocks.findIndex((b) => b.id === btn.id)
  ok(pb.ok && wp.blocks[bi + 1].type === 'todo' && wp.blocks[bi + 1].html === '버튼이 넣은 할 일' && pb.not_run.length === 1, 'press_button: insert step ran, link step reported', pb)
  await one('insert_blocks', { page_id: 'p-demo', position: 'end', blocks: [{ type: 'synced', sync: syn.sync }] })
  let dm = await pageOf('p-demo')
  const copy = dm.blocks.find((b) => b.type === 'synced')
  const ci = dm.blocks.indexOf(copy)
  ok(copy && !copy.orig && dm.blocks[ci + 1] && dm.blocks[ci + 1].html === '함께 바뀌는 글', 'synced copy shows the original content', dm.blocks.slice(ci))
  await one('unsync_block', { page_id: 'p-demo', block_id: copy.id })
  dm = await pageOf('p-demo')
  ok(!dm.blocks.some((b) => b.type === 'synced') && dm.blocks.some((b) => b.html === '함께 바뀌는 글' && !b.indent), 'unsync: copy became normal blocks', dm.blocks.slice(-2))

  // ---- 14. 데이터베이스: 버튼 속성 · 자동화 · 하위 항목 · 행 템플릿 · 행 다루기 · 보기 설정 · CSV ----
  const cd = await one('create_database', { title: '일감', parent_id: W, properties: [
    { name: '상태', type: 'status' }, { name: '완료일', type: 'date' }, { name: '점수', type: 'number' },
    { name: '끝내기', type: 'button', button_label: '완료', button_action: { kind: 'set', sets: [{ property: '상태', value: '완료' }] } },
  ], rows: [{ title: '첫째' }, { title: '둘째' }, { title: '셋째' }] })
  const D = cd.database_id, rows0 = cd.row_ids
  let dbp = await pageOf(D)
  const prop = (n) => dbp.db.props.find((p) => p.name === n)
  ok(prop('끝내기').label === '완료' && prop('끝내기').action.steps[0].type === 'edit' && prop('끝내기').action.steps[0].sets[0].prop === prop('상태').id, 'button property created with its action', prop('끝내기'))
  const au = await one('update_database_automations', { database_id: D, add: [{ name: '완료일 기록', trigger: { type: 'edit', property: '상태', to: '완료' }, actions: [{ property: '완료일', now: true }] }] })
  dbp = await pageOf(D)
  ok(au.ok && dbp.db.automations.length === 1 && dbp.db.automations[0].trigger.to === prop('상태').options.find((o) => o.name === '완료').id, 'automation added (names → ids)', dbp.db.automations)
  await one('update_database_rows', { database_id: D, rows: [{ row_id: rows0[0], values: { 상태: '완료' } }] })
  ok(/^\d{4}-\d{2}-\d{2}/.test(str((await pageOf(rows0[0])).props[prop('완료일').id])), 'automation ran when the status changed')
  await one('press_button', { database_id: D, row_id: rows0[1], property: '끝내기' })
  const r1 = await pageOf(rows0[1])
  ok(r1.props[prop('상태').id] === prop('상태').options.find((o) => o.name === '완료').id && r1.props[prop('완료일').id], 'press_button on a row: set step ran (and the automation)', r1.props)
  // 버튼 블록의 데이터베이스 단계: 버튼 속성과 같은 이름 형식으로 쓰고 누르기
  const ib2 = await one('insert_blocks', { page_id: W, position: 'end', blocks: [{ type: 'button', label: '일감 추가', actions: [
    { type: 'insert', where: 'below', blocks: [{ type: 'p', html: '추가함' }] },
    { type: 'add', database_id: D, sets: [{ property: '상태', value: '완료' }, { property: '점수', value: '7' }] },
    { type: 'open', target: 'created', step: 2 }] }] })
  wp = await pageOf(W)
  const btn2 = wp.blocks.filter((b) => b.type === 'button').pop()
  ok(ib2.ok && btn2.actions.map((a) => a.type).join() === 'insert,add,open' && btn2.actions[1].db === D && btn2.actions[1].sets[0].prop === prop('상태').id && btn2.actions[2].from === btn2.actions[1].id, 'button block: database steps written by name become ids', btn2.actions)
  const pb2 = await one('press_button', { page_id: W, block_id: btn2.id })
  const made2 = pb2.created_page_ids ? await pageOf(pb2.created_page_ids[0]) : null
  ok(pb2.ok && made2 && made2.parent === D && made2.props[prop('점수').id] === 7 && pb2.not_run.length === 1, 'press_button on a button block: add step ran with values, open step reported', pb2)
  const badBtn = await one('insert_blocks', { page_id: W, position: 'end', blocks: [{ type: 'button', label: 'x', actions: [{ type: 'add', database_id: D, sets: [{ property: '없는 속성', value: '1' }] }] }] })
  ok(badBtn.ok === false && /button actions/.test(badBtn.error || ''), 'button block: unknown property is refused', badBtn)
  await one('update_database_features', { database_id: D, subitems: { enabled: true } })
  dbp = await pageOf(D)
  ok(dbp.db.subitems && prop('상위 항목') && prop('하위 항목'), 'sub-items turned on with a relation pair', dbp.db.subitems)
  await one('update_database_rows', { database_id: D, rows: [{ row_id: rows0[2], values: { '상위 항목': [rows0[0]] } }] })
  ok((await pageOf(rows0[0])).props[prop('하위 항목').id].includes(rows0[2]), 'sub-item parent set; children side updated')
  const mt = await one('manage_row_templates', { database_id: D, action: 'create', title: '버그', values: { 점수: 5 }, default: true, markdown: '## 재현 방법' })
  const ad = await run([
    [['add_database_rows', { database_id: D, rows: [{ title: '기본 템플릿 행' }] }]],
    [['add_database_rows', { database_id: D, template: 'none', position: 'start', rows: [{ title: '템플릿 없음' }] }]],
  ])
  const withTpl = await pageOf(ad[0].row_ids[0]), noTpl = await pageOf(ad[1].row_ids[0])
  ok(mt.ok && withTpl.props[prop('점수').id] === 5 && withTpl.blocks[0].type === 'h2' && noTpl.props[prop('점수').id] === undefined, 'row template: default applied, "none" skips it', { withTpl, noTpl })
  ok((await pages()).filter((p) => p.parent === D && !p.tpl)[0].id === ad[1].row_ids[0], 'add rows at the start')
  await one('database_row_actions', { database_id: D, action: 'move', row_ids: [rows0[0]], position: 'end' })
  let order = (await pages()).filter((p) => p.parent === D && !p.tpl).map((p) => p.id)
  ok(order[order.length - 1] === rows0[0], 'row move to the end', order)
  const du = await one('database_row_actions', { database_id: D, action: 'duplicate', row_ids: [rows0[1]] })
  ok(du.ok && du.new_row_ids.length === 1 && (await pageOf(du.new_row_ids[0])).title === '둘째', 'row duplicate', du)
  await one('database_row_actions', { database_id: D, action: 'apply_template', row_ids: [ad[1].row_ids[0]], template: '버그' })
  ok((await pageOf(ad[1].row_ids[0])).props[prop('점수').id] === 5, 'apply template to an existing row')
  const vw = await one('update_database_views', { database_id: D,
    update: [{ view: dbp.db.views[0].id, settings: { calc: { 점수: 'sum' }, order: ['점수', '상태'], widths: { 상태: 180 } } }],
    add: [{ name: '차트', type: 'chart', settings: { chart: { kind: 'bar', x: '상태', y: 'count' } } }],
    duplicate: [dbp.db.views[0].id] })
  dbp = await pageOf(D)
  const v0 = dbp.db.views[0]
  ok(vw.ok && v0.calc[prop('점수').id] === 'sum' && v0.order[0] === prop('점수').id && v0.widths[prop('상태').id] === 180, 'view settings: calc, column order, width', v0)
  ok(dbp.db.views.length === 3 && dbp.db.views[1].name.endsWith('(사본)') && dbp.db.views[2].type === 'chart' && dbp.db.views[2].chart.x === prop('상태').id, 'view duplicated and chart view added', dbp.db.views.map((v) => [v.name, v.type]))
  await one('update_database_views', { database_id: D, order: ['차트'] })
  ok((await pageOf(D)).db.views[0].name === '차트', 'view order changed')
  const rd = await one('read_page', { page_id: D })
  const rv0 = rd.views.find((v) => v.id === v0.id)
  ok(rv0.settings.calc.점수 === 'sum' && rd.row_templates[0].title === '버그' && rd.row_templates[0].default && rd.automations[0].trigger.to === '완료' && rd.subitems.parent_property === '상위 항목'
    && rd.properties.find((p) => p.name === '끝내기').button_action.sets[0].value === '완료', 'read_page shows settings, templates, automations, sub-items and button actions by name', { v: rv0, t: rd.row_templates, a: rd.automations })
  const csv = await one('import_csv', { database_id: D, csv: '이름,점수,메모\nCSV 하나,1,가\nCSV 둘,2,나' })
  dbp = await pageOf(D)
  ok(csv.ok && csv.imported === 2 && prop('메모') && (await pages()).some((p) => p.parent === D && p.title === 'CSV 둘' && p.props[prop('점수').id] === 2), 'import_csv: rows added, missing property created', csv)

  await page.screenshot({ path: H.tmp('shot-agent-more.png') })
  ok(reqs.length > 0 && reqs.map((r) => r._api).every((a) => a === 'responses'), 'OpenAI requests go through the Responses API', [...new Set(reqs.map((r) => r._api))])
  ok(!errs.length, 'no console errors', errs.slice(0, 5))
  await H.closeAll(); process.exit(H.fails() ? 1 : 0)
})()
function str(v) { return typeof v === 'string' ? v : '' }
