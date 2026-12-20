// ---- 움직임 (liquid-glass의 원칙과 수치) ------------------------------------------------------
// 무엇이 움직이나(움직임 줄이기 설정이면 모두 건너뛴다 — CSS가 투명도만 바꾼다):
// · 나가기: 메뉴 · 팝오버 · 서식 막대 · 대화상자가 body에서 빠지면, 그 모습을 닫힌 shadow root 안의 사본으로 잠깐
//   그려 짧게 사라지게 한다. 진짜 요소는 곧바로 빠지므로 앱 코드(있나 없나 묻는 곳)와 동작은 그대로다.
//   같은 묶음에서 같은 종류가 새로 들어오면(갈아 끼움) 사본을 만들지 않는다.
// · 메뉴 항목이 차례로 떠오른다(처음 열 때만. 걸러 다시 채우면 바로 보인다 — ui-menu.js fillMenu).
// · 페이지를 옮기면 페이지가 살짝 아래에서 떠오르고, 사이드바의 지금 페이지 표시가 이전 줄에서 미끄러져 온다.
// · 데이터베이스 보기 탭: 밑줄이 이전 탭에서 새 탭으로 간다. 할 일 · 체크박스 칸: 상자가 튀어 오른다.
//   토글: 표시(▶)가 돈다.
// · 자리 옮김(FLIP): 블록 · 데이터베이스 행과 카드 · 사이드바 줄을 다시 그리면, 남은 것은 이전 자리에서 미끄러져 오고
//   새로 생긴 것은 차례로 떠오른다(블록 추가 · 삭제 · 끌어 옮기기 · 토글 펼침 · 정렬 · 필터 · 보드 카드 옮기기 · 트리 펼침).
// · 사이드바를 열고 닫으면 사이드바가 미끄러지고 본문은 남은 너비를 따라 이어서 움직인다(moSide). 옆 창 · 사진 확대도 닫힐 때 사본으로 사라진다.
// · 편집 단추의 이름이 바뀌면 글자 하나씩 흐림에서 나온다. 테마를 바꾸면 누른 자리에서 원으로 번진다.
// 다시 그리는 앱이라 움직임은 "그린 뒤 이전 자리에서 새 자리로"(FLIP) 건다: 그리기 앞뒤의 renderAll 훅과
// document의 capture/bubble 리스너(대상의 처리기가 다시 그린 뒤 bubble에서 새 요소를 찾는다)로.
const MO = { still: false, peekShut: false, side: null, sidePeek: null, drawn: new WeakMap(), page: null, mode: null, peek: false, tree: null, sheet: null, sheetKey: '', scrolls: new WeakMap(), x: -1, y: -1, at: 0, tab: null, tick: null, fold: null }
const MO_GONE = [ // body에서 빠질 때 사본으로 사라지는 것들
  '.menu', '.dbpop', '.texpop', '.menu-filter', '.fmtbar', '.db-selbar', '.modal-back', '.lightbox', '.db-lightbox', '.fm-full', '.hint-tip', '.drop-cover', '.ch-tip',
]
const moOn = () => !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)
/** 감쇠 스프링(ω, ζ)을 CSS linear() 이징과 그 시간(ms)으로. liquid-glass의 springEasing과 같은 식. */
function moSpring(omega, zeta) {
  const time = Math.min(3, Math.max(0.15, Math.log(500) / (Math.min(zeta, 1) * omega)))
  const at = (t) => {
    if (zeta < 1) { const wd = omega * Math.sqrt(1 - zeta * zeta); return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t)) }
    return 1 - Math.exp(-omega * t) * (1 + omega * t)
  }
  const pts = []
  for (let i = 0; i <= 24; i++) pts.push(i === 24 ? 1 : +at((time * i) / 24).toFixed(3))
  return { ms: Math.round(time * 1000), easing: `linear(${pts.join(',')})` }
}
const MO_TICK = moSpring(24, 0.48) // 체크: 눈에 띄게 한 번 튄다
const MO_POP = moSpring(19, 0.74) // 팝업 · 알림: 3% 지나쳤다 돌아온다(CSS의 --spring-pop)
const MO_EASE_OUT = 'cubic-bezier(.23,1,.32,1)', MO_DRAWER = 'cubic-bezier(.32,.72,0,1)'
const moAnim = (el, frames, opts) => { try { return el.animate(frames, opts) } catch { return null } }

function moInit() {
  new MutationObserver(moBodyChanged).observe(document.body, { childList: true })
  // 사본에 스크롤 위치를 옮겨 주려고 기억한다(빠진 요소는 스크롤 위치를 잃는다)
  document.addEventListener('scroll', (e) => { if (e.target instanceof Element) MO.scrolls.set(e.target, e.target.scrollTop) }, { capture: true, passive: true })
  document.addEventListener('pointerdown', (e) => { MO.x = e.clientX; MO.y = e.clientY; MO.at = Date.now() }, { capture: true, passive: true })
  document.addEventListener('click', moClickBefore, true)
  document.addEventListener('click', moClickAfter)
  document.addEventListener('change', moChangeBefore, true)
  document.addEventListener('change', moChangeAfter)
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 300))
  idle(() => { if (moOn()) moSheet() }) // 첫 사본이 늦지 않게 미리
}

