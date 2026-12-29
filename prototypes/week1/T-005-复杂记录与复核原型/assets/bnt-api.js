/* BNT 三端原型与真实接口的桥接（对齐 docs/week1/api.md）。
   仅当 URL 带 recordId 时启用真实接口模式；未带 recordId 时保持原型本地演示（localStorage）。
   端点：GET /api/scale-records/{recordId}、GET /api/scale-records/{recordId}/configuration、
        PATCH /api/scale-records/{recordId}/answers、POST /api/scale-records/{recordId}/submissions、
        GET /api/scale-records/{recordId}/submissions/{submissionId}、
        POST /api/scale-records/{recordId}/submissions/{submissionId}/review。
   写请求从 GET /api/auth/csrf 取得令牌并携带 X-XSRF-TOKEN。 */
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
  function request(method, path, body) {
    var init = {
      method: method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' }
    }
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json'
      init.body = JSON.stringify(body)
    }
    if (method === 'GET') return fetch('/api' + path, init).then(parseResponse)
    return write(path, init)
  }
  function write(path, init) {
    return fetch('/api/auth/csrf', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    }).then(parseResponse).then(function (token) {
      if (!token || !token.headerName || !token.token) {
        throw new Error('无法获取会话令牌，请重试。')
      }
      init.headers[token.headerName] = token.token
      return fetch('/api' + path, init).then(parseResponse)
    })
  }
  window.BNT_API = {
    enabled: !!recordId,
    recordId: recordId,
    submissionId: param('submissionId'),
    patientId: param('patientId'),
    assessedAt: param('assessedAt'),
    get: function (path) { return request('GET', path) },
    patch: function (path, body) { return request('PATCH', path, body) },
    post: function (path, body) { return request('POST', path, body) },
    errorText: function (error) {
      var text = (error && error.code ? error.code + '：' : '') +
        (error && error.message ? error.message : '请求失败')
      if (error && error.fieldErrors && error.fieldErrors.length) {
        text += '（' + error.fieldErrors.slice(0, 5).map(function (item) {
          return (item.fieldId || item.path || '') + ' ' + item.message
        }).join('；') +
          (error.fieldErrors.length > 5 ? ' 等 ' + error.fieldErrors.length + ' 项' : '') + '）'
      }
      return text
    }
  }
})()
