// ---- 문서 나누기: 문서 하나에 담을 수 있는 크기(DOC_LIMIT)에 닿으면 페이지 일부를 새 문서(HTML 파일)로 옮긴다 ------------------------
// 큰 문서는 그림 · 파일을 자산 블록에 따로 담아 조각으로 저장하므로(core-fileformat.js) 문자열 하나의 상한에는 묶이지 않는다. 남는 한계는 메모리다:
// 문서 전체가 탭의 메모리에 올라와 있어야 한다(DOC_LIMIT.max). 거기에 닿기 전에, 또는 문서가 너무 커서 다루기 느릴 때 고를 수 있게 나누기를 둔다.
// 들어오는 길은 여럿이고, 고르는 화면(splitPick)과 저장(splitWrite)은 하나다.
//  - 편집 중: 저장할 때 잰 크기가 DOC_LIMIT.warn을 넘으면 한 번 알린다(docSizeSeen — sync-file.js · app-mode-save.js).
//    그림 · 파일을 넣다 상한을 넘게 되면 넣지 않고 묻는다(docRoom). 크기 때문에 저장이 실패하면 묻는다(docTooBig — 상태 표시를 눌러도 열린다).
//    문서 메뉴 "문서 나누기…"로도 연다(splitFlow).
//  - 노션 가져오기: 다 읽은 것이 이 문서의 남은 자리보다 크면 넣기 전에 고르게 한다(import-notion.js notionSplit).
// 고르기: 페이지 나무에서 새 문서로 옮길 것(하위 페이지 · 데이터베이스의 행까지)을 고른다. 처음에는 알맞게 골라 둔다(splitAuto).
//   옮길 것은 새 문서 하나가 DOC_LIMIT.part를 넘지 않게 나무 차례대로 나눠 담는다(splitPack — 한 문서에 안 들어가는 하위는 더 잘게).
// 저장: 폴더 하나를 골라 새 문서마다 HTML 파일(앱 + 문서)을 쓴다(폴더를 못 고르는 브라우저는 하나씩 내려받기). 같은 폴더에 두므로
//   나눈 문서끼리의 링크는 '파일.html#p/페이지'로 이어진다(offidiaSubset의 away). 새 문서에서 부모가 다른 문서에 있는 페이지는 부모의 자리 표시
//   (제목 · 아이콘, 데이터베이스면 속성 · 보기)를 함께 둔다. 이 문서에는 옮긴 맨 위 페이지 자리에 같은 id의 안내 페이지를 남긴다(데이터베이스의 행은 빼기만).
const SPLIT = { doc: '', len: -1, pending: 0, warned: '', asking: false } // 편집 중 크기: 잰 문서(docId) · 글자 수(-1: 아직) · 그 뒤 넣은 자산 · 알린 문서