// ---- 나가기: 사본 --------------------------------------------------------------------------
function moBodyChanged(records) {
  const added = [], removed = []
  for (const r of records) {
    for (const n of r.addedNodes) if (n.nodeType === 1) added.push(n)
    for (const n of r.removedNodes) if (n.nodeType === 1) removed.push(n)
  }
  const on = moOn()
  for (const n of added) {
    if (on && n.isConnected && n.matches('.menu') && !n.classList.contains('mo-in')) {
      n.classList.add('mo-in')
      setTimeout(() => n.classList.remove('mo-in'), 520)
    }
  }
  if (!on) return
  for (const n of removed) {
    if (n.isConnected) continue // 옮겨 붙였을 뿐
    const sel = MO_GONE.find((s) => n.matches(s))
    if (!sel || added.some((a) => a !== n && a.isConnected && a.matches(sel))) continue
    moGhost(n)
  }
}
/** 앱의 스타일 전체를 shadow root에 입힐 시트. 테마가 바뀌면(미디어 조건을 바꿔 끼운다) 다시 만든다. */
function moSheet() {
  const key = (document.documentElement.dataset.theme || '') + '|' + document.styleSheets.length
  if (MO.sheet && MO.sheetKey === key) return MO.sheet
  try {
    let text = ''
    for (const sh of Array.from(document.styleSheets)) { try { for (const r of Array.from(sh.cssRules)) text += r.cssText + '\n' } catch { /* 다른 출처 */ } }
    const s = new CSSStyleSheet()
    s.replaceSync(text)
    MO.sheet = s; MO.sheetKey = key
  } catch { MO.sheet = null }
  return MO.sheet
}
/** el의 사본을 그려 짧게 사라지게 한다. rect를 주면(흐름 안에 있던 요소) 그 자리에 고정해 그린다. */
function moGhost(el, rect = null) {
  const sheet = moSheet()
  if (!sheet) return
  const host = document.createElement('div')
  host.className = 'mo-ghost'
  host.setAttribute('aria-hidden', 'true')
  host.inert = true
  host.style.cssText = 'display:contents;pointer-events:none'
  const root = host.attachShadow({ mode: 'closed' })
  root.adoptedStyleSheets = [sheet]
  const c = el.cloneNode(true)
  // 사본 속 틀(동영상 · 플러그인)은 새로 뜨며 요청을 보내고 코드를 돌린다: 같은 크기의 빈 상자로 바꾼다
  const frames = el.querySelectorAll('iframe')
  c.querySelectorAll('iframe').forEach((f, i) => { const o = frames[i], b = document.createElement('div'); b.className = f.className; b.style.cssText = f.style.cssText; if (o) Object.assign(b.style, { width: o.offsetWidth + 'px', height: o.offsetHeight + 'px' }); f.replaceWith(b) })
  c.classList.remove('mo-in')
  c.classList.add('mo-out')
  if (rect) Object.assign(c.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', margin: '0', zIndex: '45', maxWidth: 'none' })
  root.append(c)
  document.body.append(host)
  // 스크롤 위치: 빠진 요소와 사본을 같은 순서로 걸어 맞춘다
  const top = MO.scrolls.get(el)
  if (top) c.scrollTop = top
  const a = el.getElementsByTagName('*'), b = c.getElementsByTagName('*')
  for (let i = 0; i < a.length && i < b.length; i++) { const t = MO.scrolls.get(a[i]); if (t) b[i].scrollTop = t }
  let done = false
  const end = () => { if (!done) { done = true; host.remove() } }
  c.addEventListener('animationend', (e) => { if (e.target === c) end() })
  setTimeout(end, rect ? 520 : 400)
  return host
}

// ---- 팝업이 펼쳐지는 기준점: 연 단추(또는 글자 커서) 쪽 ---------------------------------------
function moOrigin(el, rect) {
  const x = parseFloat(el.style.left) || 0, y = parseFloat(el.style.top) || 0
  const ox = Math.max(0, Math.min(el.offsetWidth, rect.left + Math.min(rect.width, 48) / 2 - x))
  el.style.setProperty('--mo-ox', Math.round(ox) + 'px')
  el.style.setProperty('--mo-oy', y >= rect.top + rect.height / 2 ? '0px' : el.offsetHeight + 'px')
}

// ---- 알림 ----------------------------------------------------------------------------------
/** 떠 있는 알림에 새 글이 오면 살짝 다시 튄다 */
function moBump(el) { if (moOn()) moAnim(el, [{ scale: 0.96 }, { scale: 1 }], { duration: MO_POP.ms, easing: MO_POP.easing }) }
/** 알림 거두기: 흐려지며 사라진다(0.4초, motion.css의 mo-toast-out) */
function moHide(el, done) {
  if (!moOn() || el.hidden) { el.hidden = true; if (done) done(); return }
  el.classList.add('mo-leaving')
  let over = false
  const onEnd = (e) => { if (e.target === el) end() } // 안쪽 요소의 애니메이션 끝은 아니다
  const end = () => {
    if (over) return
    over = true
    el.removeEventListener('animationend', onEnd)
    if (!el.classList.contains('mo-leaving')) return // 그 사이 다시 떴다
    el.classList.remove('mo-leaving'); el.hidden = true
    if (done) done()
  }
  el.addEventListener('animationend', onEnd)
  // 끝 이벤트가 안 와도(애니메이션이 없거나 탭이 숨음) 걷는다: 나가는 애니메이션 길이만큼은 기다린다(알림은 0.4초)
  const css = getComputedStyle(el), sec = (v) => v.split(',').map((x) => parseFloat(x) * (/ms/.test(x) ? 0.001 : 1) || 0)
  const d = sec(css.animationDuration), w = sec(css.animationDelay)
  setTimeout(end, Math.max(260, ...d.map((x, i) => (x + (w[i] || 0)) * 1000 + 60)))
}

// ---- 테마: 누른 자리에서 원으로 ---------------------------------------------------------------
function moTurn(apply) {
  if (!moOn() || typeof document.startViewTransition !== 'function' || MO.page === null) return apply()
  const fresh = Date.now() - MO.at < 1500 && MO.x >= 0
  const x = fresh ? MO.x : innerWidth / 2, y = fresh ? MO.y : 0
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  const de = document.documentElement
  de.style.setProperty('--mo-x', x + 'px'); de.style.setProperty('--mo-y', y + 'px'); de.style.setProperty('--mo-r', Math.ceil(r) + 'px')
  de.classList.add('mo-turn')
  try {
    const t = document.startViewTransition(apply)
    t.finished.finally(() => de.classList.remove('mo-turn'))
  } catch { de.classList.remove('mo-turn'); apply() }
}

// ---- renderAll 앞뒤 ---------------------------------------------------------------------------
function moBeforeRender() {
  MO.peek = !!(PEEK && PEEK.split)
  MO.tree = ui.tree && moOn() ? Array.from(ui.tree.querySelectorAll('.tnode.on'), (r) => r.getBoundingClientRect().top) : null
}
function moAfterRender() {
  const id = S.pageId, first = MO.page === null, moved = !first && MO.page !== id
  MO.page = id
  const label = ui.modeBtn ? ui.modeBtn.textContent : ''
  if (!first && MO.mode !== null && MO.mode !== label && moOn()) moLetters(ui.modeBtn)
  MO.mode = label
  const before = MO.tree
  MO.tree = null
  if (!moved || !moOn()) return
  // 사이드바: 지금 페이지 표시(::before)가 이전 줄 자리에서 미끄러져 온다
  if (before && before.length) {
    const rows = Array.from(ui.tree.querySelectorAll('.tnode.on'))
    rows.forEach((row, i) => {
      const from = before[Math.min(i, before.length - 1)], dy = from - row.getBoundingClientRect().top
      if (Math.abs(dy) > 1 && Math.abs(dy) < 1600) moAnim(row, [{ translate: `0 ${dy}px` }, { translate: '0 0' }], { duration: 380, easing: MO_DRAWER, pseudoElement: '::before' })
    })
  }
  // 페이지: 창(행 미리보기)을 막 열거나 닫은 때는 창이 스스로 움직이므로 건너뛴다
  const shut = MO.peekShut
  MO.peekShut = false
  if (shut || MO.peek !== !!(PEEK && PEEK.split)) return
  // 흐림(filter)은 넣지 않는다: 페이지만큼 큰 면의 흐림 애니메이션은 합성기에 무겁다(작은 글자 · 알림에만 쓴다)
  moAnim(ui.page, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], { duration: 380, easing: MO_EASE_OUT })
  if (ui.cover && ui.cover.isConnected && !ui.cover.hidden) moAnim(ui.cover, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: MO_EASE_OUT })
}
/** 글자 하나씩 흐림과 어둠에서(GlassSwap의 글자 모드). textContent는 그대로다. */
function moLetters(el) {
  const text = el.textContent
  const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(text), (s) => s.segment) : Array.from(text)
  el.replaceChildren(...parts.map((ch, i) => h('span', { class: 'mo-ch', style: `--c:${i}` }, ch)))
}

