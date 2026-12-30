/* CDR 原型页与统一量表记录接口（docs/week1/api.md）的桥接。
   仅当 URL 带 recordId 时启用真实接口模式（API 模式）；未带 recordId 时保持原型本地演示。
   统一接口：GET/PATCH /api/scale-records/{recordId}[/answers]、/configuration、
   POST /api/scale-records/{recordId}/submissions、GET .../submissions/{submissionId}、
   POST .../submissions/{submissionId}/review；读取 /api/auth/me、/api/patients/{patientId}。
   CDR（临床痴呆评定量表，ad-course-cdr-v1，35 字段：TEXT 6／CHOICE 27／CHOICES 1／DERIVED 1）：
   除派生分 cdr.sb（DERIVED，服务端按六域得分求和生成，回读在 scores）外，其余 34 字段均非 SCORE/RATING 型，
   统一通过 changes 写入；六域评分与 cdr.global 为 requiresAssess 字段，需 ASSESS；第 3 题
   cdr.subj.name_address_repeat 按 trial-1／trial-2／trial-3 独立 occurrenceKey 保存（allowEmpty、strictOrder）。 */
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
  window.CDR_API = {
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
