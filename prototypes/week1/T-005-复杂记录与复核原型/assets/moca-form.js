/* MoCA-B（H15 蒙特利尔认知评估基础量表中文版）表单脚本（FE2）。
   两个版本共用本脚本与样式：
   - body[data-variant="patient"]：患者端，仅采集受试者作答（实际回答/命名/定向/计算/流畅性/视知觉等），支持麦克风录音与语音转文字；
   - body[data-variant="scored"]：评分端（scored），按 H15 原表逐项记录原答、专业观察、判定与人工评分；
     患者端录音与转写同步显示为「患者原录音」。
   字段、选项与规则版本取自 resources/scales/moca-b-v1.json（MOCA-B v1 / ad-course-moca-b-v1）；
   指导语与评分口径取自 SRC-04 p10–12「H15」。URL 带 recordId 时启用 T-012 统一接口，否则为本地演示。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.MOCA;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? 'moca-patient-final-record-v1' : 'moca-t005-scored-record-v1';
  var SHARED_KEY = 'moca-t005-shared-record-v1';
  var VOICE_KEY = 'moca-t005-patient-voice-v1';
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var API = window.MOCA_API && window.MOCA_API.enabled ? window.MOCA_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';
  var apiOccurrenceById = {};

  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var PATIENT_PORTAL_BASE = REPO_PROTOTYPE + 'patient.html';
  var PATIENT_PORTAL_URL = PATIENT_PORTAL_BASE + '#assessments';
  function workbenchUrl(screen) { return WORKBENCH_BASE + '&screen=' + screen; }
  var WORKBENCH_URL = workbenchUrl('evaluations');
  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  var ACCOUNTS = {
    zhang: { key: 'zhang', label: '录入员 01', role: '医务人员 · 示例一院', canAssess: true, canSubmit: true, visible: true },
    staff_mmse: { key: 'staff_mmse', label: '录入员 02', role: '医务人员 · 示例一院', canAssess: false, canSubmit: false, visible: true },
    li: { key: 'li', label: '家属 01', role: '患者家属 · 示例一院', canAssess: false, canSubmit: false, visible: false }
  };
  var PATIENT_ACCOUNT = { key: 'patient', label: '患者自填（示例患者甲 · P-001）', role: '患者 · 示例一院', canAssess: true, canSubmit: true, visible: true };

  // ---------- 状态与字段 ----------
  function blankFields() {
    var fields = {};
    D.FIELDS.forEach(function (def) {
      var isChoices = def.type === 'CHOICES';
      fields[def.id] = { value: isChoices ? [] : '', unable: false };
    });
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
  function isMulti(id) { return D.fieldType(id) === 'CHOICES'; }
  // ---------- T-028 显示条件（when）：控制项为 resources/scales/moca-b-v1.json 追加的布尔字段 ----------
  function whenOf(id) { return D.whenOf ? D.whenOf(id) : null; }
  function controlIdOf(id) { var w = whenOf(id); return w ? w.fieldId : null; }
  // 仅在真实接口模式（recordId）按配置 when 显隐；本地演示保持全量展示
  function fieldApplicable(id) {
    if (!API) return true;
    var w = whenOf(id);
    if (!w) return true;
    if (!fieldApplicable(w.fieldId)) return false;
    var f = state.fields[w.fieldId];
    if (!f || f.unable) return false;
    if (w.value !== undefined) {
      if (typeof w.value === 'boolean') return f.value === w.value;
      return String(f.value) === String(w.value);
    }
    if (Array.isArray(w.values)) return w.values.map(String).indexOf(String(f.value)) >= 0;
    return false;
  }
  function fieldOf(id) { return state.fields[id] || { value: '', unable: false }; }
  function valueOf(id) {
    var f = state.fields[id];
    if (!f) return '';
    return f.value == null ? '' : f.value;
  }
  function fieldFilled(id) {
    var f = state.fields[id];
    if (!f) return false;
    if (f.unable) return true;
    if (Array.isArray(f.value)) return f.value.length > 0;
    return f.value !== '' && f.value != null;
  }
  function valueText(id) {
    var v = valueOf(id);
    if (Array.isArray(v)) return v.join('、');
    return String(v);
  }

  function persistDraft() {
    if (API) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: state.fields, history: state.history || [],
        returnReason: state.returnReason || '', returnReviewer: state.returnReviewer || ''
      }));
    } catch (e) { /* ignore */ }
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
    if (API) return null;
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
      var hasValue = !f.unable && (Array.isArray(f.value) ? f.value.length > 0 : (f.value !== '' && f.value != null));
      if (!f.unable && !hasValue) return;
      out[id] = { value: hasValue ? f.value : (Array.isArray(f.value) ? [] : ''), unable: !!f.unable };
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
        state.fields[id].value = src.value == null ? (isMulti(id) ? [] : '') : src.value;
        state.fields[id].unable = !!src.unable;
      });
    }
    state.dirty = false;
    state.editing = state.status !== 'RETURNED';
    return true;
  }

  var state = freshState(API ? 'api' : (PATIENT ? 'patient' : 'zhang'));
  if (!API) {
    var restoredDraft = restoreDraft();
    if (restoredDraft) state = restoredDraft;
    applySharedRecord();
  }
  var recordings = {};
  var voices = {};
  if (PATIENT) restorePatientVoices();
  var trailEdges = D.readTrailEdges();
  var trailPending = null;
  var TRIAL_KEY = 'moca-t005-trial-played-v1';
  var CHOICE_KEY = 'moca-t005-choice-selections-v1';
  var trialPlayed = readTrialPlayed();
  var choiceSelections = readChoiceSelections();
  var fluencyTimer = { remaining: 60, interval: null, running: false };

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
  function requiredFields() {
    var list = PATIENT ? D.PATIENT_REQUIRED_FIELDS : D.SCORED_REQUIRED_FIELDS;
    if (API) list = list.filter(fieldApplicable);
    return list;
  }
  function filledCount() { return requiredFields().filter(fieldFilled).length; }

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
      accountName = API ? (acc.label || '当前账号') : '示例患者甲';
      accountRole = API ? (acc.role || '当前登录账号') : '患者 · P-001 · 示例一院';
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
      '<div class="account">' + (PATIENT && !API ? '<span class="account-avatar" aria-hidden="true">甲</span>' : '') +
      '<div><span class="account-name">' + escapeHtml(accountName) + '</span>' +
      '<span class="account-role">' + escapeHtml(accountRole) + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + logoutText + '</a></div>';
  }
  function statusBadgeHtml() {
    var map = { DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'], RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过'] };
    var entry = map[state.status] || ['', state.status];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }
  function profileHtml() {
    var acc = account();
    var filler = API ? (acc.label || '当前账号') : (PATIENT ? '患者自填（示例患者甲 · P-001）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API ? (apiPatientLabel || '—') : '示例患者甲 · P-001';
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-16';
    var recordLabel = API ? API.recordId : 'rec-moca-01';
    var versionLabel = API ? ('MoCA-B v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—')) : 'MoCA-B v1 · 规则版本 ad-course-moca-b-v1';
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
        ? '患者端：采集受试者实际作答（即刻回忆、命名、定向、抽象、流畅性、计算、延迟回忆、视知觉），不显示评定者标记、评分与专业观察。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端可按 H15 原表记录原答、专业观察、正确/错误判定与人工评分，显示患者原录音与转写，暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') return '有效操作 READ（缺少 ASSESS）：MoCA-B 字段只读，editableFieldIds 为空；绕过前端写入返回 403 FORBIDDEN。';
    return '未获 rec-moca-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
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

  // ---------- 语音录制 + 语音转文字（患者端录音，同步给评分端） ----------
  var MIC_SVG = '<svg class="moca-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>';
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
  function persistPatientVoice(fieldId) {
    var v = voices[fieldId];
    if (!v) return;
    var map = readPatientVoiceMap();
    var record = { name: v.name, source: v.source, transcript: v.transcript || '', dataUrl: v.dataUrl || '', savedAt: '2026-12-16 11:05' };
    map[fieldId] = record;
    if (!writePatientVoiceMap(map)) {
      record.dataUrl = '';
      map[fieldId] = record;
      writePatientVoiceMap(map);
    }
  }
  function removePatientVoice(fieldId) {
    var map = readPatientVoiceMap();
    if (map[fieldId]) { delete map[fieldId]; writePatientVoiceMap(map); }
  }
  function restorePatientVoices() {
    var map = readPatientVoiceMap();
    Object.keys(map).forEach(function (fieldId) {
      var rec = map[fieldId];
      if (!rec || !rec.name) return;
      voices[fieldId] = { url: rec.dataUrl || '', name: rec.name, source: rec.source || '录音', transcript: rec.transcript || '', dataUrl: rec.dataUrl || '' };
    });
  }
  function readPatientVoice(fieldId) { return readPatientVoiceMap()[fieldId] || null; }
  function clearVoice(fieldId) {
    var rec = recordings[fieldId];
    if (rec) {
      delete recordings[fieldId];
      if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
        try { rec.mediaRecorder.onstop = null; rec.mediaRecorder.stop(); } catch (e) { /* ignore */ }
      }
      stopStream(rec.stream);
    }
    if (voices[fieldId]) {
      try { if (voices[fieldId].url && voices[fieldId].url.indexOf('data:') !== 0) URL.revokeObjectURL(voices[fieldId].url); } catch (e) { /* ignore */ }
      delete voices[fieldId];
    }
    if (PATIENT) removePatientVoice(fieldId);
  }
  function voiceBtnHtml(fieldId) {
    var recording = !!recordings[fieldId];
    var hasVoice = !!voices[fieldId];
    var f = state.fields[fieldId];
    var editable = f ? (canEditField(fieldId) && !f.unable) : canEdit();
    var label = recording ? '停止录音' : (hasVoice ? '重新录音' : '语音输入');
    return '<button type="button" class="button moca-voice-btn' + (recording ? ' is-recording' : '') +
      '" data-action="voice" data-field="' + fieldId + '"' + (editable ? '' : ' disabled') +
      ' aria-pressed="' + (recording ? 'true' : 'false') + '">' + MIC_SVG + label + '</button>';
  }
  function voicePanelHtml(fieldId) {
    var recording = !!recordings[fieldId];
    var voice = voices[fieldId];
    if (!recording && !voice) return '';
    if (recording) {
      return '<div class="moca-voice-info is-recording" role="status"><span class="moca-rec-dot" aria-hidden="true"></span>' +
        '正在录音… 请说出您的回答，完成后点击「停止录音」。</div>';
    }
    var statusText = voice.source === '模拟录音' ? '录音完成（模拟录音）' : '录音已保存';
    return '<div class="moca-voice-info">' +
      '<div class="row between"><span class="moca-badge ok">' + statusText + '</span><span class="hint">' + escapeHtml(voice.name) + '</span></div>' +
      (voice.url ? '<audio class="moca-voice-audio" controls preload="none" src="' + escapeHtml(voice.url) + '"></audio>' : '') +
      '<div class="moca-stt"><span class="moca-answer-kind">语音转文字（STT 接口预留，当前为示例转写）</span>' +
      '<p class="moca-stt-text">' + escapeHtml(voice.transcript || '正在识别…') + '</p></div>' +
      '<div class="row between"><span class="hint">转写已填入上方回答，可继续修改；再次点击「重新录音」可替换。</span>' +
      (canEdit() ? '<button type="button" class="link" data-action="voice-clear" data-field="' + fieldId + '">清除录音</button>' : '') + '</div>' +
      '</div>';
  }
  function finishVoice(fieldId, fallbackText) {
    var rec = recordings[fieldId];
    delete recordings[fieldId];
    var blob = rec && rec.blob ? rec.blob : null;
    var url = '';
    if (blob) { try { url = URL.createObjectURL(blob); } catch (e) { url = ''; } }
    if (voices[fieldId]) { try { if (voices[fieldId].url) URL.revokeObjectURL(voices[fieldId].url); } catch (e) { /* ignore */ } }
    voices[fieldId] = {
      url: url, name: 'moca-voice-' + fieldId.replace(/[^a-z0-9]+/gi, '-') + '.webm',
      source: blob ? '录音' : '模拟录音', transcript: '', dataUrl: ''
    };
    var savedVoice = voices[fieldId];
    if (blob) {
      try {
        var reader = new FileReader();
        reader.onload = function () {
          if (voices[fieldId] !== savedVoice) return;
          savedVoice.dataUrl = typeof reader.result === 'string' ? reader.result : '';
          persistPatientVoice(fieldId);
        };
        reader.onerror = function () { persistPatientVoice(fieldId); };
        reader.readAsDataURL(blob);
      } catch (e) { persistPatientVoice(fieldId); }
    } else {
      persistPatientVoice(fieldId);
    }
    D.SPEECH.stt(blob, fieldId, function (err, text) {
      var voice = voices[fieldId];
      if (!voice) return;
      voice.transcript = text || '';
      persistPatientVoice(fieldId);
      var f = state.fields[fieldId];
      if (text && f && !f.unable) {
        f.value = text;
        state.dirty = true;
        var idx = state.invalid.indexOf(fieldId);
        if (idx >= 0) state.invalid.splice(idx, 1);
      }
      state.feedback = {
        type: 'info',
        text: (fallbackText ? fallbackText + ' ' : '') +
          '语音转文字（STT 接口预留，当前为示例转写）：已记录「' + D.voiceLabel(fieldId) + '」，可继续修改；' +
          (blob ? '录音 ' + voice.name + ' 已保存。' : '未获得有效录音，已按模拟录音处理。')
      };
      if (blob && window.COMPLEX_ATTACHMENT) {
        window.COMPLEX_ATTACHMENT.attachVoice(blob, voice.name, function (fb) { state.feedback = fb; }, render);
      }
      render();
    });
  }
  function stopRecording(fieldId) {
    var rec = recordings[fieldId];
    if (!rec) return;
    if (fieldId === 'moca-section-fluency') stopFluencyTimer();
    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      try { rec.mediaRecorder.stop(); return; } catch (e) { /* fallthrough */ }
    }
    stopStream(rec.stream);
    finishVoice(fieldId);
  }
  function toggleVoice(fieldId) {
    var f = state.fields[fieldId];
    if (f) { if (f.unable || !canEditField(fieldId)) return; }
    else if (!canEdit()) return;
    if (recordings[fieldId]) { stopRecording(fieldId); return; }
    if (fieldId === 'moca-section-fluency') startFluencyTimerForRecording();
    recordings[fieldId] = { stream: null, mediaRecorder: null, chunks: [], blob: null, pending: true };
    render();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      finishVoice(fieldId, '当前环境不支持麦克风录音。');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!recordings[fieldId]) { stopStream(stream); return; }
      var chunks = [];
      var recorder;
      try { recorder = new MediaRecorder(stream); } catch (e) { stopStream(stream); finishVoice(fieldId, '浏览器无法启动录音。'); return; }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stopStream(stream);
        var blob = null;
        try { blob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null; } catch (e) { blob = null; }
        if (recordings[fieldId]) recordings[fieldId].blob = blob;
        finishVoice(fieldId);
      };
      recordings[fieldId] = { stream: stream, mediaRecorder: recorder, chunks: chunks, blob: null };
      try { recorder.start(); render(); } catch (e) { stopStream(stream); finishVoice(fieldId, '浏览器无法启动录音。'); }
    }).catch(function () {
      if (!recordings[fieldId]) return;
      finishVoice(fieldId, '未获得麦克风权限或设备不可用，请检查浏览器权限；您也可以直接键入回答。');
    });
  }
  function patientVoicePanelHtml(fieldId) {
    if (PATIENT) return '';
    var rec = readPatientVoice(fieldId);
    var head = '<div class="row between"><span class="moca-answer-kind">患者原录音</span>' +
      (rec ? '<span class="moca-badge ok">' + (rec.source === '模拟录音' ? '患者录音（模拟）' : '患者原录音已同步') + '</span>'
        : '<span class="moca-badge empty">尚未收到患者录音</span>') +
      '<span class="row" style="gap:8px"><span class="hint">' + escapeHtml(rec ? rec.name : '') + '</span>' +
      '<button type="button" class="link" data-action="sync-patient-voice" data-field="' + fieldId + '">刷新</button></span></div>';
    if (!rec) {
      return '<div class="moca-voice-info moca-patient-voice is-empty" id="moca-patient-voice-' + fieldId + '">' + head +
        '<p class="hint">患者端（moca-form-patient.html）完成语音输入并提交后，这里会显示患者的原录音与录音转文字。</p></div>';
    }
    return '<div class="moca-voice-info moca-patient-voice" id="moca-patient-voice-' + fieldId + '">' + head +
      (rec.dataUrl ? '<audio class="moca-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>'
        : '<p class="hint">未保存音频文件，仅保留转写。</p>') +
      '<div class="moca-stt"><span class="moca-answer-kind">录音转文字（患者端转写）</span>' +
      '<p class="moca-stt-text">' + escapeHtml(rec.transcript || (valueText(fieldId) || '—')) + '</p></div></div>';
  }
  function voiceFillDemo(fieldId) {
    var f = state.fields[fieldId];
    if (!f || f.unable || !canEditField(fieldId)) return;
    D.SPEECH.stt(null, fieldId, function (err, text) {
      if (err || !text) return;
      var existing = (state.fields[fieldId].value || '').trim();
      state.fields[fieldId].value = existing ? existing + '；' + text : text;
      state.dirty = true;
      var idx = state.invalid.indexOf(fieldId);
      if (idx >= 0) state.invalid.splice(idx, 1);
      state.feedback = { type: 'info', text: '语音转写（示例，STT 接口预留）：已填入「' + D.voiceLabel(fieldId) + '」，可继续修改。' };
      render();
    });
  }

  // ---------- 通用字段控件 ----------
  function fieldIdAttr(id) { return 'field-' + id.replace(/[^a-z0-9-]/gi, '-'); }
  function invalidClass(id) { return state.invalid.indexOf(id) >= 0 ? ' moca-row-invalid' : ''; }
  // 控制项切换：已施测/未施测（administered）、已呈现/未呈现（presented）、已给予提示/未给予提示（prompted）
  function controlToggleHtml(controlId) {
    if (!API) return '';
    var def = D.fieldDef(controlId);
    if (!def) return '';
    if (!fieldApplicable(controlId)) {
      return '<p class="moca-hint moca-control-na" data-control-na="' + escapeHtml(controlId) + '">条件不适用：' +
        escapeHtml(def.label || controlId) + '（需先满足上级条件）</p>';
    }
    var f = fieldOf(controlId);
    var editable = canEditField(controlId) && !f.unable;
    var labels = /\.prompted$/.test(controlId) ? ['已给予提示', '未给予提示']
      : (/\.presented$/.test(controlId) ? ['已呈现', '未呈现'] : ['已施测', '未施测']);
    var name = 'ctl-' + controlId.replace(/[^a-z0-9-]/gi, '-');
    var on = f.value === true;
    var off = f.value === false;
    var dis = editable ? '' : ' disabled';
    return '<div class="moca-control-row" data-control-row="' + escapeHtml(controlId) + '">' +
      '<span class="moca-answer-kind">' + escapeHtml(def.label || controlId) + '</span>' +
      '<span class="moca-seg" role="radiogroup" aria-label="' + escapeHtml(def.label || controlId) + '">' +
      '<label><input type="radio" name="' + name + '" value="true" data-control-field="' + escapeHtml(controlId) + '"' + (on ? ' checked' : '') + dis + '><span>' + labels[0] + '</span></label>' +
      '<label><input type="radio" name="' + name + '" value="false" data-control-field="' + escapeHtml(controlId) + '"' + (off ? ' checked' : '') + dis + '><span>' + labels[1] + '</span></label>' +
      '</span></div>';
  }
  function markRowHtml(fieldId, label, extra) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    var name = 'mark-' + fieldId.replace(/[^a-z0-9-]/gi, '-');
    var segs = D.MARK_OPTIONS.map(function (opt, i) {
      return '<label class="' + (i === 0 ? 'is-ok' : 'is-no') + '"><input type="radio" name="' + name + '" value="' + opt +
        '" data-mark="' + fieldId + '"' + (f.value === opt ? ' checked' : '') + dis + '><span>' + (i === 0 ? '✓ 正确' : '✗ 错误') + '</span></label>';
    }).join('');
    return '<div class="moca-word-row' + invalidClass(fieldId) + '" id="row-' + fieldId.replace(/[^a-z0-9-]/gi, '-') + '" data-word-row="' + fieldId + '">' +
      '<span class="moca-word-name">' + escapeHtml(label) + (extra ? '<span class="moca-cat-tag">' + escapeHtml(extra) + '</span>' : '') + '</span>' +
      '<span class="moca-seg" role="group" aria-label="' + escapeHtml(label) + ' 判定">' + segs + '</span></div>';
  }
  function unableLabelHtml(fieldId) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    if (D.fieldDef(fieldId) && D.fieldDef(fieldId).allowUnable === false) return '';
    return '<label class="moca-unable"><input type="checkbox" data-unable-field="' + fieldId + '"' +
      (f.unable ? ' checked' : '') + (canEditField(fieldId) ? '' : ' disabled') + '> 无法完成</label>';
  }
  function inputHtml(fieldId, placeholder, type) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<input id="' + fieldIdAttr(fieldId) + '" type="' + (type || 'text') + '" data-text="' + fieldId + '" maxlength="2000" value="' +
      escapeHtml(f.unable ? '' : valueOf(fieldId)) + '" placeholder="' + escapeHtml(placeholder || '') + '"' + dis + '>';
  }
  function textareaHtml(fieldId, placeholder) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<textarea id="' + fieldIdAttr(fieldId) + '" data-spoken="' + fieldId + '" maxlength="2000" placeholder="' + escapeHtml(placeholder || '') + '"' + dis + '>' +
      escapeHtml(f.unable ? '' : valueOf(fieldId)) + '</textarea>';
  }
  function numberHtml(fieldId, extraClass) {
    if (!fieldApplicable(fieldId)) return '';
    var def = D.fieldDef(fieldId) || {};
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<input class="' + (extraClass || '') + '" id="' + fieldIdAttr(fieldId) + '" type="number" min="' + (def.min != null ? def.min : 0) +
      '" max="' + (def.max != null ? def.max : 1000) + '" step="1" inputmode="numeric" data-number="' + fieldId +
      '" value="' + escapeHtml(f.unable ? '' : valueOf(fieldId)) + '"' + dis + '>';
  }
  function timeHtml(fieldId) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<input id="' + fieldIdAttr(fieldId) + '" type="time" data-text="' + fieldId + '" value="' + escapeHtml(f.unable ? '' : valueOf(fieldId)) + '"' + dis + '>';
  }
  function slotsHtml(fieldId) {
    if (!fieldApplicable(fieldId)) return '';
    var f = fieldOf(fieldId);
    var selected = Array.isArray(f.value) ? f.value : [];
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<div class="moca-slot-toggle" role="group" aria-label="正确方式原编号">' + D.CALCULATION_OPTIONS.map(function (opt) {
      return '<label><input type="checkbox" data-slot="' + fieldId + '" value="' + opt + '"' + (selected.indexOf(opt) >= 0 ? ' checked' : '') + dis + '>' + opt + '</label>';
    }).join('') + '</div>';
  }
  function scoreRowHtml(fieldId, label, max, hint, helper) {
    if (!fieldApplicable(fieldId)) return '';
    return '<div class="moca-score-row">' +
      '<label for="' + fieldIdAttr(fieldId) + '">' + escapeHtml(label) +
      numberHtml(fieldId) + ' / ' + max + '</label>' +
      unableLabelHtml(fieldId) +
      (helper ? '<button type="button" class="link" data-action="fill-from-marks" data-field="' + helper.group + '" data-target="' + fieldId + '">' + escapeHtml(helper.label) + '</button>' : '') +
      (hint ? '<span class="moca-helper">' + escapeHtml(hint) + '</span>' : '') +
      '</div>';
  }
  function textBlockHtml(fieldId, label, placeholder, scoredPanel) {
    if (!fieldApplicable(fieldId)) return '';
    var parts = '<div class="moca-spoken">' +
      '<div class="moca-spoken-label"><span class="moca-answer-kind">' + escapeHtml(label) + '</span></div>';
    if (scoredPanel && D.fieldType(fieldId) === 'TEXTS') parts += patientVoicePanelHtml(fieldId);
    parts += '<div class="moca-answer-line">' + textareaHtml(fieldId, placeholder) + (PATIENT ? voiceBtnHtml(fieldId) : '') + '</div>';
    if (scoredPanel && D.fieldType(fieldId) === 'TEXTS' && hasDemoTranscript(fieldId)) {
      parts += '<div class="row"><button type="button" class="link" data-action="voice-fill" data-field="' + fieldId + '">语音输入（示例转写）</button>' +
        unableLabelHtml(fieldId) + '</div>';
    } else if (!scoredPanel && PATIENT) {
      parts += '<div class="row">' + unableLabelHtml(fieldId) + '</div>';
    }
    parts += (PATIENT ? voicePanelHtml(fieldId) : '') + '</div>';
    return parts;
  }
  function hasDemoTranscript(fieldId) { return !!D.DEMO_TRANSCRIPTS[fieldId]; }

  // ---------- 图卡与执行功能连线 ----------
  function trailFigureHtml() {
    var edges = PATIENT ? trailEdges : D.readTrailEdges();
    var interactive = PATIENT && canEdit();
    var svg = D.trailBoardSvg(edges, { interactive: interactive, pending: trailPending });
    var head = '<div class="moca-figure-title"><span>执行功能 · 数字与点连线</span>' +
      '<span class="moca-figure-note">来源 SRC-01 p30 H15 执行功能（原表连线图倒置，本页按正立方向还原）</span></div>';
    var actions;
    if (PATIENT) {
      actions = '<div class="row between moca-trail-actions">' +
        '<span class="hint">点击一个连接点再点击另一框的连接点，或按住连接点拖动到另一框的连接点即可连线；点击已连好的线可删除。</span>' +
        '<span class="row"><span class="moca-helper" id="moca-trail-count">已连线 ' + edges.length + ' 条</span>' +
        '<button type="button" class="link" data-action="trail-undo"' + (interactive && edges.length ? '' : ' disabled') + '>撤销上一条</button>' +
        '<button type="button" class="link" data-action="trail-clear"' + (interactive && edges.length ? '' : ' disabled') + '>清空连线</button></span></div>';
    } else {
      actions = '<div class="row between moca-trail-actions"><span class="row">' +
        (edges.length ? '<span class="moca-badge ok">患者连线已同步（' + edges.length + ' 条）</span>' : '<span class="moca-badge empty">尚未收到患者连线</span>') +
        '<span class="moca-helper">连线顺序应为 1 → 1 个点 → 2 → 2 个点 → … → 6 → 6 个点；请结合下方观察记录人工判定 0/1 分。</span></span>' +
        '<button type="button" class="link" data-action="sync-trail">刷新患者连线</button></div>';
    }
    return '<div class="moca-figure-card moca-trail-card" id="moca-trail-card">' + head +
      '<div class="moca-trail-wrap">' + svg + '</div>' + actions + '</div>';
  }
  function animalCardsHtml(showAnswer) {
    return '<div class="moca-animal-grid">' + D.NAMING.map(function (item, i) {
      return '<div class="moca-animal-card"><img class="moca-animal-img" src="assets/moca-animal-' + (i + 1) + '.png" alt="动物图 ' + (i + 1) + '">' +
        '<span class="moca-figure-note">动物图 ' + (i + 1) + (showAnswer ? '（正确：' + item.answer + '；' + item.hint + '）' : '') + '</span></div>';
    }).join('') + '</div>';
  }
  function clutterHtml() {
    return '<div class="moca-figure-card"><div class="moca-figure-title"><span>视知觉重叠物品图卡</span>' +
      '<span class="moca-figure-note">来源 MoCA 模板 p1（SRC-01 p30 附图）；限时 60 秒，不能旋转图片</span></div>' +
      '<img class="moca-figure-img" src="assets/moca-overlap.png" alt="重叠物品图卡：10 件重叠在一起的物品">' +
      '</div>';
  }
  function whiteDigitsHtml() {
    return '<img class="moca-attn-img" src="assets/moca-attention-white.png" alt="白底圆形、正方形和三角形数字阵列">';
  }
  function blackDigitsHtml() {
    return '<div class="moca-figure-card"><div class="moca-figure-title"><span>黑底圆形和正方形数字阵列</span>' +
      '<span class="moca-figure-note">来源 MoCA 模板 p1；仅朗读圆形和正方形中的数字，三角形中的数字不读</span></div>' +
      '<div class="moca-attn-stack">' +
      '<img class="moca-attn-img" src="assets/moca-attention-black-1.png" alt="黑底数字阵列上行">' +
      '<img class="moca-attn-img" src="assets/moca-attention-black-2.png" alt="黑底数字阵列下行">' +
      '</div></div>';
  }

  // ---------- 患者端各节 ----------
  function patientSection(sectionId, title, body, subtitle) {
    return '<section class="panel stack moca-section moca-patient-section" id="' + sectionId + '" aria-labelledby="' + sectionId + '-title">' +
      '<div class="moca-section-head"><h2 id="' + sectionId + '-title">' + title + '</h2>' +
      '<span class="moca-range code" id="' + sectionId + '-count"></span></div>' +
      (subtitle ? '<div class="moca-instruction"><p>' + escapeHtml(subtitle) + '</p></div>' : '') +
      body + '</section>';
  }
  function patientSectionsHtml() {
    var html = '';
    // 概览
    html += '<section class="panel stack"><p class="moca-patient-tip">本测验全程约 15–20 分钟。即刻回忆请按顺序播放医生录音（每遍只能播放一次）；词语流畅性请使用 1 分钟计时器与语音录入；其余各节按提示作答或点击「语音输入」录音。</p></section>';

    // 执行功能（仅说明 + 交互连线）
    html += patientSection('moca-exec', '一、执行功能 · 连线', '<div class="moca-instruction"><p>请您按照从数字到点并逐渐升高的顺序画一条连线：从数字 1 连向一个点，再连向数字 2……一直到含 6 个点的方框结束。请直接在下方连线图上操作：点击方框四周的连接点，或按住连接点拖动到另一个方框的连接点。</p></div>' + trailFigureHtml());

    // 即刻回忆：说明 + 医生录音（不显示词语，按顺序每遍仅播放一次）
    var imm = ['immediate_1', 'immediate_2'].map(function (trial, idx) {
      return immediateTrialHtml(trial, idx);
    }).join('');
    html += patientSection('moca-immediate', '二、即刻回忆（两遍，不计分）', imm, '医生会读 5 个词，请仔细听并记住；每遍医生录音只能播放一次，按第一遍→第二遍顺序播放。');

    // 命名：模板动物图 + 作答 + 分节录音
    var naming = sectionVoiceBlockHtml('moca-section-naming') + animalCardsHtml(false) + D.NAMING.map(function (item, i) {
      var id = 'moca_b.naming.' + item.key + '.answer';
      return '<div class="question moca-item"><div class="moca-item-head"><h3><span class="question-index">' + (i + 1) + '</span>动物图 ' + (i + 1) + ' 的名称</h3></div>' +
        '<div class="moca-answer-line">' + inputHtml(id, '请输入动物名称') + unableLabelHtml(id) + '</div></div>';
    }).join('');
    html += patientSection('moca-naming', '三、命名', naming, '自左向右、自上向下看图，请告诉我每个动物的名字；也可点击下方「命名作答录音」记录口头命名。');

    // 定向：作答 + 分节录音
    var orient = sectionVoiceBlockHtml('moca-section-orientation') + D.ORIENTATION.map(function (item) {
      var id = 'moca_b.orientation.' + item.key + '.answer';
      return '<div class="question moca-item"><div class="moca-item-head"><h3>' + escapeHtml(item.label) + '</h3></div>' +
        '<div class="moca-answer-line">' + inputHtml(id, '请输入' + item.label) + unableLabelHtml(id) + '</div></div>';
    }).join('');
    html += patientSection('moca-orientation', '四、定向', orient, '不要看手表或钟，请告诉我现在是几点钟；现在告诉我是哪年、哪月、星期几；现在告诉我这是什么地方，在哪个城市？也可点击下方「定向作答录音」记录口头回答。');

    // 抽象
    var abst = '<div class="question moca-item"><h3>练习：橘子和香蕉属于什么类别？</h3><div class="moca-answer-line">' +
      textareaHtml('moca_b.abstraction.practice', '请写下您的回答（可选）') + '</div></div>' +
      D.ABSTRACTION.map(function (item, i) {
        var id = 'moca_b.abstraction.' + item.key + '.answer';
        return '<div class="question moca-item"><div class="moca-item-head"><h3><span class="question-index">' + (i + 1) + '</span>' + item.a + '和' + item.b + '属于什么类别？</h3></div>' +
          '<div class="moca-answer-line">' + textareaHtml(id, '请写下这一类事物属于什么类别') + voiceBtnHtml(id) + '</div>' +
          voicePanelHtml(id) + '</div>';
      }).join('');
    html += patientSection('moca-abstraction', '五、抽象', abst, '请回答每一组事物属于什么类别。');

    // 流畅性：只放一个 1 分钟计时器和语音录入
    var fluency = '<div class="moca-instruction"><p>请您尽可能快、尽可能多地说出您所知道的水果的名称。时间是 1 分钟，准备好了吗？开始。</p></div>' +
      '<div class="moca-timer-card">' +
      '<div class="moca-timer-display" id="moca-fluency-timer">' + formatClock(fluencyTimer.remaining) + '</div>' +
      '<div class="progress moca-timer-progress" role="progressbar" aria-valuemin="0" aria-valuemax="60" aria-valuenow="' + fluencyTimer.remaining + '" aria-label="流畅性 1 分钟计时"><span class="progress-fill" id="moca-fluency-progress" style="--portion:' + (fluencyTimer.remaining / 60).toFixed(3) + '"></span></div>' +
      '<p class="hint" id="moca-fluency-timer-status">' + (fluencyTimer.running ? '正在计时…' : (fluencyTimer.remaining < 60 ? '录音已停止，计时暂停；重新录音将重置为 01:00。' : '点击下方「语音输入」开始录音并自动计时 1 分钟；重新录音会重置计时。')) + '</p></div>' +
      '<div class="moca-voice-block"><div class="moca-spoken-label"><span class="moca-answer-kind">语音录入（水果名称，1 分钟）</span></div>' +
      '<div class="moca-answer-line">' + voiceBtnHtml('moca-section-fluency') + '</div>' +
      voicePanelHtml('moca-section-fluency') + '</div>';
    html += patientSection('moca-fluency', '六、词语流畅性（水果）', fluency);

    // 计算
    var calc = '<div class="moca-instruction"><p>想象您有很多 1 元、5 元、10 元的钱。现在您购买了 1 个 13 元的东西，需要付给我 13 元，请给我 3 种付款方式。我不会找您零钱，您需要付给我 13 元整。</p></div>' +
      textBlockHtml('moca_b.calculation.responses', '13 元付款 · 实际方案', '请写下您的 3 种付款方式（例如：10 元 + 1 元 + 1 元 + 1 元）');
    html += patientSection('moca-calculation', '七、计算', calc);

    // 延迟回忆：不显示词语；多选提示改为五道选择题
    var rec = D.RECALL_PHASES.map(function (phase) {
      if (phase.key === 'choice') {
        var mcq = '<div class="moca-mcq-list">' + D.WORD_NOS.map(function (no, i) {
          var opts = phase.options[i];
          var markId = 'moca_b.recall.choice.word_' + no + '.mark';
          // T-028：多选提示词标记受 when 条件约束（自由回忆未回忆出且实际给予该词提示）
          if (!fieldApplicable(markId)) {
            return '<fieldset class="moca-mcq-q" data-choice-question="' + no + '"><legend>第 ' + (i + 1) + ' 题：请选择刚才读过的词</legend>' +
              controlToggleHtml('moca_b.recall.choice.word_' + no + '.prompted') +
              '<p class="moca-hint">该词尚未实际给予多选提示（或已在自由回忆中正确回忆），本题不适用。</p></fieldset>';
          }
          var markVal = valueOf(markId);
          var selected = choiceSelections[no] || '';
          var dis = canEditField(markId) && !fieldOf(markId).unable ? '' : ' disabled';
          var optionsHtml = opts.map(function (opt) {
            var checked = selected ? selected === opt : (markVal === '正确' && opt === D.WORDS[i]);
            return '<label><input type="radio" name="moca-choice-q' + no + '" value="' + escapeHtml(opt) + '" data-choice-q="' + no +
              '" data-choice-mark="' + markId + '"' + (checked ? ' checked' : '') + dis + '><span>' + escapeHtml(opt) + '</span></label>';
          }).join('');
          return '<fieldset class="moca-mcq-q" data-choice-question="' + no + '"><legend>第 ' + (i + 1) + ' 题：请选择刚才读过的词</legend>' +
            '<div class="moca-mcq-options">' + optionsHtml + '</div></fieldset>';
        }).join('') + '</div>';
        return '<div class="moca-domain-round">' +
          '<div class="moca-section-head"><h3>' + phase.title + '</h3><span class="moca-range">五道选择题</span></div>' +
          '<div class="moca-instruction"><p>医生每读一个词后，请从下面三个选项中选出刚才读过的那个词；共 5 题。</p></div>' +
          controlToggleHtml('moca_b.recall.choice.administered') + mcq + '</div>';
      }
      var spokenId = 'moca_b.recall.' + phase.key + '.spoken';
      var cues = '';
      if (phase.cues) cues = '<div class="moca-cue-list">' + phase.cues.map(function (c) { return '<span class="moca-cue-chip">' + escapeHtml(c) + '</span>'; }).join('') + '</div>';
      return '<div class="moca-domain-round">' +
        '<div class="moca-section-head"><h3>' + phase.title + '</h3></div>' +
        '<div class="moca-instruction"><p>' + escapeHtml(phase.instruction) + '</p></div>' + cues +
        controlToggleHtml('moca_b.recall.' + phase.key + '.administered') +
        textBlockHtml(spokenId, '实际回答（按受试者原话记录）', phase.key === 'free' ? '请说出您记得的词语' : '请写下您说出的词语') + '</div>';
    }).join('');
    html += patientSection('moca-recall', '八、延迟回忆', rec, '刚才医生念了 5 个词请您记住，请再尽量回忆说出这些词；分类提示后为五道选择题。');

    // 视知觉（完整图卡）
    var perc = clutterHtml() +
      textBlockHtml('moca_b.perception.responses', '重叠物体 · 实际指出的名称或功能', '请写下您找到的物品（不知道名字时可以描述功能）');
    html += patientSection('moca-perception', '九、视知觉', perc, '请看这张图片，图片里有很多重叠在一起的物品，请尽可能把它们找出来（限时 1 分钟，不能旋转图片）。如不知道名字，可指出轮廓并告诉我功能。');

    // 注意：模板数字阵列 + 患者语音录入
    var attn = '<div class="moca-instruction"><p>请看这些白色背景的数字，大声读出圆形中的数字，正方形和三角形中的数字不要读。</p></div>' +
      whiteDigitsHtml() +
      controlToggleHtml('moca_b.attention.white.administered') +
      textBlockHtml('moca_b.attention.white.read_digits', '白底圆形 · 患者语音录入', '点击「语音输入」朗读，或键入读出的数字') +
      '<div class="moca-instruction"><p>请看这些黑色背景的数字，大声读出圆形和正方形中的数字，三角形中的数字不要读。</p></div>' +
      blackDigitsHtml() +
      controlToggleHtml('moca_b.attention.black.row_1.presented') +
      textBlockHtml('moca_b.attention.black.row_1.read_digits', '黑底上行 · 患者语音录入', '点击「语音输入」朗读上行数字，或键入记录') +
      controlToggleHtml('moca_b.attention.black.row_2.presented') +
      textBlockHtml('moca_b.attention.black.row_2.read_digits', '黑底下行 · 患者语音录入', '点击「语音输入」朗读下行数字，或键入记录');
    html += patientSection('moca-attention', '十、注意', attn);

    return html;
  }

  function sectionVoiceBlockHtml(key) {
    return '<div class="moca-voice-block"><div class="moca-spoken-label"><span class="moca-answer-kind">' + escapeHtml(D.voiceLabel(key)) + '（可选，记录口头作答）</span></div>' +
      '<div class="moca-answer-line">' + voiceBtnHtml(key) + '</div>' + voicePanelHtml(key) + '</div>';
  }
  function immediateTrialHtml(trial, idx) {
    var played = !!trialPlayed[trial];
    var locked = idx === 1 && !trialPlayed.immediate_1;
    var disabled = played || locked || !canEdit();
    var label = played ? '已播放（不可重播）' : (idx === 0 ? '播放医生录音（第 1 遍）' : '播放医生录音（第 2 遍）');
    var hint = locked ? '请先播放第一遍医生录音。' : (played ? '本段录音已播放，不能重复播放。' : '点击播放；每遍录音只能播放一次，按第一遍→第二遍顺序进行。');
    return '<div class="moca-domain-round">' +
      '<div class="moca-section-head"><h3>' + (idx === 0 ? '第一遍' : '第二遍') + '</h3><span class="moca-range">医生录音 · 每遍仅播放一次</span></div>' +
      '<div class="moca-instruction"><p>' + (idx === 0
        ? '下面医生会读 5 个词，请您仔细听并记住。医生读完后，请把您记住的词告诉医生（想到哪个就说哪个，不必按顺序）。'
        : '医生会把这些词再读一遍，请仔细听；听完后请把您记住的词告诉医生，包括您在第一遍已经说过的词。') + '</p></div>' +
      '<div class="row"><button type="button" class="button moca-doctor-audio' + (played ? ' is-played' : '') + '" data-action="play-immediate" data-trial="' + trial + '"' +
      (disabled ? ' disabled' : '') + '>' + (played ? '▶ ' : '🔊 ') + label + '</button>' +
      '<span class="hint">' + hint + '</span></div>' +
      controlToggleHtml('moca_b.recall.' + trial + '.administered') +
      textBlockHtml('moca_b.recall.' + trial + '.spoken', '实际回答（按受试者原话记录，可填空或点击语音输入）', '请写下您记得的词语（顺序不限）') +
      '</div>';
  }
  function playImmediateTrial(trial) {
    if (!canEdit() || trialPlayed[trial]) return;
    if (trial === 'immediate_2' && !trialPlayed.immediate_1) return;
    trialPlayed[trial] = true;
    writeTrialPlayed(trialPlayed);
    var words = D.WORDS.join('，');
    D.SPEECH.tts(trial === 'immediate_1' ? ('请仔细听：' + words) : ('我再读一遍：' + words));
    state.feedback = { type: 'info', text: '正在播放医生录音（' + (trial === 'immediate_1' ? '第 1 遍' : '第 2 遍') + '）；每遍录音只能播放一次。' };
    render();
  }
  function formatClock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function updateFluencyTimerDom() {
    var el = app.querySelector('#moca-fluency-timer');
    if (el) el.textContent = formatClock(fluencyTimer.remaining);
    var bar = app.querySelector('#moca-fluency-progress');
    if (bar) {
      bar.style.setProperty('--portion', (fluencyTimer.remaining / 60).toFixed(3));
      var wrap = bar.closest('.progress');
      if (wrap) wrap.setAttribute('aria-valuenow', String(fluencyTimer.remaining));
    }
    var statusEl = app.querySelector('#moca-fluency-timer-status');
    if (statusEl) statusEl.textContent = fluencyTimer.running ? '正在计时…' : (fluencyTimer.remaining < 60 ? '录音已停止，计时暂停；重新录音将重置为 01:00。' : '点击下方「语音输入」开始录音并自动计时 1 分钟；重新录音会重置计时。');
  }
  // 开始录音即开始计时；重新录音则重置为 01:00 后重新计时
  function startFluencyTimerForRecording() {
    if (fluencyTimer.interval) { clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; }
    fluencyTimer.remaining = 60;
    fluencyTimer.running = true;
    fluencyTimer.interval = setInterval(function () {
      if (fluencyTimer.remaining > 0) fluencyTimer.remaining -= 1;
      if (fluencyTimer.remaining <= 0) {
        clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; fluencyTimer.running = false;
        if (recordings['moca-section-fluency']) {
          stopRecording('moca-section-fluency');
        } else {
          updateFluencyTimerDom();
        }
        return;
      }
      updateFluencyTimerDom();
    }, 1000);
    updateFluencyTimerDom();
  }
  function stopFluencyTimer() {
    if (fluencyTimer.interval) { clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; }
    fluencyTimer.running = false;
    updateFluencyTimerDom();
  }
  function trialAudioStatusHtml(trial) {
    var played = !!readTrialPlayed()[trial];
    return '<span class="moca-badge ' + (played ? 'ok' : 'empty') + '">患者端医生录音：' + (played ? '已播放（仅一次）' : '未播放') + '</span>';
  }
  function readTrialPlayed() {
    try { var raw = localStorage.getItem(TRIAL_KEY); var o = raw ? JSON.parse(raw) : {}; return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function writeTrialPlayed(map) { try { localStorage.setItem(TRIAL_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ } }
  function readChoiceSelections() {
    try { var raw = localStorage.getItem(CHOICE_KEY); var o = raw ? JSON.parse(raw) : {}; return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function writeChoiceSelections(map) { try { localStorage.setItem(CHOICE_KEY, JSON.stringify(map)); } catch (e) { /* ignore */ } }

  // ---------- 评分端各节 ----------
  function scoreSection(sectionId, title, body, subtitle) {
    return '<section class="panel stack moca-section" id="' + sectionId + '" aria-labelledby="' + sectionId + '-title">' +
      '<div class="moca-section-head"><h2 id="' + sectionId + '-title">' + title + '</h2>' +
      '<span class="moca-range code" id="' + sectionId + '-count"></span></div>' +
      (subtitle ? '<div class="moca-instruction"><p>' + escapeHtml(subtitle) + '</p></div>' : '') +
      body + '</section>';
  }
  function scoredSectionsHtml() {
    var html = '';

    // 计时与总分概览（开始/结束/总时间）
    html += '<section class="panel stack moca-section" id="moca-overview" aria-labelledby="moca-overview-title">' +
      '<div class="moca-section-head"><h2 id="moca-overview-title">H15 计时记录</h2><span class="moca-range code">MoCA-B v1 · 规则版本 ad-course-moca-b-v1</span></div>' +
      '<p class="moca-hint">按原表右上角记录开始时间、右下角记录结束时间，总分与总时间在原表页脚；每个项目的测试指导语（除特殊要求外）只能重复一遍。MoCA-B 的分析指标为总分，不能将单个项目分视为相应认知域的表现。</p>' +
      '<div class="moca-sum-grid">' +
      '<div class="moca-sum-card"><label for="' + fieldIdAttr('moca_b.started_at') + '">开始时间</label>' + timeHtml('moca_b.started_at') + unableLabelHtml('moca_b.started_at') + '</div>' +
      '<div class="moca-sum-card"><label for="' + fieldIdAttr('moca_b.ended_at') + '">结束时间</label>' + timeHtml('moca_b.ended_at') + unableLabelHtml('moca_b.ended_at') + '</div>' +
      '<div class="moca-sum-card"><label for="' + fieldIdAttr('moca_b.elapsed_seconds') + '">总时间（秒）</label>' + numberHtml('moca_b.elapsed_seconds') + unableLabelHtml('moca_b.elapsed_seconds') + '</div>' +
      '</div></section>';

    // 执行功能
    html += scoreSection('moca-exec', '一、执行功能', trailFigureHtml() +
      '<div class="moca-spoken"><div class="moca-spoken-label"><span class="moca-answer-kind">执行连线作答观察</span></div>' +
      '<div class="moca-answer-line">' + textareaHtml('moca_b.executive.trace', '记录连接与错误（可关联纸面作答证据）') + '</div>' + unableLabelHtml('moca_b.executive.trace') + '</div>' +
      scoreRowHtml('moca_b.executive.score', '执行连线得分', 1, '全程顺序正确为 1 分；出现任何错误计 0 分；保留人工评定，空白不补 0。'),
      '指导语：请您按照从数字到点并逐渐升高的顺序画一条连线。从这里开始（指向数字 1），从数字 1 连向一个点，再连向数字 2，之后再连向两个点，并一直连下去，到这里结束（含有 6 个点的正方形）。');

    // 即刻回忆
    var imm = ['immediate_1', 'immediate_2'].map(function (trial, idx) {
      var marks = D.WORD_NOS.map(function (no, wi) {
        return markRowHtml('moca_b.recall.' + trial + '.word_' + no + '.mark', D.WORDS[wi]);
      }).join('');
      return '<div class="moca-domain-round">' +
        '<div class="moca-section-head"><h3>' + (idx === 0 ? '第一遍（不计分）' : '第二遍（不计分）') + '</h3>' + trialAudioStatusHtml(trial) + '</div>' +
        controlToggleHtml('moca_b.recall.' + trial + '.administered') +
        '<p class="moca-hint">' + (idx === 0
          ? '这是一个记忆力测试。下面我会给您念 5 个词，您要注意听，一定要记住。当我读完后，把您记住的词告诉我。回答时想到哪个就说哪个，不必按照我读的顺序。1 秒钟一个，把受试者回答正确的词在第一试的空栏中标出。'
          : '当受试者回答出所有词，或是再也回忆不起来时，把 5 个词再读 1 遍，并向受试者说明“我把这些词再读一遍，努力记住它们并把记住的词告诉我，包括您在第一次已经说过的词”，在第二空栏中标出。回忆不计分。') + '</p>' +
        '<div class="moca-word-grid">' + marks + '</div>' +
        textBlockHtml('moca_b.recall.' + trial + '.spoken', '实际回答（按原话记录）', '记录受试者实际说出的词语', true) +
        '</div>';
    }).join('');
    html += scoreSection('moca-immediate', '二、即刻回忆（两遍，不计分）', imm, '5 个词：桃花、萝卜、沙发、蓝色、筷子；即时两遍为必经步骤但不计分。');

    // 流畅性
    var fluency = '<div class="moca-instruction"><p>词语流畅性：“请您尽可能快、尽可能多的说出您所知道水果的名称。时间是 1 分钟，准备好了吗？开始”</p></div>' +
      '<p class="moca-hint">患者端已使用 1 分钟计时器与语音录入作答，本项只保留患者的一段录音及语音转写（见上方「患者原录音」）；请按转写核定计数 N 与得分。</p>' +
      '<div class="moca-score-row"><label for="' + fieldIdAttr('moca_b.fluency.count') + '">水果计数 N' + numberHtml('moca_b.fluency.count') + '</label>' +
      '<button type="button" class="link" data-action="count-fluency-voice">按患者录音转写填入 N</button>' + unableLabelHtml('moca_b.fluency.count') + '</div>' +
      scoreRowHtml('moca_b.fluency.score', '水果流畅性得分', 2, 'N≥13 计 2 分；N=8–12 计 1 分；N≤7 计 0 分。');
    html += scoreSection('moca-fluency', '三、词语流畅性（水果）', patientVoicePanelHtml('moca-section-fluency') + fluency);

    // 定向
    var orient = D.ORIENTATION.map(function (item) {
      var ans = 'moca_b.orientation.' + item.key + '.answer';
      var mark = 'moca_b.orientation.' + item.key + '.mark';
      return '<div class="question moca-item"><div class="moca-item-head"><h3>' + escapeHtml(item.label) + '</h3>' +
        '<span class="hint">' + escapeHtml(item.hint || '') + '</span></div>' +
        '<div class="moca-answer-line">' + inputHtml(ans, '记录受试者作答') + unableLabelHtml(ans) + '</div>' +
        '<div class="moca-word-grid">' + markRowHtml(mark, item.label + ' 判定') + '</div></div>';
    }).join('');
    html += scoreSection('moca-orientation', '四、定向', patientVoicePanelHtml('moca-section-orientation') + orient +
      scoreRowHtml('moca_b.orientation.score', '定向得分', 6, '正确回答一项给 1 分；时间误差在 ±2 小时内正确；星期和地点必须精确。',
        { group: 'orientation', label: '按正确判定填入参考值' }),
      '“不要看手表或钟，请告诉我现在是几点钟了”“现在告诉我是哪年、哪月、星期几”“现在告诉我这是什么地方，在哪个城市？”');

    // 计算
    var calc = '<div class="moca-instruction"><p>计算：“想象您有很多 1 元、5 元、10 元的钱。现在您购买了 1 个 13 元的东西，需要付给我 13 元，请给我 3 种付款方式。我不会找您零钱，您需要付给我 13 元整。”当受试者提供了一个需要找零的付款方式，检查者可以鼓励受试者“还有其它方式吗”检查者记录受试者回答正确的编号。</p></div>' +
      '<div class="row"><span class="moca-answer-kind">正确方式原编号</span>' + slotsHtml('moca_b.calculation.correct_slots') + unableLabelHtml('moca_b.calculation.correct_slots') + '</div>' +
      textBlockHtml('moca_b.calculation.responses', '13 元付款 · 实际方案', '记录受试者说出的付款方案', true) +
      '<div class="moca-spoken"><div class="moca-spoken-label"><span class="moca-answer-kind">错误方式原记</span></div>' +
      '<div class="moca-answer-line">' + textareaHtml('moca_b.calculation.incorrect_responses', '记录错误方式原话（可留空）') + '</div>' + unableLabelHtml('moca_b.calculation.incorrect_responses') + '</div>' +
      scoreRowHtml('moca_b.calculation.score', '计算得分', 3, '提供 3 种付款方式计 3 分，2 种计 2 分，1 种计 1 分，未提供正确付款方式计 0 分。');
    html += scoreSection('moca-calculation', '五、计算', calc);

    // 抽象
    var abst = '<div class="moca-instruction"><p>抽象：请受试者回答每一类词语属于哪一类。“请您说说橘子和香蕉属于什么类别？”如果受试者回答的是某一具体特征，那么只能再提示一次：“请再换一种说法，它们还属于什么类别”，如果受试者仍未给出准确回答，则说“您说的没错，也可以说它们都是水果”。不要给出任何解释和说明。练习结束后，“现在您再说说火车和轮船属于什么类别？”……</p></div>' +
      '<div class="moca-spoken"><div class="moca-spoken-label"><span class="moca-answer-kind">抽象练习及提示后原话</span></div>' +
      '<div class="moca-answer-line">' + textareaHtml('moca_b.abstraction.practice', '记录练习（橘子/香蕉）的原话（可留空）') + '</div>' + unableLabelHtml('moca_b.abstraction.practice') + '</div>' +
      D.ABSTRACTION.map(function (item) {
        var ans = 'moca_b.abstraction.' + item.key + '.answer';
        var mark = 'moca_b.abstraction.' + item.key + '.mark';
        return '<div class="question moca-item"><div class="moca-item-head"><h3>' + item.a + '和' + item.b + '属于什么类别？</h3>' +
          '<span class="hint">' + escapeHtml(item.hint) + '</span></div>' +
          textBlockHtml(ans, '作答原话', '记录受试者回答', true) +
          '<div class="moca-word-grid">' + markRowHtml(mark, item.a + '—' + item.b + ' 判定') + '</div></div>';
      }).join('') +
      scoreRowHtml('moca_b.abstraction.score', '抽象得分', 3, '回答正确每组 1 分。',
        { group: 'abstraction', label: '按正确判定填入参考值' });
    html += scoreSection('moca-abstraction', '六、抽象', abst);

    // 延迟回忆
    var recall = D.RECALL_PHASES.map(function (phase) {
      if (phase.key === 'choice') {
        var selMap = readChoiceSelections();
        var mcqBlocks = D.WORD_NOS.map(function (no, i) {
          var opts = phase.options[i];
          var selected = selMap[no] || '';
          var markId = 'moca_b.recall.choice.word_' + no + '.mark';
          var optsHtml = '<div class="moca-mcq-options is-static">' + opts.map(function (opt) {
            var isSel = selected === opt;
            return '<span class="moca-mcq-option' + (isSel ? ' is-selected' : '') + '">' + escapeHtml(opt) +
              (isSel ? '<em>患者选择</em>' : '') + '</span>';
          }).join('') + '</div>';
          return '<div class="moca-mcq-q moca-mcq-static" data-choice-question="' + no + '">' +
            '<p class="moca-mcq-question">第 ' + (i + 1) + ' 题：请选择刚才读过的词' +
            (selected ? '（患者选择：「' + escapeHtml(selected) + '」）' : '（患者未作答）') + '</p>' +
            optsHtml +
            controlToggleHtml('moca_b.recall.choice.word_' + no + '.prompted') +
            '<div class="moca-mcq-verdict"><span class="moca-answer-kind">判断正误</span>' +
            markRowHtml(markId, '第 ' + (i + 1) + ' 题判断正误', '目标词：' + D.WORDS[i]) +
            '</div></div>';
        }).join('');
        return '<div class="moca-domain-round">' +
          '<div class="moca-section-head"><h3>' + phase.title + '</h3><span class="moca-range">患者五道选择题 · 判断正误</span></div>' +
          '<div class="moca-instruction"><p>' + escapeHtml(phase.instruction) + '</p></div>' +
          controlToggleHtml('moca_b.recall.choice.administered') +
          '<div class="moca-mcq-list">' + mcqBlocks + '</div>' +
          textBlockHtml('moca_b.recall.choice.spoken', '实际回答（医师记录，可留空）', '患者端五道选择题的静态作答与判断正误见上方；可留空或记录受试者原话', true) +
          '</div>';
      }
      var marks = D.WORD_NOS.map(function (no, wi) {
        var extra = phase.cues ? phase.cues[wi] : '';
        var markId = 'moca_b.recall.' + phase.key + '.word_' + no + '.mark';
        var ctl = controlIdOf(markId);
        var toggle = (ctl && /\.prompted$/.test(ctl)) ? controlToggleHtml(ctl) : '';
        return toggle + markRowHtml(markId, D.WORDS[wi], extra);
      }).join('');
      var cues = '';
      if (phase.cues) cues = '<div class="moca-cue-list">' + phase.cues.map(function (c) { return '<span class="moca-cue-chip">' + escapeHtml(c) + '</span>'; }).join('') + '</div>';
      return '<div class="moca-domain-round">' +
        '<div class="moca-section-head"><h3>' + phase.title + '</h3>' + (phase.scored ? '<span class="moca-range">计分</span>' : '<span class="moca-range">不计分</span>') + '</div>' +
        controlToggleHtml('moca_b.recall.' + phase.key + '.administered') +
        '<div class="moca-instruction"><p>' + escapeHtml(phase.instruction) + '</p></div>' + cues +
        '<div class="moca-word-grid">' + marks + '</div>' +
        textBlockHtml('moca_b.recall.' + phase.key + '.spoken', '实际回答（按原话记录）', '记录受试者说出的词语', true) +
        '</div>';
    }).join('');
    html += scoreSection('moca-recall', '七、延迟回忆', recall +
      scoreRowHtml('moca_b.recall.score', '延迟自由回忆得分', 5, '仅自由回忆正确词每个 1 分；分类提示与多选提示结果不纳入。',
        { group: 'recall-free', label: '按自由回忆正确标记填入参考值' }) +
      '<p class="moca-hint">评分：未经提示自由回忆正确的词，计 1 分。线索提示不计分。先进行线索分类提示，后进行线索多选提示。</p>');

    // 视知觉
    var percMarks = D.PERCEPTION_OBJECTS.map(function (name, i) {
      var no = String(i + 1).padStart(2, '0');
      return markRowHtml('moca_b.perception.object_' + no + '.mark', name);
    }).join('');
    var perc = clutterHtml() +
      '<div class="moca-word-grid">' + percMarks + '</div>' +
      textBlockHtml('moca_b.perception.responses', '重叠物体 · 实际指出的名称或功能', '记录受试者指出的物品名称或功能（可留空）', true) +
      '<div class="moca-score-row"><label for="' + fieldIdAttr('moca_b.perception.count') + '">正确个数 N' + numberHtml('moca_b.perception.count') + '</label>' +
      '<button type="button" class="link" data-action="count-marks" data-group="perception" data-target="moca_b.perception.count">按正确标记填入 N</button>' + unableLabelHtml('moca_b.perception.count') + '</div>' +
      scoreRowHtml('moca_b.perception.score', '视知觉得分', 3, 'N=9–10 计 3 分；N=6–8 计 2 分；N=4–5 计 1 分；N≤3 计 0 分。',
        { group: 'perception', label: '按正确标记填入参考值' });
    html += scoreSection('moca-perception', '八、视知觉',
      '<div class="moca-instruction"><p>视知觉：“请您看这张图片，图片里有很多重叠在一起的物品。请尽可能把它们找出来。如果您不知道它们的名字，可以指出它们的轮廓并告诉我它们的功能。不能旋转图片，您可以慢慢做，但时间不超过 1 分钟，准备好了吗？开始。”指导语结束 60s 后结束测试，不能告诉受试者共有 10 件物品。</p></div>' + perc,
      '10 件重叠物品：剪刀、T恤、香蕉、台灯、蜡烛、手表、杯子、叶子、钥匙、勺子。');

    // 命名
    var naming = animalCardsHtml(true) + D.NAMING.map(function (item, i) {
      var ans = 'moca_b.naming.' + item.key + '.answer';
      var mark = 'moca_b.naming.' + item.key + '.mark';
      return '<div class="question moca-item"><div class="moca-item-head"><h3><span class="question-index">' + (i + 1) + '</span>动物图 ' + (i + 1) + '</h3>' +
        '<span class="hint">' + escapeHtml(item.hint) + '</span></div>' +
        '<div class="moca-answer-line">' + inputHtml(ans, '记录受试者原答') + unableLabelHtml(ans) + '</div>' +
        '<div class="moca-word-grid">' + markRowHtml(mark, '判定（正确：' + item.answer + '）') + '</div></div>';
    }).join('');
    html += scoreSection('moca-naming', '九、命名', patientVoicePanelHtml('moca-section-naming') + naming +
      scoreRowHtml('moca_b.naming.score', '动物命名得分', 4, '每答对 1 个计 1 分。',
        { group: 'naming', label: '按正确判定填入参考值' }),
      '“自左向右，自上向下请您告诉我这个动物的名字”。正确回答：斑马（马或驴不得分）；孔雀（鸟不得分）；老虎（猎豹、美洲豹和黑虎不得分）；蝴蝶（昆虫不得分）。');

    // 注意
    var white = '<div class="moca-domain-round"><div class="moca-section-head"><h3>白底 · 朗读圆形中的数字</h3><span class="moca-range">满分 1</span></div>' +
      '<div class="moca-instruction"><p>“请看这些白色背景的数字。现在请您大声读出圆形中的数字，正方形和三角形中的数字不要读。从这里开始（指向圆形 1）到这里结束（指向圆形 5）。”</p></div>' +
      controlToggleHtml('moca_b.attention.white.administered') +
      whiteDigitsHtml() +
      textBlockHtml('moca_b.attention.white.read_digits', '朗读记录（数列见附录）', '记录朗读的数字序列', true) +
      '<div class="moca-score-row"><label for="' + fieldIdAttr('moca_b.attention.white.errors') + '">错误数 N' + numberHtml('moca_b.attention.white.errors') + '</label>' + unableLabelHtml('moca_b.attention.white.errors') + '</div>' +
      scoreRowHtml('moca_b.attention.white.score', '白底圆形得分', 1, '完全正确或只有一次错误计 1 分；2 个或 2 个以上错误计 0 分。') +
      '<p class="moca-hint">错误是指非圆形中数字、跳过圆形中数字、朗读数字顺序错误或读之前数字，记录错误个数。</p></div>';
    var black = '<div class="moca-domain-round"><div class="moca-section-head"><h3>黑底 · 朗读圆形和正方形中的数字</h3><span class="moca-range">满分 2</span></div>' +
      '<div class="moca-instruction"><p>“请看这些黑色背景的数字，现在请您大声读出圆形和正方形中的数字，三角形中的数字不要读。从这里开始到这里结束。”</p></div>' +
      blackDigitsHtml() +
      controlToggleHtml('moca_b.attention.black.row_1.presented') +
      textBlockHtml('moca_b.attention.black.row_1.read_digits', '上行 · 朗读记录', '记录上行朗读数字序列', true) +
      controlToggleHtml('moca_b.attention.black.row_2.presented') +
      textBlockHtml('moca_b.attention.black.row_2.read_digits', '下行 · 朗读记录', '记录下行朗读数字序列', true) +
      '<div class="moca-score-row"><label for="' + fieldIdAttr('moca_b.attention.black.errors') + '">错误数 N' + numberHtml('moca_b.attention.black.errors') + '</label>' + unableLabelHtml('moca_b.attention.black.errors') + '</div>' +
      scoreRowHtml('moca_b.attention.black.score', '黑底圆形和正方形得分', 2, '2 个或 2 个以下错误计 2 分；3 个错误计 1 分；4 个或 4 个以上错误计 0 分。') + '</div>';
    html += scoreSection('moca-attention', '十、注意', white + black);

    // 总分（界面最后）
    html += '<section class="panel stack moca-section" id="moca-total" aria-labelledby="moca-total-title">' +
      '<div class="moca-section-head"><h2 id="moca-total-title">总分与页脚</h2><span class="moca-range code">原表页脚 · 满分 30</span></div>' +
      scoreRowHtml('moca_b.total_score', 'MoCA-B 总分', 30, '人工汇总；节点（异常值 ≤ 节点）：文盲、小学 19 分；中学 22 分；大学 24 分。') +
      '<p class="moca-hint">总时间：' + '见页首计时记录' + '；右下角记录结束时间。MoCA-B 的分析指标为总分，不能将单个项目分视为相应认知域的表现。</p>' +
      '</section>';

    return html;
  }

  // ---------- 表单 / 侧栏 / 渲染 ----------
  function sectionsHtml() { return PATIENT ? patientSectionsHtml() : scoredSectionsHtml(); }
  function sectionIds() {
    return PATIENT
      ? [['moca-exec', '执行功能'], ['moca-immediate', '即刻回忆'], ['moca-naming', '命名'], ['moca-orientation', '定向'], ['moca-abstraction', '抽象'], ['moca-fluency', '流畅性'], ['moca-calculation', '计算'], ['moca-recall', '延迟回忆'], ['moca-perception', '视知觉'], ['moca-attention', '注意']]
      : [['moca-overview', '计时记录'], ['moca-exec', '执行功能'], ['moca-immediate', '即刻回忆'], ['moca-fluency', '流畅性'], ['moca-orientation', '定向'], ['moca-calculation', '计算'], ['moca-abstraction', '抽象'], ['moca-recall', '延迟回忆'], ['moca-perception', '视知觉'], ['moca-naming', '命名'], ['moca-attention', '注意'], ['moca-total', '总分']];
  }
  function sectionProgress(sectionId) {
    var map = {
      'moca-exec': ['moca_b.executive.trace', 'moca_b.executive.score'],
      'moca-immediate': ['moca_b.recall.immediate_1.spoken', 'moca_b.recall.immediate_2.spoken'].concat(
        ['immediate_1', 'immediate_2'].reduce(function (acc, t) { return acc.concat(D.WORD_NOS.map(function (no) { return 'moca_b.recall.' + t + '.word_' + no + '.mark'; })); }, [])),
      'moca-fluency': ['moca_b.fluency.count', 'moca_b.fluency.score', 'moca_b.fluency.period_1.words', 'moca_b.fluency.period_2.words', 'moca_b.fluency.period_3.words', 'moca_b.fluency.period_4.words'],
      'moca-orientation': ['moca_b.orientation.score'].concat(D.ORIENTATION.reduce(function (acc, it) { return acc.concat(['moca_b.orientation.' + it.key + '.answer', 'moca_b.orientation.' + it.key + '.mark']); }, [])),
      'moca-calculation': ['moca_b.calculation.correct_slots', 'moca_b.calculation.responses', 'moca_b.calculation.score'],
      'moca-abstraction': ['moca_b.abstraction.score', 'moca_b.abstraction.practice'].concat(D.ABSTRACTION.reduce(function (acc, it) { return acc.concat(['moca_b.abstraction.' + it.key + '.answer', 'moca_b.abstraction.' + it.key + '.mark']); }, [])),
      'moca-recall': ['moca_b.recall.score'].concat(D.RECALL_PHASES.reduce(function (acc, ph) { return acc.concat(['moca_b.recall.' + ph.key + '.spoken'], D.WORD_NOS.map(function (no) { return 'moca_b.recall.' + ph.key + '.word_' + no + '.mark'; })); }, [])),
      'moca-perception': ['moca_b.perception.count', 'moca_b.perception.score', 'moca_b.perception.responses'].concat(D.PERCEPTION_OBJECTS.map(function (_, i) { return 'moca_b.perception.object_' + String(i + 1).padStart(2, '0') + '.mark'; })),
      'moca-naming': ['moca_b.naming.score'].concat(D.NAMING.reduce(function (acc, it) { return acc.concat(['moca_b.naming.' + it.key + '.answer', 'moca_b.naming.' + it.key + '.mark']); }, [])),
      'moca-attention': ['moca_b.attention.white.read_digits', 'moca_b.attention.white.errors', 'moca_b.attention.white.score', 'moca_b.attention.black.row_1.read_digits', 'moca_b.attention.black.row_2.read_digits', 'moca_b.attention.black.errors', 'moca_b.attention.black.score'],
      'moca-overview': ['moca_b.started_at', 'moca_b.ended_at', 'moca_b.elapsed_seconds'],
      'moca-total': ['moca_b.total_score']
    };
    var ids = map[sectionId] || [];
    if (PATIENT) ids = ids.filter(function (id) { return D.PATIENT_FIELDS.indexOf(id) >= 0; });
    if (!ids.length) return '';
    return ids.filter(fieldFilled).length + ' / ' + ids.length;
  }
  function finalHintText() {
    var missing = requiredFields().length - filledCount();
    var resubmit = state.status === 'RETURNED';
    if (missing > 0) {
      return PATIENT
        ? '还有 ' + missing + ' 项未完成，全部填写后才能' + (resubmit ? '重新提交' : '提交给医生') + '。'
        : '还有 ' + missing + ' 项未完成（判定、观察或人工评分），整份填完后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '所有作答已填写，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '必填判定与评分已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function totalCardsHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>说明</h3><p class="hint">本页仅采集您的作答；命名、定向、计算等判定与各项目评分由医生在评分端完成。</p></div>';
    }
    var ids = ['moca_b.executive.score', 'moca_b.fluency.score', 'moca_b.orientation.score', 'moca_b.calculation.score', 'moca_b.abstraction.score', 'moca_b.recall.score', 'moca_b.perception.score', 'moca_b.naming.score', 'moca_b.attention.white.score', 'moca_b.attention.black.score', 'moca_b.total_score'];
    var labels = ['执行', '流畅', '定向', '计算', '抽象', '延迟回忆', '视知觉', '命名', '注意白', '注意黑', '总分'];
    var rows = ids.map(function (id, i) {
      var f = fieldOf(id);
      var max = (D.fieldDef(id) || {}).max;
      var text = f.unable ? '无法完成' : (valueOf(id) === '' ? '—' : String(valueOf(id)) + (max != null ? ' / ' + max : ''));
      return '<div><span>' + labels[i] + '</span><strong id="moca-total-' + id.replace(/[^a-z0-9]/gi, '-') + '">' + escapeHtml(text) + '</strong></div>';
    }).join('');
    return '<div class="mmse-total-card"><h3>各项目得分</h3><div class="moca-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">节点（异常值 ≤ 节点）：文盲／小学 19 · 中学 22 · 大学 24。</p></div>';
  }
  function historyInlineHtml() {
    if (!state.history || !state.history.length) return '';
    var rows = state.history.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td>' + (h.status === 'RETURNED' ? '已退回' : (h.status === 'APPROVED' ? '已通过' : '待复核')) + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td><td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td></tr>';
    }).join('');
    return '<div class="mmse-history-inline"><h3>提交历史与退回原因</h3><div class="table-wrap"><table class="moca-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var links = sectionIds().map(function (item) {
      return '<a href="#' + item[0] + '">' + escapeHtml(item[1]) + ' <span id="' + item[0] + '-link-count" class="code"></span></a>';
    }).join('');
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p><p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length + '" aria-valuenow="0" aria-label="MoCA-B 填写进度"><span class="progress-fill"></span></div>' +
      totalCardsHtml() +
      '<nav class="section-links" aria-label="表单章节">' + links + '</nav>' + preview + historyInlineHtml() + '</aside>';
  }
  function formHtml() {
    var isReturned = state.status === 'RETURNED';
    var saveLabel = isReturned ? '保存' : (PATIENT ? '暂存' : '暂存草稿');
    var submitLabel = isReturned ? '重新提交' : (PATIENT ? '提交给医生' : '提交复核');
    var buttons = [
      canEdit() ? '<button type="submit" class="button" name="intent" value="save">' + saveLabel + '</button>' : '',
      canSubmit() ? '<button type="submit" class="button primary" name="intent" value="submit">' + submitLabel + '</button>' : '',
      (canEdit() && state.status === 'DRAFT' && !API) ? '<button type="button" class="button" data-action="reset-demo">' + (PATIENT ? '清空重填' : '重置表单') + '</button>' : ''
    ].filter(Boolean).join('');
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel moca-final-submit" id="moca-final-submit"><div class="row between"><div><h2>量表总提交</h2><p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary moca-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel moca-final-submit is-done" id="moca-final-submit"><div class="row between"><div><h2>量表总提交</h2><p class="hint">' +
          (state.status === 'PENDING_REVIEW' ? '已提交待复核，如需修改请由复核页退回。' : (state.status === 'RETURNED' ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。' : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) +
          '</p></div>' + statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="moca-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sectionsHtml() + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p><div class="row">' + buttons + '</div></div>' +
      '<p class="hint" id="moca-form-hint">' + escapeHtml(finalHintText()) + '</p></section></form>';
  }

  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 MoCA-B 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MoCA-B 记录…</p>';
      return;
    }
    var acc = account();
    var backHref = PATIENT ? PATIENT_PORTAL_URL : WORKBENCH_URL;
    var backLabel = PATIENT ? '返回我的评估' : '返回医生工作台';
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>' + backLabel + '</a>' +
      (!PATIENT && !API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-moca-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('蒙特利尔认知评估基础量表（MoCA-B）', PATIENT ? 'MoCA-B · 请按提示逐节完成，全程约 15–20 分钟' : 'MoCA-B · H15 蒙特利尔认知评估基础量表中文版', statusBadgeHtml());
    if (state.feedback) html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    if (state.returnLink) html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    html += profileHtml();
    if (state.status === 'RETURNED') {
      html += '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title">' +
        '<div class="row between"><div><h2 id="returned-title">已退回</h2><p class="hint">' + (state.editing ? '按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。' : '请核对退回原因后点击「继续修改」。') + '</p></div>' +
        (state.editing ? '' : '<button type="button" class="button primary" data-action="continue-edit">继续修改</button>') + '</div>' +
        '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') + (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p></section>';
    }
    if (state.status === 'APPROVED') html += '<p class="notice ok" id="approved-notice">记录已通过复核，当前为只读状态，不能修改或重新提交。</p>';
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }
  function updateDerived() {
    if (!account().visible) return;
    var required = requiredFields();
    var done = filledCount();
    var percent = Math.round(done * 100 / required.length);
    setText('#score-percent', percent + '%');
    setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项' + (PATIENT ? ' · 共 ' + D.PATIENT_FIELDS.length + ' 个作答字段' : ''));
    var bar = app.querySelector('#score-progress');
    if (bar) { bar.setAttribute('aria-valuenow', String(done)); bar.style.setProperty('--portion', String(done / required.length)); }
    sectionIds().forEach(function (item) {
      var text = sectionProgress(item[0]);
      setText('#' + item[0] + '-count', text);
      setText('#' + item[0] + '-link-count', text);
    });
    if (!PATIENT) {
      var ids = ['moca_b.executive.score', 'moca_b.fluency.score', 'moca_b.orientation.score', 'moca_b.calculation.score', 'moca_b.abstraction.score', 'moca_b.recall.score', 'moca_b.perception.score', 'moca_b.naming.score', 'moca_b.attention.white.score', 'moca_b.attention.black.score', 'moca_b.total_score'];
      ids.forEach(function (id) {
        var f = fieldOf(id);
        var max = (D.fieldDef(id) || {}).max;
        setText('#moca-total-' + id.replace(/[^a-z0-9]/gi, '-'), f.unable ? '无法完成' : (valueOf(id) === '' ? '—' : String(valueOf(id)) + (max != null ? ' / ' + max : '')));
      });
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : buildPayload(), null, 2);
    } else {
      var ph = app.querySelector('#moca-form-hint');
      if (ph) ph.textContent = finalHintText();
    }
    var trailCountEl = app.querySelector('#moca-trail-count');
    if (trailCountEl) trailCountEl.textContent = '已连线 ' + trailEdges.length + ' 条';
    updateFluencyTimerDom();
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

  function buildPayload() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      var f = state.fields[id];
      if (!f) return;
      if (f.unable) { changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null }); return; }
      if (Array.isArray(f.value)) {
        if (f.value.length) changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: f.value.slice() });
        return;
      }
      if (f.value === '' || f.value == null) return;
      var value = f.value;
      if (D.fieldType(id) === 'INTEGER') { var num = Number(value); if (!Number.isNaN(num)) value = num; }
      changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: value });
    });
    return { expectedRevision: state.revision, changes: changes };
  }

  function missingFields() { return requiredFields().filter(function (id) { return !fieldFilled(id); }); }
  function showValidationIssues(missing) {
    state.invalid = missing;
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="moca-error-list">' +
      missing.slice(0, 40).map(function (id) {
        return '<li><a href="#' + fieldIdAttr(id) + '">' + escapeHtml(D.fieldLabel(id)) + '</a></li>';
      }).join('') +
      (missing.length > 40 ? '<li>…另有 ' + (missing.length - 40) + ' 项未完成</li>' : '') +
      '</ul><p class="hint" style="color:inherit">未填与「无法完成」分开记录；未填不能自动记为错误或 0 分。</p>';
    box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function saveDraft() {
    if (!canEdit()) return;
    if (API) { apiSave(); return; }
    if (!state.dirty) { state.feedback = { type: 'info', text: '没有需要保存的修改。' }; render(); return; }
    state.revision += 1; state.dirty = false; state.invalid = [];
    state.feedback = { type: 'info', text: '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
    persistDraft(); render();
  }
  function submitForm() {
    if (!canSubmit()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    if (missing.length) {
      state.feedback = { type: 'error', text: '提交被拦截：还有 ' + missing.length + ' 项未完成，请先补全（未填不能自动记为 0 分或错误）。' };
      showValidationIssues(missing); return;
    }
    state.invalid = [];
    var resubmit = state.status === 'RETURNED';
    state.revision += 1; state.dirty = false;
    var nextSeq = (state.history || []).length + 1;
    state.submissionId = 'sub-' + D.pad(nextSeq);
    state.status = 'PENDING_REVIEW';
    if (resubmit) (state.history || []).push({ submissionId: state.submissionId, revision: state.revision, status: 'PENDING_REVIEW', reason: '', reviewedBy: '' });
    else state.history = [{ submissionId: state.submissionId, revision: state.revision, status: 'PENDING_REVIEW', reason: '', reviewedBy: '' }];
    state.returnReason = ''; state.returnReviewer = '';
    state.feedback = { type: 'ok', text: (resubmit ? '已重新提交（模拟）：' : '已提交（模拟）：') + state.submissionId + '，状态 待复核，revision=' + state.revision + '。' + (PATIENT ? '等待医生评分与复核。' : '复核页可读取本次提交的快照并进行通过或退回。') };
    state.lastResponse = 'POST /api/scale-records/rec-moca-01/submissions\n\nREQUEST\n' + JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-moca-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
    state.returnLink = PATIENT ? { url: PATIENT_PORTAL_URL, label: '返回患者端 · 我的评估' } : { url: WORKBENCH_URL, label: '返回医生工作台 · 量表记录' };
    persistDraft();
    writeShared({ status: state.status, revision: state.revision, submissionId: state.submissionId, fields: sharedFieldsSnapshot(), history: state.history, returnReason: '', returnReviewer: '' });
    render();
  }

  // ---------- 统一接口模式 ----------
  function applyApiEffective(actions) { apiAccount.actions = actions || []; apiAccount.canAssess = apiAccount.actions.indexOf('ASSESS') >= 0; apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0; }
  function applyApiEditable(ids) { apiEditable = {}; (ids || []).forEach(function (id) { apiEditable[id] = true; }); }
  function apiToDisplay(id, value) {
    if (value == null) return '';
    if (D.fieldType(id) === 'BOOLEAN') return value === true ? true : (value === false ? false : '');
    if (Array.isArray(value)) return D.fieldType(id) === 'CHOICES' ? value.slice() : value.join('、');
    var text = String(value);
    if (D.fieldType(id) === 'TIME') {
      var tm = /^([01][0-9]|2[0-3]):[0-5][0-9]/.exec(text);
      return tm ? tm[0] : text;
    }
    return text;
  }
  // 按后端 MmseFields.accepts 的规则归一化写入值：INTEGER 必须是 min–max 整数；
  // TEXTS 为不超过 2000 字符的非空字符串数组（allowEmpty=true 时空值以 UNANSWERED 表示）；
  // TEXT 去除首尾空白且非空；TIME 为 HH:MM；CHOICE 必须是配置 options 的键；CHOICES 为 options 键数组。
  function displayToApi(id, value) {
    var type = D.fieldType(id);
    if (type === 'BOOLEAN') return value === true || value === 'true';
    if (type === 'INTEGER') return Number(value);
    if (type === 'TEXTS') return [String(value == null ? '' : value).trim().slice(0, 2000)];
    if (type === 'CHOICES') return Array.isArray(value) ? value.slice() : [];
    if (type === 'TEXT') return String(value == null ? '' : value).trim().slice(0, 2000);
    if (type === 'TIME') {
      var tm = /^([01][0-9]|2[0-3]):[0-5][0-9]/.exec(String(value == null ? '' : value));
      return tm ? tm[0] : '';
    }
    return String(value == null ? '' : value).trim();
  }
  function apiEntryFor(id, f) {
    if (!f) return null;
    var occurrence = apiOccurrenceById[id] || 'default';
    if (f.unable) return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNABLE_TO_COMPLETE', value: null };
    var type = D.fieldType(id);
    // T-028 控制项（BOOLEAN）：true/false 以 ANSWERED 布尔提交，未选为 UNANSWERED
    if (type === 'BOOLEAN') {
      if (f.value === true || f.value === 'true') return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: true };
      if (f.value === false || f.value === 'false') return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: false };
      return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
    }
    var def = D.fieldDef(id) || {};
    var raw = f.value;
    var value;
    if (type === 'CHOICES') {
      value = Array.isArray(raw) ? raw.slice() : [];
      if (!value.length) return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
    } else if (type === 'INTEGER') {
      var numText = String(raw == null ? '' : raw).trim();
      if (numText === '') return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      var num = Number(numText);
      if (!Number.isInteger(num) || (def.min != null && num < def.min) || (def.max != null && num > def.max)) {
        return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      }
      value = num;
    } else {
      var normalized = displayToApi(id, raw);
      var isEmpty = (type === 'TEXTS') ? (normalized.length === 0 || normalized[0] === '') : (normalized === '' || normalized == null);
      if (isEmpty) return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      if (type === 'CHOICE' && !(def.options && Object.prototype.hasOwnProperty.call(def.options, normalized))) {
        return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      }
      value = normalized;
    }
    return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: value };
  }
  function apiEntriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      // T-028 显示条件：控制项未满足的条件字段不发送（服务端 applyConditions 会把旧值降为 NOT_APPLICABLE）
      if (!fieldApplicable(id)) return;
      var cur = apiEntryFor(id, state.fields[id]);
      var old = apiEntryFor(id, state.savedFields ? state.savedFields[id] : null);
      if (!apiEntriesEqual(cur, old)) changes.push(cur);
    });
    return changes;
  }
  function apiPreviewPayload() { return { expectedRevision: state.revision, changes: buildApiChanges() }; }
  function applyApiDetail(detail) {
    state.status = detail.status || 'DRAFT';
    state.revision = typeof detail.revision === 'number' ? detail.revision : 0;
    state.editing = state.status === 'DRAFT' || state.status === 'RETURNED';
    var rr = detail.returnReview || {};
    state.returnReason = rr.reason || '';
    state.returnReviewer = rr.reviewedBy || '';
    if (detail.scaleVersion) apiScaleVersion = String(detail.scaleVersion);
    if (detail.ruleVersion) apiRuleVersion = String(detail.ruleVersion);
    applyApiEffective(detail.effectiveActions);
    applyApiEditable(detail.editableFieldIds);
    var fields = blankFields();
    (detail.answers || []).concat(detail.scores || []).forEach(function (entry) {
      if (!entry || !fields[entry.fieldId]) return;
      var f = fields[entry.fieldId];
      if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = isMulti(entry.fieldId) ? [] : ''; }
      else if (entry.answerState === 'ANSWERED' && entry.value != null) {
        f.value = apiToDisplay(entry.fieldId, entry.value);
        f.unable = false;
      }
    });
    state.fields = fields;
    state.savedFields = clone(fields);
    state.dirty = false;
    state.invalid = [];
  }
  function apiFail(error) { state.feedback = { type: 'error', text: '请求失败：' + API.errorText(error) }; }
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
    if (!request.changes.length) { state.feedback = { type: 'info', text: '没有需要保存的修改。' }; render(); return; }
    var savedFields = clone(state.fields);
    apiWriting = true;
    API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) {
      apiAcceptDraft(result, savedFields);
      state.lastResponse = 'PATCH /api/scale-records/' + API.recordId + '/answers\n\nREQUEST\n' + JSON.stringify(request, null, 2) + '\n\nRESPONSE 200\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '草稿已保存：revision → ' + state.revision + '。' };
      state.invalid = [];
      // 保存后重新读取详情：同步服务端 applyConditions 产生的 NOT_APPLICABLE 旧值与最新 editableFieldIds
      return loadApiRecord();
    }).catch(apiFail).finally(function () { apiWriting = false; render(); });
  }
  function apiSubmit() {
    if (apiWriting) return;
    var changes = buildApiChanges();
    var request = { expectedRevision: state.revision, changes: changes };
    var savedFields = clone(state.fields);
    apiWriting = true;
    render();
    var chain = Promise.resolve();
    if (changes.length) {
      chain = API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) { apiAcceptDraft(result, savedFields); });
    }
    chain.then(function () {
      return API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions', { expectedRevision: state.revision });
    }).then(function (result) {
      state.status = result.status || 'PENDING_REVIEW';
      state.submissionId = result.submissionId;
      state.revision = result.revision;
      state.editing = false; state.dirty = false; state.invalid = [];
      state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '已提交待复核：submissionId=' + result.submissionId + '，状态 PENDING_REVIEW，revision=' + state.revision + '。' };
      state.returnLink = { url: PATIENT ? '/patients' : '/scales', label: PATIENT ? '返回患者端' : '返回量表记录' };
    }).catch(apiFail).finally(function () { apiWriting = false; render(); });
  }
  function loadApiRecord() {
    if (!API) return;
    apiLoading = true; apiError = '';
    var base = '/scale-records/' + encodeURIComponent(API.recordId);
    var patientReq = API.patientId ? API.get('/patients/' + encodeURIComponent(API.patientId)).catch(function () { return null; }) : Promise.resolve(null);
    var meReq = API.get('/auth/me').catch(function () { return null; });
    var configReq = API.get(base + '/configuration').catch(function () { return null; });
    Promise.all([API.get(base), meReq, patientReq, configReq]).then(function (results) {
      var detail = results[0] || {};
      var me = results[1];
      var patient = results[2];
      if (me && me.displayName) apiAccount.label = me.displayName;
      var config = results[3];
      apiOccurrenceById = {};
      if (config && Array.isArray(config.fields)) {
        config.fields.forEach(function (cf) {
          if (cf && cf.fieldId) apiOccurrenceById[cf.fieldId] = cf.occurrenceKey || 'default';
        });
      }
      apiDateLabel = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiPatientLabel = patient ? ((patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : '')) : (API.patientId ? '患者 ' + API.patientId : '—');
      applyApiDetail(detail);
      apiLoading = false;
      render();
    }).catch(function (error) { apiLoading = false; apiError = API.errorText(error); render(); });
  }

  // ---------- 执行功能连线：点击连接点或按住拖动连接 ----------
  function addTrailEdge(from, to) {
    if (!from || !to || from.node === to.node) return false;
    var exists = trailEdges.some(function (e) {
      return e.fromNode === from.node && e.fromSide === from.side && e.toNode === to.node && e.toSide === to.side;
    });
    if (exists) return false;
    trailEdges.push({ fromNode: from.node, fromSide: from.side, toNode: to.node, toSide: to.side });
    D.writeTrailEdges(trailEdges);
    state.dirty = true;
    return true;
  }
  function trailDragSetup() {
    var svg = app.querySelector('#moca-trail-card .moca-trail-svg');
    if (!svg) return null;
    return svg;
  }
  function svgClientPoint(svg, clientX, clientY) {
    try {
      var pt = svg.createSVGPoint();
      pt.x = clientX; pt.y = clientY;
      var ctm = svg.getScreenCTM();
      if (!ctm) return { x: 0, y: 0 };
      var p = pt.matrixTransform(ctm.inverse());
      return { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
    } catch (e) { return { x: 0, y: 0 }; }
  }
  function updateTrailPreview(svg, fromPoint, clientX, clientY) {
    var line = svg.querySelector('#moca-trail-preview');
    if (!line) return;
    var p = svgClientPoint(svg, clientX, clientY);
    line.setAttribute('x1', fromPoint.x); line.setAttribute('y1', fromPoint.y);
    line.setAttribute('x2', p.x); line.setAttribute('y2', p.y);
    line.setAttribute('visibility', 'visible');
  }
  function hideTrailPreview(svg) {
    var line = svg && svg.querySelector('#moca-trail-preview');
    if (line) line.setAttribute('visibility', 'hidden');
  }
  function bindTrailPointer() {
    app.addEventListener('pointerdown', function (ev) {
      if (!PATIENT || !canEdit()) return;
      var handle = ev.target && ev.target.closest ? ev.target.closest('[data-trail-handle]') : null;
      if (!handle) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      var svg = trailDragSetup();
      if (!svg) return;
      ev.preventDefault();
      var from = { node: handle.dataset.node, side: handle.dataset.side };
      var fromPoint = D.trailHandlePoint(from.node, from.side);
      var startX = ev.clientX, startY = ev.clientY;
      var dragging = false;
      function onMove(moveEv) {
        if (!dragging && (Math.abs(moveEv.clientX - startX) > 5 || Math.abs(moveEv.clientY - startY) > 5)) dragging = true;
        if (dragging) updateTrailPreview(svg, fromPoint, moveEv.clientX, moveEv.clientY);
      }
      function onUp(upEv) {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        hideTrailPreview(svg);
        if (dragging) {
          var target = document.elementFromPoint(upEv.clientX, upEv.clientY);
          var handleTarget = target && target.closest ? target.closest('[data-trail-handle]') : null;
          if (!handleTarget) {
            // 兜底：按释放点与各连接点中心的距离就近吸附（便于小尺寸连接点或滚动场景）
            var best = null, bestDist = 9999;
            app.querySelectorAll('[data-trail-handle]').forEach(function (h) {
              var rect = h.getBoundingClientRect();
              var dx = upEv.clientX - (rect.left + rect.width / 2);
              var dy = upEv.clientY - (rect.top + rect.height / 2);
              var dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < bestDist) { bestDist = dist; best = h; }
            });
            if (best && bestDist <= 26) handleTarget = best;
          }
          if (handleTarget) {
            var to = { node: handleTarget.dataset.node, side: handleTarget.dataset.side };
            if (addTrailEdge(from, to)) {
              trailPending = null;
              state.feedback = { type: 'info', text: '已连接 ' + from.node + ' 的' + sideLabel(from.side) + '与 ' + to.node + ' 的' + sideLabel(to.side) + '。' };
              render();
              return;
            }
          }
          render();
          return;
        }
        // 点击连接点：先选源连接点，再点另一框连接点完成连接
        if (trailPending && trailPending.node === from.node && trailPending.side === from.side) {
          trailPending = null;
          render();
          return;
        }
        if (trailPending) {
          var prev = { node: trailPending.node, side: trailPending.side };
          if (prev.node !== from.node && addTrailEdge(prev, from)) {
            trailPending = null;
            state.feedback = { type: 'info', text: '已连接 ' + prev.node + ' 的' + sideLabel(prev.side) + '与 ' + from.node + ' 的' + sideLabel(from.side) + '。' };
            render();
            return;
          }
          trailPending = { node: from.node, side: from.side };
        } else {
          trailPending = { node: from.node, side: from.side };
        }
        render();
      }
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  }
  function sideLabel(side) { return { top: '上', right: '右', bottom: '下', left: '左' }[side] || side; }
  function trailClear() {
    if (!canEdit()) return;
    trailEdges = []; trailPending = null;
    D.writeTrailEdges(trailEdges);
    state.dirty = true;
    setFeedbackAndRender('已清空连线。', 'info');
  }
  function trailUndo() {
    if (!canEdit() || !trailEdges.length) return;
    trailEdges.pop();
    D.writeTrailEdges(trailEdges);
    state.dirty = true;
    setFeedbackAndRender('已撤销上一条连线（剩余 ' + trailEdges.length + ' 条）。', 'info');
  }
  function trailRemove(index) {
    if (!canEdit() || index < 0 || index >= trailEdges.length) return;
    trailEdges.splice(index, 1);
    D.writeTrailEdges(trailEdges);
    state.dirty = true;
    setFeedbackAndRender('已删除该连线（剩余 ' + trailEdges.length + ' 条）。', 'info');
  }

  // ---------- 交互 ----------
  function setFieldValue(id, value) {
    var f = state.fields[id];
    if (!f) return;
    f.value = value;
    state.dirty = true;
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
  }
  function switchAccount(key) {
    if (PATIENT || state.account === key) return;
    if (state.account === 'zhang' && state.dirty) persistDraft();
    state = freshState(key);
    if (key === 'zhang') { var r = restoreDraft(); if (r) state = r; applySharedRecord(); }
    render();
  }
  function resetDemo() {
    Object.keys(recordings).forEach(function (k) { clearVoice(k); });
    Object.keys(voices).forEach(function (k) { clearVoice(k); });
    trailEdges = [];
    trailPending = null;
    if (fluencyTimer.interval) { clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; }
    fluencyTimer.remaining = 60; fluencyTimer.running = false;
    trialPlayed = {};
    choiceSelections = {};
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(VOICE_KEY);
      localStorage.removeItem(D.TRAIL_KEY);
      localStorage.removeItem(TRIAL_KEY);
      localStorage.removeItem(CHOICE_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }
  function setFeedbackAndRender(text, type) { state.feedback = { type: type || 'info', text: text }; render(); }
  function fillFromMarks(group, targetId) {
    if (!canEditField(targetId)) return;
    var ids = [];
    if (group === 'orientation') D.ORIENTATION.forEach(function (it) { ids.push('moca_b.orientation.' + it.key + '.mark'); });
    else if (group === 'naming') D.NAMING.forEach(function (it) { ids.push('moca_b.naming.' + it.key + '.mark'); });
    else if (group === 'abstraction') D.ABSTRACTION.forEach(function (it) { ids.push('moca_b.abstraction.' + it.key + '.mark'); });
    else if (group === 'perception') D.PERCEPTION_OBJECTS.forEach(function (_, i) { ids.push('moca_b.perception.object_' + String(i + 1).padStart(2, '0') + '.mark'); });
    else if (group === 'recall-free') D.WORD_NOS.forEach(function (no) { ids.push('moca_b.recall.free.word_' + no + '.mark'); });
    var count = ids.filter(function (id) { return valueOf(id) === '正确'; }).length;
    setFieldValue(targetId, String(count));
    setFeedbackAndRender('已按当前「正确」标记填入参考值 ' + count + '；仍可人工修改。', 'info');
  }
  function countFluency() {
    var n = 0;
    [1, 2, 3, 4].forEach(function (i) {
      var text = String(valueOf('moca_b.fluency.period_' + i + '.words') || '');
      n += text.split(/[、，,;；\/\n\r]+/).map(function (s) { return s.trim(); }).filter(Boolean).length;
    });
    setFieldValue('moca_b.fluency.count', String(n));
    setFeedbackAndRender('已按 4 个时段记录的词语数填入 N=' + n + '；仍可人工修改。', 'info');
  }
  function speakSection(sectionId) {
    var texts = {
      'moca-exec': '请您按照从数字到点并逐渐升高的顺序画一条连线。', 'moca-immediate': '下面我会给您念 5 个词，您要注意听并记住。',
      'moca-naming': '请您告诉我这个动物的名字。', 'moca-orientation': '不要看手表或钟，请告诉我现在是几点钟了；现在告诉我是哪年、哪月、星期几；现在告诉我这是什么地方，在哪个城市？',
      'moca-abstraction': '请您说说橘子和香蕉属于什么类别？', 'moca-fluency': '请您尽可能快、尽可能多的说出您所知道水果的名称。时间是 1 分钟，准备好了吗？开始。',
      'moca-calculation': '想象您有很多 1 元、5 元、10 元的钱。现在您购买了 1 个 13 元的东西，需要付给我 13 元，请给我 3 种付款方式。',
      'moca-recall': '刚才我念了几个词让您记住，请您再尽量回忆说出这些词。', 'moca-perception': '请您看这张图片，图片里有很多重叠在一起的物品。请尽可能把它们找出来。',
      'moca-attention': '请您大声读出圆形中的数字，正方形和三角形中的数字不要读。'
    };
    var res = D.SPEECH.tts(texts[sectionId] || '');
    setFeedbackAndRender(res.ok ? '正在朗读本节指导语（浏览器 TTS，接口预留）。' : '当前环境不支持语音播报（TTS 接口预留）。', 'info');
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (!canEdit()) return;
    if (el.dataset.controlField) {
      // T-028 显示条件控制项：已施测/未施测、已呈现/未呈现、已给予提示/未给予提示
      var cid = el.dataset.controlField;
      var cf = state.fields[cid];
      if (cf) {
        cf.value = el.value === 'true';
        cf.unable = false;
        if (cf.value === false && D.controlledBy) {
          // 控制项改为否：被其控制的条件字段旧值退出本页提交（保存后服务端回读 NOT_APPLICABLE）
          D.controlledBy(cid).forEach(function (dep) {
            var df = state.fields[dep];
            if (df) { df.value = isMulti(dep) ? [] : ''; df.unable = false; }
          });
        }
        state.dirty = true;
      }
      render();
      return;
    }
    if (el.dataset.choiceQ) {
      var qno = el.dataset.choiceQ;
      choiceSelections[qno] = el.value;
      writeChoiceSelections(choiceSelections);
      var correct = el.value === D.WORDS[Number(qno) - 1];
      setFieldValue(el.dataset.choiceMark, correct ? '正确' : '错误');
      render();
      return;
    }
    if (el.dataset.mark) { setFieldValue(el.dataset.mark, el.value); render(); return; }
    if (el.dataset.slot) {
      var id = el.dataset.slot;
      var cur = Array.isArray(fieldOf(id).value) ? fieldOf(id).value.slice() : [];
      var idx = cur.indexOf(el.value);
      if (el.checked && idx < 0) cur.push(el.value);
      if (!el.checked && idx >= 0) cur.splice(idx, 1);
      cur.sort();
      setFieldValue(id, cur);
      render();
      return;
    }
    if (el.dataset.unableField) {
      var uf = state.fields[el.dataset.unableField];
      if (uf) { uf.unable = el.checked; if (el.checked) uf.value = isMulti(el.dataset.unableField) ? [] : ''; state.dirty = true; }
      render();
      return;
    }
  });
  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (!canEdit()) return;
    if (el.dataset.spoken) { setFieldValue(el.dataset.spoken, el.value); updateDerived(); return; }
    if (el.dataset.text) { setFieldValue(el.dataset.text, el.value); updateDerived(); return; }
    if (el.dataset.number) {
      var v = el.value.trim();
      if (v !== '' && !/^\d+$/.test(v)) return;
      var def = D.fieldDef(el.dataset.number) || {};
      if (v !== '' && def.min != null && Number(v) < def.min) v = String(def.min);
      if (v !== '' && def.max != null && Number(v) > def.max) v = String(def.max);
      setFieldValue(el.dataset.number, v);
      updateDerived();
    }
  });
  app.addEventListener('click', function (ev) {
    var edgeEl = ev.target && ev.target.closest ? ev.target.closest('.moca-trail-edge.is-interactive') : null;
    if (edgeEl && PATIENT && canEdit()) { trailRemove(Number(edgeEl.dataset.edgeIndex)); return; }
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'speak-section') { speakSection(btn.dataset.section); return; }
    if (action === 'voice') { if (PATIENT) toggleVoice(btn.dataset.field); else voiceFillDemo(btn.dataset.field); return; }
    if (action === 'voice-fill') { voiceFillDemo(btn.dataset.field); return; }
    if (action === 'voice-clear') { clearVoice(btn.dataset.field); setFeedbackAndRender('已清除录音与语音转文字记录；回答文字保留，可继续修改。', 'info'); return; }
    if (action === 'sync-patient-voice') {
      var count = Object.keys(readPatientVoiceMap()).length;
      setFeedbackAndRender(count ? '已重新读取患者端录音与转写（当前共 ' + count + ' 项有患者录音）。' : '尚未收到患者端录音：请先在患者端完成语音输入。', 'info');
      return;
    }
    if (action === 'fill-from-marks') { fillFromMarks(btn.dataset.group, btn.dataset.target); return; }
    if (action === 'count-fluency') { countFluency(); return; }
    if (action === 'count-fluency-voice') {
      var frec = readPatientVoice('moca-section-fluency');
      var ftext = frec ? (frec.transcript || '') : '';
      if (!ftext) { setFeedbackAndRender('尚未收到患者端流畅性录音转写。', 'info'); return; }
      var fn = ftext.split(/[、，,;；\/\n\r]+/).map(function (x) { return x.trim(); }).filter(Boolean).length;
      setFieldValue('moca_b.fluency.count', String(fn));
      setFeedbackAndRender('已按患者录音转写填入 N=' + fn + '；仍可人工修改。', 'info');
      return;
    }
    if (action === 'count-marks') {
      var n = 0;
      D.PERCEPTION_OBJECTS.forEach(function (_, i) { if (valueOf('moca_b.perception.object_' + String(i + 1).padStart(2, '0') + '.mark') === '正确') n++; });
      setFieldValue(btn.dataset.target, String(n));
      setFeedbackAndRender('已按正确标记填入 N=' + n + '；仍可人工修改。', 'info');
      return;
    }
    if (action === 'play-immediate') { playImmediateTrial(btn.dataset.trial); return; }
    if (action === 'trail-undo') { trailUndo(); return; }
    if (action === 'trail-clear') { trailClear(); return; }
    if (action === 'sync-trail') {
      trailEdges = D.readTrailEdges();
      setFeedbackAndRender(trailEdges.length ? '已重新读取患者端连线（共 ' + trailEdges.length + ' 条）。' : '尚未收到患者端连线：请先在患者端完成连线。', 'info');
      return;
    }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
  });
  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'moca-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  bindTrailPointer();
  if (API) loadApiRecord(); else render();
})();
