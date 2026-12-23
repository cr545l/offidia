// ---- 오른쪽 사이드바 --------------------------------------------------------------------------------
// 옵시디언의 오른쪽 사이드바처럼(이슈 #41) 본문 옆에 두고 보는 탭: 목차 · 백링크 · 태그 · 플러그인 패널(panels.add).
// 여는 곳: 상단 바 오른쪽 끝 단추, Ctrl+Alt+B, Ctrl+P의 > 명령, 왼쪽 사이드바의 플러그인 패널 단추.
// · 오른쪽 자리는 하나다: AI 채팅을 오른쪽에 고정해 열면 이것이 닫히고, 이것을 열면 고정된 AI 채팅이 닫힌다(대화는 남는다).
// · 1000px 이하에서는 본문을 덮는다(css). 열림 · 탭 · 너비는 이 브라우저에 기억하되, 덮는 너비로 뜰 때는 닫힌 채로 시작한다.
// · 고른 탭의 플러그인이 아직 뜨지 않았거나 없어졌으면 목차를 보이고, 그 패널이 다시 등록되면 돌아간다(RS.tab은 그대로 둔다).
// 내용은 rsSync(renderAll 끝)와 changeHooks(치는 동안은 조금 모아서)에서 맞춘다. 보일 것이 같으면(sig) 다시 그리지 않는다.
const RS_KEY = 'offidia:right-side', RS_W = { min: 240, max: 640, def: 320 }
const RS = { el: null, open: false, tab: 'toc', w: RS_W.def, shown: '', tabSig: '', sig: '', q: '', shut: new Set(), timer: 0, frame: 0 }
const RS_SPOTS = 10 // 백링크 탭에서 페이지마다 보일 자리 수
const rsOverlay = () => innerWidth <= 1000
const rsSave = () => lsSet(RS_KEY, { open: RS.open, tab: RS.tab, w: Math.round(RS.w) })
function rsTabs() {
  return [{ id: 'toc', icon: 'list', name: tt('목차') }, { id: 'links', icon: 'arrow-down-left', name: tt('백링크') }, { id: 'tags', icon: 'tag', name: tt('태그') }, ...plgPanelTabs()]
}
const rsActive = (tabs = rsTabs()) => tabs.find((t) => t.id === RS.tab) || tabs[0]
function rsInit() {
  const u = lsGet(RS_KEY, null)
  if (isObj(u)) {
    if (typeof u.tab === 'string') RS.tab = u.tab
    if (u.w >= RS_W.min && u.w <= RS_W.max) RS.w = u.w
    if (u.open === true && !rsOverlay()) rsMount(false)
  }
  changeHooks.push(() => { if (!RS.open) return; clearTimeout(RS.timer); RS.timer = setTimeout(rsSync, 250) })
  ui.scroller.addEventListener('scroll', () => { if (RS.open && RS.shown === 'toc' && !RS.frame) RS.frame = requestAnimationFrame(() => { RS.frame = 0; rsSpy() }) }, { passive: true })
}
function rsToggle() { if (RS.open) rsClose(); else rsOpen() }
function rsOpen(tab) {
  if (tab) RS.tab = tab
  if (!RS.open) {
    if (AC.open && AC.mode === 'side') aiChatClose()
    rsMount(true)
  }
  rsSave()
  rsSync()
}
function rsMount(animate) {
  if (!RS.el) rsBuild()
  RS.open = true
  RS.el.style.setProperty('--rs-w', RS.w + 'px')
  $('#app').append(RS.el)
  if (animate) moDrawerSpace(RS.el, ui.main, true)
  rsBtnPaint()
}
function rsClose() {
  if (!RS.open) return
  RS.open = false
  const had = RS.el.contains(document.activeElement)
  if (moOn()) moDrawerSpace(RS.el, ui.main, false)
  plgPanelUnmount()
  RS.el.remove()
  RS.shown = RS.sig = ''
  rsSave()
  rsBtnPaint()
  plgSideSync()
  if (had) ui.rsBtn.focus({ preventScroll: true })
}
function rsBtnPaint() { ui.rsBtn.classList.toggle('on', RS.open); ui.rsBtn.setAttribute('aria-expanded', String(RS.open)) }
function rsBuild() {
  RS.tabsEl = h('div', { class: 'rs-tabs', role: 'tablist', 'aria-label': tt('오른쪽 사이드바'), onkeydown: rsTabKey })
  RS.nameEl = h('div', { class: 'rs-name' })
  RS.body = h('div', { class: 'rs-body', id: 'rs-body', role: 'tabpanel', 'data-norubber': '' })
  RS.el = h('aside', { class: 'rside', 'aria-label': tt('오른쪽 사이드바') },
    h('div', { class: 'rs-rz', title: tt('끌어서 너비 조절'), onpointerdown: rsResizeStart }),
    h('div', { class: 'rs-head' }, RS.tabsEl, h('button', { type: 'button', class: 'tb-btn rs-x', title: tt('닫기'), 'aria-label': tt('닫기'), onclick: () => rsClose() }, svgIcon('x'))),
    RS.nameEl, RS.body)
}
function rsTabKey(e) {
  const list = [...RS.tabsEl.children], i = list.indexOf(document.activeElement)
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
  if (i < 0 || !step) return
  e.preventDefault()
  rsOpen(list[(i + (UI_RTL ? -step : step) + list.length) % list.length].dataset.tab)
  RS.tabsEl.querySelector('[aria-selected="true"]').focus()
}
function rsResizeStart(e) {
  if (e.button !== 0) return
  e.preventDefault()
  const x0 = e.clientX, w0 = RS.el.offsetWidth, max = Math.max(RS_W.min, Math.min(RS_W.max, innerWidth - 360))
  const move = (ev) => { RS.w = Math.max(RS_W.min, Math.min(max, w0 - uiDx(ev.clientX - x0))); RS.el.style.setProperty('--rs-w', RS.w + 'px') } // 오른쪽에서 왼쪽 화면은 왼쪽에 있다
  const up = () => { for (const [n, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) removeEventListener(n, f); document.body.classList.remove('db-resizing'); rsSave() }
  document.body.classList.add('db-resizing') // 끄는 동안 틀(iframe)이 포인터를 가져가지 않게(css)
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}
/** 지금 문서 · 페이지에 맞춘다 */
function rsSync() {
  if (!RS.open) { plgSideSync(); return }
  clearTimeout(RS.timer)
  const tabs = rsTabs(), on = rsActive(tabs), tabSig = JSON.stringify([tabs, on.id])
  if (tabSig !== RS.tabSig) {
    RS.tabSig = tabSig
    const had = RS.tabsEl.contains(document.activeElement)
    RS.tabsEl.replaceChildren(...tabs.map((t) => h('button', { type: 'button', class: 'rs-tab', role: 'tab', title: t.by ? t.name + ' · ' + t.by : t.name, 'aria-label': t.name, 'aria-selected': String(t === on), 'aria-controls': 'rs-body',
      tabindex: t === on ? '0' : '-1', dataset: { tab: t.id }, onclick: () => rsOpen(t.id) }, uiIcon(t.icon))))
    if (had) RS.tabsEl.querySelector('[aria-selected="true"]').focus()
  }
  if (RS.shown !== on.id || (on.plugin && !PLR.dock)) { // 다른 탭, 또는 플러그인이 다시 떠서 틀이 거두어졌다
    plgPanelUnmount()
    RS.body.replaceChildren()
    RS.body.className = 'rs-body' + (on.plugin ? ' rs-plg' : '')
    RS.body.scrollTop = 0
    RS.shown = on.id
    RS.sig = ''
    if (on.plugin) plgPanelMount(RS.body, on.plugin, on.panel)
  }
  RS.body.setAttribute('aria-label', on.name)
  let n = 0
  if (on.id === 'toc') rsToc()
  else if (on.id === 'links') n = rsLinks()
  else if (on.id === 'tags') n = rsTags()
  RS.nameEl.replaceChildren(h('b', null, on.name), on.by ? h('small', null, on.by) : n ? h('small', null, n.toLocaleString(UI_LOCALE)) : '')
  plgSideSync()
}
/** 보일 것이 달라졌을 때만 그린다 */
function rsDraw(sig, make) {
  if (sig === RS.sig) return false
  RS.sig = sig
  RS.body.replaceChildren(...[make()].flat(2).filter(Boolean))
  return true
}
const rsEmpty = (text) => h('div', { class: 'rs-empty' }, text)
/** 본문을 덮고 있으면 고른 뒤 비켜 준다 */
const rsPicked = () => { if (rsOverlay()) rsClose() }

// ---- 목차 ----
function rsToc() {
  const p = curPage(), list = tocEntries(p.blocks || []), top = Math.min(3, ...list.map((e) => e.level))
  rsDraw('toc' + JSON.stringify([p.id, list]), () => (list.length
    ? h('nav', { class: 'rs-toc', 'aria-label': tt('목차') }, list.map((e) => h('a', { href: '#p/' + p.id + '/b/' + e.id, dataset: { id: e.id }, style: `--lv:${e.level - top}`, title: e.text,
      onclick: (ev) => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); rsPicked(); scrollToBlock(e.id) } }, e.text)))
    : rsEmpty(tt('제목 블록을 추가하면 여기에 목차가 생깁니다'))))
  rsSpy()
}
/** 지금 읽는 자리의 제목: 화면 위쪽을 지난 마지막 제목(아직 없으면 첫 제목, 끝까지 내렸으면 화면에 보이는 마지막 제목) */
function rsSpy() {
  const links = [...RS.body.querySelectorAll('.rs-toc a')]
  if (!links.length) return
  const box = ui.scroller.getBoundingClientRect(), end = ui.scroller.scrollTop > 0 && ui.scroller.scrollTop + ui.scroller.clientHeight >= ui.scroller.scrollHeight - 2
  let cur = null
  for (const a of links) {
    const row = rowEl(a.dataset.id)
    if (!row || !row.offsetHeight) continue
    if (!cur || row.getBoundingClientRect().top <= (end ? box.bottom : box.top + 90)) cur = a
  }
  for (const a of links) { if (a === cur) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current') }
}

// ---- 백링크: 어느 페이지의 어느 줄이 가리키는지 ----
function rsLinks() {
  const p = curPage(), list = backlinksOf(p.id)
  const sig = list.map((q) => [q.id, q.title, q.icon, pathHint(q), refBacklinkSpots(q, p.id).map((b) => [b.id, b.type, blockLabel(b)])])
  rsDraw('links' + JSON.stringify([p.id, sig]), () => (list.length
    ? h('div', { class: 'rs-links', onclick: (e) => { if (e.target.closest('a') && !(e.ctrlKey || e.metaKey || e.shiftKey)) rsPicked() } }, list.map((q) => h('div', { class: 'rs-link' },
      h('a', { class: 'bl', href: '#p/' + q.id }, h('span', { class: 'bl-i' }, pageIcon(q)), h('span', { class: 'bl-t' }, q.title || tt('제목 없음')), pathHint(q) ? h('small', null, pathHint(q)) : null),
      blSpots(q, p.id, 0, RS_SPOTS))))
    : rsEmpty(tt('이 페이지를 링크한 페이지가 없습니다'))))
  return list.length
}

// ---- 태그: 문서의 태그 나무 ----
function rsTags() {
  const tree = docTagTree(), edit = S.mode === 'edit', mine = pageTags(curPage()).map((t) => t.toLowerCase())
  let total = 0
  const countAll = (list) => { for (const n of list) { total++; countAll(n.kids) } }
  countAll(tree)
  // 찾기 칸은 그대로 두고 목록만 새로 그린다(치는 동안 초점 · 조합을 잃지 않게)
  rsDraw('tags' + (total ? 1 : 0), () => (total
    ? [h('input', { type: 'search', class: 'rs-q', placeholder: tt('태그 찾기'), 'aria-label': tt('태그 찾기'), spellcheck: 'false', value: RS.q, oninput: (e) => { RS.q = e.target.value; rsTags() } }), h('div', { class: 'rs-tree', role: 'tree', 'aria-label': tt('태그') })]
    : rsEmpty(tt('아직 태그가 없습니다. 페이지 제목 위의 “태그 추가”로 붙이세요.'))))
  const box = RS.body.querySelector('.rs-tree')
  if (!box) return 0
  const q = tagKey(RS.q), sig = JSON.stringify([tree, edit, mine, q, [...RS.shut]])
  if (box.dataset.sig === sig) return total
  const focus = box.contains(document.activeElement) ? [document.activeElement.closest('.rs-tag')?.dataset.key, document.activeElement.className] : null
  box.dataset.sig = sig
  const hit = (n) => n.key.includes(q) || n.kids.some(hit), rows = []
  const walk = (list, d) => {
    for (const n of list) {
      if (q && !hit(n)) continue
      const open = !!q || !RS.shut.has(n.key)
      rows.push(h('div', { class: 'rs-tag' + (mine.some((t) => tagWithin(t, n.key)) ? ' mine' : ''), role: 'treeitem', 'aria-level': String(d + 1), 'aria-expanded': n.kids.length ? String(open) : null, style: `--d:${d}`, dataset: { key: n.key },
        oncontextmenu: edit ? (e) => { e.preventDefault(); rsTagMenu(n, { left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY, width: 0, height: 0 }) } : null },
      n.kids.length ? h('button', { type: 'button', class: 'rs-tw', 'aria-label': open ? tt('접기') : tt('펼치기'), disabled: !!q, onclick: () => { if (open) RS.shut.add(n.key); else RS.shut.delete(n.key); rsTags() } }, svgIcon(open ? 'chevron-down' : 'chevron-right')) : h('span', { class: 'rs-tw' }),
      h('button', { type: 'button', class: 'rs-tn', title: '#' + n.path, onclick: () => openSearch(tagToken(n.path) + ' ') }, h('span', { class: 'pill ptag', dataset: { c: tagColor(n.path) } }, n.name)),
      h('span', { class: 'rs-n' }, n.count.toLocaleString(UI_LOCALE)),
      edit ? h('button', { type: 'button', class: 'rs-more', title: tt('더 보기'), 'aria-label': tt('더 보기'), 'aria-haspopup': 'menu', onclick: (e) => rsTagMenu(n, e.currentTarget.getBoundingClientRect()) }, svgIcon('ellipsis')) : null))
      if (open) walk(n.kids, d + 1)
    }
  }
  walk(tree, 0)
  box.replaceChildren(...(rows.length ? rows : [rsEmpty(tt('결과 없음'))]))
  if (focus && focus[0]) { const row = [...box.children].find((r) => r.dataset.key === focus[0]); row?.getElementsByClassName(focus[1])[0]?.focus({ preventScroll: true }) }
  return total
}
function rsTagMenu(n, rect) {
  openMenu(rect, [
    { label: tt('이 태그가 붙은 페이지 찾기'), icon: 'search', action: () => openSearch(tagToken(n.path) + ' ') },
    { label: tt('이름 바꾸기'), icon: 'pencil', action: () => rsTagRename(n) },
    { label: tt('모든 페이지에서 빼기'), icon: 'trash-2', danger: true, action: () => rsTagRemove(n) },
  ], { keyboard: true })
}
/** 바뀌는 페이지 수(잠긴 페이지도 태그는 바뀌므로 밝힌다) */
const rsTagScope = (plan) => tt('페이지 {n}개에서 바뀝니다.', { n: plan.pages.length }) + (plan.locked ? ' ' + tt('잠긴 페이지 {n}개도 포함됩니다.', { n: plan.locked }) : '')
async function rsTagRename(n) {
  const input = h('input', { type: 'text', class: 'rs-in', value: n.path, 'aria-label': tt('태그 이름'), spellcheck: 'false' }), note = h('p', { class: 'x-note', 'aria-live': 'polite' })
  let okBtn = null
  const read = () => {
    const to = tagClean(input.value), plan = tagMovePlan(n.path, input.value)
    const same = [...plan.map].every(([a, b]) => a === b)
    const bad = !to || same || !!plan.long
    note.textContent = !to ? tt('태그 이름을 입력하세요.') : plan.long ? tt('이름이 너무 깁니다(60자까지): {name}', { name: plan.long })
      : same ? tt('아래 태그의 이름도 함께 바뀝니다. /로 상위 태그를 나눕니다.') : (plan.merge ? tt('이미 있는 태그와 합쳐집니다.') + ' ' : '') + rsTagScope(plan)
    if (okBtn) okBtn.disabled = bad
    return bad ? null : { plan, to }
  }
  input.addEventListener('input', read)
  const got = await modal({ title: tt('태그 이름 바꾸기'), body: h('div', null, input, note), actions: [{ label: tt('취소') }, { label: tt('바꾸기'), primary: true, run: read }],
    onOpen: ({ el, close }) => {
      okBtn = el.querySelector('.acts .primary')
      read()
      input.focus(); input.select()
      input.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const v = read(); if (v) close(v) })
    } })
  if (!got || S.mode !== 'edit') return
  tagMove(tagMovePlan(n.path, got.to)) // 창이 떠 있는 동안 문서가 바뀌었을 수 있다
  toastAction(tt('태그 이름을 바꿨습니다'), tt('되돌리기'), () => undo())
}
async function rsTagRemove(n) {
  const plan = tagMovePlan(n.path, '')
  const ok = await modal({ title: tt('“{name}” 태그를 뺄까요?', { name: n.path }), body: (n.kids.length ? tt('아래 태그도 함께 빠집니다.') + ' ' : '') + rsTagScope(plan),
    actions: [{ label: tt('취소') }, { label: tt('빼기'), value: true, danger: true }] })
  if (!ok || S.mode !== 'edit') return
  tagMove(tagMovePlan(n.path, ''))
  toastAction(tt('태그를 뺐습니다'), tt('되돌리기'), () => undo())
}
