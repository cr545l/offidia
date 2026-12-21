// ---- 바깥에서 끌어온 파일: 이미지는 넣고, HTML 파일은 연결한다 ---------------------------
let dropCover = null, coverTimer = 0
const hasFiles = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')
function showDropCover() {
  if (!dropCover) {
    dropCover = h('div', { class: 'drop-cover' }, S.mode === 'edit' ? tt('이미지·파일을 놓으면 추가 · 이 HTML 파일을 놓으면 연결') : tt('파일·폴더를 놓으면 가져오기 · 이 HTML 파일을 놓으면 연결'))
    document.body.append(dropCover)
  }
  clearTimeout(coverTimer)
  coverTimer = setTimeout(hideDropCover, 250)
}
function hideDropCover() { clearTimeout(coverTimer); if (dropCover) { dropCover.remove(); dropCover = null } }
/** 놓은 HTML 파일을 어떻게 할까. 'connect' 연결할 파일: 지금 연결한 파일 · 이 문서가 든 파일 · 빈 셸(문서 블록이 빈 offidia) · 읽을 수 없는 문서(연결이 알린다).
 *  'doc' 다른 문서가 든 offidia 파일 · 'plain' 보통 HTML(문서 블록이 없다 — 연결할 수 없으니 늘 가져온다) */
async function dropKind(handle) {
  if (F.handle && F.handle.isSameEntry && (await F.handle.isSameEntry(handle).catch(() => false))) return 'connect'
  let block, r
  try { r = await readDocFile(await handle.getFile(), { assets: false, ask: false }); block = r.body } catch { return 'connect' } // 어느 문서인지만 본다: 자산은 건너뛴다
  if (block === null) return 'plain'
  if (r.locked) return r.locked.docId === S.doc.docId ? 'connect' : 'doc' // 모르는 암호로 잠긴 파일: 봉투의 docId로(doc-crypt.js) — 열 때 암호를 묻는다
  const disk = block ? parseDocText(block) : null
  return !block || !disk || disk.docId === S.doc.docId ? 'connect' : 'doc'
}
function onWindowDrop(e) {
  if (e.defaultPrevented || !hasFiles(e)) return
  e.preventDefault()
  hideDropCover()
  const items = Array.from(e.dataTransfer.items || []).filter((it) => it.kind === 'file')
  const htmlItem = items.find((it) => /\.html?$/i.test((it.getAsFile() || {}).name || ''))
  if (htmlItem && hasFsa && htmlItem.getAsFileSystemHandle) {
    const files = Array.from(e.dataTransfer.files || []) // drop 처리가 끝나면 비워진다
    htmlItem.getAsFileSystemHandle().then(async (handle) => { // drop 처리 중에 동기로 불러야 한다
      if (!handle || handle.kind !== 'file') return
      // 보통 HTML은 늘, 다른 offidia 문서는 편집 중에 놓으면 가져온다(offidia 문서는 고르기 창 · 보기 모드면 가져오기가 편집 모드로 들어간다).
      // 이 문서의 파일 · 빈 셸이면 연결. 보기 모드에서 다른 offidia 문서를 놓으면 연결이 어느 쪽으로 맞출지 묻는다
      const kind = await dropKind(handle)
      if (kind === 'plain' || (kind === 'doc' && S.mode === 'edit')) { void offidiaRouteFiles(files, { frontmatter: !!lsGet(IMPORT_KEY, {}).frontmatter }); return }
      if (await adopt(handle, true)) setMode('edit') // 무엇을 했는지(연결 · 저장 · 불러오기)는 adopt가 알린다
    })
    return
  }
  if (importDrop(e)) return // .md · .zip · .json · .csv … 는 가져오기
  if (mediaDrop(e)) return
  const imgs = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'))
  if (!imgs.length) return
  if (S.mode !== 'edit') { toast(tt('이미지를 넣으려면 편집 모드로 바꾸세요')); return }
  if (pageLocked()) { toast(tt('잠긴 페이지입니다. 이미지를 넣으려면 잠금을 해제하세요')); return }
  const row = e.target.closest && e.target.closest('.blk')
  insertImages(imgs, row ? row.dataset.id : null)
}

