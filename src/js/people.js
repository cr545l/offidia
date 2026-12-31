// ---- 구성원(사람) ---------------------------------------------------------------
// 문서의 구성원 목록: S.doc.people = [{ id: 'u…', name, avatar?, email?, notion? }] (없으면 필드도 없다 — 예전 문서와 호환).
//   · 다른 앱에서 가져온 사람(작성자 · 멘션 · 사람 속성 · 댓글 작성자)이 모두 이 목록을 id로 가리킨다. 이름이 바뀌어도 가리키는 곳은 그대로다.
//   · avatar: 'asset:키' | https 주소 | 없음(이름 첫 글자). notion: 노션 사용자 id(다시 가져올 때 같은 사람으로 잇는다).
//   · 목록은 바꿀 때마다 새 배열로 바꾼다(실행 취소 스냅샷이 참조를 담는다 — extraSnap).
// 가리키는 곳
//   · 글 안 멘션: <span data-person="u…">@이름</span>. 그릴 때 지금 이름으로 바꿔 보여 준다(decoratePeople).
//   · 페이지: by(만든 사람), editor { id, at }(마지막으로 고친 사람). editor는 at이 페이지의 고친 시각과 같을 때만 유효하다 —
//     이 앱에서 고치면 고친 시각이 바뀌어 저절로 빠진다(누가 고쳤는지 이 앱은 모른다).
//   · 데이터베이스: 사람 속성(person — 값은 구성원 id 배열), 만든 사람(created_by) · 최종 편집자(last_edited_by)는 위의 페이지 필드를 읽는다.
//   · 댓글: items[].by
const PERSON_TYPES = new Set(['person', 'created_by', 'last_edited_by'])
const PERSON_ID = /^[\w~.-]{1,80}$/
const peopleOf = (doc = S.doc) => (doc && Array.isArray(doc.people) ? doc.people : [])
let PIDX = { src: null, map: new Map(), nameless: new Map() }
function personById(id) {
  const list = peopleOf()
  if (PIDX.src !== list) PIDX = { src: list, map: new Map(list.map((p) => [p.id, p])), nameless: new Map(list.filter((p) => !p.name).map((p, i) => [p.id, i + 1])) }
  return (typeof id === 'string' && PIDX.map.get(id)) || null
}
/** 보이는 이름. 이름을 모르는 사람(노션의 손님 · 작업 공간을 나간 사람 — 노션 API가 이름을 감춘다)은 "이름 없는 사용자 N":
 *  구성원 목록에서 이름 없는 사람 중 N번째라 서로 구분된다. 이름은 문서 메뉴 › 구성원…에서 채운다(openPeopleDialog) */
