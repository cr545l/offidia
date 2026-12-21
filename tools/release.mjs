#!/usr/bin/env node
// GitHub 릴리즈 올리기. Publish 커맨드(.hecaton/.command/Publish.cmake)가 부른다. Node 내장 모듈 + git + gh(GitHub CLI)만 쓴다.
//
//   node tools/release.mjs              HEAD 를 v<주.부.리비전> 릴리즈로 올린다
//   node tools/release.mjs --dry-run    확인 · 빌드 · 릴리즈 커밋 만들기까지만 하고, 태그 · 푸시 · 릴리즈는 하지 않는다
//   --no-apk         Android 앱(APK · AAB)을 만들지 않고 offidia.html 만 올린다(Android SDK · 서명 키가 없는 PC)
//   --no-aab         Play 스토어용 AAB 를 만들지 않는다(APK 는 만든다)
//   --aab-dir <폴더> AAB 를 둘 폴더. 없으면 ~/offidia-release
//   --notes <파일>   처음 릴리즈 노트(Markdown). 없으면 지난 릴리즈 뒤의 커밋 제목으로 만든다(tools/release-notes.mjs)
//   --remote <원격>  태그를 푸시할 원격 이름이나 URL. 없으면 URL이 UPDATE_REPO 를 가리키는 원격,
//                    그것도 없으면 gh 의 git 프로토콜(ssh · https)로 만든 GitHub 주소
//   환경변수 OFFIDIA_GH: 쓸 gh 실행 파일(기본은 PATH 의 gh). .js · .mjs 면 node 로 돌린다(시험용 가짜 gh).
//
// 버전: 손으로 정하지 않는다. src/js/core-base.js 의 틀 '주.부.x'에 HEAD 의 리비전 수(git rev-list --count HEAD)를 넣는다
//   (빌드와 같은 규칙, tools/assemble.mjs) → 예: v1.4.41. 커밋이 늘면 버전도 는다. 주 · 부 번호만 큰 변화 때 틀에서 고친다.
//   버전이 거꾸로 가지 않게: 원격의 최신 릴리즈가 이 버전보다 높거나, 그 릴리즈의 소스가 HEAD 의 조상이 아니면 멈춘다.
//   새 커밋 없이 다시 돌리면 같은 버전이라 "이미 올렸다"며 멈춘다.
// 릴리즈 노트: 여기서는 커밋 제목으로 만든 노트를 넣고, 릴리즈가 올라가면 GitHub Actions(.github/workflows/release-notes.yml)가
//   저장소 시크릿 OPEN_AI_API_KEY 로 OpenAI 에 영어 노트를 써 달라고 해 본문을 바꾼다.
// 저장소: src/js/app-update.js 의 UPDATE_REPO(앱이 새 버전을 묻는 곳과 같은 곳).
// Android 앱: 서명한 릴리즈 APK 를 만들어 offidia.apk 로 함께 첨부한다(tools/android-apk.mjs — SDK · 서명 키 환경변수는 그 머리 주석).
//   Play 가 아닌 곳에서 설치한 앱의 업데이트(src/js/app-update.js)가 이 파일을 받는다. 태그 안에는 넣지 않는다(첨부 파일만).
//   Play 스토어용 AAB(앱 번들)도 같은 빌드에서 만들어 이 PC 에만 둔다: <--aab-dir>/offidia-<버전>.aab. GitHub 에는 올리지 않는다.
//   Play Console 에 손으로 올린다(versionCode = 리비전 수라 릴리즈 버전과 짝이 맞는다).
//
// 하는 일
//  1. 확인: gh 로그인, src/ · tools/ · mobile/ 에 커밋하지 않은 변경이 없는지(빌드는 작업 트리를 쓰고 릴리즈 커밋은 HEAD 를 담는다),
//     이 버전의 태그 · 릴리즈가 아직 없는지, 지난 릴리즈보다 앞인지, APK 를 만들 수 있는지(SDK · 서명 키).
//  2. 빌드: node tools/build.mjs --reset-doc --out <임시>/offidia.html — 시작 문서가 든 배포본. 저장소의 offidia.html 은 건드리지 않는다.
//     그리고 Android 앱 <임시>/offidia.apk 와 AAB(tools/android-apk.mjs). 어느 하나라도 실패하면 아무것도 올리지 않는다.
//  3. 릴리즈 커밋: HEAD 의 트리에 offidia.html 을 더한 커밋(부모 = HEAD)을 임시 색인으로 만든다. 작업 트리 · 색인 · 브랜치는 그대로다.
//     offidia.html 은 .gitignore 라 브랜치에는 들어가지 않고, 태그가 가리키는 이 커밋에만 있다.
//  4. 주석 태그 v<버전>을 그 커밋에 달고 원격에 푸시한다(HEAD 까지의 소스 이력도 함께 올라간다).
//     앱(src/js/app-update.js)은 raw.githubusercontent.com/<저장소>/v<버전>/offidia.html 에서 새 앱을 받는다.
//     릴리즈 첨부 파일은 CORS 헤더가 없어 페이지에서 읽을 수 없으므로 태그 안에 파일이 있어야 한다.
//  5. gh release create v<버전> offidia.html offidia.apk --verify-tag — 릴리즈를 만들고 같은 파일 · APK 를 첨부한다(사람이 내려받는 곳).
//     릴리즈가 만들어진 뒤에 AAB 를 --aab-dir 에 둔다(연습 --dry-run 에서는 만들어 확인만 하고 두지 않는다).
// 중간에 끊겨도 다시 돌리면 이어서 한다: 태그가 이미 있고 릴리즈만 없으면 그 태그의 offidia.html 로 나머지만 한다.
//   APK · AAB 는 태그에 없으므로 그때도 새로 만든다: HEAD 가 그 태그의 소스여야 한다.
//   릴리즈가 이미 있는 버전의 AAB 만 다시 만들려면: node tools/android-apk.mjs --aab <파일.aab>(서명 키 환경변수 필요).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { appVersion, revisionCount } from './assemble.mjs'
import { SEMVER, verCmp, sourceOf, commitsBetween, plainNotes } from './release-notes.mjs'
import { apkPrereq, buildAndroid } from './android-apk.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const opt = { dryRun: false, notes: '', remote: '', apk: true, aab: true, aabDir: path.join(os.homedir(), 'offidia-release') }
{
  const args = process.argv.slice(2)
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (a === '--dry-run') opt.dryRun = true
    else if (a === '--notes' && args[i + 1]) opt.notes = path.resolve(args[++i])
    else if (a === '--remote' && args[i + 1]) opt.remote = args[++i]
    else if (a === '--no-apk') opt.apk = false
    else if (a === '--no-aab') opt.aab = false
    else if (a === '--aab-dir' && args[i + 1]) opt.aabDir = path.resolve(args[++i])
    else die(`모르는 옵션: ${a}`, 2)
  }
  if (!opt.apk) opt.aab = false // AAB 도 같은 Android 빌드다
}

