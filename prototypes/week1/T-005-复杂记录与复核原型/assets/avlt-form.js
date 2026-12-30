/* AVLT-H（听觉词汇学习测验）表单脚本（FE2）。
   两个版本共用本脚本与样式：
   - body[data-variant="patient"]：患者端，仅记录实际复述与再认判断，不显示评分与词标记；
   - body[data-variant="scored"]：评分端（scored），多轮词标记、正确数人工评分、再认判准。
   词表与指导语取自 SRC-01 p16 H3 / SRC-04 p3；字段 ID 与选项取自 resources/scales/avlt-v1.json
   （AVLT v1，规则版本 ad-course-avlt-v1）。支持本地演示和真实接口模式。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.AVLT;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? 'avlt-patient-final-record-v1' : 'avlt-t005-scored-record-v1';
  var SHARED_KEY = 'avlt-t005-shared-record-v1';
  // 患者端录音同步存储：同源页面共享，供医生评分端显示「患者原录音」与录音转文字
  var VOICE_KEY = 'avlt-t005-patient-voice-v1';
  var REPORTED = D.REPORTED_FIELD;
  var escapeHtml = D.escapeHtml, clone = D.clone, pad = D.pad;
  var ROUNDS = D.ROUNDS;
  var ROUND_KEYS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'];

  // 返回仓库中的前端原型界面（与仓库 main 一致）：医生工作台 / 患者端
  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var PATIENT_PORTAL_BASE = REPO_PROTOTYPE + 'patient.html';
  var PATIENT_PORTAL_URL = PATIENT_PORTAL_BASE + '#assessments';
  function workbenchUrl(screen) {
    return WORKBENCH_BASE + '&screen=' + screen;
  }
  var WORKBENCH_URL = workbenchUrl('evaluations');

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

  // ---------- 统一接口（docs/week1/api.md · T-012）：URL 带 recordId 时启用真实接口模式 ----------
  var API = window.AVLT_API && window.AVLT_API.enabled ? window.AVLT_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';

  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  function blankFields() {
    var fields = {};
    D.SCORED_REQUIRED_FIELDS.concat([REPORTED]).forEach(function (id) {
      fields[id] = { value: '', unable: false };
    });
    ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].forEach(function (key) {
      fields[D.spokenField(key)] = { value: '', unable: false };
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

  // ---------- 本地草稿与复核页共享状态 ----------
  function persistDraft() {
    if (API) return;
    try {
      var data = {
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: state.fields, history: state.history || [],
        returnReason: state.returnReason || '', returnReviewer: state.returnReviewer || ''
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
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
        var src = shared.fields[id];
        state.fields[id].value = src.value == null ? '' : src.value;
        state.fields[id].unable = !!src.unable;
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
  // 患者端语音输入：麦克风录音（MediaRecorder）+ 语音转文字（STT 接口预留，当前为示例转写）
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
  function fieldOf(id) { return state.fields[id]; }
  function roundOf(key) {
    if (key === 'n6') return D.N6;
    if (key === 'n7') return D.N7;
    for (var i = 0; i < ROUNDS.length; i++) if (ROUNDS[i].key === key) return ROUNDS[i];
    return null;
  }
  function roundTitle(key) {
    var r = roundOf(key);
    if (key === 'n1' || key === 'n2' || key === 'n3') return r.title;
    return r.code + ' ' + r.title;
  }
  function roundUnable(key) {
    var f = state.fields[D.scoreField(key)];
    return !!(f && f.unable);
  }
  function isFilled(id) {
    var f = state.fields[id];
    return !!(f && (f.unable || (f.value !== '' && f.value != null)));
  }
  function requiredFields() { return PATIENT ? D.PATIENT_REQUIRED_FIELDS : D.SCORED_REQUIRED_FIELDS; }
  function markedCorrect(key) {
    var count = 0;
    D.ROUND_FIELDS[key].marks.forEach(function (id) {
      var f = state.fields[id];
      if (f && f.value === '回忆正确') count++;
    });
    return count;
  }
  function recognitionCounts() {
    var correct = 0, errors = 0, answered = 0;
    D.N7_WORDS.forEach(function (w) {
      var f = state.fields[D.recognitionField(w.id)];
      if (!f || !f.value) return;
      answered++;
      var saysYes = f.value === '是';
      var isCorrect = w.target ? saysYes : !saysYes;
      if (isCorrect) correct++; else errors++;
    });
    return { correct: correct, errors: errors, answered: answered };
  }
  function filledCount() {
    return requiredFields().filter(isFilled).length;
  }

  // ---------- 顶栏 / 侧栏 / 页头 ----------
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
    var recordLabel = API ? API.recordId : 'rec-avlt-01';
    var versionLabel = API
      ? ('AVLT v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : 'AVLT v1 · 规则版本 ad-course-avlt-v1';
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
        ? '患者端：仅记录受试者的实际复述与再认判断，不显示评分与词标记；评分由医生在评分端完成。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端可标记每轮 12 词回忆情况、人工填写各轮正确数与再认判准，暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（缺少 ASSESS）：AVLT 记录字段只读，editableFieldIds 为空；绕过前端写入返回 403 FORBIDDEN。';
    }
    return '未获 rec-avlt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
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

  // ---------- 患者端 ----------
  function patientRoundHtml(r) {
    var id = 'avlt-' + r.key;
    var f = fieldOf(D.spokenField(r.key));
    var dis = (canEditField(D.spokenField(r.key)) && !(f && f.unable)) ? '' : ' disabled';
    return '<section class="panel stack avlt-section avlt-patient-section" id="' + id + '" aria-labelledby="' + id + '-title">' +
      '<div class="avlt-section-head"><h2 id="' + id + '-title">' + r.code + ' ' + r.title + '</h2>' +
      '<span class="avlt-range code" id="' + id + '-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(r.patientInstruction) + '</p></div>' +
      '<div class="row">' +
      '<button type="button" class="button" data-action="speak-words" data-round="' + r.key + '">' + escapeHtml(r.readLabel) + '</button>' +
      '<span class="avlt-hint">' + (r.key === 'n1' || r.key === 'n2' || r.key === 'n3'
        ? '点击后会依次读出 12 个词语（TTS 接口预留；可反复听写）。'
        : '点击后朗读本轮题目（TTS 接口预留）。') + '</span>' +
      '</div>' +
      '<div class="avlt-spoken">' +
      '<div class="avlt-spoken-label"><span class="avlt-answer-kind">您的回答（实际复述）</span></div>' +
      '<div class="avlt-answer-line">' +
      '<textarea id="field-' + D.spokenField(r.key).replace(/[^a-z0-9-]/gi, '-') + '" data-spoken="' + r.key + '" ' +
      'placeholder="请写下您记得的词语（顺序不限，不必都写满）"' + dis + '>' + escapeHtml(f ? f.value : '') + '</textarea>' +
      voiceBtnHtml(r.key) + '</div>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="' + r.key + '"' + (f && f.unable ? ' checked' : '') + (canEdit() ? '' : ' disabled') + '> 本轮无法完成</label>' +
      voicePanelHtml(r.key) +
      '</div>' +
      '<p class="field-error" id="' + id + '-error" hidden></p>' +
      '</section>';
  }

  function patientN6Html() {
    var f = fieldOf(D.spokenField('n6'));
    var dis = (canEditField(D.spokenField('n6')) && !(f && f.unable)) ? '' : ' disabled';
    var cues = D.N6_CATEGORIES.map(function (c) { return '<span class="avlt-cue-chip">' + c + '</span>'; }).join('');
    return '<section class="panel stack avlt-section avlt-patient-section" id="avlt-n6" aria-labelledby="avlt-n6-title">' +
      '<div class="avlt-section-head"><h2 id="avlt-n6-title">N6 分类线索回忆</h2><span class="avlt-range code" id="avlt-n6-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(D.N6.patientInstruction) + '</p></div>' +
      '<div class="avlt-cue-chips">' + cues + '</div>' +
      '<div class="avlt-spoken">' +
      '<div class="avlt-spoken-label"><span class="avlt-answer-kind">您的回答（按类别回忆）</span></div>' +
      '<div class="avlt-answer-line">' +
      '<textarea id="field-' + D.spokenField('n6').replace(/[^a-z0-9-]/gi, '-') + '" data-spoken="n6" placeholder="例如：花朵类：……；职业类：……；服饰类：……"' + dis + '>' + escapeHtml(f ? f.value : '') + '</textarea>' +
      voiceBtnHtml('n6') + '</div>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="n6"' + (f && f.unable ? ' checked' : '') + (canEdit() ? '' : ' disabled') + '> 本轮无法完成</label>' +
      voicePanelHtml('n6') +
      '</div>' +
      '<p class="field-error" id="avlt-n6-error" hidden></p>' +
      '</section>';
  }

  function patientRecRow(w, side, index) {
    var id = D.recognitionField(w.id);
    var f = fieldOf(id);
    var dis = (canEditField(id) && !roundUnable('n7')) ? '' : ' disabled';
    var name = 'rec-' + w.id;
    var segs = D.RECOGNITION_OPTIONS.map(function (opt) {
      return '<label><input type="radio" name="' + name + '" value="' + opt + '" data-answer="' + id + '"' +
        (f && f.value === opt ? ' checked' : '') + dis + '><span>' + opt + '</span></label>';
    }).join('');
    return '<div class="avlt-word-row" id="row-' + id.replace(/[^a-z0-9-]/gi, '-') + '" data-word-row="' + id + '">' +
      '<span class="avlt-word-name"><span class="avlt-no">' + (side === 'left' ? '左' : '右') + index + '</span>' + w.word + '</span>' +
      '<span class="row" style="gap:6px">' +
      '<button type="button" class="link" data-action="speak-word" data-word="' + w.word + '">朗读</button>' +
      '<span class="avlt-seg" role="group" aria-label="' + w.word + ' 刚才读过吗">' + segs + '</span>' +
      '</span></div>';
  }

  function patientN7Html() {
    var f = fieldOf(D.scoreField('n7'));
    var left = D.N7_LEFT.map(function (w, i) { return patientRecRow(w, 'left', i + 1); }).join('');
    var right = D.N7_RIGHT.map(function (w, i) { return patientRecRow(w, 'right', i + 1); }).join('');
    return '<section class="panel stack avlt-section avlt-patient-section" id="avlt-n7" aria-labelledby="avlt-n7-title">' +
      '<div class="avlt-section-head"><h2 id="avlt-n7-title">N7 再认</h2><span class="avlt-range code" id="avlt-n7-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(D.N7.patientInstruction) + '</p></div>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="n7"' + (f && f.unable ? ' checked' : '') + (canEdit() ? '' : ' disabled') + '> 本项无法完成</label>' +
      '<div class="avlt-rec-grid">' +
      '<div class="avlt-rec-col"><h3>词语组 A（左 1–12）</h3>' + left + '</div>' +
      '<div class="avlt-rec-col"><h3>词语组 B（右 1–12）</h3>' + right + '</div>' +
      '</div>' +
      '<p class="field-error" id="avlt-n7-error" hidden></p>' +
      '</section>';
  }

  // ---------- 评分端（scored） ----------
  function fieldElementId(id) {
    var safe = id.replace(/[^a-z0-9-]/gi, '-');
    return (/(\.word_\d+\.mark|\.n7\.(left|right)_\d+\.answer)$/.test(id) ? 'row-' : 'field-') + safe;
  }
  function fieldLabel(id) {
    if (id === REPORTED) return 'H3 表头得分';
    var m = /^avlt\.(n[1-7])\.(.+)$/.exec(id);
    if (!m) return id;
    var key = m[1], rest = m[2];
    var title = roundTitle(key);
    if (rest === 'score') return title + ' 正确数';
    if (rest === 'spoken') return title + ' 实际复述';
    var wm = /^word_(\d+)\.mark$/.exec(rest);
    if (wm) {
      var list = key === 'n6' ? D.N6_WORDS : D.TARGET_WORDS;
      var w = list.filter(function (item) { return item.no === wm[1]; })[0];
      return title + '·' + (w ? w.word : wm[1]);
    }
    var am = /^(left|right)_(\d+)\.answer$/.exec(rest);
    if (am) {
      var rec = (am[1] === 'left' ? D.N7_LEFT : D.N7_RIGHT)[Number(am[2]) - 1];
      return '再认·' + (rec ? rec.word : rest);
    }
    return title + ' ' + rest;
  }
  function invalidClass(id) {
    return state.invalid.indexOf(id) >= 0 ? ' avlt-row-invalid' : '';
  }
  function markRowHtml(roundKey, word, index, showCategory) {
    var id = D.markField(roundKey, word.no);
    var f = fieldOf(id);
    var dis = (canEditField(id) && !roundUnable(roundKey)) ? '' : ' disabled';
    var name = 'mark-' + roundKey + '-' + word.no;
    var segs = D.MARK_OPTIONS.map(function (opt, i) {
      return '<label class="' + (i === 0 ? 'is-ok' : 'is-no') + '"><input type="radio" name="' + name + '" value="' + opt +
        '" data-mark="' + id + '"' + (f && f.value === opt ? ' checked' : '') + dis + '><span>' + (i === 0 ? '✓ 回忆正确' : '✗ 未正确回忆') + '</span></label>';
    }).join('');
    return '<div class="avlt-word-row' + invalidClass(id) + '" id="' + fieldElementId(id) + '" data-word-row="' + id + '">' +
      '<span class="avlt-word-name"><span class="avlt-no">' + pad(index) + '</span>' + word.word +
      (showCategory && word.category ? '<span class="avlt-cat-tag">' + word.category + '</span>' : '') + '</span>' +
      '<span class="avlt-seg" role="group" aria-label="' + word.word + ' 回忆情况">' + segs + '</span></div>';
  }
  function scoredRoundHtml(r) {
    var id = 'avlt-' + r.key;
    var words = D.TARGET_WORDS.map(function (w, i) { return markRowHtml(r.key, w, i + 1, false); }).join('');
    var spoken = fieldOf(D.spokenField(r.key));
    var score = fieldOf(D.scoreField(r.key));
    var unable = roundUnable(r.key);
    var editable = canEdit();
    var editDis = editable ? '' : ' disabled';
    var valDis = (canEditField(D.spokenField(r.key)) && !unable) ? '' : ' disabled';
    var scoreDis = (canEditField(D.scoreField(r.key)) && !unable) ? '' : ' disabled';
    return '<section class="panel stack avlt-section" id="' + id + '" aria-labelledby="' + id + '-title">' +
      '<div class="avlt-section-head"><h2 id="' + id + '-title">' + r.code + ' ' + r.title + '</h2>' +
      '<span class="avlt-range code" id="' + id + '-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(r.instruction) + '</p></div>' +
      '<p class="avlt-hint">' + escapeHtml(r.hint) + '</p>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="' + r.key + '"' + (unable ? ' checked' : '') + editDis + '> 本轮无法完成（整轮字段记为无法完成）</label>' +
      '<div class="avlt-word-grid">' + words + '</div>' +
      patientVoicePanelHtml(r.key) +
      '<div class="avlt-spoken">' +
      '<div class="avlt-spoken-label"><span class="avlt-answer-kind">实际复述（按原样记录，可保留重复及侵入词）</span>' +
      '<button type="button" class="link" data-action="voice" data-round="' + r.key + '"' + valDis + '>语音输入（示例转写）</button></div>' +
      '<textarea id="' + fieldElementId(D.spokenField(r.key)) + '" data-spoken="' + r.key + '" placeholder="记录受试者实际说出的词语（可不填）"' + valDis + '>' + escapeHtml(spoken ? spoken.value : '') + '</textarea>' +
      '</div>' +
      '<div class="avlt-score-row">' +
      '<label for="' + fieldElementId(D.scoreField(r.key)) + '">正确数' +
      '<input id="' + fieldElementId(D.scoreField(r.key)) + '" type="number" min="0" max="12" step="1" inputmode="numeric" data-score="' + r.key + '" value="' + escapeHtml(score ? score.value : '') + '"' + scoreDis + '> / 12</label>' +
      '<button type="button" class="link" data-action="fill-score" data-round="' + r.key + '"' + scoreDis + '>按词标记填入参考值</button>' +
      '<span class="avlt-helper" id="avlt-' + r.key + '-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="' + id + '-error" hidden></p>' +
      '</section>';
  }
  function scoredN6Html() {
    var groups = D.N6_CATEGORIES.map(function (cat) {
      var rows = D.N6_WORDS.filter(function (w) { return w.category === cat; })
        .map(function (w) {
          var idx = Number(w.no);
          return markRowHtml('n6', w, idx, false);
        }).join('');
      return '<div class="avlt-cat"><h3>' + cat + '（4 词）</h3><div class="avlt-word-grid">' + rows + '</div></div>';
    }).join('');
    var spoken = fieldOf(D.spokenField('n6'));
    var score = fieldOf(D.scoreField('n6'));
    var unable = roundUnable('n6');
    var editable = canEdit();
    var editDis = editable ? '' : ' disabled';
    var valDis = (canEditField(D.spokenField('n6')) && !unable) ? '' : ' disabled';
    var scoreDis = (canEditField(D.scoreField('n6')) && !unable) ? '' : ' disabled';
    return '<section class="panel stack avlt-section" id="avlt-n6" aria-labelledby="avlt-n6-title">' +
      '<div class="avlt-section-head"><h2 id="avlt-n6-title">N6 分类线索回忆</h2><span class="avlt-range code" id="avlt-n6-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(D.N6.instruction) + '</p></div>' +
      '<p class="avlt-hint">' + escapeHtml(D.N6.hint) + '</p>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="n6"' + (unable ? ' checked' : '') + editDis + '> 本轮无法完成（整轮字段记为无法完成）</label>' +
      '<div class="avlt-cats">' + groups + '</div>' +
      patientVoicePanelHtml('n6') +
      '<div class="avlt-spoken">' +
      '<div class="avlt-spoken-label"><span class="avlt-answer-kind">实际复述（按原样记录）</span>' +
      '<button type="button" class="link" data-action="voice" data-round="n6"' + valDis + '>语音输入（示例转写）</button></div>' +
      '<textarea id="' + fieldElementId(D.spokenField('n6')) + '" data-spoken="n6" placeholder="记录受试者按线索说出的词语（可不填）"' + valDis + '>' + escapeHtml(spoken ? spoken.value : '') + '</textarea>' +
      '</div>' +
      '<div class="avlt-score-row">' +
      '<label for="' + fieldElementId(D.scoreField('n6')) + '">正确数' +
      '<input id="' + fieldElementId(D.scoreField('n6')) + '" type="number" min="0" max="12" step="1" inputmode="numeric" data-score="n6" value="' + escapeHtml(score ? score.value : '') + '"' + scoreDis + '> / 12</label>' +
      '<button type="button" class="link" data-action="fill-score" data-round="n6"' + scoreDis + '>按词标记填入参考值</button>' +
      '<span class="avlt-helper" id="avlt-n6-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="avlt-n6-error" hidden></p>' +
      '</section>';
  }
  function scoredRecRow(w, side, index) {
    var id = D.recognitionField(w.id);
    var f = fieldOf(id);
    var dis = (canEditField(id) && !roundUnable('n7')) ? '' : ' disabled';
    var name = 'rec-' + w.id;
    var segs = D.RECOGNITION_OPTIONS.map(function (opt) {
      return '<label><input type="radio" name="' + name + '" value="' + opt + '" data-answer="' + id + '"' +
        (f && f.value === opt ? ' checked' : '') + dis + '><span>' + opt + '</span></label>';
    }).join('');
    return '<div class="avlt-word-row' + invalidClass(id) + '" id="' + fieldElementId(id) + '" data-word-row="' + id + '">' +
      '<span class="avlt-word-name"><span class="avlt-no">' + (side === 'left' ? '左' : '右') + index + '</span>' + w.word +
      (w.target ? '<span class="avlt-cat-tag">R</span>' : '') + '</span>' +
      '<span class="avlt-seg" role="group" aria-label="' + w.word + ' 刚才读过吗">' + segs + '</span></div>';
  }
  function scoredN7Html() {
    var score = fieldOf(D.scoreField('n7'));
    var unable = roundUnable('n7');
    var editable = canEdit();
    var valDis = (editable && !unable) ? '' : ' disabled';
    var scoreDis = (canEditField(D.scoreField('n7')) && !unable) ? '' : ' disabled';
    var left = D.N7_LEFT.map(function (w, i) { return scoredRecRow(w, 'left', i + 1); }).join('');
    var right = D.N7_RIGHT.map(function (w, i) { return scoredRecRow(w, 'right', i + 1); }).join('');
    return '<section class="panel stack avlt-section" id="avlt-n7" aria-labelledby="avlt-n7-title">' +
      '<div class="avlt-section-head"><h2 id="avlt-n7-title">N7 再认</h2><span class="avlt-range code" id="avlt-n7-count"></span></div>' +
      '<div class="avlt-instruction"><p>' + escapeHtml(D.N7.instruction) + '</p></div>' +
      '<p class="avlt-hint">' + escapeHtml(D.N7.hint) + '</p>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-round="n7"' + (unable ? ' checked' : '') + (editable ? '' : ' disabled') + '> 本项无法完成（整项记为无法完成）</label>' +
      '<div class="avlt-rec-grid">' +
      '<div class="avlt-rec-col"><h3>左列（左 1–12）</h3>' + left + '</div>' +
      '<div class="avlt-rec-col"><h3>右列（右 1–12）</h3>' + right + '</div>' +
      '</div>' +
      '<p class="avlt-rec-note">标 R 的 12 个词为刚才读过的目标词；受试者答「是」表示认为该词刚才读过。再认正确数 = 答对的判断个数 = 24 − 错误数。</p>' +
      '<div class="avlt-score-row">' +
      '<label for="' + fieldElementId(D.scoreField('n7')) + '">正确数' +
      '<input id="' + fieldElementId(D.scoreField('n7')) + '" type="number" min="0" max="24" step="1" inputmode="numeric" data-score="n7" value="' + escapeHtml(score ? score.value : '') + '"' + scoreDis + '> / 24</label>' +
      '<button type="button" class="link" data-action="fill-score" data-round="n7"' + scoreDis + '>按判准填入参考值</button>' +
      '<span class="avlt-helper" id="avlt-n7-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="avlt-n7-error" hidden></p>' +
      '</section>';
  }

  function scoredIntroHtml() {
    var rep = fieldOf(REPORTED);
    var repDis = (canEditField(REPORTED) && !(rep && rep.unable)) ? '' : ' disabled';
    return '<section class="panel stack avlt-section" id="avlt-overview" aria-labelledby="avlt-overview-title">' +
      '<div class="avlt-section-head"><h2 id="avlt-overview-title">评分说明与表头得分（H3）</h2>' +
      '<span class="avlt-range code">AVLT-H · 规则版本 ad-course-avlt-v1</span></div>' +
      '<p class="avlt-hint">每正确记 1 分：N1–N5 每轮满分 12 分；N6 分类线索满分 12 分；N7 再认总分 = 24 − 错误数（满分 24 分）。受试者回答重复或错误不给予反馈。</p>' +
      '<div class="avlt-score-row">' +
      '<label for="' + fieldElementId(REPORTED) + '">H3 表头得分' +
      '<input id="' + fieldElementId(REPORTED) + '" type="number" min="0" max="1000" step="1" inputmode="numeric" data-reported="1" value="' + escapeHtml(rep ? rep.value : '') + '"' + repDis + '> 分</label>' +
      '<label class="avlt-unable"><input type="checkbox" data-unable-field="' + REPORTED + '"' + (rep && rep.unable ? ' checked' : '') + (canEditField(REPORTED) ? '' : ' disabled') + '> 无法记录</label>' +
      '<span class="avlt-helper">人工记录，保留原始；各轮结果单列，暂缓自动回填（字段字典）。</span>' +
      '</div>' +
      '<p class="avlt-norm-note">节点（手册 -1.0SD，≤ 节点为异常）—— 延迟回忆：50–59 岁 5 分，60–69 岁 4 分，70–79 岁 3 分；再认：50–59 岁 20 分，60–69 岁 19 分，70–79 岁 18 分。</p>' +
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
    var sections;
    if (PATIENT) {
      sections = ROUNDS.map(patientRoundHtml).join('') + patientN6Html() + patientN7Html();
    } else {
      // 评分说明与表头得分（H3）放在整个界面最后（N7 之后、量表总提交之前）
      sections = ROUNDS.map(scoredRoundHtml).join('') + scoredN6Html() + scoredN7Html() + scoredIntroHtml();
    }
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel avlt-final-submit" id="avlt-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary avlt-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel avlt-final-submit is-done" id="avlt-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) + '</p></div>' +
          statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="avlt-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      '<p class="hint" id="avlt-form-hint"></p>' +
      '</section></form>';
  }

  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>评分说明</h3>' +
        '<p class="hint">本页仅记录您的回答（实际复述与再认判断），不显示评分；评分由医生在评分端完成。</p></div>';
    }
    var rows = ROUND_KEYS.map(function (key) {
      var f = fieldOf(D.scoreField(key));
      var text = !f || f.unable ? '无法完成' : ((f.value === '' || f.value == null) ? '—' : String(f.value) + ' / ' + (key === 'n7' ? '24' : '12'));
      return '<div><span>' + roundTitle(key) + '</span><strong id="avlt-total-' + key + '">' + escapeHtml(text) + '</strong></div>';
    }).join('');
    var rep = fieldOf(REPORTED);
    rows += '<div><span>H3 表头得分</span><strong id="avlt-total-h3">' + escapeHtml(!rep || rep.unable ? '无法记录' : (rep.value === '' ? '—' : rep.value + ' 分')) + '</strong></div>';
    return '<div class="mmse-total-card"><h3>各轮正确数</h3><div class="avlt-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">N5 节点（≤ 异常）：50–59 岁 5 · 60–69 岁 4 · 70–79 岁 3；再认节点：20 · 19 · 18。</p></div>';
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
      '<div class="table-wrap"><table class="avlt-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }

  function asideHtml() {
    var links = ROUND_KEYS.map(function (key) {
      return '<a href="#avlt-' + key + '">' + escapeHtml(roundTitle(key)) + ' <span id="avlt-' + key + '-link-count" class="code"></span></a>';
    }).join('') + (!PATIENT ? '<a href="#avlt-overview">评分说明与表头得分（H3）</a>' : '');
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length +
      '" aria-valuenow="0" aria-label="AVLT 填写进度"><span class="progress-fill"></span></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 AVLT 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 AVLT 记录…</p>';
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
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-avlt-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-avlt-01 与 PATCH /api/scale-records/rec-avlt-01/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('听觉词汇学习测验（AVLT）', PATIENT ? 'AVLT-H · 请在安静环境中按提示完成，全程约 20–30 分钟' : 'AVLT-H · 多轮回忆 / 分类线索 / 再认', statusBadgeHtml());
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
      html += '<section class="panel stack"><p class="avlt-patient-tip">本测验由医生发出 12 个词语，请您仔细听并记住；听完每一轮后，尽可能多地说出您记得的词语。中途会有 5 分钟和 20 分钟延迟回忆（请配合医生完成其他事项），最后是分类提示回忆与 24 词再认。所有题目都可以用键盘输入或点击「语音输入」。</p></section>';
    }
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }
  function sectionProgress(key) {
    var ids = D.ROUND_FIELDS[key].marks.slice();
    if (PATIENT) {
      if (key !== 'n7') ids = [D.spokenField(key)];
    } else {
      ids.push(D.scoreField(key));
    }
    var done = ids.filter(isFilled).length;
    return done + ' / ' + ids.length;
  }
  function finalHintText() {
    var missing = requiredFields().length - filledCount();
    var resubmit = state.status === 'RETURNED';
    if (missing > 0) {
      return PATIENT
        ? '还有 ' + missing + ' 项未完成，全部填写后才能' + (resubmit ? '重新提交' : '提交给医生') + '。'
        : '还有 ' + missing + ' 项未完成（词标记、正确数或再认判断），整份填完后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '所有题目已填写，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '所有词标记、正确数与再认判断已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function updateDerived() {
    if (!account().visible) return;
    var required = requiredFields();
    var done = filledCount();
    var percent = Math.round(done * 100 / required.length);
    setText('#score-percent', percent + '%');
    if (PATIENT) {
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项 · 实际复述 6 轮与再认 24 词');
    } else {
      var scoredRounds = ROUND_KEYS.filter(function (k) { return isFilled(D.scoreField(k)); }).length;
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项 · 已填正确数 ' + scoredRounds + ' / 7 轮');
    }
    var bar = app.querySelector('#score-progress');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(done));
      bar.style.setProperty('--portion', String(done / required.length));
    }
    ROUND_KEYS.forEach(function (key) {
      var text = sectionProgress(key);
      setText('#avlt-' + key + '-count', text);
      setText('#avlt-' + key + '-link-count', text);
    });
    if (!PATIENT) {
      ROUND_KEYS.forEach(function (key) {
        var f = fieldOf(D.scoreField(key));
        setText('#avlt-total-' + key, !f || f.unable ? '无法完成' : ((f.value === '' || f.value == null) ? '—' : String(f.value) + ' / ' + (key === 'n7' ? '24' : '12')));
      });
      var rep = fieldOf(REPORTED);
      setText('#avlt-total-h3', !rep || rep.unable ? '无法记录' : (rep.value === '' ? '—' : rep.value + ' 分'));
      ROUND_KEYS.forEach(function (key) {
        var helper = app.querySelector('#avlt-' + key + '-helper');
        if (!helper) return;
        if (key === 'n7') {
          var rc = recognitionCounts();
          helper.innerHTML = '按判准参考：答对 <strong>' + rc.correct + '</strong> · 答错 <strong>' + rc.errors + '</strong>（已答 ' + rc.answered + ' / 24；仅供参考，不自动写入）';
        } else {
          var marked = markedCorrect(key);
          helper.innerHTML = '已标记「回忆正确」<strong>' + marked + '</strong> 个 / 12（仅供参考，不自动写入）';
        }
      });
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : buildPayload(), null, 2);
    } else {
      var phint = app.querySelector('#avlt-form-hint');
      if (phint) phint.textContent = finalHintText();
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
      if (f.unable) {
        changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null });
        return;
      }
      if (f.value === '' || f.value == null) return;
      var value = f.value;
      if (id === REPORTED || /\.score$/.test(id)) {
        var num = Number(value);
        if (!Number.isNaN(num)) value = num;
      }
      changes.push({ fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: value });
    });
    return { expectedRevision: state.revision, changes: changes };
  }

  // ---------- 校验与保存 ----------
  function missingFields() {
    return requiredFields().filter(function (id) { return !isFilled(id); });
  }
  function showValidationIssues(missing) {
    state.invalid = missing;
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="avlt-error-list">' +
      missing.slice(0, 40).map(function (id) {
        return '<li><a href="#' + fieldElementId(id) + '">' + escapeHtml(fieldLabel(id)) + '</a></li>';
      }).join('') +
      (missing.length > 40 ? '<li>…另有 ' + (missing.length - 40) + ' 项未完成</li>' : '') +
      '</ul><p class="hint" style="color:inherit">未填与「无法完成」分开记录；未填不能自动记为错误或 0 分。</p>';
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
    state.feedback = { type: 'info', text: '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
    state.lastResponse = '';
    persistDraft();
    render();
  }

  function submitForm() {
    if (!canSubmit()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    if (missing.length) {
      state.feedback = { type: 'error', text: '提交被拦截：还有 ' + missing.length + ' 项未完成，请先补全（未填不能自动记为 0 分或错误）。' };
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
    state.lastResponse = 'POST /api/scale-records/rec-avlt-01/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-avlt-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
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

  // ---------- 统一接口模式：详情/配置读取、changes 保存、提交 ----------
  function applyApiEffective(actions) {
    apiAccount.actions = actions || [];
    apiAccount.canAssess = apiAccount.actions.indexOf('ASSESS') >= 0;
    apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0;
  }
  function applyApiEditable(ids) {
    apiEditable = {};
    (ids || []).forEach(function (id) { apiEditable[id] = true; });
  }
  function apiFieldType(id) {
    if (/\.spoken$/.test(id)) return 'TEXTS';
    if (id === REPORTED || /\.score$/.test(id)) return 'INTEGER';
    return 'CHOICE';
  }
  function apiToDisplay(id, value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.join('、');
    return String(value);
  }
  function displayToApi(id, value) {
    var type = apiFieldType(id);
    if (type === 'INTEGER') return Number(value);
    if (type === 'TEXTS') return [String(value).trim()];
    return String(value);
  }
  function apiEntryFor(id, f) {
    if (!f) return null;
    if (f.unable) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNABLE_TO_COMPLETE', value: null };
    if (f.value === '' || f.value == null) return { fieldId: id, occurrenceKey: 'default', answerState: 'UNANSWERED', value: null };
    return { fieldId: id, occurrenceKey: 'default', answerState: 'ANSWERED', value: displayToApi(id, f.value) };
  }
  function apiEntriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      var cur = apiEntryFor(id, state.fields[id]);
      var old = apiEntryFor(id, state.savedFields ? state.savedFields[id] : null);
      if (!apiEntriesEqual(cur, old)) changes.push(cur);
    });
    return changes;
  }
  function apiPreviewPayload() {
    return { expectedRevision: state.revision, changes: buildApiChanges() };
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

  // ---------- 交互 ----------
  function setFieldValue(id, value) {
    var f = state.fields[id];
    if (!f) return;
    f.value = value;
    state.dirty = true;
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
  }
  function toggleRoundUnable(key, checked) {
    var defs = D.ROUND_FIELDS[key];
    if (checked && defs.spoken) clearVoice(key);
    var ids = defs.marks.slice();
    ids.push(defs.score);
    if (defs.spoken) ids.push(defs.spoken);
    if (key === 'n7' && !PATIENT) { /* score & answers covered */ }
    ids.forEach(function (id) {
      if (API && !apiEditable[id]) return;
      var f = state.fields[id];
      if (!f) return;
      f.unable = !!checked;
      if (checked) f.value = '';
      var idx = state.invalid.indexOf(id);
      if (idx >= 0) state.invalid.splice(idx, 1);
    });
    state.dirty = true;
  }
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
    ROUND_KEYS.forEach(function (key) { clearVoice(key); });
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(VOICE_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  function speakWords(key) {
    var r = roundOf(key);
    if (!r) return;
    var text;
    if (PATIENT) {
      text = (key === 'n1' || key === 'n2' || key === 'n3')
        ? '请听：' + D.TARGET_WORDS.map(function (w) { return w.word; }).join('，')
        : r.patientInstruction;
    } else {
      text = r.instruction;
    }
    var res = D.SPEECH.tts(text);
    state.feedback = {
      type: 'info',
      text: res.ok ? '正在朗读「' + r.code + '」' + (PATIENT && /n[1-3]/.test(key) ? '的 12 个词语' : '题目') + '（浏览器 TTS，接口预留）。'
        : '当前环境不支持语音播报（TTS 接口预留）；请由医生掌握节奏或按文字阅读。'
    };
    render();
  }

  // ---------- 患者端语音输入：麦克风录音 + 语音转文字（STT 接口预留） ----------
  var MIC_SVG = '<svg class="avlt-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>';
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }
  function isRoundRecording(key) { return !!recordings[key]; }
  // 患者录音同步存取（患者端 → 医生评分端「患者原录音」）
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
  function persistPatientVoice(key) {
    var v = voices[key];
    if (!v) return;
    var map = readPatientVoiceMap();
    var record = { name: v.name, source: v.source, transcript: v.transcript || '', dataUrl: v.dataUrl || '', savedAt: '2026-12-16 11:05' };
    map[key] = record;
    if (!writePatientVoiceMap(map)) {
      // 存储空间不足时退化为仅同步转写，仍保留音频回放（当前页面内）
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
  function readPatientVoice(key) {
    var map = readPatientVoiceMap();
    return map[key] || null;
  }
  function patientVoicePanelHtml(key) {
    if (PATIENT) return '';
    var rec = readPatientVoice(key);
    var head = '<div class="row between"><span class="avlt-answer-kind">患者原录音</span>' +
      (rec
        ? '<span class="avlt-badge ok">' + (rec.source === '模拟录音' ? '患者录音（模拟）' : '患者原录音已同步') + '</span>'
        : '<span class="avlt-badge empty">尚未收到患者录音</span>') +
      '<span class="row" style="gap:8px"><span class="hint">' + escapeHtml(rec ? rec.name : '') + '</span>' +
      '<button type="button" class="link" data-action="sync-patient-voice" data-round="' + key + '">刷新</button></span></div>';
    if (!rec) {
      return '<div class="avlt-voice-info avlt-patient-voice is-empty" id="avlt-patient-voice-' + key + '">' + head +
        '<p class="hint">患者端（avlt-form-patient.html）完成语音输入并提交后，这里会显示患者的原录音与录音转文字。</p></div>';
    }
    return '<div class="avlt-voice-info avlt-patient-voice" id="avlt-patient-voice-' + key + '">' + head +
      (rec.dataUrl
        ? '<audio class="avlt-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>'
        : '<p class="hint">未保存音频文件，仅保留转写。</p>') +
      '<div class="avlt-stt"><span class="avlt-answer-kind">录音转文字（患者端转写）</span>' +
      '<p class="avlt-stt-text">' + escapeHtml(rec.transcript || (fieldOf(D.spokenField(key)).value || '—')) + '</p></div>' +
      '</div>';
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
    if (PATIENT) removePatientVoice(key);
  }
  function voiceBtnHtml(key) {
    var recording = isRoundRecording(key);
    var hasVoice = !!voices[key];
    var editable = canEditField(D.spokenField(key)) && !roundUnable(key);
    var label = recording ? '停止录音' : (hasVoice ? '重新录音' : '语音输入');
    return '<button type="button" class="button avlt-voice-btn' + (recording ? ' is-recording' : '') +
      '" data-action="voice" data-round="' + key + '"' + (editable ? '' : ' disabled') +
      ' aria-pressed="' + (recording ? 'true' : 'false') + '">' + MIC_SVG + label + '</button>';
  }
  function voicePanelHtml(key) {
    var recording = isRoundRecording(key);
    var voice = voices[key];
    if (!recording && !voice) return '';
    if (recording) {
      return '<div class="avlt-voice-info is-recording" role="status"><span class="avlt-rec-dot" aria-hidden="true"></span>' +
        '正在录音… 请说出您的回答，完成后点击「停止录音」。<span class="hint">（录音仅用于语音转文字辅助填写，保存前不会提交）</span></div>';
    }
    var statusText = voice.source === '模拟录音' ? '录音完成（模拟录音）' : '录音已保存';
    return '<div class="avlt-voice-info">' +
      '<div class="row between"><span class="avlt-badge ok">' + statusText + '</span>' +
      '<span class="hint">' + escapeHtml(voice.name) + '</span></div>' +
      (voice.url ? '<audio class="avlt-voice-audio" controls preload="none" src="' + escapeHtml(voice.url) + '"></audio>' : '') +
      '<div class="avlt-stt"><span class="avlt-answer-kind">语音转文字（STT 接口预留，当前为示例转写）</span>' +
      '<p class="avlt-stt-text" id="avlt-stt-' + key + '">' + escapeHtml(voice.transcript || '正在识别…') + '</p></div>' +
      '<div class="row between"><span class="hint">转写已填入上方回答，可继续修改；再次点击「重新录音」可替换。</span>' +
      (canEdit() ? '<button type="button" class="link" data-action="voice-clear" data-round="' + key + '">清除录音</button>' : '') + '</div>' +
      '</div>';
  }
  function finishVoice(key, fallbackText) {
    var rec = recordings[key];
    delete recordings[key];
    var blob = rec && rec.blob ? rec.blob : null;
    var url = '';
    if (blob) { try { url = URL.createObjectURL(blob); } catch (e) { url = ''; } }
    if (voices[key]) { try { if (voices[key].url) URL.revokeObjectURL(voices[key].url); } catch (e) { /* ignore */ } }
    voices[key] = {
      url: url,
      name: 'avlt-voice-' + key + '.webm',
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
    var id = D.spokenField(key);
    D.SPEECH.stt(blob, key, function (err, text) {
      var voice = voices[key];
      if (!voice) return;
      voice.transcript = text || '';
      persistPatientVoice(key);
      var f = state.fields[id];
      if (text && f && !f.unable) {
        f.value = text;
        state.dirty = true;
        var idx = state.invalid.indexOf(id);
        if (idx >= 0) state.invalid.splice(idx, 1);
      }
      state.feedback = {
        type: 'info',
        text: (fallbackText ? fallbackText + ' ' : '') +
          '语音转文字（STT 接口预留，当前为示例转写）：已填入「' + roundOf(key).code + '」实际复述，可继续修改；' +
          (blob ? '录音 ' + voice.name + ' 已保存，可在本页回放。' : '未获得有效录音，已按模拟录音处理。')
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
    if (rec.mediaRecorder && rec.mediaRecorder.state !== 'inactive') {
      try { rec.mediaRecorder.stop(); return; } catch (e) { /* fallthrough */ }
    }
    stopStream(rec.stream);
    finishVoice(key);
  }
  function toggleVoice(key) {
    var f = state.fields[D.spokenField(key)];
    if (!f || f.unable || !canEditField(D.spokenField(key))) return;
    if (recordings[key]) { stopRecording(key); return; }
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

  function voiceFill(key) {
    var id = D.spokenField(key);
    var f = state.fields[id];
    if (!f || f.unable || !canEditField(id)) return;
    D.SPEECH.stt(null, key, function (err, text) {
      if (err || !text) return;
      var existing = (state.fields[id].value || '').trim();
      state.fields[id].value = existing ? existing + '；' + text : text;
      state.dirty = true;
      var idx = state.invalid.indexOf(id);
      if (idx >= 0) state.invalid.splice(idx, 1);
      state.feedback = { type: 'info', text: '语音转写（示例，STT 接口预留）：已填入「' + roundOf(key).code + '」实际复述，可继续修改。' };
      render();
    });
  }

  function fillScore(key) {
    var f = state.fields[D.scoreField(key)];
    if (!f || f.unable || !canEditField(D.scoreField(key))) return;
    var value = key === 'n7' ? recognitionCounts().correct : markedCorrect(key);
    f.value = String(value);
    state.dirty = true;
    var scoreId = D.scoreField(key);
    var idx = state.invalid.indexOf(scoreId);
    if (idx >= 0) state.invalid.splice(idx, 1);
    state.feedback = { type: 'info', text: '已按当前标记把「' + roundOf(key).code + '」正确数填入参考值 ' + value + '；仍可人工修改。' };
    render();
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (!canEdit()) return;
    if (el.dataset.mark) { setFieldValue(el.dataset.mark, el.value); render(); return; }
    if (el.dataset.answer) { setFieldValue(el.dataset.answer, el.value); render(); return; }
    if (el.dataset.unableRound) { toggleRoundUnable(el.dataset.unableRound, el.checked); render(); return; }
    if (el.dataset.unableField) {
      var uf = state.fields[el.dataset.unableField];
      if (uf) {
        uf.unable = el.checked;
        if (el.checked) uf.value = '';
        state.dirty = true;
      }
      render();
      return;
    }
  });

  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (!canEdit()) return;
    if (el.dataset.spoken) {
      setFieldValue(D.spokenField(el.dataset.spoken), el.value);
      updateDerived();
      return;
    }
    if (el.dataset.score) {
      var v = el.value.trim();
      if (v !== '' && !/^\d+$/.test(v)) return;
      var max = el.dataset.score === 'n7' ? 24 : 12;
      if (v !== '' && Number(v) > max) v = String(max);
      setFieldValue(D.scoreField(el.dataset.score), v);
      updateDerived();
      return;
    }
    if (el.dataset.reported) {
      var rv = el.value.trim();
      if (rv !== '' && !/^\d+$/.test(rv)) return;
      setFieldValue(REPORTED, rv);
      updateDerived();
      return;
    }
  });

  app.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'speak-words') { speakWords(btn.dataset.round); return; }
    if (action === 'speak-word') {
      var res = D.SPEECH.tts(btn.dataset.word);
      state.feedback = { type: 'info', text: res.ok ? '正在朗读词语：' + btn.dataset.word : '当前环境不支持语音播报（TTS 接口预留）。' };
      render();
      return;
    }
    if (action === 'voice') {
      if (PATIENT) toggleVoice(btn.dataset.round); else voiceFill(btn.dataset.round);
      return;
    }
    if (action === 'voice-clear') {
      clearVoice(btn.dataset.round);
      state.feedback = { type: 'info', text: '已清除录音与语音转文字记录；回答文字保留，可继续修改。' };
      render();
      return;
    }
    if (action === 'sync-patient-voice') {
      var count = Object.keys(readPatientVoiceMap()).length;
      state.feedback = { type: 'info', text: count ? '已重新读取患者端录音与转写（当前共 ' + count + ' 轮有患者录音）。' : '尚未收到患者端录音：请先在患者端完成语音输入。' };
      render();
      return;
    }
    if (action === 'fill-score') { fillScore(btn.dataset.round); return; }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
    if (btn.tagName === 'A' && btn.getAttribute('href') && btn.getAttribute('href').charAt(0) === '#') {
      // 错误列表定位由原生锚点处理
    }
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'avlt-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
