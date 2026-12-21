#!/usr/bin/env node
// Android 앱(mobile/)의 서명한 릴리즈 APK · AAB 만들기. Publish(tools/release.mjs)가 부른다. 혼자 돌려도 된다.
// Node 내장 모듈 + npm · Android SDK · JDK 만 쓴다.
//
//   node tools/android-apk.mjs --out <파일.apk>      GitHub 릴리즈에 offidia.apk 로 올리는 APK
//   node tools/android-apk.mjs --aab <파일.aab>      Google Play Console 에 올리는 AAB(앱 번들). GitHub 에는 올리지 않는다
//   둘을 함께 줘도 된다(Gradle 을 한 번만 돈다).
//
// 하는 일: mobile/node_modules 가 없으면 npm ci → node mobile/build.mjs(편집기를 묶어 www/ 와 www/version.json) →
//   cap sync android → gradlew :app:assembleRelease(--aab 면 :app:bundleRelease 도) → 서명 · 버전을 확인하고 복사한다.
//   APK 는 --aab 만 줘도 만든다: 패키지 · 버전 · 서명 확인의 기준이다.
//   빌드는 작업 트리의 src/ · mobile/ 을 쓴다(release.mjs 는 커밋하지 않은 변경이 없을 때만 부른다).
// 버전: versionName 은 편집기의 APP_VERSION(주.부.리비전 수), versionCode 는 리비전 수다(www/version.json → mobile/android/app/build.gradle).
//   Play 와 GitHub 의 APK 가 같은 규칙이라 커밋이 늘면 versionCode 도 는다.
// 필요한 것
//   - Android SDK: ANDROID_HOME · ANDROID_SDK_ROOT · mobile/android/local.properties 의 sdk.dir, 모두 없으면 OS 기본 위치(Android Studio 가 까는 곳)
//   - JDK 21: JAVA_HOME, 없으면 Android Studio 의 jbr
//   - 서명 키(환경변수. mobile/android/app/build.gradle 이 읽는다. 서명하지 않은 APK 는 설치되지 않고 AAB 는 Play 가 받지 않으므로 없으면 멈춘다)
//       OFFIDIA_ANDROID_KEYSTORE                 키 저장소(.jks · .p12)
//       OFFIDIA_ANDROID_KEY_ALIAS                키 별칭
//       OFFIDIA_ANDROID_KEYSTORE_PASSWORD        저장소 비밀번호(키 비밀번호가 다르면 OFFIDIA_ANDROID_KEY_PASSWORD 도)
//       OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI  Windows: 비밀번호 대신 ConvertFrom-SecureString 으로 잠근 비밀번호 파일(이 사용자 계정만 연다)
//   GitHub 의 APK 와 Play 의 앱은 서명이 다르면(Play 앱 서명) 서로 위에 설치되지 않는다.
//   AAB 는 이 키(업로드 키)로 서명한다. Play 가 앱 서명 키로 다시 서명해 사용자에게 보낸다.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const mobile = path.join(root, 'mobile')
const android = path.join(mobile, 'android')
const win = process.platform === 'win32'
const APP_ID = 'tc.wo.limdh.offidia'

class ApkError extends Error {}
const fail = (msg) => { throw new ApkError(msg) }

/** 명령을 돌린다. quiet 가 아니면 출력이 그대로 흐른다. shell: Windows 의 .bat · .cmd(npm · gradlew)는 셸로만 돌릴 수 있다 */
function run(cmd, argv, { cwd = root, env = process.env, quiet = true, shell = false } = {}) {
  const r = spawnSync(cmd, argv, { cwd, env, shell, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit' })
  return { ok: !r.error && r.status === 0, out: (r.stdout || '').trim(), err: r.error ? r.error.message : (r.stderr || '').trim() }
}

/** Android SDK 폴더(없으면 null) */
function sdkDir() {
  for (const v of [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT]) if (v && fs.existsSync(v)) return v
  try {
    const m = /^sdk\.dir=(.+)$/m.exec(fs.readFileSync(path.join(android, 'local.properties'), 'utf8'))
    if (m) { const d = m[1].trim().replace(/\\:/g, ':').replace(/\\\\/g, '\\'); if (fs.existsSync(d)) return d }
  } catch { /* local.properties 없음 */ }
  const home = os.homedir()
  const guess = win ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Android', 'Sdk')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Android', 'sdk') : path.join(home, 'Android', 'Sdk')
  return fs.existsSync(guess) ? guess : null
}
/** JDK 폴더: JAVA_HOME, 없으면 Android Studio 의 jbr(없으면 null — gradlew 가 PATH 의 java 를 쓴다) */
function javaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME)) return process.env.JAVA_HOME
  const jbr = win ? path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Android', 'Android Studio', 'jbr')
    : process.platform === 'darwin' ? '/Applications/Android Studio.app/Contents/jbr/Contents/Home' : '/opt/android-studio/jbr'
  return fs.existsSync(jbr) ? jbr : null
}
/** 가장 새 build-tools 의 도구(apksigner · aapt2). 없으면 null */
function buildTool(sdk, name) {
  const dir = path.join(sdk, 'build-tools')
  let vers = []
  try { vers = fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) } catch { return null }
  for (const v of vers) for (const f of win ? [name + '.bat', name + '.exe'] : [name]) if (fs.existsSync(path.join(dir, v, f))) return path.join(dir, v, f)
  return null
}