function die(msg, code = 1) { console.error('\n릴리즈 실패: ' + msg); process.exit(code) }
const say = (msg) => console.log(msg)
const step = (n, msg) => console.log(`\n[${n}/5] ${msg}`)

const GH = process.env.OFFIDIA_GH || 'gh'
/** 명령을 돌린다. quiet가 아니면 출력이 그대로 흐른다(푸시 진행 · 인증 안내). 실패하면 멈춘다(allowFail이면 결과를 돌려준다). */
function run(cmd, argv, { allowFail = false, quiet = true, env = null } = {}) {
  if (cmd === GH && /\.m?js$/i.test(GH)) { argv = [GH, ...argv]; cmd = process.execPath }
  const r = spawnSync(cmd, argv, { cwd: root, encoding: 'utf8', stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit', windowsHide: true,
    maxBuffer: 256 << 20, env: env ? { ...process.env, ...env } : process.env })
  const res = { ok: !r.error && r.status === 0, out: (r.stdout || '').trim(), err: r.error ? r.error.message : (r.stderr || '').trim() }
  if (r.error && r.error.code === 'ENOENT') die(cmd === GH ? 'gh(GitHub CLI)를 찾지 못했습니다. https://cli.github.com 에서 설치하고 gh auth login 으로 로그인하세요.' : `${cmd} 를 찾지 못했습니다.`)
  if (!res.ok && !allowFail) die(`${path.basename(cmd)} ${argv.join(' ')} 실패\n${res.err || res.out}`)
  return res
}
const git = (...argv) => run('git', argv).out

