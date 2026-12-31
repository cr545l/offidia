// ===================================================================
// C. 렌더링: 앱 셸, 사이드바 트리, 경로, 페이지, 블록 / 내비게이션
// ===================================================================
const ui = {}
const PH = { p: tt("'/'를 입력해 명령어 사용"), h1: tt('제목 1'), h2: tt('제목 2'), h3: tt('제목 3'), bullet: tt('목록'), number: tt('목록'),
  todo: tt('할 일'), toggle: tt('토글'), quote: tt('인용'), callout: tt('내용을 입력하세요') }
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v) } catch { return d } }
const lsSet = (k, v) => {
  let ok = true
  try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)) } catch { ok = false /* 용량 초과 등 */ }
  window.offidiaMobile?.rememberSetting(k, v)
  return ok
}

function buildShell() {
  ui.wsName = h('div', { class: 'ws-name', spellcheck: 'false', role: 'button', tabindex: '0', 'aria-haspopup': 'menu', 'aria-expanded': 'false' })
  ui.wsIcon = h('button', { class: 'ws-icon', type: 'button', onclick: (e) => pickDocIcon(e.currentTarget) })
  ui.tree = h('div', { class: 'tree' })
  // 구획(즐겨찾기 · 최근 · 페이지)은 한 스크롤 안에 사용자가 정한 차례로 선다(sidebar-sections.js renderSideSecs)
  ui.sideSec = { fav: sideSecBox('fav'), recent: sideSecBox('recent'), pages: sideSecBox('pages') }
  ui.sideScroll = h('div', { class: 'side-scroll' })
  ui.favBtn = h('button', { class: 'tb-btn fav-btn', onclick: () => toggleFav(S.pageId) }, svgIcon('star'))
  ui.remindBadge = h('span', { class: 'remind-count', hidden: true, 'aria-hidden': 'true' })
  ui.remindBtn = h('button', { class: 'tb-btn remind-btn', type: 'button', title: tt('수신함'), 'aria-haspopup': 'menu',
    onclick: (e) => openReminderList(e.currentTarget) }, svgIcon('inbox'), ui.remindBadge)
  ui.sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'side-header' }, ui.remindBtn,
      h('button', { class: 'tb-btn side-new', type: 'button', title: tt('신규'), 'aria-haspopup': 'menu',
        onclick: (e) => openSideNewMenu(e.currentTarget) }, svgIcon('square-pen'))),
    h('button', { class: 'side-btn', onclick: openSearch }, sideIcon('🔍'), tt('검색'), h('span', { style: 'margin-left:auto;font-size:12px;color:var(--faint)' }, shortcutLabel('Ctrl+P'))),
    h('button', { class: 'side-btn side-lib', onclick: () => openLibrary() }, h('span', { class: 'si' }, svgIcon('library')), tt('라이브러리')),
    h('button', { class: 'side-btn side-tasks', onclick: () => openTasks() }, h('span', { class: 'si' }, svgIcon('list-checks')), tt('할 일', null, '할 일 모음')),
    (ui.plgSide = h('div', { class: 'plg-side', hidden: true })), // 플러그인 패널 단추(plugins-ui.js)
    ui.sideScroll,
    h('div', { class: 'ws' }, ui.wsIcon,
      h('div', { class: 'ws-title', onclick: () => { if (!ui.wsName.isContentEditable) openDocumentMenu(ui.wsName) } }, ui.wsName, svgIcon('chevron-down', 'ws-caret')),
      h('div', { class: 'ws-actions' },
        h('button', { class: 'tb-btn ws-settings', type: 'button', title: tt('설정'), onclick: () => openSettings() }, svgIcon('settings')),
        h('button', { class: 'tb-btn', type: 'button', title: tt('휴지통'), onclick: openTrash }, svgIcon('trash-2')),
        h('button', { class: 'tb-btn', type: 'button', title: tt('가져오기'), onclick: openImportDialog }, svgIcon('download')))))
  ui.crumbs = h('nav', { class: 'crumbs' })
  ui.status = h('div', { class: 'status edit-only', onclick: onStatusClick })
  ui.modeBtn = h('button', { class: 'mode-btn', onclick: () => (S.mode === 'edit' ? exitEdit() : enterEdit()) })
  ui.discardBtn = h('button', { class: 'discard-btn', type: 'button', hidden: true, onclick: () => discardCarried() }, tt('버리기')) // 이어 온 문서일 때만(S.carried)
  ui.banner = h('div', { class: 'banner', hidden: true })
  ui.page = h('article', { class: 'page' })
  ui.gutter = h('div', { class: 'gutter', hidden: true },
    h('button', { class: 'g-add', tabindex: '-1', title: tt('클릭: 아래에 블록 추가\nAlt+클릭: 위에 추가'), onmousedown: (e) => e.preventDefault(), onclick: onGutterAdd }, svgIcon('plus')),
    h('div', { class: 'g-handle', title: tt('끌어서 옮기기\n클릭해서 메뉴 열기'), onpointerdown: onHandleDown }, svgIcon('grip-vertical')))
  ui.scroller = h('div', { class: 'scroller' }, ui.page, ui.gutter)
  ui.main = h('main', { class: 'main' },
    h('div', { class: 'topbar' },
      h('button', { class: 'tb-btn side-toggle', title: shortcutLabel(tt('사이드바 (Ctrl+\\)')), onclick: toggleSidebar }, svgIcon('panel-left')),
      ui.crumbs,
      (ui.updBadge = h('button', { class: 'upd-badge', type: 'button', hidden: true, onclick: () => openUpdateDialog() })), // 새 버전 알림(app-update.js)
      (ui.plgStatus = h('span', { class: 'plg-status', hidden: true })), // 플러그인 상태 항목(plugins-ui.js)
      ui.status, // 설정에 따라 두 가지를 하단 표시줄로 옮긴다(status-bar.js)
      (ui.shareBtn = h('button', { class: 'share-btn', type: 'button', 'aria-haspopup': 'dialog', onclick: (e) => openShare(e.currentTarget) })), // 공유(share.js)
      (ui.plgBar = h('span', { class: 'plg-bar', hidden: true })), // 플러그인 명령 단추(plugins-ui.js)
      ui.favBtn,
      h('button', { class: 'tb-btn', title: tt('더 보기'), onclick: (e) => openMoreMenu(e.currentTarget) }, svgIcon('ellipsis')),
      ui.discardBtn,
      ui.modeBtn,
      (ui.rsBtn = h('button', { class: 'tb-btn rs-toggle', type: 'button', title: shortcutLabel(tt('오른쪽 사이드바 (Ctrl+Alt+B)')), 'aria-label': tt('오른쪽 사이드바'), 'aria-expanded': 'false', onclick: () => rsToggle() }, svgIcon('panel-right')))),
    ui.banner, ui.scroller)
  statusBarPlace()
  shareBtnPaint()
  applyViewerZoom()
  $('#app').append(ui.sidebar, ui.main)
  ui.banner.after((ui.remindBanner = h('div', { class: 'banner remind-banner', hidden: true })))
  if (lsGet('offidia:side-hidden', false)) document.body.classList.add('side-hidden')
  sideNarrowInit()
  sideRzInit()
  sidePeekInit()
  rsInit()

  ui.wsName.addEventListener('input', () => { beginRun('ws'); S.doc.title = ui.wsName.textContent.replace(/\n/g, ' '); noteInput('ws'); updateDocTitle() })
  ui.wsName.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented) return
    if (ui.wsName.isContentEditable) {
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); ui.wsName.blur() }
    } else if ((e.key === 'Enter' || e.key === ' ') && ui.wsName.getAttribute('aria-expanded') !== 'true') {
      e.preventDefault(); openDocumentMenu(ui.wsName)
    }
  })
  ui.wsName.addEventListener('blur', () => { if (ui.wsName.isContentEditable) endDocRename() })
}
function openSideNewMenu(anchor) {
  const create = async (action) => {
    if (S.mode !== 'edit') await enterEdit()
    if (S.mode !== 'edit') return
    if (sideNarrow()) setSideHidden(true)
    action()
  }
  openMenu(anchor.getBoundingClientRect(), [
    { label: tt('새 페이지'), icon: 'file-text', hint: shortcutLabel('Ctrl+Alt+N'), action: () => create(() => addPage(null)) },
    { label: tt('새 채팅'), icon: 'message-square', action: () => { if (sideNarrow()) setSideHidden(true); aiChatOpen(); aiStartChat() } },
    { label: tt('새 데이터베이스'), icon: 'table', action: () => create(openNewDbDialog) }, // 빈 DB · 기존 데이터 소스 · 템플릿(db-new-dialog.js)
    ...plgNewPageItems(create), // 플러그인 페이지 종류(plugins-ui.js)
  ], { keyboard: true, cls: 'side-new-menu' })
}
async function beginDocRename() {
  if (S.mode !== 'edit') await enterEdit()
  if (S.mode !== 'edit') return
  setSideHidden(false)
  const name = ui.wsName
  name.textContent = S.doc.title
  name.contentEditable = 'plaintext-only'
  name.removeAttribute('role')
  name.removeAttribute('aria-haspopup')
  name.removeAttribute('aria-expanded')
  name.focus()
  const selection = getSelection()
  selection.selectAllChildren(name)
}
function endDocRename() {
  const name = ui.wsName
  if (name.isContentEditable) endRun()
  name.contentEditable = 'false'
  name.setAttribute('role', 'button')
  name.setAttribute('aria-haspopup', 'menu')
  if (!name.hasAttribute('aria-expanded')) name.setAttribute('aria-expanded', 'false')
  name.textContent = S.doc.title || tt('제목 없음')
}
/** 사이드바 단추의 아이콘: 글리프마다 너비가 달라도 글자가 한 줄로 맞게 자리를 고정한다 */
const sideIcon = (ch) => h('span', { class: 'si' }, uiIcon(ch))
/** 좁은 창(760px 이하)에서는 사이드바가 본문을 덮는다: 처음에는 접어 두고, 본문을 누르거나 페이지를 고르면 닫는다. */
const sideNarrow = () => innerWidth <= 760
function toggleSidebar() { setSideHidden(!document.body.classList.contains('side-hidden')) }
function setSideHidden(hidden) {
  const docking = !hidden && sidePeeking() // 떠 있던 사이드바는 그 자리에 붙인다(다시 미끄러져 들어오지 않게)
  sidePeekHide(hidden) // 접으면 떠 있던 것이 빠져 들어가고, 펴면 바로 걷는다
  if (document.body.classList.contains('side-hidden') === hidden) return
  if (hidden && ui.wsName.getAttribute('aria-expanded') === 'true') closeMenu()
  if (hidden) SP.block = true // 접은 자리(사이드바 단추 · 왼쪽 끝)에 마우스가 있어도, 한 번 벗어났다 올 때까지 엿보기를 열지 않는다
  if (!hidden && sideReopenW) { setSideW(sideReopenW); sideReopenW = 0 }
  const apply = () => { document.body.classList.toggle('side-hidden', hidden); fmtBarPlace() }
  if (docking) apply()
  else moSide(apply) // 움직임: 사이드바가 미끄러지고 본문은 따라 넓어진다
  if (!sideNarrow()) lsSet('offidia:side-hidden', hidden || null)
}
/** 접힌 사이드바 엿보기(노션처럼): 넓은 창에서 사이드바를 접어 두었을 때 화면 왼쪽 끝이나 사이드바 단추에 마우스를 올리면
 *  사이드바가 본문 위에 떠서 나온다(body.side-peek). 사이드바와 그 단추에서 벗어나면 잠시 뒤 들어가는데, 그 사이 메뉴나
 *  팝오버를 열었거나 너비를 끄는 중이면 그것이 끝날 때까지 둔다. 떠 있을 때 사이드바 단추나 Ctrl+\로 펴면 그 자리에 붙는다.
 *  블록이나 페이지를 끄는 중에도 왼쪽 끝으로 가면 열려서 사이드바의 페이지 위에 놓을 수 있다. */
