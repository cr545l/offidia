// ---- 미디어: 북마크, 동영상·오디오·파일·PDF, 임베드 -------------------------------
// 모델: bookmark {url,title,desc,thumb,caption} · embed {url,height?,caption}
//       video|audio|file|pdf {src,name,size?,caption} (pdf는 height?도)
// src는 이미지처럼 'asset:<키>'(이 파일에 담김) · http(s) 주소 · 상대 경로(HTML 파일 옆의 파일) 가운데 하나다.
const MEDIA_META = {
  bookmark: { icon: '🔖', label: tt('웹 북마크'), add: tt('웹 북마크 추가 — 클릭해서 주소를 넣으세요') },
  video: { icon: '🎬', label: tt('동영상'), add: tt('동영상 추가 — 클릭해서 파일을 고르거나 주소를 넣으세요'), accept: 'video/*' },
  audio: { icon: '🎵', label: tt('오디오'), add: tt('오디오 추가 — 클릭해서 파일을 고르거나 주소를 넣으세요'), accept: 'audio/*' },
  file: { icon: '📎', label: tt('파일'), add: tt('파일 추가 — 클릭해서 파일을 고르거나 주소를 넣으세요'), accept: '' },
  pdf: { icon: '📄', label: 'PDF', add: tt('PDF 추가 — 클릭해서 파일을 고르거나 주소를 넣으세요'), accept: 'application/pdf,.pdf' },
  embed: { icon: '🌐', label: tt('임베드'), add: tt('임베드 추가 — 클릭해서 주소를 넣으세요 (YouTube · Vimeo · Figma · Google 지도 · CodePen …)') },
}
const MEDIA_KEYS = ['url', 'title', 'desc', 'thumb', 'name', 'size', 'height']
const MEDIA_WARN = 5 * 1024 * 1024 // 이보다 크면 담을지 링크로 둘지 묻는다
const MEDIA_MAX = 100 * 1024 * 1024 // 이보다 크면 담지 않는다(링크만)
const isLinkMedia = (t) => t === 'bookmark' || t === 'embed'
const clampHeight = (n) => Math.max(120, Math.min(2000, Math.round(n)))