// ---- 버전 · 저장소 ----
const rev = revisionCount(root)
if (rev == null) die('git 리비전 수(git rev-list --count HEAD)를 알 수 없습니다.')
let version
try { version = appVersion(path.join(root, 'src'), rev) } catch (e) { die(e.message) }
const repo = (/\nconst UPDATE_REPO = '([^']+)'/.exec(fs.readFileSync(path.join(root, 'src/js/app-update.js'), 'utf8')) || [])[1] || ''
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) die(`src/js/app-update.js 의 UPDATE_REPO('${repo}')가 "소유자/이름" 모양이 아닙니다.`)
const tag = 'v' + version
const VERSION_LINE = `\nconst APP_VERSION = '${version}'`
const aabOut = path.join(opt.aabDir, `offidia-${version}.aab`)

say(`offidia ${tag} 릴리즈(리비전 ${rev}) → github.com/${repo}${opt.dryRun ? '  (연습: --dry-run, 아무것도 올리지 않는다)' : ''}`)

// ---- 1. 확인 ----
step(1, '확인')
if (!run(GH, ['auth', 'status'], { allowFail: true }).ok) die('gh 로그인이 필요합니다. 터미널에서 gh auth login 을 실행하세요.')
const remote = (() => {
  if (opt.remote) return opt.remote
  const want = new RegExp('github\\.com[:/]' + repo.replace(/\./g, '\\.') + '(\\.git)?/?$', 'i')
  for (const line of run('git', ['remote', '-v'], { allowFail: true }).out.split('\n')) {
    const [name, url, kind] = line.trim().split(/\s+/)
    if (kind === '(push)' && want.test(url)) return name
  }
  // gh auth login 이 고른 프로토콜은 호스트 설정(-h github.com)에 있다. 없으면 전역 설정
  const proto = run(GH, ['config', 'get', 'git_protocol', '-h', 'github.com'], { allowFail: true }).out || run(GH, ['config', 'get', 'git_protocol'], { allowFail: true }).out
  return proto === 'ssh' ? `git@github.com:${repo}.git` : `https://github.com/${repo}.git`
})()
say(`  원격: ${remote}`)
const head = git('rev-parse', 'HEAD')
const branch = run('git', ['symbolic-ref', '-q', '--short', 'HEAD'], { allowFail: true }).out || '(브랜치 없음)'
say(`  릴리즈할 소스: ${head.slice(0, 7)} ${git('log', '-1', '--format=%s', 'HEAD')} [${branch}]`)

const rel = run(GH, ['release', 'view', tag, '--repo', repo, '--json', 'url', '--jq', '.url'], { allowFail: true })
if (rel.ok) {
  die(`이 커밋(리비전 ${rev})은 이미 ${tag} 로 올렸습니다: ${rel.out}\n  새로 커밋한 뒤 다시 실행하면 다음 버전으로 올라갑니다.` +
    `\n  이 버전의 Play 스토어용 AAB 만 다시 만들려면: node tools/android-apk.mjs --aab "${aabOut}"(서명 키 환경변수 필요)`)
}
if (!/not found/i.test(rel.err)) die(`GitHub에서 릴리즈를 확인하지 못했습니다: ${rel.err}`)
// Android 앱을 만들 수 있는지는 무엇을 빌드하기 전에 본다(SDK · 서명 키)
let apkPre = null
if (opt.apk) {
  try { apkPre = apkPrereq() } catch (e) { die(`Android 앱(offidia.apk): ${e.message}\n  APK 없이 올리려면 --no-apk(Publish 는 OFFIDIA_PUBLISH_NO_APK=1).`) }
  say(`  Android 앱: offidia.apk 도 만든다(SDK ${apkPre.sdk}, 키 별칭 ${apkPre.signing.OFFIDIA_ANDROID_KEY_ALIAS})`)
  if (opt.aab) {
    // 둘 곳에 쓸 수 있는지 먼저 본다: 릴리즈를 올린 뒤에야 복사하므로 그때 실패하면 늦다
    try { fs.mkdirSync(opt.aabDir, { recursive: true }); fs.accessSync(opt.aabDir, fs.constants.W_OK) } catch (e) { die(`AAB 를 둘 폴더에 쓸 수 없습니다: ${opt.aabDir}\n  ${e.message}\n  --aab-dir(Publish 는 OFFIDIA_AAB_DIR)로 다른 폴더를 주거나 --no-aab.`) }
    say(`  Play 스토어용 AAB: ${aabOut}${fs.existsSync(aabOut) ? '(이미 있음 → 새로 만든 것으로 바꾼다)' : ''} — GitHub 에는 올리지 않는다`)
  } else say('  Play 스토어용 AAB: 만들지 않는다(--no-aab)')
} else say('  Android 앱: 만들지 않는다(--no-apk)')
const lsr = run('git', ['ls-remote', '--tags', '--refs', remote, 'refs/tags/v*'], { allowFail: true })
if (!lsr.ok) die(`원격(${remote})에 접근하지 못했습니다: ${lsr.err}`)
const remoteTags = lsr.out.split('\n').map((l) => (l.split('\trefs/tags/')[1] || '').trim()).filter((t) => SEMVER.test(t))
const remoteTag = remoteTags.includes(tag)
const localTag = run('git', ['rev-parse', '-q', '--verify', `refs/tags/${tag}`], { allowFail: true }).ok
const fetchTag = (t) => { if (!run('git', ['rev-parse', '-q', '--verify', `refs/tags/${t}`], { allowFail: true }).ok) git('fetch', '--no-tags', remote, `+refs/tags/${t}:refs/tags/${t}`) }