/** 문서가 너무 커서 생긴 오류인가(문자열 길이 상한 — 문서 JSON의 글 자체가 상한을 넘었다) */
function docTooBigErr(e) { return !!e && e.name === 'RangeError' && /string length/i.test(str(e.message)) }
/** 지금 문서의 크기(문서 JSON의 글 + 쓰는 자산의 글자 수)를 잰다. 자산을 글 하나로 합치지 않는다. 글로 만들 수조차 없으면 Infinity */
function docSizeExact() {
  SPLIT.doc = S.doc.docId
  try { SPLIT.len = docText(S.doc, true).length + docAssetTotal(S.doc) } catch (e) { if (!docTooBigErr(e)) throw e; SPLIT.len = Infinity }
  SPLIT.pending = 0
  return SPLIT.len
}
/** 저장하며 잰 크기. 상한에 가까우면 문서마다 한 번 알린다 */
function docSizeSeen(len) {
  SPLIT.doc = S.doc.docId; SPLIT.len = len; SPLIT.pending = 0
  if (len < DOC_LIMIT.max * DOC_LIMIT.warn || SPLIT.warned === S.doc.docId) return
  SPLIT.warned = S.doc.docId
  toastAction(tt('문서가 {size}가 되어 문서 하나에 담을 수 있는 크기(약 {max})에 가까워졌습니다. 넘기 전에 나눠 두세요', { size: fmtBytes(len), max: fmtBytes(DOC_LIMIT.max) }),
    tt('나누기…'), () => void splitFlow(), 15000)
}
/** 자산(add 글자)을 더 넣을 자리가 있는가. 없으면 넣지 말라고(false) 하고 나누기를 묻는다 */
function docRoom(add) {
  if (SPLIT.doc === S.doc.docId && SPLIT.len >= 0 && SPLIT.len + SPLIT.pending + add <= DOC_LIMIT.max) { SPLIT.pending += add; return true }
  if (docSizeExact() + add <= DOC_LIMIT.max) { SPLIT.pending += add; return true } // 어림으로 넘으면 한 번 정확히 잰다(지운 그림은 저장되지 않는다)
  void docTooBig('add')
  return false
}
/** 문서가 상한에 닿았다: 나누기를 묻는다. why: 'add'(넣으려던 것을 넣지 않았다) | 'save'(저장하지 못했다) */
async function docTooBig(why) {
  if (SPLIT.asking) return
  SPLIT.asking = true
  try {
    const max = fmtBytes(DOC_LIMIT.max)
    const yes = await modal({ title: tt('문서가 가득 찼습니다'), body: h('div', null,
      h('p', null, why === 'save' ? tt('문서가 문서 하나에 담을 수 있는 크기(약 {max})를 넘어 저장하지 못했습니다.', { max })
        : tt('이것까지 넣으면 문서가 문서 하나에 담을 수 있는 크기(약 {max})를 넘어 저장할 수 없게 되므로 넣지 않았습니다.', { max })),
      h('p', null, tt('페이지 일부를 새 문서(HTML 파일)로 옮겨 나눠 저장하세요. 옮긴 페이지 자리에는 그 파일로 가는 링크가 남습니다.'))),
    actions: [{ label: tt('나중에') }, { label: tt('문서 나누기…'), value: true, primary: true }] })
    if (yes) await splitFlow()
  } finally { SPLIT.asking = false }
}

// ---- 나무 · 크기 ----
const SPLIT_ASSET_RE = /"asset:([^"\\]+)"/g
const splitKeys = (v) => [...new Set([...JSON.stringify(v).matchAll(SPLIT_ASSET_RE)].map((m) => m[1]))]
/** 문서(pages) → 나눌 나무. 항목: { p, own(페이지 글자 수), keys(쓰는 자산), kids, up, depth, sub(하위까지의 크기 — 자산은 한 번씩), self(페이지 하나의 크기) }.
 *  assetLen(키): 자산의 글자 수 */