// ---- 누른 것 앞뒤: 보기 탭 · 체크 칸 · 토글 ---------------------------------------------------
const moDbKey = (db) => { const b = db.closest('.blk[data-id]'); return [db.dataset.lk ? '' : db.dataset.db, b ? b.dataset.id : '', db.closest('.peek') ? 'peek' : ''].join('|') } // 링크된 보기는 탭마다 원본이 바뀔 수 있다
const moFindDb = (key) => Array.from(document.querySelectorAll('.db')).find((d) => moDbKey(d) === key) || null
function moClickBefore(e) {
  MO.tab = MO.tick = MO.fold = null
  if (!moOn() || !(e.target instanceof Element)) return
  const tab = e.target.closest('.db-tab[data-view]')
  if (tab && !tab.classList.contains('on')) {
    const db = tab.closest('.db'), on = db && db.querySelector('.db-tab.on')
    if (on) MO.tab = { key: moDbKey(db), rect: on.getBoundingClientRect() }
    return
  }
  const cell = e.target.closest('[data-row][data-prop]')
  const box = cell && cell.querySelector('input[type=checkbox]')
  if (box) { MO.tick = { sel: `[data-row="${CSS.escape(cell.dataset.row)}"][data-prop="${CSS.escape(cell.dataset.prop)}"] input[type=checkbox]`, was: box.checked, rect: cell.getBoundingClientRect() }; return }
  const marker = e.target.closest('.blk > .marker')
  const blk = marker && marker.parentElement
  if (blk && (blk.dataset.type === 'toggle' || 'toggle' in blk.dataset)) MO.fold = { id: blk.dataset.id, open: blk.classList.contains('open') }
}
function moClickAfter() {
  const tab = MO.tab, tick = MO.tick, fold = MO.fold
  MO.tab = MO.tick = MO.fold = null
  if (tab) {
    const db = moFindDb(tab.key), on = db && db.querySelector('.db-tab.on')
    if (on) {
      const r = on.getBoundingClientRect(), dx = tab.rect.left - r.left, k = Math.max(0.1, (tab.rect.width - 12) / Math.max(1, r.width - 12))
      if (Math.abs(dx) > 1) moAnim(on, [{ transform: `translateX(${dx}px) scaleX(${k})` }, { transform: 'none' }], { duration: 380, easing: MO_DRAWER, pseudoElement: '::after' })
      const body = db.querySelector(':scope > .db-body') || db.querySelector('.db-body')
      if (body && !body.querySelector(MO_ROWS)) moAnim(body, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 280, easing: MO_EASE_OUT })
    }
  }
  if (tick) {
    // 같은 자리의 칸(다시 그려졌어도)을 찾는다
    const box = Array.from(document.querySelectorAll(tick.sel)).find((x) => { const r = x.getBoundingClientRect(); return r.top >= tick.rect.top - 2 && r.bottom <= tick.rect.bottom + 2 })
    if (box && box.checked !== tick.was) moPop(box)
  }
  if (fold) moUnfold(fold.id, fold.open)
}
function moChangeBefore(e) {
  if (!moOn() || !(e.target instanceof HTMLInputElement) || e.target.type !== 'checkbox') return
  const blk = e.target.closest('.blk[data-type=todo]')
  if (blk) MO.tick = { todo: blk.dataset.id }
}
function moChangeAfter() {
  const t = MO.tick
  if (!t || !t.todo) return
  MO.tick = null
  const box = document.querySelector(`.blk[data-id="${CSS.escape(t.todo)}"] > .marker input[type=checkbox]`)
  if (box) moPop(box)
}
const moPop = (el) => moAnim(el, [{ scale: 0.6 }, { scale: 1 }], { duration: MO_TICK.ms, easing: MO_TICK.easing })
function moUnfold(id, wasOpen) {
  const blk = document.querySelector(`.blk[data-id="${CSS.escape(id)}"]`)
  if (!blk) return
  const nowOpen = blk.classList.contains('open')
  if (nowOpen === wasOpen) return
  const marker = blk.querySelector(':scope > .marker')
  if (marker) moAnim(marker, [{ transform: `rotate(${nowOpen ? 0 : 90}deg)` }, { transform: `rotate(${nowOpen ? 90 : 0}deg)` }], { duration: 260, easing: MO_EASE_OUT })
  // 안의 블록이 떠오르고 아래 블록이 내려가는 것은 자리 옮김(renderBlocks의 moFlipTo)이 한다
}

