// ===================================================================
// G. 모드, 저장, 임시본, 대화상자, 검색, 전역 이벤트, 부팅, 스크립트 API
// ===================================================================
const modeKey = () => 'offidia:mode:' + S.doc.docId
function setMode(m) {
  if (S.mode === m) return
  endRun(); closeMenu(); closePop(); hideFmt(); hideLinkPop(); closeLinkEdit(); clearBlockSel(); hideGutter()
  S.mode = m
  // 파일에 연결된 편집만 기억한다: 다음에 열 때 권한이 살아 있으면 바로 편집 모드로 이어진다
  lsSet(modeKey(), m === 'edit' && (F.handle || window.offidiaMobile) ? 'edit' : null)
  renderAll()
  updateFmt() // 아래에 고정한 서식 도구는 편집 모드에만 보인다
  if (m === 'edit') setTimeout(() => repeatTick(), 0) // 반복 템플릿: 보기 모드 동안 미룬 회차(db-template-repeat.js)
}
async function enterEdit() {
  if (S.mode === 'edit') return
  if (window.offidiaMobile && !F.handle) { await window.offidiaMobile.enterEdit(); if (S.mode === 'edit') p2pEditNote(); return }
  if (F.handle) { setMode('edit'); p2pEditNote(); return }
  // 기기 간 동기화 방에 들어가 있다: 방의 기기들과 함께 고치는 것이 이 편집이다. 저장 대상(파일 · 클라우드 · 서버)을 따로 묻지 않는다.
  // 이 기기에도 저장하려면 상태 표시를 눌러 잇는다(sync-p2p.js)
  if (P2P.code) { setMode('edit'); p2pEditNote(); return }
  if (cloudLink()) { // 클라우드에 이어 둔 파일
    if (cloudDraftPending()) { toast(tt('위의 임시본을 복구하거나 버리면 클라우드에 다시 연결합니다'), 5000); setMode('edit'); return }
    if (cloudResuming) { // 이미 잇는 중이다(띠에서 [연결]을 눌렀거나 자동 연결): 그것을 기다린다. 못 이어도 편집은 임시본으로 이어간다
      const r = await cloudResuming.done
      if (r === null) return // 띠의 [중단]을 눌렀다: 보기 모드에 머문다
      if (!r && !F.handle) toast(tt('클라우드에 연결하지 못해 편집 내용은 이 브라우저에 임시로 보관됩니다. 상태 표시를 눌러 다시 연결하세요.'), 5000)
      setMode('edit')
      return
    }
    // 묻지 않고 다시 잇지 않는다: 이으면 화면이 클라우드의 내용으로 바뀌는데, 다른 문서를 가져오려고 편집을 켰을 수도 있다.
    // 연결 안내에서 고른다 — 그 클라우드 파일에 다시 연결(기본) · 연결 없이 편집 · 다른 저장 대상(파일 · 서버)
    if ((await connectFlow('edit')) !== null) setMode('edit')
    return
  }
  // http(s)로 연 페이지: 그 서버가 WebDAV 쓰기를 받으면 서버의 이 파일에 잇는다(sync-dav.js). 로그인이 필요하면 이때 브라우저가 묻는다
  if (await davDetect(true)) {
    if (!davOff() && (await davConnect(true))) { setMode('edit'); return }
    if ((await connectFlow('edit', true)) !== null) setMode('edit') // 연결을 끊어 두었거나 잇지 못했다: 연결 안내에서 고른다
    return
  }
  if (!hasFsa) {
    setMode('edit')
    toast(navigator.brave ? tt('Brave는 파일에 직접 쓰는 기능을 기본으로 꺼 둡니다. brave://flags/#file-system-access-api 를 켜고 브라우저를 다시 시작하면 이 HTML 파일에 바로 저장됩니다. 그 전에는 Ctrl+S로 새 파일을 내려받으세요.')
      : tt('이 브라우저는 파일에 직접 쓸 수 없습니다. 문서 메뉴에서 클라우드에 연결하거나, 편집한 뒤 Ctrl+S로 새 파일을 내려받으세요.'), 6000)
    return
  }
  const re = await rememberedHandle()
  if (re && (await adopt(re, true, false, true))) { setMode('edit'); return } // 다른 폴더의 같은 이름 파일이면 파일 선택으로
  if ((await connectFlow('edit', true)) !== null) setMode('edit') // 연결했거나 연결 없이 편집을 골랐다(서버에는 위에서 물었다)
}
async function exitEdit() {
  setMode('view')
  if (F.handle && dirty()) await flush()
  else if (window.offidiaMobile) await window.offidiaMobile.finishSave()
  else if (!F.handle && dirty() && !p2pReadyPeers().length) toast(tt('저장되지 않은 변경이 있습니다. Ctrl+S로 저장하세요.'), 4000) // 방의 기기와 이어져 있으면 고친 것은 그쪽으로 갔다
}
/**
 * 묻지 않고 이어 온 문서(S.carried: 기억해 둔 연결이 불러온 다른 곳의 문서)를 버리고 이 HTML 파일에 든 문서로 돌아간다.
 * 그쪽에 쓰던 변경은 먼저 마저 쓰고 연결을 끊는다(그쪽 내용은 지우지 않는다). 클라우드면 다음에 열 때도 다시 잇지 않는다.
 */
