/* ADAS-Cog 原型页与统一量表记录接口（docs/week1/api.md）的桥接。
   仅当 URL 带 recordId 时启用真实接口模式（API 模式）；未带 recordId 时保持原型本地演示。
   统一接口：GET/PATCH /api/scale-records/{recordId}[/answers]、/configuration、
   POST /api/scale-records/{recordId}/submissions、GET .../submissions/{submissionId}、
   POST .../submissions/{submissionId}/review；读取 /api/auth/me、/api/patients/{patientId}。
   ADAS-Cog（ad-course-adascog12-v1，20 个定义字段，按 occurrence 展开为 88 项）：
   12 项人工评分（adas.word_recall / adas.naming / … / adas.attention）为 INTEGER 或 NUMBER（第 1、7 项支持小数），
   第 1、7 项逐词作答（adas.word_recall.word_response / adas.word_recognition.word_response）与
   每轮错误数（…trial_errors）按 occurrenceKey 写入（trial-1-item-01 … / trial-1 …）；
   adas.total、adas.reference_total 与两个 reference_mean 为 DERIVED，不通过 changes 写入。
   配置未开放 allowUnable（answerStates 仅 ANSWERED／UNANSWERED），前端不发送 UNABLE_TO_COMPLETE。 */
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
  window.ADAS_API = {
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
          var where = item.fieldId || item.path || ''
          if (item.occurrenceKey && item.occurrenceKey !== 'default') where += '#' + item.occurrenceKey
          return where + ' ' + item.message
        }).join('；') +
          (error.fieldErrors.length > 5 ? ' 等 ' + error.fieldErrors.length + ' 项' : '') + '）'
      }
      return text
    }
  }
})()