const SIDE_PEEK_EDGE = 8, SIDE_PEEK_IN = 120, SIDE_PEEK_OUT = 320
const SP = { open: 0, shut: 0, block: false }
const sidePeeking = () => document.body.classList.contains('side-peek')
function sidePeekInit() {
  const cancelOpen = () => { clearTimeout(SP.open); SP.open = 0 }
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !document.body.classList.contains('side-hidden') || sideNarrow()) return
    const t = e.target instanceof Element ? e.target : null
    const onBtn = !!t && !!t.closest('.side-toggle'), edge = UI_RTL ? e.clientX >= innerWidth - SIDE_PEEK_EDGE : e.clientX <= SIDE_PEEK_EDGE
    if (!onBtn && !edge && !(sidePeeking() && t && ui.sidebar.contains(t))) {
      SP.block = false
      cancelOpen()
      if (sidePeeking()) sidePeekLater()
      return
    }
    clearTimeout(SP.shut); SP.shut = 0
    if (sidePeeking() || SP.block || SP.open) return
    if (e.buttons && !document.body.classList.contains('block-dragging')) return // 글자를 고르며 끄는 중에는 열지 않는다
    if (onBtn) sidePeekShow()
    else SP.open = setTimeout(() => { SP.open = 0; sidePeekShow() }, SIDE_PEEK_IN) // 다른 화면으로 마우스가 지나가기만 할 때는 열지 않게
  }, { passive: true })
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) { cancelOpen(); if (sidePeeking()) sidePeekLater() } }) // 창 밖으로
  addEventListener('resize', () => { if (sideNarrow()) sidePeekHide(false) })
}
function sidePeekShow() {
  const body = document.body.classList
  if (sidePeeking() || !body.contains('side-hidden') || sideNarrow() || ui.sidebar.classList.contains('mo-side-leaving')) return
  if (sideReopenW) { setSideW(sideReopenW); sideReopenW = 0 }
  moSidePeek(() => body.add('side-peek'))
}
function sidePeekLater() {
  if (SP.shut) return
  const shut = () => {
    SP.shut = 0
    if (!sidePeeking()) return
    if (menu || pop || document.body.classList.contains('side-resizing')) { SP.shut = setTimeout(shut, SIDE_PEEK_OUT); return } // 열린 메뉴가 닫힐 때까지
    sidePeekHide(true)
  }
  SP.shut = setTimeout(shut, SIDE_PEEK_OUT)
}
/** 떠 있는 사이드바를 걷는다. animate면 왼쪽으로 빠져 들어가고, 아니면 (빠지는 중이던 것까지) 바로 걷는다. */
function sidePeekHide(animate) {
  clearTimeout(SP.open); clearTimeout(SP.shut); SP.open = SP.shut = 0
  if (animate && !sidePeeking()) return
  moSidePeek(() => document.body.classList.remove('side-peek'), animate)
}
/** 사이드바 너비: 오른쪽 경계선의 손잡이(.side-rz)를 끌어 SIDE_MIN~sideMax() 사이로 바꾼다. 너비는 이 브라우저에 기억한다.
 *  누르기만 하면(끌지 않으면) 접는다. 끌다가 SIDE_SHUT보다 왼쪽으로 가면 접히고, 같은 끌기에서 다시 오른쪽으로 오면 펼쳐진다.
 *  접힌 채로 놓으면 너비는 끌기 전 것을 그대로 기억한다(접히기 직전 최소 너비로 바뀌지 않게). 지금 너비를 바로 되돌리면
 *  빠져나가는 움직임 중에 사이드바가 넓어지므로, 다시 열 때(setSideHidden) sideReopenW로 되돌린다.
 *  접힌 사이드바는 위 막대의 사이드바 단추나 Ctrl+\로 다시 연다. */
