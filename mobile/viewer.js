'use strict'

window.offidiaMobile = (() => {
  const { App, Filesystem, Preferences, CapacitorHttp, OffidiaCredentials, OffidiaUpdate } = window.Capacitor.Plugins
  const storage = { directory: 'DATA', encoding: 'utf8' }
  const indexKey = 'offidia-library'
  let state = { documents: [], active: null, settings: {}, auto: true }
  let queue = Promise.resolve()
  let pendingRefresh
  let renderer, picker
  const active = () => state.documents.find(doc => doc.id === state.active)
  const filePath = (snapshot) => 'library/' + snapshot + '.json'
  // The plugin blocks of a document (as in its HTML file), next to its snapshots: the app runs them and writes them back unchanged
  const pluginPath = (id) => 'library/' + id + '.plugins.json'
  let startupError
  const prepare = Preferences.get({ key: indexKey }).then(({ value }) => {
    if (!value) return
    state = JSON.parse(value)
    for (const [key, setting] of Object.entries(state.settings ?? {})) {
      if (setting === null) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(setting))
    }
  }).catch(error => { startupError = error })

  async function commit(next) {
    await Preferences.set({ key: indexKey, value: JSON.stringify(next) })
    state = next
  }

  function replace(record, isActive = false) {
    const exists = state.documents.some(doc => doc.id === record.id)
    const documents = exists ? state.documents.map(doc => doc.id === record.id ? record : doc) : [...state.documents, record]
    return commit({ ...state, documents, active: isActive ? record.id : state.active })
  }

  function mutate(task) {
    const next = queue.then(task)
    queue = next.catch(() => {})
    return next
  }

  const showError = error => renderer.toast(error.message || String(error), 5000)
  const run = task => mutate(task).catch(showError)

  async function read(record) {
    const snapshot = await Filesystem.readFile({ ...storage, path: filePath(record.snapshot) })
    return renderer.parse('snapshot.json', snapshot.data)
  }

  async function readPlugins(record) {
    if (!record) return []
    try {
      const blocks = JSON.parse((await Filesystem.readFile({ ...storage, path: pluginPath(record.id) })).data)
      return Array.isArray(blocks) ? blocks : []
    } catch { return [] }
  }

  async function writePlugins(id, blocks) {
    if (blocks.length) await Filesystem.writeFile({ ...storage, path: pluginPath(id), data: JSON.stringify(blocks), recursive: true })
    else await Filesystem.deleteFile({ ...storage, path: pluginPath(id) }).catch(() => {})
  }

  async function discard(snapshot) {
    if (snapshot) await Filesystem.deleteFile({ ...storage, path: filePath(snapshot) }).catch(() => {})
  }

  // plugins: the document's plugin blocks when they came with it (an HTML file); leave out to keep the stored ones
  async function save(record, doc, select = false, render = true, plugins) {
    if (plugins) await writePlugins(record.id, plugins)
    const snapshot = crypto.randomUUID()
    await Filesystem.writeFile({ ...storage, path: filePath(snapshot), data: JSON.stringify(doc), recursive: true })
    const next = { ...record, snapshot, title: record.customTitle || doc.title || '제목 없음' }
    try {
      await replace(next, select)
    } catch (error) {
      await discard(snapshot)
      throw error
    }
    await discard(record.snapshot)
    if (render && state.active === next.id) renderer.open(doc, next.page, !select, plugins || await readPlugins(next))
  }

  function endpoint(value) {
    const url = new URL(value)
    const loopback = url.hostname === '127.0.0.1' && url.protocol === 'http:'
    if ((!loopback && url.protocol !== 'https:') || url.username || url.password || url.hash) {
      throw new Error('HTTPS 문서 주소를 입력하세요. 사용자 이름과 비밀번호는 아래에 입력하세요.')
    }
    return url
  }

  async function request(record, method, headers, data, credentials) {
    const url = endpoint(record.url)
    const secret = credentials ?? (record.auth ? await OffidiaCredentials.get({ id: record.id }) : null)
    if (secret?.username) {
      if (url.protocol !== 'https:') throw new Error('인증이 필요한 WebDAV는 HTTPS로 연결하세요.')
      headers.Authorization = 'Basic ' + btoa(Array.from(new TextEncoder().encode(secret.username + ':' + secret.password), byte => String.fromCharCode(byte)).join(''))
    }
    let response
    try {
      response = await CapacitorHttp.request({
        method, url: url.href, headers, data, responseType: 'text',
        connectTimeout: 8000, readTimeout: 12000, disableRedirects: true,
      })
    } catch {
      throw new Error('동기화 서버에 연결할 수 없습니다. 보관한 문서는 오프라인에서 열 수 있습니다.')
    }
    if (response.status === 401 || response.status === 403) throw new Error('WebDAV 인증을 확인하세요. 연결을 해제한 뒤 다시 연결할 수 있습니다.')
    return response
  }

  const responseEtag = response => Object.entries(response.headers ?? {}).find(([key]) => key.toLowerCase() === 'etag')?.[1]

  async function fetchRemote(record, credentials) {
    const url = endpoint(record.url)
    const headers = { 'Cache-Control': 'no-cache' }
    if (record.etag) headers['If-None-Match'] = record.etag
    const response = await request(record, 'GET', headers, undefined, credentials)
    if (response.status === 304) return null
    if (response.status !== 200) throw new Error('동기화 실패 (HTTP ' + response.status + ')')
    const name = /\.json$/i.test(url.pathname) ? 'remote.json' : 'remote.html'
    const data = typeof response.data === 'string' ? response.data : JSON.stringify(response.data)
    const doc = await renderer.parse(name, data)
    if (record.docId && record.docId !== doc.docId) throw new Error('서버 주소에서 다른 Offidia 문서가 반환되었습니다.')
    return { doc, etag: responseEtag(response), shell: data, plugins: name === 'remote.html' ? renderer.pluginsOf(data) : undefined }
  }

  async function pushRemote(record) {
    const previous = await fetchRemote({ ...record, etag: undefined })
    if (!record.etag || record.etag.startsWith('W/') || record.etag !== previous.etag) {
      throw new Error('서버 버전을 확인할 수 없거나 다른 곳에서 수정했습니다. 기기의 변경 내용은 보관했습니다.')
    }
    const doc = await read(record)
    const json = /\.json$/i.test(endpoint(record.url).pathname)
    const data = json ? JSON.stringify(doc) : renderer.portable(previous.shell, doc)
    if (!data) throw new Error('서버 문서 형식을 유지할 수 없어 업로드를 중단했습니다.')
    const response = await request(record, 'PUT', {
      'If-Match': record.etag,
      'Content-Type': json ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
    }, data)
    if (response.status < 200 || response.status >= 300) throw new Error('업로드 실패 (HTTP ' + response.status + '). 기기의 변경 내용은 보관했습니다.')
    await mutate(async () => {
      const current = state.documents.find(doc => doc.id === record.id)
      if (current?.url !== record.url || !current.pending) return
      await replace({ ...current, etag: responseEtag(response), pending: current.snapshot !== record.snapshot })
      renderer.refreshStatus()
    })
  }

  async function refreshAll() {
    let error
    for (const record of state.documents) {
      if (!record.url) continue
      try {
        if (record.pending) { await pushRemote(record); continue }
        const incoming = await fetchRemote(record)
        if (!incoming) continue
        await mutate(async () => {
          const current = state.documents.find(doc => doc.id === record.id)
          if (current?.url !== record.url || current.snapshot !== record.snapshot || current.pending) return
          if (state.active === current.id && renderer.current().dirty) return
          await save({ ...current, etag: incoming.etag }, incoming.doc, false, true, incoming.plugins)
        })
      } catch (reason) { error = reason }
    }
    if (error) throw error
  }

  function refresh() {
    pendingRefresh ??= refreshAll().finally(() => { pendingRefresh = null })
    return pendingRefresh
  }

  function importFile() {
    if (!picker) {
      picker = renderer.h('input', { type: 'file', accept: '.html,.htm,.json', hidden: true,
        onchange: () => {
          const file = picker.files[0]
          picker.value = ''
          if (!file) return
          void run(async () => {
            const text = await file.text()
            const doc = await renderer.parse(file.name, text)
            await save({ id: crypto.randomUUID(), docId: doc.docId }, doc, true, true, /\.json$/i.test(file.name) ? [] : renderer.pluginsOf(text))
          })
        }
      })
      document.body.append(picker)
    }
    picker.click()
  }

  async function connect(localId) {
    const { h, modal, tt, toast } = renderer
    const url = h('input', { type: 'url', placeholder: 'https://server/offidia.html' })
    const username = h('input', { type: 'text', autocomplete: 'username' })
    const password = h('input', { type: 'password', autocomplete: 'current-password' })
    const body = h('div', { class: 'x-form cl-form' },
      h('label', { class: 'cl-field' }, h('span', null, '문서 URL'), url),
      h('label', { class: 'cl-field' }, h('span', null, '사용자 이름'), username),
      h('label', { class: 'cl-field' }, h('span', null, '비밀번호'), password))
    if (!await modal({ title: 'WebDAV 문서 연결', body,
      actions: [{ label: tt('취소') }, { label: tt('연결'), value: true, primary: true }] })) return
    const credentials = { username: username.value.trim(), password: password.value }
    password.value = ''
    try {
      const href = endpoint(url.value.trim()).href
      if (state.documents.some(doc => doc.url === href)) throw new Error('이미 연결된 문서입니다.')
      const local = localId ? state.documents.find(doc => doc.id === localId && !doc.url) : null
      if (localId && !local) throw new Error('연결할 기기 문서를 찾을 수 없습니다.')
      const id = localId || crypto.randomUUID()
      const auth = !!credentials.username
      if (auth && new URL(href).protocol !== 'https:') throw new Error('인증이 필요한 WebDAV는 HTTPS로 연결하세요.')
      const { doc, etag, plugins } = await fetchRemote({ url: href, docId: local?.docId }, credentials)
      await mutate(async () => {
        const current = localId ? state.documents.find(entry => entry.id === localId && !entry.url) : null
        if ((localId && !current) || state.documents.some(entry => entry.url === href)) throw new Error('문서의 연결 상태가 변경되었습니다.')
        if (current?.editedLocally) throw new Error('기기에서 편집한 문서가 있습니다. 원격 문서를 별도로 열어 내용을 확인하세요.')
        if (auth) await OffidiaCredentials.set({ id, ...credentials })
        try {
          await save({ ...current, id, url: href, auth, docId: doc.docId, etag }, doc, true, true, plugins)
        } catch (error) {
          if (auth && !state.documents.some(entry => entry.id === id && entry.url)) await OffidiaCredentials.remove({ id })
          throw error
        }
      })
      toast('WebDAV 문서를 연결했습니다.')
    } catch (error) { showError(error) }
  }

  function showDocument(id) {
    return run(async () => {
      const record = state.documents.find(doc => doc.id === id)
      if (!record) return
      const doc = await read(record)
      const plugins = await readPlugins(record)
      await commit({ ...state, active: id })
      renderer.open(doc, record.page, false, plugins)
    })
  }

  async function rename(id) {
    const record = state.documents.find(doc => doc.id === id)
    if (!record) return
    const { h, modal, tt } = renderer
    const name = h('input', { type: 'text', value: record.title })
    const value = await modal({ title: tt('이름 바꾸기'), body: h('div', { class: 'x-form' }, name),
      actions: [{ label: tt('취소') }, { label: tt('확인'), primary: true, run: () => name.value.trim() }] })
    if (!value) return
    await run(async () => {
      const current = state.documents.find(doc => doc.id === id)
      if (current) await replace({ ...current, title: value, customTitle: value })
    })
  }

  async function remove(id) {
    const record = state.documents.find(doc => doc.id === id)
    if (!record) return
    const { modal, tt } = renderer
    const label = record.url ? 'WebDAV 연결 해제' : '기기에서 삭제'
    if (!await modal({ title: label, body: record.title,
      actions: [{ label: tt('취소') }, { label, value: true, danger: true }] })) return
    await run(async () => {
      const current = state.documents.find(doc => doc.id === id)
      if (!current) return
      if (current.url) {
        await replace({ ...current, url: undefined, etag: undefined, auth: undefined, pending: undefined })
        if (current.auth) await OffidiaCredentials.remove({ id })
        return
      }
      await commit({
        ...state, documents: state.documents.filter(doc => doc.id !== id),
        active: state.active === id ? null : state.active,
      })
      await discard(current.snapshot)
      await writePlugins(id, [])
      if (!state.active) renderer.open(renderer.demo, null, false, [])
    })
  }

  return {
    prepare,
    // App updates for src/js/app-update.js (native side: OffidiaUpdate.java). The editor is bundled, so an update installs a newer app.
    // source(): 'play' when Google Play installed the app, else 'apk' · check(): asks Play { available, inProgress, versionCode }
    // start(): saves the open document, then runs Play's in-app update ('ok' · 'canceled' · 'failed', or 'store' when it opened the Play Store page)
    update: {
      source: async () => (await OffidiaUpdate.source()).source,
      check: () => OffidiaUpdate.check(),
      async start() {
        await window.offidiaMobile.finishSave()
        return (await OffidiaUpdate.start()).result
      },
    },
    storageStatus: () => active()?.pending ? 'pending' : 'saved',
    async enterEdit() {
      const doc = renderer.current()
      if (active()?.docId !== doc.docId) {
        await mutate(async () => save({ id: crypto.randomUUID(), docId: doc.docId, page: doc.page },
          await renderer.parse('local.json', doc.body), true, false, renderer.plugins())).catch(showError)
      }
      if (active()?.docId === doc.docId) renderer.setMode('edit')
    },
    async newDocument() {
      await this.finishSave()
      const doc = renderer.blank()
      await mutate(() => save({ id: crypto.randomUUID(), docId: doc.docId }, doc, true, true, []))
        .then(() => renderer.setMode('edit')).catch(showError)
    },
    changed() {
      const edit = renderer.current()
      const id = active()?.id
      void run(async () => {
        const record = state.documents.find(entry => entry.id === id)
        if (record?.docId !== edit.docId) return
        // renderer.plugins(): plugins that came in through the app's own cloud sync (Dropbox · Google Drive) are kept too
        await save({ ...record, page: edit.page, pending: !!record.url, editedLocally: !record.url }, await renderer.parse('local.json', edit.body), false, false, renderer.plugins())
        renderer.saved(edit.docId, edit.rev)
      })
    },
    async finishSave(notify = false) {
      await queue
      if (renderer.current().dirty) {
        this.changed()
        await queue
      }
      if (notify && !renderer.current().dirty) renderer.toast(renderer.tt('저장했습니다'))
    },
    async downloadCopy() {
      const response = await fetch('desktop.html')
      if (!response.ok) throw new Error('내보낼 HTML을 읽을 수 없습니다.')
      const shell = await response.text()
      renderer.download(renderer.portable(shell, await renderer.parse('local.json', renderer.current().body), renderer.plugins()))
    },
    documentMenu() {
      const record = active()
      return [
        { section: '기기 문서' },
        ...state.documents.map(doc => ({
          label: doc.title, icon: doc.url ? 'cloud' : 'file-text', checked: doc.id === state.active,
          action: () => showDocument(doc.id),
        })),
        record && { label: '기기 목록의 이름 바꾸기…', icon: '✎', action: () => rename(record.id) },
        record && !record.url && { label: '기기에서 삭제', icon: 'trash-2', action: () => remove(record.id) },
      ]
    },
    connectionMenu() {
      const { tt } = renderer
      const record = active()
      const linked = state.documents.some(doc => doc.url)
      return [
        { label: 'Dropbox / Google Drive…', icon: 'cloud', action: renderer.connectCloud },
        { label: '파일을 새 문서로 열기…', icon: 'download', action: importFile },
        { label: 'WebDAV 문서 연결…', icon: 'cloud', action: () => connect() },
        record && !record.url && { label: '이 문서를 WebDAV에 연결…', icon: 'cloud', action: () => connect(record.id) },
        record?.url && { label: 'WebDAV 연결 해제', icon: 'trash-2', action: () => remove(record.id) },
        linked && { section: tt('동기화') },
        linked && { label: '지금 동기화', icon: 'cloud', action: async () => {
          try { await refresh(); renderer.toast('동기화했습니다.') } catch (error) { showError(error) }
        } },
        linked && { label: '자동 동기화', checked: state.auto, action: () => run(() => commit({ ...state, auto: !state.auto })) },
      ]
    },
    rememberSetting(key, value) {
      if (!renderer || !/^offidia:(theme$|lang$|viewer-zoom$|mode:|side-|expanded:|recent:|plugins:|plugin-secrets:)/.test(key)) return
      return run(() => commit({ ...state, settings: { ...state.settings, [key]: value ?? null } }))
    },
    visit(page) {
      const id = state.active
      if (!id) return
      void run(async () => {
        const doc = state.documents.find(entry => entry.id === id)
        if (doc && doc.page !== page) await replace({ ...doc, page })
      })
    },
    async start(api) {
      renderer = api

      document.body.classList.add('mobile-viewer')
      let snapshot, plugins = []
      try {
        if (active()) { snapshot = await read(active()); plugins = await readPlugins(active()) }
      } catch (error) { startupError = error }
      api.boot({ doc: snapshot || renderer.demo, page: snapshot ? active().page : null, plugins: snapshot ? plugins : [] })
      if (snapshot) api.restoreMode()
      if (startupError) void run(() => { throw startupError })
      const autoSync = () => {
        if (state.auto && !pendingRefresh && state.documents.some(doc => doc.url)) void refresh().catch(showError)
      }
      await App.addListener('appStateChange', ({ isActive }) => { if (isActive) autoSync() })
      window.addEventListener('online', autoSync)
      setInterval(() => { if (!document.hidden && navigator.onLine) autoSync() }, 30000)
      autoSync()
    }
  }
})()
