// ---- 단축키: 전역 분기와 도움말 ---------------------------------------------------
// 물리 키(e.code)로 가린다: Shift와 함께 누른 숫자·기호, 한글 입력 상태에서도 같은 키로 잡힌다.
const TURN_KEYS_SHIFT = { ...TURN_KEYS, 9: 'page' } // Ctrl+Shift+숫자 (노션 Windows)
function shortcutLabel(text) {
  if (window.Capacitor?.getPlatform?.() === 'android' || /Android/i.test(navigator.userAgent)) return text
  const platform = navigator.userAgentData?.platform || navigator.platform || ''
  return typeof text === 'string' && /Mac|iPhone|iPad/i.test(platform)
    ? text.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧')
    : text
}
function globalShortcut(e) {
  if (!(e.ctrlKey || e.metaKey) || altGrText(e)) return false // AltGr(= Ctrl+Alt)로 친 글자는 단축키가 아니다
  const c = e.code, plain = !e.altKey && !e.shiftKey, shift = e.shiftKey && !e.altKey, alt = e.altKey && !e.shiftKey
  const altShift = e.altKey && e.shiftKey
  const composing = e.isComposing || e.keyCode === 229
  const hit = (fn, leave) => {
    e.preventDefault()
    // 조합 중인 한글은 먼저 확정한다(페이지가 다시 그려지면 조합 중인 글자가 엉킨다)
    if (leave && composing && document.activeElement && document.activeElement !== document.body) document.activeElement.blur()
    fn()
    return true
  }
  if (plain && (c === 'BracketLeft' || c === 'BracketRight')) return hit(() => navStep(c === 'BracketLeft' ? -1 : 1), true)
  if (shift && c === 'KeyU') return hit(goParent, true)
  if ((shift || alt) && c === 'KeyL') return hit(toggleTheme) // Ctrl+Alt+L: Edge가 Ctrl+Shift+L(붙여넣고 검색)을 가져갈 때
  if (shift && c === 'Slash') return hit(openShortcutHelp, true)
  if (alt && c === 'KeyE') return hit(() => { if (!e.repeat) toggleEditMode() }) // 편집 ↔ 보기. 누른 채로 되풀이되는 키는 무시한다
  if (plain && c === 'Comma') return hit(() => openSettings(), true) // 노션 데스크톱 앱과 같은 키
  if (alt && c === 'KeyB') return hit(() => { if (!e.repeat) rsToggle() }) // 오른쪽 사이드바(VS Code의 보조 사이드바와 같은 키)
  if (alt && c === 'KeyT') return hit(toggleAllToggles, true)
  if (alt && X_SHORTCUT[c]) return hit(X_SHORTCUT[c], true) // 버전 기록 · 지금 버전 저장
  if (plain && c === 'KeyJ') return hit(aiChatToggle, true) // AI 채팅 (노션과 같은 키)
  // 노션의 Ctrl+N · Ctrl+Shift+N은 브라우저가 먼저 가져가서(새 창 · 시크릿 창) Alt를 더한 키로 둔다
  if (alt && c === 'KeyN') return hit(sideNewPage, true) // 새 페이지(사이드바의 +와 같다. 보기 모드면 편집으로)
  if (altShift && c === 'KeyN') return hit(openPageWindow, true) // 지금 페이지를 새 창으로
  if (S.mode !== 'edit' || composing || pageLocked()) return false
  if (plain && (c === 'Slash' || e.key === '/')) return hit(openBlockCmd)
  if (shift && /^Digit\d$/.test(c)) {
    const tg = shortcutTarget(), t = TURN_KEYS_SHIFT[c.slice(5)]
    if (!tg || !t) return false
    return hit(() => {
      if (t === 'page') turnIntoPage(tg.ids)
      else { turnInto(tg.ids, t, { focusText: !!tg.caret }); if (!tg.caret) focusSink() }
    })
  }
  return false
}
/** Ctrl+Alt+E: 상단 "✏️ 편집" / "완료" 단추와 같다(보기 → 편집은 연결 · 권한도 묻고, 편집 → 보기는 남은 변경을 저장한다).
 *  단추를 누를 때처럼 포커스를 먼저 놓는다: 조합 중인 글자가 확정되고, 열린 칸 · 문서 이름 바꾸기가 blur로 마무리된다. */