const SIDE_W = 'offidia:side-w', SIDE_DEF = 250, SIDE_MIN = 200, SIDE_MAX = 480, SIDE_SHUT = 120
let sideReopenW = 0
const sideMax = () => Math.max(SIDE_MIN, Math.min(SIDE_MAX, innerWidth - (sideNarrow() ? 48 : 320)))
const setSideW = (w) => { if (w === SIDE_DEF) ui.sidebar.style.removeProperty('--side-w'); else ui.sidebar.style.setProperty('--side-w', w + 'px') }
function sideRzInit() {
  const w = Number(lsGet(SIDE_W, 0))
  if (w) setSideW(Math.round(Math.max(SIDE_MIN, Math.min(SIDE_MAX, w))))
  ui.sidebar.append(h('div', { class: 'side-rz', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': tt('사이드바 너비'),
    title: tt('끌어서 너비 조절\n클릭해서 접기'), onpointerdown: sideRzDown }))
}
function sideRzDown(e) {
  if (e.button !== 0) return
  e.preventDefault()
  const x0 = e.clientX, w0 = ui.sidebar.offsetWidth
  let nw = w0, moved = false
  const move = (ev) => {
    const want = w0 + uiDx(ev.clientX - x0) // 오른쪽에서 왼쪽 화면은 사이드바가 오른쪽
    if (!moved) { if (Math.abs(want - w0) < 3) return; moved = true; document.body.classList.add('side-resizing') }
    if (want < SIDE_SHUT) return setSideHidden(true)
    setSideHidden(false)
    nw = Math.round(Math.max(SIDE_MIN, Math.min(sideMax(), want)))
    setSideW(nw)
  }
  const up = (ev) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    document.body.classList.remove('side-resizing')
    if (!moved) { if (ev.type === 'pointerup') setSideHidden(true); return }
    if (document.body.classList.contains('side-hidden')) { if (nw !== w0) sideReopenW = w0; return }
    if (nw !== w0) lsSet(SIDE_W, nw === SIDE_DEF ? null : nw)
  }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}