function splitModel(doc, assetLen) {
  const items = new Map(), roots = [], order = [], seen = new Set()
  for (const p of doc.pages) {
    const s = JSON.stringify(p)
    items.set(p.id, { p, own: s.length + 8, keys: [...new Set([...s.matchAll(SPLIT_ASSET_RE)].map((m) => m[1]))], kids: [], up: null, depth: 0 })
  }
  for (const it of items.values()) {
    const up = it.p.parent ? items.get(it.p.parent) : null
    if (up && up !== it) { it.up = up; up.kids.push(it) } else roots.push(it)
  }
  const walk = (it, d) => { if (seen.has(it)) return; seen.add(it); it.depth = d; order.push(it); for (const k of it.kids) walk(k, d + 1) }
  for (const r of roots) walk(r, 0)
  for (const it of items.values()) if (!seen.has(it)) { if (it.up) it.up.kids.splice(it.up.kids.indexOf(it), 1); it.up = null; roots.push(it); walk(it, 0) } // 부모 순환(정규화가 끊지만 지켜 둔다)
  const len = (k) => assetLen(k) || 0
  for (let i = order.length - 1; i >= 0; i--) {
    const it = order[i], all = new Set(it.keys)
    let text = it.own
    for (const k of it.kids) { text += k.text; for (const x of k.all) all.add(x) }
    let a = 0
    for (const k of all) a += len(k)
    it.text = text; it.all = all; it.sub = text + a
    it.self = it.own + it.keys.reduce((n, k) => n + len(k), 0)
  }
  return { items, roots, order, len, home: doc.home }
}
/** 고른 것(moved: id Set) → 페이지마다 옮기는가(하위는 부모를 따른다) */
function splitEff(M, moved) {
  const eff = new Map()
  for (const it of M.order) eff.set(it.p.id, moved.has(it.p.id) || (!!it.up && eff.get(it.up.p.id)))
  return eff
}
/** 이 문서에 남는 크기: fixed(휴지통 · 버전 기록 등 페이지 밖의 것) + 옮기지 않는 페이지 + 그 자산(한 번씩) */
function splitStay(M, eff, fixed) {
  let n = fixed
  const keys = new Set()
  for (const it of M.order) if (!eff.get(it.p.id)) { n += it.own; for (const k of it.keys) keys.add(k) }
  for (const k of keys) n += M.len(k)
  return n
}
/** 옮길 것 → 새 문서들 [{ ids, size, tops }]. 나무 차례대로 담고, 새 문서 하나가 DOC_LIMIT.part를 넘으면 다음 문서로.
 *  한 문서에 안 들어가는 하위는 그 페이지만 담고 하위를 하나씩 다시 담는다(그 하위의 문서에는 부모의 자리 표시가 붙는다) */
function splitPack(M, eff) {
  const cap = DOC_LIMIT.max * DOC_LIMIT.part, parts = []
  let cur = null
  const open = () => { cur = { ids: [], keys: new Set(), size: 0, tops: [] }; parts.push(cur) }
  const one = (it) => { cur.ids.push(it.p.id); cur.size += it.own; for (const k of it.keys) if (!cur.keys.has(k)) { cur.keys.add(k); cur.size += M.len(k) } }
  const tree = (it) => { one(it); for (const k of it.kids) tree(k) }
  const place = (it) => {
    if (cur && cur.size + it.sub <= cap) { cur.tops.push(it); tree(it); return }
    if (it.sub <= cap) { open(); cur.tops.push(it); tree(it); return }
    if (!cur || cur.size + it.self > cap) open()
    cur.tops.push(it)
    one(it)
    for (const k of it.kids) place(k)
  }
  for (const it of M.order) if (eff.get(it.p.id) && !(it.up && eff.get(it.up.p.id))) place(it)
  return parts
}
/** 처음 골라 둘 것. o.mode 'import': 이 문서에 o.target만큼 나무 차례대로 채우고 나머지를 옮긴다.
 *  'edit': 남는 크기가 o.target이 될 때까지 큰 것부터 옮긴다(시작 페이지는 두고, 너무 큰 것은 그 하위에서 고른다) */