function personLabel(p) {
  if (p.name) return p.name
  personById(p.id) // PIDX를 지금 목록에 맞춘다
  return tt('이름 없는 사용자 {n}', { n: PIDX.nameless.get(p.id) || 1 })
}
/** 신뢰하지 않는 문서의 구성원 목록 → 정리(이름 · 얼굴 · 이메일 · 노션 id만 검사, 모르는 필드는 보존) */
function normalizePeople(doc) {
  if (!('people' in doc)) return
  const seen = new Set(), out = []
  for (const p of Array.isArray(doc.people) ? doc.people : []) {
    if (!isObj(p) || !PERSON_ID.test(str(p.id)) || seen.has(p.id)) continue
    seen.add(p.id)
    const o = { ...p, id: p.id, name: str(p.name).trim().slice(0, 200) }
    const av = safeSrc(p.avatar)
    if (av && /^(asset:|https:|data:image\/)/i.test(av)) o.avatar = av; else delete o.avatar
    if (str(p.email)) o.email = str(p.email).slice(0, 200); else delete o.email
    if (str(p.notion)) o.notion = str(p.notion); else delete o.notion
    out.push(o)
  }
  if (out.length) doc.people = out; else delete doc.people
}
/** 구성원을 더하거나 고친다(새 배열 · 새 객체로). list: [{ id, … }] — 같은 id는 덮어쓴다 */
function putPeople(list) {
  if (!list.length) return
  const byId = new Map(peopleOf().map((p) => [p.id, p]))
  for (const p of list) byId.set(p.id, { ...(byId.get(p.id) || {}), ...p })
  S.doc.people = [...byId.values()]
}
const personName = (id) => { const p = personById(id); return p ? personLabel(p) : tt('알 수 없는 사용자') }
const personColor = (id) => COLOR_NAMES[cyrb53(str(id)) % COLOR_NAMES.length]
const personInitial = (name) => (Array.from(str(name).trim())[0] || '?').toUpperCase()
/** 이름으로 찾기(대소문자 무시). create면 없을 때 새 구성원을 만든다 */
function personByName(name, create = false) {
  name = str(name).trim().replace(/^@/, '')
  if (!name) return null
  const low = name.toLowerCase()
  const hit = peopleOf().find((p) => p.name.toLowerCase() === low)
  if (hit || !create) return hit || null
  const p = { id: uid('u'), name }
  putPeople([p])
  return p
}
/** 데이터베이스 코드가 옵션처럼 다루게 하는 모양 { id, name, color } */
function personOpt(id) { const p = personById(id); return p ? { id: p.id, name: personLabel(p), color: personColor(p.id), person: true } : null }
/** 속성의 고를 수 있는 값: 사람 속성은 문서의 구성원, 나머지는 옵션 */
const propOpts = (p) => (p && PERSON_TYPES.has(p.type) ? peopleOf().map((x) => personOpt(x.id)) : (p && p.options) || [])
/** 페이지를 만든 사람 · 마지막으로 고친 사람(유효할 때만)의 구성원 id. 없으면 '' */
const pageCreator = (p) => (p && typeof p.by === 'string' && PERSON_ID.test(p.by) ? p.by : '')
function pageEditor(p) {
  const e = p && isObj(p.editor) ? p.editor : null
  return e && typeof e.id === 'string' && PERSON_ID.test(e.id) && e.at && e.at === (p.updated || p.created) ? e.id : ''
}
/** 얼굴(동그라미): 그림이 있으면 그림, 없으면 이름 첫 글자 */
function personFace(id, cls = '') {
  const p = personById(id), name = p ? p.name : '', src = p && p.avatar ? safeSrc(resolveSrc(p.avatar)) : ''
  const el = h('span', { class: 'pf' + (cls ? ' ' + cls : '') + (src ? ' img' : ''), 'aria-hidden': 'true', dataset: { c: personColor(id) } }, src ? '' : personInitial(name || '?'))
  if (src) el.style.backgroundImage = `url("${src.replace(/["\\\s]/g, (c) => encodeURIComponent(c))}")`
  return el
}
/** 얼굴 + 이름 */
function personChip(id, cls = '') {
  const p = personById(id)
  return h('span', { class: 'person' + (p ? '' : ' missing') + (cls ? ' ' + cls : ''), title: p && p.email ? `${personName(id)} <${p.email}>` : personName(id), dataset: { person: id } },
    personFace(id), h('span', { class: 'pn' }, personName(id)))
}

// ---- 글 안 멘션 ----
/** 정화: 믿을 수 없는 <span data-person> → 깨끗한 멘션(속성은 id만, 글자는 "@이름"). id가 아니면 null */
function cleanPersonChip(src) {
  const id = str(src.getAttribute('data-person'))
  if (!PERSON_ID.test(id)) return null
  const el = INERT.createElement('span')
  el.setAttribute('data-person', id)
  const t = str(src.textContent).trim()
  el.textContent = t ? (t.startsWith('@') ? t : '@' + t) : '@'
  return el
}
/** 멘션을 지금 이름으로 꾸민다. 편집 모드에서는 한 덩어리 */
function decoratePeople(root, edit = S.mode === 'edit') {
  for (const s of root.querySelectorAll('span[data-person]')) {
    const id = s.getAttribute('data-person'), p = personById(id)
    const label = '@' + (p ? personLabel(p) : s.textContent.replace(/^@/, '') || tt('알 수 없는 사용자'))
    if (s.textContent !== label) s.textContent = label
    s.classList.add('pmention')
    s.classList.toggle('missing', !p)
    s.title = p ? (p.email ? `${personLabel(p)} <${p.email}>` : personLabel(p)) : tt('이 문서에 없는 사용자')
    if (edit && s.contentEditable !== 'false') s.contentEditable = 'false'
  }
}
/** "@" 메뉴의 사람 항목 */
function personLinkItems(q, ctx) {
  const list = peopleOf()
  if (!list.length) return []
  const ql = q.trim().toLowerCase().replace(/^@/, '')
  const score = (p) => { const t = (p.name || '').toLowerCase(); return !ql ? 0 : t === ql ? 3 : t.startsWith(ql) ? 2 : t.includes(ql) || str(p.email).toLowerCase().startsWith(ql) ? 1 : -1 }
  const found = list.map((p) => [p, score(p)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1] || cmpText(a[0].name, b[0].name)).slice(0, ql ? 6 : 4)
  if (!found.length) return []
  return [{ section: tt('사람') }, ...found.map(([p]) => ({ person: p.id, label: personLabel(p), icon: personFace(p.id), hint: p.email || null, action: () => pickPerson(ctx, p.id) }))]
}
function pickPerson(ctx, id) {
  const el = ctx.el
  if (!editTargetOk(ctx.id) || !document.contains(el)) return
  const end = Math.max(caretOffset(el), ctx.start + ctx.len)
  domEdit(el, () => {
    const r = rangeOf(el, ctx.start, end)
    r.deleteContents()
    const s = document.createElement('span')
    s.setAttribute('data-person', id)
    s.textContent = '@' + personName(id)
    const sp = document.createTextNode(' ')
    r.insertNode(sp)
    r.insertNode(s)
    decoratePeople(el)
    const c = document.createRange()
    c.setStart(sp, 1)
    c.collapse(true)
    getSelection().removeAllRanges()
    getSelection().addRange(c)
  })
}