// ---- 자리 옮김(FLIP) --------------------------------------------------------------------------
// 그리기 전에 항목들의 자리를 재 두고(moFlipFrom), 다시 그린 뒤(moFlipTo) 같은 열쇠의 항목은 이전 자리에서 지금 자리로
// 미끄러지게, 새 항목은 차례로 떠오르게 한다. 자리는 뿌리(스크롤되는 상자) 안의 내용 기준이라 스크롤과 무관하다.
const MO_ROWS = '.db-tr[data-row], .db-li[data-row], .db-fcard[data-row], .db-card[data-row], .db-gcard[data-row], .tl-row[data-row]'
const MO_ITEMS = '.blk[data-id], ' + MO_ROWS
// 페이지 단위로 잴 때는 data-mo 열쇠를 단 요소도 더한다: 머리(아이콘 · 단추 줄의 단추 · 제목 · 수정 시각 · 백링크),
// 페이지 댓글, 페이지 바로 아래 상자(블록 묶음 · 행 속성 · 전체 페이지 DB — renderPage가 단다).
// 커버를 달거나 아이콘을 넣어 머리 높이가 바뀌면 제목과 본문이 이전 자리에서 함께 미끄러진다.
const MO_PAGE_ITEMS = MO_ITEMS + ', [data-mo]'
const MO_FLIP_MAX = 600 // 이보다 많으면 재지 않는다(큰 문서에서 그리기가 느려지지 않게)
/** 블록은 id, 데이터베이스 항목은 (데이터베이스 · 보기 · 행). 보기가 바뀌면 열쇠가 달라져 새 항목으로 떠오른다. */
function moItemKey(el) {
  if (el.dataset.mo) return 'h:' + el.dataset.mo
  if (el.classList.contains('blk')) return 'b:' + el.dataset.id
  const db = el.closest('.db'), tab = db && db.querySelector('.db-tab.on')
  return 'r:' + (db ? moDbKey(db) : '') + ':' + (tab ? tab.dataset.view : '') + ':' + el.dataset.row
}
/** 자리는 내용 기준으로 잰다: root와 그 사이 스크롤 상자(표 · 타임라인 · 보드의 가로 스크롤)의 스크롤 양을 더한다.
 *  새로 그린 본문은 보던 가로 위치를 조금 늦게 되돌리므로(db-render.js keepBodyScroll · 타임라인), 화면 기준으로 재면
 *  안 움직인 행이 스크롤한 만큼 옮겨진 것으로 보여 누를 때마다 미끄러져 들어온다. */