function splitAuto(M, o) {
  const moved = new Set()
  if (o.mode === 'import') {
    let left = o.target
    const fill = (it) => {
      if (it.sub <= left) { left -= it.sub; return }
      if (it.kids.length && it.self <= left) { left -= it.self; for (const k of it.kids) fill(k); return }
      moved.add(it.p.id)
    }
    for (const r of M.roots) fill(r)
    return moved
  }
  let need = splitStay(M, new Map(), o.fixed) - o.target
  const ups = new Set() // 고른 것의 조상: 고르면 겹쳐 센다
  const under = (it) => { for (let q = it.up; q; q = q.up) if (moved.has(q.p.id)) return true; return false }
  const cands = M.order.filter((it) => it.p.id !== M.home && !it.p.tpl).sort((a, b) => b.sub - a.sub)
  for (const loose of [false, true]) {
    for (const it of cands) {
      if (need <= 0) break
      if (moved.has(it.p.id) || ups.has(it.p.id) || under(it)) continue
      if (!loose && it.kids.length && it.sub > need * 2) continue
      moved.add(it.p.id)
      need -= it.sub
      for (let q = it.up; q; q = q.up) ups.add(q.p.id)
    }
  }
  return moved
}
/** 새 문서마다 파일 이름(확장자 없이): 옮긴 맨 위 페이지의 제목(데이터베이스의 행이면 그 데이터베이스). 여럿이면 '… 외 n', 같은 이름은 (2) … */
function splitNames(M, parts, eff) {
  const topOf = (it) => { while (it.up && eff.get(it.up.p.id)) it = it.up; return it.up && isObj(it.up.p.db) ? it.up : it }
  const count = new Map()
  return parts.map((pt) => {
    const tops = [...new Set(pt.tops.map(topOf))]
    const t = fileSafe(str(tops[0].p.title).trim() || tt('제목 없음')).slice(0, 80)
    const base = tops.length > 1 ? tt('{title} 외 {n}', { title: t, n: tops.length - 1 }) : t
    const n = (count.get(base) || 0) + 1
    count.set(base, n)
    return n === 1 ? base : `${base} (${n})`
  })
}

// ---- 고르기 ----
/** 나눌 것을 고르는 창. o: { mode: 'edit' | 'import', room(이 문서에 남길 수 있는 크기), fixed, target(알맞게 고를 때 남길 크기), size(지금 크기) }
 *  → { eff, parts, stay } | null */