/** 서명 인증서의 SHA-256(소문자 16진수). APK 는 apksigner, AAB(jar 서명)는 keytool 로 읽는다. 읽지 못하면 '' */
function apkCert(signer, apk, env) {
  const r = signer.endsWith('.bat') ? run(`"${signer}" verify --print-certs "${apk}"`, [], { env, shell: true }) : run(signer, ['verify', '--print-certs', apk], { env })
  if (!r.ok) fail(`APK 서명 확인 실패\n${r.err || r.out}`)
  return ((/certificate SHA-256 digest: ([0-9a-f]{64})/i.exec(r.out) || [])[1] || '').toLowerCase()
}
function jarCert(java, file) {
  const keytool = java ? path.join(java, 'bin', win ? 'keytool.exe' : 'keytool') : 'keytool'
  const r = run(keytool, ['-J-Duser.language=en', '-printcert', '-jarfile', file]) // 영어로: 'SHA256:' 줄을 읽는다
  const m = /SHA-?256:\s*([0-9A-F:]{95})/i.exec(r.out)
  return m ? m[1].replace(/:/g, '').toLowerCase() : ''
}

/** zip(AAB)에서 파일 하나를 꺼낸다(중앙 디렉터리로 찾는다). 없으면 null */
function zipEntry(file, name) {
  const buf = fs.readFileSync(file)
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  if (eocd < 0) return null
  for (let p = buf.readUInt32LE(eocd + 16), n = buf.readUInt16LE(eocd + 10); n-- > 0 && buf.readUInt32LE(p) === 0x02014b50;) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28)
    const next = p + 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
    if (buf.toString('utf8', p + 46, p + 46 + nameLen) === name) {
      const at = buf.readUInt32LE(p + 42), data = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28)
      const raw = buf.subarray(data, data + size)
      return method === 0 ? raw : method === 8 ? zlib.inflateRawSync(raw) : null
    }
    p = next
  }
  return null
}
/** AAB 의 매니페스트(aapt2 protobuf XML)에 속성 이름=값이 있는지. 속성은 name(필드 2) 다음에 value(필드 3, 원문 글자)가 온다 */
const protoAttr = (xml, name, value) => xml.includes(Buffer.concat([Buffer.from(name), Buffer.from([0x1a, Buffer.byteLength(value)]), Buffer.from(value)]))

/** Windows DPAPI 로 잠근 비밀번호 파일(ConvertFrom-SecureString 결과)을 연다. 비밀번호는 출력하지 않는다 */
function dpapiPassword(file) {
  if (!win) fail('OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI 는 Windows 에서만 쓸 수 있습니다. OFFIDIA_ANDROID_KEYSTORE_PASSWORD 를 주세요.')
  if (!fs.existsSync(file)) fail(`OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI 파일이 없습니다: ${file}`)
  const script = '$s = Get-Content -LiteralPath $env:OFFIDIA_DPAPI_FILE -Raw | ConvertTo-SecureString; ' +
    '[Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)))'
  const r = run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, OFFIDIA_DPAPI_FILE: file } })
  if (!r.ok || !r.out) fail(`비밀번호 파일을 열지 못했습니다(이 파일을 만든 Windows 사용자 계정에서만 열립니다): ${file}`)
  return r.out
}