// ---- 사람 속성 고르기 ----
function openPersonPop(dbId, rowId, propId, anchor) {
  let q = '', active = 0, items = []
  const ctx = () => { const dbp = dbPageOf(dbId), row = pageById(rowId), p = dbp && propById(dbp, propId); return dbp && row && p ? { dbp, row, p } : null }
  const cur = () => { const x = ctx(), v = x ? propVal(x.row, x.p) : null; return Array.isArray(v) ? v.filter((id) => typeof id === 'string') : [] }
  const pick = (it) => {
    if (!it || !ctx()) return
    dbCommit(() => {
      const y = ctx()
      const id = it.create ? personByName(it.create, true).id : it.id
      const now = cur()
      setPropVal(y.row, y.p, now.includes(id) ? now.filter((k) => k !== id) : [...now, id])
    })
    q = ''; active = 0
    rebuildPop()
  }
  openPop(anchor, () => {
    if (!ctx()) return null
    const ids = cur()
    const input = h('input', { type: 'text', class: 'oq', placeholder: tt('사람 검색 또는 추가'), value: q })
    const curBox = h('div', { class: 'cur' }, ids.map((id) => h('span', { class: 'pill person-pill' }, personFace(id), ' ', personName(id),
      h('b', { class: 'x', title: tt('빼기'), onmousedown: (e) => e.preventDefault(), onclick: () => pick({ id }) }, svgIcon('x')))))
    const list = h('div', { class: 'olist' })
    const paint = () => { // 입력칸은 그대로 두고 목록만 다시 그린다(한글 조합이 끊기지 않게)
      const ql = q.trim().toLowerCase()
      items = peopleOf().filter((p) => !ql || p.name.toLowerCase().includes(ql) || str(p.email).toLowerCase().includes(ql)).sort((a, b) => cmpText(a.name, b.name)).map((p) => ({ id: p.id }))
      if (q.trim() && !peopleOf().some((p) => p.name.toLowerCase() === ql)) items.push({ create: q.trim() })
      if (active >= items.length) active = Math.max(0, items.length - 1)
      list.replaceChildren(...items.map((it, i) => h('div', { class: 'oi' + (i === active ? ' active' : ''), onmousedown: (e) => e.preventDefault(), onclick: () => pick(it), onmousemove: () => { if (active !== i) { active = i; for (const [k, el] of Array.from(list.children).entries()) el.classList.toggle('active', k === i) } } },
        it.id ? [personChip(it.id), ids.includes(it.id) ? h('span', { class: 'ck' }, svgIcon('check')) : null]
          : [h('span', { class: 'faint' }, tt('추가') + ' '), h('span', { class: 'person' }, h('span', { class: 'pf', dataset: { c: 'gray' } }, personInitial(it.create)), h('span', { class: 'pn' }, it.create))])))
      if (!items.length) list.append(h('div', { class: 'faint pad' }, tt('이름을 입력해 사람을 추가하세요')))
    }
    paint()
    input.addEventListener('input', () => { q = input.value; active = 0; paint() })
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (items.length) { active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; paint() } }
      else if (e.key === 'Enter') { e.preventDefault(); pick(items[active]) }
      else if (e.key === 'Backspace' && !input.value && ids.length) { e.preventDefault(); pick({ id: ids[ids.length - 1] }) }
    })
    return h('div', { class: 'opop ppop' }, curBox, input, h('div', { class: 'sec' }, tt('사람을 고르거나 추가하세요 (여러 명)')), list)
  }, { focus: '.oq', cls: 'wide', sheet: true })
}