function splitPick(M, o) {
  let moved = splitAuto(M, o)
  const open = new Set(M.roots.length <= 3 ? M.roots.filter((r) => r.kids.length) : [])
  const vis = (it) => !it.p.tpl // 행 템플릿은 데이터베이스와 함께 간다
  const list = h('div', { class: 'ni-list oi-list sp-list', role: 'tree' }), sum = h('div', { class: 'sp-sum' })
  const boxes = new Map()
  let goBtn = null, state = null
  const below = (it) => { const out = []; const walk = (x) => { for (const c of x.kids) { out.push(c); walk(c) } }; walk(it); return out }
  const paint = (focus) => {
    const eff = splitEff(M, moved), some = new Map()
    for (let i = M.order.length - 1; i >= 0; i--) { const it = M.order[i]; some.set(it.p.id, it.kids.some((k) => moved.has(k.p.id) || some.get(k.p.id))) }
    const top = list.scrollTop
    list.textContent = ''
    boxes.clear()
    const walk = (it) => {
      const on = eff.get(it.p.id), box = h('input', { type: 'checkbox' })
      boxes.set(it, box)
      box.checked = on
      box.disabled = !!it.up && eff.get(it.up.p.id) // 부모를 옮기면 함께 간다
      box.indeterminate = !on && some.get(it.p.id)
      box.addEventListener('change', () => { if (box.checked) { moved.add(it.p.id); for (const d of below(it)) moved.delete(d.p.id) } else moved.delete(it.p.id); paint(it) })
      const kids = it.kids.filter(vis), shut = !open.has(it)
      const tw = kids.length ? h('button', { type: 'button', class: 'oi-tw', 'aria-label': shut ? tt('펼치기') : tt('접기'),
        onclick: (e) => { e.preventDefault(); e.stopPropagation(); if (shut) open.add(it); else open.delete(it); paint(it) } }, svgIcon(shut ? 'chevron-right' : 'chevron-down')) : h('span', { class: 'oi-tw' })
      list.append(h('label', { class: 'ni-item', role: 'treeitem', style: `--d:${it.depth}`, 'aria-expanded': kids.length ? String(!shut) : null }, tw, box,
        h('span', { class: 'ni-ic' }, iconNode(it.p.icon || defaultPageIcon(it.p))),
        h('span', { class: 'ni-name' }, it.p.title || tt('제목 없음')),
        h('span', { class: 'ni-kind' }, (it.p.db ? tt('행 {n}개', { n: kids.length }) + ' · ' : '') + fmtBytes(it.sub))))
      if (!shut) for (const k of kids) walk(k)
    }
    for (const r of M.roots) if (vis(r)) walk(r)
    list.scrollTop = top
    if (focus && boxes.has(focus)) boxes.get(focus).focus()
    const stay = splitStay(M, eff, o.fixed), parts = splitPack(M, eff)
    const over = stay > o.room, huge = parts.some((pt) => pt.size > DOC_LIMIT.max)
    state = { eff, parts, stay }
    sum.replaceChildren(...[ // replaceChildren은 null을 "null" 글자로 넣는다: 빈 것은 뺀다
      h('p', { class: over ? 'sp-bad' : null }, tt('이 문서에 남는 크기: {stay} / {room}', { stay: fmtBytes(stay), room: fmtBytes(o.room) }) + (over ? ' — ' + tt('더 옮겨야 합니다') : '')),
      h('p', null, parts.length ? tt('새 문서 {n}개로 옮깁니다: {sizes}', { n: parts.length, sizes: parts.map((pt) => fmtBytes(pt.size)).join(' · ') }) : tt('옮길 페이지를 고르세요.')),
      huge ? h('p', { class: 'sp-bad' }, tt('페이지 하나가 문서 하나에 담을 수 있는 크기보다 커서 나눌 수 없습니다. 그 페이지의 파일 일부를 지우거나 링크로 바꾸세요.')) : null].filter(Boolean))
    if (goBtn) goBtn.disabled = over || huge || (o.mode === 'edit' && !parts.length)
  }
  const fsa = typeof window.showDirectoryPicker === 'function'
  const body = h('div', { class: 'x-form cl-form ni-form sp-form' },
    h('p', { class: 'x-note' }, o.mode === 'import'
      ? tt('노션에서 읽은 것이 {size}로, 이 문서에 넣을 수 있는 크기(약 {room})보다 큽니다. 새 문서로 옮길 항목을 고르세요. 고르지 않은 것은 이 문서에 넣습니다.', { size: fmtBytes(o.size), room: fmtBytes(o.room) })
      : tt('이 문서는 {size}이고, 문서 하나에 담을 수 있는 크기는 약 {max}입니다. 새 문서로 옮길 페이지를 고르세요.', { size: fmtBytes(o.size), max: fmtBytes(DOC_LIMIT.max) })),
    h('div', { class: 'x-row sp-tools' }, h('span', { class: 'x-note' }, tt('고른 페이지는 하위 페이지 · 데이터베이스의 행까지 함께 옮깁니다')),
      h('button', { type: 'button', class: 'sp-auto', onclick: () => { moved = splitAuto(M, o); paint() } }, tt('알맞게 고르기'))),
    list, sum,
    h('p', { class: 'x-note' }, (fsa ? tt('고른 것은 폴더 하나에 새 HTML 파일로 저장합니다.') : tt('고른 것은 새 HTML 파일로 하나씩 내려받습니다.')) + ' '
      + tt('너무 크면 여러 파일로 나눕니다. 같은 폴더에 두면 나눈 문서끼리 링크로 이어지고, 이 문서에는 옮긴 페이지 자리에 그 파일로 가는 링크가 남습니다.')))
  paint()
  return modal({ title: o.mode === 'import' ? tt('나눠서 가져오기') : tt('문서 나누기'), body,
    actions: [{ label: o.mode === 'import' ? tt('중단') : tt('취소') }, { label: fsa ? tt('폴더를 골라 저장…') : tt('나눠서 내려받기…'), primary: true, run: () => state }],
    onOpen: ({ el }) => { const m = $('.modal', el); if (m) m.classList.add('cl-modal', 'ni-modal', 'oi-modal', 'sp-modal'); goBtn = $('.acts .primary', el); paint() } })
}