/** 서명 설정을 확인하고 gradle 에 줄 환경변수를 돌려준다. 빠진 것이 있으면 멈춘다(빌드 전에 부른다) */
export function signingEnv(env = process.env) {
  const store = env.OFFIDIA_ANDROID_KEYSTORE
  if (!store) fail('APK · AAB 를 서명할 키가 없습니다. OFFIDIA_ANDROID_KEYSTORE · OFFIDIA_ANDROID_KEY_ALIAS · OFFIDIA_ANDROID_KEYSTORE_PASSWORD 를 주세요(tools/android-apk.mjs 머리 주석).')
  if (!fs.existsSync(store)) fail(`OFFIDIA_ANDROID_KEYSTORE 의 키 저장소가 없습니다: ${store}`)
  if (!env.OFFIDIA_ANDROID_KEY_ALIAS) fail('OFFIDIA_ANDROID_KEY_ALIAS(키 별칭)가 없습니다.')
  const password = env.OFFIDIA_ANDROID_KEYSTORE_PASSWORD || (env.OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI ? dpapiPassword(env.OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI) : '')
  if (!password) fail('키 저장소 비밀번호가 없습니다. OFFIDIA_ANDROID_KEYSTORE_PASSWORD(Windows 는 OFFIDIA_ANDROID_KEYSTORE_PASSWORD_DPAPI)를 주세요.')
  return { OFFIDIA_ANDROID_KEYSTORE: path.resolve(store), OFFIDIA_ANDROID_KEY_ALIAS: env.OFFIDIA_ANDROID_KEY_ALIAS, OFFIDIA_ANDROID_KEYSTORE_PASSWORD: password,
    ...(env.OFFIDIA_ANDROID_KEY_PASSWORD ? { OFFIDIA_ANDROID_KEY_PASSWORD: env.OFFIDIA_ANDROID_KEY_PASSWORD } : {}) }
}

/** 빌드할 수 있는지 미리 본다(SDK · 서명). 문제가 있으면 ApkError 를 던진다. 돌려주는 값: { sdk, java, signing } */
export function apkPrereq() {
  if (!fs.existsSync(path.join(android, win ? 'gradlew.bat' : 'gradlew'))) fail('mobile/android/gradlew 가 없습니다.')
  const sdk = sdkDir()
  if (!sdk) fail('Android SDK 를 찾지 못했습니다. Android Studio 로 설치하거나 ANDROID_HOME 을 주세요.')
  return { sdk, java: javaHome(), signing: signingEnv() }
}

/** 서명한 릴리즈 APK 를 out 에, AAB 를 aab 에 복사한다(둘 다 고를 수 있다). version: 기대하는 versionName(편집기 APP_VERSION). log: 진행 알림
 *  돌려주는 값: { version, code, cert, apk: { path, size } | null, aab: { path, size } | null } */