/** 자산으로 담을 수 있는 data: 주소. 이미지는 예전 그대로, 그 밖에는 base64로 된 것만. */
function validAssetData(v) {
  return /^data:image\//i.test(v) || /^data:[\w.+-]+\/[\w.+-]+[;,]/i.test(v) // 데이터베이스의 파일 속성은 어떤 형식이든 담는다
}
/** 북마크·임베드 주소: http(s)만. */
function httpUrl(v) {
  v = str(v).trim()
  if (!/^https?:\/\/[^\s<>"']+$/i.test(v)) return ''
  try { return new URL(v).href ? v : '' } catch { return '' }
}
/** 사용자가 친 주소 → http(s) 주소. bare가 참이면 example.com/… 꼴에 https://를 붙인다. */
function toHttpUrl(v, bare = true) {
  v = str(v).trim()
  if (/^https?:\/\//i.test(v)) return httpUrl(v)
  if (bare ? /^[\w-]+(\.[\w-]+)+([/?#:]|$)/.test(v) : /^www\.[\w-]+\.[\w-]+/i.test(v)) return httpUrl('https://' + v)
  return ''
}
/** 파일 블록의 src: 자산 · http(s) · 상대 경로. 그 밖의 스킴(javascript:, data:, file: …)은 버린다. */
function mediaSrc(v) {
  v = str(v).trim()
  if (/^asset:/i.test(v)) return v
  if (/^https?:\/\//i.test(v)) return httpUrl(v)
  if (/^[a-z][\w+.-]*:/i.test(v) || v.startsWith('//') || /[<>"\n]/.test(v)) return ''
  return v
}
function mediaDefaults(b, type) {
  if (type === 'bookmark') { b.url = ''; b.title = ''; b.desc = ''; b.thumb = '' }
  else if (type === 'embed') b.url = ''
  else { b.src = ''; b.name = '' }
  b.caption = ''
}
function normalizeMedia(out, b) {
  const t = out.type
  delete out.html
  out.caption = sanitizeInline(b.caption)
  if (isLinkMedia(t)) {
    out.url = httpUrl(b.url)
    if (t === 'bookmark') {
      out.title = str(b.title).slice(0, 500)
      out.desc = str(b.desc).slice(0, 2000)
      out.thumb = /^(asset:|https?:\/\/)/i.test(str(b.thumb).trim()) ? str(b.thumb).trim() : ''
    }
  } else {
    out.src = mediaSrc(b.src)
    out.name = str(b.name)
    const size = Number(b.size)
    if (size > 0) out.size = Math.round(size); else delete out.size
  }
  if (t === 'embed' || t === 'pdf') {
    const hh = Number(b.height)
    if (hh > 0) out.height = clampHeight(hh); else delete out.height
  }
}
function fmtBytes(n) {
  if (!(n > 0)) return ''
  const u = ['B', 'KB', 'MB', 'GB']
  let i = 0
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++ }
  return (i && n < 10 ? n.toFixed(1) : Math.round(n)) + ' ' + u[i]
}
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
function nameOfUrl(src) {
  const last = str(src).split(/[?#]/)[0].replace(/\/+$/, '').split('/').pop() || ''
  try { return decodeURIComponent(last) } catch { return last }
}
function mediaTypeOfFile(f) {
  if (/^video\//.test(f.type)) return 'video'
  if (/^audio\//.test(f.type)) return 'audio'
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')) return 'pdf'
  return 'file'
}
function mediaTypeOfUrl(url) {
  const ext = (nameOfUrl(url).match(/\.(\w+)$/) || [])[1]
  if (!ext) return null
  if (/^(mp4|webm|ogv|mov|m4v)$/i.test(ext)) return 'video'
  if (/^(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(ext)) return 'audio'
  return /^pdf$/i.test(ext) ? 'pdf' : null
}
function fileIcon(name, type) {
  const ext = ((name || '').match(/\.(\w+)$/) || [])[1] || ''
  if (type === 'pdf' || /^pdf$/i.test(ext)) return '📄'
  if (type === 'video' || /^(mp4|webm|mov|avi|mkv|m4v)$/i.test(ext)) return '🎬'
  if (type === 'audio' || /^(mp3|wav|ogg|m4a|flac|aac)$/i.test(ext)) return '🎵'
  if (/^(zip|7z|rar|gz|tar|tgz)$/i.test(ext)) return '🗜'
  if (/^(xlsx?|csv|tsv|numbers)$/i.test(ext)) return '📊'
  if (/^(pptx?|key)$/i.test(ext)) return '📽'
  if (/^(docx?|hwpx?|txt|md|rtf|pages)$/i.test(ext)) return '📝'
  if (/^(png|jpe?g|gif|webp|svg|bmp|heic)$/i.test(ext)) return '🖼'
  return '📎'
}
function findBlockAnywhere(id) {
  for (const p of S.doc.pages) for (const b of p.blocks) if (b.id === id) return [p, b]
  return null
}

// -- 자산: 파일 → data: 주소(문서에 저장) → blob: 주소(화면에 쓸 때) --
/** 파일 하나를 문서에 담거나(작으면 바로, 크면 물어보고) 같은 폴더의 상대 경로 링크로 둔다. 취소하면 null. */
async function fileToMedia(file) {
  const name = file.name || tt('파일'), size = file.size || 0
  if (size > MEDIA_WARN) {
    const tooBig = size > MEDIA_MAX
    const how = await modal({
      title: tt('큰 파일'),
      body: h('div', null,
        h('p', null, `‘${name}’ (${fmtBytes(size)})`),
        h('p', null, tooBig ? tt('{size}보다 큰 파일은 이 HTML 파일에 담을 수 없습니다. 링크로만 둘 수 있습니다.', { size: fmtBytes(MEDIA_MAX) })
          : tt('파일에 담으면 이 HTML 파일이 그만큼 커지고 저장이 느려집니다.')),
        h('p', null, tt('링크로 두면 문서에는 이름만 적고, 이 HTML 파일과 같은 폴더에 있는 ‘{name}’을(를) 불러옵니다. 파일을 그 폴더에 두고 함께 옮겨야 합니다.', { name }))),
      actions: [{ label: tt('취소'), value: null }, !tooBig && { label: tt('파일에 담기'), value: 'embed' }, { label: tt('링크로 두기'), value: 'link', primary: true }].filter(Boolean),
    })
    if (!how) return null
    if (how === 'link') return { src: encodeURIComponent(name), name, size }
  }
  let data
  try { data = await readAsDataURL(file) } catch { toast(tt('‘{name}’을(를) 읽지 못했습니다', { name })); return null }
  if (!validAssetData(data)) data = 'data:application/octet-stream;base64,' + data.slice(data.indexOf(',') + 1)
  const key = 'file-' + cyrb53(data).toString(36)
  if (!S.doc.assets[key] && !docRoom(data.length)) return null // 문서 하나에 담을 수 있는 크기를 넘는다(doc-split.js)
  S.doc.assets[key] = data
  return { src: 'asset:' + key, name, size }
}
const blobUrls = new Map()
/** 자산의 blob: 주소(한 번 만들어 재사용). type을 주면 그 형식으로 못박는다 — 내장 뷰어/다운로드가 엉뚱한 형식으로 열지 않게. */
function assetBlobUrl(key, type) {
  const ck = key + '|' + (type || '')
  const data = assetData(key)
  if (!data) return Promise.resolve('')
  const hit = blobUrls.get(ck)
  if (hit && hit.data === data) return hit.url
  const url = fetch(data).then((r) => r.blob()).catch(() => {
    const bin = atob(data.slice(data.indexOf(',') + 1)), arr = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
    return new Blob([arr], { type: (data.match(/^data:([^;,]+)/) || [])[1] || '' })
  }).then((bl) => URL.createObjectURL(type ? new Blob([bl], { type }) : bl)).catch(() => '')
  blobUrls.set(ck, { data, url })
  return url
}
function pickMediaFile(type, cb) {
  const inp = h('input', { type: 'file', accept: MEDIA_META[type].accept || null })
  inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; if (f) cb(f) })
  inp.click()
}
async function setMediaFile(id, file) {
  const got = await fileToMedia(file)
  const b = blockById(id)
  if (!got || !b || !MEDIA_TYPES.has(b.type) || isLinkMedia(b.type)) return
  commit(() => { Object.assign(b, got); if (!got.size) delete b.size })
}
/** 끌어 놓거나 붙여 넣은 파일들: 이미지는 이미지 블록, 나머지는 종류에 맞는 블록으로. */
async function addMediaFiles(files, afterId) {
  const nbs = []
  for (const f of files) {
    if (f.type.startsWith('image/')) { const src = await fileToAsset(f); if (!src) break; nbs.push(newBlock('image', { src })); continue }
    const got = await fileToMedia(f)
    if (got) nbs.push(newBlock(mediaTypeOfFile(f), got))
  }
  if (!nbs.length) return
  commit(() => {
    const blocks = curPage().blocks
    const anchor = afterId && blockById(afterId)
    if (!anchor) { blocks.push(...nbs); return }
    for (const nb of nbs) setIndent(nb, indentOf(anchor))
    const i = blockIndex(anchor.id)
    // 빈 문단이나 아직 비어 있는 파일 블록 위에 놓으면 그 자리를 채운다
    const emptyMedia = MEDIA_TYPES.has(anchor.type) && !isLinkMedia(anchor.type) && !anchor.src
    if ((anchor.type === 'p' && !htmlToText(anchor.html)) || emptyMedia) blocks.splice(i, 1, ...nbs)
    else blocks.splice(i + 1, 0, ...nbs)
  })
}
/** 외부 주소의 파일을 이 파일 안으로(그 사이트가 다른 출처의 읽기를 허용할 때만). 실행 취소 단계는 만들지 않는다. */
async function embedRemoteMedia(id) {
  const hit = findBlockAnywhere(id)
  if (!hit || !isRemote(hit[1].src)) return
  const url = hit[1].src
  // 진행은 상단 바의 상태 표시에: 받은 비율 · 남은 시간(Content-Length를 알려 주는 곳만 — sync-progress.js의 busyJob · readBody)
  const job = busyJob(tt('파일을 이 파일에 담는 중…'))
  let got = null
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (res.ok) {
      const blob = await readBody(res, { as: 'blob', progress: (n, total) => job.progress(n, total) })
      if (blob.size > MEDIA_MAX) { job.stop(); toast(tt('{size}보다 큰 파일은 담을 수 없습니다', { size: fmtBytes(MEDIA_MAX) })); return }
      let data = await readAsDataURL(blob)
      if (!validAssetData(data)) data = 'data:application/octet-stream;base64,' + data.slice(data.indexOf(',') + 1)
      const key = 'file-' + cyrb53(data).toString(36)
      if (!S.doc.assets[key] && !docRoom(data.length)) return
      S.doc.assets[key] = data
      got = { src: 'asset:' + key, size: blob.size }
    }
  } catch { /* 허용하지 않음, 네트워크 오류 */ } finally { job.stop() }
  const now = findBlockAnywhere(id)
  if (!got || !now || now[1].src !== url) { if (!got) toast(tt('원본 사이트가 허용하지 않아 이 파일에 담지 못했습니다. 파일을 내려받아 직접 고르거나 끌어다 놓으세요.'), 7000); return }
  Object.assign(now[1], got)
  if (!now[1].name) now[1].name = nameOfUrl(url)
  touched()
  if (now[0].id === S.pageId) refreshRow(now[1])
  toast(tt('파일을 이 파일에 담았습니다'))
}

// -- 임베드: 주소 → 임베드용 주소 --
// iframe에는 http(s) 주소만 넣고 sandbox를 건다(스크립트·같은 출처는 그 사이트 자신의 것. 이 문서(file:)와는 다른 출처다).
// 맨 위 창을 다른 곳으로 보내는 권한(allow-top-navigation)은 주지 않는다.
const EMBED_SANDBOX = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation'
const EMBED_ALLOW = 'fullscreen; picture-in-picture; encrypted-media; clipboard-write'
/** "1h2m3s" · "90" → 초 */
function parseStart(v) {
  v = str(v)
  if (/^\d+$/.test(v)) return Number(v)
  const m = v.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  return m && m[0] ? (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0) : 0
}
/** <iframe src="…"> 코드를 붙여 넣었으면 그 src를 꺼낸다. */
function iframeSrcOf(v) {
  v = str(v).trim()
  const m = v.match(/<iframe[^>]*?\ssrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i)
  if (!m) return v
  const d = INERT.createElement('textarea')
  d.innerHTML = m[1] || m[2] || m[3] // &amp; 같은 엔티티 풀기(textarea 안에서는 글자로만 읽힌다)
  const src = d.value.trim()
  return src.startsWith('//') ? 'https:' + src : src
}
/** 주소 → { kind, label, icon, src, ratio|height, video?, thumb?, note? }. http(s)가 아니면 null. kind 'link'는 임베드할 수 없는 주소. */
function embedInfo(url) {
  let u
  try { u = new URL(url) } catch { return null }
  if (!/^https?:$/.test(u.protocol)) return null
  const host = u.hostname.toLowerCase().replace(/^www\./, ''), path = u.pathname, q = u.searchParams
  let m
  if (/^(m\.|music\.)?youtube(-nocookie)?\.com$/.test(host) || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path.slice(1).split('/')[0] : q.get('v') || ((m = path.match(/^\/(?:embed|shorts|live|v)\/([\w-]+)/)) ? m[1] : '')
    const list = /^[\w-]+$/.test(q.get('list') || '') ? q.get('list') : ''
    const okId = /^[\w-]{6,20}$/.test(id) && id !== 'videoseries'
    if (okId || list) {
      const p = new URLSearchParams()
      const start = parseStart(q.get('t') || q.get('start'))
      if (start) p.set('start', start)
      if (list) p.set('list', list)
      const qs = p.toString()
      return { kind: 'youtube', label: 'YouTube', icon: '▶', video: true, ratio: '16/9',
        src: `https://www.youtube-nocookie.com/embed/${okId ? id : 'videoseries'}${qs ? '?' + qs : ''}`,
        thumb: okId ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '' }
    }
  }
  if (host === 'vimeo.com' && (m = path.match(/^\/(?:channels\/[\w-]+\/|groups\/[\w-]+\/videos\/)?(\d+)(?:\/([0-9a-f]+))?\/?$/i)))
    return { kind: 'vimeo', label: 'Vimeo', icon: '▶', video: true, ratio: '16/9', src: `https://player.vimeo.com/video/${m[1]}${m[2] ? '?h=' + m[2] : ''}` }
  if (host === 'player.vimeo.com' && /^\/video\/\d+/.test(path)) return { kind: 'vimeo', label: 'Vimeo', icon: '▶', video: true, ratio: '16/9', src: u.href }
  if (host === 'figma.com' && /^\/(file|design|proto|board|slides|deck)\//.test(path))
    return { kind: 'figma', label: 'Figma', icon: '🎨', height: 450, src: 'https://www.figma.com/embed?embed_host=offidia&url=' + encodeURIComponent(u.href) }
  if (host === 'figma.com' && path === '/embed') return { kind: 'figma', label: 'Figma', icon: '🎨', height: 450, src: u.href }
  if (/^(maps\.)?google\.[a-z.]{2,6}$/.test(host) && (host.startsWith('maps.') || /^\/maps(\/|$)/.test(path))) {
    const mk = (src) => ({ kind: 'gmaps', label: tt('Google 지도'), icon: '🗺', height: 400, src })
    if (/^\/maps\/embed/.test(path) || q.get('output') === 'embed') return mk(u.href)
    if ((m = path.match(/^\/maps\/d\/(?:u\/\d+\/)?(?:edit|viewer|embed)/)) && q.get('mid')) return mk('https://www.google.com/maps/d/embed?mid=' + encodeURIComponent(q.get('mid')))
    const p = new URLSearchParams()
    const at = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?)z)?/)
    let place = (m = path.match(/^\/maps\/(?:place|search)\/([^/@]+)/)) ? m[1] : q.get('q') || q.get('query') || ''
    try { place = decodeURIComponent(place.replace(/\+/g, ' ')) } catch { /* 그대로 */ }
    if (place) p.set('q', place); else if (at) p.set('q', `${at[1]},${at[2]}`)
    if (at) { p.set('ll', `${at[1]},${at[2]}`); if (at[3]) p.set('z', String(Math.round(Number(at[3])))) }
    if (p.has('q')) { p.set('output', 'embed'); return mk('https://www.google.com/maps?' + p.toString()) }
    return { kind: 'link', label: tt('Google 지도'), icon: '🗺', note: tt('이 지도 주소는 임베드할 수 없습니다. 장소를 연 뒤 주소창의 주소나 “공유 → 지도 퍼가기”의 주소를 넣으세요.') }
  }
  if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && /^\/maps\//.test(path)))
    return { kind: 'link', label: tt('Google 지도'), icon: '🗺', note: tt('짧은 지도 주소는 임베드할 수 없습니다. 장소를 연 뒤 주소창의 전체 주소나 “공유 → 지도 퍼가기”의 주소를 넣으세요.') }
  if (host === 'codepen.io' && (m = path.match(/^\/([\w-]+)\/(?:pen|full|details|embed|pres|debug)\/(?:preview\/)?(\w+)/)))
    return { kind: 'codepen', label: 'CodePen', icon: '✒', height: 420, src: `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result` }
  if (host === 'loom.com' && (m = path.match(/^\/(?:share|embed)\/(\w+)/))) return { kind: 'loom', label: 'Loom', icon: '▶', video: true, ratio: '16/9', src: `https://www.loom.com/embed/${m[1]}` }
  if (host === 'open.spotify.com' && (m = path.match(/^\/(?:intl-\w+\/)?(?:embed\/)?(track|album|playlist|episode|show|artist)\/(\w+)/)))
    return { kind: 'spotify', label: 'Spotify', icon: '🎧', height: m[1] === 'track' || m[1] === 'episode' ? 152 : 352, src: `https://open.spotify.com/embed/${m[1]}/${m[2]}` }
  if (host === 'docs.google.com' && (m = path.match(/^\/(document|spreadsheets|presentation)\/d\/(e\/)?([\w-]+)/)))
    return { kind: 'gdocs', label: tt('Google 문서'), icon: '📝', height: 520, src: m[2] ? u.href : `https://docs.google.com/${m[1]}/d/${m[3]}/${m[1] === 'presentation' ? 'embed' : 'preview'}` }
  if (host === 'drive.google.com' && (m = path.match(/^\/file\/d\/([\w-]+)/))) return { kind: 'gdrive', label: tt('Google 드라이브'), icon: '📁', height: 480, src: `https://drive.google.com/file/d/${m[1]}/preview` }
  if (host === 'codesandbox.io' && (m = path.match(/^\/(?:s|embed)\/([\w-]+)/))) return { kind: 'codesandbox', label: 'CodeSandbox', icon: '📦', height: 480, src: `https://codesandbox.io/embed/${m[1]}` }
  return { kind: 'iframe', label: host, icon: '🌐', height: 480, src: u.href }
}

// -- 살아 있는 노드(iframe·video·audio) 지키기 --
// 블록 목록은 구조가 바뀔 때마다 통째로 다시 그려진다. 그때마다 영상이 처음으로 돌아가고 임베드가 다시 불려 오지 않게,
// 다시 그리기 직전에 살아 있는 노드를 숨은 보관함으로 옮겨 두었다가(moveBefore: 상태를 지킨 채 옮긴다) 새 줄의 자리로 되돌린다.
// moveBefore가 없는 브라우저에서는 그냥 새로 만든다.
const mediaKeep = new Map()
let mediaHold = null, mediaSweep = 0
const canMoveNode = typeof Element !== 'undefined' && typeof Element.prototype.moveBefore === 'function'
/** node를 parent 안 before 앞으로 옮긴다. 할 수 있으면 moveBefore로 옮겨 안의 틀(동영상 · 플러그인)이 다시 뜨지 않게 한다 */
function moveNode(parent, node, before = null) {
  if (canMoveNode && parent.isConnected && node.isConnected) { try { parent.moveBefore(node, before); return } catch { /* 아래에서 그냥 옮긴다 */ } }
  parent.insertBefore(node, before)
}
function mediaStash(root) {
  if (!canMoveNode || !root) return
  for (const n of root.querySelectorAll('[data-keep]')) {
    if (n.classList.contains('md-ph') || !n.isConnected) continue
    if (!mediaHold) { mediaHold = h('div', { hidden: true, 'data-transient': '' }); document.body.append(mediaHold) }
    try { mediaHold.moveBefore(n, null); mediaKeep.set(n.dataset.keep, n) } catch { /* 옮길 수 없으면 새로 만든다 */ }
  }
  if (mediaKeep.size && !mediaSweep) mediaSweep = setTimeout(() => { // 되찾아 가지 않은 것(지워진 블록, 다른 페이지)은 버린다
    mediaSweep = 0
    for (const n of mediaKeep.values()) n.remove()
    mediaKeep.clear()
  }, 0)
}
/** 살아 있는 노드의 자리 표시. 그리기가 끝난 직후(마이크로태스크) 보관해 둔 노드나 새로 만든 노드로 바뀐다. */
function keepNode(key, make) {
  const ph = h('div', { class: 'md-ph', 'data-keep': key })
  queueMicrotask(() => {
    if (!ph.parentNode) return
    const old = mediaKeep.get(key)
    if (old && ph.isConnected) {
      try { ph.parentNode.moveBefore(old, ph); ph.remove(); mediaKeep.delete(key); return } catch { /* 아래에서 새로 만든다 */ }
    }
    const n = make()
    n.dataset.keep = key
    ph.replaceWith(n)
  })
  return ph
}

// -- 렌더링 --
function renderMedia(el, b, edit, text) {
  const t = b.type, meta = MEDIA_META[t]
  if (!(isLinkMedia(t) ? b.url : b.src)) {
    if (edit) el.append(h('div', { class: 'body add-hint md-add', onclick: () => openMediaDialog(b.id) }, meta.icon + ' ' + meta.add))
    return
  }
  const fig = h('figure', { class: 'md md-t-' + t })
  if (t === 'bookmark') fig.append(bookmarkCard(b))
  else if (t === 'embed') renderEmbed(fig, b, edit)
  else renderMediaFile(fig, b, edit)
  if (edit) fig.append(h('div', { class: 'md-tools' },
    h('button', { type: 'button', onclick: () => openMediaDialog(b.id) }, ico(t === 'bookmark' ? tt('✎ 편집') : isLinkMedia(t) ? tt('✎ 주소') : tt('✎ 바꾸기')))))
  if (edit || b.caption) fig.append(text(b.caption, b.id + ':caption', tt('캡션'), 'figcaption'))
  el.append(fig)
}
function bookmarkCard(b) {
  const host = hostOf(b.url)
  let fav = h('span', null, '🔗')
  if (navigator.onLine !== false) {
    try {
      const img = h('img', { src: new URL('/favicon.ico', b.url).href, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
      img.addEventListener('error', () => img.replaceWith(h('span', null, '🔗')))
      fav = img
    } catch { /* 주소를 읽을 수 없음 */ }
  }
  const a = h('a', { class: 'bm', href: b.url, target: '_blank', rel: 'noopener noreferrer', draggable: 'false' },
    h('div', { class: 'bm-t' },
      h('div', { class: 'bm-title' }, b.title || host || b.url),
      b.desc ? h('div', { class: 'bm-desc' }, b.desc) : null,
      h('div', { class: 'bm-url' }, fav, h('span', null, b.url))))
  const thumb = resolveSrc(b.thumb)
  if (thumb) {
    const box = h('div', { class: 'bm-img' }, h('img', { src: thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }))
    box.firstChild.addEventListener('error', () => box.remove())
    a.append(box)
  }
  return a
}
/** 임베드할 수 없을 때(오프라인, 지원하지 않는 주소)와 인쇄할 때의 링크 카드. */
function mediaLinkCard(url, icon, title, note) {
  return h('a', { class: 'md-file', href: url, target: '_blank', rel: 'noopener noreferrer', draggable: 'false' },
    h('span', { class: 'ic' }, icon),
    h('span', { class: 'nm' }, h('b', null, title), h('small', null, note || url)),
    h('span', { class: 'dl' }, ico(tt('↗ 열기'))))
}
function resizeHandle(id, frame) {
  return h('div', { class: 'md-resize', title: tt('끌어서 높이 조절'), onmousedown: (e) => startMediaResize(e, id, frame) })
}
function startMediaResize(e, id, frame) {
  if (e.button !== 0 || S.mode !== 'edit') return
  e.preventDefault()
  const y0 = e.clientY, h0 = Math.round(frame.getBoundingClientRect().height)
  let hh = h0
  document.body.classList.add('md-resizing') // 끄는 동안 iframe이 마우스를 가로채지 않게
  const move = (ev) => {
    hh = clampHeight(h0 + ev.clientY - y0)
    frame.style.aspectRatio = 'auto'
    frame.style.height = hh + 'px'
  }
  const up = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
    document.body.classList.remove('md-resizing')
    const b = blockById(id)
    if (b && hh !== h0) commit(() => { b.height = hh }, { render: false })
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up)
}
function renderEmbed(fig, b, edit) {
  const info = embedInfo(b.url), offline = navigator.onLine === false
  if (!info || info.kind === 'link' || offline) {
    fig.append(mediaLinkCard(b.url, info ? info.icon : '🌐', info ? info.label : tt('링크'),
      offline ? tt('오프라인입니다 — 연결되면 임베드로 보입니다 · {url}', { url: b.url }) : info && info.note))
    return
  }
  const frame = h('div', { class: 'md-frame', style: b.height ? `height:${b.height}px` : info.ratio ? `aspect-ratio:${info.ratio}` : `height:${info.height || 480}px` })
  if (info.kind === 'youtube' && !/^https?:$/.test(location.protocol)) {
    // YouTube 플레이어는 리퍼러를 보낼 수 없는 페이지(로컬 파일)에서 재생을 거부한다(오류 153).
    // 그래서 로컬 파일에서는 썸네일 카드로 보여 주고 누르면 새 탭에서 연다. http(s)로 열린 문서에서는 플레이어를 넣는다.
    const img = info.thumb ? h('img', { src: info.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null
    if (img) img.addEventListener('error', () => img.remove())
    frame.append(h('a', { class: 'md-poster', href: b.url, target: '_blank', rel: 'noopener noreferrer', draggable: 'false', title: tt('YouTube에서 열기') },
      img, h('span', { class: 'play' }, svgIcon('play', 'tri')), h('span', { class: 'note' }, tt('YouTube는 로컬 파일에서 페이지 안 재생을 막습니다 — 누르면 새 탭에서 열립니다'))))
  } else frame.append(keepNode(`${b.id}|embed|${info.src}`, () => h('iframe', { src: info.src, title: tt('{name} 임베드', { name: info.label }), sandbox: EMBED_SANDBOX, allow: EMBED_ALLOW,
    allowfullscreen: true, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin' })))
  if (edit) frame.append(resizeHandle(b.id, frame))
  fig.append(frame, h('div', { class: 'md-src' }, h('span', null, info.icon + ' ' + info.label),
    h('a', { href: b.url, target: '_blank', rel: 'noopener noreferrer', draggable: 'false', title: tt('원본 열기') }, b.url)))
}
function mediaFileCard(b, name) {
  const asset = b.src.startsWith('asset:'), remote = isRemote(b.src)
  const sub = [fmtBytes(b.size), asset ? '' : remote ? hostOf(b.src) : tt('같은 폴더의 파일')].filter(Boolean).join(' · ')
  const a = h('a', { class: 'md-file', draggable: 'false', title: asset ? tt('다운로드') : tt('열기') },
    h('span', { class: 'ic' }, fileIcon(name, b.type)),
    h('span', { class: 'nm' }, h('b', null, name), sub ? h('small', null, sub) : null),
    h('span', { class: 'dl' }, ico(asset ? tt('⬇ 다운로드') : tt('↗ 열기'))))
  if (asset) {
    // 내려받기 전용: 형식을 octet-stream으로 못박아 브라우저가 내용을 페이지로 열지 않게 한다
    a.setAttribute('download', name)
    assetBlobUrl(b.src.slice(6), 'application/octet-stream').then((u) => { if (u) a.setAttribute('href', u) })
  } else {
    a.setAttribute('href', b.src)
    a.setAttribute('target', '_blank')
    a.setAttribute('rel', 'noopener noreferrer')
  }
  return a
}
function renderMediaFile(fig, b, edit) {
  const t = b.type, meta = MEDIA_META[t], asset = b.src.startsWith('asset:'), key = asset ? b.src.slice(6) : '', remote = isRemote(b.src)
  const name = b.name || nameOfUrl(b.src) || meta.label
  const missing = (why) => h('div', { class: 'img-missing' }, `${meta.icon} ${why}`, h('small', null, asset ? name : b.src))
  if (asset && !assetData(key)) { fig.append(missing(tt('파일이 이 문서에 들어 있지 않습니다'))); return }
  const setSrc = (node, type) => {
    if (asset) assetBlobUrl(key, type).then((u) => { if (u) node.src = u })
    else node.src = b.src
  }
  const keepKey = `${b.id}|${t}|${b.src}`
  if (t === 'video' || t === 'audio') {
    fig.append(keepNode(keepKey, () => {
      const v = h(t, { controls: true, preload: 'metadata', playsinline: t === 'video' })
      v.addEventListener('error', () => v.replaceWith(missing(tt('{type}을(를) 불러올 수 없습니다', { type: meta.label }))))
      setSrc(v, '')
      return v
    }))
    fig.append(h('div', { class: 'md-src md-print' }, h('span', null, meta.icon + ' ' + name)))
  } else if (t === 'pdf' && (asset || /\.pdf$/i.test(b.src.split(/[?#]/)[0])) && !(remote && navigator.onLine === false)) {
    // 내장 뷰어. 담긴 파일은 형식을 application/pdf로 못박은 blob: 주소로만 연다(다른 형식이 페이지로 열리지 않게).
    const frame = h('div', { class: 'md-frame', style: `height:${b.height || 600}px` })
    frame.append(keepNode(keepKey, () => { const f = h('iframe', { title: name, referrerpolicy: 'no-referrer' }); setSrc(f, 'application/pdf'); return f }))
    if (edit) frame.append(resizeHandle(b.id, frame))
    fig.append(frame, mediaFileCard(b, name))
  } else fig.append(mediaFileCard(b, name))
  if (edit && !asset) fig.append(h('div', { class: 'img-remote md-note' },
    h('span', null, ico(remote ? tt('🔗 외부 링크 파일 — 이 파일에 담기지 않았습니다') : tt('📁 링크로 둔 파일 — 이 HTML 파일과 같은 폴더의 ‘{name}’을(를) 불러옵니다', { name }))),
    remote ? h('button', { onclick: () => embedRemoteMedia(b.id) }, tt('파일에 담기')) : null,
    h('button', { onclick: () => pickMediaFile(t, (f) => setMediaFile(b.id, f)) }, tt('파일에서 고르기'))))
}
/** 온라인/오프라인이 바뀌면 임베드·북마크·PDF 줄을 다시 그린다(링크 카드 ↔ 임베드). */
function refreshMediaRows() {
  if (!S.doc || !ui.blocks) return
  const p = curPage()
  if (!p || p.db) return
  for (const b of p.blocks) if ((b.type === 'embed' || b.type === 'bookmark' || b.type === 'pdf') && rowEl(b.id)) refreshRow(b)
}
window.addEventListener('online', refreshMediaRows)
window.addEventListener('offline', refreshMediaRows)

// -- 북마크: 메타데이터 --
// 이 페이지는 로컬 파일이라 다른 사이트의 HTML을 읽으려면 그 사이트가 허용(CORS)해야 한다. 대부분은 허용하지 않는다.
// 되는 데까지 해 보고(조용히), 안 되면 도메인과 주소만으로 카드를 그린다. 제3자 서비스에는 주소를 보내지 않는다.
async function fetchPageMeta(url) {
  const out = {}, info = embedInfo(url)
  if (!info) return null
  if (info.thumb) out.thumb = info.thumb
  if (navigator.onLine !== false) {
    const get = async (u) => {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 7000)
      try {
        const res = await fetch(u, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl.signal })
        return res.ok ? res : null
      } catch { return null } finally { clearTimeout(timer) }
    }
    const clip = (v, n) => str(v).replace(/\s+/g, ' ').trim().slice(0, n)
    // 그 서비스 자신의 oEmbed (다른 출처의 읽기를 허용하는 곳만 응답이 읽힌다)
    const oembed = info.kind === 'youtube' ? 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(url)
      : info.kind === 'vimeo' ? 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(url) : ''
    if (oembed) {
      try {
        const res = await get(oembed), j = res && (await res.json())
        if (isObj(j)) {
          if (j.title) out.title = clip(j.title, 300)
          if (j.author_name) out.desc = clip(j.author_name, 300)
          if (!out.thumb && httpUrl(j.thumbnail_url)) out.thumb = httpUrl(j.thumbnail_url)
        }
      } catch { /* 조용히 */ }
    }
    if (!out.title) {
      try {
        const res = await get(url)
        if (res && /html/i.test(res.headers.get('content-type') || '')) {
          const d = new DOMParser().parseFromString((await res.text()).slice(0, 400000), 'text/html') // 실행되지 않는 문서
          const metaOf = (...names) => {
            for (const n of names) {
              const el = d.querySelector(`meta[property="${n}"],meta[name="${n}"]`)
              const v = el && clip(el.getAttribute('content'), 600)
              if (v) return v
            }
            return ''
          }
          const title = metaOf('og:title', 'twitter:title') || clip(d.title, 300)
          const desc = metaOf('og:description', 'twitter:description', 'description')
          let img = metaOf('og:image', 'og:image:url', 'twitter:image', 'twitter:image:src')
          if (img) { try { img = httpUrl(new URL(img, res.url || url).href) } catch { img = '' } }
          if (title) out.title = title.slice(0, 300)
          if (desc && !out.desc) out.desc = desc
          if (img && !out.thumb) out.thumb = img
        }
      } catch { /* 조용히 */ }
    }
  }
  return Object.keys(out).length ? out : null
}
/** 북마크의 빈 칸(force면 전부)을 가져온 정보로 채운다. 실행 취소 단계는 만들지 않는다. 가져온 게 있으면 true. */
async function fillBookmark(id, force = false) {
  const first = findBlockAnywhere(id)
  if (!first || first[1].type !== 'bookmark' || !first[1].url) return false
  const url = first[1].url
  const meta = await fetchPageMeta(url)
  const hit = findBlockAnywhere(id) // 그사이 문서가 바뀌었을 수 있다
  if (!meta || !hit || hit[1].type !== 'bookmark' || hit[1].url !== url) return false
  const [p, b] = hit
  let changed = false
  for (const k of ['title', 'desc', 'thumb']) if (meta[k] && (force || !b[k]) && b[k] !== meta[k]) { b[k] = meta[k]; changed = true }
  if (changed) { touched(); if (p.id === S.pageId && rowEl(b.id)) refreshRow(b) }
  return !!(meta.title || meta.desc)
}
/** 북마크 편집: 주소·제목·설명·썸네일을 직접 고친다. */
async function editBookmark(id) {
  const b = blockById(id)
  if (!b || b.type !== 'bookmark' || S.mode !== 'edit') return
  let assetThumb = str(b.thumb).startsWith('asset:') ? b.thumb : ''
  const fUrl = h('input', { type: 'text', value: b.url, spellcheck: 'false', placeholder: 'https://…' })
  const fTitle = h('input', { type: 'text', value: b.title, placeholder: hostOf(b.url) || tt('제목') })
  const fDesc = h('textarea', { rows: '3', placeholder: tt('설명') })
  fDesc.value = b.desc || ''
  const fThumb = h('input', { type: 'text', value: assetThumb ? '' : b.thumb, spellcheck: 'false', placeholder: tt('이미지 주소 (https://…)') })
  const status = h('span', { class: 'st' })
  const preview = h('div', { class: 'md-thumb' })
  const paint = () => {
    const src = httpUrl(fThumb.value) || resolveSrc(assetThumb)
    preview.replaceChildren(src ? h('img', { src, alt: '', referrerpolicy: 'no-referrer' }) : tt('썸네일 없음'))
    fThumb.placeholder = assetThumb ? tt('파일에 담긴 이미지 사용 중 — 주소를 넣으면 바뀝니다') : tt('이미지 주소 (https://…)')
  }
  fThumb.addEventListener('input', paint)
  const body = h('div', { class: 'md-form' },
    h('label', null, tt('주소'), fUrl),
    h('label', null, tt('제목'), fTitle),
    h('label', null, tt('설명'), fDesc),
    h('label', null, tt('썸네일'), fThumb),
    h('div', { class: 'row' }, preview,
      h('button', { type: 'button', onclick: () => pickImages(async (f) => { if (f[0]) { assetThumb = await fileToAsset(f[0]); fThumb.value = ''; paint() } }) }, tt('이미지 고르기')),
      h('button', { type: 'button', onclick: () => { assetThumb = ''; fThumb.value = ''; paint() } }, tt('썸네일 지우기')),
      h('button', { type: 'button', onclick: async () => {
        const url = toHttpUrl(fUrl.value)
        if (!url) { status.textContent = tt('http(s) 주소를 넣으세요'); return }
        status.textContent = tt('가져오는 중…')
        const m = await fetchPageMeta(url)
        if (m && m.title) fTitle.value = m.title
        if (m && m.desc) fDesc.value = m.desc
        if (m && m.thumb) { fThumb.value = m.thumb; assetThumb = '' }
        paint()
        status.textContent = m && (m.title || m.desc) ? tt('가져왔습니다') : m ? tt('썸네일만 가져왔습니다. 제목과 설명은 직접 넣으세요') : tt('이 사이트는 정보를 읽을 수 없습니다. 직접 넣으세요')
      } }, tt('정보 가져오기'))),
    status)
  paint()
  const save = await modal({ title: tt('북마크 편집'), body, actions: [{ label: tt('취소'), value: null }, { label: tt('저장'), value: true, primary: true }] })
  if (!save) return
  const url = toHttpUrl(fUrl.value)
  if (!url) { toast(tt('http(s) 주소만 넣을 수 있습니다')); return }
  const cur = blockById(id)
  if (!cur || cur.type !== 'bookmark') return
  commit(() => {
    cur.url = url
    cur.title = fTitle.value.trim().slice(0, 500)
    cur.desc = fDesc.value.trim().slice(0, 2000)
    cur.thumb = httpUrl(fThumb.value) || assetThumb
  })
}

// -- 넣기·바꾸기 대화상자 --
async function openMediaDialog(id) {
  const b = blockById(id)
  if (!b || S.mode !== 'edit' || !MEDIA_TYPES.has(b.type)) return
  const t = b.type, meta = MEDIA_META[t], link = isLinkMedia(t)
  if (t === 'bookmark' && b.url) return editBookmark(id)
  const cur = link ? b.url : isRemote(b.src) ? b.src : ''
  const input = h('input', { type: 'text', value: cur, spellcheck: 'false',
    placeholder: t === 'embed' ? tt('https://… 또는 <iframe> 코드') : link ? 'https://…' : tt('https://… 또는 이 HTML 파일 옆의 파일 이름') })
  const desc = t === 'bookmark' ? tt('주소를 넣으면 제목·설명·썸네일이 있는 카드가 됩니다. 정보를 읽을 수 없는 사이트는 주소만으로 카드를 만들고, 나중에 직접 고칠 수 있습니다.')
    : t === 'embed' ? tt('YouTube · Vimeo · Figma · Google 지도 · CodePen 주소는 임베드용 주소로 바꿔 넣습니다. 그 밖의 주소는 그대로 넣습니다(임베드를 막아 둔 사이트는 보이지 않을 수 있습니다).')
      : tt('파일을 고르면 이 HTML 파일 안에 담습니다({size}보다 크면 링크로 둘지 묻습니다). 주소를 넣으면 링크로 둡니다.', { size: fmtBytes(MEDIA_WARN) })
  const body = h('div', { class: 'md-form' }, h('p', null, desc), input)
  const actions = [{ label: tt('취소'), value: null }]
  if (!link) actions.push({ label: tt('📁 파일 고르기'), run: () => { pickMediaFile(t, (f) => setMediaFile(id, f)); return null } })
  actions.push({ label: t === 'bookmark' ? tt('북마크 만들기') : t === 'embed' ? tt('임베드') : tt('주소로 넣기'), primary: true, run: () => input.value })
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return
    e.preventDefault()
    const btn = input.closest('.modal') && input.closest('.modal').querySelector('.acts .primary')
    if (btn) btn.click()
  })
  const answer = modal({ title: (b.url || b.src ? tt('{type} 바꾸기', { type: meta.label }) : tt('{type} 추가', { type: meta.label })), body, actions })
  input.focus()
  input.select()
  const v = await answer
  if (typeof v === 'string' && v.trim()) applyMediaUrl(id, v)
}
function applyMediaUrl(id, raw) {
  const b = blockById(id)
  if (!b || !MEDIA_TYPES.has(b.type)) return
  const t = b.type
  if (isLinkMedia(t)) {
    const url = toHttpUrl(t === 'embed' ? iframeSrcOf(raw) : raw)
    if (!url) { toast(tt('http(s) 주소만 넣을 수 있습니다')); return }
    if (url === b.url) return
    commit(() => {
      b.url = url
      if (t === 'bookmark') { b.title = ''; b.desc = ''; b.thumb = '' } else delete b.height
    })
    if (t === 'bookmark') fillBookmark(id)
    return
  }
  const url = toHttpUrl(raw, false), src = url || mediaSrc(raw)
  if (!src || src.startsWith('asset:') || (/^https?:/i.test(raw.trim()) && !url)) { toast(tt('주소를 읽을 수 없습니다')); return }
  const info = t === 'video' && url ? embedInfo(url) : null
  if (info && info.video) { // YouTube·Vimeo 주소는 플레이어 임베드로
    commit(() => { const cap = b.caption; convertBlock(b, 'embed'); b.url = url; b.caption = cap || '' })
    return
  }
  commit(() => { b.src = src; b.name = nameOfUrl(src); delete b.size })
}
/** ⋮⋮ 블록 메뉴에 덧붙는 항목. */
function mediaMenuItems(b) {
  if (!b || !MEDIA_TYPES.has(b.type)) return []
  const t = b.type, link = isLinkMedia(t), id = b.id
  const url = link ? b.url : isRemote(b.src) ? b.src : ''
  const swap = (to) => () => {
    const cur = blockById(id)
    if (!cur) return
    commit(() => { const u = cur.url, cap = cur.caption; convertBlock(cur, to); cur.url = u; cur.caption = cap || '' })
    if (to === 'bookmark') fillBookmark(id)
  }
  return [
    t === 'bookmark' && b.url && { label: tt('북마크 편집'), icon: '✎', hint: tt('제목 · 설명 · 썸네일'), action: () => editBookmark(id) },
    t === 'bookmark' && b.url && { label: tt('정보 다시 가져오기'), icon: '⟳', action: () => { fillBookmark(id, true).then((ok) => toast(ok ? tt('북마크 정보를 가져왔습니다') : tt('이 사이트는 정보를 읽을 수 없습니다. 북마크 편집에서 직접 넣으세요'), 4000)) } },
    t !== 'bookmark' && { label: link ? tt('주소 바꾸기') : tt('파일 바꾸기'), icon: MEDIA_META[t].icon, action: () => openMediaDialog(id) },
    t === 'bookmark' && b.url && { label: tt('임베드로 바꾸기'), icon: '🌐', action: swap('embed') },
    t === 'embed' && b.url && { label: tt('북마크로 바꾸기'), icon: '🔖', action: swap('bookmark') },
    (t === 'embed' || t === 'pdf') && b.height && { label: tt('기본 높이로'), icon: '↕', action: () => { const cur = blockById(id); if (cur) commit(() => { delete cur.height }) } },
    !link && isRemote(b.src) && { label: tt('파일에 담기'), icon: '⬇', hint: tt('외부 파일을 이 파일 안으로'), action: () => embedRemoteMedia(id) },
    url && { label: tt('주소 복사'), icon: '🔗', action: () => copyText(url, tt('주소를 복사했습니다')) },
  ]
}

// -- 붙여넣기·끌어 놓기 --
/** 미디어 블록을 캐럿이 있던 글 블록 자리에 만든다: 글이 비었으면 그 블록을 바꾸고, 아니면 아래에 넣는다. 다음 줄로 캐럿을 옮긴다. */
function placeMediaBlock(b, type, fields) {
  let nid = null, next = null
  commit(() => {
    const blocks = curPage().blocks
    let nb = b
    if (isRich(b.type) && !htmlToText(b.html).trim()) { convertBlock(b, type); Object.assign(b, fields) }
    else nb = insertAfter(b.id, newBlock(type, fields))
    nid = nb.id
    const i = blockIndex(nid)
    next = blocks[i + 1]
    if (!next) { next = newBlock('p'); setIndent(next, indentOf(nb)); blocks.push(next) }
  })
  if (next && isRich(next.type)) focusEditable(next.id, 0)
  return nid
}
/** 주소 하나만 붙여 넣었을 때: 링크로 넣고 "링크로 두기 / 북마크 / 임베드" 메뉴를 띄운다. 파일(이미지 아닌 것)은 블록으로 넣는다. */
function mediaPaste(dt, el, b) {
  const text = (dt.getData('text/plain') || '').trim()
  const files = Array.from(dt.files || [])
  if (!text && files.some((f) => !f.type.startsWith('image/'))) { addMediaFiles(files, b.id); return true }
  if (files.length || !isRich(b.type) || dt.getData(CLIP_TYPE) || !/^https?:\/\/[^\s<>"']+$/i.test(text)) return false
  const html = dt.getData('text/html')
  if (html && htmlToText(html.replace(/<(style|script|title)[\s\S]*?<\/\1\s*>/gi, '')).trim() !== text) return false
  const url = httpUrl(text)
  if (!url) return false
  if (!getSelection().isCollapsed) { document.execCommand('createLink', false, url); return true } // 고른 글자에 링크 걸기
  const start = caretOffset(el)
  document.execCommand('insertHTML', false, `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`)
  openUrlMenu(el, b.id, start, text, url)
  return true
}
function openUrlMenu(el, id, start, text, url) {
  const info = embedInfo(url), ft = mediaTypeOfUrl(url)
  const make = (type) => () => {
    const b = blockById(id)
    if (!b || !document.contains(el)) return
    // 붙여 넣은 글자가 그 자리에 그대로 있을 때만 걷어낸다
    if (el.textContent.slice(start, start + text.length) === text) rangeOf(el, start, start + text.length).deleteContents()
    syncEditable(el)
    const nid = placeMediaBlock(b, type, isLinkMedia(type) ? { url } : { src: url, name: nameOfUrl(url) })
    if (type === 'bookmark') fillBookmark(nid)
  }
  const onType = () => { if (menu === m) closeMenu() }
  const m = openMenu(caretRect() || el.getBoundingClientRect(), [
    { label: tt('링크로 두기'), icon: '🔗', hint: tt('닫기'), action: () => {} },
    { label: tt('북마크로 만들기'), icon: '🔖', hint: tt('제목·설명·썸네일 카드'), action: make('bookmark') },
    { label: tt('임베드'), icon: '🌐', hint: info && info.kind !== 'iframe' && info.kind !== 'link' ? info.label : tt('페이지 안에 넣어 보기'), action: make('embed') },
    ft && { label: tt('{type} 블록으로 넣기', { type: MEDIA_META[ft].label }), icon: MEDIA_META[ft].icon, action: make(ft) },
  ].filter(Boolean), { keyboard: true, onClose: () => ui.page.removeEventListener('input', onType) })
  ui.page.addEventListener('input', onType) // 계속 입력하면 메뉴는 닫힌다(링크로 남는다)
}
/** 바깥에서 끌어온 파일 가운데 이미지가 아닌 것이 있으면 여기서 모두 넣는다. */
function mediaDrop(e) {
  const files = Array.from(e.dataTransfer.files || []).filter((f) => !/\.html?$/i.test(f.name || ''))
  if (!files.some((f) => !f.type.startsWith('image/'))) return false
  if (S.mode !== 'edit') { toast(tt('파일을 넣으려면 편집 모드로 바꾸세요')); return true }
  if (pageLocked()) { toast(tt('잠긴 페이지입니다. 파일을 넣으려면 잠금을 해제하세요')); return true }
  const row = e.target.closest && e.target.closest('.blk')
  addMediaFiles(files, row ? row.dataset.id : null)
  return true
}
/** offidia끼리 복사·붙여넣기: 담긴 파일과 썸네일도 함께 옮긴다. */
function mediaClipAssets(b, assets) {
  if (!MEDIA_TYPES.has(b.type)) return
  for (const v of [b.src, b.thumb]) {
    const k = str(v).startsWith('asset:') ? v.slice(6) : null
    if (k && S.doc.assets[k]) assets[k] = S.doc.assets[k]
  }
}
function mediaAdoptClip(nb, assets) {
  for (const f of ['src', 'thumb']) {
    const v = str(nb[f])
    if (!v.startsWith('asset:')) continue
    const k = v.slice(6), data = str(assets[k])
    if (validAssetData(data)) S.doc.assets[k] = data
    else if (!S.doc.assets[k]) nb[f] = ''
  }
}

// -- 검색 · 내보내기 --
function mediaPlain(b) {
  return [b.title, b.desc, b.name, b.url, isRemote(b.src) ? b.src : '', htmlToText(b.caption || '')].filter(Boolean).join(' ')
}
function mediaMarkdown(b) {
  const cap = htmlToText(b.caption || '').trim(), esc = (s) => String(s).replace(/([\[\]])/g, '\\$1')
  if (b.type === 'bookmark') return b.url ? `[${esc(b.title || b.url)}](${b.url})` + (b.desc ? `\n\n> ${b.desc.replace(/\s*\n\s*/g, ' ')}` : '') : ''
  if (b.type === 'embed') return b.url ? `[${esc(cap || b.url)}](${b.url})` : ''
  const name = b.name || nameOfUrl(b.src) || MEDIA_META[b.type].label
  if (!b.src) return ''
  return b.src.startsWith('asset:') ? `*(${MEDIA_META[b.type].label}: ${cap || name})*` : `[${esc(cap || name)}](${b.src})`
}
function mediaHtml(b) {
  const cap = b.caption ? `<figcaption>${b.caption}</figcaption>` : ''
  if (isLinkMedia(b.type)) {
    if (!b.url) return ''
    const t = escapeHtml(b.type === 'bookmark' ? b.title || b.url : b.url)
    return `<p><a href="${escapeHtml(b.url)}">${t}</a>${b.type === 'bookmark' && b.desc ? `<br>${escapeHtml(b.desc)}` : ''}</p>` + (b.caption ? `<p>${b.caption}</p>` : '')
  }
  if (!b.src) return ''
  const name = escapeHtml(b.name || nameOfUrl(b.src) || MEDIA_META[b.type].label)
  if (b.src.startsWith('asset:')) return `<p>${MEDIA_META[b.type].icon} ${name}</p>` + (b.caption ? `<p>${b.caption}</p>` : '')
  const src = escapeHtml(b.src)
  if (b.type === 'video' || b.type === 'audio') return `<figure><${b.type} controls src="${src}"></${b.type}>${cap}</figure>`
  return `<p><a href="${src}">${name}</a></p>` + (b.caption ? `<p>${b.caption}</p>` : '')
}

