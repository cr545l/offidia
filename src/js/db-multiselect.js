// ---- 여러 행 선택과 일괄 작업 ----------------------------------------------------------
// 선택은 화면 상태다(문서에 넣지 않는다). 한 번에 한 DB의 행만 고른다.
const DBSEL = { db: '', lk: '', ids: new Set(), anchor: null }
const ROW_EL = '.db-tr[data-row], .db-card[data-row], .db-gcard[data-row], .db-li[data-row], .db-fcard[data-row], .ev[data-row], .tl-row[data-row]'
let selBar = null, selBarSlot = null, selBarQueued = false
function animateRowCheck(check) {
  if (!moOn()) return
  for (const animation of check.getAnimations()) if (animation.id === 'row-check') animation.cancel()
  const animation = moPop(check)
  if (animation) animation.id = 'row-check'
}
/** 보기 본문을 그린 뒤: 표에는 체크박스 칸을 끼우고, 고른 행을 칠한다. */
function decorateDbBody(body, dbp, view, edit) {
  if (edit && body.classList.contains('db-table')) {
    body.classList.add('selable')
    const head = body.querySelector('.db-thead')
    if (head) {
      const all = h('input', { type: 'checkbox', title: tt('모두 선택'), 'aria-label': tt('모두 선택') })
      all.addEventListener('click', (e) => {
        e.stopPropagation()
        const ids = Array.from(body.querySelectorAll('.db-tr[data-row]')).map((r) => r.dataset.row)
        if (DBSEL.db !== dbp.id) { DBSEL.db = dbp.id; DBSEL.ids.clear() }
        DBSEL.lk = body.closest('.db').dataset.lk || ''
        const every = ids.length && ids.every((id) => DBSEL.ids.has(id))
        for (const id of ids) { if (every) DBSEL.ids.delete(id); else DBSEL.ids.add(id) }
        DBSEL.anchor = null
        cselClear()
        paintAllRowSel()
        animateRowCheck(all)
      })
      head.prepend(h('div', { class: 'db-gut db-ck' }, all))
    }
    for (const tr of body.querySelectorAll('.db-tr[data-row]')) {
      const ck = h('input', { type: 'checkbox', title: tt('선택 (Shift+클릭: 범위)'), 'aria-label': tt('행 선택') })
      ck.addEventListener('click', (e) => {
        e.stopPropagation()
        toggleRowSel(tr, tr.dataset.row, e.shiftKey)
        animateRowCheck(ck)
      })
      tr.prepend(h('div', { class: 'db-gut db-ck' }, ck))
    }
    for (const tr of body.querySelectorAll('.db-tr.db-calc')) tr.prepend(h('div', { class: 'db-gut db-ck' })) // 계산 줄도 같은 칸 수로
  }
  paintRowSel(body, dbp.id)
  queueSelBar()
  queueCellPaint() // 표의 고른 칸(db-cellsel.js)
  return body
}
function paintRowSel(body, dbId) {
  const mine = DBSEL.db === dbId && S.mode === 'edit'
  let n = 0, total = 0
  for (const el of body.querySelectorAll(ROW_EL)) {
    const on = mine && DBSEL.ids.has(el.dataset.row)
    el.classList.toggle('sel', on)
    if (el.classList.contains('db-tr')) { total++; if (on) n++; const ck = el.querySelector(':scope > .db-ck input'); if (ck) ck.checked = on }
  }
  const all = body.querySelector('.db-thead .db-ck input')
  if (all) { all.checked = total > 0 && n === total; all.indeterminate = n > 0 && n < total }
  body.classList.toggle('has-sel', mine && DBSEL.ids.size > 0)
}
function paintAllRowSel() {
  for (const root of document.querySelectorAll('.db')) { const b = root.querySelector(':scope > .db-body'); if (b) paintRowSel(b, root.dataset.db) }
  updateSelBar()
}
function queueSelBar() {
  if (selBarQueued) return
  selBarQueued = true
  queueMicrotask(() => { selBarQueued = false; updateSelBar() })
}
/** 다시 그린 DB(renderDb)가 고른 행의 DB면, 떠 있던 작업 막대 자리를 그리는 자리에서 바로 옮겨 둔다.
 *  막대는 queueSelBar로 나중에 붙는데, 그사이 페이지 움직임(motion.js moFlipTo)이 막대 없는 자리를 재면
 *  아래 행·블록이 막대 높이만큼 옮겨진 것으로 보여 행을 열 때마다 미끄러진다. */