async function discardCarried() {
  const c = S.carried
  if (!c) return
  const go = await modal({ title: tt('이어 온 문서 버리기'),
    body: tt('지금 보이는 문서는 {from}에서 이어 온 것으로, 이 HTML 파일에 든 문서가 아닙니다. 연결을 끊고 이 파일의 문서로 돌아갈까요? {from}에 저장된 내용은 지우지 않습니다.', { from: c.from }),
    actions: [{ label: tt('취소'), value: false }, { label: tt('버리고 이 파일의 문서로'), value: true, danger: true }] })
  if (!go || S.carried !== c) return
  endRun()
  if (F.handle && dirty() && !F.conflict) { try { await flush() } catch { /* 그쪽에 못 쓴 변경은 함께 버린다 */ } }
  const cloud = c.cloud || !!(F.handle && F.handle.cloud)
  disconnect(false)
  if (cloud) cloudForget()
  clearDraft()
  DRAFT.noBase = false
  closeMenu(); hideFmt()
  S.doc = bootDoc() || starterDoc('new-' + cyrb53(location.origin + location.pathname).toString(36))
  S.undo = []; S.redo = [] // 실행 취소로 버린 문서가 되살아나 이 파일에 저장되지 않게
  S.rev++
  S.savedRev = S.rev
  S.carried = null
  if (!pageById(S.pageId)) S.pageId = S.doc.home
  setHash(S.pageId, true)
  if (S.mode === 'edit') setMode('view'); else renderAll()
  toast(tt('이 파일의 문서로 돌아왔습니다'))
}
/**
 * 문서 메뉴 "새 문서…": 빈 문서에서 새로 시작한다. 새 문서는 새 docId를 받은 독립된 문서로, 파일 · 클라우드 연결이 모두 끊긴 채
 * 시작한다. 이 HTML 파일에 기억해 둔 연결(파일 핸들 · 클라우드 파일)도 새 문서에는 이어지지 않는다(cloudHome을 새 문서의 것으로).
 * 지금 문서와 그 연결은 지우지 않는다: 연결된 곳에 쓰던 변경은 마저 쓰고, 저장하지 못한 변경은 임시본으로 남긴다.
 * 그래서 이 HTML 파일을 다시 열면 원래 문서와 연결로 돌아오고, 남긴 임시본도 복구할 수 있다.
 * 새 문서는 저장할 때 새 HTML 파일이나 클라우드에 처음 저장한다(connectFlow → newDocSaveFlow).
 */