// 지난 릴리즈보다 앞이어야 한다(버전이 거꾸로 가거나, 갈라진 브랜치에서 올리지 않게)
const latest = remoteTags.filter((t) => t !== tag).sort(verCmp).pop()
if (latest) {
  if (verCmp(latest, tag) > 0) die(`원격의 최신 릴리즈 ${latest} 가 이 버전(${tag})보다 높습니다.\n  그 릴리즈를 포함한 브랜치의 최신 커밋에서 Publish 하세요.`)
  fetchTag(latest)
  if (!run('git', ['merge-base', '--is-ancestor', sourceOf(latest, root), 'HEAD'], { allowFail: true }).ok) {
    die(`지난 릴리즈 ${latest} 의 소스가 HEAD 의 조상이 아닙니다(다른 브랜치에서 올렸거나 이력이 갈라졌습니다).\n  ${latest} 를 포함한 브랜치에서 Publish 하세요.`)
  }
  say(`  지난 릴리즈: ${latest} → 이번 ${tag}`)
} else say('  지난 릴리즈: 없음(첫 릴리즈)')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'offidia-release-'))
process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 임시 폴더는 OS가 치운다 */ } })
const built = path.join(tmp, 'offidia.html')
const apkFile = path.join(tmp, 'offidia.apk')
const aabFile = path.join(tmp, 'offidia.aab')
let android = null // buildAndroid 결과(버전 · versionCode)
/** 빌드는 작업 트리를 쓴다(APK 는 mobile/ 도): 커밋하지 않은 변경이 없어야 한다.
 *  내용으로 견준다(git diff HEAD): cap sync 가 줄 끝만 바꿔 쓴 파일(core.autocrlf)은 git status 에는 바뀐 것으로 보이지만 내용은 HEAD 와 같다 */
const cleanTree = () => {
  const paths = ['src', 'tools', ...(opt.apk ? ['mobile'] : [])]
  const dirty = [run('git', ['diff', 'HEAD', '--name-only', '--', ...paths]).out, run('git', ['ls-files', '--others', '--exclude-standard', '--', ...paths]).out].filter(Boolean).join('\n')
  if (dirty) die(`${paths.join('/ · ')}/ 에 커밋하지 않은 변경이 있습니다. 릴리즈는 HEAD 를 담으므로 먼저 커밋하세요.\n${dirty}`)
}

