// ---- 페이지 태그 -------------------------------------------------------------------------------
// 모델: 페이지 필드 tags = ['이름', …](선택 — 비면 저장하지 않는다). 데이터베이스와 그 행도 페이지라 태그를 가질 수 있다.
//  - 이름이 곧 태그다. 문서 단위 태그 목록은 따로 두지 않는다(문서의 태그 = 모든 페이지의 태그를 모은 것 — docTags).
//    그래서 페이지를 다른 문서로 옮기거나(골라 가져오기) 휴지통 · 템플릿 · 버전 기록에서 되살려도 태그가 그대로 따라간다.
//  - 이름 다듬기(tagClean): 앞의 # 떼기, 제어 문자 → 빈칸, 빈칸 접기, '/' 앞뒤 빈칸과 빈 마디 없애기, 60자까지.
//  - 같은 태그 = 대소문자만 다른 이름(tagKey). 한 페이지에서는 처음 것만 남기고 50개까지 둔다.
//    고르기 창에서 이미 있는 태그를 고르면 문서에서 처음 쓴 모양으로 붙는다(쓰다 보면 한 모양으로 모인다).
//  - 계층: '프로젝트/offidia'는 '프로젝트'로 찾을 때도 걸린다(tagWithin).
//  - 색: 이름으로 정한다(tagColor — 같은 태그는 어디서나 같은 색). 색을 고르는 일은 아직 없다.
// 화면: 제목 아래 태그 줄(renderPageTags — 태그가 있거나, 제목 위 "태그 추가"로 막 연 페이지), 고르기 창(openTagPop).
// 태그를 누르면 그 태그로 거른 검색(Ctrl+P, 검색어 "#태그")이 열린다 — search.js.
const TAG_MAX = 60, TAGS_PER_PAGE = 50
const TAG_COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'yellow', 'red', 'brown']
const TAG_UI = { open: null } // 태그가 아직 없는데 태그 줄을 열어 둔 페이지 id(화면 상태 — 문서에 넣지 않는다). 고르기 창이 닫힐 때 걷는다

