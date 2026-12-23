// ---- 백링크 ----------------------------------------------------------------------
/** 이 페이지를 가리키는 다른 페이지: 제목 · 글 안의 링크·멘션, 페이지 링크 블록(부모가 가진 하위 페이지 블록은 빼고), 끼워 넣기(block-refs.js) */
function backlinksOf(id) {
  const target = pageById(id)
  if (!target) return []
  const needle = `href="#p/${id}"`
  const tplEd = tplEditIds() // 템플릿 편집용 페이지의 링크는 세지 않는다
  const hit = (s) => s.includes(needle) || s.includes(`href="#p/${id}/b/`)
  return S.doc.pages.filter((p) => p.id !== id && !tplEd.has(p.id) && (hit(richTitle(p)) || (p.blocks || []).some((b) =>
    (b.type === 'page' && b.page === id && target.parent !== p.id) || (b.type === REF_TYPE && b.page === id) ||
    blockHtmls(b).some(hit))))
}
// 접혀 있으면 제목 위 단추 줄의 "백링크 N개"(blToolButton) 하나뿐이고, 펼치면 그 단추가 제목 아래 목록의 머리로 내려간다.
// 두 단추는 같은 움직임 열쇠(bl-btn)라 펼치고 접을 때 서로의 자리로 미끄러진다(motion.js 자리 옮김).
const BL_OPEN = new Set()
let blTurn = null // 막 펼치거나 접은 { id, open }: 그 그리기에서 표시(›)가 돌고 목록이 차례로 떠오른다
function blToggle(p) {
  const list = moOn() ? ui.page.querySelector('.backlinks .bl-list') : null
  const rect = list ? list.getBoundingClientRect() : null
  const open = !BL_OPEN.has(p.id)
  if (open) BL_OPEN.add(p.id); else BL_OPEN.delete(p.id)
  blTurn = { id: p.id, open }
  try { renderPage() } finally { blTurn = null }
  if (!open && rect && rect.height) moGhost(list, rect) // 접으면 목록은 사본으로 흐려지며 사라진다
}
function blButton(p, n, { open = false, fixed = false, cls }) {
  const tw = fixed ? null : h('span', { class: 'bl-tw' }, svgIcon(open ? 'chevron-down' : 'chevron-right'))
  if (tw && blTurn && blTurn.id === p.id && moOn()) moAnim(tw, [{ rotate: open ? '-90deg' : '90deg' }, { rotate: '0deg' }], { duration: 320, easing: MO_EASE_OUT })
  return h('button', { class: cls, type: 'button', dataset: { mo: 'bl-btn' }, title: tt('이 페이지를 링크한 페이지'), onclick: fixed ? null : () => blToggle(p) },
    h('span', { class: 'bl-ic' }, svgIcon('arrow-down-left')), tt('백링크 {n}개', { n }), tw)
}
/** 제목 위 단추 줄의 "백링크 N개": 접혀 있을 때만 */
function blToolButton(p) {
  if (p.backlinks === 'off' || p.backlinks === 'open' || BL_OPEN.has(p.id)) return null
  const n = backlinksOf(p.id).length
  return n ? blButton(p, n, { cls: 'bl-tool' }) : null
}
/** 제목 아래 펼친 목록(펼쳐 두기로 정했거나 단추로 펼쳤을 때) */
function renderBacklinks(p) {
  if (p.backlinks === 'off') return null
  const fixed = p.backlinks === 'open'
  if (!fixed && !BL_OPEN.has(p.id)) return null
  const list = backlinksOf(p.id)
  if (!list.length) return null
  const fresh = !!blTurn && blTurn.id === p.id && blTurn.open
  return h('div', { class: 'backlinks open' + (fresh ? ' bl-in' : '') },
    blButton(p, list.length, { open: true, fixed, cls: 'bl-toggle' + (fixed ? ' fixed' : '') }),
    h('div', { class: 'bl-list', dataset: { mo: 'bl-list' } }, list.flatMap((q, i) => [h('a', { class: 'bl', href: '#p/' + q.id, style: `--i:${Math.min(i, 12)}` },
      h('span', { class: 'bl-i' }, pageIcon(q)), h('span', { class: 'bl-t' }, q.title || tt('제목 없음')),
      pathHint(q) ? h('small', null, pathHint(q)) : null), blSpots(q, p.id, i)])))
}
/** 그 페이지에서 이 페이지를 가리키는 블록의 글(옵시디언 백링크처럼 어디서 가리키는지) — max줄까지, 누르면 그 블록으로 */
function blSpots(q, id, i, max = 2) {
  const spots = refBacklinkSpots(q, id)
  if (!spots.length) return null
  return h('div', { class: 'bl-ctx', style: `--i:${Math.min(i, 12)}` }, spots.slice(0, max).map((b) => h('a', { href: '#p/' + q.id + '/b/' + b.id, title: tt('그 블록으로 이동') },
    b.type === REF_TYPE ? h('span', { class: 'bl-k' }, tt('끼워 넣음')) : null, blockLabel(b))),
  spots.length > max ? h('small', null, tt('외 {n}곳', { n: spots.length - max })) : null)
}