export function buildAndroid({ out = '', aab = '', version, log = console.log, pre = apkPrereq() }) {
  const env = { ...process.env, ANDROID_HOME: pre.sdk, ...(pre.java ? { JAVA_HOME: pre.java } : {}), ...pre.signing }
  if (!fs.existsSync(path.join(mobile, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'))) {
    log('  mobile/node_modules 가 없어 npm ci 로 설치합니다(처음 한 번)…')
    const r = run(win ? 'npm.cmd' : 'npm', ['ci', '--no-audit', '--no-fund'], { cwd: mobile, quiet: false, shell: win })
    if (!r.ok) fail('mobile 에서 npm ci 가 실패했습니다.')
  }
  log('  편집기 묶기(mobile/build.mjs)…')
  let r = run(process.execPath, [path.join(mobile, 'build.mjs')], { cwd: mobile })
  if (!r.ok) fail(`mobile/build.mjs 실패\n${r.err || r.out}`)
  const ver = JSON.parse(fs.readFileSync(path.join(mobile, 'www', 'version.json'), 'utf8'))
  if (version && ver.name !== version) fail(`앱에 묶은 편집기 버전(${ver.name})이 ${version} 이 아닙니다.`)
  log('  cap sync android…')
  r = run(process.execPath, [path.join(mobile, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), 'sync', 'android'], { cwd: mobile, env })
  if (!r.ok) fail(`cap sync android 실패\n${r.err || r.out}`)
  const outDir = path.join(android, 'app', 'build', 'outputs', 'apk', 'release')
  const bundleDir = path.join(android, 'app', 'build', 'outputs', 'bundle', 'release')
  for (const d of [outDir, bundleDir]) fs.rmSync(d, { recursive: true, force: true }) // 지난 빌드의 결과를 집지 않게
  const tasks = [':app:assembleRelease', ...(aab ? [':app:bundleRelease'] : [])]
  log(`  gradlew ${tasks.join(' ')} (versionName ${ver.name}, versionCode ${ver.code}) — 1~2분 걸립니다…`)
  // 전체 경로로 부른다: NoDefaultCurrentDirectoryInExePath 가 켜진 셸은 현재 폴더의 gradlew.bat 을 찾지 않는다
  r = win ? run(`"${path.join(android, 'gradlew.bat')}" ${tasks.join(' ')} --console=plain -q`, [], { cwd: android, env, quiet: false, shell: true })
    : run('./gradlew', [...tasks, '--console=plain', '-q'], { cwd: android, env, quiet: false })
  if (!r.ok) fail('Gradle 빌드가 실패했습니다(위 출력 참고).')
  const apk = path.join(outDir, 'app-release.apk')
  if (!fs.existsSync(apk)) fail(fs.existsSync(path.join(outDir, 'app-release-unsigned.apk')) ? '서명하지 않은 APK 가 나왔습니다(서명 설정을 gradle 이 읽지 못함).' : `APK 가 나오지 않았습니다: ${apk}`)
  // 확인: 서명(apksigner)과 패키지 · 버전(aapt2). 도구가 없으면 건너뛴다. 셸로 돌리는 .bat 은 인자를 따옴표로 묶는다(공백 든 경로)
  const signer = buildTool(pre.sdk, 'apksigner')
  const cert = signer ? apkCert(signer, apk, env) : ''
  const aapt = buildTool(pre.sdk, 'aapt2')
  if (aapt) {
    const b = run(aapt, ['dump', 'badging', apk])
    const m = /package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'/.exec(b.out)
    if (!m || m[1] !== APP_ID || m[3] !== ver.name || +m[2] !== +ver.code) fail(`APK 의 패키지 · 버전이 다릅니다: ${m ? `${m[1]} ${m[3]} (${m[2]})` : b.err || '읽지 못함'}`)
  }
  // AAB: 같은 키로 서명했는지(keytool — Play 는 업로드 키가 아니면 받지 않는다), 매니페스트의 패키지 · 버전
  let bundle = ''
  if (aab) {
    bundle = path.join(bundleDir, 'app-release.aab')
    if (!fs.existsSync(bundle)) fail(`AAB 가 나오지 않았습니다: ${bundle}`)
    const c = jarCert(pre.java, bundle)
    if (!c) fail('AAB 가 서명되지 않았습니다(서명 설정을 gradle 이 읽지 못함).')
    if (cert && c !== cert) fail(`AAB 와 APK 의 서명 인증서가 다릅니다: ${c} ≠ ${cert}`)
    const xml = zipEntry(bundle, 'base/manifest/AndroidManifest.xml')
    if (!xml) fail('AAB 에서 base/manifest/AndroidManifest.xml 을 읽지 못했습니다.')
    if (!protoAttr(xml, 'package', APP_ID) || !protoAttr(xml, 'versionName', ver.name) || !protoAttr(xml, 'versionCode', String(ver.code))) {
      fail(`AAB 의 패키지 · 버전이 ${APP_ID} ${ver.name} (${ver.code}) 가 아닙니다.`)
    }
  }
  const copy = (from, to) => {
    fs.mkdirSync(path.dirname(path.resolve(to)), { recursive: true })
    fs.copyFileSync(from, to)
    return { path: to, size: fs.statSync(to).size }
  }
  return { version: ver.name, code: ver.code, cert, apk: out ? copy(apk, out) : null, aab: aab ? copy(bundle, aab) : null }
}

// ---- 혼자 돌릴 때 ----
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const args = process.argv.slice(2)
  const opt = { out: '', aab: '' }
  let bad = !args.length
  for (let i = 0; i < args.length; i++) {
    const k = { '--out': 'out', '--aab': 'aab' }[args[i]]
    if (k && args[i + 1] && !opt[k]) opt[k] = path.resolve(args[++i])
    else bad = true
  }
  if (bad) { console.error('쓰는 법: node tools/android-apk.mjs [--out <파일.apk>] [--aab <파일.aab>]'); process.exit(2) }
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`
  try {
    const r = buildAndroid(opt)
    console.log(`\n${r.version}, versionCode ${r.code}${r.cert ? `, 서명 인증서 SHA-256 ${r.cert}` : ''}`)
    if (r.apk) console.log(`APK: ${r.apk.path} (${mb(r.apk.size)})`)
    if (r.aab) console.log(`AAB: ${r.aab.path} (${mb(r.aab.size)}) — Google Play Console 에 올리는 파일`)
  } catch (e) {
    console.error('\nAndroid 빌드 실패: ' + e.message)
    process.exit(1)
  }
}
