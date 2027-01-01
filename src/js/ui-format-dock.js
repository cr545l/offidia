// ---- 서식 도구 위치: 자동(데스크톱 고른 글 근처 · 터치 아래) / 위에 고정 / 아래에 고정 ----------
// 터치 기기에서는 안드로이드의 시스템 선택 메뉴(복사·붙여넣기)가 선택 영역 바로 위·아래에 떠서
// DOM 서식 도구(z-index로 가릴 수 없음)를 덮는다. 자동은 터치에서 선택 시 아래에 두어 피한다.
// 위·아래에 고정은 편집 모드 내내 머물고(데스크톱은 위가 기본 자리) '/' 단추를 더한다.
const FMT_DOCK_KEY = 'offidia:fmt-dock'
// 저장값: 'auto'(기본) | 'top' | 'bottom'. 이전 시험 빌드에서 저장된 값은 읽을 때 옮긴다.
const fmtBarSetting = () => {
  const v = lsGet(FMT_DOCK_KEY, 'auto')
  if (v === 'selection') { lsSet(FMT_DOCK_KEY, null); return 'auto' }
  if (v === 'dock') { const next = touchFirst() ? 'bottom' : 'top'; lsSet(FMT_DOCK_KEY, next); return next }
  return v === 'top' || v === 'bottom' ? v : 'auto'
}
const fmtBarMode = () => {
  const v = fmtBarSetting()
  if (v === 'top' || v === 'bottom') return v
  return touchFirst() ? 'auto-bottom' : 'near'
}
const fmtBarPinned = () => { const m = fmtBarMode(); return m === 'top' || m === 'bottom' }
const fmtDockTop = () => fmtBarMode() === 'top'
function setFmtDock(mode) {
  lsSet(FMT_DOCK_KEY, mode === 'auto' ? null : mode)
  fmtSig = ''
  updateFmt()
}
/** 서식 단추가 작동할 편집 영역: 선택·캐럿이 있으면 그곳, 없으면 지금 블록의 편집 영역 */
function fmtBarEditable() {
  const sel = selectionEditable()
  if (sel) return sel
  const a = document.activeElement
  if (a && a.closest) {
    const hit = a.closest('[data-edit]')
    if (hit && ui.page.contains(hit) && hit.isContentEditable) return hit
  }
  const tg = shortcutTarget && shortcutTarget()
  const row = tg && rowEl(tg.ids[0])
  const hit = row && row.querySelector('[data-edit]')
  return hit && hit.isContentEditable ? hit : null
}
/** 고정한 서식 도구를 보이는 화면·본문 영역(사이드바 오른쪽, 키보드·안전 여백·상태 줄 위/아래)에 맞춘다 */
function fmtBarPlace() {
  if (!fmtEl || !fmtEl.classList.contains('fmt-dock')) return
  const v = viewBox(), main = ui.main.getBoundingClientRect()
  const top = fmtDockTop()
  fmtEl.classList.toggle('fmt-top', top)
  document.body.classList.toggle('fmt-dock-top', top)
  document.body.classList.toggle('fmt-dock-bottom', !top)
  const left = Math.max(v.left, main.left), right = Math.min(v.right, main.right)
  let y
  if (top) {
    const bannerH = (ui.banner.hidden ? 0 : ui.banner.offsetHeight) + (ui.remindBanner.hidden ? 0 : ui.remindBanner.offsetHeight)
    y = Math.max(v.top, Math.min(main.top + 46 + bannerH, v.bottom - fmtEl.offsetHeight)) // .topbar 높이 46px + 떠 있는 배너
  } else {
    const bot = document.body.classList.contains('botbar-on') ? 28 : 0
    y = Math.max(v.top, v.bottom - fmtEl.offsetHeight - bot)
  }
  fmtEl.style.left = Math.round(left) + 'px'
  fmtEl.style.width = Math.round(Math.max(80, right - left)) + 'px'
  fmtEl.style.top = Math.round(y) + 'px'
  fmtEl.style.bottom = ''
}
/** 사이드바 열기·너비 조절·오른쪽 사이드바·배너에 따라 붙인 도구의 자리를 계속 맞춘다 */
let fmtDockObs = null
function fmtDockObserve() {
  if (fmtDockObs || typeof ResizeObserver !== 'function') return
  fmtDockObs = new ResizeObserver(() => fmtBarPlace())
  fmtDockObs.observe(ui.main)
  const mo = new MutationObserver(() => fmtBarPlace())
  mo.observe(ui.banner, { attributes: true, attributeFilter: ['hidden'] })
  mo.observe(ui.remindBanner, { attributes: true, attributeFilter: ['hidden'] })
}
/** 고정했을 때의 '/' 단추: 지금 블록에서 슬래시 명령 메뉴를 연다 */
const fmtSlashButton = () => h('button', { type: 'button', class: 'fmt-slash', title: tt('슬래시 명령'), onclick: openFmtSlash }, '/')
function openFmtSlash() {
  const el = fmtBarEditable()
  const b = el && blockById(el.dataset.edit.split(':')[0])
  if (!el || !b || !isRich(b.type) || el.dataset.edit !== b.id) return
  const at = caretOffset(el)
  el.focus({ preventScroll: true })
  setCaret(el, at)
  openSlash(el, b.id, at, false, true)
}