function adoptSelBar(root) {
  if (!selBarSlot || selBarSlot.hidden || !selBar || selBar.inert || !DBSEL.ids.size || S.mode !== 'edit') return
  if (root.dataset.db !== DBSEL.db || (root.dataset.lk || '') !== DBSEL.lk) return
  root.insertBefore(selBarSlot, root.querySelector(':scope > .db-bar'))
}
function toggleRowSel(el, rowId, range) {
  const root = el.closest('.db')
  if (!root || S.mode !== 'edit') return
  if (DBSEL.db !== root.dataset.db) { DBSEL.db = root.dataset.db; DBSEL.ids.clear(); DBSEL.anchor = null }
  DBSEL.lk = root.dataset.lk || ''
  const order = [...new Set(Array.from(root.querySelectorAll(ROW_EL)).map((x) => x.dataset.row))]
  const a = range && DBSEL.anchor ? order.indexOf(DBSEL.anchor) : -1, b = order.indexOf(rowId)
  if (a >= 0 && b >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) DBSEL.ids.add(order[i]) }
  else { if (DBSEL.ids.has(rowId)) DBSEL.ids.delete(rowId); else DBSEL.ids.add(rowId); DBSEL.anchor = rowId }
  cselClear()
  paintAllRowSel()
}
/** 사각형 선택(select-blocks.js startRubber)이 DB 위를 지날 때: 사각형에 닿은 행을 고른다.
 *  rect가 null이면 사각형이 DB 밖으로 나간 것(블록 선택으로 넘어간다) — 시작 전 선택(base)만 남긴다.
 *  끄는 동안에는 작업 막대를 띄우지 않는다(막대가 생기면 표가 밀려 사각형 아래 행이 바뀐다). 끝나면 paintAllRowSel. */