function toggleEditMode() {
  const a = document.activeElement
  if (a && a !== document.body) a.blur()
  return S.mode === 'edit' ? exitEdit() : enterEdit()
}
const SHORTCUTS = [
  [tt('이동 · 보기'), [
    [tt('편집 모드 켜기/끄기'), 'Ctrl+Alt+E'],
    [tt('페이지 검색'), tt('Ctrl+P · Ctrl+K(고른 글자가 없을 때)')], [tt('명령 실행'), tt('Ctrl+P 뒤 >')], [tt('뒤로 / 앞으로'), 'Ctrl+[ / Ctrl+]'], [tt('상위 페이지로'), 'Ctrl+Shift+U'],
    [tt('사이드바 열기/닫기'), 'Ctrl+\\'], [tt('오른쪽 사이드바 열기/닫기'), 'Ctrl+Alt+B'], [tt('사이드바: 하위 페이지까지 모두 펼치기/접기'), tt('화살표 · 구획 이름을 Alt+클릭')], [tt('사이드바: 페이지 여러 개 선택'), tt('Ctrl+클릭 / Shift+클릭')],
    [tt('다크 모드 전환'), 'Ctrl+Shift+L · Ctrl+Alt+L'], [tt('모든 토글 펼치기/접기'), 'Ctrl+Alt+T'],
    [tt('새 페이지'), 'Ctrl+Alt+N'], [tt('새 창에서 열기'), 'Ctrl+Alt+Shift+N'],
    [tt('바로 저장'), 'Ctrl+S'], [tt('설정'), 'Ctrl+,'], [tt('단축키 도움말'), 'Ctrl+Shift+/'],
    [tt('버전 기록'), 'Ctrl+Alt+H'], [tt('지금 버전 저장'), 'Ctrl+Alt+S'], [tt('AI 채팅 열기/닫기'), 'Ctrl+J'],
  ]],
  [tt('블록', null, 'keys'), [
    [tt('블록 명령(전환 · 색 · 삭제…) 걸러 고르기'), 'Ctrl+/'], [tt('슬래시 명령'), '/'], [tt('페이지 링크'), tt('[[ 또는 @')],
    [tt('색 바꾸기'), tt('/빨강 · /파랑 배경 · /기본')], [tt('날짜 · 알림'), tt('@오늘 · @내일 · @2026-12-25')], [tt('이모지'), tt(': + 이름 (예: :smile:)')],
    [tt('텍스트로'), 'Ctrl+Shift+0 · Ctrl+Alt+0'], [tt('제목 1 · 2 · 3'), 'Ctrl+Shift+1~3 · Ctrl+Alt+1~3'], [tt('할 일'), 'Ctrl+Shift+4 · Ctrl+Alt+4'],
    [tt('글머리 기호 목록'), 'Ctrl+Shift+5 · Ctrl+Alt+5'], [tt('번호 매기기 목록'), 'Ctrl+Shift+6 · Ctrl+Alt+6'], [tt('토글'), 'Ctrl+Shift+7 · Ctrl+Alt+7'],
    [tt('코드'), 'Ctrl+Shift+8 · Ctrl+Alt+8'], [tt('하위 페이지로'), 'Ctrl+Shift+9'],
    [tt('들여쓰기 / 내어쓰기'), 'Tab / Shift+Tab'], [tt('블록 위·아래로 옮기기'), 'Ctrl+Shift+↑ / ↓'], [tt('블록 복제'), 'Ctrl+D'], [tt('댓글'), 'Ctrl+Shift+M'],
    [tt('할 일 체크 · 토글(목록·제목) 펼치기'), 'Ctrl+Enter'], [tt('지금 블록 선택'), 'Esc'], [tt('선택을 위·아래로 늘리기'), 'Shift+↑ / ↓'], [tt('모든 블록 선택'), tt('Ctrl+A 두 번')],
    [tt('표: 다음 칸 / 이전 칸 · 아래 칸'), 'Tab / Shift+Tab · Enter'],
    [tt('표: 칸 범위 선택'), tt('칸에서 끌기 · Shift+클릭 · Shift+화살표')], [tt('고른 칸 비우기 · 복사 · 붙여넣기'), 'Delete · Ctrl+C · Ctrl+V'],
    [tt('고른 칸 색'), tt('오른쪽 클릭')],
  ]],
  [tt('데이터베이스'), [
    [tt('행 선택 / 범위 선택'), tt('Ctrl+클릭 / Shift+클릭')], [tt('여러 행 선택'), tt('표 왼쪽 빈 곳에서 끌기')], [tt('고른 행 삭제'), 'Delete'], [tt('행 선택 해제 · 열린 창 닫기'), 'Esc'],
    [tt('표: 칸 범위 선택'), tt('칸에서 끌기 · Shift+클릭 · Shift+화살표')], [tt('고른 칸을 처음 고른 칸 값으로 채우기'), 'Ctrl+D'],
    [tt('고른 칸 비우기 · 복사 · 붙여넣기'), 'Delete · Ctrl+C · Ctrl+V'],
    [tt('창에서 이전 / 다음 행'), 'Ctrl+Shift+K / Ctrl+Shift+J'],
  ]],
  [tt('글자', null, 'keys'), [
    [tt('굵게 · 기울임 · 밑줄'), 'Ctrl+B · Ctrl+I · Ctrl+U'], [tt('취소선'), 'Ctrl+Shift+S · Ctrl+Shift+X'], [tt('코드'), 'Ctrl+E'], [tt('형광펜'), 'Ctrl+Shift+H'], [tt('링크'), 'Ctrl+K'],
    [tt('수식(고른 글자를 TeX 수식으로 · 수식 편집)'), tt('Ctrl+Shift+E · $$식$$')],
    [tt('실행 취소 / 다시 실행'), 'Ctrl+Z / Ctrl+Shift+Z · Ctrl+Y'],
    [tt('자동 바꿈 (→ ← ↔ ⇒ —)'), '->  <-  <->  =>  --'], [tt('자동 바꿈 되돌리기'), tt('바로 Backspace 또는 Ctrl+Z')],
  ]],
]
function openShortcutHelp() {
  if ($('.modal-back')) return
  closePop()
  const mobile = window.offidiaMobile || /Android|iPhone|iPad/i.test(navigator.userAgent)
  const windows = /Win/i.test(navigator.userAgentData?.platform || navigator.platform || '')
  modal({ title: tt('단축키'), body: h('div', { class: 'keys' },
    mobile && h('p', { class: 'keys-note' }, tt('사이드바의 검색과 상단 편집 버튼은 터치로 사용할 수 있습니다. 아래 조합 키는 외장 키보드용이며, / 명령과 @ 멘션은 화면 키보드에서도 입력할 수 있습니다.')),
    SHORTCUTS.flatMap(([name, rows]) => [h('h3', null, name),
      ...rows.map(([what, keys]) => h('div', { class: 'kr' }, h('span', null, what), h('span', null, shortcutLabel(keys))))]),
    windows && h('p', { class: 'keys-note' }, tt('Windows 입력기가 Ctrl+Shift+0을, Edge가 Ctrl+Shift+L · Ctrl+Shift+S를 먼저 가져가면 함께 적힌 다른 키(Ctrl+Alt+0 · Ctrl+Alt+L · Ctrl+Shift+X)를 쓰세요.'))),
  actions: [{ label: tt('닫기'), value: true, primary: true }] })
}
/** ⋯ 메뉴에 덧붙는 항목: 즐겨찾기(페이지 묶음). 설정(테마 · 단축키 · 언어 · AI 프로바이더 · 업데이트)은 설정 창에 있다(settings.js). */
function moreMenuFav() {
  const p = curPage()
  return S.mode === 'edit' && p ? { label: isFav(p) ? tt('즐겨찾기에서 제거') : tt('즐겨찾기에 추가'), icon: isFav(p) ? '★' : '☆', action: () => toggleFav(p.id) } : null
}