// ---- 다른 문서와 합치기 ----
/** 페이지들이 가리키는 구성원만(다른 문서에서 일부를 가져올 때) */
function peopleUsed(list, pages) {
  if (!list.length) return []
  const s = JSON.stringify(pages)
  return list.filter((p) => s.includes('"' + p.id + '"') || s.includes('\\"' + p.id + '\\"'))
}
/** 들어오는 구성원을 이 문서의 구성원에 합친다 → Map(들어온 id → 이 문서의 id)(바뀌는 것만).
 *  같은 사람: 노션 id가 같거나, id와 이름이 같다. 비어 있는 이름 · 얼굴 · 이메일은 들어온 것으로 채운다 */
function mergePeople(list) {
  const umap = new Map(), put = []
  const byId = new Map(peopleOf().map((p) => [p.id, p])), byNotion = new Map()
  for (const p of byId.values()) if (p.notion) byNotion.set(p.notion, p)
  for (const p of list) {
    if (!isObj(p) || !PERSON_ID.test(str(p.id))) continue
    const same = byId.get(p.id), hit = (p.notion && byNotion.get(p.notion)) || (same && same.name === p.name ? same : null)
    if (hit) {
      if (hit.id !== p.id) umap.set(p.id, hit.id)
      const fill = {}
      for (const k of ['name', 'avatar', 'email']) if (!hit[k] && p[k]) fill[k] = p[k]
      if (Object.keys(fill).length) { const q = { ...hit, ...fill }; put.push(q); byId.set(q.id, q) }
      continue
    }
    let id = p.id
    if (byId.has(id)) { id = uid('u'); umap.set(p.id, id) }
    const q = { ...p, id }
    put.push(q)
    byId.set(id, q)
    if (q.notion) byNotion.set(q.notion, q)
  }
  putPeople(put)
  return umap
}
/** 글 안 사람 멘션의 id를 바꾼다 */
function remapPersonHtml(html, umap) {
  if (!umap.size || !str(html).includes('data-person')) return html
  const d = INERT.createElement('div')
  d.innerHTML = html
  for (const s of d.querySelectorAll('span[data-person]')) { const id = umap.get(s.getAttribute('data-person')); if (id) s.setAttribute('data-person', id) }
  return d.innerHTML
}
/** 페이지 하나의 구성원 참조(만든 사람 · 고친 사람 · 사람 속성 값 · 댓글 쓴 사람)를 바꾼다. personProps: 이 페이지(행)의 사람 속성 id들 */
function remapPersonRefs(q, umap, personProps) {
  if (!umap.size) return q
  const m = (id) => umap.get(id) || id
  if (typeof q.by === 'string') q.by = m(q.by)
  if (isObj(q.editor) && typeof q.editor.id === 'string') q.editor = { ...q.editor, id: m(q.editor.id) }
  if (isObj(q.props) && personProps && personProps.length) { q.props = { ...q.props }; for (const pid of personProps) if (Array.isArray(q.props[pid])) q.props[pid] = q.props[pid].map(m) }
  if (Array.isArray(q.comments)) q.comments = q.comments.map((t) => (isObj(t) && Array.isArray(t.items) && t.items.some((c) => isObj(c) && umap.has(c.by)) ? { ...t, items: t.items.map((c) => (isObj(c) && umap.has(c.by) ? { ...c, by: m(c.by) } : c)) } : t))
  return q
}