const moRel = (el, root, rr) => {
  const r = el.getBoundingClientRect()
  let x = r.left - rr.left + root.scrollLeft, y = r.top - rr.top + root.scrollTop
  for (let a = el.parentElement; a && a !== root; a = a.parentElement) { x += a.scrollLeft; y += a.scrollTop }
  return { x, y, r }
}
function moFlipFrom(roots, sel, keyOf) {
  if (!moOn() || MO.still) return null
  const m = new Map()
  for (const root of roots) {
    if (!root || !root.isConnected) continue
    const els = root.querySelectorAll(sel)
    if (els.length > MO_FLIP_MAX) return null
    const rr = root.getBoundingClientRect()
    for (const el of els) { const k = keyOf(el); if (!m.has(k)) { const p = moRel(el, root, rr); if (p.r.width || p.r.height) m.set(k, p) } }
  }
  return m
}
function moFlipTo(from, roots, sel, keyOf) {
  if (!from || !moOn()) return
  const moved = new Map(), fresh = new Set(), vh = innerHeight
  for (const root of roots) {
    if (!root || !root.isConnected) continue
    const els = root.querySelectorAll(sel)
    if (els.length > MO_FLIP_MAX) return
    const rr = root.getBoundingClientRect(), seen = new Set()
    for (const el of els) {
      const k = keyOf(el)
      if (seen.has(k)) continue
      seen.add(k)
      const p = moRel(el, root, rr)
      if (!p.r.width && !p.r.height) continue
      const was = from.get(k)
      if (!was) { if (p.r.bottom > -40 && p.r.top < vh + 40) fresh.add(el); continue }
      const dx = was.x - p.x, dy = was.y - p.y
      if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) continue
      if (Math.abs(dy) > vh * 1.5) continue // 멀리서 오는 것은 그냥 둔다
      if (Math.max(p.r.top, p.r.top + dy) > vh + 40 || Math.min(p.r.bottom, p.r.bottom + dy) < -40) continue // 화면 밖에서 화면 밖으로
      moved.set(el, [dx, dy])
    }
  }
  // 조상과 같이 움직이거나 조상과 함께 새로 생긴 것은 조상에게 맡긴다
  const under = (el, test) => { for (let a = el.parentElement; a; a = a.parentElement) if (test(a)) return true; return false }
  for (const [el, [dx, dy]] of Array.from(moved)) if (under(el, (a) => fresh.has(a) || (moved.has(a) && Math.abs(moved.get(a)[0] - dx) < 2 && Math.abs(moved.get(a)[1] - dy) < 2))) moved.delete(el)
  for (const el of Array.from(fresh)) if (under(el, (a) => fresh.has(a) || moved.has(a))) fresh.delete(el)
  if (fresh.size > 40) fresh.clear() // 한꺼번에 많이 바뀌면(큰 되돌리기 등) 띄우지 않는다
  for (const [el, [dx, dy]] of moved) moAnim(el, [{ translate: `${Math.round(dx)}px ${Math.round(dy)}px` }, { translate: '0 0' }], { duration: 300, easing: MO_EASE_OUT })
  let k = 0
  for (const el of fresh) moAnim(el, [{ opacity: 0, translate: '0 6px' }, { opacity: 1, translate: '0 0' }], { duration: 260, delay: Math.min(k++, 10) * 22, easing: MO_EASE_OUT, fill: 'backwards' })
}
/** renderPage 앞뒤(블록 상자는 그때마다 새로 만들어지므로 페이지 단위로 잰다)와 renderBlocks 앞뒤(블록만 다시 그릴 때).
 *  같은 페이지를 다시 그릴 때만 — 페이지를 옮기면 페이지 들어오기가 따로 있다. 상자마다 마지막으로 그린 페이지를 기억한다. */
