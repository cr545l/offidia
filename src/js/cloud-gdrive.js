// ---- 클라우드 공급자: Google Drive ---------------------------------------------------
// 앱: Google Cloud 콘솔 → 프로젝트 만들기 → Google Drive API 사용 설정 → OAuth 동의 화면(외부) →
//   사용자 인증 정보 › OAuth 클라이언트 ID › 유형 "TV 및 입력 제한 기기" → 클라이언트 ID와 클라이언트 보안 비밀.
//   동의 화면이 "테스트" 상태면 갱신 토큰이 7일마다 만료된다. "프로덕션"으로 게시하면 그렇지 않다(drive.file은 민감하지 않은 범위).
// 로그인: 기기 코드 — offidia가 코드를 보여 주고, 사용자가 google.com/device에서 넣고 허용한다. 리다이렉트가 필요 없다.
// 범위: drive.file — offidia가 만든 파일만 보고 고친다(다른 Drive 파일은 보이지 않는다).
// 버전: headRevisionId(내용이 바뀔 때만 바뀐다). Drive v3는 "이 버전일 때만 써라"를 문서로 보장하지 않아,
//   쓰기 직전에 버전을 다시 확인하고 다르면 ConflictError로 보낸다(확인과 쓰기 사이의 짧은 틈은 남는다).
// 올리기: 5MB 이하는 한 번에(media · multipart), 넘으면 이어 올리기(resumable).
const GD_API = 'https://www.googleapis.com/drive/v3', GD_UP = 'https://www.googleapis.com/upload/drive/v3', GD_OAUTH = 'https://oauth2.googleapis.com'
const GD_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GD_FIELDS = 'id,name,size,modifiedTime,headRevisionId,version,trashed'
const GD_SIMPLE_MAX = 5 * 1024 * 1024
function gdMeta(m) {
  m = isObj(m) ? m : {}
  return { id: str(m.id), name: str(m.name), rev: str(m.headRevisionId) || (m.version != null ? 'v' + m.version : ''), size: +m.size || 0, modified: Date.parse(m.modifiedTime) || 0 }
}
/** 기기 코드 1단계(/device/code)의 오류. 앱 키를 고쳐야 하는 것은 AppKeyError(연결 화면에서 원인과 함께 다시 묻는다) */
function gdStartError(res, j) {
  const err = str(j.error), desc = str(j.error_description)
  if (err === 'invalid_client' && /client type/i.test(desc))
    return cloudError('AppKeyError', tt('이 클라이언트는 유형이 “TV 및 입력 제한 기기”가 아니어서 쓸 수 없습니다(웹 애플리케이션 · 데스크톱 앱 유형은 안 됩니다). 아래 3번처럼 이 유형으로 클라이언트를 새로 만들고, 새 ID와 보안 비밀을 넣으세요.'))
  if (err === 'invalid_client')
    return cloudError('AppKeyError', tt('Google에서 이 클라이언트 ID를 찾지 못했습니다. 콘솔에서 복사한 값 전체(….apps.googleusercontent.com)를 그대로 넣었는지 확인하세요.'))
  if (err === 'invalid_scope' || err === 'unauthorized_client')
    return cloudError('AppKeyError', tt('이 클라이언트로는 Drive 권한(drive.file)을 받을 수 없습니다({reason}). 클라이언트 유형이 “TV 및 입력 제한 기기”인지, 프로젝트에서 Google Drive API를 사용 설정했는지 확인하세요.', { reason: desc || err }))
  if (res.status >= 500 || !res.status) return cloudError('NetworkError', tt('Google이 잠시 응답하지 않습니다. 잠시 뒤 다시 시도하세요'))
  return new Error(tt('Google 로그인을 시작하지 못했습니다') + (desc || err ? ` (${desc || err})` : ` (HTTP ${res.status})`))
}
function gdErr(res) {
  const j = res.json(), e = j && isObj(j.error) ? j.error : {}
  return { reason: str(Array.isArray(e.errors) && e.errors[0] && e.errors[0].reason) || str(e.status), msg: str(e.message) || str(j && j.error_description) }
}
function gdCheck(res, what) {
  if (res.ok) return res
  const { reason, msg } = gdErr(res)
  if (res.status === 404) throw cloudError('NotFoundError', tt('Google Drive에서 파일을 찾을 수 없습니다'))
  if (res.status === 403 && /storageQuota/i.test(reason)) throw cloudError('QuotaExceededError', tt('Google Drive 저장 공간이 부족합니다'))
  if (res.status === 429 || res.status >= 500 || (res.status === 403 && /rate|limit/i.test(reason))) throw cloudError('NetworkError', tt('Google Drive가 잠시 응답하지 않습니다'))
  if (res.status === 403) throw cloudError('NotAllowedError', tt('Google Drive 권한이 없습니다') + (msg ? ` (${msg})` : ''))
  throw new Error(tt('Google Drive {what} 실패: HTTP {status}', { what, status: res.status }) + (msg ? ' · ' + msg : ''))
}
async function gdCall(url, opt, what) {
  const res = await cloudCall('gdrive', (tok) => cloudFetch(url, { ...opt, headers: { ...(opt && opt.headers), Authorization: 'Bearer ' + tok } }))
  return gdCheck(res, what)
}
const gdFile = (id) => GD_API + '/files/' + encodeURIComponent(id)
async function gdStat(ref, signal) {
  const m = (await gdCall(gdFile(ref.id) + '?fields=' + GD_FIELDS, { signal }, tt('파일 정보', null, 'op'))).json()
  if (!isObj(m) || m.trashed) throw cloudError('NotFoundError', tt('Google Drive에서 파일을 찾을 수 없습니다(휴지통?)'))
  return gdMeta(m)
}
/** 5MB가 넘는 파일: 이어 올리기 주소를 받아 내용을 한 번에 보낸다. onProgress(sent, total): 올린 바이트(저장 진행) */
async function gdResumable(method, url, meta, text, onProgress) {
  const start = await gdCall(url, { method, headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'text/html' }, body: JSON.stringify(meta) }, tt('이어 올리기', null, 'op'))
  // 이어 올리기 주소는 Location 머리글로 온다. 브라우저가 그 머리글을 못 읽으면(CORS로 내보이지 않으면) Google이 늘 내보이는
  // X-GUploader-UploadID로 같은 주소(시작 주소 + upload_id)를 만든다 — 실제 API로 확인: tests/live/gdrive.js
  const uid = start.headers.get('x-guploader-uploadid')
  const loc = start.headers.get('location') || (uid ? url + '&upload_id=' + encodeURIComponent(uid) : '')
  if (!loc) throw new Error(tt('Google Drive가 이어 올리기 주소를 주지 않았습니다(5MB가 넘는 파일)'))
  return gdCheck(await cloudFetch(loc, { method: 'PUT', timeout: CLOUD_UPLOAD_TIMEOUT, progress: onProgress, headers: { 'Content-Type': 'text/html; charset=UTF-8' }, body: text }), tt('이어 올리기', null, 'op')).json()
}
async function gdToken(params) {
  const res = await cloudFetch(GD_OAUTH + '/token', { method: 'POST', body: new URLSearchParams(params) })
  return { res, j: res.json() || {} }
}

