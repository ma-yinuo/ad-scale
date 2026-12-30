/* MES（H8 记忆与执行功能量表）表单脚本（FE2）。
   两个版本共用本脚本与样式（外壳沿用 mmse-form.css，MES 补充样式见 mes-form.css）：
   - body[data-variant="patient"]：患者端，仅采集受试者口头作答（五轮实际复述 + 厨房物品流畅性词语），
     提供「朗读句子」（TTS 预留）、「语音输入」（STT 预留）与 30 秒流畅性计时；不显示评分；
   - body[data-variant="scored"]：评分端（scored），按 H8 原表逐项记录：学习回忆要点 0/1 与回合得分、
     厨房物品流畅性词语与得分、拍指矛盾刺激／敲-不敲 15 拍应答与判定及耗时、手指结构 5 动作左右手各次观察与评分、
     MES 总分；显示患者端原录音与转写；参考值按钮仅为界面辅助（人工可改、缺项留空）。
   字段、类型与规则版本取自 resources/scales/mes-v1.json（MES v1 / ad-course-mes-v1，148 字段）；
   题目文字、拍指序列与手指动作取自 SRC-01 p23–24 H8 与 SRC-04 p5–6 H8。
   URL 带 recordId 时启用 T-012 统一接口（mes-api.js），否则为本地演示（localStorage 共享）。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.MES;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? D.KEYS.patientDraft : D.KEYS.scoredDraft;
  var SHARED_KEY = D.KEYS.shared;
  var VOICE_KEY = D.KEYS.voice;
  var VIDEO_KEY = D.KEYS.video;
  var TOTAL_FIELD = D.TOTAL_FIELD;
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
  var API = window.MES_API && window.MES_API.enabled ? window.MES_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';

  // ---------- 字段分组（无法完成按组独立标记） ----------
  function unitFieldsOf(roundKey) { return D.UNITS.map(function (u) { return D.unitField(roundKey, u.no); }); }
  function tapFieldsOf(key) {
    var list = ['mes.' + key + '.elapsed_seconds', 'mes.' + key + '.score'];
    for (var i = 1; i <= 15; i++) {
      var no = pad(i);
      list.push(D.tapResponseField(key, no), D.tapErrorField(key, no));
    }
    return list;
  }
  var GROUPS = {};
  D.RECALL_ROUNDS.forEach(function (r) {
    GROUPS[r.key] = [D.recallField(r.key, 'score'), D.recallField(r.key, 'spoken')].concat(unitFieldsOf(r.key));
  });
  GROUPS.fluency = [D.FLUENCY.wordsField, D.FLUENCY.scoreField];
  D.TAPPING.forEach(function (t) { GROUPS[t.key] = tapFieldsOf(t.key); });
  function motorSideGroup(actionKey, side) {
    return [D.motorAttemptsField(actionKey, side), D.motorScoreField(actionKey, side)];
  }

  function blankFields() {
    var fields = {};
    D.ALL_FIELDS.forEach(function (id) { fields[id] = { value: '', value2: '', unable: false, emptyList: false }; });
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
      if (!f.unable && !f.emptyList && (f.value === '' || f.value == null) && (f.value2 === '' || f.value2 == null)) return;
      out[id] = { value: f.value == null ? '' : f.value, value2: f.value2 == null ? '' : f.value2, unable: !!f.unable, emptyList: !!f.emptyList };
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
        state.fields[id].value2 = src.value2 == null ? '' : src.value2;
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
  var recordings = {};
  var voices = {};
  if (PATIENT) restorePatientVoices();

  // 患者端流畅性 30 秒计时（对齐 MoCA 词语流畅性：开始录音自动计时，停止录音暂停，重新录音重置）
  var fluencyTimer = { remaining: D.FLUENCY.seconds, interval: null, running: false };
  function formatClock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function timerStatusText() {
    if (fluencyTimer.running) return '正在计时…';
    if (fluencyTimer.remaining < D.FLUENCY.seconds) return '录音已停止，计时暂停；重新录音将重置为 00:30。';
    return '点击下方「语音输入」开始录音并自动计时 30 秒；重新录音会重置计时。';
  }
  function updateTimerDom() {
    if (!PATIENT) return;
    var el = app.querySelector('#mes-fluency-timer');
    if (el) el.textContent = formatClock(fluencyTimer.remaining);
    var bar = app.querySelector('#mes-fluency-progress');
    if (bar) {
      bar.style.setProperty('--portion', (fluencyTimer.remaining / D.FLUENCY.seconds).toFixed(3));
      var wrap = bar.closest('.progress');
      if (wrap) wrap.setAttribute('aria-valuenow', String(fluencyTimer.remaining));
    }
    var statusEl = app.querySelector('#mes-fluency-timer-status');
    if (statusEl) statusEl.textContent = timerStatusText();
    var card = app.querySelector('#mes-fluency-timer-card');
    if (card) card.classList.toggle('is-running', fluencyTimer.running);
  }
  function startFluencyTimer() {
    if (fluencyTimer.interval) { clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; }
    fluencyTimer.remaining = D.FLUENCY.seconds;
    fluencyTimer.running = true;
    fluencyTimer.interval = setInterval(function () {
      if (fluencyTimer.remaining > 0) fluencyTimer.remaining -= 1;
      if (fluencyTimer.remaining <= 0) {
        clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; fluencyTimer.running = false;
        if (recordings[D.FLUENCY.wordsField]) stopRecording(D.FLUENCY.wordsField);
        else updateTimerDom();
        return;
      }
      updateTimerDom();
    }, 1000);
    updateTimerDom();
  }
  function stopFluencyTimer() {
    if (fluencyTimer.interval) { clearInterval(fluencyTimer.interval); fluencyTimer.interval = null; }
    fluencyTimer.running = false;
    updateTimerDom();
  }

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
  function fieldOf(id) { return state.fields[id]; }
  function hasValue(id) {
    var f = state.fields[id];
    if (!f) return false;
    if (f.unable || f.emptyList) return true;
    return (f.value !== '' && f.value != null) || (f.value2 !== '' && f.value2 != null);
  }
  function isFilled(id) {
    var f = state.fields[id];
    if (!f) return false;
    if (f.unable) return true;
    var type = D.fieldType(id);
    if (type === 'TEXTS') return f.emptyList || D.parseWords(f.value).length > 0;
    if (type === 'RECORDS') return String(f.value || '').trim() !== '' || String(f.value2 || '').trim() !== '';
    return String(f.value == null ? '' : f.value).trim() !== '';
  }
  function requiredFields() { return PATIENT ? D.PATIENT_REQUIRED_FIELDS : D.SCORED_REQUIRED_FIELDS; }
  function filledCount() { return requiredFields().filter(isFilled).length; }
  function removeInvalid(id) {
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
  }
  function groupUnable(key) {
    var list = GROUPS[key] || [];
    return list.length > 0 && list.every(function (id) { var f = state.fields[id]; return f && f.unable; });
  }
  function setGroupUnable(key, checked) {
    (GROUPS[key] || []).forEach(function (id) {
      var f = state.fields[id];
      if (!f) return;
      if (API && !apiEditable[id]) return;
      f.unable = !!checked;
      if (checked) { f.value = ''; f.value2 = ''; f.emptyList = false; }
      removeInvalid(id);
    });
    state.dirty = true;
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
    var filler = API ? (apiAccount.label || '当前账号') : (PATIENT ? '患者自填（示例患者甲 · P-001）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API ? (apiPatientLabel || '—') : '示例患者甲 · P-001';
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-16';
    var recordLabel = API ? API.recordId : D.SCALE.recordId;
    var versionLabel = API ? ('MES v' + (apiScaleVersion || '?')) : ('MES v' + D.SCALE.version);
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(patientLabel) + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(dateLabel) + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(recordLabel) + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>' + escapeHtml(versionLabel) + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>版本号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + escapeHtml(filler) + '</dd></div>' +
      '</dl></section>';
  }
  function demoSummary(acc) {
    if (acc.key === 'zhang') {
      return PATIENT
        ? '患者端：仅采集受试者口头作答（五轮实际复述 + 厨房物品词语），含朗读句子（TTS 预留）、语音输入（STT 预留）与 30 秒流畅性计时；不显示评分。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端按 H8 原表逐项记录（要点 0/1、回合得分、流畅性、拍指 15 拍应答与判定、手指结构左右手观察与评分、MES 总分），暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（缺少 ASSESS）：MES 全部字段 requiresAssess，editableFieldIds 为空；绕过前端写入（含 mes.total_score）返回 403 FORBIDDEN（P1-03 / UC-03）。';
    }
    return '未获 rec-mes-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
  }
  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生）'],
      ['staff_mmse', 'staff_mmse（医务录入）'],
      ['li', 'li（家属 · 未获该记录授权）']
    ];
    return '<section class="notice mmse-demo" aria-label="账号切换">' +
      '<div class="row between"><label class="field" for="demo-account">账号' +
      '<select id="demo-account">' + options.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row"><button type="button" class="link" data-action="reset-demo">重置</button></div></div></section>';
  }

  // ---------- 通用控件 ----------
  var MIC_SVG = '<svg class="mes-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>';

  function intInputHtml(id, extraAttr, labelSuffix) {
    var def = D.fieldDef(id) || {};
    var f = fieldOf(id) || { value: '', unable: false };
    var dis = (canEditField(id) && !f.unable) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<input id="field-' + id.replace(/[^a-z0-9-]/gi, '-') + '" type="number" min="' + (def.min != null ? def.min : 0) + '" max="' + (def.max != null ? def.max : 1000) +
      '" step="1" inputmode="numeric" data-int="' + id + '" value="' + escapeHtml(f.value) + '"' + extraAttr +
      (invalid ? ' aria-invalid="true"' : '') + dis + '>' + (labelSuffix || '');
  }
  function textareaHtml(id, placeholder, rows) {
    var f = fieldOf(id) || { value: '', unable: false };
    var dis = (canEditField(id) && !f.unable) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<textarea id="field-' + id.replace(/[^a-z0-9-]/gi, '-') + '" data-text="' + id + '" placeholder="' + escapeHtml(placeholder) + '"' +
      (rows ? ' rows="' + rows + '"' : '') + (invalid ? ' aria-invalid="true"' : '') + dis + '>' + escapeHtml(f.value) + '</textarea>';
  }
  function textsAreaHtml(id, placeholder) {
    var f = fieldOf(id) || { value: '', unable: false };
    var dis = (canEditField(id) && !f.unable && !f.emptyList) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<textarea id="field-' + id.replace(/[^a-z0-9-]/gi, '-') + '" data-texts="' + id + '" placeholder="' + escapeHtml(placeholder) + '"' +
      (invalid ? ' aria-invalid="true"' : '') + dis + '>' + escapeHtml(f.value) + '</textarea>';
  }
  function segHtml(id, options, disabled) {
    var f = fieldOf(id) || { value: '', unable: false };
    var dis = (disabled || f.unable || !canEditField(id)) ? ' disabled' : '';
    var name = 'seg-' + id.replace(/[^a-z0-9-]/gi, '-');
    return '<span class="mes-seg" role="group" id="seg-' + id.replace(/[^a-z0-9-]/gi, '-') + '">' + options.map(function (opt) {
      var val = String(opt[0]);
      var cls = opt[2] || (val === '0' ? 'is-no' : 'is-ok');
      return '<label class="' + cls + '">' +
        '<input type="radio" name="' + name + '" value="' + escapeHtml(val) + '" data-set-radio="' + id + '"' +
        (String(f.value) === val ? ' checked' : '') + dis + '><span>' + escapeHtml(opt[1]) + '</span></label>';
    }).join('') + '</span>';
  }
  function unitOptions() { return [[1, '1 完全正确', 'is-ok'], [0, '0 未得分', 'is-no']]; }
  function motorOptions() { return D.MOTOR_OPTIONS.map(function (o) { return [o[0], o[1], o[0] === 0 ? 'is-no' : 'is-ok']; }); }
  function tapErrorOptions() { return [['正确', '正确', 'is-ok'], ['错误', '错误', 'is-no']]; }
  function unableCheckHtml(id) {
    var f = fieldOf(id) || { value: '', unable: false };
    var dis = canEditField(id) ? '' : ' disabled';
    return '<label class="mes-unable"><input type="checkbox" data-unable-field="' + id + '"' + (f.unable ? ' checked' : '') + dis + '> 无法完成</label>';
  }
  function groupUnableCheckHtml(key, label) {
    var dis = canEdit() ? '' : ' disabled';
    return '<label class="mes-unable"><input type="checkbox" data-unable-group="' + key + '"' + (groupUnable(key) ? ' checked' : '') + dis + '> ' + escapeHtml(label || '本项无法完成') + '</label>';
  }
  // 患者端每字段无法完成（未评分版只记录原答）
  function patientUnableCheckHtml(id) {
    return unableCheckHtml(id);
  }
  function patientVoiceBtnHtml(id) {
    var recording = !!recordings[id];
    var hasVoice = !!voices[id];
    var f = fieldOf(id);
    var editable = f ? (canEditField(id) && !f.unable) : canEdit();
    var label = recording ? '停止录音' : (hasVoice ? '重新录音' : '语音输入');
    return '<button type="button" class="button mes-voice-btn' + (recording ? ' is-recording' : '') +
      '" data-action="voice" data-field="' + id + '"' + (editable ? '' : ' disabled') +
      ' aria-pressed="' + (recording ? 'true' : 'false') + '">' + MIC_SVG + label + '</button>';
  }
  function voicePanelHtml(id) {
    var recording = !!recordings[id];
    var voice = voices[id];
    if (!recording && !voice) return '';
    if (recording) {
      return '<div class="mes-voice-info is-recording" role="status"><span class="mes-rec-dot" aria-hidden="true"></span>' +
        '正在录音… 请说出您的回答，完成后点击「停止录音」。</div>';
    }
    var statusText = voice.source === '模拟录音' ? '录音完成（模拟录音）' : '录音已保存';
    return '<div class="mes-voice-info">' +
      '<div class="row between"><span class="mes-badge ok">' + statusText + '</span><span class="hint">' + escapeHtml(voice.name) + '</span></div>' +
      (voice.url ? '<audio class="mes-voice-audio" controls preload="none" src="' + escapeHtml(voice.url) + '"></audio>' : '') +
      '<div class="mes-stt"><span class="mes-answer-kind">语音转文字（示例转写）</span>' +
      '<p class="mes-stt-text">' + escapeHtml(voice.transcript || '正在识别…') + '</p></div>' +
      '<div class="row between"><span class="hint">转写已填入上方回答，可继续修改；再次点击「重新录音」可替换。</span>' +
      (canEditField(id) ? '<button type="button" class="link" data-action="voice-clear" data-field="' + id + '">清除录音</button>' : '') + '</div>' +
      '</div>';
  }
  // 评分端：患者原录音（按字段同步显示）
  function patientVoicePanelHtml(id) {
    if (PATIENT) return '';
    var rec = readPatientVoice(id);
    var head = '<div class="row between"><span class="mes-answer-kind">患者原录音</span>' +
      (rec
        ? '<span class="mes-badge ok">' + (rec.source === '模拟录音' ? '患者录音（模拟）' : '患者原录音已同步') + '</span>'
        : '<span class="mes-badge empty">尚未收到患者录音</span>') +
      '<span class="row" style="gap:8px"><span class="hint">' + escapeHtml(rec ? rec.name : '') + '</span>' +
      '<button type="button" class="link" data-action="sync-patient-voice" data-field="' + id + '">刷新</button></span></div>';
    if (!rec) {
      return '<div class="mes-voice-info mes-patient-voice is-empty" id="mes-patient-voice-' + id.replace(/[^a-z0-9-]/gi, '-') + '">' + head +
        '</div>';
    }
    return '<div class="mes-voice-info mes-patient-voice" id="mes-patient-voice-' + id.replace(/[^a-z0-9-]/gi, '-') + '">' + head +
      (rec.dataUrl ? '<audio class="mes-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>' : '') +
      '<div class="mes-stt"><span class="mes-answer-kind">录音转文字（患者端转写）</span>' +
      '<p class="mes-stt-text">' + escapeHtml(rec.transcript || '—') + '</p></div></div>';
  }

  // ---------- 患者端拍指 / 手指结构视频（相册上传或拍摄录制，同步评分端与复核端） ----------
  var VIDEO_ITEMS = [
    { id: 'mes.conflict.video', title: '拍指 · 矛盾刺激' },
    { id: 'mes.go_no_go.video', title: '拍指 · 敲-不敲' },
    { id: 'mes.motor.video', title: '手指结构（5 个连续动作）' }
  ];
  var videoInfo = {};
  var videoCounter = { n: 0 };
  var videoDialog = null;
  var videoCapture = null;
  var ALBUM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3"></rect><circle cx="8.5" cy="9.5" r="1.6"></circle><path d="M4 16.5l4.8-4.2 3.6 3.2 3-2.6L20 17"></path></svg>';
  var CAMERA_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"></rect><path d="M15.5 10.5l5.5-3v9l-5.5-3z"></path></svg>';
  function safeVideoId(id) { return String(id).replace(/[^a-z0-9-]/gi, '-'); }
  function readPatientVideoMap() {
    try {
      var raw = localStorage.getItem(VIDEO_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data === 'object' ? data : {};
    } catch (e) { return {}; }
  }
  function writePatientVideoMap(map) {
    try { localStorage.setItem(VIDEO_KEY, JSON.stringify(map)); return true; } catch (e) { return false; }
  }
  function readPatientVideo(id) {
    if (API) {
      var attachment = state.fields[id];
      return attachment && attachment.value
        ? { name: patientVideoTitle(id), dataUrl: '/api/attachments/' + encodeURIComponent(attachment.value) + '/content' }
        : null;
    }
    var map = readPatientVideoMap();
    var rec = map[id];
    var live = videoInfo[id] || {};
    if (rec) {
      if (!rec.dataUrl && live.url) rec = Object.assign({}, rec, { dataUrl: live.url });
      return rec;
    }
    if (live.url) return { name: live.name || '', source: live.source || '', dataUrl: live.url, savedAt: '' };
    return null;
  }
  function persistPatientVideo(id, record) {
    var map = readPatientVideoMap();
    map[id] = record;
    if (!writePatientVideoMap(map)) {
      record = Object.assign({}, record, { dataUrl: '', savedAt: record.savedAt || '' });
      map[id] = record;
      writePatientVideoMap(map);
    }
    return record;
  }
  function patientVideoBlockHtml(id, title, hintText) {
    var rec = readPatientVideo(id);
    var info = videoInfo[id] || {};
    var canChange = canChangeVideo(id) && !apiWriting && !apiSubmitting;
    var uploaded = '';
    if (rec) {
      var src = rec.dataUrl || (videoInfo[id] && videoInfo[id].url) || '';
      uploaded = '<div class="mmse-wx-media-sent">' +
        (src ? '<video class="mmse-wx-media-video" controls preload="metadata" playsinline src="' + escapeHtml(src) + '"></video>' : '') +
        '<div class="mmse-wx-media-meta"><span class="mmse-wx-media-name">' + escapeHtml(rec.name || title) + '</span>' +
        '<span class="status done">已提交</span>' +
        (canChange ? '<button type="button" class="link" data-action="video-clear" data-video-id="' + escapeHtml(id) + '">清除视频</button>' : '') + '</div></div>';
    }
    return '<div class="mmse-media mmse-wx-media mes-video-block" id="video-' + safeVideoId(id) + '">' +
      '<span class="hint">' + escapeHtml(rec ? ('已提交视频，可重新上传或录制：' + title) : hintText) + '</span>' +
      uploaded +
      (canChange ? '<div class="mmse-wx-picker">' +
      '<button type="button" class="mmse-wx-tile" data-action="upload-video" data-video-id="' + escapeHtml(id) + '">' +
      '<span class="mmse-wx-tile-icon">' + ALBUM_ICON + '</span><span class="mmse-wx-tile-label">相册</span><span class="mmse-wx-tile-sub">上传视频</span></button>' +
      '<button type="button" class="mmse-wx-tile" data-action="request-video-camera" data-video-id="' + escapeHtml(id) + '">' +
      '<span class="mmse-wx-tile-icon">' + CAMERA_ICON + '</span><span class="mmse-wx-tile-label">拍摄</span><span class="mmse-wx-tile-sub">录制视频</span></button>' +
      '</div>' : '') +
      (canChange && info.file ? '<button type="button" class="link" data-action="retry-video" data-video-id="' + escapeHtml(id) + '">重试上传</button>' : '') +
      '<span class="hint" id="video-status-' + safeVideoId(id) + '">' + escapeHtml(info.status || '') + '</span>' +
      '<input type="file" class="hidden-file" id="video-file-' + safeVideoId(id) + '" accept="video/mp4,video/webm" data-video-file="' + escapeHtml(id) + '">' +
      '</div>';
  }
  function canChangeVideo(id) {
    return !API || (state.editing && !!apiEditable[id]);
  }
  function saveVideoBinding(id, value) {
    return API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', {
      expectedRevision: state.revision,
      changes: [{ fieldId: id, occurrenceKey: 'default',
        answerState: value ? 'ANSWERED' : 'UNANSWERED', value: value }]
    }).then(function (result) {
      state.fields[id].value = value || '';
      state.savedFields[id].value = value || '';
      apiAcceptDraft(result, state.savedFields);
    });
  }
  function uploadPatientVideo(id, file, name) {
    if (!canChangeVideo(id) || apiWriting || apiSubmitting) return;
    var client = window.COMPLEX_ATTACHMENT;
    var pending = { file: file, name: name, status: '正在上传视频…' };
    videoInfo[id] = pending;
    apiWriting = true;
    render();
    var previous = state.fields[id].value;
    var uploaded;
    client.upload(file, name).then(function (result) {
      uploaded = result.attachmentId;
      return saveVideoBinding(id, uploaded);
    }).then(function () {
      if (previous) client.discard(previous).catch(function () {});
      videoInfo[id] = { status: '视频已上传并保存' };
    }).catch(function (error) {
      if (uploaded) client.discard(uploaded).catch(function () {});
      pending.status = '视频未保存：' + client.failureText(error);
    }).finally(function () {
      apiWriting = false;
      render();
    });
  }
  function acceptVideoFile(id, file) {
    if (!PATIENT || !file) return;
    if (!/^video\//.test(file.type || '')) {
      videoInfo[id] = Object.assign({}, videoInfo[id] || {}, { status: '格式不符：请选择视频文件' });
      render();
      return;
    }
    if (API) {
      uploadPatientVideo(id, file, file.name);
      return;
    }
    var url = '';
    try { url = URL.createObjectURL(file); } catch (e) { url = ''; }
    var name = file.name || ('mes-video-' + (++videoCounter.n) + '.mp4');
    videoInfo[id] = { url: url, name: name, source: '相册上传', status: '已从相册选择视频' };
    persistPatientVideo(id, { name: name, source: '相册上传', dataUrl: '', savedAt: '2026-12-16' });
    if (typeof FileReader !== 'undefined') {
      try {
        var reader = new FileReader();
        reader.onload = function () {
          if (typeof reader.result === 'string' && reader.result) {
            persistPatientVideo(id, { name: name, source: '相册上传', dataUrl: reader.result, savedAt: '2026-12-16' });
          }
        };
        reader.readAsDataURL(file);
      } catch (e) { /* ignore */ }
    }
    state.dirty = true;
    render();
  }
  function clearPatientVideo(id) {
    if (API) {
      if (!canChangeVideo(id) || apiWriting || apiSubmitting) return;
      var previous = state.fields[id].value;
      apiWriting = true;
      saveVideoBinding(id, null).then(function () {
        if (previous) window.COMPLEX_ATTACHMENT.discard(previous).catch(function () {});
        videoInfo[id] = { status: '视频关联已清除' };
      }).catch(apiFail).finally(function () {
        apiWriting = false;
        render();
      });
      return;
    }
    var map = readPatientVideoMap();
    if (map[id]) { delete map[id]; writePatientVideoMap(map); }
    var live = videoInfo[id];
    if (live) {
      try { if (live.url) URL.revokeObjectURL(live.url); } catch (e) { /* ignore */ }
      delete videoInfo[id];
    }
    state.dirty = true;
    render();
  }
  function ensureVideoDialog() {
    if (!videoDialog) {
      videoDialog = document.createElement('dialog');
      videoDialog.id = 'video-capture-dialog';
      document.body.appendChild(videoDialog);
    }
    return videoDialog;
  }
  function videoCaptureHtml(id) {
    return '<div class="mmse-capture-head"><h2 id="video-capture-title">拍摄视频 · ' + escapeHtml(patientVideoTitle(id)) + '</h2></div>' +
      '<video class="mmse-capture-live" autoplay muted playsinline></video>' +
      '<div class="mmse-capture-actions">' +
      '<button type="button" class="button primary" data-video-capture="start-record">开始录制</button>' +
      '<button type="button" class="button" data-video-capture="stop-record" disabled>停止录制</button>' +
      '<button type="button" class="button" data-video-capture="cancel">取消</button>' +
      '<span class="hint" id="video-capture-status">点击“开始录制”，完成动作后点击“停止录制”。</span></div>';
  }
  function patientVideoTitle(id) {
    for (var i = 0; i < VIDEO_ITEMS.length; i++) if (VIDEO_ITEMS[i].id === id) return VIDEO_ITEMS[i].title;
    return '视频';
  }
  function closeVideoCapture() {
    var dialog = ensureVideoDialog();
    if (videoCapture) {
      if (videoCapture.mediaRecorder && videoCapture.mediaRecorder.state !== 'inactive') {
        try { videoCapture.mediaRecorder.onstop = null; videoCapture.mediaRecorder.stop(); } catch (e) { /* ignore */ }
      }
      stopStream(videoCapture.stream);
      videoCapture = null;
    }
    try { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
    dialog.innerHTML = '';
  }
  function openVideoCapture(id) {
    if (!PATIENT) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      videoInfo[id] = Object.assign({}, videoInfo[id] || {}, { status: '当前环境不支持摄像头，请从相册选择视频' });
      render();
      return;
    }
    videoInfo[id] = Object.assign({}, videoInfo[id] || {}, { status: '正在申请摄像权限…' });
    render();
    navigator.mediaDevices.getUserMedia({ video: true, audio: true }).then(function (stream) {
      videoCapture = { id: id, stream: stream, mediaRecorder: null };
      var dialog = ensureVideoDialog();
      dialog.innerHTML = videoCaptureHtml(id);
      var live = dialog.querySelector('.mmse-capture-live');
      try { live.srcObject = stream; } catch (e) { /* ignore */ }
      var startBtn = dialog.querySelector('[data-video-capture="start-record"]');
      var stopBtn = dialog.querySelector('[data-video-capture="stop-record"]');
      if (startBtn) startBtn.addEventListener('click', startVideoRecording);
      if (stopBtn) stopBtn.addEventListener('click', stopVideoRecording);
      dialog.querySelectorAll('[data-video-capture="cancel"]').forEach(function (btn) {
        btn.addEventListener('click', closeVideoCapture);
      });
      dialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeVideoCapture(); }, { once: true });
      if (typeof dialog.showModal === 'function') {
        try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
      } else { dialog.setAttribute('open', ''); }
    }).catch(function () {
      videoCapture = null;
      videoInfo[id] = Object.assign({}, videoInfo[id] || {}, { status: '未获得摄像权限（可从相册选择视频）' });
      render();
    });
  }
  function startVideoRecording() {
    if (!videoCapture) return;
    var dialog = ensureVideoDialog();
    var startBtn = dialog.querySelector('[data-video-capture="start-record"]');
    var stopBtn = dialog.querySelector('[data-video-capture="stop-record"]');
    var status = dialog.querySelector('#video-capture-status');
    if (typeof MediaRecorder === 'undefined') { finishVideoRecording('', ''); return; }
    var chunks = [];
    var recorder;
    try { recorder = new MediaRecorder(videoCapture.stream); } catch (e) { finishVideoRecording('', ''); return; }
    recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
    recorder.onstop = function () {
      var url = '';
      var blob = null;
      if (chunks.length) {
        try {
          blob = new Blob(chunks, { type: chunks[0].type || 'video/webm' });
          url = URL.createObjectURL(blob);
        } catch (e) { url = ''; }
      }
      if (API) {
        finishVideoRecording('', '', blob);
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (blob && typeof FileReader !== 'undefined') {
        try {
          var reader = new FileReader();
          reader.onloadend = function () {
            finishVideoRecording(url, typeof reader.result === 'string' ? reader.result : '');
          };
          reader.readAsDataURL(blob);
          return;
        } catch (e) { /* ignore */ }
      }
      finishVideoRecording(url, '');
    };
    videoCapture.mediaRecorder = recorder;
    try {
      recorder.start();
      if (startBtn) startBtn.disabled = true;
      if (stopBtn) stopBtn.disabled = false;
      if (status) status.textContent = '正在录制视频…完成动作后点击“停止录制”。';
    } catch (e) { finishVideoRecording('', ''); }
  }
  function stopVideoRecording() {
    if (!videoCapture || !videoCapture.mediaRecorder) { finishVideoRecording('', ''); return; }
    try {
      if (videoCapture.mediaRecorder.state !== 'inactive') videoCapture.mediaRecorder.stop();
      else finishVideoRecording('', '');
    } catch (e) { finishVideoRecording('', ''); }
  }
  function finishVideoRecording(url, dataUrl, blob) {
    if (!videoCapture) return;
    var id = videoCapture.id;
    var stream = videoCapture.stream;
    var recorder = videoCapture.mediaRecorder;
    videoCounter.n += 1;
    var name = 'mes-' + safeVideoId(id) + '-video-' + pad(videoCounter.n) + '.webm';
    if (!API) {
      videoInfo[id] = { url: url, name: name, source: '拍摄录制', status: url ? '已录制并保存视频' : '已保存视频（示意：当前环境不支持录制）' };
      persistPatientVideo(id, { name: name, source: '拍摄录制', dataUrl: dataUrl || '', savedAt: '2026-12-16' });
      state.dirty = true;
    }
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.onstop = null; recorder.stop(); } catch (e) { /* ignore */ }
    }
    stopStream(stream);
    videoCapture = null;
    var dialog = ensureVideoDialog();
    try { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
    dialog.innerHTML = '';
    if (API) {
      if (blob) {
        uploadPatientVideo(id, blob, name.replace(/\.webm$/, /^video\/mp4/.test(blob.type) ? '.mp4' : '.webm'));
        return;
      }
      videoInfo[id] = { status: '未录到视频，请重新拍摄' };
    }
    render();
  }
  function patientVideoPlayerHtml(id, title) {
    var rec = readPatientVideo(id);
    if (!rec) {
      if (API) return '';
      return '<div class="mes-patient-video is-empty"><span class="mes-answer-kind">' + escapeHtml(title) + '</span>' +
        '<span class="hint">患者端尚未提交视频</span></div>';
    }
    var src = rec.dataUrl || (videoInfo[id] && videoInfo[id].url) || '';
    return '<div class="mes-patient-video"><span class="mes-answer-kind">' + escapeHtml(title) + '</span>' +
      (src ? '<video class="mmse-patient-video" controls preload="metadata" playsinline src="' + escapeHtml(src) + '"></video>'
        : '<span class="hint">患者已提交视频：' + escapeHtml(rec.name || '') + '</span>') +
      '<span class="hint mes-patient-video-meta">' + escapeHtml([rec.source, rec.savedAt].filter(Boolean).join(' · ')) + '</span></div>';
  }
  function tapDots(n) { return n === 2 ? '●●' : '●'; }
  function patientTapVisualHtml(t) {
    var doctor = t.sequence.map(function (stim, i) {
      return '<span class="mes-beat mes-beat-doctor" title="第 ' + (i + 1) + ' 拍"><b>' + tapDots(stim) + '</b><small>敲 ' + stim + ' 次</small></span>';
    }).join('');
    var answer = t.sequence.map(function (stim) {
      var exp = t.expected(stim);
      return '<span class="mes-beat mes-beat-answer' + (exp === 0 ? ' is-silent' : '') + '"><b>' + (exp === 0 ? '—' : tapDots(exp)) + '</b><small>' + (exp === 0 ? '不敲' : '敲 ' + exp + ' 次') + '</small></span>';
    }).join('');
    return '<div class="mes-tap-visual" role="group" aria-label="拍指节奏示意（共 15 拍）">' +
      '<div class="mes-tap-visual-title">跟着节奏练习（共 15 拍）</div>' +
      '<div class="mes-tap-visual-row"><span class="mes-tap-visual-label">医生敲</span><div class="mes-tap-beats">' + doctor + '</div></div>' +
      '<div class="mes-tap-visual-row"><span class="mes-tap-visual-label">您来敲</span><div class="mes-tap-beats">' + answer + '</div></div>' +
      '</div>';
  }
  function patientTappingItemHtml(t) {
    var vid = 'mes.' + t.key + '.video';
    return '<div class="question mes-item mes-patient-item mes-tapping-item" id="mes-patient-' + t.key + '">' +
      '<div class="mes-item-head"><h3>' + escapeHtml(t.title) + '</h3></div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(t.patientInstruction) + '</p></div>' +
      patientTapVisualHtml(t) +
      patientVideoBlockHtml(vid, t.title + ' 视频', '请对照上面的节奏完成拍指，用「相册」上传或「拍摄」录制视频：') +
      '</div>';
  }
  function patientPracticeHtml() {
    var motorList = D.MOTOR_ACTIONS.map(function (a) {
      return '<div class="mes-motor-readonly"><strong>' + escapeHtml(a.title) + '</strong><span>' + escapeHtml(a.desc) + '</span></div>';
    }).join('');
    return '<section class="panel stack mes-section mes-patient-section" id="mes-tapping" aria-labelledby="mes-tapping-title">' +
      '<div class="mes-section-head"><h2 id="mes-tapping-title">拍指</h2><span class="mes-range code">矛盾刺激 与 敲-不敲</span></div>' +
      '<div class="mes-instruction"><p>请按节奏示意图完成拍指动作，并录制成视频上传；两个项目各提交一段视频。</p></div>' +
      D.TAPPING.map(patientTappingItemHtml).join('') + '</section>' +
      '<section class="panel stack mes-section mes-patient-section" id="mes-motor" aria-labelledby="mes-motor-title">' +
      '<div class="mes-section-head"><h2 id="mes-motor-title">手指结构</h2><span class="mes-range code">5 个连续动作</span></div>' +
      '<div class="mes-instruction"><p>请对着镜头依次完成下面 5 个连续动作（每个动作左右手各做 2 次），并录制成一段视频上传；医生会按视频为您评分。</p></div>' +
      '<div class="mes-motor-office-list">' + motorList + '</div>' +
      patientVideoBlockHtml('mes.motor.video', '手指结构视频', '请完成 5 个连续动作，用「相册」上传或「拍摄」录制视频：') +
      '</section>';
  }

  // ---------- 患者端 ----------
  function patientRecallHtml(r) {
    var id = D.recallField(r.key, 'spoken');
    return '<section class="question mes-item mes-patient-item" id="mes-' + r.key + '" aria-labelledby="mes-' + r.key + '-title">' +
      '<div class="mes-item-head"><h3>' + escapeHtml(r.title) + '</h3>' +
      '</div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(r.patientInstruction) + '</p></div>' +
      (r.read
        ? '<div class="row"><button type="button" class="button" data-action="speak-sentence">朗读句子</button>' +
          '<span class="hint">点击后由医生朗读句子（，不显示句面）；每遍读完后再复述。</span></div>'
        : '<p class="hint">本轮不再复述句子，请直接回忆并说出刚才记住的句子。</p>') +
      '<div class="mes-spoken">' +
      '<div class="mes-spoken-label"><span class="mes-answer-kind">实际复述（按受试者原话记录）</span></div>' +
      '<div class="mes-answer-line">' + textareaHtml(id, '请写下您记住的句子（可由「语音输入」录音转写）') + patientVoiceBtnHtml(id) + '</div>' +
      patientUnableCheckHtml(id) + voicePanelHtml(id) +
      '</div>' +
      '</section>';
  }
  function patientFluencyHtml() {
    var wid = D.FLUENCY.wordsField;
    var running = fluencyTimer.running;
    return '<section class="question mes-item mes-patient-item" id="mes-fluency" aria-labelledby="mes-fluency-title">' +
      '<div class="mes-item-head"><h3>' + escapeHtml(D.FLUENCY.title) + '（30 秒）</h3>' +
      '</div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(D.FLUENCY.patientInstruction) + '</p></div>' +
      '<div class="mes-timer-card' + (running ? ' is-running' : '') + '" id="mes-fluency-timer-card">' +
      '<div class="mes-timer-display" id="mes-fluency-timer" role="timer">' + formatClock(fluencyTimer.remaining) + '</div>' +
      '<div class="progress mes-timer-progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + D.FLUENCY.seconds +
      '" aria-valuenow="' + fluencyTimer.remaining + '" aria-label="厨房物品流畅性 30 秒计时">' +
      '<span class="progress-fill" id="mes-fluency-progress" style="--portion:' + (fluencyTimer.remaining / D.FLUENCY.seconds).toFixed(3) + '"></span></div>' +
      '<p class="hint" id="mes-fluency-timer-status">' + escapeHtml(timerStatusText()) + '</p></div>' +
      '<div class="mes-voice-block"><div class="mes-spoken-label"><span class="mes-answer-kind">您的回答（厨房里的东西，30 秒 · 可填空或语音录入）</span></div>' +
      '<div class="mes-answer-line">' + textsAreaHtml(wid, '点击「语音输入」开始录音并自动计时 30 秒；也可按顺序写下说出的词语（顿号、逗号或换行分隔）') + patientVoiceBtnHtml(wid) + '</div>' +
      patientUnableCheckHtml(wid) + voicePanelHtml(wid) + '</div>' +
      '</section>';
  }
  function patientSectionsHtml() {
    return '<section class="panel stack mes-section mes-patient-section" id="mes-recall" aria-labelledby="mes-recall-title">' +
      '<div class="mes-section-head"><h2 id="mes-recall-title">学习与回忆（实际复述）</h2><span class="mes-range code" id="mes-recall-count"></span></div>' +
      '<div class="mes-instruction"><p>医生会读出一句话，请您仔细听并记住；每次读完后请尽可能完整地复述这句话。前三轮学习后，还有短延迟回忆与长延迟回忆。</p></div>' +
      D.RECALL_ROUNDS.map(patientRecallHtml).join('') +
      '</section>' +
      '<section class="panel stack mes-section mes-patient-section" id="mes-fluency-section" aria-labelledby="mes-fluency-section-title">' +
      '<div class="mes-section-head"><h2 id="mes-fluency-section-title">厨房物品流畅性</h2><span class="mes-range code" id="mes-fluency-count"></span></div>' +
      patientFluencyHtml() + '</section>' +
      patientPracticeHtml();
  }

  // ---------- 评分端 ----------
  function recallSectionHtml(r) {
    var key = r.key;
    var scoreId = D.recallField(key, 'score');
    var spokenId = D.recallField(key, 'spoken');
    var unable = groupUnable(key);
    var unitRows = D.UNITS.map(function (u) {
      var uid = D.unitField(key, u.no);
      return '<div class="mes-unit-row" data-unit-row="' + uid + '">' +
        '<span class="mes-unit-name">' + escapeHtml(u.text) + '</span>' +
        segHtml(uid, unitOptions(), unable) + '</div>';
    }).join('');
    return '<section class="panel stack mes-section" id="mes-' + key + '" aria-labelledby="mes-' + key + '-title">' +
      '<div class="mes-section-head"><h2 id="mes-' + key + '-title">' + escapeHtml(r.title) + '</h2>' +
      '<span class="mes-range code" id="mes-' + key + '-count"></span></div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(r.instruction) + '</p></div>' +
      (r.read
        ? '<div class="mes-sentence" aria-label="朗读句子（方括号内为要点）">' + escapeHtml(D.SENTENCE_BRACKETS) + '</div>' +
          '<div class="row"><button type="button" class="button" data-action="speak-sentence">朗读句子</button>' +
          '<span class="hint">主试朗读；方括号内为要点，共 10 个要点。</span></div>'
        : '<p class="hint">本轮不再复述句子；评分方法同第一题。</p>') +
      '<p class="hint">' + escapeHtml(r.hint) + '</p>' +
      groupUnableCheckHtml(key, '本回合无法完成') +
      patientVoicePanelHtml(spokenId) +
      '<div class="mes-unit-grid">' + unitRows + '</div>' +
      '<div class="mes-spoken"><div class="mes-spoken-label"><span class="mes-answer-kind">实际复述（按原话记录）</span>' +
      '<button type="button" class="link" data-action="voice-fill" data-field="' + spokenId + '"' + (canEditField(spokenId) && !unable ? '' : ' disabled') + '>语音输入（示例转写）</button></div>' +
      '<div class="mes-answer-line">' + textareaHtml(spokenId, '记录受试者实际说出的句子（可不填）') + '</div></div>' +
      '<div class="mes-score-row">' +
      '<label for="field-' + scoreId.replace(/[^a-z0-9-]/gi, '-') + '">回合得分' + intInputHtml(scoreId, '', ' / 10') + '</label>' +
      '<button type="button" class="link" data-action="fill-recall-score" data-round="' + key + '"' + (unable ? ' disabled' : '') + '>按要点填入参考分</button>' +
      '<span class="mes-helper" id="mes-' + key + '-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="mes-' + key + '-error" hidden></p>' +
      '</section>';
  }
  function fluencyScoredHtml() {
    var wid = D.FLUENCY.wordsField, sid = D.FLUENCY.scoreField;
    var unable = groupUnable('fluency');
    return '<section class="panel stack mes-section" id="mes-fluency" aria-labelledby="mes-fluency-title">' +
      '<div class="mes-section-head"><h2 id="mes-fluency-title">' + escapeHtml(D.FLUENCY.title) + '（30 秒）</h2>' +
      '<span class="mes-range code" id="mes-fluency-count"></span></div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(D.FLUENCY.instruction) + '</p></div>' +
      '<p class="hint">' + escapeHtml(D.FLUENCY.hint) + '</p>' +
      groupUnableCheckHtml('fluency', '本项无法完成') +
      patientVoicePanelHtml(wid) +
      '<div class="mes-spoken"><div class="mes-spoken-label"><span class="mes-answer-kind">厨房物品·30 秒按序记录（有序文本列表）</span>' +
      '<button type="button" class="link" data-action="voice-fill" data-field="' + wid + '"' + (canEditField(wid) && !unable ? '' : ' disabled') + '>语音输入（示例转写）</button></div>' +
      '<div class="mes-answer-line">' + textsAreaHtml(wid, '按说出顺序记录厨房物品（顿号、逗号或换行分隔）；无作答词可留空或勾选“确认无作答词”') + '</div>' +
      '<div class="row" style="gap:8px 16px">' +
      '<label class="mes-unable"><input type="checkbox" data-empty-list="' + wid + '"' + ((fieldOf(wid) || {}).emptyList ? ' checked' : '') +
      (canEditField(wid) && !unable ? '' : ' disabled') + '> 确认无作答词（空列表 []）</label>' +
      '<span class="hint">施测后无作答词可记为空列表 []（ANSWERED／[]，与未填 UNANSWERED 区分）。</span></div></div>' +
      '<div class="mes-score-row">' +
      '<label for="field-' + sid.replace(/[^a-z0-9-]/gi, '-') + '">厨房物品流畅性得分' + intInputHtml(sid, '', ' / 10') + '</label>' +
      '<button type="button" class="link" data-action="fill-fluency-score"' + (unable ? ' disabled' : '') + '>按词数填入参考分</button>' +
      '<span class="mes-helper" id="mes-fluency-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="mes-fluency-error" hidden></p>' +
      '</section>';
  }
  function tappingScoredHtml(t) {
    var key = t.key;
    var elId = 'mes.' + key + '.elapsed_seconds';
    var scId = 'mes.' + key + '.score';
    var unable = groupUnable(key);
    var rows = t.sequence.map(function (stim, i) {
      var no = pad(i + 1);
      var exp = t.expected(stim);
      return '<tr><td class="code">' + (i + 1) + '</td>' +
        '<td><span class="mes-stim">' + stim + '</span> 敲 ' + stim + ' 次</td>' +
        '<td class="mes-ref-answer">' + (exp === 0 ? '不敲（0）' : '敲 ' + exp + ' 次') + '</td>' +
        '<td>' + intInputHtml(D.tapResponseField(key, no), ' aria-label="第' + (i + 1) + '拍受试者敲击次数"') + '</td>' +
        '<td>' + segHtml(D.tapErrorField(key, no), tapErrorOptions(), unable) + '</td></tr>';
    }).join('');
    return '<section class="panel stack mes-section" id="mes-' + key + '" aria-labelledby="mes-' + key + '-title">' +
      '<div class="mes-section-head"><h2 id="mes-' + key + '-title">' + escapeHtml(t.title) + '</h2>' +
      '<span class="mes-range code" id="mes-' + key + '-count"></span></div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(t.instruction) + '</p><p class="hint" style="margin-top:4px">' + escapeHtml(t.rule) + '</p></div>' +
      '<p class="hint">' + escapeHtml(t.hint) + '</p>' +
      '<p class="hint">原文 15 拍序列：<strong class="code">' + t.sequence.join('-') + '</strong>（第 1 位起依次对应，受试者敲到桌面才算，中途停止不计；明确未敲记 0，未施测留空）。</p>' +
      patientVideoPlayerHtml('mes.' + key + '.video', t.title + ' · 患者端视频') +
      groupUnableCheckHtml(key, '本拍指项无法完成') +
      '<div class="mes-score-row">' +
      '<label for="field-' + elId.replace(/[^a-z0-9-]/gi, '-') + '">耗时' + intInputHtml(elId, '', ' 秒') + '</label>' +
      '<button type="button" class="link" data-action="fill-tap-error" data-key="' + key + '"' + (unable ? ' disabled' : '') + '>按应答填入参考判定</button>' +
      '<button type="button" class="link" data-action="fill-tap-score" data-key="' + key + '"' + (unable ? ' disabled' : '') + '>按错误数填入参考分</button>' +
      '<span class="mes-helper" id="mes-' + key + '-helper"></span>' +
      '</div>' +
      '<div class="mes-tap-wrap"><table class="mes-tap-table"><thead><tr><th>拍</th><th>主试敲击</th><th>应答参考</th><th>受试者敲击（次）</th><th>是否错误</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<div class="mes-score-row">' +
      '<label for="field-' + scId.replace(/[^a-z0-9-]/gi, '-') + '">' + escapeHtml(t.title) + '得分' + intInputHtml(scId, '', ' / 10') + '</label>' +
      '<span class="mes-helper">从 10 分起按错误次数扣分，最低 0 分；缺项留空</span>' +
      '</div>' +
      '<p class="field-error" id="mes-' + key + '-error" hidden></p>' +
      '</section>';
  }
  // 占位函数已移除：拍指判定选项直接使用 tapErrorOptions()
  function motorScoredHtml() {
    var blocks = D.MOTOR_ACTIONS.map(function (a, i) {
      var sides = D.SIDES.map(function (s) {
        var attId = D.motorAttemptsField(a.key, s.key);
        var scId = D.motorScoreField(a.key, s.key);
        var gkey = a.key + ':' + s.key;
        var gUnable = motorSideGroup(a.key, s.key).every(function (id) { var f = fieldOf(id); return f && f.unable; });
        return '<div class="mes-motor-side' + (gUnable ? ' is-unable' : '') + '" data-motor-side="' + gkey + '">' +
          '<div class="mes-motor-side-head"><strong>' + s.label + '</strong>' +
          '<span class="row" style="gap:8px">' + segHtml(scId, motorOptions(), gUnable) +
          '<label class="mes-unable"><input type="checkbox" data-unable-motor="' + gkey + '"' + (gUnable ? ' checked' : '') + (canEdit() ? '' : ' disabled') + '> 本侧无法完成</label></span></div>' +
          '<div class="mes-attempt-line"><label>第 1 次观察' +
          '<input type="text" data-rec1="' + attId + '" value="' + escapeHtml((fieldOf(attId) || {}).value || '') + '" placeholder="依实际尝试记录顺序、手势和结果"' + ((canEditField(attId) && !gUnable) ? '' : ' disabled') + '></label></div>' +
          '<div class="mes-attempt-line"><label>第 2 次观察' +
          '<input type="text" data-rec2="' + attId + '" value="' + escapeHtml((fieldOf(attId) || {}).value2 || '') + '" placeholder="仅实际实施第 2 次时记录（可选）"' + ((canEditField(attId) && !gUnable) ? '' : ' disabled') + '></label></div>' +
          '</div>';
      }).join('');
      return '<div class="mes-motor-block"><h3>' + escapeHtml(a.title) + '</h3>' +
        '<p class="mes-motor-desc">' + escapeHtml(a.desc) + '</p>' + sides + '</div>';
    }).join('');
    var scId = 'mes.motor.score';
    var f = fieldOf(scId) || { unable: false };
    return '<section class="panel stack mes-section" id="mes-motor" aria-labelledby="mes-motor-title">' +
      '<div class="mes-section-head"><h2 id="mes-motor-title">' + escapeHtml(D.MOTOR_TITLE) + '</h2>' +
      '<span class="mes-range code" id="mes-motor-count"></span></div>' +
      '<div class="mes-instruction"><p>' + escapeHtml(D.MOTOR_NOTE) + '</p></div>' +
      patientVideoPlayerHtml('mes.motor.video', D.MOTOR_TITLE + ' · 患者端视频') +
      blocks +
      '<div class="mes-score-row">' +
      '<label for="field-mes-motor-score">' + escapeHtml(D.MOTOR_TITLE) + '得分' + intInputHtml(scId, '', ' / 20') + '</label>' +
      '<button type="button" class="link" data-action="fill-motor-score"' + (f.unable ? ' disabled' : '') + '>按 10 项评分填入参考分</button>' +
      unableCheckHtml(scId) +
      '<span class="mes-helper" id="mes-motor-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="mes-motor-error" hidden></p>' +
      '</section>';
  }
  function sectionScoreText(sectionId) {
    var f = fieldOf(sectionId);
    if (!f) return '—';
    if (f.unable) return '无法完成';
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '' || !/^\d+$/.test(raw)) return '未填';
    return raw + ' 分';
  }
  var SECTION_SCORED = [
    ['mes.recall_1.score', 'N1 首次学习'], ['mes.recall_2.score', 'N2 第二次学习'], ['mes.recall_3.score', 'N3 第三次学习'],
    ['mes.recall_4.score', '短延迟回忆'], ['mes.recall_5.score', '长延迟回忆'],
    [D.FLUENCY.scoreField, '厨房物品流畅性'], ['mes.conflict.score', '拍指 · 矛盾刺激'], ['mes.go_no_go.score', '拍指 · 敲-不敲'], ['mes.motor.score', '手指结构']
  ];
  function totalBlockHtml() {
    var f = fieldOf(TOTAL_FIELD) || { value: '', unable: false };
    var rows = SECTION_SCORED.map(function (s) {
      return '<div><span>' + escapeHtml(s[1]) + '</span><strong id="mes-side-' + s[0].replace(/[^a-z0-9-]/gi, '-') + '">' + escapeHtml(sectionScoreText(s[0])) + '</strong></div>';
    }).join('');
    return '<section class="panel stack mes-section" id="mes-total" aria-labelledby="mes-total-title">' +
      '<div class="mes-section-head"><h2 id="mes-total-title">总分（MES 总分）</h2>' +
      '<span class="mes-range code">0–100</span></div>' +
      '<div class="mes-side-summary">' + rows + '</div>' +
      '<div class="mes-score-row">' +
      '<label for="field-mes-total-score">MES 总分' + intInputHtml(TOTAL_FIELD, '', ' / 100') + '</label>' +
      '<button type="button" class="link" data-action="fill-total-score"' + (f.unable ? ' disabled' : '') + '>按各部分得分填入参考总分</button>' +
      unableCheckHtml(TOTAL_FIELD) +
      '<span class="mes-helper" id="mes-total-helper"></span>' +
      '</div>' +
      '<p class="mes-ref-note">留存人工总分；含手部缺项时暂缓自动汇总。节点：界值：所有教育程度 75 分（按原表记录，仅参考提示，异常判定由复核者核定）。</p>' +
      '<p class="field-error" id="mes-total-error" hidden></p>' +
      '</section>';
  }
  function scoredSectionsHtml() {
    return D.RECALL_ROUNDS.filter(function (r) { return /^recall_[123]$/.test(r.key); }).map(recallSectionHtml).join('') +
      fluencyScoredHtml() +
      tappingScoredHtml(D.TAPPING[0]) +
      recallSectionHtml(D.RECALL_ROUNDS[3]) +
      motorScoredHtml() +
      tappingScoredHtml(D.TAPPING[1]) +
      recallSectionHtml(D.RECALL_ROUNDS[4]) +
      totalBlockHtml();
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
    var sections = PATIENT ? patientSectionsHtml() : scoredSectionsHtml();
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel mes-final-submit" id="mes-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary mes-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel mes-final-submit is-done" id="mes-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号无编辑或提交权限，页面只读。'))) + '</p></div>' +
          statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="mes-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT ? '<p class="hint" id="mes-form-hint"></p>' : '') +
      '</section></form>';
  }
  function sectionLinks() {
    if (PATIENT) {
      return D.RECALL_ROUNDS.map(function (r) {
        return '<a href="#mes-' + r.key + '">' + escapeHtml(r.navLabel) + ' <span class="code" id="mes-link-' + r.key + '"></span></a>';
      }).join('') + '<a href="#mes-fluency">厨房物品流畅性 <span class="code" id="mes-link-fluency"></span></a>';
    }
    return D.RECALL_ROUNDS.slice(0, 3).map(function (r) {
      return '<a href="#mes-' + r.key + '">' + escapeHtml(r.navLabel) + ' <span class="code" id="mes-link-' + r.key + '"></span></a>';
    }).join('') +
      '<a href="#mes-fluency">厨房物品流畅性</a>' +
      '<a href="#mes-conflict">拍指（1）矛盾刺激</a>' +
      '<a href="#mes-recall_4">短延迟回忆</a>' +
      '<a href="#mes-motor">手指结构</a>' +
      '<a href="#mes-go_no_go">拍指（2）敲-不敲</a>' +
      '<a href="#mes-recall_5">长延迟回忆</a>' +
      '<a href="#mes-total">MES 总分</a>';
  }
  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>评分说明</h3>' +
        '<p class="hint">本页仅记录您的口头作答（五轮实际复述与厨房物品词语）及患者语音；评分与专业观察由医生在评分端完成，本页不显示评分。</p>' +
        '<p class="hint">界值：所有教育程度 75 分（按原表记录，供医生参考）。</p></div>';
    }
    var rows = SECTION_SCORED.concat([[TOTAL_FIELD, 'MES 总分']]).map(function (s) {
      return '<div><span>' + escapeHtml(s[1]) + '</span><strong id="mes-aside-' + s[0].replace(/[^a-z0-9-]/gi, '-') + '">' + escapeHtml(sectionScoreText(s[0])) + '</strong></div>';
    }).join('');
    return '<div class="mmse-total-card"><h3>各部分得分与总分</h3><div class="mes-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">节点（界值）：所有教育程度 75 分；含手部缺项时暂缓自动汇总。</p></div>';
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
      '<div class="table-wrap"><table class="mes-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>版本号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var preview = '';
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length +
      '" aria-valuenow="0" aria-label="MES 填写进度"><span class="progress-fill"></span></div>' +
      totalListHtml() +
      '<nav class="section-links" aria-label="表单章节">' + sectionLinks() + '</nav>' +
      preview + historyInlineHtml() +
      '</aside>';
  }

  // ---------- 渲染 ----------
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 MES 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MES 记录…</p>';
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
      html += pageHeadHtml('无权访问或不存在', '', '');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-mes-01 的读取授权，页面不显示任何患者信息。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('记忆与执行功能量表（MES）', '', statusBadgeHtml());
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
    }
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }
  function sectionOfRecall(roundKey) {
    var round = D.roundByKey(roundKey);
    var scoreId = D.recallField(roundKey, 'score'), spokenId = D.recallField(roundKey, 'spoken');
    if (PATIENT) {
      return hasValue(spokenId) ? (state.fields[spokenId].unable ? '无法完成' : '已记录') : '未填';
    }
    return sectionScoreText(scoreId);
  }
  function finalHintText() {
    var resubmit = state.status === 'RETURNED';
    var missing = requiredFields().filter(function (id) { return !isFilled(id); });
    var missingVideos = PATIENT ? VIDEO_ITEMS.filter(function (v) { return !readPatientVideo(v.id); }).map(function (v) { return v.title; }) : [];
    if (missing.length || missingVideos.length) {
      if (PATIENT) {
        var parts = [];
        if (missing.length) parts.push(missing.length + ' 项作答未完成（五轮实际复述与厨房物品词语）');
        if (missingVideos.length) parts.push('视频未提交：' + missingVideos.join('、'));
        return '还有 ' + parts.join('；') + '，完成后才能' + (resubmit ? '重新提交' : '提交给医生') + '。';
      }
      return '还有 ' + missing.length + ' 项核心得分未完成（N1–N5 回合得分、流畅性、拍指两项、手指结构与 MES 总分），完成后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '所有实际复述、厨房物品词语与拍指／手指结构视频已提交，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '各项评分与 MES 总分已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function updateDerived() {
    if (!account().visible) return;
    var required = requiredFields();
    var done = filledCount();
    var percent = required.length ? Math.round(done * 100 / required.length) : 0;
    setText('#score-percent', percent + '%');
    var bar = app.querySelector('#score-progress');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(done));
      bar.style.setProperty('--portion', String(required.length ? done / required.length : 0));
    }
    if (PATIENT) {
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项 · 五轮实际复述与厨房物品词语');
      D.RECALL_ROUNDS.forEach(function (r) {
        var id = D.recallField(r.key, 'spoken');
        setText('#mes-link-' + r.key, hasValue(id) ? '已记录' : '未填');
        var helper = app.querySelector('#mes-' + r.key + '-helper');
        if (helper) helper.textContent = '';
      });
      setText('#mes-link-fluency', hasValue(D.FLUENCY.wordsField) ? '已记录' : '未填');
      setText('#mes-recall-count', D.RECALL_ROUNDS.filter(function (r) { return hasValue(D.recallField(r.key, 'spoken')); }).length + ' / 5 轮');
      setText('#mes-fluency-count', hasValue(D.FLUENCY.wordsField) ? '已记录' : '未填');
      var phint = app.querySelector('#mes-form-hint');
      if (phint) phint.textContent = finalHintText();
      updateTimerDom();
    } else {
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项核心得分 · MES 总分与小计');
      // 患者原录音同步刷新后需要重渲染（由 sync-patient-voice 触发），此处只更新派生文本
      D.RECALL_ROUNDS.forEach(function (r) {
        var key = r.key, scoreId = D.recallField(key, 'score'), spokenId = D.recallField(key, 'spoken');
        setText('#mes-' + key + '-count', sectionScoreText(scoreId));
        setText('#mes-link-' + key, sectionScoreText(scoreId));
        var helper = app.querySelector('#mes-' + key + '-helper');
        if (helper) {
          var units = unitFieldsOf(key);
          var rated = units.filter(function (id) { var v = String((fieldOf(id) || {}).value || '').trim(); return v === '1' || v === '0'; });
          var sum = rated.reduce(function (acc, id) { return acc + Number(fieldOf(id).value); }, 0);
          helper.textContent = groupUnable(key) ? '本回合无法完成（整组记为 UNABLE_TO_COMPLETE）'
            : '已评要点 ' + rated.length + ' / 10（已评合计 ' + sum + ' 分，仅供参考、不自动写入）；缺项留空';
        }
        void spokenId;
      });
      // fluency helper
      var fh = app.querySelector('#mes-fluency-helper');
      if (fh) {
        var fwords = String((fieldOf(D.FLUENCY.wordsField) || {}).value || '');
        var fcount = D.parseWords(fwords).length;
        var fs = state.fields[D.FLUENCY.wordsField];
        fh.textContent = groupUnable('fluency') ? '本项无法完成（整组记为 UNABLE_TO_COMPLETE）'
          : (fs && fs.emptyList && !fcount ? '已记为空列表 []（确定无作答词）' : '已记录 ' + fcount + ' 词（正确举例一个 1 分，满分 10 分，由评定者判断）');
      }
      setText('#mes-fluency-count', sectionScoreText(D.FLUENCY.scoreField));
      // tapping helpers
      D.TAPPING.forEach(function (t) {
        setText('#mes-' + t.key + '-count', sectionScoreText('mes.' + t.key + '.score'));
        var helper = app.querySelector('#mes-' + t.key + '-helper');
        if (helper) {
          if (groupUnable(t.key)) { helper.textContent = '本项无法完成（整组记为 UNABLE_TO_COMPLETE）'; return; }
          var marked = 0, errors = 0, answered = 0;
          for (var i = 1; i <= 15; i++) {
            var no = pad(i);
            var e = String((fieldOf(D.tapErrorField(t.key, no)) || {}).value || '').trim();
            if (e === '正确' || e === '错误') { marked++; if (e === '错误') errors++; }
            var rv = String((fieldOf(D.tapResponseField(t.key, no)) || {}).value || '').trim();
            if (rv !== '' && /^\d+$/.test(rv)) answered++;
          }
          helper.textContent = '已记录应答 ' + answered + ' / 15 · 已标记错误 ' + marked + ' / 15' +
            (marked ? '（参考分 10 − ' + errors + ' = ' + Math.max(0, 10 - errors) + '，仅供参考）' : '');
        }
      });
      // motor helper
      var mh = app.querySelector('#mes-motor-helper');
      if (mh) {
        var filled = 0, msum = 0, total = 10;
        D.MOTOR_ACTIONS.forEach(function (a) {
          D.SIDES.forEach(function (s) {
            var id = D.motorScoreField(a.key, s.key);
            var f = fieldOf(id);
            if (f && f.unable) { filled++; return; }
            var v = String((f || {}).value || '').trim();
            if (v !== '' && /^\d+$/.test(v)) { filled++; msum += Number(v); }
          });
        });
        mh.textContent = '已填左右手评分 ' + filled + ' / ' + total + (filled === total ? '（合计 ' + msum + ' 分，仅供参考）' : '（需 10 项齐全才可填入参考分；单手无法施测时暂缓自动汇总）');
      }
      setText('#mes-motor-count', sectionScoreText('mes.motor.score'));
      SECTION_SCORED.forEach(function (s) {
        var txt = sectionScoreText(s[0]);
        setText('#mes-side-' + s[0].replace(/[^a-z0-9-]/gi, '-'), txt);
        setText('#mes-aside-' + s[0].replace(/[^a-z0-9-]/gi, '-'), txt);
      });
      var tText = sectionScoreText(TOTAL_FIELD);
      setText('#mes-side-mes-total-score', tText);
      setText('#mes-aside-mes-total-score', tText);
      var th = app.querySelector('#mes-total-helper');
      if (th) {
        var core = SECTION_SCORED.map(function (s) { return s[0]; });
        var allFilled = core.every(function (id) { var f = fieldOf(id); return f && (f.unable || /^\d+$/.test(String(f.value || '').trim())); });
        th.textContent = allFilled ? '9 部分得分齐全，可点击「按各部分得分填入参考总分」' : '部分得分未填或无法完成；含手部缺项时暂缓自动汇总';
      }
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : localPayload(), null, 2);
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
  function entryFor(id, f) {
    if (!f) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
    if (f.unable) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null };
    var type = D.fieldType(id);
    var def = D.fieldDef(id) || {};
    var raw = String(f.value == null ? '' : f.value).trim();
    if (type === 'INTEGER') {
      if (raw === '' || !/^\d+$/.test(raw)) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      var num = Number(raw);
      if (def.min != null && num < def.min) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      if (def.max != null && num > def.max) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: num };
    }
    if (type === 'TEXT') {
      if (raw === '') return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: raw.slice(0, 2000) };
    }
    if (type === 'TEXTS') {
      if (f.emptyList) return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: [] };
      var words = D.parseWords(f.value).map(function (w) { return w.slice(0, 2000); });
      if (!words.length) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: words };
    }
    if (type === 'CHOICE') {
      if ((def.options || []).indexOf(raw) < 0) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
      return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: raw };
    }
    if (type === 'RECORDS') {
      var recs = [];
      var v1 = String(f.value == null ? '' : f.value).trim();
      var v2 = String(f.value2 == null ? '' : f.value2).trim();
      if (v1) recs.push({ attempt: 1, observation: v1.slice(0, 2000) });
      if (v2) recs.push({ attempt: 2, observation: v2.slice(0, 2000) });
      if (recs.length) return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: recs };
      if (f.emptyList) return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: [] };
      return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
    }
    return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
  }
  function entriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      var cur = entryFor(id, state.fields[id]);
      var old = entryFor(id, state.savedFields ? state.savedFields[id] : null);
      if (!entriesEqual(cur, old)) changes.push(cur);
    });
    return changes;
  }
  function apiPreviewPayload() {
    return { expectedRevision: state.revision, changes: buildApiChanges() };
  }
  function localPayload() {
    var changes = [];
    var ids = PATIENT ? D.PATIENT_FIELDS : D.ALL_FIELDS;
    ids.forEach(function (id) {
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
  function setFieldFromApi(f, id, value) {
    var type = D.fieldType(id);
    if (type === 'TEXTS') {
      f.value = Array.isArray(value) ? D.wordsText(value) : String(value);
      f.emptyList = Array.isArray(value) && !value.length;
    } else if (type === 'RECORDS') {
      if (Array.isArray(value)) {
        var obs = value.map(function (r) {
          if (r && typeof r === 'object') return String(r.observation || r.answer || r.text || JSON.stringify(r));
          return String(r);
        }).filter(Boolean);
        f.value = obs[0] || '';
        f.value2 = obs.length > 2 ? obs.slice(1).join('；') : (obs[1] || '');
        f.emptyList = !obs.length;
      } else { f.value = value == null ? '' : String(value); }
    } else {
      f.value = value == null ? '' : String(value);
    }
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
      if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; f.value2 = ''; f.emptyList = false; }
      else if (entry.answerState === 'ANSWERED' && entry.value != null) {
        setFieldFromApi(f, entry.fieldId, entry.value);
        f.unable = false;
      }
    });
    VIDEO_ITEMS.forEach(function (item) {
      fields[item.id] = { value: '', value2: '', unable: false, emptyList: false };
    });
    (detail.answers || []).forEach(function (entry) {
      if (VIDEO_ITEMS.some(function (item) { return item.id === entry.fieldId; })
          && entry.answerState === 'ANSWERED') fields[entry.fieldId].value = entry.value;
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
      state.feedback = { type: 'ok', text: '草稿已保存。' };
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
      state.feedback = { type: 'ok', text: '已提交待复核。' };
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
    return requiredFields().filter(function (id) { return !isFilled(id); });
  }
  function showValidationIssues(missing) {
    state.invalid = missing.slice();
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="mes-error-list">' +
      missing.map(function (id) {
        return '<li><a href="#' + anchorFor(id) + '">' + escapeHtml(D.fieldLabel(id)) + '</a></li>';
      }).join('') +
      '</ul><p class="hint" style="color:inherit">' + (PATIENT
        ? '未填与「无法完成」分开记录：请补全五轮实际复述与厨房物品词语，或显式勾选「无法完成」。'
        : '未填与「无法完成」分开记录；未填不能自动记为 0 分或错误。') + '</p>';
    box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function anchorFor(id) {
    var m;
    if ((m = /^mes\.(recall_\d)\./.exec(id))) return 'mes-' + m[1];
    if (id.indexOf('mes.fluency.') === 0) return 'mes-fluency';
    if (id.indexOf('mes.conflict.') === 0) return 'mes-conflict';
    if (id.indexOf('mes.go_no_go.') === 0) return 'mes-go_no_go';
    if (id.indexOf('mes.motor.') === 0) return 'mes-motor';
    if (id === TOTAL_FIELD) return 'mes-total';
    return 'mes-form';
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
  function saveDraft() {
    if (!canEdit()) return;
    if (API) { apiSave(); return; }
    if (!state.dirty) {
      state.feedback = { type: 'info', text: '没有需要保存的修改。' };
      render();
      return;
    }
    state.revision += 1;
    state.dirty = false;
    state.invalid = [];
    state.feedback = { type: 'info', text: '草稿已暂存。' };
    state.lastResponse = '';
    persistDraft();
    render();
  }
  function submitForm() {
    if (!canSubmit()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    var missingVideoTitles = PATIENT ? VIDEO_ITEMS.filter(function (v) { return !readPatientVideo(v.id); }).map(function (v) { return v.title; }) : [];
    if (missing.length || missingVideoTitles.length) {
      var blocked = [];
      if (missing.length) blocked.push(missing.length + ' 项作答未完成（未填不能自动记为 0 分或错误）');
      if (missingVideoTitles.length) blocked.push('视频未提交（' + missingVideoTitles.join('、') + '）');
      state.feedback = { type: 'error', text: '提交被拦截：' + blocked.join('；') + '，请先补全。' };
      if (missing.length) showValidationIssues(missing); else render();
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
      text: (resubmit ? '已重新提交。' : '已提交。') +
        (PATIENT ? '等待医生评分与复核。' : '复核页可读取本次提交的记录并进行通过或退回。')
    };
    state.lastResponse = 'POST /api/scale-records/rec-mes-01/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-mes-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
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

  // ---------- 患者端语音录音 + 语音转文字（STT ） ----------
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
  function voiceNameFor(key) {
    return 'mes-voice-' + key.replace(/[^a-z0-9]+/gi, '-') + '.webm';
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
      name: voiceNameFor(key),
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
    D.SPEECH.stt(blob, key, function (err, text) {
      var voice = voices[key];
      if (!voice) return;
      voice.transcript = text || '';
      persistPatientVoice(key);
      var f = state.fields[key];
      if (text && f && !f.unable) {
        if (D.fieldType(key) === 'TEXTS') {
          var existing = D.parseWords(f.value);
          f.value = D.wordsText(existing.concat(D.parseWords(text)));
          f.emptyList = false;
        } else {
          f.value = text;
        }
        state.dirty = true;
        removeInvalid(key);
      }
      state.feedback = {
        type: 'info',
        text: (fallbackText ? fallbackText + ' ' : '') +
          '语音转文字（示例转写）：已填入「' + D.fieldLabel(key) + '」，可继续修改；' +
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
    if (key === D.FLUENCY.wordsField) stopFluencyTimer();
    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      try { rec.mediaRecorder.stop(); return; } catch (e) { /* fallthrough */ }
    }
    stopStream(rec.stream);
    finishVoice(key);
  }
  function toggleVoice(key) {
    if (!PATIENT) return;
    var f = state.fields[key];
    if (f) { if (f.unable || !canEditField(key)) return; }
    else if (!canEdit()) return;
    if (recordings[key]) { stopRecording(key); return; }
    if (key === D.FLUENCY.wordsField) startFluencyTimer();
    recordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null, pending: true };
    render();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      finishVoice(key, '当前环境不支持麦克风录音。');
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!recordings[key]) { stopStream(stream); return; }
      var chunks = [];
      var recorder;
      try { recorder = new MediaRecorder(stream); } catch (e) {
        stopStream(stream);
        finishVoice(key, '浏览器无法启动录音。');
        return;
      }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stopStream(stream);
        var blob = null;
        try { blob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null; } catch (e) { blob = null; }
        if (recordings[key]) recordings[key].blob = blob;
        finishVoice(key);
      };
      recordings[key] = { stream: stream, mediaRecorder: recorder, chunks: chunks, blob: null };
      try { recorder.start(); render(); } catch (e) {
        stopStream(stream);
        finishVoice(key, '浏览器无法启动录音。');
      }
    }).catch(function () {
      if (!recordings[key]) return;
      finishVoice(key, '未获得麦克风权限或设备不可用，请检查浏览器权限；您也可以直接键入回答。');
    });
  }
  // 评分端逐字段语音示例转写填入
  function voiceFill(id) {
    var f = state.fields[id];
    if (!f || f.unable || !canEditField(id)) return;
    D.SPEECH.stt(null, id, function (err, text) {
      if (err || !text) return;
      if (D.fieldType(id) === 'TEXTS') {
        var existing = D.parseWords(f.value);
        f.value = D.wordsText(existing.concat(D.parseWords(text)));
        f.emptyList = false;
      } else {
        f.value = text;
      }
      state.dirty = true;
      removeInvalid(id);
      state.feedback = { type: 'info', text: '语音转写（示例）：已填入「' + D.fieldLabel(id) + '」，可继续修改。' };
      render();
    });
  }

  // ---------- 评分端参考值辅助（仅界面辅助，人工可改；缺项留空） ----------
  function numericVal(id) {
    var f = state.fields[id];
    if (!f || f.unable) return null;
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '' || !/^\d+$/.test(raw)) return null;
    return Number(raw);
  }
  function fillRecallScore(roundKey) {
    var round = D.roundByKey(roundKey);
    if (!round || groupUnable(roundKey) || !canEditField(D.recallField(roundKey, 'score'))) return;
    var units = unitFieldsOf(roundKey);
    var values = units.map(numericVal);
    var missing = values.filter(function (v) { return v === null; }).length;
    if (missing) {
      state.feedback = { type: 'info', text: '还有 ' + missing + ' 个要点未评，暂不填入回合得分（缺项留空，不自动合计）。' };
      render();
      return;
    }
    var sum = values.reduce(function (a, b) { return a + b; }, 0);
    state.fields[D.recallField(roundKey, 'score')].value = String(Math.min(10, sum));
    state.dirty = true;
    removeInvalid(D.recallField(roundKey, 'score'));
    state.feedback = { type: 'info', text: '已按 10 个要点填入「' + round.code + '」参考分 ' + Math.min(10, sum) + '；仍可人工修改。' };
    render();
  }
  function fillFluencyScore() {
    if (groupUnable('fluency') || !canEditField(D.FLUENCY.scoreField)) return;
    var words = D.parseWords(state.fields[D.FLUENCY.wordsField].value);
    if (!words.length) { state.feedback = { type: 'info', text: '尚未记录厨房物品词语；请先记录词语或按评定者判断人工填写得分。' }; render(); return; }
    var score = Math.min(10, words.length);
    state.fields[D.FLUENCY.scoreField].value = String(score);
    state.dirty = true;
    removeInvalid(D.FLUENCY.scoreField);
    state.feedback = { type: 'info', text: '已按记录词数 ' + words.length + ' 个填入参考分 ' + score + '（正确举例一个 1 分，封顶 10 分）；仍可人工修改。' };
    render();
  }
  function fillTapError(key) {
    var t = D.tapByKey(key);
    if (!t || groupUnable(key)) return;
    var filled = 0;
    for (var i = 1; i <= 15; i++) {
      var no = pad(i);
      var respId = D.tapResponseField(key, no);
      var errId = D.tapErrorField(key, no);
      if (!canEditField(errId)) continue;
      var rv = numericVal(respId);
      if (rv === null) continue;
      var expected = t.expected(t.sequence[i - 1]);
      state.fields[errId].value = rv === expected ? '正确' : '错误';
      removeInvalid(errId);
      filled++;
    }
    if (!filled) { state.feedback = { type: 'info', text: '尚未记录受试者敲击次数；请先填写各拍受试者敲击（明确未敲记 0）。' }; render(); return; }
    state.dirty = true;
    state.feedback = { type: 'info', text: '已按受试者敲击与应答参考填入 ' + filled + ' 拍参考判定（正确/错误）；未填应答的拍保持留空，可人工修改。' };
    render();
  }
  function fillTapScore(key) {
    var t = D.tapByKey(key);
    if (!t || groupUnable(key) || !canEditField('mes.' + key + '.score')) return;
    var errors = 0, marked = 0;
    for (var i = 1; i <= 15; i++) {
      var v = String((state.fields[D.tapErrorField(key, pad(i))] || {}).value || '').trim();
      if (v === '正确' || v === '错误') { marked++; if (v === '错误') errors++; }
    }
    if (!marked) { state.feedback = { type: 'info', text: '尚未标记任一拍的正确/错误；请先标记或按受试者应答填入参考判定。' }; render(); return; }
    var score = Math.max(0, 10 - errors);
    state.fields['mes.' + key + '.score'].value = String(score);
    state.dirty = true;
    removeInvalid('mes.' + key + '.score');
    state.feedback = { type: 'info', text: '已按已标记错误 ' + errors + ' 个填入参考分 ' + score + '（10 分起每错扣 1 分，最低 0 分；已标 ' + marked + ' / 15 拍）；仍可人工修改。' };
    render();
  }
  function fillMotorScore() {
    if (!canEditField('mes.motor.score')) return;
    var values = [], missing = 0;
    D.MOTOR_ACTIONS.forEach(function (a) {
      D.SIDES.forEach(function (s) {
        var id = D.motorScoreField(a.key, s.key);
        var f = fieldOf(id);
        if (f && f.unable) { missing++; return; }
        var v = numericVal(id);
        if (v === null) { missing++; return; }
        values.push(v);
      });
    });
    if (missing) {
      state.feedback = { type: 'info', text: '还有 ' + missing + ' 项左右手评分未填或无法完成，暂缓自动汇总（MAT-018：单手无法施测时保留另一侧评分）。' };
      render();
      return;
    }
    var sum = values.reduce(function (a, b) { return a + b; }, 0);
    state.fields['mes.motor.score'].value = String(sum);
    state.dirty = true;
    removeInvalid('mes.motor.score');
    state.feedback = { type: 'info', text: '已按 10 项左右手评分填入' + D.MOTOR_TITLE + '参考分 ' + sum + ' / 20；仍可人工修改。' };
    render();
  }
  function fillTotalScore() {
    if (!canEditField(TOTAL_FIELD)) return;
    var values = [], missing = 0;
    SECTION_SCORED.forEach(function (s) {
      var v = numericVal(s[0]);
      if (v === null) missing++; else values.push(v);
    });
    if (missing) {
      state.feedback = { type: 'info', text: '还有 ' + missing + ' 项部分得分未填或无法完成，暂缓自动汇总（含手部缺项时留存人工总分）。' };
      render();
      return;
    }
    var sum = values.reduce(function (a, b) { return a + b; }, 0);
    state.fields[TOTAL_FIELD].value = String(Math.min(100, sum));
    state.dirty = true;
    removeInvalid(TOTAL_FIELD);
    state.feedback = { type: 'info', text: '已按 9 部分得分填入 MES 参考总分 ' + Math.min(100, sum) + ' / 100；仍可人工修改（留存人工总分）。' };
    render();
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
      stopFluencyTimer();
      Object.keys(recordings).forEach(function (k) { clearVoice(k); });
      closeVideoCapture();
      Object.keys(videoInfo).forEach(function (k) {
        try { if (videoInfo[k] && videoInfo[k].url) URL.revokeObjectURL(videoInfo[k].url); } catch (e) { /* ignore */ }
      });
      videoInfo = {};
      fluencyTimer.remaining = D.FLUENCY.seconds;
      fluencyTimer.running = false;
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(VOICE_KEY);
      localStorage.removeItem(VIDEO_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (el.dataset.videoFile) {
      var vid = el.dataset.videoFile;
      var vfile = el.files && el.files[0];
      el.value = '';
      if (vfile) acceptVideoFile(vid, vfile);
      return;
    }
    if (!canEdit()) return;
    if (el.dataset.setRadio) {
      var id = el.dataset.setRadio;
      if (API && !apiEditable[id]) return;
      var f = state.fields[id];
      if (!f || f.unable) return;
      f.value = el.value;
      state.dirty = true;
      removeInvalid(id);
      updateDerived();
      return;
    }
    if (el.dataset.unableField) {
      var uid = el.dataset.unableField;
      if (API && !apiEditable[uid]) return;
      var uf = state.fields[uid];
      if (!uf) return;
      uf.unable = el.checked;
      if (el.checked) { uf.value = ''; uf.value2 = ''; uf.emptyList = false; }
      state.dirty = true;
      removeInvalid(uid);
      render();
      return;
    }
    if (el.dataset.unableGroup) {
      setGroupUnable(el.dataset.unableGroup, el.checked);
      render();
      return;
    }
    if (el.dataset.emptyList) {
      var eid = el.dataset.emptyList;
      if (API && !apiEditable[eid]) return;
      var ef = state.fields[eid];
      if (!ef || ef.unable) return;
      ef.emptyList = el.checked;
      if (el.checked) ef.value = '';
      state.dirty = true;
      removeInvalid(eid);
      render();
      return;
    }
    if (el.dataset.unableMotor) {
      var parts = el.dataset.unableMotor.split(':');
      var ids = motorSideGroup(parts[0], parts[1]);
      ids.forEach(function (mid) {
        if (API && !apiEditable[mid]) return;
        var mf = state.fields[mid];
        if (!mf) return;
        mf.unable = el.checked;
        if (el.checked) { mf.value = ''; mf.value2 = ''; mf.emptyList = false; }
        removeInvalid(mid);
      });
      state.dirty = true;
      render();
      return;
    }
  });

  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (!canEdit()) return;
    if (el.dataset.int) {
      var id = el.dataset.int;
      if (API && !apiEditable[id]) return;
      var f = state.fields[id];
      if (!f || f.unable) return;
      var def = D.fieldDef(id) || {};
      var v = el.value.trim();
      if (v !== '' && !/^\d+$/.test(v)) return;
      if (v !== '' && def.max != null && Number(v) > def.max) { v = String(def.max); el.value = v; }
      f.value = v;
      state.dirty = true;
      removeInvalid(id);
      updateDerived();
      return;
    }
    if (el.dataset.text) {
      var tid = el.dataset.text;
      if (API && !apiEditable[tid]) return;
      var tf = state.fields[tid];
      if (!tf || tf.unable) return;
      tf.value = el.value;
      state.dirty = true;
      removeInvalid(tid);
      updateDerived();
      return;
    }
    if (el.dataset.texts) {
      var xid = el.dataset.texts;
      if (API && !apiEditable[xid]) return;
      var xf = state.fields[xid];
      if (!xf || xf.unable) return;
      xf.value = el.value;
      if (el.value.trim() !== '') xf.emptyList = false;
      state.dirty = true;
      removeInvalid(xid);
      updateDerived();
      return;
    }
    if (el.dataset.rec1 || el.dataset.rec2) {
      var rid = el.dataset.rec1 || el.dataset.rec2;
      if (API && !apiEditable[rid]) return;
      var rf = state.fields[rid];
      if (!rf || rf.unable) return;
      if (el.dataset.rec1) rf.value = el.value; else rf.value2 = el.value;
      state.dirty = true;
      removeInvalid(rid);
      updateDerived();
    }
  });

  app.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'upload-video') {
      var vin = app.querySelector('#video-file-' + safeVideoId(btn.dataset.videoId));
      if (vin) vin.click();
      return;
    }
    if (action === 'request-video-camera') { openVideoCapture(btn.dataset.videoId); return; }
    if (action === 'retry-video') {
      var pending = videoInfo[btn.dataset.videoId];
      if (pending && pending.file) uploadPatientVideo(btn.dataset.videoId, pending.file, pending.name);
      return;
    }
    if (action === 'video-clear') { clearPatientVideo(btn.dataset.videoId); return; }
    if (action === 'speak-sentence') {
      var res = D.SPEECH.tts(D.SENTENCE_READ);
      state.feedback = {
        type: 'info',
        text: res.ok ? '正在朗读句子（当前使用浏览器语音；受试者端不显示句面）。' : '当前环境不支持语音播报；请由主试朗读句子（不要给受试者看）。'
      };
      render();
      return;
    }
    if (action === 'voice') { toggleVoice(btn.dataset.field); return; }
    if (action === 'voice-clear') {
      clearVoice(btn.dataset.field);
      state.feedback = { type: 'info', text: '已清除录音与语音转文字记录；回答文字保留，可继续修改。' };
      render();
      return;
    }
    if (action === 'voice-fill') { voiceFill(btn.dataset.field); return; }
    if (action === 'sync-patient-voice') {
      var rec = readPatientVoice(btn.dataset.field);
      state.feedback = { type: 'info', text: rec ? '已重新读取患者端录音与转写（' + rec.name + '）。' : '尚未收到患者端录音：请先在患者端完成语音输入并提交。' };
      render();
      return;
    }
    if (action === 'fill-recall-score') { fillRecallScore(btn.dataset.round); return; }
    if (action === 'fill-fluency-score') { fillFluencyScore(); return; }
    if (action === 'fill-tap-error') { fillTapError(btn.dataset.key); return; }
    if (action === 'fill-tap-score') { fillTapScore(btn.dataset.key); return; }
    if (action === 'fill-motor-score') { fillMotorScore(); return; }
    if (action === 'fill-total-score') { fillTotalScore(); return; }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'mes-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