function moPageBefore(box) { return box && box.firstChild ? moFlipFrom([box], MO_PAGE_ITEMS, moItemKey) : null }
function moPageAfter(box, from) {
  const p = curPage(), id = p ? p.id : '', was = MO.drawn.get(box)
  MO.drawn.set(box, id)
  if (was === id) moFlipTo(from, [box], MO_PAGE_ITEMS, moItemKey)
}
const moBlocksBefore = moPageBefore, moBlocksAfter = moPageAfter
/** 다시 그리지 않고 페이지 일부만 고칠 때(change): 바뀐 만큼 남은 것은 미끄러지고 새것은 떠오른다 */
function moPageShift(box, change) {
  const from = moOn() && box && box.isConnected ? moFlipFrom([box], MO_PAGE_ITEMS, moItemKey) : null
  change()
  if (from) moFlipTo(from, [box], MO_PAGE_ITEMS, moItemKey)
}
/** refreshDb 앞뒤: 데이터베이스 하나만 다시 그릴 때(보기 바꾸기 · 정렬 · 필터 · 그룹 · 하위 항목 펼침) */
function moDbRefresh(el, redraw) {
  if (!moOn()) return redraw()
  const view = el.dataset.view
  const from = moFlipFrom([el], MO_ROWS, moItemKey)
  const next = redraw()
  const body = next.querySelector(':scope > .db-body')
  // 행이 없는 보기(차트, 양식, 빈 결과)는 본문 전체를 전환한다.
  if (view !== next.dataset.view && body && (!from || !body.querySelector(MO_ROWS))) moEnter(body)
  else moFlipTo(from, [next], MO_ROWS, moItemKey)
}

function moEnter(el, offset = 6) {
  if (moOn() && el) moAnim(el, [{ opacity: 0, translate: `${offset}px 0` }, { opacity: 1, translate: '0 0' }], { duration: 240, easing: MO_EASE_OUT })
}
/** fn(고치고 다시 그리기) 동안은 자리 옮김(FLIP)을 건너뛴다. 바뀐 것이 스스로 움직이고(열 맞춤의 너비) 둘레는 그 배치를
 *  매 프레임 그대로 따라가는 때 — 아니면 아래 블록이 끝 자리 기준의 미끄러짐과 줄어드는 높이를 겹쳐, 내려갔다 올라온다. */
function moStill(fn) { MO.still = true; try { return fn() } finally { MO.still = false } }
/** 열 너비를 정해 다시 그린 뒤(경계 더블클릭 맞춤): 그 열의 칸들이 이전 너비(from)에서 새 너비(to)로 늘거나 준다.
 *  props는 움직일 너비 속성(단순 표는 칸의 min/max-width도 함께). onlyVisible이면 화면 안의 줄(칸의 부모)만 움직인다 —
 *  데이터베이스 표는 줄마다 따로 놓이므로 그래도 어긋나지 않고, 화면 밖에서 그리기를 건너뛴 행을 깨우지 않는다.
 *  단순 표는 한 열을 칸들이 함께 정하므로 모두 움직인다. */
function moColWidth(cells, from, to, { props = ['width'], onlyVisible = false } = {}) {
  if (!moOn() || !(Math.abs(to - from) >= 1)) return
  const frame = (w) => Object.fromEntries(props.map((p) => [p, w + 'px'])), vh = innerHeight
  for (const c of cells) {
    if (onlyVisible) { const r = (c.parentElement || c).getBoundingClientRect(); if (r.bottom < -40 || r.top > vh + 40) continue }
    moAnim(c, [frame(from), frame(to)], { duration: 300, easing: MO_EASE_OUT })
  }
}

// 배지의 너비는 그대로 두고, 줄의 높이와 배지의 위치·투명도만 전환한다.
function moDbChips(box, group, opening) {
  const groups = Array.from(box.children)
  const show = new Set(groups.filter((el) => el === group ? opening : !el.hidden && !el.inert))
  const enabled = moOn()
  const bounds = (el, rect) => {
    const style = getComputedStyle(el)
    return { height: rect.height + 'px', paddingTop: el.hidden ? '0px' : style.paddingTop,
      paddingBottom: el.hidden ? '0px' : style.paddingBottom, overflow: 'clip' }
  }
  const origin = box.getBoundingClientRect()
  const before = enabled ? bounds(box, origin) : null
  const previous = new Map()
  if (enabled) for (const el of groups) {
    if (!el.hidden) previous.set(el, { rect: el.getBoundingClientRect(), opacity: getComputedStyle(el).opacity })
  }
  const id = 'db-chips-toggle'
  for (const el of [box, ...groups]) for (const animation of el.getAnimations()) {
    if (animation.id === id) animation.cancel()
  }
  for (const el of groups) {
    el.hidden = !show.has(el)
    el.inert = el.hidden
  }
  box.hidden = !show.size
  if (!enabled) return
  const after = bounds(box, box.getBoundingClientRect())
  const animate = (el, frames, finish) => {
    const animation = moAnim(el, frames, { duration: 200, easing: 'ease-in-out', fill: 'both' })
    if (!animation) { if (finish) finish(); return }
    animation.id = id
    animation.onfinish = () => {
      if (animation.playState !== 'finished') return
      if (finish) finish()
      animation.cancel()
    }
    return animation
  }
  let resize
  if (before.height !== after.height || before.paddingTop !== after.paddingTop) {
    box.hidden = false
    resize = animate(box, [before, after], () => { box.hidden = !show.size })
  }
  const target = box.getBoundingClientRect()
  for (const el of groups) {
    const was = previous.get(el)
    if (show.has(el)) {
      const now = el.getBoundingClientRect()
      const offset = was ? `${was.rect.left - now.left}px ${was.rect.top - now.top}px` : '0 -4px'
      if (!was || offset !== '0px 0px' || was.opacity !== '1') {
        animate(el, [{ opacity: was?.opacity ?? 0, translate: offset }, { opacity: 1, translate: '0 0' }])
      }
    } else if (was) {
      const frame = { position: 'absolute', width: was.rect.width + 'px', height: was.rect.height + 'px',
        left: was.rect.left - origin.left + 'px', top: was.rect.top - target.top + 'px' }
      el.hidden = false
      animate(el, [{ ...frame, opacity: was.opacity, translate: '0 0' }, { ...frame, opacity: 0, translate: '0 -4px' }],
        () => { el.hidden = true })
    }
  }
  return resize
}

