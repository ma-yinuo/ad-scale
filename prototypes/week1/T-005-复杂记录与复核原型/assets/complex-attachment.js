/* T-028：复杂表三端原型接入 T-024 统一附件接口（docs/week1/api.md §3.4 / §3.8）。
   仅当 URL 带 recordId 时启用；未带 recordId 时保持本地演示（不发起请求）。
   端点：
     POST /api/attachments（multipart: recordId + file）→ 201 { attachmentId, recordId, mediaType, byteCount }
     GET  /api/attachments/{attachmentId}、GET /api/attachments/{attachmentId}/content
     GET  /api/scale-records/{recordId}/attachments/unreferenced
     DELETE /api/scale-records/{recordId}/attachments/{attachmentId} → 204
   写请求从 GET /api/auth/csrf 取得令牌并携带 X-XSRF-TOKEN。
   失败提示覆盖 T-024 错误语义：413 UPLOAD_TOO_LARGE、422 VALIDATION_FAILED（格式/大小/数量/跨记录）、
   403 FORBIDDEN（无附件权限）、404（记录/附件不可见）、409（状态或修订冲突/ATTACHMENT_IN_USE）、
   503 ATTACHMENT_UNAVAILABLE（存储不可用）与网络中断；失败时已填写内容与本地录音保留可重试。 */
(function () {
  'use strict'
  function param(name) {
    try { return new URLSearchParams(window.location.search).get(name) || '' }
    catch (e) { return '' }
  }
  var recordId = param('recordId')
  function parseResponse(response) {
    return response.text().then(function (text) {
      var data = null
      try { data = text ? JSON.parse(text) : null } catch (e) { /* ignore */ }
      if (response.ok) return data
      var error = new Error((data && data.message) || ('请求失败（' + response.status + '）'))
      error.status = response.status
      error.code = data && data.code
      error.fieldErrors = (data && data.fieldErrors) || []
      error.requestId = data && data.requestId
      throw error
    })
  }
  function csrfToken() {
    return fetch('/api/auth/csrf', {
      credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }
    }).then(parseResponse).then(function (token) {
      if (!token || !token.headerName || !token.token) throw new Error('无法获取会话令牌，请重试。')
      return token
    })
  }
  function request(method, path, init) {
    init = init || {}
    init.method = method
    init.credentials = 'same-origin'
    init.headers = init.headers || {}
    init.headers.Accept = 'application/json'
    if (method === 'GET') return fetch('/api' + path, init).then(parseResponse)
    return csrfToken().then(function (token) {
      init.headers[token.headerName] = token.token
      return fetch('/api' + path, init).then(parseResponse)
    })
  }
  function upload(file, name) {
    if (!recordId) return Promise.reject(Object.assign(new Error('缺少 recordId，当前为本地演示模式'), { status: 0, code: 'NO_RECORD' }))
    if (!file) return Promise.reject(Object.assign(new Error('没有可上传的录音/附件'), { status: 0, code: 'EMPTY_FILE' }))
    var fd = new FormData()
    fd.append('recordId', recordId)
    try {
      fd.append('file', new File([file], name || ('attachment-' + Date.now() + '.webm'), { type: file.type || 'application/octet-stream' }))
    } catch (e) {
      fd.append('file', file, name || 'attachment.webm')
    }
    return request('POST', '/attachments', { body: fd })
  }
  function unreferenced() {
    return request('GET', '/scale-records/' + encodeURIComponent(recordId) + '/attachments/unreferenced')
  }
  function discard(attachmentId) {
    return request('DELETE', '/scale-records/' + encodeURIComponent(recordId) + '/attachments/' + encodeURIComponent(attachmentId))
  }
  function meta(attachmentId) {
    return request('GET', '/attachments/' + encodeURIComponent(attachmentId))
  }
  function blobUrl(attachmentId) {
    return fetch('/api/attachments/' + encodeURIComponent(attachmentId) + '/content', { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) {
          var err = new Error('读取附件失败（' + response.status + '）')
          err.status = response.status
          throw err
        }
        return response.blob()
      }).then(function (blob) { return URL.createObjectURL(blob) })
  }
  function failureText(error) {
    var status = error && error.status
    var code = error && (error.code || (status === 0 && error.message === 'NO_RECORD' ? 'NO_RECORD' : ''))
    var text = (code ? code + '：' : '') + ((error && error.message) || '请求失败')
    if (error && error.fieldErrors && error.fieldErrors.length) {
      text += '（' + error.fieldErrors.slice(0, 3).map(function (item) {
        return (item.fieldId || item.path || '') + ' ' + item.message
      }).join('；') + '）'
    }
    if (status === 413 || code === 'UPLOAD_TOO_LARGE') return text + '｜文件超过大小上限，请压缩后重试'
    if (status === 403) return text + '｜无附件权限：需该记录的整份量表施测权限'
    if (status === 404) return text + '｜记录、附件不可见，或该量表未配置附件字段'
    if (status === 409) return text + '｜记录状态（待复核/已通过）或修订号冲突，请刷新后重试'
    if (status === 503 || code === 'ATTACHMENT_UNAVAILABLE') return text + '｜附件存储暂不可用，请稍后重试'
    if (status === 422) return text + '｜格式不符、超出限制或跨记录引用被拒绝'
    return text + '｜网络中断或服务异常'
  }
  // 患者录音上传：成功/失败都回写提示，并保留本地录音与已填作答（不丢输入）
  function attachVoice(blob, name, setFeedback, render) {
    if (!recordId || !blob) return false
    upload(blob, name).then(function (res) {
      setFeedback({
        type: 'ok',
        text: '患者录音已上传为统一附件：attachmentId ' + ((res && res.attachmentId) || '—') +
          (res && res.byteCount != null ? '（' + res.byteCount + ' 字节）' : '') + '，可在本页回放；关联字段按量表配置。'
      })
      if (render) render()
    }).catch(function (err) {
      setFeedback({
        type: 'error',
        title: '语音附件上传失败',
        text: '语音附件上传失败（' + failureText(err) + '）；已填写的作答与语音转写均保留，录音仍保存在本机可回放，可稍后重试。'
      })
      if (render) render()
    })
    return true
  }
  window.COMPLEX_ATTACHMENT = {
    enabled: !!recordId,
    recordId: recordId,
    upload: upload,
    unreferenced: unreferenced,
    discard: discard,
    meta: meta,
    blobUrl: blobUrl,
    failureText: failureText,
    attachVoice: attachVoice
  }
})()
