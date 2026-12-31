// ---- Device copies (Android app) ----------------------------------------------------------------
// build.mjs puts this file into the editor's closure, before the app starts. viewer.js keeps the library (which documents, which is open).
// A document that is synced with Dropbox · Google Drive, or locked with a passphrase, is kept in IndexedDB instead of a snapshot file:
// · one transaction writes the text and only the assets that changed (browser-draft.js), so a document with many pictures is cheap to keep
// · a locked document is stored encrypted, text and pictures (doc-crypt.js). Its key lives in memory only: the app asks for the passphrase when it opens it
// · dirty: it has edits the cloud does not have yet · base: fingerprint of the cloud's document when they last matched. With these a restart tells
//   "upload my edits" from "take the newer cloud version" from "both changed: ask" (sync-connect.js, isOwnBlock and adopt)
// Record: { at, dirty, base, body | enc }
const deviceKey = (id) => DEVICE_COPY + id
const DEVICE = { kept: '', failed: '', timer: 0, first: 0, size: 0, body: null }
const DEVICE_WAIT = 700, DEVICE_MAX = 5000
/** What the copy must match: it is written again when this changes */
const deviceSig = () => [S.doc.docId, S.rev, dirty(), ownHash, ENC.kid, !!cloudLink()].join('|')
/** Note what the cloud last had. The cloud engine keeps it in F.lastBody, in memory only */
function deviceBase() {
  if (F.handle && F.lastBody != null && F.lastBody !== DEVICE.body) { DEVICE.body = F.lastBody; ownHash = blockHash(F.lastBody) }
}
/** Called on every status change: edited, uploaded, taken from the cloud, connected, disconnected, passphrase changed */
function deviceNote() {
  if (!window.offidiaMobile.usesDeviceCopy()) return
  deviceBase()
  const sig = deviceSig()
  if (sig === DEVICE.kept || sig === DEVICE.failed) return
  const now = Date.now(), wait = DEVICE_WAIT + Math.min(4000, DEVICE.size / 2000) // large text: write less often
  if (!DEVICE.first) DEVICE.first = now
  clearTimeout(DEVICE.timer)
  DEVICE.timer = setTimeout(() => void window.offidiaMobile.keep(), now - DEVICE.first > DEVICE_MAX ? 0 : wait)
}
/** The open document as it is now, or null when the stored copy already matches */
function deviceSnap() {
  clearTimeout(DEVICE.timer); DEVICE.first = 0
  deviceBase()
  const sig = deviceSig(), doc = S.doc, rev = S.rev
  if (sig === DEVICE.kept) return null
  const body = docText(doc, true), assets = Object.fromEntries(docAssetKeys(doc).map((k) => [k, doc.assets[k]])), enc = encOn() ? { ...ENC } : null
  const link = cloudLink(), meta = { at: Date.now(), dirty: !!link && dirty(), base: ownHash }
  DEVICE.size = body.length
  return {
    docId: doc.docId, page: S.pageId, locked: !!enc, cloud: !!link, title: enc ? (link && link.name) || tt('잠긴 문서') : doc.title,
    write: (id) => draftQueue(async () => draftIdbPut(deviceKey(id), { ...meta, ...(enc ? { enc: await encSealDoc(body, doc.docId, enc) } : { body }) }, assets, enc)),
    done() {
      if (S.doc !== doc) return
      if (!cloudLink() && !F.handle && S.rev === rev) S.savedRev = rev // no cloud file: the device copy is where it is saved
      DEVICE.failed = ''
      // savedRev above is part of the signature. Anything else that changed meanwhile is written by the next note
      DEVICE.kept = link || F.handle ? sig : [doc.docId, rev, false, ownHash, ENC.kid, false].join('|')
      renderStatus()
    },
    failed() { if (S.doc === doc) DEVICE.failed = sig }, // try again after the next change, not in a loop
  }
}
async function deviceEnvelope(id) {
  const v = (await draftTx('readonly', (d) => d.get(deviceKey(id)))).result
  if (!v) throw new Error(tt('문서를 읽을 수 없습니다'))
  return { v, env: typeof v.enc === 'string' ? encEnvelope(v.enc) : null }
}
/** Ask for the passphrase of a locked copy unless this run already has its key. false: canceled */
async function deviceUnlock(id, name) {
  const { env } = await deviceEnvelope(id)
  return !env || ENC_KEYS.has(encKid(env.salt, env.iter)) || !!(await encAsk(env, name))
}
/** { doc, dirty, base, enc }. The key of a locked copy must be known (deviceUnlock) */
async function deviceRead(id) {
  await DRAFT.chain
  const { v, env } = await deviceEnvelope(id), key = env && ENC_KEYS.get(encKid(env.salt, env.iter))
  const got = await draftIdbGet(deviceKey(id)), doc = got && parseDocText(got.body, got.assets)
  if (!doc) throw new Error(tt('문서를 읽을 수 없습니다'))
  DRAFT.wrote.set(deviceKey(id), { kid: env ? encKid(env.salt, env.iter) : '', m: new Map(Object.entries(got.assets)) }) // unchanged pictures are not written again
  return { doc, dirty: !!v.dirty, base: v.base || '', enc: env ? await encMake(key, encUnB64(env.salt), env.iter) : null }
}
/** The document on screen came from this copy (null: from somewhere else) */
function deviceOpened(copy) {
  clearTimeout(DEVICE.timer)
  Object.assign(DEVICE, { kept: '', failed: '', first: 0, body: null, size: 0 })
  ownHash = copy ? copy.base : ''
  if (!copy) return
  if (copy.dirty) S.savedRev = -1
  if (copy.stored !== false) DEVICE.kept = deviceSig()
}
/** The lock screen at start. Resolves to the opened copy, or null for "later" */
const deviceGate = async (id) => {
  const { env } = await deviceEnvelope(id)
  if (!env) return deviceRead(id)
  return new Promise((resolve) => encBootGate(resolve, { env, open: () => deviceRead(id), later: () => resolve(null) }))
}
/** A locked HTML file that offidiaParse just opened: its key, so that its copy on the device stays locked */
async function deviceFileLock(html) {
  const env = encEnvelope(splitDocHtml(html).body), key = env && ENC_KEYS.get(encKid(env.salt, env.iter))
  return key ? encMake(key, encUnB64(env.salt), env.iter) : null
}
/** Copies that lost their document: the app was closed while deleting it */
async function deviceSweep(ids) {
  const keep = new Set(ids.map(deviceKey)), keys = (await draftTx('readonly', (d) => d.getAllKeys())).result
  for (const k of keys) if (String(k).startsWith(DEVICE_COPY) && !keep.has(k)) await draftQueue(() => draftIdbDel(k))
}
/** 'saving' · 'queued' (kept on the device, waiting for the cloud) · 'saved' */
const deviceState = () => (deviceSig() !== DEVICE.kept ? 'saving' : cloudLink() && dirty() ? 'queued' : 'saved')
/** Another document takes the screen: a reconnect that is still running for the last one must not touch it */
function deviceLeave() {
  const job = cloudResuming
  if (job) { cloudResuming = null; job.ctl.abort(); job.stop(); cloudBarHide() }
  cloudDeclined = false; cloudWantEdit = false; cloudOffline = false
}