// ---- 저장 ----
/** 지금 문서의 파일 이름(나눈 문서에서 돌아오는 링크). 모르면 '' */
function splitHere() { return F.handle && !F.handle.cloud ? F.handle.name : !S.detached && /\.html?$/i.test(FILE_NAME) ? FILE_NAME : '' }
const splitHref = (file, id) => encodeURIComponent(file) + '#p/' + id
const splitFileOf = (href) => { try { return decodeURIComponent(href.split('#')[0]) } catch { return href } }
/** 자리 표시 페이지(같은 id). kind 'up': 새 문서에서 부모가 다른 문서에 있는 페이지의 부모(데이터베이스면 속성 · 보기를 둬 행이 보이게),
 *  'moved': 이 문서에서 옮긴 맨 위 페이지 자리. href: 본문이 있는 파일로 가는 링크 */
function splitStubPage(p, kind, href) {
  const q = { id: p.id, title: p.title, icon: p.icon || '', parent: p.parent || null, created: p.created || nowIso(), blocks: [] }
  if (kind === 'up' && p.db) q.db = p.db
  if (kind === 'up' && isObj(p.props)) q.props = p.props
  const text = kind === 'up' ? (p.db ? '' : tt('이 페이지의 본문은 다른 문서에 있습니다.')) : tt('이 페이지는 새 문서로 옮겼습니다.')
  if (text) q.blocks.push(normalizeBlock({ type: 'callout', icon: kind === 'up' ? '📄' : '📦', html: escapeHtml(text) + (href ? ` <a href="${escapeHtml(href)}">${escapeHtml(splitFileOf(href))} ↗</a>` : '') }, uid('b')))
  return q
}
/** offidiaSubset으로 고른 페이지만 남긴 문서(away: 다른 파일에 있는 페이지 → 링크). 먼저 데이터베이스 블록이 데이터베이스가 아닌 자리 표시를 가리키면 하위 페이지 줄로 */
function splitSubset(raw, ids, away, R) {
  const isDb = new Set(raw.pages.filter((p) => isObj(p.db)).map((p) => p.id)), has = new Set(raw.pages.map((p) => p.id))
  const src = (b, v) => (isObj(v) && v.db ? v.db : b.db)
  const fix = (b) => {
    if (b.type !== 'database' || !has.has(b.db) || isDb.has(b.db)) return b
    const views = Array.isArray(b.views) ? b.views.filter((v) => isDb.has(src(b, v))) : []
    if (views.length) return { ...b, db: src(b, views[0]), views }
    return { id: b.id, type: 'page', page: b.db, ...(b.indent ? { indent: b.indent } : {}) }
  }
  const pages = raw.pages.map((p) => (Array.isArray(p.blocks) && p.blocks.some((b) => fix(b) !== b) ? { ...p, blocks: p.blocks.map(fix) } : p))
  return offidiaSubset({ ...raw, pages }, ids, { emojis: true, away }, R)
}
/** 새 문서 하나: 그 페이지들 + 부모의 자리 표시. o: { doc(원본 — 이모지 · 구성원 · 아이콘), name, asset(keys) → { 키: 데이터 }, away } */
async function splitPartDoc(M, part, o) {
  const ids = new Set(part.ids), ups = new Set()
  for (const id of part.ids) for (let q = M.items.get(id).up; q && !ids.has(q.p.id); q = q.up) { ids.add(q.p.id); ups.add(q.p.id) }
  const keys = new Set()
  const pages = M.order.filter((it) => ids.has(it.p.id)).map((it) => {
    if (!ups.has(it.p.id)) { for (const k of it.keys) keys.add(k); return it.p }
    const q = splitStubPage(it.p, 'up', o.away(it.p.id))
    for (const k of splitKeys(q)) keys.add(k)
    return q
  })
  const emojis = Array.isArray(o.doc.emojis) && o.doc.emojis.length ? o.doc.emojis : null
  if (emojis) for (const k of splitKeys(emojis)) keys.add(k)
  const people = peopleOf(o.doc) // 구성원(사람 멘션 · 사람 속성 · 작성자): offidiaSubset이 이 문서가 가리키는 사람만 남긴다
  if (people.length) for (const k of splitKeys(people)) keys.add(k)
  const icon = typeof o.doc.icon === 'string' && !o.doc.icon.startsWith('asset:') ? o.doc.icon : DOC_ICON_DEFAULT
  const raw = { docId: uuid(), title: o.name, icon, home: part.ids[0], modified: nowIso(), ...(emojis ? { emojis } : {}), ...(people.length ? { people } : {}), pages, assets: await o.asset([...keys]) }
  return splitSubset(raw, ids, o.away, { skipped: [] })
}
/** 고른 대로 새 문서들을 쓴다. o: { doc, asset, from(이 문서의 파일 이름), prog(진행 창) } → { files, where(페이지 id → 파일), dir, sizes } | null(취소) */
async function splitWrite(M, plan, o) {
  const { parts, eff } = plan
  if (!parts.length) return { files: [], where: new Map(), dir: '', sizes: [] }
  const names = splitNames(M, parts, eff)
  let dir = null
  if (typeof window.showDirectoryPicker === 'function') {
    try { dir = await window.showDirectoryPicker({ id: PICKER_ID, mode: 'readwrite' }) } catch (err) { if (err && err.name === 'AbortError') return null; throw err }
    const taken = new Set()
    for (let i = 0; i < names.length; i++) { // 폴더에 이미 있는 파일은 덮어쓰지 않는다
      let n = names[i], k = 2
      while (taken.has(n.toLowerCase()) || (await dir.getFileHandle(n + '.html').then(() => true, () => false))) n = `${names[i]} ${k++}`
      taken.add(n.toLowerCase())
      names[i] = n
    }
  }
  const files = names.map((n) => n + '.html'), where = new Map()
  parts.forEach((pt, i) => { for (const id of pt.ids) where.set(id, files[i]) })
  for (let i = 0; i < parts.length; i++) {
    await o.prog.set(tt('새 문서 {i} / {n} 저장하는 중… · {name}', { i: i + 1, n: parts.length, name: files[i] }), Math.min(0.95, 0.05 + (0.9 * i) / parts.length))
    const away = (id) => { const f = where.get(id); return f ? (f === files[i] ? null : splitHref(f, id)) : o.from && M.items.has(id) ? splitHref(o.from, id) : null }
    const partDoc = await splitPartDoc(M, parts[i], { doc: o.doc, name: names[i], asset: o.asset, away })
    const html = await docOutData(docOut(pristineShell(), partDoc, plgUsedIn(partDoc))) // 큰 문서는 Blob. 플러그인은 그 부분이 쓰는 것만
    if (dir) {
      const fh = await dir.getFileHandle(files[i], { create: true }), w = await fh.createWritable()
      try { await w.write(html) } catch (err) { try { await w.abort() } catch { /* 무시 */ } throw err }
      await w.close()
    } else if (!(await splitDownload(html, files[i], i, parts.length))) return null
  }
  return { files, where, dir: dir ? dir.name : '', sizes: parts.map((pt) => pt.size) }
}
/** 폴더를 고를 수 없는 브라우저: 하나씩 내려받는다(내려받기마다 누르게 해 여러 파일 받기를 막지 않게) */
async function splitDownload(html, name, i, n) {
  const ok = await modal({ title: tt('새 문서 {i} / {n}', { i: i + 1, n }), body: tt('‘{name}’을(를) 내려받습니다. 나눈 문서끼리 링크로 이어지도록 같은 폴더에 두세요.', { name }),
    actions: [{ label: tt('취소') }, { label: tt('내려받기'), value: true, primary: true }] })
  if (!ok) return false
  const a = h('a', { href: URL.createObjectURL(new Blob([html], { type: 'text/html' })), download: name })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return true
}
/** 이 문서에 남길 것: 옮기지 않은 페이지 + 옮긴 맨 위 페이지 자리의 안내 페이지(같은 id — 그 페이지를 가리키던 링크 · 하위 페이지 줄이 그대로 이어진다).
 *  데이터베이스의 행 · 행 템플릿은 자리 표시 없이 뺀다. → { keep(id Set), stubs(id → 안내 페이지), away } */