// 고정 창이 차지하는 너비를 본문과 함께 움직인다. 화면을 덮는 창은 자체 애니메이션을 쓴다.
function moDrawerSpace(el, content, opening) {
  if (!moOn() || getComputedStyle(el).position !== 'relative') return
  const width = el.offsetWidth
  if (!width) return
  const current = (node) => {
    const active = node.getAnimations().find((a) => a.id === 'mo-drawer-space')
    if (!active) return 0
    const margin = parseFloat(getComputedStyle(node).marginRight) || 0
    active.cancel()
    return margin
  }
  const remaining = opening ? current(content) : current(el)
  const target = opening ? el : content
  const margin = (remaining + (opening ? -width : width)) + 'px'
  const animation = moAnim(target, [{ marginRight: margin }, { marginRight: '0px' }], { duration: 240, easing: MO_EASE_OUT })
  if (animation) animation.id = 'mo-drawer-space'
}
/** renderTree 앞뒤: 펼치고 접으면 아래 줄이 미끄러지고 새 줄이 떠오른다 */
const moTreeKey = (el) => el.dataset.id
function moTreeBefore() { return ui.tree && ui.tree.firstChild ? moFlipFrom([ui.tree], '.tnode[data-id]', moTreeKey) : null }
function moTreeAfter(from) { if (from) moFlipTo(from, [ui.tree], '.tnode[data-id]', moTreeKey) }

// 접히는 행이 차지하던 높이를 줄여 아래 행이 빈 공간으로 튀지 않게 한다.
const MO_TREE_FOLD = new WeakMap()
function moTreeFold(anchor, redraw) {
  if (!moOn() || !anchor) return redraw()
  const root = anchor.closest('.tree, .side-sec') // 페이지 트리, 또는 구획 상자(머리 줄 + 줄들 · 페이지 구획은 머리 줄 + 트리)
  if (!root) return redraw()
  const section = anchor.classList.contains('side-label')
  const level = (row) => Number(row.style.getPropertyValue('--d'))
  const branch = (head) => {
    const rows = []
    for (let row = head.nextElementSibling; row?.matches(section ? '.tnode, .tree, .side-more' : '.tnode') && (section || level(row) > level(head)); row = row.nextElementSibling) rows.push(row)
    return rows
  }
  const arrow = (head) => head.querySelector(section ? '.fold .icn' : '.tw .icn')
  const before = arrow(anchor)
  const angle = before && getComputedStyle(before).transform
  const pending = MO_TREE_FOLD.get(root)
  const reversing = pending?.anchor === anchor
  const height = reversing ? pending.box.getBoundingClientRect().height : null
  const opacity = reversing ? Number(getComputedStyle(pending.box).opacity) : null
  const scroller = root.closest('.side-scroll') || root, scroll = scroller.scrollTop
  pending?.finish()
  const index = Array.from(root.children).indexOf(anchor)
  const old = branch(anchor)
  redraw()
  const head = root.children[index]
  if (!head) return
  const icon = arrow(head)
  if (icon && angle) {
    const transform = getComputedStyle(icon).transform
    if (angle !== transform) moAnim(icon, [{ transform: angle }, { transform }], { duration: 240, easing: MO_EASE_OUT })
  }
  const opening = old.length === 0
  const rows = opening ? branch(head) : old
  if (!rows.length) return
  const box = h('div', { class: 'mo-tree-branch' })
  if (!opening) {
    box.inert = true
    box.setAttribute('aria-hidden', 'true')
    for (const row of rows) { delete row.dataset.id; delete row.dataset.fav }
  }
  head.after(box)
  box.append(...rows)
  const size = box.offsetHeight + 'px'
  const from = height === null ? (opening ? '0px' : size) : height + 'px'
  const animation = moAnim(box, [
    { height: from, opacity: opacity ?? (opening ? 0 : 1) },
    { height: opening ? size : '0px', opacity: opening ? 1 : 0 },
  ], { duration: 240, easing: MO_EASE_OUT })
  const finish = () => {
    if (MO_TREE_FOLD.get(root)?.box !== box) return
    MO_TREE_FOLD.delete(root)
    if (opening) box.replaceWith(...rows); else box.remove()
    animation?.cancel()
  }
  MO_TREE_FOLD.set(root, { anchor: head, box, finish })
  if (animation) animation.onfinish = animation.oncancel = finish
  else finish()
  scroller.scrollTop = scroll
}