async function startNewDocument() {
  if (window.offidiaMobile) return window.offidiaMobile.newDocument()
  const target = F.handle ? handleLabel(F.handle) : ''
  const keep = target ? tt('지금 문서는 {target}에 저장된 채 그대로 남습니다.', { target })
    : dirty() ? tt('지금 문서의 저장되지 않은 변경은 이 브라우저에 임시본으로 남아, 이 HTML 파일을 다시 열면 복구할 수 있습니다.')
      : tt('지금 문서는 이 HTML 파일에 그대로 남습니다.')
  const yes = await modal({ title: tt('새 문서'), body: h('div', null,
    h('p', null, tt('빈 문서에서 새로 시작합니다. 새 문서는 파일 · 클라우드 연결이 모두 끊긴 독립된 문서이고, 저장할 때 새 파일이나 클라우드에 처음 저장됩니다.')),
    h('p', null, keep)),
  actions: [{ label: tt('취소'), value: false }, { label: tt('빈 문서에서 시작'), value: true, primary: true }] })
  if (!yes) return
  endRun()
  if (F.handle && dirty() && !F.conflict) { try { await flush() } catch { /* 못 쓴 변경은 아래 임시본으로 남긴다 */ } }
  if (dirty()) void draftPut() // 이 파일을 다시 열면 복구 띠가 뜬다
  const job = cloudResuming
  if (job) { job.ctl.abort(); job.stop() } // 클라우드에 다시 잇던 중이면 멈춘다(이 파일의 연결은 기억한 채)
  cloudWantEdit = false
  disconnect(false) // 지금 문서의 연결은 기억한 채 끊는다: 이 HTML 파일을 다시 열면 원래대로 이어진다
  if (PEEK) dropPeek()
  closeMenu(); closePop(); hideFmt(); hideGutter()
  const home = newPage('')
  S.doc = normalizeDoc({ format: FORMAT, version: 1, docId: uuid(), title: tt('새 문서'), home: home.id, modified: nowIso(), pages: [home] })
  cloudHome = S.doc.docId // 클라우드 연결도 새 문서의 것만 찾는다
  S.detached = true
  DRAFT.state = ''
  S.carried = null
  S.undo = []; S.redo = [] // 실행 취소로 지금 문서가 되살아나 새 문서의 저장 대상에 쓰이지 않게
  S.rev++
  S.savedRev = S.rev // 아직 쓴 것이 없다: 빈 문서를 그냥 닫아도 묻지 않는다
  S.expanded = new Set([home.id])
  S.pageId = home.id
  if (S.mode !== 'edit') setMode('edit') // 보기 모드라도 연결을 묻지 않고 바로 편집한다
  go(home.id, { replace: true, focusTitle: true })
  toast(tt('새 문서를 시작했습니다. 저장하려면 Ctrl+S를 누르세요.'), 4000)
}
async function saveNow() {
  endRun()
  if (F.handle) {
    await flush()
    if (MIRROR.handle) await mirrorFlush() // 이 HTML 파일에도 함께 저장 중이면 그쪽도 마저 쓴다(cloud-mirror.js)
    if (dirty() || F.conflict) return
    // 클라우드: Ctrl+S를 누르는 사람은 흔히 이 HTML 파일에 저장되는 줄 안다. 어디에 저장했는지와 이 파일은 그대로라는 것을 밝힌다
    if (F.handle.cloud && !window.offidiaMobile) {
      toast(MIRROR.handle && !mirrorPending() ? tt('{target}과(와) 이 HTML 파일에 저장했습니다.', { target: handleLabel(F.handle) })
        : tt('{target}에 저장했습니다. 클라우드에 연결된 동안은 이 HTML 파일에 저장되지 않습니다.', { target: handleLabel(F.handle) }), 5000)
    } else toast(tt('저장했습니다'))
    return
  }
  if (window.offidiaMobile) return window.offidiaMobile.finishSave(true)
  if (hasFsa || davMaybe()) {
    // 연결 안내에서 고른다: 파일에 연결(실시간 저장) · 사본 다운로드 · 취소(아무것도 하지 않는다)
    const r = await connectFlow('save')
    if (r) { if (S.mode !== 'edit') setMode('edit') } else if (r === false) await downloadCopy()
    return
  }
  await downloadCopy()
}
const fileSafe = (s) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'offidia'
async function downloadCopy() {
  if (window.offidiaMobile && !F.shell) {
    void window.offidiaMobile.downloadCopy().catch(error => toast(error.message, 5000))
    return
  }
  let o, data
  try { o = docOut(F.shell || pristineShell(), S.doc); data = await docOutData(o) } catch (err) {
    if (docTooBigErr(err)) { void docTooBig('save'); return } // 문서 하나에 담을 수 있는 크기를 넘었다(doc-split.js)
    throw err
  }
  docSizeSeen(o.size)
  downloadHtml(data)
}
/** 지금 문서가 담긴 HTML 전체(글 · Blob)를 이 파일 이름으로 내려받는다. 연결된 곳이 없으면 그 파일이 곧 저장본이다. */
function downloadHtml(data) {
  const a = h('a', { href: URL.createObjectURL(new Blob([data], { type: 'text/html' })), download: (!S.detached && FILE_NAME) || fileSafe(S.doc.title) + '.html' })
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  if (!F.handle && !window.offidiaMobile) {
    // 내려받기를 취소했거나 실패했는지는 알 수 없다: 임시본을 지우지 않고 "내려받음"으로 남긴다(내려받은 파일을 열면 저절로 지워진다).
    // 새 문서는 이 HTML 파일에 없어 임시본을 남겨도 다시 물을 자리가 없다
    if (S.detached) clearDraft()
    else if (dirty()) void draftPut(true)
    S.savedRev = S.rev; renderStatus()
  }
}

function onDocChanged() {
  if (window.offidiaMobile && !F.handle) { window.offidiaMobile.changed(); return } // 클라우드에 이어져 있으면 아래 renderStatus가 기기 사본도 맞춘다
  if (F.handle) scheduleWrite()
  if (MIRROR.handle) mirrorSchedule() // 클라우드와 함께 이 HTML 파일에도(cloud-mirror.js)
  if (draftWanted()) scheduleDraft()
  renderStatus()
}

