// ---- 동기화 블록 ---------------------------------------------------------------
// { type: 'synced', sync: 묶음 id, orig?: true } 머리 블록 + 자식 블록들. 같은 sync를 가진 머리 블록은 모두 같은 내용을 보여 준다.
// 저장: 내용(자식)은 원본(orig)의 자리 한 곳에만 쓰고, 사본은 머리 블록만 쓴다(syncStripped).
// 메모리: 읽을 때 사본에도 자식을 펼쳐 두고(자식 id = 원본 쪽 id + '@' + 사본 머리 id), 변경이 생길 때마다
//        바뀐 자리의 내용을 나머지 자리에 옮긴다(syncEnforce). 그래서 편집기는 동기화 블록을 따로 알 필요가 없다.
// 원본이 사라지면 남은 사본 하나가 원본이 된다. 동기화 블록 안의 동기화 블록은 보통 블록으로 푼다.
const SYNC_STATE = new WeakMap() // 문서 → { canon: sync id → 내용(JSON 글자), known: 본 적 있는 머리 블록 id }
function normalizeSynced(out) {
  delete out.html
  out.sync = str(out.sync) || 's-' + out.id
  if (out.orig) out.orig = true; else delete out.orig
}
function syncFind(doc, sid) {
  const out = []
  for (const page of doc.pages) for (const b of page.blocks || []) if (b.type === 'synced' && b.sync === sid) out.push({ page, head: b })
  return out
}
/** 한 자리의 내용을 자리와 무관한 모양으로: 들여쓰기는 머리 기준, id는 사본 꼬리표를 뗀 것. */
function syncCanon(page, head) {
  const blocks = page.blocks, r = kidRange(blocks, head), base = indentOf(head) + 1, suf = '@' + head.id
  return blocks.slice(r[0], r[1]).map((b) => {
    const { indent: _i, ...rest } = b
    const c = { ...rest, id: b.id.endsWith(suf) ? b.id.slice(0, -suf.length) : b.id }
    if (indentOf(b) > base) c.indent = indentOf(b) - base
    return c
  })
}
function syncFill(page, head, canon) {
  const blocks = page.blocks, r = kidRange(blocks, head), base = indentOf(head) + 1, suf = '@' + head.id
  // 이 자리에 이미 있던 블록은 id를 그대로 둔다(화면의 줄·캐럿이 id로 이어지므로)
  const had = new Set(blocks.slice(r[0], r[1]).map((b) => b.id))
  blocks.splice(r[0], r[1] - r[0], ...canon.map((c) => {
    const { indent, ...rest } = c
    const nb = { ...rest, id: had.has(c.id) ? c.id : c.id + suf }
    setIndent(nb, (indent || 0) + base)
    return nb
  }))
}
/** 모든 동기화 묶음을 맞춘다. 돌려주는 값: { changed: 내용을 고쳐 쓴 자리들, promoted: 원본이 사라져 사본을 원본으로 올렸는가 } */
function syncEnforce(doc, st) {
  const groups = new Map(), changed = []
  let promoted = false
  for (const page of doc.pages) {
    const blocks = page.blocks
    if (!Array.isArray(blocks)) continue
    let outerEnd = -1
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i]
      if (b.type !== 'synced') continue
      if (i < outerEnd) { // 동기화 블록 안의 동기화 블록: 머리를 없애고 자식을 한 단계 내어쓴다
        const end = subtreeEnd(blocks, i)
        for (let j = i + 1; j < end; j++) setIndent(blocks[j], indentOf(blocks[j]) - 1)
        blocks.splice(i, 1); i--; outerEnd--
        continue
      }
      if (indentOf(b) > 7) setIndent(b, 7) // 자식이 들어갈 깊이를 남긴다
      if (!b.sync) b.sync = 's-' + b.id
      outerEnd = subtreeEnd(blocks, i)
      if (!groups.has(b.sync)) groups.set(b.sync, [])
      groups.get(b.sync).push({ page, head: b })
    }
  }
  const here = S.doc === doc ? S.pageId : null
  for (const [sid, list] of groups) {
    let orig = list.find((x) => x.head.orig) || null
    for (const x of list) if (x !== orig) delete x.head.orig
    const canons = list.map((x) => JSON.stringify(syncCanon(x.page, x.head)))
    const prev = st.canon.get(sid)
    const seen = list.map((x) => st.known.has(x.head.id))
    let src = -1
    if (prev === undefined || !seen.some(Boolean)) {
      // 처음 보는 묶음: 원본(내용이 있으면), 아니면 내용이 있는 첫 자리
      src = orig && canons[list.indexOf(orig)] !== '[]' ? list.indexOf(orig) : canons.findIndex((c) => c !== '[]')
      if (src < 0) src = 0
    } else {
      // 지난번과 달라진 자리가 바뀐 쪽이다(여럿이면 지금 페이지 먼저). 처음 보는 자리(붙여넣기·복제)는 받는 쪽.
      const cand = list.map((x, i) => i).filter((i) => seen[i] && canons[i] !== prev)
      const mine = cand.find((i) => list[i].page.id === here)
      src = mine !== undefined ? mine : cand.length ? cand[0] : -1
    }
    let canon = src >= 0 ? canons[src] : prev
    if (canon === '[]') canon = JSON.stringify([{ id: uid('b'), type: 'p', html: '' }]) // 빈 묶음에는 빈 문단 하나
    if (!orig) { // 원본이 없다: 바뀐 자리(없으면 첫 자리)를 원본으로
      orig = list[src >= 0 ? src : 0]
      orig.head.orig = true
      if (prev !== undefined) promoted = true
    }
    list.forEach((x, i) => {
      if (canons[i] !== canon) { syncFill(x.page, x.head, JSON.parse(canon)); changed.push(x) }
      st.known.add(x.head.id)
    })
    st.canon.set(sid, canon)
  }
  return { changed, promoted }
}
/** 저장용 문서: 사본 자리의 자식을 뺀다(원본이 없는 묶음은 첫 자리가 내용을 가진다). 바꿀 것이 없으면 받은 문서 그대로. */
function syncStripped(doc) {
  const keep = new Map()
  for (const p of doc.pages) for (const b of p.blocks || []) {
    if (b.type === 'synced' && (!keep.has(b.sync) || (b.orig && !keep.get(b.sync).orig))) keep.set(b.sync, b)
  }
  if (!keep.size) return doc
  return { ...doc, pages: doc.pages.map((p) => {
    if (!(p.blocks || []).some((b) => b.type === 'synced' && keep.get(b.sync) !== b)) return p
    const out = []
    let skip = -1
    for (const b of p.blocks) {
      const ind = indentOf(b)
      if (skip >= 0) { if (ind > skip) continue; skip = -1 }
      out.push(b)
      if (b.type === 'synced' && keep.get(b.sync) !== b) skip = ind
    }
    return { ...p, blocks: out }
  }) }
}
function syncState(doc) {
  let st = SYNC_STATE.get(doc)
  if (!st) { st = { canon: new Map(), known: new Set() }; SYNC_STATE.set(doc, st) }
  return st
}
// 변경마다(저장·다시 그리기보다 먼저) 묶음을 맞춘다. 타이핑처럼 다시 그리지 않는 변경이면 같은 페이지의 다른 자리 화면도 고친다.
changeHooks.unshift(() => {
  const r = syncEnforce(S.doc, syncState(S.doc))
  if (r.promoted) toast(tt('동기화 블록의 원본이 없어져, 남은 사본 하나가 원본이 되었습니다'), 4000)
  const p = curPage()
  if (p && ui.blocks && r.changed.some((x) => x.page === p)) {
    for (const x of r.changed) if (x.page === p) syncRepaint(p, x.head)
    decorateGroups()
    paintBlockSel()
  }
})
function syncRepaint(p, head) {
  const r = kidRange(p.blocks, head), edit = S.mode === 'edit' && !pageLocked(p)
  for (let i = r[0]; i < r[1]; i++) {
    const b = p.blocks[i], row = rowEl(b.id), def = BLOCK_DEFS[b.type]
    if (!row) continue
    const fresh = renderBlock(b, 1, edit)
    const m0 = row.querySelector(':scope > .marker'), m1 = fresh.querySelector(':scope > .marker')
    if (b.type === 'number' && m0 && m1) m1.textContent = m0.textContent
    if ((def && def.container) || b.type === 'callout') { // 다단 · 콜아웃: 그 안의 줄까지 한꺼번에 다시 그린다
      const stop = Math.min(r[1], subtreeEnd(p.blocks, i))
      if (b.type === 'callout') calloutKids(b, fresh, p.blocks, i + 1, stop, edit)
      else def.renderKids(b, fresh, p.blocks, i + 1, stop, edit)
      i = stop - 1
    }
    row.replaceWith(fresh)
  }
}
/** 블록 i를 품은 동기화 머리 블록(없으면 null) */
function syncOwner(blocks, i) {
  let ind = indentOf(blocks[i])
  for (let j = i - 1; j >= 0 && ind > 0; j--) {
    const k = indentOf(blocks[j])
    if (k < ind) { if (blocks[j].type === 'synced') return blocks[j]; ind = k }
  }
  return null
}
// ---- 화면: 노션처럼 평소에는 보통 글과 같고, 마우스를 올리면 옅은 테두리, 캐럿이 안에 있으면(또는 블록을 고르면)
// 진한 테두리와 왼쪽 위의 작은 막대(원본/사본 · 쓰인 곳 · 복사해서 동기화 · ⋯)가 나타난다.
// 머리 블록 줄은 테두리의 윗변 자리만 차지하고(손잡이로 묶음 전체를 끌 수 있다), 막대는 그 위에 떠 있다.
const SYNC_UI = { hot: null, on: null, keep: null } // 마우스가 올라간 묶음 · 캐럿이 든 묶음 · 막대의 메뉴가 열려 있는 묶음(머리 블록 id)
function syncRender(el, b, edit) {
  const where = syncFind(S.doc, b.sync), n = where.length, orig = where.find((x) => x.head.orig)
  el.append(h('div', { class: 'sync-bar', role: 'toolbar', 'aria-label': tt('동기화 블록'), onmousedown: (e) => e.preventDefault() }, // 캐럿을 글에 둔 채로 누른다
    h('button', { class: 'sync-tag', title: n > 1 ? tt('이 블록이 쓰인 곳') : tt('이 블록은 아직 이 자리에만 있습니다'), onclick: (e) => syncWhereMenu(e.currentTarget, b) },
      svgIcon('refresh-cw'), b.orig ? tt('원본 편집 중') : tt('사본 편집 중'), n > 1 && h('span', { class: 'n' }, tt('· {n}곳', { n })), svgIcon('chevron-down', 'dd')),
    !b.orig && orig && h('button', { title: tt('{page} 페이지의 원본으로', { page: orig.page.title || tt('제목 없음') }), onclick: () => syncGoTo(orig) }, tt('원본으로 이동'), svgIcon('arrow-up-right')),
    h('span', { class: 'sep' }),
    h('button', { title: shortcutLabel(tt('복사한 뒤 다른 곳에 붙여 넣으면(Ctrl+V) 함께 바뀌는 사본이 생깁니다')), onclick: () => syncCopy(b) }, svgIcon('copy'), tt('복사해서 동기화')),
    edit && h('button', { class: 'more', title: tt('더 보기'), 'aria-label': tt('더 보기'), onclick: (e) => syncMoreMenu(e.currentTarget, b) }, svgIcon('ellipsis'))))
}
/** 막대에서 여는 메뉴: 열려 있는 동안은 캐럿이 빠져도 막대를 띄워 둔다 */
function syncBarMenu(anchor, b, items) {
  SYNC_UI.keep = b.id
  syncUiUpdate()
  openMenu(anchor.getBoundingClientRect(), items, { keyboard: true, onClose: () => { SYNC_UI.keep = null; syncUiUpdate() } })
}
function syncWhereMenu(anchor, b) {
  syncBarMenu(anchor, b, syncFind(S.doc, b.sync).map((x) => ({ icon: pageIcon(x.page), label: x.page.title || tt('제목 없음'),
    hint: (x.head.orig ? tt('원본') : tt('사본')) + (x.head === b ? tt(' · 지금 여기') : ''), action: () => syncGoTo(x) })))
}
function syncMoreMenu(anchor, b) {
  const n = syncFind(S.doc, b.sync).length
  syncBarMenu(anchor, b, [
    { label: tt('동기화 해제'), icon: 'unlink', hint: tt('이 자리만 보통 블록으로'), action: () => syncUnsync(b.id) },
    n > 1 && { label: tt('모든 사본 동기화 해제'), icon: 'unlink', hint: tt('{n}곳 모두 보통 블록으로', { n }), action: () => syncUnsyncAll(b.sync) },
  ].filter(Boolean))
}
/** 한 묶음(머리 블록 id)의 화면 줄들: 머리 줄과 그 안의 줄(다단은 다단 줄 하나) */
const syncGroupRows = (id) => (id && ui.blocks ? $$(`.blk[data-grp="${CSS.escape(id)}"]`, ui.blocks) : [])
function syncSetCls(cls, key, id) {
  if (SYNC_UI[key] !== id) {
    for (const r of syncGroupRows(SYNC_UI[key])) r.classList.remove(cls)
    SYNC_UI[key] = id
  }
  for (const r of syncGroupRows(id)) r.classList.add(cls) // 같은 묶음이어도: 그 사이 다시 그린 줄에는 표시가 없다
}
/** 캐럿(또는 블록 선택)이 든 묶음 */
function syncFocusId() {
  if (S.mode !== 'edit' || !ui.blocks) return null
  if (SYNC_UI.keep && syncGroupRows(SYNC_UI.keep).length) return SYNC_UI.keep
  const sel = document.getSelection(), n = sel && sel.rangeCount ? sel.anchorNode : null
  const el = n && (n.nodeType === 1 ? n : n.parentElement)
  const row = el && ui.blocks.contains(el) ? el.closest('.blk[data-grp]') : null
  if (row) return row.dataset.grp
  const picked = BS.ids.length ? ui.blocks.querySelector('.blk[data-grp].bsel') : null
  return picked ? picked.dataset.grp : null
}
function syncUiUpdate() { syncSetCls('grp-on', 'on', syncFocusId()) }
/** 손잡이가 가리키는 줄(없으면 null)의 묶음에 옅은 테두리 */
function syncHover(row) {
  const g = row && S.mode === 'edit' ? row.closest('.blk[data-grp]') : null
  syncSetCls('grp-hot', 'hot', g ? g.dataset.grp : null)
}
/** 다시 그린 줄에 지금 상태를 입힌다(decorateGroups 끝에서) */
let syncUiFrame = 0
function syncUiApply() {
  if (!ui.blocks) return
  SYNC_UI.on = syncFocusId()
  for (const r of $$('.blk[data-grp]', ui.blocks)) {
    r.classList.toggle('grp-hot', r.dataset.grp === SYNC_UI.hot)
    r.classList.toggle('grp-on', r.dataset.grp === SYNC_UI.on)
  }
  // 다시 그리는 동안 캐럿이 잠깐 빠졌다가 같은 글 칸으로 돌아오면 선택 바뀜 이벤트가 오지 않는다: 그린 뒤 한 번 더 본다
  cancelAnimationFrame(syncUiFrame)
  syncUiFrame = requestAnimationFrame(syncUiUpdate)
}
/** blocks[i] 뒤에 들여쓰기 ind로 놓일 블록이 동기화 블록 안인가(그렇다면 화면에서는 한 단계 덜 들여 그린다) */
function syncShiftAt(blocks, i, ind) {
  for (let j = i; j >= 0 && ind > 0; j--) {
    const ix = indentOf(blocks[j])
    if (ix >= ind) continue
    if (blocks[j].type === 'synced') return 1
    if (blocks[j].type === 'column' || blocks[j].type === 'callout') return 0 // 상자 안은 상자 기준으로 그린다
    ind = ix
  }
  return 0
}
function syncGoTo(x) {
  if (!x || !pageById(x.page.id)) return
  if (x.page.id !== S.pageId) go(x.page.id)
  const rows = syncGroupRows(x.head.id).filter((r) => r.offsetParent) // 보기 모드에서는 머리 줄이 숨어 있다
  if (!rows.length) return
  rows[0].scrollIntoView({ block: 'center' })
  for (const r of rows) {
    r.classList.add('grp-flash')
    setTimeout(() => r.classList.remove('grp-flash'), 1400)
  }
}
function syncCopy(b) {
  copyText('offidia-sync:' + b.sync, tt('동기화 블록을 복사했습니다. 붙여 넣을 곳에서 Ctrl+V를 누르세요.'))
}
/** 클립보드에 "복사해서 동기화" 표식이 있고 그 묶음이 이 문서에 있으면 사본 머리 블록 하나를 돌려준다(내용은 syncEnforce가 채운다). */
function syncFromClip(dt) {
  const m = /^offidia-sync:(\S+)$/.exec(str(dt.getData('text/plain')).trim())
  if (!m || !syncFind(S.doc, m[1]).length) return null
  return [{ id: uid('b'), type: 'synced', sync: m[1] }]
}
/** 고른 블록(이어져 있어야 한다)을 새 동기화 원본으로 묶는다. */
function syncWrap() {
  const ranges = selRanges(), blocks = curPage().blocks
  if (ranges.length !== 1) { toast(tt('이어져 있는 블록만 동기화 블록으로 묶을 수 있습니다')); return }
  const [a, e] = ranges[0]
  const head = newBlock('synced')
  setIndent(head, Math.min(...blocks.slice(a, e).map(indentOf)))
  BS.ids = []
  commit(() => {
    for (let j = a; j < e; j++) setIndent(blocks[j], indentOf(blocks[j]) + 1)
    blocks.splice(a, 0, head)
  })
  toast(tt('동기화 블록으로 묶었습니다. 안을 누르면 나오는 “복사해서 동기화”로 다른 곳에 붙여 넣으세요.'), 4000)
}
/** 머리 블록을 없애고 자식을 보통 블록으로 남긴다. */
function syncDissolve(page, head) {
  const blocks = page.blocks, r = kidRange(blocks, head)
  if (!r) return
  for (let j = r[0]; j < r[1]; j++) setIndent(blocks[j], indentOf(blocks[j]) - 1)
  blocks.splice(r[0] - 1, 1)
}
function syncUnsync(id) {
  const b = blockById(id)
  if (!b || b.type !== 'synced') return
  BS.ids = []
  commit(() => syncDissolve(curPage(), b))
}
function syncUnsyncAll(sid) {
  BS.ids = []
  commit(() => { for (const x of syncFind(S.doc, sid)) syncDissolve(x.page, x.head) })
}
function syncMenuItems(one, heads) {
  const blocks = curPage().blocks
  if (one && one.type === 'synced') {
    const where = syncFind(S.doc, one.sync)
    return [
      { label: tt('복사해서 동기화'), icon: 'copy', hint: tt('붙여 넣은 곳과 함께 바뀝니다'), action: () => syncCopy(one) },
      !one.orig && { label: tt('원본으로 이동'), icon: 'arrow-up-right', action: () => syncGoTo(where.find((x) => x.head.orig)) },
      { label: tt('동기화 해제'), icon: 'unlink', hint: tt('이 자리만 보통 블록으로'), action: () => syncUnsync(one.id) },
      where.length > 1 && { label: tt('모든 사본 동기화 해제'), icon: 'unlink', hint: tt('{n}곳 모두 보통 블록으로', { n: where.length }), action: () => syncUnsyncAll(one.sync) },
    ].filter(Boolean)
  }
  const idx = heads.map((id) => blockIndex(id))
  if (idx.some((i) => i < 0 || blocks[i].type === 'synced' || syncOwner(blocks, i))) return []
  return [{ label: tt('동기화 블록으로 묶기'), icon: 'refresh-cw', hint: tt('여러 곳에서 함께 바뀌는 묶음'), action: syncWrap }]
}