function sideNarrowInit() {
  if (sideNarrow()) document.body.classList.add('side-hidden')
  const shut = () => { if (sideNarrow()) moSide(() => document.body.classList.add('side-hidden')) }
  ui.main.addEventListener('pointerdown', (e) => {
    if (!sideNarrow() || document.body.classList.contains('side-hidden') || e.target.closest('.side-toggle')) return
    e.preventDefault(); e.stopPropagation(); shut()
  }, true)
  ui.sidebar.addEventListener('click', (e) => { if (e.target.closest('.tnode') && !e.target.closest('.tw, .ta')) shut() })
}
/** 문서 아이콘(작업 공간 이름 앞). 페이지 아이콘과 같은 형식이고 같은 고르기 창을 쓴다. 기본은 📒(normalizeDoc).
 *  제거하면(""), 보기 모드에서는 자리를 비우고 편집 모드에서는 줄에 마우스를 올렸을 때 "추가" 자리표시를 보인다. */
function renderWsIcon() {
  const icon = str(S.doc.icon), edit = S.mode === 'edit', el = ui.wsIcon
  el.hidden = !icon && !edit
  el.disabled = !edit
  el.classList.toggle('empty', !icon)
  el.title = !edit ? '' : icon ? tt('문서 아이콘 바꾸기') : tt('문서 아이콘 추가')
  el.setAttribute('aria-label', el.title || tt('문서 아이콘'))
  if (el.dataset.icon === icon && el.firstChild) return // 같은 아이콘이면 그림을 다시 만들지 않는다
  el.dataset.icon = icon
  el.replaceChildren(icon ? iconNode(icon) : svgIcon('smile-plus'))
}
/** done: 고른 뒤에 부른다(설정 창이 줄을 다시 그린다) */
function pickDocIcon(anchor, done) {
  if (S.mode !== 'edit') return
  const set = (v) => { commit(() => { S.doc.icon = v }); if (done) done() }
  openEmojiPicker(anchor, set, { onRemove: S.doc.icon ? () => set('') : null }) // 필드를 지우면 다시 불러올 때 기본 아이콘이 되므로 ""로 남긴다
}
function updateDocTitle() {
  const p = curPage()
  document.title = `${(p && p.title) || tt('제목 없음')} — ${S.doc.title}`
  updateFavicon(p)
}

