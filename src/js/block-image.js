// ---- 이미지 ------------------------------------------------------------------
function pickImages(cb) {
  const inp = h('input', { type: 'file', accept: 'image/*', multiple: true })
  inp.addEventListener('change', () => cb(Array.from(inp.files || [])))
  inp.click()
}
function readAsDataURL(file) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file) })
}
/** 큰 사진은 줄여서 넣는다 — 모든 바이트가 이 HTML 파일 안에 들어가기 때문. */
async function shrink(dataUrl, type) {
  if (!/^image\/(png|jpeg|webp)$/.test(type)) return dataUrl
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight))
  if (scale === 1 && dataUrl.length < 1.2e6) return dataUrl
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * scale)
  c.height = Math.round(img.naturalHeight * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  const out = c.toDataURL(type === 'image/png' ? 'image/png' : 'image/webp', 0.86)
  return out.length < dataUrl.length ? out : dataUrl
}
async function fileToAsset(file) {
  const raw = await readAsDataURL(file)
  const data = await shrink(raw, file.type).catch(() => raw)
  const key = 'img-' + cyrb53(data).toString(36)
  if (!S.doc.assets[key] && !docRoom(data.length)) return '' // 문서 하나에 담을 수 있는 크기를 넘는다: 넣지 않고 나누기를 묻는다(doc-split.js)
  S.doc.assets[key] = data
  return 'asset:' + key
}
async function insertImages(files, afterId) {
  if (isTrashView()) return
  const srcs = []
  for (const f of files) { const src = await fileToAsset(f); if (!src) break; srcs.push(src) }
  if (!srcs.length) return
  const nbs = srcs.map((src) => newBlock('image', { src }))
  commit(() => {
    const blocks = curPage().blocks
    const anchor = afterId && blockById(afterId)
    if (!anchor) { blocks.push(...nbs); return }
    for (const nb of nbs) setIndent(nb, indentOf(anchor))
    const i = blockIndex(anchor.id)
    if (anchor.type === 'p' && !htmlToText(anchor.html)) blocks.splice(i, 1, ...nbs)
    else blocks.splice(i + 1, 0, ...nbs)
  })
}
async function setImage(id, file) {
  const src = await fileToAsset(file)
  const b = blockById(id)
  if (b && src) commit(() => { b.src = src })
}
// 다른 사이트의 이미지(노션에서 붙여 넣은 이미지 등)를 이 파일 안으로 가져온다.
// 브라우저 보안상 그 사이트가 다른 출처의 읽기를 허용(CORS)할 때만 된다. 안 되면 링크로 남기고 알린다.
const isRemote = (src) => /^https?:/i.test(src || '')
async function fetchAsAsset(url) {
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (res.ok) { const blob = await res.blob(); if (/^image\//.test(blob.type)) return await fileToAsset(blob) }
  } catch { /* 허용하지 않음, 네트워크 오류 */ }
  try { // 파일 형식을 밝히지 않는 서버: 그림으로 읽어 캔버스로 옮겨 본다
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.naturalWidth
    c.height = img.naturalHeight
    c.getContext('2d').drawImage(img, 0, 0)
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'))
    if (blob) return await fileToAsset(blob)
  } catch { /* 교차 출처로 오염된 캔버스 */ }
  return null
}
/** 노션 이미지 프록시(notion.so/image/<원본 주소>)는 원본 주소로도 한 번 더 시도한다. */
function imageCandidates(url) {
  const out = [url]
  const m = url.match(/^https:\/\/(?:www\.)?notion\.so\/image\/([^?]+)/i)
  if (m) { try { const inner = decodeURIComponent(m[1]); if (/^https?:/i.test(inner)) out.push(inner) } catch { /* 무시 */ } }
  return out
}
const embedding = new Set()
/** 노션 같은 곳의 비공개 파일은 서명이 붙은 임시 주소로 복사된다(보통 1시간 안에 만료). */
function isSignedUrl(u) { return /[?&](X-Amz-Signature|X-Amz-Expires|Expires|Signature|se|sig)=/i.test(u || '') }
async function embedRemoteImages(urls, missing = 0) {
  urls = [...new Set(urls.filter((u) => isRemote(u) && !embedding.has(u)))]
  if (!urls.length) return
  urls.forEach((u) => embedding.add(u))
  // 진행은 상단 바의 상태 표시에: 끝난 개수의 비율(sync-progress.js의 busyJob). 끝난 결과는 아래 알림으로
  const job = busyJob(tt('이미지 {n}개를 이 파일에 담는 중…', { n: urls.length })), got = new Map()
  let done = 0
  job.count(0, urls.length)
  try {
    await Promise.all(urls.map(async (u) => {
      try { for (const c of imageCandidates(u)) { const src = await fetchAsAsset(c); if (src) { got.set(u, src); return } } } finally { job.count(++done, urls.length) }
    }))
  } finally { urls.forEach((u) => embedding.delete(u)); job.stop() }
  // 그사이 문서가 바뀌었을 수 있으니 지금 문서에서 같은 주소를 찾아 바꾼다(실행 취소 단계는 만들지 않는다)
  const changed = []
  for (const p of S.doc.pages) for (const b of p.blocks) if (b.type === 'image' && got.has(b.src)) { b.src = got.get(b.src); if (p.id === S.pageId) changed.push(b) }
  if (got.size) { touched(); for (const b of changed) refreshRow(b) }
  const linked = urls.length - got.size, fail = linked + missing
  const signed = urls.filter((u) => !got.has(u) && isSignedUrl(u)).length
  if (fail) {
    const msg = [linked ? tt('이미지 {n}개는 원본 사이트가 허용하지 않아 이 파일에 담지 못했습니다 (링크로 남김).', { n: fail }) : tt('이미지 {n}개는 원본 사이트가 허용하지 않아 이 파일에 담지 못했습니다.', { n: fail })]
    if (signed) msg.push(tt('그중 {n}개는 곧 만료되는 임시 주소입니다.', { n: signed }))
    msg.push(tt('이미지를 직접 복사해 붙여넣거나 파일을 끌어다 놓으면 담깁니다.'))
    toast(msg.join(' '), 9000)
  } else toast(tt('이미지 {n}개를 이 파일에 담았습니다', { n: got.size }))
}
/** 블록 한 줄만 다시 그린다(다른 블록의 캐럿을 건드리지 않게). */
function refreshRow(b) {
  const row = rowEl(b.id)
  if (!row) return
  const fresh = renderBlock(b, 0, S.mode === 'edit' && !pageLocked(), parseFloat(row.style.getPropertyValue('--indent')) || 0)
  fresh.classList.toggle('bsel', row.classList.contains('bsel'))
  row.replaceWith(fresh)
}