/** 이름 하나를 다듬는다. 태그가 될 수 없으면 '' */
function tagClean(v) {
  let t = typeof v === 'number' && Number.isFinite(v) ? String(v) : str(v)
  t = t.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^#+\s*/, '')
  t = [...t].slice(0, TAG_MAX).join('')
  return t.split('/').map((x) => x.trim()).filter(Boolean).join('/')
}
const tagKey = (v) => tagClean(v).toLowerCase()
/** 이름 목록 → 다듬고 겹친 것(대소문자 무시)을 뺀 목록(50개까지) */
function tagList(list) {
  const seen = new Set(), out = []
  for (const x of Array.isArray(list) ? list : []) {
    const t = tagClean(x), k = t.toLowerCase()
    if (!t || seen.has(k)) continue
    seen.add(k)
    out.push(t)
    if (out.length >= TAGS_PER_PAGE) break
  }
  return out
}
/** 신뢰하지 않는 페이지 → tags 필드 정리(normalizeDoc · 휴지통 · 템플릿 · 버전 기록의 페이지) */
function normalizePageTags(page) {
  const out = tagList(page.tags)
  if (out.length) page.tags = out; else delete page.tags
}
const pageTags = (p) => (p && Array.isArray(p.tags) ? p.tags : [])
/** 페이지의 태그를 바꾼다(commit 안에서 부른다). */
function setPageTags(p, list) {
  const out = tagList(list)
  if (out.length) p.tags = out; else delete p.tags
}
/** tag가 anc이거나 그 아래 태그인가('a/b'는 'a' 안에 있다) */
function tagWithin(tag, anc) {
  const t = tagKey(tag), a = tagKey(anc)
  return !!a && (t === a || t.startsWith(a + '/'))
}
function tagColor(name) {
  let n = 0
  for (const ch of tagKey(name)) n = (n * 31 + ch.codePointAt(0)) >>> 0
  return TAG_COLORS[n % TAG_COLORS.length]
}
/** 검색어에 넣을 모양: #이름, 빈칸이 있으면 #"이름" */
const tagToken = (name) => (/[\s"]/.test(name) ? '#"' + name.replace(/"/g, '') + '"' : '#' + name)
/** 문서의 태그: 열쇠(소문자) → { name(문서 순서로 처음 본 모양), key, count(붙은 페이지 수) }. 행 템플릿 · 고치는 중인 템플릿은 세지 않는다. */
function docTags() {
  const out = new Map(), skip = tplEditIds()
  for (const p of S.doc.pages) {
    if (p.tpl || skip.has(p.id)) continue
    for (const t of pageTags(p)) {
      const k = t.toLowerCase(), e = out.get(k)
      if (e) e.count++; else out.set(k, { name: t, key: k, count: 1 })
    }
  }
  return out
}
/** 이름들을 이미 쓰는 모양으로 맞춘다(대소문자만 다른 새 모양을 만들지 않게): keep(대개 그 페이지의 태그)에 있으면 그 모양, 문서에 있으면 문서의 모양 */
function tagCanon(list, keep = []) {
  const own = new Map(tagList(keep).map((t) => [t.toLowerCase(), t])), known = docTags()
  return tagList(list).map((t) => { const k = t.toLowerCase(); return own.get(k) || (known.get(k) || { name: t }).name })
}
/** 고르기 창 · 검색 제안의 순서: 같음 > 앞부분 > 마디 · 낱말 시작 > 들어 있음. 같으면 얕은 태그(상위 먼저), 많이 쓴 것, 이름순. q가 비면 점수 없이 같은 차례로. */
function tagRank(list, q) {
  const k = tagKey(q), depth = (e) => e.key.split('/').length
  const score = (e) => (!k ? 0 : e.key === k ? 0 : e.key.startsWith(k) ? 1 : e.key.includes('/' + k) || e.key.includes(' ' + k) ? 2 : e.key.includes(k) ? 3 : -1)
  return list.map((e) => [score(e), e]).filter(([s]) => s >= 0)
    .sort((a, b) => a[0] - b[0] || depth(a[1]) - depth(b[1]) || b[1].count - a[1].count || cmpText(a[1].name, b[1].name)).map(([, e]) => e)
}

/** 태그 나무(오른쪽 사이드바의 태그 탭): 마디마다 { key, name(마디), path(전체 이름), count(그 태그나 아래 태그가 붙은 페이지 수), kids }.
 *  'a/b'만 쓰여도 'a' 마디가 선다. 이름순. docTags처럼 행 템플릿 · 고치는 중인 템플릿은 세지 않는다. */
function docTagTree() {
  const root = { kids: new Map() }, skip = tplEditIds()
  for (const p of S.doc.pages) {
    if (p.tpl || skip.has(p.id)) continue
    for (const t of pageTags(p)) {
      let at = root, path = '', key = ''
      for (const part of t.split('/')) {
        path += (path ? '/' : '') + part
        key = path.toLowerCase()
        if (!at.kids.has(key)) at.kids.set(key, { key, name: part, path, pages: new Set(), kids: new Map() })
        at = at.kids.get(key)
        path = at.path // 처음 본 모양으로
        at.pages.add(p.id)
      }
    }
  }
  const list = (n) => [...n.kids.values()].sort((a, b) => cmpText(a.name, b.name)).map((x) => ({ key: x.key, name: x.name, path: x.path, count: x.pages.size, kids: list(x) }))
  return list(root)
}
/** 태그 from(과 그 아래 태그)을 to로 바꾸면 어떻게 되는지: { map(이름 → 새 이름), pages(붙은 페이지), locked(그중 잠긴 것), merge(이미 있는 태그와 합쳐짐), long(60자를 넘는 이름) }.
 *  to가 비면 떼는 것이라 map의 값이 ''이다. 행 템플릿 · 페이지 템플릿의 태그도 함께 바꿔야 새로 만든 페이지에 옛 태그가 돌아오지 않는다. */
function tagMovePlan(from, to) {
  const depth = tagKey(from).split('/').length, known = docTags(), map = new Map(), target = tagClean(to)
  const out = { map, pages: [], locked: 0, merge: false, long: '' }
  const see = (p) => {
    let hit = false
    for (const t of pageTags(p)) {
      if (!tagWithin(t, from)) continue
      hit = true
      if (map.has(t)) continue
      const next = target ? [target, ...t.split('/').slice(depth)].join('/') : ''
      if ([...next].length > TAG_MAX) out.long = next
      const other = next && !tagWithin(next, from) ? known.get(next.toLowerCase()) : null
      if (other) out.merge = true
      map.set(t, other ? other.name : next)
    }
    return hit
  }
  const skip = tplEditIds()
  for (const p of S.doc.pages) if (see(p) && !p.tpl && !skip.has(p.id)) { out.pages.push(p); if (pageLocked(p)) out.locked++ }
  for (const t of templatesOf()) t.pages.forEach(see)
  return out
}
/** tagMovePlan대로 바꾼다(실행 취소 한 번). 페이지의 수정 시각은 움직이지 않는다: 내용은 그대로인데 최근 순서가 뒤집히지 않게 */
function tagMove(plan) {
  const next = (p) => pageTags(p).map((t) => (plan.map.has(t) ? plan.map.get(t) : t))
  const hit = (p) => pageTags(p).some((t) => plan.map.has(t))
  commit(() => {
    for (const p of S.doc.pages) if (hit(p)) setPageTags(p, next(p))
    if (templatesOf().some((t) => t.pages.some(hit))) { // 템플릿은 고치지 않고 새로 만들어 끼운다(실행 취소가 참조로 들고 있다)
      setExtra('templates', templatesOf().map((t) => (!t.pages.some(hit) ? t : { ...t, pages: t.pages.map((p) => { if (!hit(p)) return p; const c = { ...p }; setPageTags(c, next(p)); return c }) })))
    }
  }, { page: null })
}

// ---- 화면: 제목 아래 태그 줄 ----
function tagPill(name, extra = null) { return h('span', { class: 'pill ptag', dataset: { c: tagColor(name) } }, name, extra) }
/** renderPageBody가 제목 다음에 단다. 태그가 없으면(그리고 막 연 줄이 아니면) null */
function renderPageTags(p, edit) {
  const tags = pageTags(p)
  if (!tags.length && !(edit && TAG_UI.open === p.id)) return null
  const remove = (name) => commit(() => setPageTags(p, pageTags(p).filter((t) => t !== name)))
  return h('div', { class: 'page-tags', dataset: { mo: 'tags' } },
    h('span', { class: 'ptag-ic', title: tt('태그') }, svgIcon('tag')),
    tags.map((t) => h('button', { type: 'button', class: 'ptag-b', title: tt('이 태그가 붙은 페이지 찾기'), onclick: () => openSearch(tagToken(t) + ' ') },
      tagPill(t, edit ? h('b', { class: 'x', title: tt('빼기'), onclick: (e) => { e.stopPropagation(); remove(t) } }, svgIcon('x')) : null))),
    edit ? h('button', { type: 'button', class: 'ptag-add', title: tt('태그 추가'), onclick: (e) => openTagPop(p.id, e.currentTarget) }, withIcon('plus', tt('태그', null, 'add'))) : null)
}
/** 제목 위 "태그 추가": 태그 줄을 열고 고르기 창을 띄운다. 하나도 고르지 않고 닫으면 줄도 걷는다. */
function openTagRow(p) {
  TAG_UI.open = p.id
  renderPage()
  const btn = ui.page.querySelector(':scope > .page-head .page-tags .ptag-add')
  if (btn) openTagPop(p.id, btn)
}
function closeEmptyTagRow(pageId) {
  if (TAG_UI.open !== pageId) return
  TAG_UI.open = null
  const p = pageById(pageId), el = ui.page.querySelector(':scope > .page-head > .page-tags')
  if (!el || (p && pageTags(p).length) || S.pageId !== pageId) return
  const rect = moOn() ? el.getBoundingClientRect() : null
  moPageShift(ui.page, () => el.remove())
  if (rect && rect.height) moGhost(el, rect)
}
/** 태그 고르기 창: 붙은 태그(× 빼기), 입력칸(찾기 · 만들기), 아직 붙지 않은 문서의 태그 */
function openTagPop(pageId, anchor) {
  return openPickPop(anchor, {
    placeholder: tt('태그 찾기 또는 만들기'),
    onClose: () => closeEmptyTagRow(pageId),
    model: () => {
      const p = pageById(pageId)
      if (!p || pageLocked(p) || S.mode !== 'edit') return null
      const cur = pageTags(p), have = new Set(cur.map((t) => t.toLowerCase())), all = [...docTags().values()]
      return {
        multi: true, hint: tt('태그를 고르거나 만드세요'),
        cur: cur.map((t) => ({ name: t, color: tagColor(t), cls: 'pill ptag', item: { del: t } })),
        items: (q) => {
          const name = tagClean(q), k = name.toLowerCase()
          const out = tagRank(all.filter((e) => !have.has(e.key)), q).slice(0, 100)
            .map((e) => ({ item: { add: e.name }, row: [tagPill(e.name), h('span', { class: 'faint og' }, String(e.count))] }))
          if (name && !all.some((e) => e.key === k)) out.push({ item: { add: name }, row: [h('span', { class: 'faint' }, tt('만들기') + ' '), tagPill(name)] })
          return out
        },
        empty: (q) => (have.has(tagKey(q)) ? tt('이미 붙은 태그입니다') : cur.length >= TAGS_PER_PAGE ? tt('태그는 페이지마다 {n}개까지입니다', { n: TAGS_PER_PAGE }) : tt('태그 이름을 입력해 만드세요')),
      }
    },
    pick: (it) => {
      const p = pageById(pageId)
      if (!p || pageLocked(p)) return false
      const cur = pageTags(p)
      if (it.add && cur.length >= TAGS_PER_PAGE) { toast(tt('태그는 페이지마다 {n}개까지입니다', { n: TAGS_PER_PAGE })); return true }
      commit(() => setPageTags(p, it.del ? cur.filter((t) => t !== it.del) : [...cur, it.add]))
      return true
    },
  })
}