function rubberSelectRows(root, rect, base) {
  const ids = new Set(base || [])
  if (rect) for (const el of root.querySelectorAll(ROW_EL)) {
    if (el.closest('.db') !== root) continue
    const r = el.getBoundingClientRect()
    if (!r.height || r.bottom < rect.top || r.top > rect.bottom) continue
    // 표·목록·타임라인 줄은 세로로만 본다(왼쪽 여백에서 끌어도 닿는다). 카드·일정은 사각형이 실제로 닿아야 한다.
    if (el.matches('.db-tr, .db-li, .tl-row') || (r.right >= rect.left && r.left <= rect.right)) ids.add(el.dataset.row)
  }
  const lk = root.dataset.lk || ''
  if (DBSEL.db === root.dataset.db && DBSEL.lk === lk && DBSEL.ids.size === ids.size && [...ids].every((id) => DBSEL.ids.has(id))) return
  DBSEL.db = root.dataset.db; DBSEL.lk = lk; DBSEL.ids = ids; DBSEL.anchor = null
  cselClear()
  for (const el of document.querySelectorAll('.db')) { const b = el.querySelector(':scope > .db-body'); if (b) paintRowSel(b, el.dataset.db) }
}
function clearRowSel() {
  if (!DBSEL.ids.size) return false
  DBSEL.ids.clear(); DBSEL.anchor = null
  paintAllRowSel()
  return true
}
const selRows = () => S.doc.pages.filter((p) => DBSEL.ids.has(p.id)) // 문서 순서
/** 떠 있는 작업 막대: N개 선택됨 · 속성 편집 · 복제 · 삭제 · 선택 해제 */
function updateSelBar() {
  for (const id of [...DBSEL.ids]) if (!pageById(id)) DBSEL.ids.delete(id)
  const root = DBSEL.ids.size && S.mode === 'edit' && [...document.querySelectorAll(`.db[data-db="${CSS.escape(DBSEL.db)}"]`)]
    .find((el) => (el.dataset.lk || '') === DBSEL.lk)
  if (!root) {
    if (DBSEL.ids.size) { DBSEL.ids.clear(); DBSEL.anchor = null; for (const el of document.querySelectorAll('.db .sel')) el.classList.remove('sel') }
    if (selBar && !selBar.inert) {
      const slot = selBarSlot
      const animation = moDbChips(slot, selBar, false)
      const remove = () => {
        if (selBarSlot !== slot || !selBar.inert) return
        slot.remove()
        selBar = selBarSlot = null
      }
      if (animation) animation.addEventListener('finish', remove, { once: true })
      else remove()
    }
    return
  }
  if (!selBar) {
    const btn = (label, onclick, cls, title) => h('button', { class: cls || null, type: 'button', title: title || null, onmousedown: (e) => e.preventDefault(), onclick }, label)
    selBar = h('div', { class: 'db-selbar', role: 'toolbar', hidden: true, 'aria-label': tt('선택한 행') },
      h('span', { class: 'n' }),
      btn(tt('속성 편집'), (e) => openBulkEdit(e.currentTarget)),
      btn(tt('복제'), duplicateSelRows),
      btn(tt('삭제'), deleteSelRows, 'danger', 'Delete'),
      btn('✕', clearRowSel, 'x', tt('선택 해제 (Esc)')))
    selBarSlot = h('div', { class: 'db-selbar-slot', hidden: true }, selBar)
  }
  const count = tt('{n}개 선택됨', { n: DBSEL.ids.size })
  if (selBar.firstElementChild.textContent !== count) selBar.firstElementChild.textContent = count
  if (selBarSlot.parentElement !== root) root.insertBefore(selBarSlot, root.querySelector(':scope > .db-bar'))
  if (selBarSlot.hidden || selBar.inert) moDbChips(selBarSlot, selBar, true)
}
function deleteSelRows() {
  const doomed = new Set()
  let n = 0
  for (const id of DBSEL.ids) { if (id === S.doc.home) continue; n++; doomed.add(id); for (const p of pageDescendants(id)) doomed.add(p.id) }
  if (!n) return
  const picked = selRows().filter((p) => p.id !== S.doc.home).map((p) => p.id)
  DBSEL.ids.clear(); DBSEL.anchor = null
  closePop()
  trashRows(picked.reverse()) // 휴지통으로(알림의 "되돌리기"로 한꺼번에 복원). 뒤 행부터 넣어야 복원할 때 순서가 맞는다
}
function duplicateSelRows() {
  const srcs = selRows(), copies = []
  if (!srcs.length) return
  closePop()
  dbCommit(() => {
    const picked = new Set(srcs.map((p) => p.id))
    for (const src of srcs) {
      const d = dbPageOf(src.parent)
      if (d && subAncestors(d, src.id).some((id) => picked.has(id))) continue // 고른 상위 항목과 함께 복제된다
      const id = dupRowTree(src.id)
      if (id) copies.push(id)
    }
  })
  DBSEL.ids = new Set(copies); DBSEL.anchor = null
  paintAllRowSel()
}
/** 고른 행에서 연 행 메뉴(⋮⋮ · ⋯ · 오른쪽 클릭): 작업 막대와 같은 일을 그 자리에서 */
function selRowsMenu(rect) {
  const anchor = { getBoundingClientRect: () => rect }
  openMenu(rect, [
    { section: tt('{n}개 선택됨', { n: DBSEL.ids.size }) },
    { label: tt('속성 편집'), icon: '✎', action: () => openBulkEdit(anchor) },
    { label: tt('복제'), icon: '⧉', action: duplicateSelRows },
    { label: tt('삭제'), icon: '🗑', danger: true, action: deleteSelRows },
  ], { keyboard: true, sheet: true })
}
/** 속성 일괄 편집: 속성을 고르고 → 값을 정하면 고른 행 전부에 적용(실행 취소 한 번) */
function openBulkEdit(anchor) {
  const dbp = dbPageOf(DBSEL.db)
  if (!dbp) return
  const rect = anchor.getBoundingClientRect()
  closePop()
  openMenu(rect, [{ section: tt('{n}개 행의 속성 편집', { n: DBSEL.ids.size }) }, ...dbp.db.props.filter(editableProp).map((p) => (
    { label: p.name, icon: (DB_TYPES[p.type] || {}).icon, action: () => openBulkValue(p.id, rect) }))], { keyboard: true, sheet: true })
}
/** src: 바꿀 행 — 기본은 고른 행(DBSEL). 표에서 칸 여러 개를 골라 고칠 때는 db-cellsel.js가 그 행들을 넘긴다. */
function openBulkValue(propId, rect, src = { db: DBSEL.db, rows: selRows }) {
  const dbId = src.db, rowsOf = src.rows
  const P = () => { const d = dbPageOf(dbId); return d && propById(d, propId) }
  if (P()?.type === 'relation') {
    const ids = rowsOf().map((r) => r.id)
    return openRelationPicker(dbId, ids, propId, { getBoundingClientRect: () => rect }, true)
  }
  const apply = (fn, keep = false) => {
    commit(() => { const p = P(); if (p) for (const row of rowsOf()) fn(row, p) })
    if (keep) rebuildPop(); else closePop()
  }
  const textInput = (ph, done) => {
    const input = h('input', { type: 'text', class: 'pq', placeholder: ph })
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'Enter') { e.preventDefault(); done(input.value) }
    })
    return input
  }
  openPop({ getBoundingClientRect: () => rect }, () => {
    const p = P(), rows = rowsOf()
    if (!p || !rows.length) return null
    const box = h('div', { class: 'bpop' }, h('div', { class: 'sec' }, tt('{prop} — {n}개 행에 적용', { prop: p.name, n: rows.length })))
    if (OPTION_TYPES.has(p.type)) {
      const multi = p.type === 'multi_select'
      const has = (r, id) => { const v = propVal(r, p); return multi ? Array.isArray(v) && v.includes(id) : v === id }
      const put = (row, q, id, off) => {
        if (!multi) return setPropVal(row, q, id)
        const cur = Array.isArray(propVal(row, q)) ? propVal(row, q) : []
        setPropVal(row, q, off ? cur.filter((k) => k !== id) : cur.includes(id) ? cur : [...cur, id])
      }
      const list = h('div', { class: 'olist' })
      for (const o of p.options || []) {
        const n = rows.filter((r) => has(r, o.id)).length
        list.append(h('div', { class: 'oi', onmousedown: (e) => e.preventDefault(), onclick: () => apply((row, q) => put(row, q, o.id, multi && n === rows.length), multi) },
          pill(o, p.type === 'status'), n === rows.length ? h('span', { class: 'ck' }, svgIcon('check')) : n ? h('span', { class: 'ck faint' }, '–') : null))
      }
      box.append(list, textInput(tt('새 옵션 이름을 입력하고 Enter'), (name) => { if (name.trim()) apply((row, q) => put(row, q, optionByName(q, name, true).id, false), multi) }))
    } else if (p.type === 'person') { // 사람: 여러 명(다중 선택처럼) — 모두에게 있으면 빼고, 아니면 더한다
      const cur = (r) => { const v = propVal(r, p); return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : [] }
      const put = (row, q, id, off) => { const now = cur(row); setPropVal(row, q, off ? now.filter((k) => k !== id) : now.includes(id) ? now : [...now, id]) }
      const list = h('div', { class: 'olist' })
      for (const person of peopleOf().slice().sort((a, b) => cmpText(a.name, b.name))) {
        const n = rows.filter((r) => cur(r).includes(person.id)).length
        list.append(h('div', { class: 'oi', onmousedown: (e) => e.preventDefault(), onclick: () => apply((row, q) => put(row, q, person.id, n === rows.length), true) },
          personChip(person.id), n === rows.length ? h('span', { class: 'ck' }, svgIcon('check')) : n ? h('span', { class: 'ck faint' }, '–') : null))
      }
      box.append(list, textInput(tt('사람 이름을 입력하고 Enter'), (name) => { if (name.trim()) apply((row, q) => put(row, q, personByName(name.trim(), true).id, false), true) }))
    } else if (p.type === 'checkbox') {
      box.append(popBtn(tt('☑ 체크'), () => apply((row, q) => setPropVal(row, q, true))), popBtn(tt('☐ 체크 해제'), () => apply((row, q) => setPropVal(row, q, false))))
    } else if (p.type === 'date') {
      // 시작만 넣으면 하루, 끝도 넣으면 기간('시작/끝'). 끝을 쓰려면 끝을 먼저 넣고 시작을 고른다(시작을 고르는 순간 적용된다)
      const inp = h('input', { type: 'date', class: 'dq', 'aria-label': tt('날짜(시작)') }), end = h('input', { type: 'date', class: 'dq dq-end', 'aria-label': tt('끝 날짜(선택)'), title: tt('끝 날짜(선택) — 기간으로 넣으려면 먼저 고르세요') })
      const put = () => { if (DATE_RE.test(inp.value)) apply((row, q) => setPropVal(row, q, inp.value + (end.value && end.value > inp.value ? '/' + end.value : ''))) }
      // 달력에서 고르면 바로, 글자로 치면 Enter(또는 단추)에서 — 칠 때는 한 칸마다 change 가 나서 연도 첫 자리("0002년")가 모든 행에 들어갔다
      inp.addEventListener('change', (e) => { if (!dtTyped(e)) put() })
      for (const x of [inp, end]) x.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); put() } })
      box.append(inp, h('label', { class: 'row to' }, h('span', { class: 'lb' }, tt('끝(선택)')), end, popBtn(tt('기간 적용'), put)), popBtn(tt('오늘'), () => apply((row, q) => setPropVal(row, q, ymd(new Date())))))
    } else {
      box.append(textInput(tt('값을 입력하고 Enter'), (val) => apply((row, q) => setPropVal(row, q, q.type === 'title' ? val : fromText(q, val)))))
    }
    if (p.type !== 'checkbox') box.append(h('div', { class: 'acts' }, popBtn(tt('값 비우기'), () => apply((row, q) => setPropVal(row, q, q.type === 'title' ? '' : null)))))
    return box
  }, { focus: '.pq, .dq', sheet: true })
}
/** 행(카드·목록 항목·일정) 클릭: 편집 모드에서 Ctrl/⌘/Shift+클릭은 선택, 아니면 열기 */
function rowClick(e, rowId, el) {
  if (e.target.closest && e.target.closest('a,input')) return
  if (S.mode === 'edit' && (e.ctrlKey || e.metaKey || e.shiftKey)) { toggleRowSel(el, rowId, e.shiftKey); return }
  openRow(rowId, el)
}
/** 전역 키(다른 처리가 다 끝난 뒤): Esc — 행 선택 해제 → 열린 창 닫기, Delete — 고른 행 삭제. 처리했으면 true. */
function dbKeydown(e) {
  if (cselKeydown(e)) return true // 표의 고른 칸(db-cellsel.js)
  const t = e.target
  // 행 체크박스를 누르면 포커스가 체크박스에 남는다. 체크박스·버튼처럼 글자를 넣지 않는 입력은 입력 중으로 치지 않는다
  const textInput = t && t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(t.type || '')
  const typing = !!t && t !== sink && (t.isContentEditable || textInput || /^(TEXTAREA|SELECT)$/.test(t.tagName || ''))
  if (e.key === 'Escape') {
    if (clearRowSel()) { e.preventDefault(); return true }
    if (PEEK) { e.preventDefault(); closePeek(); return true }
    return false
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && DBSEL.ids.size && S.mode === 'edit' && !typing) { e.preventDefault(); deleteSelRows(); return true }
  return false
}

