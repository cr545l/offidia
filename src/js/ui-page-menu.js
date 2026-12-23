// ---- 이모지, 코드 언어, 페이지 메뉴 -----------------------------------------------
const LANGS = ['plain text', 'javascript', 'typescript', 'python', 'html', 'css', 'json', 'bash', 'powershell', 'sql',
  'java', 'kotlin', 'c', 'cpp', 'csharp', 'go', 'rust', 'swift', 'markdown', 'yaml']
LANGS.push('mermaid') // 다이어그램 미리보기 ('Mermaid 다이어그램' 구획)
function openLangMenu(id, anchor) {
  openMenu(anchor.getBoundingClientRect(), LANGS.map((l) => ({ label: l, action: () => {
    const b = blockById(id)
    lsSet(LAST_LANG_KEY, l === 'plain text' ? '' : l)
    if (b) commit(() => { b.lang = l === 'plain text' ? '' : l }, { focus: [id, 'end'] })
  } })), { keyboard: true })
}
function openPageMenu(id, anchor) {
  if (!pageById(id)) return
  if (S.mode !== 'edit') {
    openMenu(anchor.getBoundingClientRect(), pageMenuExtra(id, anchor), { keyboard: true })
    return
  }
  openMenu(anchor.getBoundingClientRect(), [
    { label: tt('하위 페이지 추가'), icon: '＋', action: () => addPage(id) },
    { label: tt('복제'), icon: '⧉', action: () => duplicatePage(id) },
    { label: tt('위로 이동'), icon: '↑', action: () => movePage(id, -1) },
    { label: tt('아래로 이동'), icon: '↓', action: () => movePage(id, 1) },
    ...pageMenuExtra(id, anchor),
    ...pageMenuTplX(id),
    S.doc.home !== id && { label: tt('시작 페이지로 지정'), icon: '🏠', action: () => commit(() => { S.doc.home = id }) },
    { label: tt('삭제'), icon: '🗑', danger: true, action: () => deletePage(id) },
  ].filter(Boolean), { keyboard: true })
}
// ---- 페이지 메뉴 보강: 이름 바꾸기, 옮기기, 즐겨찾기, 링크 복사, 새 탭에서 열기, 내보내기 ----------
const pageUrl = (id) => location.href.split('#')[0] + '#p/' + encodeURIComponent(id)
/** 지금 페이지를 새 창으로(탭이 아니라 창). 지금 창과 같은 크기로 조금 비껴 연다. */
function openPageWindow() {
  const at = (n) => Math.max(0, Math.round(n))
  window.open(pageUrl(S.pageId), '_blank', `noopener,popup,width=${at(innerWidth)},height=${at(innerHeight)},left=${at(screenX + 32)},top=${at(screenY + 32)}`)
}
/** 팝오버를 붙일 자리: 사이드바에 그 페이지의 줄이 보이면 그 줄, 아니면 메뉴를 연 자리. */
function pageAnchor(id, anchor) {
  const row = $$('.tnode', ui.sidebar).find((n) => n.dataset.id === id && n.contains(anchor instanceof Node ? anchor : null))
    || $$('.tnode', ui.tree).find((n) => n.dataset.id === id && n.getClientRects().length > 0) // 접거나 숨긴 페이지 구획의 줄은 자리가 없다
  return row || anchor
}
function pageMenuExtra(id, anchor) {
  const p = pageById(id)
  if (!p) return []
  const edit = S.mode === 'edit'
  return [
    edit && !pageLocked(p) && { label: tt('이름 바꾸기'), icon: '✎', action: () => openRenamePop(id, pageAnchor(id, anchor)) },
    edit && { label: tt('옮기기'), icon: '↪', hint: tt('다른 페이지 아래로'), action: () => openMovePop(id, pageAnchor(id, anchor)) },
    edit && { label: isFav(p) ? tt('즐겨찾기에서 제거') : tt('즐겨찾기에 추가'), icon: isFav(p) ? '★' : '☆', action: () => toggleFav(id) },
    { label: tt('링크 복사'), icon: '🔗', action: () => copyText(pageUrl(id), tt('페이지 링크를 복사했습니다')) },
    { label: tt('새 탭에서 열기'), icon: '↗', action: () => window.open(pageUrl(id), '_blank', 'noopener') },
    { label: tt('내보내기…'), icon: 'upload', hint: 'offidia · Markdown · PDF', action: () => openExportDialog(id) }, // 이 페이지(와 하위 페이지)를 파일로
  ].filter(Boolean)
}
/** 제자리 이름 바꾸기: 아이콘 버튼 + 제목 입력. Enter나 바깥 클릭으로 적용, Esc로 취소. */
function openRenamePop(id, anchor) {
  let draft = null, cancelled = false
  openPop(anchor, () => {
    const p = pageById(id)
    if (!p) return null
    const input = h('input', { type: 'text', class: 'rn-name', placeholder: tt('제목 없음'), spellcheck: 'false', 'aria-label': tt('페이지 제목') })
    input.value = draft == null ? p.title : draft
    input.addEventListener('input', () => { draft = input.value })
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'Enter') { e.preventDefault(); closePop() }
      else if (e.key === 'Escape') cancelled = true // 닫기는 팝오버가 한다
    })
    const setIcon = (em) => { commit(() => { const q = pageById(id); q.icon = em; q.updated = nowIso() }); rebuildPop() }
    return h('div', { class: 'rn' },
      h('button', { class: 'pb', type: 'button', title: tt('아이콘 바꾸기'), onclick: (e) => openEmojiPicker(e.currentTarget, setIcon) }, pageIcon(p)),
      input,
      p.icon ? h('button', { class: 'pb', type: 'button', title: tt('아이콘 제거'), onclick: () => setIcon('') }, svgIcon('x')) : null)
  }, { focus: '.rn-name', onClose: () => {
    const p = pageById(id)
    const title = draft == null ? null : draft.replace(/\n/g, ' ')
    if (cancelled || !p || title == null || title === p.title || S.mode !== 'edit') return
    commit(() => { p.title = title; p.updated = nowIso() })
  } })
  const el = pop && pop.el.querySelector('.rn-name')
  if (el) el.select()
}
/** 다른 부모 아래(끝)로, parentId가 null이면 최상위로 옮긴다. 자기 자신이나 하위 페이지 아래로는 안 된다. */
const movePageUnder = (id, parentId) => movePagesUnder([id], parentId) > 0
/** 여러 페이지를 차례대로 옮긴다(실행 취소 한 번). 이미 그 자리이거나 갈 수 없는 것은 건너뛰고, 옮긴 개수를 돌려준다 */
function movePagesUnder(ids, parentId) {
  const t = parentId ? pageById(parentId) : null
  if (parentId && !t) return 0
  const up = new Set(t ? [t.id, ...ancestors(t).map((a) => a.id)] : [])
  const list = ids.map(pageById).filter((p) => p && (p.parent || null) !== (parentId || null) && !up.has(p.id))
  if (!list.length) return 0
  commit(() => {
    const pages = S.doc.pages
    for (const p of list) {
      pages.splice(pages.indexOf(p), 1)
      p.parent = t ? t.id : null
      pages.push(p)
      p.updated = nowIso()
      const d = dbPageOf(p.parent)
      if (d) afterRowInsert(d, p) // 데이터베이스 안으로 옮겨 행이 됐다: ID 번호를 매긴다
    }
    if (t) { S.expanded.add(t.id); lsSet(expandKey(), [...S.expanded]) }
  })
  return list.length
}
/** what: 페이지 id, 또는 사이드바에서 고른 페이지 id들 */
function openMovePop(what, anchor) {
  const ids = [].concat(what)
  let list = [], active = 0
  openPop(anchor, () => {
    const ps = ids.map(pageById).filter(Boolean), p = ps[0]
    if (!p) return null
    const banned = new Set(ps.flatMap((q) => [q.id, ...pageDescendants(q.id).map((d) => d.id)]))
    const here = (id) => ps.every((q) => (q.parent || null) === id) // 모두 이미 그 아래에 있다
    const input = h('input', { type: 'text', class: 'pq', placeholder: tt('옮길 곳 검색…'), spellcheck: 'false', 'aria-label': tt('옮길 페이지') })
    const box = h('div', { class: 'mv-list' })
    const paint = () => [...box.children].forEach((el, i) => el.classList.toggle('active', i === active))
    const choose = (i) => {
      const it = list[i]
      if (!it) return
      closePop()
      const n = movePagesUnder(ids, it.id)
      if (!n) return
      if (ids.length > 1) toast(it.id ? tt('페이지 {n}개를 “{title}” 아래로 옮겼습니다', { n, title: it.title }) : tt('페이지 {n}개를 최상위로 옮겼습니다', { n }), 1800)
      else toast(it.id ? tt('“{title}” 아래로 옮겼습니다', { title: it.title }) : tt('최상위로 옮겼습니다'), 1800)
    }
    const fill = () => {
      const q = input.value.trim().toLowerCase()
      list = []
      const topWords = '최상위 top root top level' // i18n-ignore — 입력을 알아듣는 낱말
      if (!here(null) && (!q || topWords.includes(q))) list.push({ id: null, icon: '⤒', title: tt('최상위로'), path: '' })
      // 데이터베이스와 그 행은 사이드바 트리에 없으므로 옮길 곳에서 뺀다
      for (const t of S.doc.pages) {
        if (banned.has(t.id) || here(t.id) || t.db || isRowPage(t)) continue
        const title = t.title || tt('제목 없음')
        if (q && !title.toLowerCase().includes(q)) continue
        list.push({ id: t.id, icon: pageIcon(t), title, path: ancestors(t).map((a) => a.title || tt('제목 없음')).join(' / ') })
        if (list.length >= 60) break
      }
      active = 0
      box.replaceChildren(...list.map((it, i) => h('div', { class: 'oi', onmousedown: (e) => e.preventDefault(), onclick: () => choose(i), onmousemove: () => { if (active !== i) { active = i; paint() } } },
        h('span', null, it.icon), h('span', { class: 'mv-t' }, it.title), it.path ? h('small', null, it.path) : null)))
      if (!list.length) box.append(h('div', { class: 'pad', style: 'color:var(--faint)' }, tt('옮길 수 있는 페이지가 없습니다')))
      paint()
    }
    input.addEventListener('input', fill)
    input.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (!list.length) return
        active = (active + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length
        paint()
        box.children[active].scrollIntoView({ block: 'nearest' })
      } else if (e.key === 'Enter') { e.preventDefault(); choose(active) }
    })
    fill()
    return h('div', null, h('div', { class: 'sec' }, ps.length > 1 ? tt('페이지 {n}개 옮기기', { n: ps.length }) : tt('“{title}” 옮기기', { title: p.title || tt('제목 없음') })), input, box)
  }, { focus: '.pq' })
}
