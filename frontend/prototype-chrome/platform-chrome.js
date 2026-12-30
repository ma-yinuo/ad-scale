/* T-005 原型 MMSE 页（新窗口）接入主平台导航：
   把原型页自带顶栏/侧栏的内容替换为主平台一致的导航与账号区，
   链接与退出走主平台页面和真实接口；不修改原型文件本身。 */
;(function () {
  'use strict'

  var MEDICAL_MENU = [
    { label: '工作台', path: '/', icon: 'clock' },
    { label: '患者档案', path: '/patients', icon: 'document' },
    { label: '量表记录', path: '/scales', icon: 'edit' },
    { label: '就诊摘要与随访', path: '/care', icon: 'check' },
    { label: '消息', path: '/inbox', icon: 'message' },
    { label: '帮助', path: '/help', icon: 'help' },
  ]
  var FAMILY_MENU = [{ label: '评估协助', path: '/patients', icon: 'document' }]

  function icon(name) {
    return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(
      /[&<>"']/g,
      function (c) {
        return {
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        }[c]
      },
    )
  }
  function staffHospital(me) {
    var roles =
      (me && (me.hospitalRoles || me.grants)) || []
    var writable = roles.filter(function (role) {
      return (
        role.hospitalId &&
        !role.patientId &&
        (role.role === 'DOCTOR' || role.role === 'STAFF') &&
        (!role.actions ||
          (role.actions.indexOf('READ') >= 0 &&
            role.actions.indexOf('EDIT') >= 0))
      )
    })
    return writable.length
      ? writable[0].hospitalName || ''
      : null
  }
  var currentIdentity = null
  function render(me) {
    var topbar = document.getElementById('topbar')
    if (!topbar) return
    currentIdentity = me
    var hospital = staffHospital(me)
    var staff = hospital !== null
    var menu = staff ? MEDICAL_MENU : FAMILY_MENU
    var current = staff ? '/scales' : '/patients'
    topbar.innerHTML =
      '<a class="brand" href="' +
      (staff ? '/' : '/patients') +
      '"><span class="brand-mark" aria-hidden="true">' +
      icon('brand') +
      '</span>' +
      (staff ? 'AD 量表工作台' : 'AD 量表 · 家属端') +
      '</a><nav aria-label="主要导航">' +
      menu
        .map(function (entry) {
          return (
            '<a class="nav-button" href="' +
            entry.path +
            '"' +
            (entry.path === current ? ' aria-current="page"' : '') +
            '>' +
            icon(entry.icon) +
            entry.label +
            '</a>'
          )
        })
        .join('') +
      '</nav><div class="account"><div><span class="account-name">' +
      esc(me.displayName) +
      '</span>' +
      (staff
        ? '<span class="account-role">医务人员' +
          (hospital ? ' · ' + esc(hospital) : '') +
          '</span>'
        : '') +
      '</div><button type="button" class="nav-button" id="platform-logout">' +
      icon('logout') +
      '退出当前用户</button></div>'
    document
      .getElementById('platform-logout')
      .addEventListener('click', signOut)
  }
  function signOut() {
    fetch('/api/auth/csrf', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(function (response) {
        return response.ok ? response.json() : null
      })
      .then(function (token) {
        var headers = { Accept: 'application/json' }
        if (token && token.headerName) headers[token.headerName] = token.token
        return fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: headers,
        })
      })
      .catch(function () {})
      .then(function () {
        window.location.href = '/login'
      })
  }
  function load() {
    fetch('/api/auth/me', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then(function (response) {
        if (response.status === 401) {
          window.location.replace('/login')
          throw new Error('unauthenticated')
        }
        return response.json()
      })
      .then(render)
      .catch(function () {})
  }
  function boot() {
    var tries = 0
    ;(function wait() {
      var topbar = document.getElementById('topbar')
      if ((topbar && topbar.innerHTML.trim()) || ++tries > 100) return load()
      setTimeout(wait, 50)
    })()
    addQuestionnaireButton()
    watchTopbar()
  }

  // 原型每次 render() 都会把顶栏重写回原型自带版本；被改写时重新套用主平台导航。
  function watchTopbar() {
    var topbar = document.getElementById('topbar')
    if (!topbar || !window.MutationObserver) return
    new MutationObserver(function () {
      if (currentIdentity && !document.getElementById('platform-logout'))
        render(currentIdentity)
    }).observe(topbar, { childList: true, subtree: true })
  }

  // ---------- 模拟患者问卷一键填入：仅 MMSE 患者版（mmse-form-patient.html）与医生评分版（mmse-form-scored.html） ----------
  // T-028 复杂表页面沿用 data-patient-final / data-variant 标记，但不使用 MMSE 模拟问卷预填
  function isMmsePrototypePage() {
    return window.location.pathname.indexOf('/mmse-prototype/mmse-') === 0
  }
  function isPatientForm() {
    return isMmsePrototypePage() && document.body.dataset.patientFinal === '1'
  }
  function isScoredForm() {
    return isMmsePrototypePage() && document.body.dataset.variant === 'scored' && !isPatientForm()
  }
  function setQuestionnaireStatus(text) {
    var el = document.getElementById('sim-questionnaire-status')
    if (el) el.textContent = text
  }
  function addQuestionnaireButton() {
    if (new URLSearchParams(window.location.search).get('recordId')) return
    if (!isPatientForm() && !isScoredForm()) return
    if (document.getElementById('sim-questionnaire-bar')) return
    var bar = document.createElement('div')
    bar.id = 'sim-questionnaire-bar'
    bar.className = 'platform-sim-bar'
    bar.innerHTML =
      '<button type="button" id="sim-questionnaire-fill">' +
      (isPatientForm() ? '填入模拟患者问卷' : '填入模拟患者问卷原答') +
      '</button><span id="sim-questionnaire-status" role="status"></span>'
    document.body.appendChild(bar)
    document
      .getElementById('sim-questionnaire-fill')
      .addEventListener('click', fillSimulatedQuestionnaire)
  }
  function pad2(n) {
    return ('0' + n).slice(-2)
  }
  function fillAnswers(items) {
    var inputs = document.querySelectorAll('[data-answer]')
    for (var i = 0; i < inputs.length; i++) {
      var input = inputs[i]
      if (input.disabled) continue
      var n = Number(input.dataset.answer)
      var group = input.dataset.group
        ? input.dataset.group.split(',').map(Number)
        : [n]
      var value = group
        .map(function (g) {
          var item = items[String(g)]
          return item ? item.answer : ''
        })
        .filter(Boolean)
        .join('、')
      if (!value) continue
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
  function uploadSampleVideo(itemN) {
    var name = 'sample-video-' + pad2(itemN) + '.mp4'
    return fetch('/mmse-prototype/assets/' + name)
      .then(function (response) {
        if (!response.ok) throw new Error('样例视频缺失：' + name)
        return response.blob()
      })
      .then(function (blob) {
        var input = document.querySelector(
          'input[type="file"][data-file-item="' + itemN + '"]',
        )
        if (!input) return
        var transfer = new DataTransfer()
        transfer.items.add(
          new File([blob], name, { type: blob.type || 'video/mp4' }),
        )
        input.files = transfer.files
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
  }
  function uploadMissingVideos() {
    var targets = []
    var inputs = document.querySelectorAll(
      'input[type="file"][data-file-item]',
    )
    for (var i = 0; i < inputs.length; i++) {
      var itemN = Number(inputs[i].dataset.fileItem)
      if (targets.indexOf(itemN) < 0) targets.push(itemN)
    }
    var chain = Promise.resolve()
    targets.forEach(function (itemN) {
      chain = chain.then(function () {
        var block = document.getElementById('media-' + pad2(itemN))
        if (block && block.querySelector('.mmse-wx-media-sent')) return
        return uploadSampleVideo(itemN).catch(function () {})
      })
    })
    return chain
  }
  function drawSamplePentagons() {
    var canvas = document.querySelector('canvas[data-draw]')
    if (!canvas) return false
    var rect = canvas.getBoundingClientRect()
    function fire(type, fx, fy) {
      var init = {
        bubbles: true,
        cancelable: true,
        clientX: rect.left + rect.width * fx,
        clientY: rect.top + rect.height * fy,
        pointerId: 7,
        pointerType: 'pen',
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
      }
      canvas.dispatchEvent(new PointerEvent(type, init))
    }
    fire('pointerdown', 0.24, 0.52)
    ;[
      [0.34, 0.2],
      [0.46, 0.8],
      [0.56, 0.2],
      [0.68, 0.8],
      [0.78, 0.5],
    ].forEach(function (pt) {
      fire('pointermove', pt[0], pt[1])
    })
    fire('pointerup', 0.78, 0.5)
    return true
  }
  function fillSimulatedQuestionnaire() {
    var button = document.getElementById('sim-questionnaire-fill')
    if (button) button.disabled = true
    setQuestionnaireStatus('正在填入模拟患者问卷…')
    fetch('/mmse-prototype/simulated-questionnaire.json')
      .then(function (response) {
        if (!response.ok) throw new Error('问卷数据不可用')
        return response.json()
      })
      .then(function (questionnaire) {
        fillAnswers(questionnaire.items)
        if (!isPatientForm()) {
          setQuestionnaireStatus(
            '已填入模拟患者问卷原答，请逐题评分（评分控件在每题下方）后点「提交复核」。',
          )
          return undefined
        }
        return uploadMissingVideos().then(function () {
          var drawn = drawSamplePentagons()
          setQuestionnaireStatus(
            '已填入模拟患者问卷（28 / 30 分）：30 项原答、动作视频与临摹图形已填好，请核对后点「提交复核」。' +
              (drawn ? '' : '（未找到临摹画布）'),
          )
        })
      })
      .catch(function (error) {
        setQuestionnaireStatus('填入失败：' + (error && error.message ? error.message : error))
      })
      .then(function () {
        if (button) button.disabled = false
      })
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', boot)
  else boot()
})()
