// ---- 날짜·시간 칸: 브라우저의 달력·시간 창 대신 앱의 창으로 펼친다 ---------------------------
// <input type=date|time> 은 그대로 둔다: 값, 글자로 고치기(연·월·일·시·분 칸), input/change 이벤트, 자동화의 fill.
// 바뀌는 것은 펼치는 창뿐이다. 브라우저 창(파란 칸, 굵은 테두리의 시간 목록)은 앱의 메뉴·팝오버와 모양이 달랐다.
// 날짜는 달력(달 넘기기 · 오늘 · 지우기), 시간은 15분 간격 목록(오전/오후 표기, 지금 값에 ✓)을 메뉴 자리에 띄운다.
// 메뉴 자리를 쓰므로 바깥을 누르면 닫히고, 그 안을 눌러도 아래의 팝오버(.dbpop)는 닫히지 않는다.
// 칸을 누르거나 Alt+↓ · F4 를 누르면 열린다(브라우저의 달력 아이콘은 숨기고 같은 자리에 앱 아이콘을 그린다).
let dtMenu = null // { inp, m, view: 보고 있는 달의 1일, at: 키보드로 가리킨 날 'YYYY-MM-DD' } 달력이 열려 있을 때
let dtSkip = false // 열린 칸을 다시 눌렀다: 닫기만 한다
const dtKind = (el) => (el instanceof HTMLInputElement && (el.type === 'date' || el.type === 'time') && !el.disabled && !el.readOnly && !el.classList.contains('native') ? el.type : null)
const dtOpenFor = (inp) => !!(menu && ((dtMenu && dtMenu.m === menu && dtMenu.inp === inp) || (selMenu && selMenu.m === menu && selMenu.s === inp)))
function dtInit() {
  // 숫자는 keypress, 화살표·Backspace 는 keydown 이 칸을 바꾼다(dtTyped)
  document.addEventListener('keydown', dtKeyNote, true)
  document.addEventListener('keypress', dtKeyNote, true)
  // 크롬 계열에서만: 다른 브라우저는 칸을 누르면 제 창을 열어 둘이 겹친다
  if (!(window.CSS && CSS.supports && CSS.supports('selector(::-webkit-calendar-picker-indicator)'))) return
  document.documentElement.classList.add('dt-app')
  const root = document.documentElement.style
  root.setProperty('--ic-calendar', svgIconUrl('calendar', '#8f8e8a'))
  root.setProperty('--ic-clock', svgIconUrl('clock', '#8f8e8a'))
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !dtKind(e.target)) return
    dtSkip = dtOpenFor(e.target) // 바깥 누름 처리(events.js)가 이미 닫는다
  }, true)
  document.addEventListener('click', (e) => {
    const inp = e.target
    if (!dtKind(inp)) return
    if (dtSkip) { dtSkip = false; return }
    if (!dtOpenFor(inp)) openDtPicker(inp)
  }, true)
  window.addEventListener('keydown', (e) => {
    if (dtMenu && menu && dtMenu.m === menu) { calKeydown(e); return }
    const inp = e.target
    if (!dtKind(inp) || dtOpenFor(inp)) return
    if (e.key === 'F4' || (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp'))) { // 브라우저 창을 여는 키
      e.preventDefault(); e.stopImmediatePropagation(); openDtPicker(inp)
    }
  }, true)
  // 칸에서 글자로 고치면 펼친 창은 낡았다
  document.addEventListener('input', (e) => { if (e.isTrusted && dtKind(e.target) && dtOpenFor(e.target)) closeMenu() }, true)
}
function openDtPicker(inp) {
  if (dtKind(inp) === 'time') openTimeMenu(inp); else openCalendar(inp)
}
function dtSet(inp, v) {
  if (!inp.isConnected || inp.value === v) return
  inp.value = v
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
}