// ---- 사이드바 열고 닫기 ---------------------------------------------------------------------------
// 사이드바 자체의 왼쪽 여백(margin-left)을 0 ↔ -너비로 움직인다. 본문은 남은 너비를 따라 매 프레임 다시 놓이므로,
// 가운데 정렬된 글(사이드바 너비의 절반만 움직인다) · 전체 너비 글 · 위 막대 · 커버가 저마다 제 속도로 이어서 움직인다.
// (본문 전체를 사이드바 너비만큼 옮기면 가운데 정렬일 때 첫 프레임에 절반만큼 튄다.)
// 닫는 동안은 mo-side-leaving으로 숨김(display:none)을 미뤄 그려 둔다. 좁은 창에서 본문을 덮는 사이드바도 같은 식으로 빠진다.
function moSide(apply) {
  if (!moOn() || !ui.sidebar) return apply()
  const sb = ui.sidebar, wasHidden = document.body.classList.contains('side-hidden')
  const from = MO.side ? getComputedStyle(sb).marginLeft : null // 움직이는 중에 다시 누르면 지금 자리에서
  if (MO.side) { MO.side.cancel(); MO.side = null }
  sb.classList.remove('mo-side-leaving')
  const w = wasHidden ? 0 : sb.getBoundingClientRect().width
  apply()
  const nowHidden = document.body.classList.contains('side-hidden')
  if (nowHidden === wasHidden) return
  const opts = { duration: 340, easing: MO_DRAWER }
  let a
  if (nowHidden) {
    if (!w) return
    sb.classList.add('mo-side-leaving')
    a = moAnim(sb, [{ marginLeft: from || '0px' }, { marginLeft: -w + 'px' }], opts)
  } else {
    a = moAnim(sb, [{ marginLeft: from || -sb.getBoundingClientRect().width + 'px' }, { marginLeft: '0px' }], opts)
  }
  if (!a) { sb.classList.remove('mo-side-leaving'); return }
  MO.side = a
  a.onfinish = () => { if (MO.side === a) MO.side = null; sb.classList.remove('mo-side-leaving') }
}
// ---- 접힌 사이드바 엿보기 ---------------------------------------------------------------------------
// 본문 위에 뜬 사이드바(body.side-peek)는 왼쪽에서 서랍처럼 미끄러져 나오고, 들어갈 때는 짧게 빠진다.
// 빠지는 동안은 mo-peek-leaving으로 숨김을 미뤄 그려 둔다. 움직이는 중에 다시 열거나 닫으면 지금 자리에서 이어 간다.
// animate가 거짓이면(그 자리에 붙이기 · 좁은 창) 움직이던 것을 멈추고 바로 바꾼다.
function moSidePeek(apply, animate = true) {
  const sb = ui.sidebar, was = document.body.classList.contains('side-peek')
  const from = MO.sidePeek ? getComputedStyle(sb).translate : 'none'
  if (MO.sidePeek) { MO.sidePeek.cancel(); MO.sidePeek = null }
  sb.classList.remove('mo-peek-leaving')
  apply()
  const now = document.body.classList.contains('side-peek')
  if (now === was || !animate || !moOn()) return
  const away = 'calc(-100% - 16px) 0', here = from === 'none' ? null : from
  if (!now) sb.classList.add('mo-peek-leaving')
  const a = now ? moAnim(sb, [{ translate: here || away }, { translate: '0 0' }], { duration: 300, easing: MO_DRAWER })
    : moAnim(sb, [{ translate: here || '0 0' }, { translate: away }], { duration: 180, easing: MO_EASE_OUT })
  if (!a) { sb.classList.remove('mo-peek-leaving'); return }
  MO.sidePeek = a
  a.onfinish = () => { if (MO.sidePeek === a) MO.sidePeek = null; sb.classList.remove('mo-peek-leaving') }
}
/** 옆 창 · 가운데 창을 닫을 때: 그 자리에 사본을 두고 사라지게 한다(db-peek.js dropPeek) */
function moPeekOut(el) {
  MO.peekShut = true // 뒤 페이지는 이미 보이던 것 — 다음 그리기에서 '페이지 들어오기'를 하지 않는다
  if (moOn() && el && el.isConnected) { const r = el.getBoundingClientRect(); if (r.width) moGhost(el, r) }
}