function splitRest(M, plan, out) {
  const { eff } = plan, keep = new Set(), stubs = new Map()
  const away = (id) => (out.where.has(id) ? splitHref(out.where.get(id), id) : null)
  for (const it of M.order) {
    const id = it.p.id
    if (!eff.get(id)) { keep.add(id); continue }
    if (it.up && eff.get(it.up.p.id)) continue
    if (it.p.tpl || (it.up && isObj(it.up.p.db))) continue
    stubs.set(id, splitStubPage(it.p, 'moved', away(id)))
    keep.add(id)
  }
  return { keep, stubs, away }
}

// ---- 편집 중: 문서 메뉴 "문서 나누기…" · 가득 찼을 때 ----
async function splitFlow() {
  if (importBusy() || !needEdit()) return null
  endRun()
  const extra = [S.doc.trash || null, S.doc.templates || null, histForSave(S.doc), S.doc.emojis || null, S.doc.people || null] // 페이지 밖에서 이 문서에 남는 것
  const fixed = splitKeys(extra).reduce((n, k) => n + str(S.doc.assets[k]).length, 0) + JSON.stringify(extra).length
  const M = splitModel(S.doc, (k) => str(S.doc.assets[k]).length)
  const size = splitStay(M, new Map(), fixed)
  const plan = await splitPick(M, { mode: 'edit', room: DOC_LIMIT.max, fixed, target: DOC_LIMIT.max * 0.7, size })
  if (!plan) return null
  const prog = importProgress(tt('문서를 나누는 중'))
  let out
  try {
    out = await splitWrite(M, plan, { doc: S.doc, from: splitHere(), prog, asset: async (keys) => Object.fromEntries(keys.filter((k) => S.doc.assets[k]).map((k) => [k, S.doc.assets[k]])) })
  } catch (err) {
    prog.close()
    console.error(err)
    toast(tt('나눈 문서를 저장하지 못했습니다: {error}', { error: err && err.message ? err.message : err }), 8000)
    return null
  }
  if (!out) { prog.close(); toast(tt('문서 나누기를 취소했습니다. 문서는 바뀌지 않았습니다')); return null }
  await prog.set(tt('이 문서에서 옮긴 페이지를 빼는 중…'), 0.97)
  const { keep, stubs, away } = splitRest(M, plan, out)
  commit(() => {
    const sub = splitSubset({ ...S.doc, assets: {}, pages: S.doc.pages.map((p) => stubs.get(p.id) || p) }, keep, away, { skipped: [] })
    S.doc.pages = sub.pages
    if (!S.doc.pages.some((p) => p.id === S.doc.home)) S.doc.home = S.doc.pages[0].id
  }, { render: false })
  dbCacheClear()
  prog.close()
  go(pageById(S.pageId) ? S.pageId : S.doc.home, { replace: true })
  const after = splitStay(splitModel(S.doc, (k) => str(S.doc.assets[k]).length), new Map(), fixed)
  await modal({ title: tt('문서를 나눴습니다'), body: h('div', null,
    h('p', null, out.dir ? tt('새 문서 {n}개를 ‘{dir}’ 폴더에 저장했습니다.', { n: out.files.length, dir: out.dir }) : tt('새 문서 {n}개를 내려받았습니다.', { n: out.files.length })),
    h('ul', null, out.files.map((f, i) => h('li', null, `${f} · ${fmtBytes(out.sizes[i])}`))),
    h('p', null, tt('이 문서는 {before}에서 {after}가 됐습니다. 옮긴 페이지 자리에는 그 파일로 가는 링크를 남겼습니다.', { before: fmtBytes(size), after: fmtBytes(after) })),
    h('p', { class: 'x-note' }, tt('실행 취소(Ctrl+Z)로 이 문서의 변경은 되돌릴 수 있습니다. 저장한 파일은 그대로 남습니다.'))) })
  return { files: out.files, dir: out.dir }
}