// ---- 구성원 고치기(문서 메뉴 › 구성원…) ----
// 다른 앱에서 가져온 사람 중에는 이름을 모르는 사람이 있다: 노션 API는 손님 · 작업 공간을 나간 사람의 이름을 감춘다(사람 속성 · 작성자에는 id만,
// 멘션 글자는 "@Anonymous", GET /users/{id}는 404). 여기서 이름을 채운다. 노션 id가 같으면 다시 가져와도 같은 구성원으로 이어지고,
// 노션이 이름을 주지 않는 사람은 채운 이름이 남는다(notionPeople · mergePeople). 누구인지 알아보도록 그 사람이 만든 · 고친 페이지와
// 멘션 · 사람 속성 수, 최근 페이지 제목 몇 개를 함께 보인다.
/** 구성원마다 이 문서에서 가리키는 곳 → Map(id → { made, edited, mentions, props, recent: [[시각, 제목]] }) */
function personUses() {
  const out = new Map(), get = (id) => { if (!out.has(id)) out.set(id, { made: 0, edited: 0, mentions: 0, props: 0, recent: [] }); return out.get(id) }
  const personProps = new Map() // 데이터베이스 페이지 id → 사람 속성 id들
  for (const p of S.doc.pages) if (p.db && Array.isArray(p.db.props)) personProps.set(p.id, p.db.props.filter((x) => x.type === 'person').map((x) => x.id))
  for (const p of S.doc.pages) {
    const by = pageCreator(p), ed = pageEditor(p), at = p.updated || p.created || ''
    if (by) { const u = get(by); u.made++; u.recent.push([at, p.title]) }
    if (ed && ed !== by) { const u = get(ed); u.edited++; u.recent.push([at, p.title]) }
    for (const b of p.blocks || []) if (typeof b.html === 'string' && b.html.includes('data-person')) for (const m of b.html.matchAll(/data-person="([^"]+)"/g)) get(m[1]).mentions++
    for (const k of personProps.get(p.parent) || []) for (const id of Array.isArray(p.props && p.props[k]) ? p.props[k] : []) get(id).props++
  }
  return out
}
async function openPeopleDialog() {
  const list = peopleOf()
  if (!list.length) { toast(tt('이 문서에는 구성원이 없습니다')); return }
  const uses = personUses(), num = (n) => n.toLocaleString(UI_LOCALE)
  const rows = list.map((p) => {
    const u = uses.get(p.id) || { made: 0, edited: 0, mentions: 0, props: 0, recent: [] }
    const input = h('input', { type: 'text', class: 'pd-name', value: p.name || '', placeholder: personLabel(p), maxlength: 200, 'aria-label': tt('이름') })
    const facts = [u.made && tt('만든 페이지 {n}', { n: num(u.made) }), u.edited && tt('마지막으로 고친 페이지 {n}', { n: num(u.edited) }),
      u.mentions && tt('멘션 {n}', { n: num(u.mentions) }), u.props && tt('사람 속성 {n}', { n: num(u.props) })].filter(Boolean)
    const titles = [...new Set(u.recent.sort((a, b) => cmpText(b[0], a[0])).map((x) => str(x[1]).trim()).filter(Boolean))].slice(0, 3)
    return { p, input, el: h('div', { class: 'pd-row' + (p.name ? '' : ' nameless') }, personFace(p.id),
      h('div', { class: 'pd-main' }, input,
        h('div', { class: 'pd-facts' }, [facts.join(' · ') || tt('이 문서에서 가리키는 곳이 없습니다'), p.email ? ' · ' + p.email : ''].join('')),
        titles.length ? h('div', { class: 'pd-recent' }, tt('최근: {titles}', { titles: titles.map((t) => '“' + t + '”').join(', ') })) : null)) }
  })
  const nameless = list.filter((p) => !p.name).length
  const body = h('div', { class: 'pd' },
    h('p', { class: 'x-note' }, nameless ? tt('이름이 없는 구성원이 {n}명 있습니다. 노션은 게스트와 작업 공간을 나간 사람의 이름을 알려 주지 않습니다. 만든 페이지를 보고 이름을 채우세요. 노션에서 다시 가져와도 채운 이름은 남습니다.', { n: nameless })
      : tt('이름을 고칠 수 있습니다. 노션이 이름을 알려 주지 않는 사람은 노션에서 다시 가져와도 고친 이름이 남습니다.')),
    h('div', { class: 'pd-list' }, rows.map((r) => r.el)))
  const yes = await modal({ title: tt('구성원'), body, actions: [{ label: tt('취소') }, { label: tt('저장'), value: true, primary: true }],
    onOpen: ({ el }) => { const m = $('.modal', el); if (m) m.classList.add('pd-modal'); const first = el.querySelector('.pd-row.nameless .pd-name') || el.querySelector('.pd-name'); if (first) first.focus() } })
  if (!yes) return
  const put = []
  for (const r of rows) { const name = r.input.value.trim().slice(0, 200); if (name !== (r.p.name || '')) put.push({ ...r.p, name }) }
  if (!put.length) return
  endRun()
  checkpoint() // 실행 취소 한 번(구성원 목록은 extraSnap에 담긴다)
  putPeople(put)
  quietTouch() // 페이지의 고친 시각은 그대로(마지막으로 고친 사람 표시가 빠지지 않게 — pageEditor)
  renderAll()
  toast(tt('구성원 {n}명의 이름을 바꿨습니다', { n: put.length }))
}
