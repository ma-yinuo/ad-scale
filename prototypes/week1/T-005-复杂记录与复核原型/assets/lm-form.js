/* LOGICAL-MEMORY（逻辑记忆测试）表单脚本（FE2）。
   两个版本共用本脚本与样式：
   - body[data-variant="patient"]：患者端，仅采集即时回忆与延时回忆（30 分钟后）的实际复述（填空 + 患者语音录音），不显示故事正文与评分；
   - body[data-variant="scored"]：评分端（scored），按 SRC-01 p21–22 原表记录：
     实际复述、25 个故事单元 0/1 人工评分、8 个主题单元人工记录、故事/主题小计与正式得分。
   字段、类型、范围与规则版本取自 resources/scales/logical-memory-v1.json（73 字段）；
   故事正文、单元评分原则与正式得分口径取自 SRC-01 p21–22。URL 带 recordId 时启用 T-012 统一接口。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.LM;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? 'lm-patient-final-record-v1' : 'lm-t005-scored-record-v1';
  var SHARED_KEY = 'lm-t005-shared-record-v1';
  var VOICE_KEY = 'lm-t005-patient-voice-v1';
  var STORY_KEY = 'lm-t005-story-played-v1';
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var API = window.LM_API && window.LM_API.enabled ? window.LM_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '', apiOccurrenceById = {};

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
    D.FIELDS.forEach(function (def) { fields[def.id] = { value: '', unable: false }; });
    return fields;
  }
  function freshState(accountKey) {
    return {
      account: accountKey, status: 'DRAFT', revision: 0, submissionId: null,
      fields: blankFields(), dirty: false, feedback: null, returnLink: null,
      lastResponse: '', history: [], returnReason: '', returnReviewer: '', editing: true, invalid: []
    };
  }
  function fieldOf(id) { return state.fields[id] || { value: '', unable: false }; }
  function valueOf(id) { var f = state.fields[id]; return f && f.value != null ? f.value : ''; }
  function fieldFilled(id) {
    var f = state.fields[id];
    if (!f) return false;
    return f.unable || (f.value !== '' && f.value != null);
  }
  function readStoryPlayed() {
    try { return localStorage.getItem(STORY_KEY) === '1'; } catch (e) { return false; }
  }
  function markStoryPlayed() { try { localStorage.setItem(STORY_KEY, '1'); } catch (e) { /* ignore */ } }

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
    try { var raw = localStorage.getItem(SHARED_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function sharedFieldsSnapshot() {
    var out = {};
    Object.keys(state.fields).forEach(function (id) {
      var f = state.fields[id];
      if (!f) return;
      var hasValue = !f.unable && f.value !== '' && f.value != null;
      if (!f.unable && !hasValue) return;
      out[id] = { value: hasValue ? f.value : '', unable: !!f.unable };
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
        state.fields[id].value = shared.fields[id].value == null ? '' : shared.fields[id].value;
        state.fields[id].unable = !!shared.fields[id].unable;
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
  // ---------- T-028 显示条件（when）：仅在真实接口模式（recordId）按配置显隐 ----------
  function whenOf(id) { return D.whenOf ? D.whenOf(id) : null; }
  function fieldApplicable(id) {
    if (!API) return true;
    var w = whenOf(id);
    if (!w) return true;
    var f = state.fields[w.fieldId];
    if (!f || f.unable) return false;
    return w.value === true ? (f.value === true || f.value === 'true') : String(f.value) === String(w.value);
  }
  // 阶段控制项：是否施测（BOOLEAN，logical-memory-v1 追加字段）
  function controlToggleHtml(controlId) {
    if (!API) return '';
    var def = D.fieldDef(controlId);
    if (!def) return '';
    var f = state.fields[controlId];
    var editable = canEditField(controlId) && f && !f.unable;
    var on = f && (f.value === true || f.value === 'true');
    var off = f && (f.value === false || f.value === 'false');
    var name = 'ctl-' + controlId.replace(/[^a-z0-9-]/gi, '-');
    var dis = editable ? '' : ' disabled';
    return '<div class="lm-control-row" data-control-row="' + escapeHtml(controlId) + '">' +
      '<span class="lm-answer-kind">' + escapeHtml(def.label || controlId) + '</span>' +
      '<span role="radiogroup" aria-label="' + escapeHtml(def.label || controlId) + '">' +
      '<label><input type="radio" name="' + name + '" value="true" data-control-field="' + escapeHtml(controlId) + '"' + (on ? ' checked' : '') + dis + '> 已施测</label>' +
      '<label><input type="radio" name="' + name + '" value="false" data-control-field="' + escapeHtml(controlId) + '"' + (off ? ' checked' : '') + dis + '> 未施测</label>' +
      '</span></div>';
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
    var recordLabel = API ? API.recordId : 'rec-lm-01';
    var versionLabel = API ? ('LOGICAL-MEMORY v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—')) : 'LOGICAL-MEMORY v1 · 规则版本 ad-course-logical-memory-v1';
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
        ? '患者端：仅采集即时回忆与延时回忆（30 分钟后）的实际复述（填空 + 患者语音录音），不显示故事正文与评分。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端按 SRC-01 p21–22 记录故事/主题单元人工评分、实际复述与正式得分，暂存并提交复核。';
    }
    if (acc.key === 'staff_mmse') return '有效操作 READ（缺少 ASSESS）：LOGICAL-MEMORY 字段只读，editableFieldIds 为空；绕过前端写入返回 403 FORBIDDEN。';
    return '未获 rec-lm-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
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

  // ---------- 语音录制 + 语音转文字（患者端即时/延时复述，同步给评分端与复核端） ----------
  var MIC_SVG = '<svg class="lm-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>';
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }
  function readPatientVoiceMap() {
    try { var raw = localStorage.getItem(VOICE_KEY); var data = raw ? JSON.parse(raw) : null; return data && typeof data === 'object' ? data : {}; } catch (e) { return {}; }
  }
  function writePatientVoiceMap(map) { try { localStorage.setItem(VOICE_KEY, JSON.stringify(map)); return true; } catch (e) { return false; } }
  function persistPatientVoice(fieldId) {
    var v = voices[fieldId];
    if (!v) return;
    var map = readPatientVoiceMap();
    var record = { name: v.name, source: v.source, transcript: v.transcript || '', dataUrl: v.dataUrl || '', savedAt: '2026-12-16 11:05' };
    map[fieldId] = record;
    if (!writePatientVoiceMap(map)) { record.dataUrl = ''; map[fieldId] = record; writePatientVoiceMap(map); }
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
    var editable = canEditField(fieldId) && !fieldOf(fieldId).unable;
    var label = recording ? '停止录音' : (hasVoice ? '重新录音' : '语音输入');
    return '<button type="button" class="button lm-voice-btn' + (recording ? ' is-recording' : '') +
      '" data-action="voice" data-field="' + fieldId + '"' + (editable ? '' : ' disabled') +
      ' aria-pressed="' + (recording ? 'true' : 'false') + '">' + MIC_SVG + label + '</button>';
  }
  function voicePanelHtml(fieldId) {
    var recording = !!recordings[fieldId];
    var voice = voices[fieldId];
    if (!recording && !voice) return '';
    if (recording) {
      return '<div class="lm-voice-info is-recording" role="status"><span class="lm-rec-dot" aria-hidden="true"></span>正在录音… 请复述您记得的故事内容，完成后点击「停止录音」。</div>';
    }
    var statusText = voice.source === '模拟录音' ? '录音完成（模拟录音）' : '录音已保存';
    return '<div class="lm-voice-info">' +
      '<div class="row between"><span class="lm-badge ok">' + statusText + '</span><span class="hint">' + escapeHtml(voice.name) + '</span></div>' +
      (voice.url ? '<audio class="lm-voice-audio" controls preload="none" src="' + escapeHtml(voice.url) + '"></audio>' : '') +
      '<div class="lm-stt"><span class="lm-answer-kind">语音转文字（STT 接口预留，当前为示例转写）</span>' +
      '<p class="lm-stt-text">' + escapeHtml(voice.transcript || '正在识别…') + '</p></div>' +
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
      url: url, name: 'lm-voice-' + fieldId.replace(/[^a-z0-9]+/gi, '-') + '.webm',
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
          '语音转文字（STT 接口预留，当前为示例转写）：已填入「' + D.fieldLabel(fieldId) + '」，可继续修改；' +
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
    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      try { rec.mediaRecorder.stop(); return; } catch (e) { /* fallthrough */ }
    }
    stopStream(rec.stream);
    finishVoice(fieldId);
  }
  function toggleVoice(fieldId) {
    var f = state.fields[fieldId];
    if (!f || f.unable || !canEditField(fieldId)) return;
    if (recordings[fieldId]) { stopRecording(fieldId); return; }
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
    var head = '<div class="row between"><span class="lm-answer-kind">患者原录音</span>' +
      (rec ? '<span class="lm-badge ok">' + (rec.source === '模拟录音' ? '患者录音（模拟）' : '患者原录音已同步') + '</span>'
        : '<span class="lm-badge empty">尚未收到患者录音</span>') +
      '<span class="row" style="gap:8px"><span class="hint">' + escapeHtml(rec ? rec.name : '') + '</span>' +
      '<button type="button" class="link" data-action="sync-patient-voice" data-field="' + fieldId + '">刷新</button></span></div>';
    if (!rec) {
      return '<div class="lm-voice-info lm-patient-voice is-empty" id="lm-patient-voice-' + fieldId + '">' + head +
        '<p class="hint">患者端（lm-form-patient.html）完成语音输入并提交后，这里会显示患者的原录音与录音转文字。</p></div>';
    }
    return '<div class="lm-voice-info lm-patient-voice" id="lm-patient-voice-' + fieldId + '">' + head +
      (rec.dataUrl ? '<audio class="lm-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>'
        : '<p class="hint">未保存音频文件，仅保留转写。</p>') +
      '<div class="lm-stt"><span class="lm-answer-kind">录音转文字（患者端转写）</span>' +
      '<p class="lm-stt-text">' + escapeHtml(rec.transcript || (valueOf(fieldId) || '—')) + '</p></div></div>';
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
      state.feedback = { type: 'info', text: '语音转写（示例，STT 接口预留）：已填入「' + D.fieldLabel(fieldId) + '」，可继续修改。' };
      render();
    });
  }

  // ---------- 通用字段控件 ----------
  function fieldIdAttr(id) { return 'field-' + id.replace(/[^a-z0-9-]/gi, '-'); }
  function rowIdAttr(id) { return 'row-' + id.replace(/[^a-z0-9-]/gi, '-'); }
  function invalidClass(id) { return state.invalid.indexOf(id) >= 0 ? ' lm-row-invalid' : ''; }
  function inputHtml(fieldId, placeholder) {
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<input id="' + fieldIdAttr(fieldId) + '" type="text" data-text="' + fieldId + '" maxlength="2000" value="' +
      escapeHtml(f.unable ? '' : valueOf(fieldId)) + '" placeholder="' + escapeHtml(placeholder || '') + '"' + dis + '>';
  }
  function textareaHtml(fieldId, placeholder) {
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<textarea id="' + fieldIdAttr(fieldId) + '" data-spoken="' + fieldId + '" maxlength="2000" placeholder="' + escapeHtml(placeholder || '') + '"' + dis + '>' +
      escapeHtml(f.unable ? '' : valueOf(fieldId)) + '</textarea>';
  }
  function numberHtml(fieldId) {
    var def = D.fieldDef(fieldId) || {};
    var f = fieldOf(fieldId);
    var dis = canEditField(fieldId) && !f.unable ? '' : ' disabled';
    return '<input id="' + fieldIdAttr(fieldId) + '" type="number" min="' + (def.min != null ? def.min : 0) +
      '" max="' + (def.max != null ? def.max : 999) + '" step="1" inputmode="numeric" data-number="' + fieldId +
      '" value="' + escapeHtml(f.unable ? '' : valueOf(fieldId)) + '"' + dis + '>';
  }
  function unableLabelHtml(fieldId, text) {
    var f = fieldOf(fieldId);
    return '<label class="lm-unable"><input type="checkbox" data-unable-field="' + fieldId + '"' +
      (f.unable ? ' checked' : '') + (canEditField(fieldId) ? '' : ' disabled') + '> ' + (text || '无法完成') + '</label>';
  }
  function spokenBlockHtml(phaseKey, label, placeholder, scoredPanel) {
    var id = D.spokenField(phaseKey);
    if (!fieldApplicable(id)) return '';
    var parts = '<div class="lm-spoken"><div class="lm-spoken-label"><span class="lm-answer-kind">' + escapeHtml(label) + '</span></div>';
    if (scoredPanel) parts += patientVoicePanelHtml(id);
    parts += '<div class="lm-answer-line">' + textareaHtml(id, placeholder) + (PATIENT ? voiceBtnHtml(id) : '') + '</div>';
    if (scoredPanel) {
      parts += '<div class="row"><button type="button" class="link" data-action="voice-fill" data-field="' + id + '">语音输入（示例转写）</button>' + unableLabelHtml(id) + '</div>';
    } else {
      parts += '<div class="row">' + unableLabelHtml(id) + '</div>' + voicePanelHtml(id);
    }
    parts += '</div>';
    return parts;
  }

  // ---------- 患者端 ----------
  function patientSectionsHtml() {
    var html = '<section class="panel stack"><p class="lm-patient-tip">本测验包含「即时回忆」与「延时回忆（30 分钟后）」两部分。请听医生朗读故事后，尽可能完整地说出或写下您记得的内容（可用键盘填写，也可点击「语音输入」录音）。</p></section>';
    var played = readStoryPlayed();
    var immediate = '<div class="lm-instruction"><p>' + escapeHtml(D.PHASES[0].patientInstruction) + '</p></div>' +
      '<div class="lm-story-card"><div class="row between"><span class="lm-answer-kind">医生朗读故事（不显示文字，只朗读一遍）</span>' +
      '<button type="button" class="button primary lm-story-btn' + (played ? ' is-played' : '') + '" data-action="play-story" data-phase="immediate"' +
      (played || !canEdit() ? ' disabled' : '') + '>' + (played ? '▶ 已播放（仅朗读一遍）' : '🔊 播放医生朗读故事') + '</button></div>' +
      '<p class="hint">' + (played ? '故事已朗读，不能重复播放。' : '点击后医生朗读故事（TTS 接口预留）；标准施测只朗读一遍，请仔细聆听。') + '</p></div>' +
      controlToggleHtml('logical_memory.immediate.administered') +
      spokenBlockHtml('immediate', '实际复述（即时回忆，填空或语音输入）', '请写下您记得的故事内容');
    html += '<section class="panel stack lm-section lm-patient-section" id="lm-immediate" aria-labelledby="lm-immediate-title">' +
      '<div class="lm-section-head"><h2 id="lm-immediate-title">一、即时回忆</h2><span class="lm-range code" id="lm-immediate-count"></span></div>' +
      immediate + '</section>';
    var delayed = '<div class="lm-instruction"><p>' + escapeHtml(D.PHASES[1].patientInstruction) + '</p></div>' +
      '<p class="hint">请在首次朗读故事约 30 分钟后进行；此时不再重复朗读故事。</p>' +
      controlToggleHtml('logical_memory.delayed.administered') +
      spokenBlockHtml('delayed', '实际复述（延时回忆，填空或语音输入）', '请写下您 30 分钟后记得的故事内容');
    html += '<section class="panel stack lm-section lm-patient-section" id="lm-delayed" aria-labelledby="lm-delayed-title">' +
      '<div class="lm-section-head"><h2 id="lm-delayed-title">二、延时回忆（30 分钟后）</h2><span class="lm-range code" id="lm-delayed-count"></span></div>' +
      delayed + '</section>';
    return html;
  }

  // ---------- 评分端 ----------
  function storyCardHtml() {
    var played = readStoryPlayed();
    return '<section class="panel stack lm-section" id="lm-story" aria-labelledby="lm-story-title">' +
      '<div class="lm-section-head"><h2 id="lm-story-title">故事与施测说明</h2><span class="lm-range code">SRC-01 p21–22 · 故事只朗读一遍</span></div>' +
      '<div class="lm-story-card">' +
      '<div class="row between"><span class="lm-answer-kind">故事正文（主试朗读）</span>' +
      '<span class="row"><span class="lm-badge ' + (played ? 'ok' : 'empty') + '">患者端故事朗读：' + (played ? '已播放（仅一遍）' : '未播放') + '</span>' +
      '<button type="button" class="link" data-action="speak-story">朗读故事（TTS 接口预留）</button></span></div>' +
      '<p class="lm-story-text">' + escapeHtml(D.STORY_TEXT) + '</p>' +
      '<p class="hint">来源 SRC-01 p21–22「逻辑记忆测试」。即时回忆与延时回忆（30 分钟后）使用同一故事；故事单元 25 项每答对 1 项 1 分（满分 25 分）；主题单元 8 项为专业观察记录，不计入正式得分。</p>' +
      '<p class="hint">争议项：故事正文结尾写“看电视”，计分表/主题单元写“看老电影”；保留原话与人工分，暂缓自动判定（D13–D14）。</p>' +
      '</div></section>';
  }
  function storyUnitRowHtml(phaseKey, unit) {
    var id = D.storyScore(phaseKey, unit.no);
    var f = fieldOf(id);
    return '<div class="lm-unit-row' + invalidClass(id) + '" id="' + rowIdAttr(id) + '">' +
      '<span class="lm-unit-name"><span class="lm-no">' + unit.no + '</span><span>' + escapeHtml(unit.key) +
      '<span class="lm-unit-principle">' + escapeHtml(unit.principle) + '</span></span></span>' +
      '<span class="row" style="gap:6px">' + '<span class="lm-unit-score">' + numberHtml(id) + ' 分</span>' +
      unableLabelHtml(id, '无法') + '</span></div>';
  }
  function themeRowHtml(phaseKey, unit) {
    var id = D.themeMark(phaseKey, unit.no);
    return '<div class="lm-theme-row' + invalidClass(id) + '" id="' + rowIdAttr(id) + '">' +
      '<div class="row between"><span class="lm-unit-name"><span class="lm-no">' + unit.no + '</span>' + escapeHtml(unit.label) + '</span>' +
      '<span class="lm-eval-tag">医生评价</span></div>' +
      '<label class="lm-theme-fill"><span class="hint">医生填空</span>' +
      inputHtml(id, '请填写医生评价') + '</label></div>';
  }
  function scoredPhaseHtml(phase) {
    var key = phase.key;
    var units = D.STORY_UNITS.map(function (u) { return storyUnitRowHtml(key, u); }).join('');
    var themes = D.THEME_UNITS.map(function (u) { return themeRowHtml(key, u); }).join('');
    var totalId = D.storyTotal(key), themeTotalId = D.themeTotal(key);
    return '<section class="panel stack lm-section" id="lm-' + key + '" aria-labelledby="lm-' + key + '-title">' +
      '<div class="lm-section-head"><h2 id="lm-' + key + '-title">' + (key === 'immediate' ? '一、即时回忆' : '二、延时回忆（30 分钟后）') + '</h2>' +
      '<span class="lm-range code" id="lm-' + key + '-count"></span></div>' +
      '<div class="lm-instruction"><p>' + escapeHtml(phase.instruction) + '</p></div>' +
      controlToggleHtml('logical_memory.' + key + '.administered') +
      spokenBlockHtml(key, '实际复述（按原话记录）', '记录受试者实际复述的故事内容', true) +
      '<div class="lm-section-head"><h3>故事单元评分（25 项 · 每项 0/1 分）</h3><span class="hint">原表「故事单元 / 评分原则」逐项人工评分</span></div>' +
      '<div class="lm-unit-grid">' + units + '</div>' +
      '<div class="lm-score-row"><label for="' + fieldIdAttr(totalId) + '">故事单元得分' + numberHtml(totalId) + ' / 25</label>' +
      '<button type="button" class="link" data-action="fill-story-total" data-phase="' + key + '">按 25 项得分合计填入</button>' + unableLabelHtml(totalId) + '</div>' +
      '<div class="lm-section-head"><h3>主题单元（8 项 · 医生评价／医生填空，专业观察记录，不计入正式得分）</h3></div>' +
      '<div class="lm-grid" style="display:grid;gap:8px">' + themes + '</div>' +
      '<div class="lm-score-row"><label for="' + fieldIdAttr(themeTotalId) + '">主题单元得分' + numberHtml(themeTotalId) + ' / 25</label>' +
      '<span class="lm-helper">保留人工记录；主题小计折算口径待确认，不计入正式得分。</span>' + unableLabelHtml(themeTotalId) + '</div>' +
      '</section>';
  }
  function scoredSectionsHtml() {
    var html = storyCardHtml();
    html += D.PHASES.map(scoredPhaseHtml).join('');
    html += '<section class="panel stack lm-section" id="lm-referred" aria-labelledby="lm-referred-title">' +
      '<div class="lm-section-head"><h2 id="lm-referred-title">正式得分</h2><span class="lm-range code">原表页脚 · 满分 25</span></div>' +
      '<div class="lm-score-row"><label for="' + fieldIdAttr(D.REPORTED_FIELD) + '">逻辑记忆正式得分' + numberHtml(D.REPORTED_FIELD) + ' / 25</label>' +
      '<button type="button" class="link" data-action="fill-reported">按延时故事单元得分填入</button>' + unableLabelHtml(D.REPORTED_FIELD) + '</div>' +
      '<p class="hint">原件只取延时故事单元（25 分）；即时与主题分开，争议项由评定者判定，缺项留空。</p>' +
      '<p class="hint">受教育年限节点（异常 ≤ 节点）：≥16 年 ≤8 分；8–15 年 ≤4 分；≤7 年 ≤2 分（示例评分参考：受教育 12 年，异常 ≤4 分）。</p>' +
      '</section>';
    return html;
  }

  // ---------- 表单 / 侧栏 / 渲染 ----------
  function sectionIds() {
    return PATIENT
      ? [['lm-immediate', '即时回忆'], ['lm-delayed', '延时回忆']]
      : [['lm-story', '故事与施测说明'], ['lm-immediate', '即时回忆'], ['lm-delayed', '延时回忆（30 分钟后）'], ['lm-referred', '正式得分']];
  }
  function phaseProgress(key) {
    var ids = [D.spokenField(key)];
    if (!PATIENT) {
      D.STORY_UNITS.forEach(function (u) { ids.push(D.storyScore(key, u.no)); });
      ids.push(D.storyTotal(key));
    }
    return ids.filter(fieldFilled).length + ' / ' + ids.length;
  }
  function finalHintText() {
    var missing = requiredFields().length - filledCount();
    var resubmit = state.status === 'RETURNED';
    if (missing > 0) {
      return PATIENT
        ? '还有 ' + missing + ' 项未完成，全部填写后才能' + (resubmit ? '重新提交' : '提交给医生') + '。'
        : '还有 ' + missing + ' 项未完成（实际复述、故事单元评分、小计或正式得分），整份填完后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '即时与延时回忆均已填写，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '必填项目已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function totalsCardHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>说明</h3><p class="hint">本页仅采集您的实际复述；故事单元、主题单元与得分由医生在评分端记录。</p></div>';
    }
    var rows = [
      ['即时故事单元', D.storyTotal('immediate')],
      ['即时主题单元', D.themeTotal('immediate')],
      ['延时故事单元', D.storyTotal('delayed')],
      ['延时主题单元', D.themeTotal('delayed')],
      ['正式得分', D.REPORTED_FIELD]
    ].map(function (item) {
      var id = item[1], f = fieldOf(id);
      var text = f.unable ? '无法完成' : (valueOf(id) === '' ? '—' : valueOf(id) + ' / 25');
      return '<div><span>' + item[0] + '</span><strong id="lm-total-' + id.replace(/[^a-z0-9]/gi, '-') + '">' + escapeHtml(text) + '</strong></div>';
    }).join('');
    return '<div class="mmse-total-card"><h3>得分汇总</h3><div class="lm-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">正式得分取延时故事单元；受教育 ≥16 年节点 8、8–15 年 4、≤7 年 2。</p></div>';
  }
  function historyInlineHtml() {
    if (!state.history || !state.history.length) return '';
    var rows = state.history.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td>' + (h.status === 'RETURNED' ? '已退回' : (h.status === 'APPROVED' ? '已通过' : '待复核')) + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td><td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td></tr>';
    }).join('');
    return '<div class="mmse-history-inline"><h3>提交历史与退回原因</h3><div class="table-wrap"><table class="lm-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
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
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length + '" aria-valuenow="0" aria-label="LOGICAL-MEMORY 填写进度"><span class="progress-fill"></span></div>' +
      totalsCardHtml() + '<nav class="section-links" aria-label="表单章节">' + links + '</nav>' + preview + historyInlineHtml() + '</aside>';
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
    var sections = PATIENT ? patientSectionsHtml() : scoredSectionsHtml();
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel lm-final-submit" id="lm-final-submit"><div class="row between"><div><h2>量表总提交</h2><p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary lm-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel lm-final-submit is-done" id="lm-final-submit"><div class="row between"><div><h2>量表总提交</h2><p class="hint">' +
          (state.status === 'PENDING_REVIEW' ? '已提交待复核，如需修改请由复核页退回。' : (state.status === 'RETURNED' ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。' : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) +
          '</p></div>' + statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="lm-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p><div class="row">' + buttons + '</div></div>' +
      '<p class="hint" id="lm-form-hint">' + escapeHtml(finalHintText()) + '</p></section></form>';
  }
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 LOGICAL-MEMORY 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 LOGICAL-MEMORY 记录…</p>';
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
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-lm-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('逻辑记忆测试（LOGICAL-MEMORY）', PATIENT ? '请按医生提示完成即时回忆与 30 分钟后的延时回忆' : '逻辑记忆测试 · 即时回忆 / 延时回忆（30 分钟后）', statusBadgeHtml());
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
  function setText(selector, text) { var el = app.querySelector(selector); if (el) el.textContent = text; }
  function updateDerived() {
    if (!account().visible) return;
    var required = requiredFields();
    var done = filledCount();
    var percent = Math.round(done * 100 / required.length);
    setText('#score-percent', percent + '%');
    setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项');
    var bar = app.querySelector('#score-progress');
    if (bar) { bar.setAttribute('aria-valuenow', String(done)); bar.style.setProperty('--portion', String(done / required.length)); }
    D.PHASES.forEach(function (phase) {
      var text = phaseProgress(phase.key);
      setText('#lm-' + phase.key + '-count', text);
      setText('#lm-' + phase.key + '-link-count', text);
    });
    if (!PATIENT) {
      [D.storyTotal('immediate'), D.themeTotal('immediate'), D.storyTotal('delayed'), D.themeTotal('delayed'), D.REPORTED_FIELD].forEach(function (id) {
        var f = fieldOf(id);
        setText('#lm-total-' + id.replace(/[^a-z0-9]/gi, '-'), f.unable ? '无法完成' : (valueOf(id) === '' ? '—' : valueOf(id) + ' / 25'));
      });
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : buildPayload(), null, 2);
    } else {
      var ph = app.querySelector('#lm-form-hint');
      if (ph) ph.textContent = finalHintText();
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
  function buildPayload() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      var f = state.fields[id];
      if (!f) return;
      if (f.unable) { changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null }); return; }
      if (f.value === '' || f.value == null) return;
      var value = f.value;
      if (D.fieldType(id) === 'INTEGER') { var n = Number(value); if (!Number.isNaN(n)) value = n; }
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
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="lm-error-list">' +
      missing.slice(0, 40).map(function (id) {
        return '<li><a href="#' + (D.fieldType(id) === 'TEXT' ? fieldIdAttr(id) : rowIdAttr(id)) + '">' + escapeHtml(D.fieldLabel(id)) + '</a></li>';
      }).join('') +
      (missing.length > 40 ? '<li>…另有 ' + (missing.length - 40) + ' 项未完成</li>' : '') +
      '</ul><p class="hint" style="color:inherit">未填与「无法完成」分开记录；未填不能自动记为 0 分。</p>';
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
      state.feedback = { type: 'error', text: '提交被拦截：还有 ' + missing.length + ' 项未完成，请先补全（未填不能自动记为 0 分）。' };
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
    state.lastResponse = 'POST /api/scale-records/rec-lm-01/submissions\n\nREQUEST\n' + JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-lm-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
    state.returnLink = PATIENT ? { url: PATIENT_PORTAL_URL, label: '返回患者端 · 我的评估' } : { url: WORKBENCH_URL, label: '返回医生工作台 · 量表记录' };
    persistDraft();
    writeShared({ status: state.status, revision: state.revision, submissionId: state.submissionId, fields: sharedFieldsSnapshot(), history: state.history, returnReason: '', returnReviewer: '' });
    render();
  }

  // ---------- 统一接口模式（仅 changes；TEXT/INTEGER 归一化） ----------
  function applyApiEffective(actions) { apiAccount.actions = actions || []; apiAccount.canAssess = apiAccount.actions.indexOf('ASSESS') >= 0; apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0; }
  function applyApiEditable(ids) { apiEditable = {}; (ids || []).forEach(function (id) { apiEditable[id] = true; }); }
  function apiToDisplay(id, value) {
    if (value == null) return '';
    if (D.fieldType(id) === 'BOOLEAN') return value === true ? true : (value === false ? false : '');
    return String(value);
  }
  function apiEntryFor(id, f) {
    if (!f) return null;
    var occurrence = apiOccurrenceById[id] || 'default';
    if (f.unable) return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNABLE_TO_COMPLETE', value: null };
    var type = D.fieldType(id);
    var def = D.fieldDef(id) || {};
    var raw = f.value;
    // T-028 控制项（BOOLEAN）：是否施测以 ANSWERED 布尔提交
    if (type === 'BOOLEAN') {
      if (raw === true || raw === 'true') return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: true };
      if (raw === false || raw === 'false') return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: false };
      return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
    }
    if (type === 'INTEGER') {
      var text = String(raw == null ? '' : raw).trim();
      if (text === '') return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      var num = Number(text);
      if (!Number.isInteger(num) || (def.min != null && num < def.min) || (def.max != null && num > def.max)) {
        return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
      }
      return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: num };
    }
    var trimmed = String(raw == null ? '' : raw).trim().slice(0, 2000);
    if (trimmed === '') return { fieldId: id, occurrenceKey: occurrence, answerState: 'UNANSWERED', value: null };
    return { fieldId: id, occurrenceKey: occurrence, answerState: 'ANSWERED', value: trimmed };
  }
  function apiEntriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      // T-028 显示条件：未施测阶段的实际复述不发送（服务端 applyConditions 把旧值降为 NOT_APPLICABLE）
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
      if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; }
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
      var config = results[3];
      if (me && me.displayName) apiAccount.label = me.displayName;
      apiOccurrenceById = {};
      if (config && Array.isArray(config.fields)) {
        config.fields.forEach(function (cf) { if (cf && cf.fieldId) apiOccurrenceById[cf.fieldId] = cf.occurrenceKey || 'default'; });
      }
      apiDateLabel = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiPatientLabel = patient ? ((patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : '')) : (API.patientId ? '患者 ' + API.patientId : '—');
      applyApiDetail(detail);
      apiLoading = false;
      render();
    }).catch(function (error) { apiLoading = false; apiError = API.errorText(error); render(); });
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
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(VOICE_KEY);
      localStorage.removeItem(STORY_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }
  function setFeedbackAndRender(text, type) { state.feedback = { type: type || 'info', text: text }; render(); }
  function playPatientStory() {
    if (!canEdit() || readStoryPlayed()) return;
    markStoryPlayed();
    D.SPEECH.tts(D.STORY_TEXT);
    setFeedbackAndRender('正在播放医生朗读故事（仅朗读一遍）；请受试者听完后立即复述。', 'info');
  }
  function storyTotalFromMarks(phase) {
    if (!canEditField(D.storyTotal(phase))) return;
    var total = 0, any = false;
    D.STORY_UNITS.forEach(function (unit) {
      var v = String(valueOf(D.storyScore(phase, unit.no))).trim();
      if (v === '') return;
      any = true;
      total += Number(v) || 0;
    });
    if (!any) { setFeedbackAndRender('请先填写本轮 25 个故事单元得分。', 'info'); return; }
    setFieldValue(D.storyTotal(phase), String(Math.min(25, total)));
    setFeedbackAndRender('已按 25 个故事单元得分合计填入故事单元得分 ' + Math.min(25, total) + '；仍可人工修改。', 'info');
  }
  function fillReportedFromDelayed() {
    if (!canEditField(D.REPORTED_FIELD)) return;
    var v = String(valueOf(D.storyTotal('delayed'))).trim();
    if (v === '') { setFeedbackAndRender('请先填写延时回忆的故事单元得分。', 'info'); return; }
    setFieldValue(D.REPORTED_FIELD, v);
    setFeedbackAndRender('已按延时故事单元得分填入正式得分 ' + v + '；仍可人工修改。', 'info');
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (!canEdit()) return;
    if (el.dataset.controlField) {
      // T-028 显示条件控制项：是否施测（即时回忆／延时回忆）
      var cid = el.dataset.controlField;
      if (!canEditField(cid)) return;
      var cf = state.fields[cid];
      if (cf) {
        cf.value = el.value === 'true';
        cf.unable = false;
        if (cf.value === false && D.controlledBy) {
          D.controlledBy(cid).forEach(function (dep) {
            var df = state.fields[dep];
            if (df) { df.value = ''; df.unable = false; }
          });
        }
        state.dirty = true;
      }
      render();
      return;
    }
    if (el.dataset.unableField) {
      var uf = state.fields[el.dataset.unableField];
      if (uf) { uf.unable = el.checked; if (el.checked) uf.value = ''; state.dirty = true; }
      render();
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
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'play-story') { playPatientStory(); return; }
    if (action === 'speak-story') {
      var res = D.SPEECH.tts(D.STORY_TEXT);
      setFeedbackAndRender(res.ok ? '正在朗读故事（浏览器 TTS，接口预留）。故事标准施测只朗读一遍。' : '当前环境不支持语音播报（TTS 接口预留）。', 'info');
      return;
    }
    if (action === 'voice') { if (PATIENT) toggleVoice(btn.dataset.field); else voiceFillDemo(btn.dataset.field); return; }
    if (action === 'voice-fill') { voiceFillDemo(btn.dataset.field); return; }
    if (action === 'voice-clear') { clearVoice(btn.dataset.field); setFeedbackAndRender('已清除录音与语音转文字记录；回答文字保留，可继续修改。', 'info'); return; }
    if (action === 'sync-patient-voice') {
      var count = Object.keys(readPatientVoiceMap()).length;
      setFeedbackAndRender(count ? '已重新读取患者端录音与转写（当前共 ' + count + ' 项有患者录音）。' : '尚未收到患者端录音：请先在患者端完成语音输入。', 'info');
      return;
    }
    if (action === 'fill-story-total') { storyTotalFromMarks(btn.dataset.phase); return; }
    if (action === 'fill-reported') { fillReportedFromDelayed(); return; }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
  });
  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'lm-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