// ---- 칸에 글자로 칠 때 ----
// 브라우저는 연·월·일·시·분 한 칸을 칠 때마다 change 를 낸다(분 "35"면 "03"·"35" 두 번). 그때마다 팝오버를 다시 그리면
// 칸이 새로 생겨 포커스와 고치던 자리를 잃는다 — 한 글자만 들어가고 끝났다. 그래서 친 change 는 값만 반영하고 칸은 그대로 두며,
// 한 칸에서 이어 친 것은 실행 취소 한 번으로 묶는다. 목록·달력에서 고른 값(dtSet)은 전처럼 다시 그린다.
let dtRun = null // { inp, rev, top } 마지막으로 친 칸, 그 뒤의 문서 판, 그때의 실행 취소 맨 위
let dtKey = null // { el, at } 마지막으로 키를 누른 날짜·시간 칸과 그 시각(event.timeStamp)
/** 칸을 키보드로 고친 change 인가. 포커스로는 알 수 없다: 한 칸을 다 채워 다음 칸(시 → 분)으로 넘어가는 순간의
 *  change 에서는 document.activeElement 가 잠깐 비어 있다. 그래서 그 칸에서 방금 키를 눌렀는지로 본다. */
const dtTyped = (e) => !!(e && e.isTrusted && dtKey && dtKey.el === e.target && e.timeStamp - dtKey.at < 1000)
const dtKeyNote = (e) => { if (dtKind(e.target)) dtKey = { el: e.target, at: e.timeStamp } }
/** fn(문서를 바꾸며 실행 취소 지점을 하나 찍는다)을 하고, 같은 칸에서 바로 앞에 친 것이면 그 지점을 앞의 것과 합친다 */
function dtTypedEdit(inp, fn) {
  const prev = dtRun && dtRun.inp === inp && dtRun.rev === S.rev ? dtRun.top : null
  fn()
  const u = S.undo
  if (prev && u.length >= 2 && u[u.length - 2] === prev) u.pop()
  dtRun = { inp, rev: S.rev, top: u[u.length - 1] }
}
/** popCommit 과 같되, 칸에 친 change(e)면 팝오버를 다시 그리지 않는다 */
const popCommitDt = (e, fn) => { if (dtTyped(e)) dtTypedEdit(e.target, () => commit(fn)); else popCommit(fn) }

// ---- 시간: 15분 간격 목록(지금 값이 간격 밖이면 그 자리에 끼운다) ----
function openTimeMenu(inp) {
  const cur = /^\d{2}:\d{2}/.test(inp.value) ? inp.value.slice(0, 5) : ''
  const times = []
  for (let m = 0; m < 24 * 60; m += 15) times.push(pad2(Math.floor(m / 60)) + ':' + pad2(m % 60))
  if (cur && !times.includes(cur)) { times.push(cur); times.sort() }
  const items = times.map((t) => ({ label: timeLabel(t), checked: t === cur, action: () => dtSet(inp, t) }))
  const m = openMenu(inp.getBoundingClientRect(), items, { keyboard: true, cls: 'menu-sel menu-time', minWidth: inp.offsetWidth, sheet: !!inp.closest('.dbpop.mobile-sheet'),
    onClose: () => { if (selMenu && selMenu.m === m) selMenu = null } })
  selMenu = { s: inp, m } // 키보드(↑↓ · Enter · Esc)와 바깥에서 값이 바뀌면 닫기는 고르기 칸과 같이(ui-select.js)
  // 지금 값(없으면 9시 가까이)을 가운데에
  let at = m.items.findIndex((it) => it.checked)
  if (at < 0) { const now = new Date(), q = pad2(now.getHours()) + ':' + pad2(Math.floor(now.getMinutes() / 15) * 15); at = Math.max(0, times.indexOf(q)) }
  setActive(at)
  const row = m.items[at] && m.items[at].row
  if (row) m.el.scrollTop = row.offsetTop - (m.el.clientHeight - row.offsetHeight) / 2
}