function renderAll() {
  syncDocFonts() // 문서에 담은 글꼴 · 글꼴 설정(fonts.js)
  moBeforeRender() // 움직임: 그리기 전 자리(사이드바 표시, 창 상태)
  syncPeek() // 행을 옆 창·가운데 창으로 열어 둔 상태 맞추기
  if (!curPage()) S.pageId = S.doc.home
  document.body.classList.toggle('editing', S.mode === 'edit')
  if (S.mode !== 'edit' || !ui.wsName.isContentEditable) endDocRename()
  else ui.wsName.textContent = S.doc.title
  renderWsIcon()
  const modeEdit = tt('✏️ 편집'), modeRead = tt('읽기')
  ui.modeBtn.textContent = S.mode === 'edit' ? modeRead : modeEdit
  ui.modeBtn.dataset.edit = modeEdit
  ui.modeBtn.dataset.read = modeRead
  ui.modeBtn.title = (S.mode === 'edit' ? tt('보기 모드로 (편집 내용은 이미 저장 중)') : tt('편집 모드 — 이 파일에 실시간 저장')) + ' · ' + shortcutLabel('Ctrl+Alt+E')
  ui.discardBtn.hidden = !S.carried
  ui.discardBtn.title = S.carried ? tt('{from}에서 이어 온 문서입니다. 버리고 이 HTML 파일의 문서로 돌아갑니다', { from: S.carried.from }) : ''
  noteVisit()
  renderTree()
  renderCrumbs()
  renderPage()
  renderStatus()
  updateDocTitle()
  moAfterRender() // 움직임: 페이지 들어오기, 사이드바 표시 이동, 단추 이름
  aiChatSync() // AI 채팅: 오른쪽 아래 단추, 열린 창의 맥락 칩
  if (LAY) layRender() // 레이아웃 편집기가 열려 있으면(실행 취소 · 속성을 바꾼 뒤) 그 화면도
  rsSync() // 오른쪽 사이드바(right-side.js)
  statusBarPaint()
  plgAfterRender() // 플러그인에 page · mode 사건(plugins-ui.js)
}

