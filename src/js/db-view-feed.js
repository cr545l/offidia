// ---- 피드 보기 -------------------------------------------------------------------
// 행마다 카드 한 장을 위에서 아래로: 아이콘·제목, 값이 있는 속성, 그리고 행 본문(읽기 전용).
// 본문이 길면 아래를 흐리게 잘라 두고, 카드를 누르면 행을 연다(보기의 "페이지 열기" 설정을 따른다).
// 보기 필드(선택): view.feed = { body: false } — 본문을 숨긴다. 없으면 본문을 보인다.
// 본문은 renderRange로 그린 뒤 편집 표시(data-id·contenteditable)를 걷어 내고 inert로 막는다:
// 편집기·거터·블록 선택은 data-id가 있는 줄만 다루므로 피드 안의 줄은 지금 페이지의 블록으로 잡히지 않는다.
Object.assign(VIEW_TYPES, { feed: { label: tt('피드'), icon: 'newspaper' } })
const FEED_MAX_BLOCKS = 60
function feedView(dbp, view, rows, edit) {
  const body = h('div', { class: 'db-body db-feed' })
  const shown = visibleProps(dbp, view).filter((p) => p.type !== 'title')
  const showBody = !(isObj(view.feed) && view.feed.body === false)
  const mk = (r) => {
    const props = shown.filter((p) => !isEmptyVal(r, p))
    const card = h('div', { class: 'db-fcard', dataset: { row: r.id }, onclick: (e) => rowClick(e, r.id, e.currentTarget) },
      h('div', { class: 'fd-head' }, h('span', { class: 'fd-ic' }, pageIcon(r)),
        h('span', { class: 'fd-t' }, titleView(r) || h('span', { class: 'faint' }, tt('제목 없음')))),
      props.length ? h('div', { class: 'fd-props' }, props.map((p) => h('span', { class: 'fd-p t-' + p.type, title: p.name },
        h('span', { class: 'fd-pn' }, p.name), h('span', { class: 'fd-pv' }, renderValue(r, p, { view }))))) : null)
    const fb = showBody ? feedBody(r) : null
    if (fb) card.append(fb)
    if (edit) card.append(rowMoreBtn(r.id))
    return card
  }
  groupedBody(dbp, view, rows, edit, body, mk, {})
  if (!rows.length) body.append(h('div', { class: 'db-empty' }, tt('행이 없습니다')))
  if (edit) body.append(h('div', { class: 'db-add-row', onclick: () => addRow(dbp.id, view.id, { edit: true }) }, ico(tt('+ 새로 만들기'))))
  return body
}
/** 행 본문의 읽기 전용 그림(내용이 없으면 null). 안쪽 데이터베이스는 이름만 보인다(피드 안에 보기를 다시 그리지 않는다). */
function feedBody(r) {
  const blocks = Array.isArray(r.blocks) ? r.blocks : []
  if (!blocks.some((b) => b.type !== 'p' || htmlToText(b.html || '').trim())) return null
  const list = blocks.slice(0, FEED_MAX_BLOCKS).map((b) => {
    if (b.type !== 'database') return b
    const d = dbPageOf(b.db)
    return { id: b.id, type: 'p', indent: b.indent, html: escapeHtml('🗂 ' + ((d && d.title) || tt('데이터베이스'))) }
  })
  const box = h('div', { class: 'fd-body' })
  try { renderRange(box, list, 0, list.length, 0, false) } catch (err) { console.error(err); return null }
  for (const el of box.querySelectorAll('[data-id]')) { el.dataset.fid = el.dataset.id; delete el.dataset.id }
  for (const el of box.querySelectorAll('[contenteditable]')) el.removeAttribute('contenteditable')
  for (const el of box.querySelectorAll('[data-edit]')) el.removeAttribute('data-edit')
  box.inert = true
  const wrap = h('div', { class: 'fd-wrap' + (blocks.length > FEED_MAX_BLOCKS ? ' more' : '') }, box)
  onSized(wrap, () => { if (wrap.scrollHeight > wrap.clientHeight + 4) wrap.classList.add('more') })
  return wrap
}
Object.assign(VIEW_RENDER, { feed: feedView })
/** 보기 설정의 피드 줄: 본문 보이기 */
function feedSettingsRow(dbId, viewId) {
  const view = viewOf(dbId, viewId)
  const ck = h('input', { type: 'checkbox' })
  ck.checked = !(isObj(view.feed) && view.feed.body === false)
  ck.addEventListener('change', () => popCommit(() => {
    const v = viewOf(dbId, viewId)
    if (ck.checked) delete v.feed; else v.feed = { body: false }
  }))
  return h('label', { class: 'row ptog' }, ck, h('span', null, tt('페이지 본문 보이기')))
}