// ---- 날짜: 달력 ----
function openCalendar(inp) {
  closeMenu()
  const v = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? inp.value : ''
  const base = v ? isoToDate(v) : new Date()
  const el = h('div', { class: 'menu menu-cal', role: 'dialog', 'aria-label': tt('날짜 고르기'), onmousedown: (e) => e.preventDefault() }) // 캐럿은 칸에 둔다
  if (inp.closest('.dbpop.mobile-sheet')) el.dataset.sheet = '1'
  const m = { el, items: [], active: 0, keyboard: false, onClose: () => { if (dtMenu && dtMenu.m === m) dtMenu = null } }
  menu = m
  dtMenu = { inp, m, view: new Date(base.getFullYear(), base.getMonth(), 1), at: v || ymd(new Date()) }
  calRender()
  placePopup(el, inp.getBoundingClientRect())
}
const calOk = (inp, k) => !((inp.min && k < inp.min) || (inp.max && k > inp.max))
function calRender(direction = 0) {
  const st = dtMenu, inp = st.inp, view = st.view, today = ymd(new Date()), cur = inp.value
  const nav = (n) => { st.view = new Date(view.getFullYear(), view.getMonth() + n, 1); calRender(n) }
  const grid = h('div', { class: 'dc-grid' }, [0, 1, 2, 3, 4, 5, 6].map((i) => h('span', { class: 'dc-w' }, fmtDow(weekDow(i)))))
  const first = plusDays(view, -weekPos(view.getDay()))
  for (let i = 0; i < 42; i++) {
    const d = plusDays(first, i), k = ymd(d)
    grid.append(h('button', { type: 'button', tabindex: '-1', disabled: !calOk(inp, k), 'data-day': k,
      class: 'dc-day' + (d.getMonth() !== view.getMonth() ? ' out' : '') + (k === today ? ' today' : '') + (k === cur ? ' on' : '') + (k === st.at ? ' kb' : ''),
      onclick: () => calPick(k) }, String(d.getDate())))
  }
  const btn = (label, title, onclick, cls = '') => h('button', { type: 'button', tabindex: '-1', class: 'cal-b ' + cls, title, 'aria-label': title, onclick }, label)
  st.m.el.replaceChildren(
    h('div', { class: 'dc-head' },
      btn(svgIcon('chevron-left'), tt('이전 달'), () => nav(-1), 'x'),
      h('span', null, fmtYM(view.getFullYear(), view.getMonth() + 1)),
      btn(svgIcon('chevron-right'), tt('다음 달'), () => nav(1), 'x')),
    grid,
    h('div', { class: 'cal-foot' },
      calOk(inp, today) ? btn(tt('오늘'), tt('오늘로'), () => calPick(today)) : h('span'),
      !inp.required && cur ? btn(tt('지우기'), tt('날짜 지우기'), () => { closeMenu(); dtSet(inp, '') }) : null))
  if (direction) moEnter(grid, direction * 10)
}
function calPick(k) {
  const inp = dtMenu && dtMenu.inp
  if (!inp || !calOk(inp, k)) return
  closeMenu()
  dtSet(inp, k)
}
/** 달력이 열려 있을 때: ←→ 하루, ↑↓ 한 주, PageUp/Down 한 달, Home/End 주의 처음·끝, Enter 고르기, Esc 닫기 */
function calKeydown(e) {
  const st = dtMenu, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation() }
  const move = (d) => {
    st.at = ymd(d)
    const next = new Date(d.getFullYear(), d.getMonth(), 1)
    const direction = Math.sign(next - st.view)
    st.view = next
    calRender(direction)
  }
  const at = isoToDate(st.at)
  if (step) { stop(); move(plusDays(at, step)) }
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    stop()
    const n = e.key === 'PageUp' ? -1 : 1, d = new Date(at.getFullYear(), at.getMonth() + n, 1)
    d.setDate(Math.min(at.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
    move(d)
  } else if (e.key === 'Home' || e.key === 'End') { stop(); move(plusDays(at, e.key === 'Home' ? -weekPos(at.getDay()) : 6 - weekPos(at.getDay()))) }
  else if (e.key === 'Enter' || e.key === ' ') { stop(); calPick(st.at) }
  else if (e.key === 'Escape') { stop(); closeMenu() }
  else if (e.key === 'Tab') closeMenu()
}