/** 태그에 든 offidia.html 을 꺼내 버전을 확인한다. 이어서 하는 경우에 쓴다 */
function takeFromTag(ref) {
  const r = run('git', ['show', `${ref}:offidia.html`], { allowFail: true })
  if (!r.ok) die(`${tag} 태그가 이미 있지만 offidia.html 이 들어 있지 않습니다(Publish 가 만든 태그가 아님).\n  그 태그를 지우거나 새로 커밋한 뒤 다시 실행하세요.`)
  if (!r.out.includes(VERSION_LINE)) die(`${tag} 태그의 offidia.html 버전이 ${version} 이 아닙니다.`)
  fs.writeFileSync(built, r.out + '\n')
}

let resume = ''
if (remoteTag) {
  resume = 'remote'
  fetchTag(tag)
  takeFromTag(`refs/tags/${tag}`)
  say(`  ${tag} 태그는 이미 원격에 있고 릴리즈만 없습니다 → 그 태그의 offidia.html 로 릴리즈만 만듭니다.`)
} else if (localTag) {
  resume = 'local'
  takeFromTag(`refs/tags/${tag}`)
  say(`  ${tag} 태그가 이 저장소에만 있습니다(지난 실행이 푸시 전에 멈춤) → 그 태그를 푸시하고 릴리즈를 만듭니다.`)
} else {
  cleanTree()
  const ahead = run('git', ['branch', '-r', '--contains', 'HEAD'], { allowFail: true }).out
  if (!ahead) say('  알림: 이 커밋은 아직 원격 브랜치에 없습니다. 태그와 함께 소스 이력도 올라가지만 브랜치에는 보이지 않습니다(브랜치는 따로 push).')
}

if (resume && opt.apk) { // 태그에는 APK 가 없다: 그 태그의 소스에서 새로 만든다
  if (sourceOf(`refs/tags/${tag}`, root) !== head) die(`${tag} 의 소스가 HEAD 가 아니라 그 태그의 APK 를 만들 수 없습니다.\n  그 커밋을 체크아웃한 뒤 다시 실행하거나, APK 없이 --no-apk 로 릴리즈만 만드세요.`)
  cleanTree()
}

// ---- 2. 빌드 ----
if (!resume) {
  step(2, '빌드 (시작 문서가 든 배포본)')
  run(process.execPath, [path.join(root, 'tools', 'build.mjs'), '--reset-doc', '--out', built], { quiet: false })
  const html = fs.readFileSync(built, 'utf8')
  if (!html.includes(VERSION_LINE)) die(`빌드 결과의 버전이 ${version} 이 아닙니다.`)
  if (!html.includes(`\nconst UPDATE_REPO = '${repo}'`)) die('빌드 결과에 UPDATE_REPO 줄이 없습니다.')
} else step(2, opt.apk ? '빌드: offidia.html 은 태그의 파일을 쓴다' : '빌드: 건너뜀(태그의 파일을 쓴다)')
if (opt.apk) {
  say(`  Android 앱(offidia.apk${opt.aab ? ' · Play 스토어용 AAB' : ''})`)
  const mb = (n) => `${(n / 1048576).toFixed(1)} MB`
  try {
    const a = android = buildAndroid({ out: apkFile, aab: opt.aab ? aabFile : '', version, pre: apkPre, log: say })
    say(`  offidia.apk: ${a.version} (versionCode ${a.code}), ${mb(a.apk.size)}`)
    if (a.aab) say(`  Play 스토어용 AAB: ${mb(a.aab.size)} — ${opt.dryRun ? '연습이라 두지 않는다' : `릴리즈를 올린 뒤 ${aabOut} 에 둔다`}`)
  } catch (e) { die(`Android 앱을 만들지 못했습니다: ${e.message}\n  Android 앱 없이 올리려면 --no-apk(Publish 는 OFFIDIA_PUBLISH_NO_APK=1).`) }
}

