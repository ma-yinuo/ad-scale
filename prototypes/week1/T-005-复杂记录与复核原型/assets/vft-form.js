/* VFT（H4 词语流畅性测试）表单脚本（FE2）。
   完整对齐 MoCA-B「六、词语流畅性」的格式（moca-form.js / moca-form-patient.html）：
   - body[data-variant="patient"]：患者端只保留一个 1 分钟计时器与语音录入（不填空、不分时段）：
     点击「语音输入」开始录音并自动计时 1 分钟；停止录音则计时暂停，重新录音重置为 01:00；
     时间到自动停止录音；语音转文字（STT 接口预留，当前示例转写）与患者原录音同步给医生端。
   - body[data-variant="scored"]：评分端保留「患者原录音」与语音转写，按说明核定人工总分
     vft.total_score（INTEGER 0–500，按原表记录，不自动合计；重复词与类别边缘项由评定者核定 MAT-T010-02）。
   字段与规则版本取自 resources/scales/vft-v1.json（VFT v1 / ad-course-vft-v1）；
   指导语与参考节点取自 SRC-04 p3 H4。URL 带 recordId 时启用 T-012 统一接口（vft-api.js），否则为本地演示。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.VFT;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? D.KEYS.patientDraft : D.KEYS.scoredDraft;
  var SHARED_KEY = D.KEYS.shared;
  var VOICE_KEY = D.KEYS.voice;
  var TOTAL_FIELD = D.TOTAL_FIELD;
  var DURATION_SEC = D.SCALE.durationSeconds;
  var escapeHtml = D.escapeHtml, clone = D.clone, pad = D.pad;

  // 返回仓库中的前端原型界面（与 AVLT／MoCA 一致）：医生工作台 / 患者端
  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var PATIENT_PORTAL_BASE = REPO_PROTOTYPE + 'patient.html';
  var PATIENT_PORTAL_URL = PATIENT_PORTAL_BASE + '#assessments';
  function workbenchUrl(screen) { return WORKBENCH_BASE + '&screen=' + screen; }
  var WORKBENCH_URL = workbenchUrl('evaluations');
  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  var ACCOUNTS = {
    zhang: {
      key: 'zhang', label: '录入员 01', role: '医务人员 · 示例一院',
      actions: ['READ', 'ASSESS', 'SUBMIT'], canAssess: true, canSubmit: true, visible: true
    },
    staff_mmse: {
      key: 'staff_mmse', label: '录入员 02', role: '医务人员 · 示例一院',
      actions: ['READ'], canAssess: false, canSubmit: false, visible: true
    },
    li: {
      key: 'li', label: '家属 01', role: '患者家属 · 示例一院',
      actions: [], canAssess: false, canSubmit: false, visible: false
    }
  };
  var PATIENT_ACCOUNT = {
    key: 'patient', label: '患者自填（示例患者甲 · P-001）', role: '患者 · 示例一院',
    actions: ['READ', 'ASSESS', 'SUBMIT'], canAssess: true, canSubmit: true, visible: true
  };

  // ---------- 统一接口（docs/week1/api.md）：URL 带 recordId 时启用真实接口模式 ----------
  var API = window.VFT_API && window.VFT_API.enabled ? window.VFT_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';

  // ---------- 状态与字段 ----------
  // 仍保留 vft.period_1–4.words 与 vft.total_score 的字段容器（统一接口模式回读时不丢原值）；
  // 本版界面按 MoCA 格式只显示并只提交人工总分 vft.total_score。
  function blankFields() {
    var fields = {};
    D.ALL_FIELDS.forEach(function (id) { fields[id] = { value: '', unable: false, emptyList: false }; });
    return fields;
  }

  function freshState(accountKey) {
    return {
      account: accountKey, status: 'DRAFT', revision: 0, submissionId: null,
      fields: blankFields(), dirty: false, feedback: null, returnLink: null,
      lastResponse: '', history: [], returnReason: '', returnReviewer: '',
      editing: true, invalid: []
    };
  }

  // ---------- 本地草稿与复核页共享状态 ----------
  function persistDraft() {
    if (API) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: state.fields, history: state.history || [],
        returnReason: state.returnReason || '', returnReviewer: state.returnReviewer || ''
      }));
    } catch (e) { /* 浏览器禁用本地存储时忽略 */ }
  }
  function restoreDraft() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.fields) return null;
      var draft = freshState(state.account);
      Object.keys(data.fields).forEach(function (id) {
        if (draft.fields[id]) Object.assign(draft.fields[id], data.fields[id]);
      });
      draft.status = data.status || 'DRAFT';
      draft.revision = data.revision || 0;
      draft.submissionId = data.submissionId || null;
      draft.history = data.history || [];
      draft.returnReason = data.returnReason || '';
      draft.returnReviewer = data.returnReviewer || '';
      draft.editing = draft.status !== 'RETURNED';
      return draft;
    } catch (e) { return null; }
  }
  function readShared() {
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function sharedFieldsSnapshot() {
    var out = {};
    Object.keys(state.fields).forEach(function (id) {
      var f = state.fields[id];
      if (!f) return;
      var hasValue = !f.unable && f.value !== '' && f.value != null;
      if (!f.unable && !hasValue && !f.emptyList) return;
      out[id] = { value: hasValue ? f.value : '', unable: !!f.unable, emptyList: !!f.emptyList };
    });
    return out;
  }
  function writeShared(patch) {
    if (API) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      if (!data.fields || (patch && patch.fields)) data.fields = sharedFieldsSnapshot();
      data.updatedAt = '2026-12-16 11:05';
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }
  function applySharedRecord() {
    if (API) return false;
    var shared = readShared();
    if (!shared || !shared.status || shared.status === 'DRAFT') return false;
    if (shared.history && shared.history.length) state.history = shared.history;
    state.status = shared.status;
    if (typeof shared.revision === 'number') state.revision = shared.revision;
    if (shared.submissionId) state.submissionId = shared.submissionId;
    state.returnReason = shared.returnReason || '';
    state.returnReviewer = shared.returnReviewer || '';
    if (shared.fields) {
      Object.keys(shared.fields).forEach(function (id) {
        if (!state.fields[id]) return;
        var src = shared.fields[id];
        state.fields[id].value = src.value == null ? '' : src.value;
        state.fields[id].unable = !!src.unable;
        state.fields[id].emptyList = !!src.emptyList;
      });
    }
    state.dirty = false;
    state.editing = state.status !== 'RETURNED';
    return true;
  }

  var state = freshState(API ? 'api' : (PATIENT ? 'patient' : 'zhang'));
  if (!API) {
    var restored = restoreDraft();
    if (restored) state = restored;
    applySharedRecord();
  }

  // 患者端 1 分钟计时器（对齐 MoCA 六、词语流畅性）：开始录音即自动计时，停止录音暂停，重新录音重置
  var timer = { remaining: DURATION_SEC, interval: null, running: false };
  var recordings = {};
  var voices = {};
  if (PATIENT) restorePatientVoices();

  function account() { return API ? apiAccount : (PATIENT ? PATIENT_ACCOUNT : (ACCOUNTS[state.account] || ACCOUNTS.zhang)); }
  function canEditStatus() {
    if (!account().visible) return false;
    if (state.status === 'PENDING_REVIEW' || state.status === 'APPROVED') return false;
    if (state.status === 'RETURNED' && !state.editing) return false;
    return true;
  }
  function canEdit() {
    if (!canEditStatus()) return false;
    if (API) return Object.keys(apiEditable).length > 0;
    return !!account().canAssess;
  }
  function canEditField(id) {
    if (API) return canEditStatus() && !!apiEditable[id];
    return canEdit();
  }
  function canSubmit() {
    if (API) return canEditStatus() && apiAccount.actions.indexOf('SUBMIT') >= 0;
    return canEdit() && account().canSubmit;
  }
  // 患者端语音录入权限：草稿／退回可修改状态即可录音（录音与转写为患者端同步存储，不依赖字段可写）
  function patientRecordingEditable() { return canEditStatus(); }
  function patientHasVoice() { return !!(voices.full || readPatientVoice('full')); }
  function fieldOf(id) { return state.fields[id]; }
  function isFilled(id) {
    var f = state.fields[id];
    return !!(f && (f.unable || f.emptyList || (f.value !== '' && f.value != null)));
  }
  function requiredFields() { return PATIENT ? [] : D.SCORED_REQUIRED_FIELDS; }
  function filledCount() { return requiredFields().filter(isFilled).length; }
  function removeInvalid(id) {
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
  }

  // ---------- 顶栏 / 页头 / 记录信息 ----------
  function topbarHtml() {
    var acc = account();
    var nav, brandText, accountName, accountRole, logoutText;
    if (PATIENT) {
      brandText = 'AD 量表 · 患者端';
      nav = [
        ['我的评估', 'document', PATIENT_PORTAL_BASE + '#assessments', true],
        ['账号管理', 'user', PATIENT_PORTAL_BASE + '#account', false],
        ['消息', 'bell', PATIENT_PORTAL_BASE + '#notifications', false],
        ['帮助', 'help', PATIENT_PORTAL_BASE + '#help', false]
      ];
      accountName = '示例患者甲';
      accountRole = '患者 · P-001 · 示例一院';
      logoutText = '退出登录';
    } else {
      brandText = 'AD 量表工作台';
      nav = [
        ['工作台', 'clock', workbenchUrl('doctor-home'), false],
        ['患者档案', 'document', workbenchUrl('patients'), false],
        ['量表记录', 'edit', workbenchUrl('evaluations'), true],
        ['就诊摘要与随访', 'check', workbenchUrl('care-plan'), false],
        ['消息', 'message', workbenchUrl('doctor-inbox'), false],
        ['帮助', 'help', workbenchUrl('doctor-help'), false]
      ];
      accountName = acc.label;
      accountRole = acc.role;
      logoutText = '退出当前用户';
    }
    return '<div class="brand"><span class="brand-mark" aria-hidden="true">' + icon('brand') + '</span>' + brandText + '</div>' +
      '<nav aria-label="主要导航">' + nav.map(function (entry) {
        return '<a class="nav-button" href="' + entry[2] + '"' + (entry[3] ? ' aria-current="page"' : '') + '>' + icon(entry[1]) + entry[0] + '</a>';
      }).join('') + '</nav>' +
      '<div class="account">' + (PATIENT ? '<span class="account-avatar" aria-hidden="true">甲</span>' : '') +
      '<div><span class="account-name">' + accountName + '</span>' +
      '<span class="account-role">' + accountRole + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + logoutText + '</a></div>';
  }

  function statusBadgeHtml() {
    var map = {
      DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
      RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
    };
    var entry = map[state.status] || ['', state.status];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }
  function profileHtml() {
    var acc = account();
    var filler = API ? (apiAccount.label || '当前账号') : (PATIENT ? '患者自填（示例患者甲 · P-001）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API ? (apiPatientLabel || '—') : '示例患者甲 · P-001';
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-16';
    var recordLabel = API ? API.recordId : D.SCALE.recordId;
    var versionLabel = API
      ? ('VFT v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : ('VFT v' + D.SCALE.version + ' · 规则版本 ' + D.SCALE.ruleVersion);
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(patientLabel) + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(dateLabel) + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(recordLabel) + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>' + escapeHtml(versionLabel) + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + escapeHtml(filler) + '</dd></div>' +
      '</dl></section>';
  }
  function demoSummary(acc) {
    if (acc.key === 'zhang') {
      return PATIENT
        ? '患者端：只保留 1 分钟计时器与语音录入（不填空、不分时段）；点击「语音输入」开始录音并自动计时 1 分钟，不显示评分。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端查看患者原录音与语音转写，填写人工总分 vft.total_score，暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（缺少 ASSESS）：VFT 人工总分 vft.total_score 只读，editableFieldIds 为空；绕过前端写入返回 403 FORBIDDEN。';
    }
    return '未获 rec-vft-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
  }
  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · READ / ASSESS / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ，无 ASSESS · 只读）'],
      ['li', 'li（家属 · 未获该记录授权）']
    ];
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + options.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row"><button type="button" class="link" data-action="reset-demo">重置演示</button></div></div>' +
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
  }

  // ---------- 患者端：1 分钟计时器 + 语音录入（完整对齐 MoCA-B 六、词语流畅性） ----------
  function formatClock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function timerStatusText() {
    if (timer.running) return '正在计时…';
    if (timer.remaining < DURATION_SEC) return '录音已停止，计时暂停；重新录音将重置为 01:00。';
    return '点击下方「语音输入」开始录音并自动计时 1 分钟；重新录音会重置计时。';
  }
  function timerCardHtml() {
    return '<div class="vft-timer-card' + (timer.running ? ' is-running' : '') + '" id="vft-timer-card">' +
      '<div class="vft-timer-display" id="vft-timer" role="timer">' + formatClock(timer.remaining) + '</div>' +
      '<div class="progress vft-timer-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + DURATION_SEC +
      '" aria-valuenow="' + timer.remaining + '" aria-label="词语流畅性 1 分钟计时">' +
      '<span class="progress-fill" id="vft-timer-bar" style="--portion:' + (timer.remaining / DURATION_SEC).toFixed(3) + '"></span></div>' +
      '<p class="hint" id="vft-timer-status">' + escapeHtml(timerStatusText()) + '</p></div>';
  }
  function updateTimerDom() {
    if (!PATIENT) return;
    var el = app.querySelector('#vft-timer');
    if (el) el.textContent = formatClock(timer.remaining);
    var bar = app.querySelector('#vft-timer-bar');
    if (bar) {
      bar.style.setProperty('--portion', (timer.remaining / DURATION_SEC).toFixed(3));
      var wrap = bar.closest('.progress');
      if (wrap) wrap.setAttribute('aria-valuenow', String(timer.remaining));
    }
    var statusEl = app.querySelector('#vft-timer-status');
    if (statusEl) statusEl.textContent = timerStatusText();
    var card = app.querySelector('#vft-timer-card');
    if (card) card.classList.toggle('is-running', timer.running);
  }
  // 开始录音即开始计时；重新录音则重置为 01:00 后重新计时（与 MoCA 一致）
  function startTimerForRecording() {
    if (timer.interval) { clearInterval(timer.interval); timer.interval = null; }
    timer.remaining = DURATION_SEC;
    timer.running = true;
    timer.interval = setInterval(function () {
      if (timer.remaining > 0) timer.remaining -= 1;
      if (timer.remaining <= 0) {
        clearInterval(timer.interval); timer.interval = null; timer.running = false;
        if (recordings.full) stopRecording('full');
        else updateTimerDom();
        return;
      }
      updateTimerDom();
    }, 1000);
    updateTimerDom();
  }
  function stopTimer() {
    if (timer.interval) { clearInterval(timer.interval); timer.interval = null; }
    timer.running = false;
    updateTimerDom();
  }

  var MIC_SVG = '<svg class="vft-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>';

  function patientVoiceBtnHtml() {
    var recording = !!recordings.full;
    var hasVoice = !!voices.full;
    var editable = patientRecordingEditable();
    var label = recording ? '停止录音' : (hasVoice ? '重新录音' : '语音输入');
    return '<button type="button" class="button vft-voice-btn' + (recording ? ' is-recording' : '') +
      '" data-action="voice"' + ((editable || recording) ? '' : ' disabled') +
      ' aria-pressed="' + (recording ? 'true' : 'false') + '">' + MIC_SVG + label + '</button>';
  }

  function patientVoicePanelHtml() {
    if (!PATIENT) return '';
    var recording = !!recordings.full;
    var voice = voices.full;
    if (!recording && !voice) return '';
    if (recording) {
      return '<div class="vft-voice-info is-recording" role="status"><span class="vft-rec-dot" aria-hidden="true"></span>' +
        '正在录音… 请说出您的回答，完成后点击「停止录音」。</div>';
    }
    var statusText = voice.source === '模拟录音' ? '录音完成（模拟录音）' : '录音已保存';
    return '<div class="vft-voice-info">' +
      '<div class="row between"><span class="vft-badge ok">' + statusText + '</span>' +
      '<span class="hint">' + escapeHtml(voice.name) + '</span></div>' +
      (voice.url ? '<audio class="vft-voice-audio" controls preload="none" src="' + escapeHtml(voice.url) + '"></audio>' : '') +
      '<div class="vft-stt"><span class="vft-answer-kind">语音转文字（STT 接口预留，当前为示例转写）</span>' +
      '<p class="vft-stt-text">' + escapeHtml(voice.transcript || '正在识别…') + '</p></div>' +
      '<div class="row between"><span class="hint">患者语音与转写已记录；再次点击「重新录音」可替换。</span>' +
      (patientRecordingEditable() ? '<button type="button" class="link" data-action="voice-clear">清除录音</button>' : '') + '</div>' +
      '</div>';
  }

  // 患者端：指导语 + 1 分钟计时器 + 语音录入（无填空、无时段划分）
  function patientSectionHtml() {
    return '<section class="panel stack vft-section vft-patient-section" id="vft-fluency" aria-labelledby="vft-fluency-title">' +
      '<div class="vft-section-head"><h2 id="vft-fluency-title">词语流畅性（' + D.SCALE.category + '）</h2>' +
      '<span class="vft-range code" id="vft-fluency-count"></span></div>' +
      '<div class="vft-instruction"><p>' + escapeHtml(D.INSTRUCTION) + '</p></div>' +
      timerCardHtml() +
      '<div class="vft-voice-block" id="vft-voice-block">' +
      '<div class="vft-spoken-label"><span class="vft-answer-kind">语音录入（' + D.SCALE.category + '名称，1 分钟）</span></div>' +
      '<div class="vft-answer-line">' + patientVoiceBtnHtml() + '</div>' +
      patientVoicePanelHtml() +
      '</div>' +
      '</section>';
  }

  // ---------- 评分端（scored）：患者原录音 + 语音转写 + 人工总分 ----------
  function fieldLabel(id) {
    if (id === TOTAL_FIELD) return 'VFT 人工总分';
    return D.fieldLabel(id);
  }
  function patientOriginalVoiceHtml() {
    if (PATIENT) return '';
    var rec = readPatientVoice('full');
    var head = '<div class="row between"><span class="vft-answer-kind">患者原录音</span>' +
      (rec
        ? '<span class="vft-badge ok">' + (rec.source === '模拟录音' ? '患者录音（模拟）' : '患者原录音已同步') + '</span>'
        : '<span class="vft-badge empty">尚未收到患者录音</span>') +
      '<span class="row" style="gap:8px"><span class="hint">' + escapeHtml(rec ? rec.name : '') + '</span>' +
      '<button type="button" class="link" data-action="sync-patient-voice">刷新</button></span></div>';
    if (!rec) {
      return '<div class="vft-voice-info vft-patient-voice is-empty" id="vft-patient-voice">' + head +
        '<p class="hint">患者端（vft-form-patient.html）完成语音输入并提交后，这里会显示患者的原录音与录音转文字。</p></div>';
    }
    return '<div class="vft-voice-info vft-patient-voice" id="vft-patient-voice">' + head +
      (rec.dataUrl
        ? '<audio class="vft-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>'
        : '<p class="hint">未保存音频文件，仅保留转写。</p>') +
      '<div class="vft-stt"><span class="vft-answer-kind">录音转文字（患者端转写）</span>' +
      '<p class="vft-stt-text">' + escapeHtml(rec.transcript || '—') + '</p></div>' +
      '</div>';
  }
  function totalBlockHtml() {
    var f = state.fields[TOTAL_FIELD];
    var fDis = (canEditField(TOTAL_FIELD) && !f.unable) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(TOTAL_FIELD) >= 0;
    return '<div class="vft-score-row" id="vft-total">' +
      '<label for="field-vft-total_score">VFT 人工总分' +
      '<input id="field-vft-total_score" type="number" min="0" max="' + D.TOTAL_MAX + '" step="1" inputmode="numeric" data-total-score="1" value="' + escapeHtml(f.value) + '"' +
      (invalid ? ' aria-invalid="true"' : '') + fDis + '> 分</label>' +
      '<label class="vft-unable"><input type="checkbox" data-unable-field="' + TOTAL_FIELD + '"' + (f.unable ? ' checked' : '') + (canEditField(TOTAL_FIELD) ? '' : ' disabled') + '> 无法完成</label>' +
      '<span class="vft-helper" id="vft-total-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="vft-total-error" hidden></p>' +
      '<p class="vft-ref-note">合法值：非负整数 0–' + D.TOTAL_MAX + '；按原表记录（原表总分栏为 □□ 分）；未施测留空。人工评定，不自动合计——重复词与类别边缘项的计数口径待确认，由评定者核定（MAT-T010-02）。</p>' +
      '<p class="vft-ref-note">教育分层参考节点（SRC-04 p3 H4，-1.0SD；异常值指小于等于节点，仅参考提示，不参与自动判定）：初中 12 个 · 高中 13 个 · 大学 14 个。</p>';
  }
  // 评分端：患者原录音 + 指导语 + 说明 + 人工总分（无填空、无时段划分，对齐 MoCA 词语流畅性）
  function scoredSectionHtml() {
    return '<section class="panel stack vft-section" id="vft-fluency" aria-labelledby="vft-fluency-title">' +
      '<div class="vft-section-head"><h2 id="vft-fluency-title">词语流畅性（' + D.SCALE.category + '）</h2>' +
      '<span class="vft-range code">VFT v1 · 规则版本 ' + D.SCALE.ruleVersion + '</span></div>' +
      patientOriginalVoiceHtml() +
      '<div class="vft-instruction"><p>词语流畅性：“' + escapeHtml(D.INSTRUCTION) + '”</p></div>' +
      '<p class="vft-hint">患者端已使用 1 分钟计时器与语音录入作答，本项只保留患者的一段录音及语音转写（见上方「患者原录音」）；请按转写核定人工总分（' +
      TOTAL_FIELD + '，INTEGER 0–' + D.TOTAL_MAX + '，按原表记录，不自动合计；重复词与类别边缘项由评定者核定 MAT-T010-02）。</p>' +
      totalBlockHtml() +
      '</section>';
  }

  // ---------- 表单与侧栏 ----------
  function formHtml() {
    var isReturned = state.status === 'RETURNED';
    var saveLabel = isReturned ? '保存' : (PATIENT ? '暂存' : '暂存草稿');
    var submitLabel = isReturned ? '重新提交' : (PATIENT ? '提交给医生' : '提交复核');
    var buttons = [
      canEdit() ? '<button type="submit" class="button" name="intent" value="save">' + saveLabel + '</button>' : '',
      canSubmit() ? '<button type="submit" class="button primary" name="intent" value="submit">' + submitLabel + '</button>' : '',
      (canEdit() && state.status === 'DRAFT' && !API) ? '<button type="button" class="button" data-action="reset-demo">' + (PATIENT ? '清空重填' : '重置表单') + '</button>' : ''
    ].filter(Boolean).join('');
    var sections = PATIENT ? patientSectionHtml() : scoredSectionHtml();
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel vft-final-submit" id="vft-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary vft-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel vft-final-submit is-done" id="vft-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) + '</p></div>' +
          statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="vft-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT ? '<p class="hint" id="vft-form-hint"></p>' : '') +
      '</section></form>';
  }

  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>评分说明</h3>' +
        '<p class="hint">本页仅记录您的语音回答（1 分钟动物名称流畅性录音与转写），不显示评分；人工总分由医生在评分端按原表记录。</p>' +
        '<p class="hint">参考节点（-1.0SD，异常值 ≤ 节点）：初中 12 · 高中 13 · 大学 14。</p></div>';
    }
    var totalF = state.fields[TOTAL_FIELD];
    var totalText = !totalF || totalF.unable ? '无法完成' : ((totalF.value === '' || totalF.value == null) ? '—' : String(totalF.value) + ' 分');
    return '<div class="mmse-total-card"><h3>VFT 人工总分</h3><div class="vft-total-list">' +
      '<div><span>人工总分（按原表记录）</span><strong id="vft-side-total">' + escapeHtml(totalText) + '</strong></div></div>' +
      '<p class="hint" id="vft-word-stats"></p>' +
      '<p class="hint mmse-cutoff-hint">参考节点（-1.0SD，异常值 ≤ 节点）：初中 12 · 高中 13 · 大学 14。</p></div>';
  }

  function historyInlineHtml() {
    if (!state.history || !state.history.length) return '';
    var rows = state.history.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td>' + (h.status === 'RETURNED' ? '已退回' : (h.status === 'APPROVED' ? '已通过' : '待复核')) + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td></tr>';
    }).join('');
    return '<div class="mmse-history-inline"><h3>提交历史与退回原因</h3>' +
      '<div class="table-wrap"><table class="vft-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var links = '<a href="#vft-fluency">词语流畅性（' + D.SCALE.category + '） <span id="vft-voice-link-count" class="code"></span></a>' +
      (!PATIENT ? '<a href="#vft-total">VFT 人工总分 <span id="vft-total-link-count" class="code"></span></a>' : '');
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + (PATIENT ? 1 : requiredFields().length) +
      '" aria-valuenow="0" aria-label="VFT 填写进度"><span class="progress-fill"></span></div>' +
      totalListHtml() +
      '<nav class="section-links" aria-label="表单章节">' + links + '</nav>' +
      preview + historyInlineHtml() +
      '</aside>';
  }

  // ---------- 渲染 ----------
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 VFT 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 VFT 记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API
      ? (PATIENT ? '/patients' : '/scales')
      : (PATIENT ? PATIENT_PORTAL_URL : WORKBENCH_URL);
    var backLabel = PATIENT ? '返回我的评估' : '返回医生工作台';
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>' + backLabel + '</a>' +
      (!PATIENT && !API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-vft-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-vft-01 与 PATCH /api/scale-records/rec-vft-01/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('词语流畅性测试（VFT）', PATIENT
      ? 'VFT · ' + D.SCALE.category + '类别流畅性 · 1 分钟计时器与语音录入'
      : 'VFT · 患者原录音与语音转写 · 人工总分（INTEGER 0–' + D.TOTAL_MAX + '）', statusBadgeHtml());
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += profileHtml();
    if (state.status === 'RETURNED') {
      html += '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title">' +
        '<div class="row between"><div><h2 id="returned-title">已退回</h2>' +
        '<p class="hint">' + (state.editing
          ? '按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。'
          : '请核对退回原因后点击「继续修改」。') + '</p></div>' +
        (state.editing ? '' : '<button type="button" class="button primary" data-action="continue-edit">继续修改</button>') +
        '</div>' +
        '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p></section>';
    }
    if (state.status === 'APPROVED') {
      html += '<p class="notice ok" id="approved-notice">记录已通过复核，当前为只读状态，不能修改或重新提交。</p>';
    }
    if (PATIENT && state.status === 'DRAFT') {
      html += '<section class="panel stack"><p class="vft-patient-tip">本测验为词语流畅性（' + D.SCALE.category + '）：请使用 1 分钟计时器与语音录入作答。点击「语音输入」开始录音并自动计时 1 分钟，请在计时内尽可能多地说出' + D.SCALE.category + '的名称；停止录音则计时暂停，重新录音会重置为 01:00。若无法完成，请由医生在评分端记为「无法完成」。</p></section>';
    }
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }
  function finalHintText() {
    var resubmit = state.status === 'RETURNED';
    if (PATIENT) {
      if (!patientHasVoice()) {
        return '尚未完成语音录入：点击「语音输入」开始录音并自动计时 1 分钟，完成后才能' + (resubmit ? '重新提交' : '提交给医生') + '。';
      }
      return '已记录患者语音（1 分钟），确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。';
    }
    var missing = requiredFields().length - filledCount();
    if (missing > 0) {
      return '还有 ' + missing + ' 项未完成：请填写 VFT 人工总分（0–' + D.TOTAL_MAX + ' 非负整数），或选择「无法完成」后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return 'VFT 人工总分已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function updateDerived() {
    if (!account().visible) return;
    var percent, doneUnits, totalUnits;
    if (PATIENT) {
      var hasVoice = patientHasVoice();
      doneUnits = hasVoice ? 1 : 0;
      totalUnits = 1;
      percent = hasVoice ? 100 : 0;
      setText('#score-count', '语音录入：' + (hasVoice ? '已完成（1 分钟' + D.SCALE.category + '名称录音）' : '未完成'));
      setText('#vft-fluency-count', hasVoice ? '已录入语音' : '待语音录入');
      setText('#vft-voice-link-count', hasVoice ? '已录音' : '未录音');
      updateTimerDom();
      var phint = app.querySelector('#vft-form-hint');
      if (phint) phint.textContent = finalHintText();
    } else {
      totalUnits = requiredFields().length;
      doneUnits = filledCount();
      percent = Math.round(doneUnits * 100 / totalUnits);
      setText('#score-count', '已填写 ' + doneUnits + ' / ' + totalUnits + ' 项 · VFT 人工总分');
      var rec = readPatientVoice('full');
      var refText = '尚未收到患者录音转写（见上方「患者原录音」）；人工总分按原表记录，不自动合计';
      if (rec && rec.transcript) {
        var words = D.parseWords(rec.transcript);
        var uniq = {};
        words.forEach(function (w) { uniq[w] = true; });
        refText = '录音转写参考：共 ' + words.length + ' 词（去重 ' + Object.keys(uniq).length + ' 词）；人工总分按原表记录，不自动合计（重复词与类别边缘项由评定者核定 MAT-T010-02）';
      }
      setText('#vft-voice-link-count', rec ? '已收到患者录音' : '待患者录音');
      var helper = app.querySelector('#vft-total-helper');
      if (helper) helper.textContent = refText;
      var wordStatsEl = app.querySelector('#vft-word-stats');
      if (wordStatsEl) wordStatsEl.textContent = rec && rec.transcript ? '已收到患者录音转写（' + D.parseWords(rec.transcript).length + ' 词）' : '尚未收到患者录音转写';
      var totalF = state.fields[TOTAL_FIELD];
      var totalText = !totalF || totalF.unable ? '无法完成' : ((totalF.value === '' || totalF.value == null) ? '—' : String(totalF.value) + ' 分');
      setText('#vft-side-total', totalText);
      setText('#vft-total-link-count', totalText);
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : localPayload(), null, 2);
    }
    setText('#score-percent', percent + '%');
    var bar = app.querySelector('#score-progress');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(doneUnits));
      bar.style.setProperty('--portion', String(totalUnits ? doneUnits / totalUnits : 0));
    }
    var caption = app.querySelector('#save-caption');
    if (caption) {
      var text, mark = '';
      if (state.status === 'PENDING_REVIEW') { text = '已提交待' + (PATIENT ? '医生评分' : '复核'); mark = 'saved'; }
      else if (state.status === 'APPROVED') { text = '已通过复核（只读）'; mark = 'saved'; }
      else if (state.status === 'RETURNED') { text = state.dirty ? '已退回 · 有未保存的修改' : '已退回'; }
      else if (state.dirty) { text = '有未保存的修改'; }
      else if (state.revision > 0) { text = PATIENT ? '已暂存' : '草稿已暂存'; mark = 'saved'; }
      else { text = PATIENT ? '尚未保存' : '草稿（尚未保存）'; }
      caption.textContent = text;
      caption.dataset.state = mark;
    }
  }

  // ---------- 统一接口载荷 ----------
  function apiToDisplay(id, value) {
    if (value == null) return '';
    if (Array.isArray(value)) return D.wordsText(value);
    return String(value);
  }
  function displayToApi(id, value) {
    if (D.fieldType(id) === 'INTEGER') return Number(value);
    return D.parseWords(value);
  }
  function entryFor(id, f) {
    if (!f) return null;
    if (f.unable) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null };
    if (D.fieldType(id) === 'TEXTS') {
      if (f.emptyList) return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: [] };
      if (f.value !== '' && f.value != null) {
        return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: displayToApi(id, f.value) };
      }
      return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
    }
    if (f.value !== '' && f.value != null) {
      return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: displayToApi(id, f.value) };
    }
    return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
  }
  function apiEntriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      var cur = entryFor(id, state.fields[id]);
      var old = entryFor(id, state.savedFields ? state.savedFields[id] : null);
      if (!apiEntriesEqual(cur, old)) changes.push(cur);
    });
    return changes;
  }
  function apiPreviewPayload() {
    return { expectedRevision: state.revision, changes: buildApiChanges() };
  }
  function localPayload() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (PATIENT) return;
      var entry = entryFor(id, state.fields[id]);
      if (!entry || entry.answerState === 'UNANSWERED') return;
      changes.push(entry);
    });
    return { expectedRevision: state.revision, changes: changes };
  }
  function applyApiEffective(actions) {
    apiAccount.actions = actions || [];
    apiAccount.canAssess = apiAccount.actions.indexOf('ASSESS') >= 0;
    apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0;
  }
  function applyApiEditable(ids) {
    apiEditable = {};
    (ids || []).forEach(function (id) { apiEditable[id] = true; });
  }
  function applyApiDetail(detail) {
    state.status = detail.status || 'DRAFT';
    state.revision = typeof detail.revision === 'number' ? detail.revision : 0;
    state.editing = state.status === 'DRAFT' || state.status === 'RETURNED';
    var returnReview = detail.returnReview || {};
    state.returnReason = returnReview.reason || '';
    state.returnReviewer = returnReview.reviewedBy || '';
    if (detail.scaleVersion) apiScaleVersion = String(detail.scaleVersion);
    if (detail.ruleVersion) apiRuleVersion = String(detail.ruleVersion);
    applyApiEffective(detail.effectiveActions);
    applyApiEditable(detail.editableFieldIds);
    var fields = blankFields();
    (detail.answers || []).concat(detail.scores || []).forEach(function (entry) {
      if (!entry || !fields[entry.fieldId]) return;
      var f = fields[entry.fieldId];
      if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; f.emptyList = false; }
      else if (entry.answerState === 'ANSWERED' && entry.value != null) {
        if (Array.isArray(entry.value)) {
          if (entry.value.length) { f.value = apiToDisplay(entry.fieldId, entry.value); f.emptyList = false; }
          else { f.value = ''; f.emptyList = true; }
        } else {
          f.value = apiToDisplay(entry.fieldId, entry.value);
          f.emptyList = false;
        }
        f.unable = false;
      }
    });
    state.fields = fields;
    state.savedFields = clone(fields);
    state.dirty = false;
    state.invalid = [];
  }
  function apiFail(error) {
    state.feedback = { type: 'error', text: '请求失败：' + API.errorText(error) };
  }
  function apiAcceptDraft(result, savedFields) {
    state.revision = result.revision;
    state.status = result.status || state.status;
    state.savedFields = savedFields;
    if (result.editableFieldIds) applyApiEditable(result.editableFieldIds);
    state.dirty = buildApiChanges().length > 0;
  }
  function apiSave() {
    if (apiWriting) return;
    var request = { expectedRevision: state.revision, changes: buildApiChanges() };
    if (!request.changes.length) {
      state.feedback = { type: 'info', text: '没有需要保存的修改。' };
      render();
      return;
    }
    var savedFields = clone(state.fields);
    apiWriting = true;
    API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) {
      apiAcceptDraft(result, savedFields);
      state.lastResponse = 'PATCH /api/scale-records/' + API.recordId + '/answers\n\nREQUEST\n' + JSON.stringify(request, null, 2) +
        '\n\nRESPONSE 200\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '草稿已保存：revision → ' + state.revision + '。' };
      state.invalid = [];
    }).catch(apiFail).finally(function () {
      apiWriting = false;
      render();
    });
  }
  function apiSubmit() {
    if (apiWriting) return;
    var changes = buildApiChanges();
    var request = { expectedRevision: state.revision, changes: changes };
    var savedFields = clone(state.fields);
    apiWriting = true;
    apiSubmitting = true;
    render();
    var chain = Promise.resolve();
    if (changes.length) {
      chain = API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) {
        apiAcceptDraft(result, savedFields);
      });
    }
    chain.then(function () {
      return API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions', { expectedRevision: state.revision });
    }).then(function (result) {
      state.status = result.status || 'PENDING_REVIEW';
      state.submissionId = result.submissionId;
      state.revision = result.revision;
      state.editing = false;
      state.dirty = false;
      state.invalid = [];
      state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '已提交待复核：submissionId=' + result.submissionId + '，状态 PENDING_REVIEW，revision=' + state.revision + '。' };
      state.returnLink = { url: PATIENT ? '/patients' : '/scales', label: PATIENT ? '返回患者端' : '返回量表记录' };
    }).catch(apiFail).finally(function () {
      apiWriting = false;
      apiSubmitting = false;
      render();
    });
  }
  function loadApiRecord() {
    if (!API) return;
    apiLoading = true;
    apiError = '';
    var base = '/scale-records/' + encodeURIComponent(API.recordId);
    var patientReq = API.patientId
      ? API.get('/patients/' + encodeURIComponent(API.patientId)).catch(function () { return null; })
      : Promise.resolve(null);
    var meReq = API.get('/auth/me').catch(function () { return null; });
    var configReq = API.get(base + '/configuration').catch(function () { return null; });
    Promise.all([API.get(base), meReq, patientReq, configReq]).then(function (results) {
      var detail = results[0] || {};
      var me = results[1];
      var patient = results[2];
      if (me && me.displayName) apiAccount.label = me.displayName;
      apiDateLabel = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiPatientLabel = patient
        ? ((patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : ''))
        : (API.patientId ? '患者 ' + API.patientId : '—');
      applyApiDetail(detail);
      apiLoading = false;
      render();
    }).catch(function (error) {
      apiLoading = false;
      apiError = API.errorText(error);
      render();
    });
  }

  // ---------- 校验与保存 ----------
  function missingFields() {
    if (PATIENT) return patientHasVoice() ? [] : ['voice'];
    return requiredFields().filter(function (id) { return !isFilled(id); });
  }
  function showValidationIssues(missing) {
    state.invalid = missing.slice();
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    var items = PATIENT
      ? '<li><a href="#vft-voice-block">患者语音（1 分钟' + D.SCALE.category + '名称语音录入）</a></li>'
      : missing.map(function (id) {
        return '<li><a href="#vft-total">VFT 人工总分（0–' + D.TOTAL_MAX + ' 非负整数，或选择「无法完成」）</a> <span class="code">' + escapeHtml(id) + ' · occurrenceKey default</span></li>';
      }).join('');
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="vft-error-list">' + items + '</ul>' +
      '<p class="hint" style="color:inherit">' + (PATIENT
        ? '请先点击「语音输入」开始录音并自动计时 1 分钟（语音转文字为 STT 接口预留，当前为示例转写）。'
        : '未填与「无法完成」分开记录；未填不能自动记为错误或 0 分。') + '</p>';
    box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function auditHistoryPush(status) {
    var hist = (state.history || []).slice();
    for (var i = hist.length - 1; i >= 0; i--) {
      if (hist[i].submissionId === state.submissionId) {
        hist[i].status = status;
        hist[i].revision = state.revision;
        state.history = hist;
        return;
      }
    }
    hist.push({ submissionId: state.submissionId || '—', revision: state.revision, status: status, reason: '', reviewedBy: '' });
    state.history = hist;
  }
  // 患者端录音进行中点击暂存／提交：先停止录音（触发转写落盘）；真实录音需等待异步完成
  function settleRunningRecording() {
    if (!PATIENT || !recordings.full) return true;
    stopRecording('full');
    if (recordings.full) {
      state.feedback = { type: 'info', text: '正在结束录音，请稍候再操作。' };
      render();
      return false;
    }
    return true;
  }
  function saveDraft() {
    if (!canEdit()) return;
    if (!settleRunningRecording()) return;
    if (API) { apiSave(); return; }
    if (!state.dirty) {
      state.feedback = { type: 'info', text: '没有需要保存的修改。' };
      render();
      return;
    }
    state.revision += 1;
    state.dirty = false;
    state.invalid = [];
    state.feedback = { type: 'info', text: '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
    state.lastResponse = '';
    persistDraft();
    render();
  }
  function submitForm() {
    if (!canSubmit()) return;
    if (!settleRunningRecording()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    if (missing.length) {
      state.feedback = { type: 'error', text: '提交被拦截：' + (PATIENT
        ? '尚未完成语音录入，请先点击「语音输入」录音（自动计时 1 分钟）。'
        : '还有 ' + missing.length + ' 项未完成，请先补全（未填不能自动记为 0 分或错误）。') };
      showValidationIssues(missing);
      return;
    }
    state.invalid = [];
    var resubmit = state.status === 'RETURNED';
    state.revision += 1;
    state.dirty = false;
    var nextSeq = (state.history || []).length + 1;
    state.submissionId = 'sub-' + pad(nextSeq);
    state.status = 'PENDING_REVIEW';
    if (resubmit) {
      var hist = (state.history || []).slice();
      hist.push({ submissionId: state.submissionId, revision: state.revision, status: 'PENDING_REVIEW', reason: '', reviewedBy: '' });
      state.history = hist;
    } else {
      state.history = [{ submissionId: state.submissionId, revision: state.revision, status: 'PENDING_REVIEW', reason: '', reviewedBy: '' }];
    }
    state.returnReason = '';
    state.returnReviewer = '';
    state.feedback = {
      type: 'ok',
      text: (resubmit ? '已重新提交（模拟）：' : '已提交（模拟）：') + state.submissionId + '，状态 待复核，revision=' + state.revision + '。' +
        (PATIENT ? '等待医生评分与复核。' : '复核页可读取本次提交的快照并进行通过或退回。')
    };
    state.lastResponse = 'POST /api/scale-records/rec-vft-01/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-vft-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
    state.returnLink = PATIENT
      ? { url: PATIENT_PORTAL_URL, label: '返回患者端 · 我的评估' }
      : { url: WORKBENCH_URL, label: '返回医生工作台 · 量表记录' };
    persistDraft();
    writeShared({
      status: state.status, revision: state.revision, submissionId: state.submissionId,
      fields: sharedFieldsSnapshot(), history: state.history,
      returnReason: '', returnReviewer: ''
    });
    render();
  }

  // ---------- 患者端录音 + 语音转文字（STT 接口预留；对齐 MoCA 六、词语流畅性） ----------
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }
  function readPatientVoiceMap() {
    try {
      var raw = localStorage.getItem(VOICE_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data === 'object' ? data : {};
    } catch (e) { return {}; }
  }
  function writePatientVoiceMap(map) {
    try { localStorage.setItem(VOICE_KEY, JSON.stringify(map)); return true; } catch (e) { return false; }
  }
  function readPatientVoice(key) {
    var map = readPatientVoiceMap();
    return map[key] || null;
  }
  function persistPatientVoice(key) {
    if (!PATIENT) return;
    var v = voices[key];
    if (!v) return;
    var map = readPatientVoiceMap();
    var record = { name: v.name, source: v.source, transcript: v.transcript || '', dataUrl: v.dataUrl || '', savedAt: '2026-12-16 11:05' };
    map[key] = record;
    if (!writePatientVoiceMap(map)) {
      record.dataUrl = '';
      map[key] = record;
      writePatientVoiceMap(map);
    }
  }
  function removePatientVoice(key) {
    var map = readPatientVoiceMap();
    if (map[key]) { delete map[key]; writePatientVoiceMap(map); }
  }
  function restorePatientVoices() {
    var map = readPatientVoiceMap();
    Object.keys(map).forEach(function (key) {
      var rec = map[key];
      if (!rec || !rec.name) return;
      voices[key] = {
        url: rec.dataUrl || '', name: rec.name, source: rec.source || '录音',
        transcript: rec.transcript || '', dataUrl: rec.dataUrl || ''
      };
    });
  }
  function clearVoice(key) {
    var rec = recordings[key];
    if (rec) {
      delete recordings[key];
      if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
        try { rec.mediaRecorder.onstop = null; rec.mediaRecorder.stop(); } catch (e) { /* ignore */ }
      }
      stopStream(rec.stream);
    }
    if (voices[key]) {
      try { if (voices[key].url && voices[key].url.indexOf('data:') !== 0) URL.revokeObjectURL(voices[key].url); } catch (e) { /* ignore */ }
      delete voices[key];
    }
    removePatientVoice(key);
  }
  function finishVoice(key, fallbackText) {
    var rec = recordings[key];
    delete recordings[key];
    var blob = rec && rec.blob ? rec.blob : null;
    var url = '';
    if (blob) { try { url = URL.createObjectURL(blob); } catch (e) { url = ''; } }
    if (voices[key]) { try { if (voices[key].url && voices[key].url.indexOf('data:') !== 0) URL.revokeObjectURL(voices[key].url); } catch (e) { /* ignore */ } }
    voices[key] = {
      url: url,
      name: 'vft-voice-full.webm',
      source: blob ? '录音' : '模拟录音',
      transcript: '',
      dataUrl: ''
    };
    var savedVoice = voices[key];
    if (blob) {
      try {
        var reader = new FileReader();
        reader.onload = function () {
          if (voices[key] !== savedVoice) return;
          savedVoice.dataUrl = typeof reader.result === 'string' ? reader.result : '';
          persistPatientVoice(key);
        };
        reader.onerror = function () { persistPatientVoice(key); };
        reader.readAsDataURL(blob);
      } catch (e) { persistPatientVoice(key); }
    } else {
      persistPatientVoice(key);
    }
    D.SPEECH.stt(blob, 'full', function (err, text) {
      var voice = voices[key];
      if (!voice) return;
      voice.transcript = text || '';
      persistPatientVoice(key);
      state.dirty = true;
      state.feedback = {
        type: 'info',
        text: (fallbackText ? fallbackText + ' ' : '') +
          '语音转文字（STT 接口预留，当前为示例转写）：已记录「' + D.SCALE.category + '名称语音录入（1 分钟）」，可继续修改；' +
          (blob ? '录音 ' + voice.name + ' 已保存。' : '未获得有效录音，已按模拟录音处理。')
      };
      if (blob && window.COMPLEX_ATTACHMENT) {
        window.COMPLEX_ATTACHMENT.attachVoice(blob, voice.name, function (fb) { state.feedback = fb; }, render);
      }
      render();
    });
  }
  function stopRecording(key) {
    var rec = recordings[key];
    if (!rec) return;
    if (key === 'full') stopTimer();
    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      try { rec.mediaRecorder.stop(); return; } catch (e) { /* fallthrough */ }
    }
    stopStream(rec.stream);
    finishVoice(key);
  }
  function toggleVoice() {
    if (!PATIENT || !patientRecordingEditable()) return;
    if (recordings.full) { stopRecording('full'); return; }
    startTimerForRecording();
    recordings.full = { stream: null, mediaRecorder: null, chunks: [], blob: null, pending: true };
    render();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      finishVoice('full', '当前环境不支持麦克风录音。');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!recordings.full) { stopStream(stream); return; }
      var chunks = [];
      var recorder;
      try { recorder = new MediaRecorder(stream); } catch (e) {
        stopStream(stream);
        finishVoice('full', '浏览器无法启动录音。');
        return;
      }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stopStream(stream);
        var blob = null;
        try { blob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null; } catch (e) { blob = null; }
        if (recordings.full) recordings.full.blob = blob;
        finishVoice('full');
      };
      recordings.full = { stream: stream, mediaRecorder: recorder, chunks: chunks, blob: null };
      try { recorder.start(); render(); } catch (e) {
        stopStream(stream);
        finishVoice('full', '浏览器无法启动录音。');
      }
    }).catch(function () {
      if (!recordings.full) return;
      finishVoice('full', '未获得麦克风权限或设备不可用，请检查浏览器权限；您也可以点击「语音输入」重试。');
    });
  }

  // ---------- 交互 ----------
  function switchAccount(key) {
    if (PATIENT || state.account === key) return;
    if (state.account === 'zhang' && state.dirty) persistDraft();
    state = freshState(key);
    if (key === 'zhang') {
      var restored = restoreDraft();
      if (restored) state = restored;
      applySharedRecord();
    }
    render();
  }
  function resetDemo() {
    if (PATIENT) {
      stopTimer();
      clearVoice('full');
      timer.remaining = DURATION_SEC;
      timer.running = false;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(VOICE_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (!canEdit()) return;
    if (el.dataset.unableField) {
      var id = el.dataset.unableField;
      if (API && !apiEditable[id]) return;
      var f = state.fields[id];
      if (!f) return;
      f.unable = el.checked;
      if (el.checked) { f.value = ''; f.emptyList = false; }
      state.dirty = true;
      removeInvalid(id);
      render();
    }
  });

  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (!canEdit()) return;
    if (el.dataset.totalScore) {
      if (API && !apiEditable[TOTAL_FIELD]) return;
      var v = el.value.trim();
      if (v !== '' && !/^\d+$/.test(v)) return;
      if (v !== '' && Number(v) > D.TOTAL_MAX) { v = String(D.TOTAL_MAX); el.value = v; }
      state.fields[TOTAL_FIELD].value = v;
      state.dirty = true;
      removeInvalid(TOTAL_FIELD);
      updateDerived();
      return;
    }
  });

  app.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'voice') { toggleVoice(); return; }
    if (action === 'voice-clear') {
      clearVoice('full');
      state.feedback = { type: 'info', text: '已清除录音与语音转文字记录。' };
      render();
      return;
    }
    if (action === 'sync-patient-voice') {
      var rec = readPatientVoice('full');
      state.feedback = { type: 'info', text: rec ? '已重新读取患者端录音与转写（' + rec.name + '）。' : '尚未收到患者端录音：请先在患者端完成语音输入并提交。' };
      render();
      return;
    }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'vft-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
