// ---- 명령 (Ctrl+P 검색 창에서 >로 시작) ----------------------------------------------------------
// 옵시디언 · VS Code의 명령 팔레트처럼 검색 창(Ctrl+P)에 >를 치면 앱 명령을 이름으로 찾아 실행한다(search.js).
//  - 단축키가 있는 명령은 오른쪽에 그 키를 보인다(단축키 도움말 SHORTCUTS와 같은 글이고, 맥에서는 ⌘ · ⌥로 바뀐다).
//  - id는 영어 낱말이라 화면 언어가 무엇이든 영어로도 찾을 수 있다(예: >reveal).
//  - 돌고 있는 플러그인의 명령(commands.add)이 뒤에 붙는다. 아래 줄에 플러그인 이름을 보인다.
// 실행은 검색 창을 닫은 뒤에 한다(창을 여는 명령이 검색 창에 막히지 않게).
function appCommands() {
  const c = (id, label, o, run) => ({ id, label, icon: o.icon, keys: o.keys || '', sub: '', run })
  const list = [
    c('reveal-in-sidebar', tt('사이드바에서 지금 페이지 찾기'), { icon: 'locate-fixed' }, () => revealCurPage()),
    c('new-page', tt('새 페이지'), { icon: 'square-pen', keys: 'Ctrl+Alt+N' }, () => sideNewPage()),
    c('open-in-new-window', tt('새 창에서 열기'), { icon: 'arrow-up-right', keys: 'Ctrl+Alt+Shift+N' }, () => openPageWindow()),
    c('go-to-parent', tt('상위 페이지로'), { icon: 'arrow-up', keys: 'Ctrl+Shift+U' }, () => goParent()),
    c('toggle-edit-mode', tt('편집 모드 켜기/끄기'), { icon: 'pencil', keys: 'Ctrl+Alt+E' }, () => toggleEditMode()),
    c('toggle-sidebar', tt('사이드바 열기/닫기'), { icon: 'panel-left', keys: 'Ctrl+\\' }, () => toggleSidebar()),
    c('toggle-right-sidebar', tt('오른쪽 사이드바 열기/닫기'), { icon: 'panel-right', keys: 'Ctrl+Alt+B' }, () => rsToggle()),
    c('show-outline-table-of-contents', tt('목차 보기'), { icon: 'list' }, () => rsOpen('toc')),
    c('show-backlinks', tt('백링크 보기'), { icon: 'arrow-down-left' }, () => rsOpen('links')),
    c('show-tags', tt('태그 보기'), { icon: 'tag' }, () => rsOpen('tags')),
    c('toggle-all-toggles', tt('모든 토글 펼치기/접기'), { icon: 'chevrons-up-down', keys: 'Ctrl+Alt+T' }, () => toggleAllToggles()),
    c('toggle-dark-mode', tt('다크 모드 전환'), { icon: 'moon', keys: 'Ctrl+Shift+L' }, () => toggleTheme()),
    c('save', tt('바로 저장'), { icon: 'save', keys: 'Ctrl+S' }, () => saveNow()),
    c('version-history', tt('버전 기록'), { icon: 'history', keys: 'Ctrl+Alt+H' }, () => openHistory()),
    c('save-version', tt('지금 버전 저장'), { icon: 'history', keys: 'Ctrl+Alt+S' }, () => saveVersionNow()),
    c('ai-chat', tt('AI 채팅 열기/닫기'), { icon: 'sparkles', keys: 'Ctrl+J' }, () => aiChatToggle()),
    c('library', tt('라이브러리'), { icon: 'library' }, () => openLibrary()),
    c('tasks', tt('할 일', null, '할 일 모음'), { icon: 'list-checks' }, () => openTasks()),
    c('trash', tt('휴지통'), { icon: 'trash-2' }, () => openTrash()),
    c('import', tt('가져오기'), { icon: 'download' }, () => openImportDialog()),
    c('export-page', tt('내보내기…'), { icon: 'upload' }, () => openExportDialog(S.pageId)),
    c('settings', tt('설정'), { icon: 'settings', keys: 'Ctrl+,' }, () => openSettings()),
    c('keyboard-shortcuts', tt('단축키 도움말'), { icon: 'keyboard', keys: 'Ctrl+Shift+/' }, () => openShortcutHelp()),
  ]
  for (const host of PLR.hosts.values()) for (const p of host.cmds) {
    list.push({ id: 'plugin ' + p.id, label: p.name, icon: 'puzzle', sub: host.rec.manifest.name, keys: p.hotkey ? plgHotkeyLabel(p.hotkey) : '',
      run: () => plgRunCommand(host.rec.id, p.id) })
  }
  return list
}
/** 명령 찾기: 낱말이 모두 이름 · id · 플러그인 이름에 들어 있는 것. 이름이 검색어로 시작하면 앞으로, 그다음은 이름에 든 것, 나머지는 차례대로 */
function findCommands(q) {
  const terms = str(q).trim().toLowerCase().split(/\s+/).filter(Boolean)
  const all = appCommands()
  if (!terms.length) return { terms, list: all }
  const whole = terms.join(' ')
  const hits = all.map((cmd, i) => {
    const label = cmd.label.toLowerCase(), hay = label + ' ' + cmd.id.replace(/-/g, ' ').toLowerCase() + ' ' + cmd.sub.toLowerCase()
    return terms.every((t) => hay.includes(t)) ? { cmd, i, rank: label.startsWith(whole) ? 0 : label.includes(whole) ? 1 : 2 } : null
  }).filter(Boolean)
  hits.sort((a, b) => a.rank - b.rank || a.i - b.i)
  return { terms, list: hits.map((x) => x.cmd) }
}