// ---- 3. 릴리즈 커밋 ----
let commit = ''
if (!resume) {
  step(3, '릴리즈 커밋 (HEAD + offidia.html, 브랜치 밖)')
  const env = { GIT_INDEX_FILE: path.join(tmp, 'index') }
  run('git', ['read-tree', 'HEAD'], { env })
  const blob = git('hash-object', '-w', '--no-filters', built) // 빌드한 바이트 그대로(줄 끝 변환 없이)
  run('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},offidia.html`], { env })
  const tree = run('git', ['write-tree'], { env }).out
  commit = git('commit-tree', tree, '-p', head, '-m', `release: offidia ${tag}`, '-m', '빌드한 offidia.html 을 담은 릴리즈 커밋(tools/release.mjs). 앱의 업데이트가 이 태그의 파일을 받는다.')
  say(`  ${commit.slice(0, 7)} release: offidia ${tag}`)
} else step(3, '릴리즈 커밋: 건너뜀(이미 있다)')

// ---- 처음 릴리즈 노트: 커밋 제목(곧 Actions 가 영어 노트로 바꾼다) ----
let notes
if (opt.notes) notes = fs.readFileSync(opt.notes, 'utf8')
else {
  // 지난 릴리즈는 원격에 있는 것으로 센다(Actions 와 같은 기준. 이 저장소에만 남은 옛 태그는 보지 않는다)
  const prev = latest || null
  const source = resume ? sourceOf(`refs/tags/${tag}`, root) : head
  notes = plainNotes(commitsBetween(prev ? sourceOf(prev, root) : null, source, root), { first: !prev, prev })
}
const notesFile = path.join(tmp, 'notes.md')
fs.writeFileSync(notesFile, notes)

if (opt.dryRun) {
  say('\n--- 처음 릴리즈 노트(올린 뒤 Actions 가 OpenAI 로 영어 노트를 다시 쓴다) ---\n' + notes + '-------------------')
  say(`\n연습 끝: 태그(${tag}) · 푸시(${remote}) · 릴리즈(gh release create)는 하지 않았습니다.${opt.aab ? ` APK · AAB 는 만들어 확인만 했습니다(AAB 를 ${opt.aabDir} 에 두지 않았습니다).` : opt.apk ? ' APK 는 만들어 확인만 했습니다.' : ''}`)
  if (commit) say(`  만든 릴리즈 커밋 ${commit.slice(0, 7)} 은 어디에도 이어지지 않아 git 이 나중에 치웁니다.`)
  process.exit(0)
}

// ---- 4. 태그 · 푸시 ----
step(4, `태그 ${tag} → ${remote}`)
if (resume === 'remote') say('  이미 원격에 있습니다.')
else {
  if (!resume) git('tag', '-a', tag, commit, '-m', `offidia ${version}`)
  const push = run('git', ['push', remote, `refs/tags/${tag}`], { allowFail: true, quiet: false })
  if (!push.ok) die(`태그를 푸시하지 못했습니다. 원격 주소와 권한을 확인한 뒤 다시 실행하면 이어서 합니다(태그는 이 저장소에 남아 있습니다).`)
}

// ---- 5. 릴리즈 ----
step(5, 'GitHub 릴리즈')
const prerelease = version.includes('-')
const create = run(GH, ['release', 'create', tag, built, ...(opt.apk ? [apkFile] : []), '--repo', repo, '--verify-tag', '--title', `offidia ${version}`, '--notes-file', notesFile,
  ...(prerelease ? ['--prerelease'] : [])], { allowFail: true })
if (!create.ok) die(`릴리즈를 만들지 못했습니다: ${create.err}\n  태그는 올라가 있으니 다시 실행하면 릴리즈만 만듭니다.`)
say(`  ${create.out}`)
if (opt.aab) {
  try { fs.copyFileSync(aabFile, aabOut) } catch (e) { die(`릴리즈는 올렸지만 AAB 를 ${aabOut} 에 두지 못했습니다: ${e.message}\n  node tools/android-apk.mjs --aab <파일.aab> 로 다시 만드세요.`) }
  say(`  Play 스토어용 AAB 를 두었습니다: ${aabOut}`)
}
say(`\n완료: offidia ${version} 을(를) 올렸습니다.`)
say(`  앱이 받을 파일: https://raw.githubusercontent.com/${repo}/${tag}/offidia.html`)
if (opt.apk) say(`  Android 앱: https://github.com/${repo}/releases/download/${tag}/offidia.apk`)
if (opt.aab) say(`  Play 스토어용 AAB(이 PC 에만): ${aabOut} (versionCode ${android.code}) — Play Console 에서 새 버전(프로덕션 · 테스트 트랙)에 올리세요`)
say(`  릴리즈 노트: GitHub Actions(Release notes)가 곧 OpenAI 로 쓴 영어 노트로 바꿉니다 → https://github.com/${repo}/actions`)
