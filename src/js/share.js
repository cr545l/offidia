// ===================================================================
// 공유(노션의 공유 단추처럼): 상단 바의 [공유] 단추 → 팝오버에서 기기 간 동기화(sync-p2p.js)의 방을 열고 · 들어가고 · 나간다.
// 노션 팝오버의 자리에 맞춘다: 초대 줄 = 받은 방 코드로 들어가기, 사용자 목록 = 이 기기와 이어진 기기,
// 일반 사용 권한 = 이 기기만(공유 안 함) ↔ 링크나 코드가 있는 모든 기기(방), 아래 줄 = 연결 설정 · 링크 복사.
// 링크는 로컬 파일 · 앱에서 연 문서도 공식 페이지로 낸다(p2pLink): 받는 쪽은 내려받거나 설치하지 않고 브라우저에서 연다.
// ===================================================================
const SHARE = { draft: '', qr: false } // draft: 쓰던 방 코드(다시 그려도 남게) · qr: QR 코드를 펼쳤다

/** 상단 바의 단추: 언제나 지구본(사용자 지정). 방에 들어가 있으면 파랑, 기기와 이어지면 초록과 이어진 기기 수 */
function shareBtnPaint() {
  const b = ui.shareBtn
  if (!b) return
  const on = !!P2P.code, n = on ? p2pReadyPeers().length : 0
  b.classList.toggle('on', on)
  b.classList.toggle('live', n > 0)
  b.title = !on ? tt('다른 기기와 이 문서를 실시간으로 함께 편집합니다') : n ? tt('기기 {n}대와 동기화 중', { n }) : tt('기기 간 동기화: 다른 기기를 기다리는 중')
  b.replaceChildren(...[svgIcon('globe'), h('span', { class: 'sh-lbl' }, tt('공유')), n && h('span', { class: 'sh-n' }, String(n))].filter(Boolean))
}
function openShare(anchor = ui.shareBtn) {
  const opened = openPop(anchor, shareBuild, { cls: 'share-pop' })
  if (!opened) return
  // 노션처럼 단추의 끝 쪽에 맞춘다(placePop은 시작 쪽에 맞춘다)
  const r = anchor.getBoundingClientRect(), w = opened.el.offsetWidth
  opened.el.style.left = Math.max(8, Math.min(innerWidth - w - 8, UI_RTL ? r.left : r.right - w)) + 'px'
  P2P.views.add(shareRepaint)
}
/** 방의 상태가 바뀌면(sync-p2p.js p2pPaint) 떠 있는 팝오버를 다시 그린다. 코드 칸에 쓰는 중이면 건드리지 않는다 */
function shareRepaint() {
  if (!pop || !pop.el.classList.contains('share-pop')) { P2P.views.delete(shareRepaint); return }
  const a = document.activeElement
  if (a && pop.el.contains(a) && a.matches('input')) return
  rebuildPop()
}
/** 공유 시작: 새 방을 연다. 코드는 p2pStart가 곧바로 정하므로 링크를 바로 복사할 수 있다(클릭 안에서) */
function shareStart() {
  const run = p2pStart(p2pNewCode(), false)
  run.catch((err) => toast(err.message, 5000))
  return run
}
function shareCopyLink() {
  const fresh = !P2P.code
  if (fresh) shareStart()
  if (!P2P.code) return
  void navigator.clipboard.writeText(p2pLink())
  toast(fresh ? tt('공유를 시작하고 링크를 복사했습니다') : tt('링크를 복사했습니다'))
}
async function shareJoin(raw) {
  const code = p2pNormCode(raw)
  if (!p2pValidCode(code)) { toast(tt('방 코드가 올바르지 않습니다')); return }
  SHARE.draft = ''
  try { await p2pStart(code, true) } catch (err) { toast(err.message, 5000) }
}
/** 일반 사용 권한: 이 기기만 ↔ 링크나 코드가 있는 모든 기기 */
function shareAccessMenu(anchor) {
  const on = !!P2P.code
  openMenu(anchor.getBoundingClientRect(), [
    { label: tt('이 기기만'), icon: 'lock', checked: !on, hint: on ? tt('방에서 나가기') : '', action: () => { if (on) p2pStop(true) } },
    { label: tt('링크나 코드가 있는 모든 기기'), icon: 'globe', checked: on, action: () => { if (!on) shareStart() } },
  ], { keyboard: true, cls: 'share-access-menu' })
}
function shareBuild() {
  const ok = p2pAvailable(), on = !!P2P.code
  const peers = [...P2P.peers.values()], ready = peers.filter((p) => p.state === 'ready')
  const box = h('div', { class: 'sh' })
  box.append(h('div', { class: 'sh-head' }, h('span', { class: 'sh-tab' }, tt('공유'))))
  if (!ok) box.append(h('p', { class: 'sh-na' }, tt('이 브라우저(또는 http 주소)에서는 기기 간 동기화를 쓸 수 없습니다')))
  if (!on) {
    // 초대 줄 자리: 다른 기기에서 받은 방 코드로 들어가기
    const inp = h('input', { type: 'text', class: 'sh-code-in', placeholder: tt('다른 기기에서 받은 방 코드'), autocomplete: 'off', spellcheck: 'false',
      'aria-label': tt('방 코드'), disabled: !ok, value: SHARE.draft })
    inp.addEventListener('input', () => { SHARE.draft = inp.value })
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void shareJoin(inp.value) } })
    box.append(h('div', { class: 'sh-join' }, inp, h('button', { type: 'button', class: 'xb primary', disabled: !ok, onclick: () => void shareJoin(inp.value) }, tt('들어가기'))))
  } else {
    const link = p2pLink()
    let qr = null
    if (SHARE.qr) { try { qr = qrSvg(link, 3) } catch { /* 너무 길다 */ } }
    box.append(h('div', { class: 'sh-room' },
      h('div', { class: 'sh-code-row' }, h('code', { class: 'sh-code' }, p2pShowCode(P2P.code)),
        h('button', { type: 'button', class: 'xb', onclick: () => { void navigator.clipboard.writeText(p2pShowCode(P2P.code)); toast(tt('방 코드를 복사했습니다')) } }, tt('코드 복사')),
        h('button', { type: 'button', class: 'xb' + (SHARE.qr ? ' on' : ''), 'aria-pressed': String(SHARE.qr), onclick: () => { SHARE.qr = !SHARE.qr; rebuildPop() } }, tt('QR 코드'))),
      qr && h('div', { class: 'sh-qr', title: link }, qr),
      h('small', { class: 'sh-hint' }, tt('링크나 QR을 받은 기기는 설치 없이 브라우저에서 바로 열어 함께 편집합니다. offidia를 연 기기라면 이 코드를 넣어도 됩니다.'))))
  }
  // 사용자 목록 자리: 이 기기(나)와 방의 기기들
  const who = (name, me, state) => h('div', { class: 'sh-peer ' + state }, h('span', { class: 'sh-av' }, svgIcon('monitor')),
    h('span', { class: 'sh-name' }, name, me ? h('span', { class: 'sh-me' }, ' ' + tt('(나)')) : null),
    h('small', null, me ? tt('이 기기') : state === 'ready' ? tt('이어짐') : tt('잇는 중…')))
  const relays = on && P2P.sig ? P2P.sig.relays() : []
  box.append(h('div', { class: 'sh-peers' }, who(p2pDeviceName(), true, 'me'), ...peers.map((p) => who(p.name || tt('기기'), false, p.state)),
    on && !ready.length ? h('small', { class: 'sh-wait' }, tt('다른 기기를 기다리는 중…') + ' · ' + tt('신호 릴레이 {up}/{all}개에 이어짐', { up: relays.filter((r) => r.up).length, all: relays.length })) : null,
    P2P.err && on && !ready.length ? h('small', { class: 'p2p-err' }, P2P.err) : null))
  // 일반 사용 권한
  const acc = h('button', { type: 'button', class: 'sh-acc-btn', disabled: !ok, 'aria-haspopup': 'menu', onclick: (e) => shareAccessMenu(e.currentTarget) },
    on ? tt('링크나 코드가 있는 모든 기기') : tt('이 기기만'), svgIcon('chevron-down'))
  box.append(h('div', { class: 'sh-sec' }, tt('일반 사용 권한')),
    h('div', { class: 'sh-acc' + (on ? ' on' : '') }, h('span', { class: 'sh-acc-ic' }, svgIcon(on ? 'globe' : 'lock')),
      h('div', null, acc, h('small', null, on ? tt('링크나 방 코드를 받은 기기는 누구나 들어와 이 문서를 함께 편집할 수 있습니다.') : tt('다른 기기와 공유하지 않습니다.')))))
  // 아래 줄: 연결 설정(신호 릴레이) · 링크 복사
  box.append(h('div', { class: 'sh-foot' },
    h('button', { type: 'button', class: 'sh-set', onclick: () => { closePop(); openSettings('p2p') } }, svgIcon('settings'), tt('연결 설정')),
    h('button', { type: 'button', class: 'xb sh-copy', disabled: !ok, onclick: shareCopyLink }, svgIcon('link'), tt('링크 복사'))))
  return box
}