CLOUD.gdrive = {
  name: 'Google Drive',
  login: 'device',
  where: tt('Google Drive에서 offidia가 만든 파일'),
  blurb: tt('offidia가 만든 파일에만 접근합니다. 화면에 나오는 코드를 google.com/device에 넣으면 됩니다.'),
  consoleUrl: 'https://console.cloud.google.com/auth/clients',
  consoleName: tt('Google Cloud 콘솔'),
  fields: [
    { key: 'clientId', label: tt('클라이언트 ID'), hint: '….apps.googleusercontent.com' },
    { key: 'clientSecret', label: tt('클라이언트 보안 비밀'), hint: 'GOCSPX-…', secret: true },
  ],
  setup: [
    tt('프로젝트를 만들고 “Google Drive API”를 사용 설정합니다.'),
    tt('OAuth 동의 화면(Google 인증 플랫폼)을 “외부”로 만들고, 쓸 계정을 테스트 사용자로 넣거나 프로덕션으로 게시합니다(테스트 상태면 7일마다 다시 로그인).'),
    tt('클라이언트 › 클라이언트 만들기에서 애플리케이션 유형을 꼭 “TV 및 입력 제한 기기(TVs and Limited Input devices)”로 고릅니다. 웹 애플리케이션 · 데스크톱 앱 유형은 쓸 수 없습니다.'),
    tt('만든 클라이언트의 ID와 보안 비밀을 아래에 붙여넣습니다.'),
  ],
  fatal401: () => false,
  errText: (res) => gdErr(res).msg,
  /** 기기 코드 1단계: 사용자에게 보일 코드 */
  async deviceStart(app) {
    const res = await cloudFetch(GD_OAUTH + '/device/code', { method: 'POST', body: new URLSearchParams({ client_id: app.clientId, scope: GD_SCOPE }) })
    const j = res.json() || {}
    if (!res.ok || !j.device_code) throw gdStartError(res, j)
    return { device: str(j.device_code), code: str(j.user_code), url: str(j.verification_url) || str(j.verification_uri) || 'https://www.google.com/device',
      interval: Math.max(1, +j.interval || 5), until: Date.now() + (+j.expires_in || 1800) * 1000 }
  },
  /** 기기 코드 2단계: 허용했는지 묻는다 → { done } | { wait, slower } */
  async devicePoll(app, st) {
    const { res, j } = await gdToken({ client_id: app.clientId, client_secret: app.clientSecret, device_code: st.device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' })
    if (res.ok && j.access_token) {
      if (!j.refresh_token) throw new Error(tt('Google이 갱신 토큰을 주지 않았습니다'))
      return { done: { refresh: j.refresh_token, access: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 } }
    }
    const err = str(j.error)
    if (err === 'authorization_pending') return { wait: true }
    if (err === 'slow_down') return { wait: true, slower: true }
    if (err === 'access_denied') throw new Error(tt('Google에서 허용하지 않았습니다'))
    if (err === 'expired_token') throw new Error(tt('코드가 만료되었습니다. 닫고 다시 시도하세요'))
    // 1단계에서 클라이언트 ID는 확인됐으니, 여기서 클라이언트를 거절하면 보안 비밀이 그 ID의 것이 아니다
    if (err === 'invalid_client') throw cloudError('AppKeyError', tt('클라이언트 보안 비밀이 이 클라이언트 ID와 맞지 않습니다. 콘솔에서 같은 클라이언트의 보안 비밀을 다시 복사해 넣으세요.'))
    if (res.status >= 500) throw cloudError('NetworkError', tt('Google이 잠시 응답하지 않습니다'))
    throw new Error(tt('Google 로그인 실패') + (j.error_description || err ? ` (${j.error_description || err})` : ` (HTTP ${res.status})`))
  },
  async refresh(app, refresh) {
    const { res, j } = await gdToken({ client_id: app.clientId, client_secret: app.clientSecret, refresh_token: refresh, grant_type: 'refresh_token' })
    if (res.ok && j.access_token) return { access: j.access_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 }
    const why = str(j.error_description) || str(j.error)
    if (res.status === 400 || res.status === 401) throw cloudError('NotAllowedError', tt('Google 로그인이 만료되었습니다') + (why ? ` (${why})` : ''))
    throw cloudError('NetworkError', tt('Google 토큰을 갱신하지 못했습니다 (HTTP {status})', { status: res.status }))
  },
  async revoke(auth) { await cloudFetch(GD_OAUTH + '/revoke', { method: 'POST', body: new URLSearchParams({ token: auth.refresh }) }) },
  async account() {
    const j = (await gdCall(GD_API + '/about?fields=user(displayName,emailAddress)', {}, tt('계정 정보', null, 'op'))).json() || {}
    return isObj(j.user) ? str(j.user.emailAddress) || str(j.user.displayName) : ''
  },
  /** offidia가 만든 HTML 파일들(최근 것부터). drive.file 범위라 다른 파일은 나오지 않는다 */
  async list() {
    const q = new URLSearchParams({ q: "trashed=false and mimeType='text/html'", fields: `nextPageToken,files(${GD_FIELDS})`, orderBy: 'modifiedTime desc', pageSize: '100', spaces: 'drive' })
    const all = []
    for (let n = 0; n < 20; n++) { // 한 번에 다 오지 않을 수 있다: 빠지면 이어 둔 파일이 목록에 없어 새 파일을 만들게 된다
      const j = (await gdCall(GD_API + '/files?' + q, {}, tt('목록', null, 'op'))).json() || {}
      if (Array.isArray(j.files)) all.push(...j.files)
      if (!j.nextPageToken) break
      q.set('pageToken', str(j.nextPageToken))
    }
    return all.filter((f) => isObj(f) && !f.trashed).map(gdMeta)
  },
  stat: gdStat,
  /** 내려받은 뒤 버전을 다시 보고, 그 사이 바뀌었으면 한 번 더 받는다(내용과 버전을 맞춘다). onProgress(got, total): 받은 바이트 */
  async read(ref, known, signal, as, onProgress) {
    let want = known && known.rev, size = known && known.size
    for (let i = 0; ; i++) {
      const res = await gdCall(gdFile(ref.id) + '?alt=media', { timeout: CLOUD_UPLOAD_TIMEOUT, signal, as, progress: onProgress, size }, tt('내려받기', null, 'op'))
      const m = await gdStat(ref, signal)
      if (!want || m.rev === want || i >= 2) return { text: res.body, ...m }
      want = m.rev; size = m.size
    }
  },
  /** 쓰기 직전에 버전을 확인한다. 다르면 ConflictError. onProgress(sent, total): 올린 바이트(저장 진행) */
  async write(ref, text, rev, onProgress) {
    if (rev) { const cur = await gdStat(ref); if (cur.rev !== rev) throw cloudError('ConflictError', tt('Google Drive의 파일이 그 사이 다른 곳에서 바뀌었습니다')) }
    const url = GD_UP + '/files/' + encodeURIComponent(ref.id) + '?fields=' + GD_FIELDS
    if (utf8Len(text) > GD_SIMPLE_MAX) return gdMeta(await gdResumable('PATCH', url + '&uploadType=resumable', {}, text, onProgress))
    return gdMeta((await gdCall(url + '&uploadType=media', { method: 'PATCH', timeout: CLOUD_UPLOAD_TIMEOUT, progress: onProgress, headers: { 'Content-Type': 'text/html; charset=UTF-8' }, body: text }, tt('저장', null, 'op'))).json())
  },
  async create(name, text, onProgress) {
    const meta = { name, mimeType: 'text/html' }, url = GD_UP + '/files?fields=' + GD_FIELDS
    if (utf8Len(text) > GD_SIMPLE_MAX) return gdMeta(await gdResumable('POST', url + '&uploadType=resumable', meta, text, onProgress))
    const b = 'offidia-' + Math.random().toString(36).slice(2)
    const body = new Blob([`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n`, text, `\r\n--${b}--\r\n`])
    return gdMeta((await gdCall(url + '&uploadType=multipart', { method: 'POST', timeout: CLOUD_UPLOAD_TIMEOUT, progress: onProgress, headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body }, tt('새 파일 올리기', null, 'op'))).json())
  },
}
