/* ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表）表单脚本（FE2）。
   两个版本共用本脚本与样式（外壳沿用 mmse-form.css，ADAS 补充样式见 adas-form.css）：
   - body[data-variant="patient"]：患者端，仅采集受试者可作答的逐词「是／否」——第 1 项单词回忆 3 试×10 词、
     第 7 项单词辨认 3 试×24 词（目标词 12 项/试写入统一接口，干扰词仅本地记录）；提供「朗读本试单词」（TTS 预留）；
     第 2–6、8–12 项为医生施测只读说明；不显示评分与总分；
   - body[data-variant="scored"]：评分端（scored），按原表逐项记录：第 1 项 3 试×10 词 是/否 + 每试未能回忆单词数 +
     单词回忆得分；第 2 项 17 项命名对/错（0–5 映射）；第 3 项 5 步指令、第 4 项 4 幅结构图、第 5 项 5 步意向性练习、
     第 6 项 8 问定向；第 7 项 3 试×24 词（12 目标词 + 12 干扰词）是/否 + 每试回答错误目标单词数 + 单词辨认得分；
     第 8–12 项 0–5 总体评分；派生三轮对照均值、ADAS-Cog 总分（0–75，保留两位小数）与对照总分；
     逐词/轮次及第 2–6 项逐项记录为参考辅助，最终以 12 项人工核定分与总分为准（MAT-011 / MAT-020）。
   字段、类型、范围、选项、occurrence 与规则版本取自 resources/scales/adas-cog-v1.json
   （ADAS-Cog v1 / ad-course-adascog12-v1，20 个定义字段，按 occurrence 展开 88 项）；题面与评分标准取自
   6.ADAS-cog.pdf 第 1–5 页（原量表第 13–17 页）。配置未开放 allowUnable（answerStates 仅 ANSWERED／UNANSWERED），
   故本表不提供「无法完成」态；第 1、7 项 NUMBER 人工分允许原始精度（最多 6 位小数），展示按 HALF_UP 两位小数。
   URL 带 recordId 时启用 T-012 统一接口（adas-api.js），否则为本地演示（localStorage 共享）。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.ADAS;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? D.KEYS.patientDraft : D.KEYS.scoredDraft;
  var SHARED_KEY = D.KEYS.shared;
  var escapeHtml = D.escapeHtml, clone = D.clone;

  // 返回仓库中的前端原型界面（与 AVLT／MoCA／MES 一致）：医生工作台 / 患者端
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
  var API = window.ADAS_API && window.ADAS_API.enabled ? window.ADAS_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';

  function blankFields() {
    var fields = {};
    D.ALL_FIELDS.forEach(function (id) { fields[id] = { value: '' }; });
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
        if (draft.fields[id]) {
          draft.fields[id].value = data.fields[id].value == null ? '' : data.fields[id].value;
        }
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
      if (f.value === '' || f.value == null) return;
      out[id] = { value: f.value == null ? '' : f.value };
    });
    return out;
  }
  function writeShared(patch) {
    if (API) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      if (!data.fields || (patch && patch.fields)) data.fields = sharedFieldsSnapshot();
      data.updatedAt = '2026-12-30 10:05';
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

  var apiConfig = null;
  function applyApiConfiguration(config) {
    apiConfig = null;
    if (!config || !Array.isArray(config.fields)) return;
    var map = {};
    config.fields.forEach(function (f) {
      if (!f || !f.fieldId) return;
      var occ = f.occurrenceKey || 'default';
      var inst = map[f.fieldId] || (map[f.fieldId] = { instances: {} });
      inst.instances[occ] = {
        readOnly: !!f.readOnly,
        applicable: f.applicable !== false,
        answerStates: f.answerStates || ['ANSWERED', 'UNANSWERED']
      };
    });
    apiConfig = map;
  }
  function isApiEditable(id) {
    var def = D.fieldDef(id);
    if (!def || def.localOnly) return false;
    if (!(apiEditable[def.fieldId] || apiEditable[id])) return false;
    if (apiConfig) {
      var inst = apiConfig[def.fieldId];
      if (!inst) return false;
      var entry = inst.instances[def.occurrenceKey || 'default'];
      if (!entry || entry.readOnly || entry.applicable === false) return false;
      if ((entry.answerStates || []).indexOf('ANSWERED') < 0) return false;
    }
    return true;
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
    var def = D.fieldDef(id);
    if (!def || D.isDerived(id)) return false;
    if (!canEditStatus()) return false;
    if (API) {
      if (def.localOnly) return canEdit();
      return isApiEditable(id);
    }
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
    return f.value !== '' && f.value != null;
  }
  function isFilled(id) {
    var f = state.fields[id];
    if (!f) return false;
    var def = D.fieldDef(id);
    if (!def) return false;
    if (def.type === 'DERIVED') return false;
    return String(f.value == null ? '' : f.value).trim() !== '';
  }
  function requiredFields() { return PATIENT ? D.PATIENT_REQUIRED_FIELDS : D.SCORED_REQUIRED_FIELDS; }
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
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-30';
    var recordLabel = API ? API.recordId : D.SCALE.recordId;
    var versionLabel = API
      ? ('ADAS-Cog v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : ('ADAS-Cog v' + D.SCALE.version + ' · 规则版本 ' + D.SCALE.ruleVersion);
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
        ? '患者端：仅采集受试者可作答的逐词「是／否」（第 1 项 3 试×10 词、第 7 项 3 试×24 词，目标词写入统一接口、干扰词仅本地记录），含「朗读本试单词」（TTS 预留）；不显示评分与总分。'
        : '有效操作 READ / ASSESS / SUBMIT：评分端按 ADAS-Cog 原表逐项记录 12 项分项得分、第 1 项 3 试×10 词与第 7 项 3 试×24 词逐词作答、每轮错误数、第 2–6 项逐项对/错与参考值、第 8–12 项 0–5 选项；派生三轮对照均值、总分与对照总分；暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（缺少 ASSESS）：ADAS-Cog 人工评分与逐词作答字段 requiresAssess，editableFieldIds 为空；绕过前端写入（含 adas.naming / adas.total）返回 403 FORBIDDEN。';
    }
    return '未获 ' + D.SCALE.recordId + ' 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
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

  // ---------- 通用控件 ----------
  var YES_NO_OPTIONS = [['1', '是', 'is-ok'], ['0', '否', 'is-no']];
  var RIGHT_WRONG_OPTIONS = [['对', '对', 'is-ok'], ['错', '错', 'is-no']];
  var CORRECT_WRONG_OPTIONS = [['正确', '正确', 'is-ok'], ['错误', '错误', 'is-no']];

  function safeId(id) { return String(id).replace(/[^a-z0-9-]/gi, '-'); }
  function intInputHtml(id, extraAttr, labelSuffix) {
    var def = D.fieldDef(id) || {};
    var f = fieldOf(id) || { value: '' };
    var dis = canEditField(id) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<input id="field-' + safeId(id) + '" type="number" min="' + (def.min != null ? def.min : 0) + '" max="' + (def.max != null ? def.max : 1000) +
      '" step="1" inputmode="numeric" data-int="' + id + '" value="' + escapeHtml(f.value) + '"' + (extraAttr || '') +
      (invalid ? ' aria-invalid="true"' : '') + dis + '>' + (labelSuffix || '');
  }
  function numberInputHtml(id, extraAttr, labelSuffix) {
    var def = D.fieldDef(id) || {};
    var f = fieldOf(id) || { value: '' };
    var dis = canEditField(id) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<input id="field-' + safeId(id) + '" type="number" min="' + (def.min != null ? def.min : 0) + '" max="' + (def.max != null ? def.max : 1000) +
      '" step="any" inputmode="decimal" data-number="' + id + '" value="' + escapeHtml(f.value) + '"' + (extraAttr || '') +
      (invalid ? ' aria-invalid="true"' : '') + dis + '>' + (labelSuffix || '');
  }
  function segHtml(id, options, disabled) {
    var f = fieldOf(id) || { value: '' };
    var dis = (disabled || !canEditField(id)) ? ' disabled' : '';
    var name = 'seg-' + safeId(id);
    return '<span class="adas-seg" role="group" id="seg-' + safeId(id) + '">' + options.map(function (opt) {
      var val = String(opt[0]);
      var cls = opt[2] || (val === '0' ? 'is-no' : 'is-ok');
      return '<label class="' + cls + '">' +
        '<input type="radio" name="' + name + '" value="' + escapeHtml(val) + '" data-set-radio="' + id + '"' +
        (String(f.value) === val ? ' checked' : '') + dis + '><span>' + escapeHtml(opt[1]) + '</span></label>';
    }).join('') + '</span>';
  }
  function checkFieldHtml(id, label) {
    var f = fieldOf(id) || { value: '' };
    var dis = canEditField(id) ? '' : ' disabled';
    return '<label class="adas-check-line"><input type="checkbox" data-check-field="' + id + '"' + (f.value === '1' ? ' checked' : '') + dis + '><span>' + escapeHtml(label) + '</span></label>';
  }
  function optionListHtml(fieldId) {
    var item = null;
    D.ITEMS.forEach(function (it) { if (it.field === fieldId) item = it; });
    if (!item) return '';
    var rating = D.RATING_ITEMS[item.key];
    if (!rating) return '';
    var f = fieldOf(fieldId) || { value: '' };
    var dis = !canEditField(fieldId);
    return '<div class="adas-option-list" role="radiogroup" aria-label="' + escapeHtml(item.title + ' 评分选项') + '">' + rating.options.map(function (o) {
      var v = String(o[0]);
      return '<label class="adas-option' + (dis ? ' is-disabled' : '') + '">' +
        '<input type="radio" name="seg-' + safeId(fieldId) + '" value="' + v + '" data-set-radio="' + fieldId + '"' +
        (String(f.value) === v ? ' checked' : '') + (dis ? ' disabled' : '') + '>' +
        '<span class="adas-option-score">' + v + ' 分</span><span>' + escapeHtml(o[1]) + '</span></label>';
    }).join('') + '</div>';
  }
  function wordRowHtml(id, word, tagHtml, extraClass) {
    var cls = (D.isLocalOnly(id) ? ' is-local' : '') + (extraClass ? ' ' + extraClass : '');
    return '<div class="adas-word-row' + cls + '" id="row-' + safeId(id) + '" data-word-row="' + id + '">' +
      '<span class="adas-word-name">' + escapeHtml(word) + (tagHtml || '') + '</span>' +
      segHtml(id, YES_NO_OPTIONS, false) + '</div>';
  }

  // ---------- 患者端 ----------
  function patientRecallTrialHtml(trial) {
    var rows = trial.words.map(function (w, i) {
      var id = D.recallResponseKey(trial.key, D.pad(i + 1));
      return wordRowHtml(id, w.word);
    }).join('');
    return '<div class="adas-trial-block" id="adas-recall-' + trial.key + '">' +
      '<div class="adas-trial-head"><h3>' + escapeHtml(trial.code) + '（10 个单词）</h3>' +
      '<span class="row" style="gap:8px"><button type="button" class="button" data-action="speak-words" data-kind="recall" data-trial="' + trial.key + '">朗读本试单词</button>' +
      '<span class="hint" id="adas-recall-' + trial.key + '-helper"></span></span></div>' +
      '<div class="adas-trial-grid">' + rows + '</div></div>';
  }
  function patientRecallSectionHtml() {
    return '<section class="panel stack adas-section adas-patient-section" id="adas-word_recall" aria-labelledby="adas-word_recall-title">' +
      '<div class="adas-section-head"><h2 id="adas-word_recall-title">1. 单词回忆（第 1 项）</h2><span class="adas-range code" id="adas-word_recall-count"></span></div>' +
      '<div class="adas-instruction"><p>医生会以每秒 1 个词的速度给您出示 10 个单词（如您不识字，医生会读给您听）。请您尽可能记住，看完后回忆这些单词，并说出您能记住的单词。</p>' +
      '<p>回忆完成后，请在下表中按您实际说出的情况逐词标记：<strong>是＝回忆正确；否＝未能回忆</strong>。每次测试使用同一组 10 个词、顺序不同，共 3 次。</p></div>' +
      '<p class="hint">提示：点击「朗读本试单词」可听读本试 10 个单词（TTS 接口预留）。评分由医生在评分端记录，本页不显示评分。</p>' +
      D.RECALL_TRIALS.map(patientRecallTrialHtml).join('') +
      '</section>';
  }
  function patientRecognitionTrialHtml(trial) {
    var rows = trial.items.map(function (item) {
      var id = item.target ? D.recognitionResponseKey(trial.key, item.itemNo) : D.recognitionDistractorKey(trial.key, item.sourceNo);
      return wordRowHtml(id, item.word);
    }).join('');
    return '<div class="adas-trial-block" id="adas-recognition-' + trial.key + '">' +
      '<div class="adas-trial-head"><h3>' + escapeHtml(trial.code) + '（24 个单词）</h3>' +
      '<span class="row" style="gap:8px"><button type="button" class="button" data-action="speak-words" data-kind="recognition" data-trial="' + trial.key + '">朗读本试单词</button>' +
      '<span class="hint" id="adas-recognition-' + trial.key + '-helper"></span></span></div>' +
      '<div class="adas-trial-grid">' + rows + '</div></div>';
  }
  function patientRecognitionSectionHtml() {
    return '<section class="panel stack adas-section adas-patient-section" id="adas-word_recognition" aria-labelledby="adas-word_recognition-title">' +
      '<div class="adas-section-head"><h2 id="adas-word_recognition-title">7. 单词辨认（第 7 项）</h2><span class="adas-range code" id="adas-word_recognition-count"></span></div>' +
      '<div class="adas-instruction"><p>医生会给您看三组单词（第一试至第三试），每组 24 个词，其中一些是刚才让您看过的，一些是您没看过的。每看一个词，请判断这个词刚才是否看过：</p>' +
      '<p><strong>是＝刚才看过（回答正确）；否＝刚才没看过（回答错误）</strong>。请按每试实际呈现的单词表逐词标记。</p></div>' +
      '<p class="hint">提示：每组 24 个词中 12 个是刚才看过的目标词、12 个是干扰词；作答时请对每个词都作答（提交前系统核对 12 个目标词是否齐全）。评分由医生在评分端记录。</p>' +
      D.RECOGNITION_TRIALS.map(patientRecognitionTrialHtml).join('') +
      '</section>';
  }
  function patientReadonlyHtml() {
    var items = D.ITEMS.slice(1, 6).concat(D.ITEMS.slice(7));
    var cards = items.map(function (it) {
      return '<div class="adas-readonly-list"><div><span class="adas-no">' + escapeHtml(it.code) + '</span>' +
        '<span><strong>' + escapeHtml(it.title) + '</strong>：' + escapeHtml(it.content) + '（由医生施测并评分，0–' + it.max + ' 分）</span></div></div>';
    }).join('');
    var figures = D.STRUCT_FIGURES.map(function (fig) {
      return '<div class="adas-readonly-word">' + escapeHtml(fig.no + fig.name) + '</div>';
    }).join('');
    return '<section class="panel stack adas-section adas-patient-section" id="adas-readonly" aria-labelledby="adas-readonly-title">' +
      '<div class="adas-section-head"><h2 id="adas-readonly-title">其余项目（由医生施测）</h2><span class="adas-range code">第 2–6 项、第 8–12 项</span></div>' +
      '<div class="adas-instruction"><p>以下项目由医生向您提问或请您操作，评分由医生在评分端记录，不需要在本页填写。</p></div>' +
      cards +
      '<div class="adas-readonly-list"><div><span class="adas-no">4</span><span><strong>第 4 项临摹图形</strong>：' +
      '<span class="adas-readonly-words">' + figures + '</span>；医生会给您看图形，请您在纸上照着画。</span></div></div>' +
      '<p class="hint">第 2–6 项为命名、指令、结构性练习、意向性练习与定向；第 8–12 项为医生根据整场测验中的语言表现与注意力所作的总体评分。</p></section>';
  }
  function patientSectionsHtml() {
    return patientRecallSectionHtml() + patientRecognitionSectionHtml() + patientReadonlyHtml();
  }

  // ---------- 评分端 ----------
  function recallTrialBlockHtml(trial) {
    var rows = trial.words.map(function (w, i) {
      var itemNo = D.pad(i + 1);
      var id = D.recallResponseKey(trial.key, itemNo);
      return wordRowHtml(id, w.word);
    }).join('');
    var errId = D.recallTrialErrorKey(trial.key);
    return '<div class="adas-trial-block" id="adas-recall-' + trial.key + '">' +
      '<div class="adas-trial-head"><h3>' + escapeHtml(trial.code) + '</h3>' +
      '<span class="adas-trial-meta">回忆正确打「是」，不能回忆打「否」</span></div>' +
      '<div class="adas-trial-grid">' + rows + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-' + safeId(errId) + '">未能回忆单词数' + intInputHtml(errId, '', ' / 10') + '</label>' +
      '<button type="button" class="link" data-action="fill-trial-error" data-kind="recall" data-trial="' + trial.key + '">按逐词作答填入参考错误数</button>' +
      '<span class="adas-helper" id="adas-recall-' + trial.key + '-helper"></span>' +
      '</div></div>';
  }
  function recallSectionHtml() {
    return '<section class="panel stack adas-section" id="adas-word_recall" aria-labelledby="adas-word_recall-title">' +
      '<div class="adas-section-head"><h2 id="adas-word_recall-title">1 单词回忆</h2><span class="adas-range code" id="adas-word_recall-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>现在我给您出示一些单词（速度 1 个/秒。如患者为文盲，请读给患者听），请您尽可能记住，念完后请您回忆这些单词，并告诉我您能记住的那些单词。患者回忆正确的单词，请研究者在该单词的“是”方框打×；不能回忆出来的，则在其“否”方框里打×。</p>' +
      '<p><strong>评分标准：</strong>每次测试计数未能回忆出来的单词数，得分为三次测试中未能回忆单词数的平均数（0–10 分，可保留小数；展示按四舍五入保留两位小数）。</p></div>' +
      '<p class="hint">第 1 试至第 3 试使用同一组 10 个词、顺序不同。逐词「是／否」按原表 30 个 occurrence（trial-1-item-01 … trial-3-item-10）保存；每试「未能回忆单词数」为 INTEGER 0–10，可按逐词作答填入参考值，人工可改；未施测或未评留空即可（配置无 allowUnable）。</p>' +
      D.RECALL_TRIALS.map(recallTrialBlockHtml).join('') +
      '<div class="adas-score-row">' +
      '<label for="field-adas-word-recall">单词回忆得分' + numberInputHtml('adas.word_recall', '', ' / 10') + '</label>' +
      '<button type="button" class="link" data-action="fill-mean-score" data-kind="recall">按三轮错误数填入参考分</button>' +
      '<span class="adas-helper" id="adas-word_recall-helper"></span>' +
      '</div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">三轮错误对照均值（adas.word_recall.reference_mean，DERIVED）</span>' +
      '<span class="adas-derived-val" id="adas-recall-mean">—</span><span class="adas-formula-note">三轮错误数齐全才生成；按原始轮次计数求平均，展示两位小数。</span></div>' +
      '<p class="field-error" id="adas-word_recall-error" hidden></p>' +
      '</section>';
  }
  function namingSectionHtml() {
    var rows = D.NAMING_ITEMS.map(function (it) {
      var id = 'adas.naming.' + it.key;
      return '<div class="adas-word-row" id="row-' + safeId(id) + '" data-word-row="' + id + '">' +
        '<span class="adas-word-name">' + escapeHtml(it.word) + '<span class="adas-word-tag">' + escapeHtml(it.prompt) + '</span></span>' +
        segHtml(id, RIGHT_WRONG_OPTIONS, false) + '</div>';
    }).join('');
    return '<section class="panel stack adas-section" id="adas-naming" aria-labelledby="adas-naming-title">' +
      '<div class="adas-section-head"><h2 id="adas-naming-title">2 命名（物体或手指）</h2><span class="adas-range code" id="adas-naming-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>我给您看些物品及利用您的手指，请您说出它的名称。这叫什么？</p>' +
      '<p><strong>评分标准：</strong>评分记回答不正确名称数（17 项：12 个物体 + 5 个手指）。0 分＝0–2 件物品命名不正确；1 分＝3–5 件物品命名不正确；2 分＝6–8 件物品不正确；3 分＝9–11 件物品不正确；4 分＝12–14 件物品不正确；5 分＝15–17 件物品不正确。</p></div>' +
      '<p class="hint">逐项对/错为原表中间记录（本地演示）；统一接口只保存人工核定的命名得分 adas.naming（INTEGER 0–5）。</p>' +
      '<div class="adas-trial-grid">' + rows + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-adas-naming">命名得分' + intInputHtml('adas.naming', '', ' / 5') + '</label>' +
      '<button type="button" class="link" data-action="fill-naming-score">按 17 项对/错填入参考分</button>' +
      '<span class="adas-helper" id="adas-naming-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="adas-naming-error" hidden></p>' +
      '</section>';
  }
  function stepRowsHtml(prefix, steps) {
    return steps.map(function (st, i) {
      var id = prefix + st.key;
      return '<div class="adas-word-row" id="row-' + safeId(id) + '" data-word-row="' + id + '">' +
        '<span class="adas-word-name"><span class="adas-no">' + (i + 1) + '</span>' + escapeHtml(st.text) + '</span>' +
        segHtml(id, RIGHT_WRONG_OPTIONS, false) + '</div>';
    }).join('');
  }
  function commandsSectionHtml() {
    return '<section class="panel stack adas-section" id="adas-commands" aria-labelledby="adas-commands-title">' +
      '<div class="adas-section-head"><h2 id="adas-commands-title">3 指令</h2><span class="adas-range code" id="adas-commands-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>下面请您做几个动作，请您按我的指令去做。</p>' +
      '<p><strong>评分标准：</strong>评分记录不正确操作步骤数。0 分＝全部正确；1 分＝1 项指令错误，4 项指令正确；2 分＝2 项指令错误，3 项指令正确；3 分＝3 项指令错误，2 项指令正确；4 分＝4 项指令错误，1 项指令正确；5 分＝5 项指令均错误。</p></div>' +
      '<p class="hint">5 步指令逐项对/错为原表中间记录（本地演示）；统一接口只保存人工核定的指令得分 adas.commands（INTEGER 0–5）。</p>' +
      '<div class="adas-trial-grid">' + stepRowsHtml('adas.cmd.', D.COMMAND_STEPS) + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-adas-commands">指令得分' + intInputHtml('adas.commands', '', ' / 5') + '</label>' +
      '<button type="button" class="link" data-action="fill-commands-score">按 5 步对/错填入参考分</button>' +
      '<span class="adas-helper" id="adas-commands-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="adas-commands-error" hidden></p>' +
      '</section>';
  }
  function constructionSectionHtml() {
    var cards = D.STRUCT_FIGURES.map(function (fig) {
      var id = 'adas.struct.' + fig.key;
      return '<div class="adas-figure-card">' +
        '<div class="adas-figure-card-head"><strong>' + escapeHtml(fig.no + ' ' + fig.name) + '</strong>' +
        segHtml(id, CORRECT_WRONG_OPTIONS, false) + '</div>' +
        '<div class="adas-figure-svg">' + (D.STRUCT_SVGS[fig.shape] || '') + '</div>' +
        '<p class="adas-figure-rule">' + escapeHtml(fig.rule) + '</p></div>';
    }).join('');
    return '<section class="panel stack adas-section" id="adas-construction" aria-labelledby="adas-construction-title">' +
      '<div class="adas-section-head"><h2 id="adas-construction-title">4 结构性练习</h2><span class="adas-range code" id="adas-construction-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>这张纸上有个几个图（见下页 4 个图），请您试着在这页纸的其他地方再画一幅，尽可能画得一样。</p>' +
      '<p><strong>评分标准：</strong>0 分＝4 幅图全部正确；1 分＝1 幅错误；2 分＝2 幅错误；3 分＝3 幅错误；4 分＝4 幅均错误；5 分＝未作图，或在图上描，或只有以部分图形，或用文字代替图形。</p>' +
      '<p class="hint">评分注意：第（1）幅图必须是闭合曲线且有圆的概念才给分；第（2）幅图必须有十字框的交叉才给分；第（4）幅图必须有立体感才给分。</p></div>' +
      '<p class="hint">4 幅图逐项判定为原表中间记录（本地演示）；统一接口只保存人工核定的结构性练习得分 adas.construction（INTEGER 0–5）。第 5 分条目原文“只有以部分图形”照录（疑点 #5）。</p>' +
      '<div class="adas-figure-grid">' + cards + '</div>' +
      checkFieldHtml('adas.struct.unable_draw', '未作图，或在图上描，或只有以部分图形，或用文字代替图形（记 5 分）') +
      '<div class="adas-score-row">' +
      '<label for="field-adas-construction">结构性练习得分' + intInputHtml('adas.construction', '', ' / 5') + '</label>' +
      '<button type="button" class="link" data-action="fill-construction-score">按 4 幅图判定填入参考分</button>' +
      '<span class="adas-helper" id="adas-construction-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="adas-construction-error" hidden></p>' +
      '</section>';
  }
  function ideationalSectionHtml() {
    return '<section class="panel stack adas-section" id="adas-ideational" aria-labelledby="adas-ideational-title">' +
      '<div class="adas-section-head"><h2 id="adas-ideational-title">5 意向性练习</h2><span class="adas-range code" id="adas-ideational-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>现在请您假装给朋友寄一封信。请您先把这张纸折叠起来，将信纸装进信封，并在信封上写上地址，然后告诉我邮票贴在哪。</p>' +
      '<p><strong>评分标准：</strong>记录不正确步骤数：0 分＝全部正确；1 分＝1 步错误；2 分＝2 步错误；3 分＝3 步错误；4 分＝4 步错误；5 分＝5 步均错误。</p></div>' +
      '<p class="hint">5 步意向性练习逐项对/错为原表中间记录（本地演示）；统一接口只保存人工核定的意向性练习得分 adas.ideational（INTEGER 0–5）。</p>' +
      '<div class="adas-trial-grid">' + stepRowsHtml('adas.praxis.', D.PRAXIS_STEPS) + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-adas-ideational">意向性练习得分' + intInputHtml('adas.ideational', '', ' / 5') + '</label>' +
      '<button type="button" class="link" data-action="fill-praxis-score">按 5 步对/错填入参考分</button>' +
      '<span class="adas-helper" id="adas-ideational-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="adas-ideational-error" hidden></p>' +
      '</section>';
  }
  function orientationSectionHtml() {
    var rows = D.ORIENT_QUESTIONS.map(function (q, i) {
      var id = 'adas.orient.' + q.key;
      return '<div class="adas-word-row" id="row-' + safeId(id) + '" data-word-row="' + id + '">' +
        '<span class="adas-word-name"><span class="adas-no">' + (i + 1) + '</span>' + escapeHtml(q.q) +
        '<span class="adas-word-tag">' + escapeHtml(q.std) + '</span></span>' +
        segHtml(id, RIGHT_WRONG_OPTIONS, false) + '</div>';
    }).join('');
    return '<section class="panel stack adas-section" id="adas-orientation" aria-labelledby="adas-orientation-title">' +
      '<div class="adas-section-head"><h2 id="adas-orientation-title">6 定向</h2><span class="adas-range code" id="adas-orientation-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>问患者以下的问题。</p>' +
      '<p><strong>评分标准：</strong>评分记录错误项目的总数（0–8 分）。例如全部回答正确记 0 分，答错 2 项记 2 分。</p>' +
      '<p class="hint">原表第 3 页 8 问：姓名、月份、日期（天 ±1 天）、年份、星期、季节（季节变换前 1 周／后 2 周）、地点（部分命名也可以接受）、时间（误差在 1 小时以内）。</p></div>' +
      '<p class="hint">原 PDF 第 1 页项目表仅列「定向 0–8 分」，具体 8 问与「记录错误项目总数」评分口径见第 3 页（疑点 #1 已按原页补齐）；逐问对/错为本地演示中间记录。</p>' +
      '<div class="adas-trial-grid">' + rows + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-adas-orientation">定向得分' + intInputHtml('adas.orientation', '', ' / 8') + '</label>' +
      '<button type="button" class="link" data-action="fill-orientation-score">按 8 问对/错填入参考分</button>' +
      '<span class="adas-helper" id="adas-orientation-helper"></span>' +
      '</div>' +
      '<p class="field-error" id="adas-orientation-error" hidden></p>' +
      '</section>';
  }
  function recognitionTrialBlockHtml(trial) {
    var rows = trial.items.map(function (item) {
      var id = item.target ? D.recognitionResponseKey(trial.key, item.itemNo) : D.recognitionDistractorKey(trial.key, item.sourceNo);
      var tag = item.target
        ? '<span class="adas-word-tag is-target">目标词</span>'
        : '<span class="adas-word-tag is-distractor">干扰词·不计分</span>';
      return wordRowHtml(id, item.word, tag, item.target ? 'is-target-shade' : '');
    }).join('');
    var errId = D.recognitionTrialErrorKey(trial.key);
    return '<div class="adas-trial-block" id="adas-recognition-' + trial.key + '">' +
      '<div class="adas-trial-head"><h3>' + escapeHtml(trial.code) + '（24 词：12 目标词 + 12 干扰词）</h3>' +
      '<span class="adas-trial-meta">加粗阴影为目标词；只有目标词答「否」计入错误数</span></div>' +
      '<div class="adas-trial-grid">' + rows + '</div>' +
      '<div class="adas-score-row">' +
      '<label for="field-' + safeId(errId) + '">回答错误的目标单词数' + intInputHtml(errId, '', ' / 12') + '</label>' +
      '<button type="button" class="link" data-action="fill-trial-error" data-kind="recognition" data-trial="' + trial.key + '">按目标词逐词作答填入参考错误数</button>' +
      '<span class="adas-helper" id="adas-recognition-' + trial.key + '-helper"></span>' +
      '</div></div>';
  }
  function recognitionSectionHtml() {
    return '<section class="panel stack adas-section" id="adas-word_recognition" aria-labelledby="adas-word_recognition-title">' +
      '<div class="adas-section-head"><h2 id="adas-word_recognition-title">7 单词辨认</h2><span class="adas-range code" id="adas-word_recognition-count"></span></div>' +
      '<div class="adas-instruction"><p><strong>指导语：</strong>1）现在我给您出示一些单词（即目标单词），请您念一遍这些单词并尽可能记住它们。2）现在我给您看另一套单词（第一试至第三试），其中一些是刚才给您看过的，一些是您没看过的，请您告诉我哪些是我刚才让您看过的，哪些不是。</p>' +
      '<p><strong>评分标准：</strong>表中加粗且有阴影背景的单词为“目标单词”。患者回答正确，则在相应单词的“是”方框画×；回答错误，则在“否”方框画×。记录回答错误的目标单词数，即计数目标单词中选择“否”的个数。得分为三次测试回答错误的目标单词数的平均数（0–12 分，可保留小数）。</p></div>' +
      '<div class="adas-target-banner"><span class="adas-answer-kind">目标单词：</span>' + D.RECOGNITION_TARGETS.map(function (t) { return '<span class="adas-target-word">' + escapeHtml(t.word) + '</span>'; }).join('') + '</div>' +
      '<p class="hint">每试 24 词按原表第 4 页自上而下顺序排列；目标词逐词作答按 occurrence trial-N-item-01…12 保存（按本试源表出现顺序编号），干扰词仅本地演示记录、不进入统一接口（不计入错误数）。</p>' +
      D.RECOGNITION_TRIALS.map(recognitionTrialBlockHtml).join('') +
      '<div class="adas-score-row">' +
      '<label for="field-adas-word-recognition">单词辨认得分' + numberInputHtml('adas.word_recognition', '', ' / 12') + '</label>' +
      '<button type="button" class="link" data-action="fill-mean-score" data-kind="recognition">按三轮错误数填入参考分</button>' +
      '<span class="adas-helper" id="adas-word_recognition-helper"></span>' +
      '</div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">三轮错误对照均值（adas.word_recognition.reference_mean，DERIVED）</span>' +
      '<span class="adas-derived-val" id="adas-recognition-mean">—</span><span class="adas-formula-note">三轮错误数齐全才生成；按原始轮次计数求平均，展示两位小数。</span></div>' +
      '<p class="field-error" id="adas-word_recognition-error" hidden></p>' +
      '</section>';
  }
  function ratingSectionHtml(key) {
    var it = D.itemByKey(key);
    var r = D.RATING_ITEMS[key];
    if (!it || !r) return '';
    var aliasHint = key === 'spoken_language' ? ' 原表项目表第 9 项称“口语能力”，正文标题为“口头语言表达能力”。' : '';
    return '<section class="panel stack adas-section" id="adas-' + key + '" aria-labelledby="adas-' + key + '-title">' +
      '<div class="adas-section-head"><h2 id="adas-' + key + '-title">' + escapeHtml(it.code + ' ' + it.title) + '</h2>' +
      '<span class="adas-range code" id="adas-' + key + '-count"></span></div>' +
      '<div class="adas-instruction"><p>' + escapeHtml(r.instruction) + '</p></div>' +
      '<p class="hint">评分标准：0–5 分，评定者根据测试过程总体判定，编码即分数；未评留空。' + aliasHint + '</p>' +
      optionListHtml(it.field) +
      '<p class="field-error" id="adas-' + key + '-error" hidden></p>' +
      '</section>';
  }
  function overviewPanelHtml() {
    var rows = D.ITEMS.map(function (it) {
      return '<tr><td><a href="#adas-' + it.key + '">' + escapeHtml(it.code + '. ' + it.title) + '</a></td>' +
        '<td>' + escapeHtml(it.content) + '</td>' +
        '<td class="code">0 – ' + it.max + '</td>' +
        '<td class="adas-overview-score" id="adas-ov-' + it.key + '">—</td></tr>';
    }).join('');
    return '<section class="panel stack adas-section" id="adas-overview" aria-labelledby="adas-overview-title">' +
      '<div class="adas-section-head"><h2 id="adas-overview-title">' + escapeHtml(D.SCALE.heading) + '</h2><span class="adas-range code">项目表 · 12 项 · 总分 0–75</span></div>' +
      '<p class="adas-formula-note">' + escapeHtml(D.HEADER.guidance) + '</p>' +
      '<div class="table-wrap"><table class="adas-overview-table"><thead><tr><th>评测项目</th><th>评测内容</th><th>记分</th><th>得分（当前）</th></tr></thead>' +
      '<tbody>' + rows +
      '<tr class="adas-overview-total"><td colspan="2">总分（第 1–12 项之和，含第 12 项注意力）</td><td class="code">0 – 75</td><td class="adas-overview-score" id="adas-ov-total">—</td></tr>' +
      '</tbody></table></div>' +
      '<p class="adas-formula-note">原表：' + escapeHtml(D.HEADER.footer) + '。第 1、7 项为三次测试错误数的平均数（可保留小数），其余为人工核定整数分；总分 = 12 项之和。</p></section>';
  }
  function headerPanelHtml() {
    return '<section class="panel stack adas-section" id="adas-header" aria-labelledby="adas-header-title">' +
      '<div class="adas-section-head"><h2 id="adas-header-title">原表表头（第 1 套）</h2><span class="adas-range code">' + escapeHtml(D.HEADER.footer) + '</span></div>' +
      '<dl class="adas-header-grid">' +
      '<div><dt>研究方案编号</dt><dd>' + escapeHtml(D.HEADER.protocolNo) + '</dd></div>' +
      '<div><dt>访视</dt><dd>' + escapeHtml(D.HEADER.visit) + '</dd></div>' +
      '<div><dt>研究中心编号</dt><dd class="code">' + escapeHtml(D.HEADER.centerNo) + '（示例）</dd></div>' +
      '<div><dt>患者编号</dt><dd>' + escapeHtml(API ? (apiPatientLabel || '—') : '示例患者甲 · P-001') + '</dd></div>' +
      '</dl></section>';
  }
  function totalBlockHtml() {
    var rows = D.ITEMS.map(function (it) {
      return '<div><span>' + escapeHtml(it.code + '. ' + it.title) + '</span><strong id="adas-side-' + safeId(it.field) + '">—</strong></div>';
    }).join('');
    return '<section class="panel stack adas-section" id="adas-total" aria-labelledby="adas-total-title">' +
      '<div class="adas-section-head"><h2 id="adas-total-title">总分（ADAS-Cog 总分）</h2><span class="adas-range code">adas.total · DERIVED · 0–75</span></div>' +
      '<div class="adas-side-summary">' + rows + '</div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">ADAS-Cog 总分（12 项人工核定分之和）</span>' +
      '<span class="adas-derived-val" id="adas-total-value">—</span><span class="adas-formula-note">按原始精度求和后四舍五入保留两位小数</span></div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">对照总分（adas.reference_total）</span>' +
      '<span class="adas-derived-val" id="adas-reference-total-value">—</span><span class="adas-formula-note">第 2–6、8–12 项人工分 + 第 1、7 项三轮原始错误数均值</span></div>' +
      '<p class="adas-ref-note" id="adas-total-note"></p>' +
      '<p class="hint">' + escapeHtml(D.NORM_NOTE) + ' 第 8–12 项为评定者根据对患者之前的表现所作的总体评分。</p>' +
      '<p class="field-error" id="adas-total-error" hidden></p>' +
      '</section>';
  }
  function signatureBlockHtml() {
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-30';
    var rater = API ? (apiAccount.label || '当前账号') : '录入员 01（zhang）';
    return '<section class="panel stack adas-section adas-signature-block" id="adas-signature" aria-labelledby="adas-signature-title">' +
      '<div class="adas-section-head"><h2 id="adas-signature-title">研究者签名与评估日期</h2><span class="adas-range code">' + escapeHtml(D.HEADER.footer) + '</span></div>' +
      '<dl class="adas-header-grid">' +
      '<div><dt>研究者签名</dt><dd>' + escapeHtml(rater) + '（原型演示；原表由评定者手签）</dd></div>' +
      '<div><dt>评估日期</dt><dd class="code">' + escapeHtml(dateLabel) + '（日／月／年）</dd></div>' +
      '</dl></section>';
  }
  function scoredSectionsHtml() {
    return overviewPanelHtml() +
      recallSectionHtml() + namingSectionHtml() + commandsSectionHtml() + constructionSectionHtml() +
      ideationalSectionHtml() + orientationSectionHtml() + recognitionSectionHtml() +
      ratingSectionHtml('recall_instructions') + ratingSectionHtml('spoken_language') +
      ratingSectionHtml('word_finding') + ratingSectionHtml('comprehension') + ratingSectionHtml('attention') +
      totalBlockHtml() + signatureBlockHtml();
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
        ? '<section class="panel adas-final-submit" id="adas-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary adas-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel adas-final-submit is-done" id="adas-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) + '</p></div>' +
          statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="adas-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT ? '<p class="hint" id="adas-form-hint"></p>' : '') +
      '</section></form>';
  }
  function sectionLinks() {
    if (PATIENT) {
      return '<a href="#adas-word_recall">1. 单词回忆 <span class="code" id="adas-link-word_recall"></span></a>' +
        '<a href="#adas-word_recognition">7. 单词辨认 <span class="code" id="adas-link-word_recognition"></span></a>' +
        '<a href="#adas-readonly">其余项目（医生施测）</a>';
    }
    return D.ITEMS.map(function (it) {
      return '<a href="#adas-' + it.key + '">' + escapeHtml(it.code + '. ' + it.title) + ' <span class="code" id="adas-link-' + it.key + '"></span></a>';
    }).join('') + '<a href="#adas-total">ADAS-Cog 总分</a>';
  }
  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>评分说明</h3>' +
        '<p class="hint">本页仅记录您的逐词「是／否」作答（第 1 项单词回忆、第 7 项单词辨认）；第 2–6 项与第 8–12 项由医生施测并评分，本页不显示评分与总分。</p>' +
        '<p class="hint">' + escapeHtml(D.NORM_NOTE) + '</p></div>';
    }
    var rows = D.ITEMS.map(function (it) {
      return '<div><span>' + escapeHtml(it.code + '. ' + it.title) + '</span><strong id="adas-aside-' + safeId(it.field) + '">—</strong></div>';
    }).join('') + '<div><span>ADAS-Cog 总分</span><strong id="adas-aside-adas-total">—</strong></div>';
    return '<div class="mmse-total-card"><h3>各部分得分与总分</h3><div class="adas-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">' + escapeHtml(D.NORM_NOTE) + '</p></div>';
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
      '<div class="table-wrap"><table class="adas-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length +
      '" aria-valuenow="0" aria-label="ADAS-Cog 填写进度"><span class="progress-fill"></span></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 ADAS-Cog 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 ADAS-Cog 记录…</p>';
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
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 ' + D.SCALE.recordId + ' 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/' + D.SCALE.recordId + ' 与 PATCH /api/scale-records/' + D.SCALE.recordId + '/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml(escapeHtml(D.SCALE.heading), PATIENT
      ? 'ADAS-Cog（第 1 套）· 请按医生提示完成（约 30–45 分钟）'
      : 'ADAS-Cog（第 1 套）· 12 项分项评分：单词回忆／命名／指令／结构性练习／意向性练习／定向／单词辨认／回忆指令／口头语言／找词／理解／注意',
      statusBadgeHtml());
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += profileHtml();
    if (!PATIENT) html += headerPanelHtml();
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
      html += '<section class="panel stack"><p class="adas-patient-tip">本测验为 ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表），共 12 项。本页需要您完成的是第 1 项「单词回忆」（3 试×10 词）和第 7 项「单词辨认」（3 试×24 词）的逐词「是／否」标记；第 2–6 项与第 8–12 项由医生向您施测并评分，不需要在本页填写。评分与总分不显示在本页。</p></section>';
    }
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }
  function itemScoreText(fieldId) {
    var f = fieldOf(fieldId);
    if (!f) return '—';
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '') return '未填';
    var def = D.fieldDef(fieldId) || {};
    if (def.type === 'NUMBER') return D.formatScore(raw) + ' 分';
    if (/^\d+$/.test(raw)) return raw + ' 分';
    return raw;
  }
  function scoreCellText(fieldId) {
    var f = fieldOf(fieldId);
    if (!f) return '—';
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '') return '—';
    var def = D.fieldDef(fieldId) || {};
    if (def.type === 'NUMBER') return D.formatScore(raw);
    return raw;
  }
  function numericVal(id) {
    var f = state.fields[id];
    if (!f) return null;
    var def = D.fieldDef(id) || {};
    var raw = String(f.value == null ? '' : f.value).trim();
    if (def.type === 'NUMBER') return D.parseNumber(raw);
    return D.parseInteger(raw);
  }
  function recallTrialStats(trial) {
    var marked = 0, yes = 0, no = 0;
    trial.words.forEach(function (w, i) {
      var f = state.fields[D.recallResponseKey(trial.key, D.pad(i + 1))];
      if (f && (f.value === '1' || f.value === '0')) {
        marked++;
        if (f.value === '1') yes++; else no++;
      }
    });
    return { marked: marked, yes: yes, no: no, total: trial.words.length, complete: marked === trial.words.length };
  }
  function recognitionTrialStats(trial) {
    var marked = 0, no = 0, total = 0, answered = 0, answeredTotal = 0;
    trial.items.forEach(function (item) {
      var id = item.target ? D.recognitionResponseKey(trial.key, item.itemNo) : D.recognitionDistractorKey(trial.key, item.sourceNo);
      var f = state.fields[id];
      if (f && (f.value === '1' || f.value === '0')) answered++;
      answeredTotal++;
      if (!item.target) return;
      total++;
      if (f && (f.value === '1' || f.value === '0')) {
        marked++;
        if (f.value === '0') no++;
      }
    });
    return { marked: marked, no: no, total: total, complete: marked === total, answered: answered, answeredTotal: answeredTotal };
  }
  function trialErrors(kind) {
    var arr = [];
    for (var i = 0; i < 3; i++) {
      var t = kind === 'recall' ? D.RECALL_TRIALS[i] : D.RECOGNITION_TRIALS[i];
      var id = kind === 'recall' ? D.recallTrialErrorKey(t.key) : D.recognitionTrialErrorKey(t.key);
      var v = numericVal(id);
      if (v === null) return null;
      arr.push(v);
    }
    return arr;
  }
  function referenceMean(kind) {
    var vals = trialErrors(kind);
    if (!vals) return null;
    var raw = (vals[0] + vals[1] + vals[2]) / 3;
    return { raw: raw, rounded: D.round2(raw), trials: vals };
  }
  function computedTotal() {
    var vals = [];
    var missing = 0;
    D.ITEMS.forEach(function (it) {
      var v = numericVal(it.field);
      if (v === null) missing++; else vals.push(v);
    });
    if (missing) return null;
    var raw = vals.reduce(function (a, b) { return a + b; }, 0);
    return { raw: raw, rounded: D.round2(raw), values: vals };
  }
  function computedReferenceTotal() {
    var others = [];
    var missing = 0;
    D.ITEMS.forEach(function (it) {
      if (it.key === 'word_recall' || it.key === 'word_recognition') return;
      var v = numericVal(it.field);
      if (v === null) missing++; else others.push(v);
    });
    if (missing) return null;
    var m1 = referenceMean('recall');
    var m7 = referenceMean('recognition');
    if (!m1 || !m7) return null;
    var otherSum = others.reduce(function (a, b) { return a + b; }, 0);
    var raw = otherSum + m1.raw + m7.raw;
    return { raw: raw, rounded: D.round2(raw), otherSum: otherSum, m1: m1, m7: m7 };
  }
  function finalHintText() {
    var resubmit = state.status === 'RETURNED';
    var missing = requiredFields().filter(function (id) { return !isFilled(id); });
    if (missing.length) {
      return PATIENT
        ? '还有 ' + missing.length + ' 项逐词作答未完成（第 1 项 30 个词与第 7 项目标词 36 个词的「是／否」），完成后才能' + (resubmit ? '重新提交' : '提交给医生') + '。'
        : '还有 ' + missing.length + ' 项核心评分未完成（第 1–12 项分项得分），完成后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '所有逐词作答已完成，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '第 1–12 项分项得分已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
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
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项 · 第 1 项 30 词 + 第 7 项目标词 36 词');
      var recallDone = D.RECALL_TRIALS.every(function (t) { return recallTrialStats(t).complete; });
      var recogDone = D.RECOGNITION_TRIALS.every(function (t) { return recognitionTrialStats(t).complete; });
      setText('#adas-link-word_recall', recallDone ? '已记录' : '未填');
      setText('#adas-link-word_recognition', recogDone ? '已记录' : '未填');
      var recallMarked = D.RECALL_TRIALS.reduce(function (acc, t) { return acc + recallTrialStats(t).marked; }, 0);
      setText('#adas-word_recall-count', recallMarked + ' / 30 词');
      var recogMarked = D.RECOGNITION_TRIALS.reduce(function (acc, t) { return acc + recognitionTrialStats(t).marked; }, 0);
      setText('#adas-word_recognition-count', recogMarked + ' / 36 目标词');
      D.RECALL_TRIALS.forEach(function (t) {
        setText('#adas-recall-' + t.key + '-helper', '已作答 ' + recallTrialStats(t).marked + ' / 10 词');
      });
      D.RECOGNITION_TRIALS.forEach(function (t) {
        var s = recognitionTrialStats(t);
        setText('#adas-recognition-' + t.key + '-helper', '已作答 ' + s.answered + ' / ' + s.answeredTotal + ' 词（目标词 ' + s.marked + ' / ' + s.total + '）');
      });
      var phint = app.querySelector('#adas-form-hint');
      if (phint) phint.textContent = finalHintText();
    } else {
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项核心评分 · 12 项分项得分');
      D.ITEMS.forEach(function (it) {
        var txt = itemScoreText(it.field);
        setText('#adas-' + it.key + '-count', txt);
        setText('#adas-link-' + it.key, txt);
        setText('#adas-ov-' + it.key, scoreCellText(it.field));
        setText('#adas-side-' + safeId(it.field), txt);
        setText('#adas-aside-' + safeId(it.field), txt);
      });
      var total = computedTotal();
      setText('#adas-ov-total', total ? D.format2(total.rounded) : '—');
      setText('#adas-aside-adas-total', total ? D.format2(total.rounded) + ' 分' : '未填');
      var totalVal = app.querySelector('#adas-total-value');
      if (totalVal) {
        totalVal.textContent = total ? D.format2(total.rounded) : '未生成（12 项齐全后）';
        totalVal.classList.toggle('is-empty', !total);
      }
      var refTotal = computedReferenceTotal();
      var refVal = app.querySelector('#adas-reference-total-value');
      if (refVal) {
        refVal.textContent = refTotal ? D.format2(refTotal.rounded) : '未生成（12 项齐全且第 1、7 项三轮错误数齐全后）';
        refVal.classList.toggle('is-empty', !refTotal);
      }
      // 第 1 项 helpers
      D.RECALL_TRIALS.forEach(function (t) {
        var helper = app.querySelector('#adas-recall-' + t.key + '-helper');
        if (!helper) return;
        var s = recallTrialStats(t);
        helper.textContent = '已标记 ' + s.marked + ' / 10（是 ' + s.yes + ' · 否 ' + s.no + '）' +
          (s.complete ? '；按“否”计数参考 未能回忆 ' + s.no + ' 个' : '；标记齐全后可填参考错误数');
      });
      var rh = app.querySelector('#adas-word_recall-helper');
      if (rh) {
        var rm = referenceMean('recall');
        rh.textContent = rm
          ? '三轮错误数 ' + rm.trials.join('、') + ' → 参考均值 ' + D.format2(rm.rounded) + '（原始均值 ' + formatInputNumber(rm.raw) + '）；展示保留两位小数，仍可人工修改。'
          : '已记录轮次错误数 ' + D.RECALL_TRIALS.filter(function (t) { return numericVal(D.recallTrialErrorKey(t.key)) !== null; }).length + ' / 3 轮；三轮齐全后可点击填入参考分。';
      }
      // 第 7 项 helpers
      D.RECOGNITION_TRIALS.forEach(function (t) {
        var helper = app.querySelector('#adas-recognition-' + t.key + '-helper');
        if (!helper) return;
        var s = recognitionTrialStats(t);
        helper.textContent = '目标词已标记 ' + s.marked + ' / 12' + (s.complete ? '；按目标词“否”计数参考 错误目标词 ' + s.no + ' 个' : '；12 个目标词齐全后可填参考错误数') +
          '；干扰词仅记录、不计分（已答 ' + s.answered + ' / 24）';
      });
      var ch = app.querySelector('#adas-word_recognition-helper');
      if (ch) {
        var cm = referenceMean('recognition');
        ch.textContent = cm
          ? '三轮错误数 ' + cm.trials.join('、') + ' → 参考均值 ' + D.format2(cm.rounded) + '（原始均值 ' + formatInputNumber(cm.raw) + '）；展示保留两位小数，仍可人工修改。'
          : '已记录轮次错误数 ' + D.RECOGNITION_TRIALS.filter(function (t) { return numericVal(D.recognitionTrialErrorKey(t.key)) !== null; }).length + ' / 3 轮；三轮齐全后可点击填入参考分。';
      }
      // 第 2–6 项 helpers
      updateNamingHelper();
      updateStepHelper('adas.cmd.', D.COMMAND_STEPS, 'adas-commands-helper');
      updateConstructionHelper();
      updateStepHelper('adas.praxis.', D.PRAXIS_STEPS, 'adas-ideational-helper');
      updateStepHelper('adas.orient.', D.ORIENT_QUESTIONS, 'adas-orientation-helper');
      // 派生均值
      var rmVal = app.querySelector('#adas-recall-mean');
      if (rmVal) {
        var rm2 = referenceMean('recall');
        rmVal.textContent = rm2 ? D.format2(rm2.rounded) : '—';
        rmVal.classList.toggle('is-empty', !rm2);
      }
      var cmVal = app.querySelector('#adas-recognition-mean');
      if (cmVal) {
        var cm2 = referenceMean('recognition');
        cmVal.textContent = cm2 ? D.format2(cm2.rounded) : '—';
        cmVal.classList.toggle('is-empty', !cm2);
      }
      var note = app.querySelector('#adas-total-note');
      if (note) {
        if (total && refTotal && Math.abs(total.rounded - refTotal.rounded) > 0.0001) {
          note.textContent = '人工总分 ' + D.format2(total.rounded) + ' 与对照总分 ' + D.format2(refTotal.rounded) + ' 不同：第 1、7 项分项按展示精度（两位小数）人工核定，对照总分按三轮原始错误数均值计算（MAT-020）。';
        } else {
          note.textContent = D.NORM_NOTE;
        }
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
  function updateNamingHelper() {
    var el = app.querySelector('#adas-naming-helper');
    if (!el) return;
    var marked = 0, wrong = 0;
    D.NAMING_ITEMS.forEach(function (it) {
      var v = String((state.fields['adas.naming.' + it.key] || {}).value || '');
      if (v === '对' || v === '错') { marked++; if (v === '错') wrong++; }
    });
    if (marked === D.NAMING_ITEMS.length) {
      el.textContent = '已评 17 / 17（不正确 ' + wrong + ' 项 → 参考分 ' + D.namingScore(wrong) + '；映射：' + D.NAMING_MAP_TEXT + '）';
    } else {
      el.textContent = '已评 ' + marked + ' / 17（不正确 ' + wrong + ' 项）；17 项齐全后可填入参考分。';
    }
  }
  function updateStepHelper(prefix, list, helperSelector) {
    var el = app.querySelector('#' + helperSelector);
    if (!el) return;
    var marked = 0, wrong = 0;
    list.forEach(function (st) {
      var v = String((state.fields[prefix + st.key] || {}).value || '');
      if (v === '对' || v === '错') { marked++; if (v === '错') wrong++; }
    });
    if (marked === list.length) {
      el.textContent = '已评 ' + marked + ' / ' + list.length + '（错误 ' + wrong + ' 项 → 参考分 ' + wrong + ' 分）';
    } else {
      el.textContent = '已评 ' + marked + ' / ' + list.length + '（错误 ' + wrong + ' 项）；' + list.length + ' 项齐全后可填入参考分。';
    }
  }
  function updateConstructionHelper() {
    var el = app.querySelector('#adas-construction-helper');
    if (!el) return;
    var unableDraw = state.fields['adas.struct.unable_draw'] && state.fields['adas.struct.unable_draw'].value === '1';
    var marked = 0, wrong = 0;
    D.STRUCT_FIGURES.forEach(function (fig) {
      var v = String((state.fields['adas.struct.' + fig.key] || {}).value || '');
      if (v === '正确' || v === '错误') { marked++; if (v === '错误') wrong++; }
    });
    if (unableDraw) {
      el.textContent = '已勾选“未作图／描图／部分图形／文字代替” → 参考分 5 分。';
    } else if (marked === 4) {
      el.textContent = '已评 4 / 4（错误 ' + wrong + ' 幅 → 参考分 ' + wrong + ' 分）';
    } else {
      el.textContent = '已评 ' + marked + ' / 4（错误 ' + wrong + ' 幅）；4 幅齐全后可填入参考分（未作图等请勾选上方记 5 分）。';
    }
  }

  // ---------- 统一接口载荷 ----------
  function entryFor(id, f) {
    var def = D.fieldDef(id);
    if (!def || def.localOnly || D.isDerived(id)) return null;
    var base = { fieldId: def.fieldId, occurrenceKey: def.occurrenceKey || 'default' };
    if (!f) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
    var raw = String(f.value == null ? '' : f.value).trim();
    if (def.type === 'INTEGER') {
      var n = D.parseInteger(raw);
      if (n === null) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      if (def.min != null && n < def.min) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      if (def.max != null && n > def.max) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'ANSWERED', value: n };
    }
    if (def.type === 'NUMBER') {
      var d = D.parseNumber(raw);
      if (d === null) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      if (def.min != null && d < def.min) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      if (def.max != null && d > def.max) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'ANSWERED', value: d };
    }
    if (def.type === 'CHOICE') {
      if ((def.options || []).indexOf(raw) < 0) return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
      return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'ANSWERED', value: raw };
    }
    return { fieldId: base.fieldId, occurrenceKey: base.occurrenceKey, answerState: 'UNANSWERED', value: null };
  }
  function entriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      var def = D.fieldDef(id);
      if (!def || !isApiEditable(id)) return;
      var cur = entryFor(id, state.fields[id]);
      if (!cur) return;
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
      if (!entry) return;
      var id = D.uiKey(entry.fieldId, entry.occurrenceKey || 'default');
      if (!fields[id]) return;
      var f = fields[id];
      if (entry.answerState === 'ANSWERED' && entry.value != null) {
        f.value = String(entry.value);
      }
    });
    state.fields = fields;
    state.savedFields = clone(fields);
    state.dirty = false;
    state.invalid = [];
  }
  function apiFail(error) {
    state.feedback = { type: 'error', text: '请求失败：' + API.errorText(error) };
    state.invalid = [];
    ((error && error.fieldErrors) || []).forEach(function (fe) {
      if (!fe || !fe.fieldId) return;
      var id = D.uiKey(fe.fieldId, fe.occurrenceKey || 'default');
      if (D.fieldDef(id) && state.invalid.indexOf(id) < 0) state.invalid.push(id);
    });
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
      applyApiConfiguration(results[3]);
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
  function patientLabel(id) {
    var def = D.fieldDef(id);
    if (!def) return id;
    return PATIENT && def.patientLabel ? def.patientLabel : def.label;
  }
  function showValidationIssues(missing) {
    state.invalid = missing.slice();
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="adas-error-list">' +
      missing.map(function (id) {
        return '<li><a href="#' + anchorFor(id) + '">' + escapeHtml(patientLabel(id)) + '</a> <span class="code">' + escapeHtml(id) + ' · occurrenceKey ' + escapeHtml((D.fieldDef(id) || {}).occurrenceKey || 'default') + '</span></li>';
      }).join('') +
      '</ul><p class="hint" style="color:inherit">' + (PATIENT
        ? '未填不自动记为否定：请补全第 1 项 30 个词与第 7 项目标词 36 个词的逐词「是／否」（配置无 allowUnable，未施测/未评留空）。'
        : '未填不自动记为 0 分或错误；第 1–12 项分项得分为提交必填（后端 required），其余逐词与轮次错误数可留空。') + '</p>';
    box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function anchorFor(id) {
    var def = D.fieldDef(id);
    var group = def && def.group;
    if (group === 'total') return 'adas-total';
    if (group) return 'adas-' + group;
    return 'adas-form';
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
    state.submissionId = 'sub-' + D.pad(nextSeq);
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
    state.lastResponse = 'POST /api/scale-records/' + D.SCALE.recordId + '/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: D.SCALE.recordId, submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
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

  // ---------- 参考值辅助（仅界面辅助，人工可改；缺项留空） ----------
  function fillTrialError(kind, trialKey) {
    var targetId = kind === 'recall' ? D.recallTrialErrorKey(trialKey) : D.recognitionTrialErrorKey(trialKey);
    if (!canEditField(targetId)) {
      state.feedback = { type: 'info', text: '当前账号无权填写该字段。' };
      render();
      return;
    }
    var trial = kind === 'recall' ? D.trialByKey(trialKey) : D.recognitionTrialByKey(trialKey);
    if (!trial) return;
    var keys = [];
    if (kind === 'recall') {
      trial.words.forEach(function (w, i) { keys.push(D.recallResponseKey(trialKey, D.pad(i + 1))); });
    } else {
      trial.items.forEach(function (item) { if (item.target) keys.push(D.recognitionResponseKey(trialKey, item.itemNo)); });
    }
    var marked = 0, errors = 0;
    keys.forEach(function (id) {
      var f = state.fields[id];
      if (f && (f.value === '1' || f.value === '0')) { marked++; if (f.value === '0') errors++; }
    });
    if (marked < keys.length) {
      state.feedback = { type: 'info', text: '还有 ' + (keys.length - marked) + ' 个' + (kind === 'recall' ? '单词' : '目标词') + '未标记「是／否」，暂不填入（缺项留空，不自动补 0）。' };
      render();
      return;
    }
    state.fields[targetId].value = String(errors);
    state.dirty = true;
    removeInvalid(targetId);
    state.feedback = { type: 'info', text: '已按逐词作答填入「' + trial.code + '」参考' + (kind === 'recall' ? '未能回忆单词数 ' : '错误目标单词数 ') + errors + '；仍可人工修改。' };
    render();
  }
  function formatInputNumber(n) {
    return String(Math.round((n + Number.EPSILON) * 1000000) / 1000000);
  }
  function fillMeanScore(kind) {
    var fieldId = kind === 'recall' ? 'adas.word_recall' : 'adas.word_recognition';
    if (!canEditField(fieldId)) return;
    var m = referenceMean(kind);
    if (!m) {
      state.feedback = { type: 'info', text: '三轮错误数未记录齐全，请先填写各试错误数（或按逐词作答填入）；暂不填入。' };
      render();
      return;
    }
    state.fields[fieldId].value = formatInputNumber(m.raw);
    state.dirty = true;
    removeInvalid(fieldId);
    state.feedback = { type: 'info', text: '已按三轮错误数 ' + m.trials.join('、') + ' 填入参考分 ' + formatInputNumber(m.raw) + '（展示保留两位小数 ' + D.format2(m.rounded) + '）；仍可人工修改。' };
    render();
  }
  function fillNamingScore() {
    if (!canEditField('adas.naming')) return;
    var marked = 0, wrong = 0;
    D.NAMING_ITEMS.forEach(function (it) {
      var v = String((state.fields['adas.naming.' + it.key] || {}).value || '');
      if (v === '对' || v === '错') { marked++; if (v === '错') wrong++; }
    });
    if (marked < D.NAMING_ITEMS.length) {
      state.feedback = { type: 'info', text: '还有 ' + (D.NAMING_ITEMS.length - marked) + ' 项命名未判定对/错，暂不填入参考分（缺项留空）。' };
      render();
      return;
    }
    var score = D.namingScore(wrong);
    state.fields['adas.naming'].value = String(score);
    state.dirty = true;
    removeInvalid('adas.naming');
    state.feedback = { type: 'info', text: '已按命名不正确 ' + wrong + ' 项填入参考分 ' + score + '（' + D.NAMING_MAP_TEXT + '）；仍可人工修改。' };
    render();
  }
  function fillStepScore(prefix, fieldId, list, label) {
    if (!canEditField(fieldId)) return;
    var marked = 0, wrong = 0;
    list.forEach(function (st) {
      var v = String((state.fields[prefix + st.key] || {}).value || '');
      if (v === '对' || v === '错') { marked++; if (v === '错') wrong++; }
    });
    if (marked < list.length) {
      state.feedback = { type: 'info', text: '还有 ' + (list.length - marked) + ' 项未判定对/错，暂不填入参考分（缺项留空）。' };
      render();
      return;
    }
    state.fields[fieldId].value = String(wrong);
    state.dirty = true;
    removeInvalid(fieldId);
    state.feedback = { type: 'info', text: '已按不正确 ' + wrong + ' 步填入' + label + '参考分 ' + wrong + '；仍可人工修改。' };
    render();
  }
  function fillConstructionScore() {
    if (!canEditField('adas.construction')) return;
    var unableDraw = state.fields['adas.struct.unable_draw'] && state.fields['adas.struct.unable_draw'].value === '1';
    if (unableDraw) {
      state.fields['adas.construction'].value = '5';
      state.dirty = true;
      removeInvalid('adas.construction');
      state.feedback = { type: 'info', text: '已勾选“未作图／描图／部分图形／文字代替”，填入参考分 5；仍可人工修改。' };
      render();
      return;
    }
    var marked = 0, wrong = 0;
    D.STRUCT_FIGURES.forEach(function (fig) {
      var v = String((state.fields['adas.struct.' + fig.key] || {}).value || '');
      if (v === '正确' || v === '错误') { marked++; if (v === '错误') wrong++; }
    });
    if (marked < 4) {
      state.feedback = { type: 'info', text: '还有 ' + (4 - marked) + ' 幅结构图未判定正确/错误，暂不填入参考分（缺项留空）。' };
      render();
      return;
    }
    state.fields['adas.construction'].value = String(wrong);
    state.dirty = true;
    removeInvalid('adas.construction');
    state.feedback = { type: 'info', text: '已按错误 ' + wrong + ' 幅结构图填入参考分 ' + wrong + '；仍可人工修改。' };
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
    if (PATIENT) D.SPEECH.cancel();
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (!canEdit()) return;
    if (el.dataset.setRadio) {
      var id = el.dataset.setRadio;
      var def = D.fieldDef(id);
      if (!def || (!canEditField(id) && !D.isLocalOnly(id))) return;
      if (API && !isApiEditable(id) && !D.isLocalOnly(id)) return;
      var f = state.fields[id];
      if (!f) return;
      f.value = el.value;
      state.dirty = true;
      removeInvalid(id);
      updateDerived();
      return;
    }
    if (el.dataset.checkField) {
      var cid = el.dataset.checkField;
      if (API && !isApiEditable(cid) && !D.isLocalOnly(cid)) return;
      var cf = state.fields[cid];
      if (!cf) return;
      cf.value = el.checked ? '1' : '';
      state.dirty = true;
      removeInvalid(cid);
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
      if (API && !isApiEditable(id)) return;
      var f = state.fields[id];
      if (!f) return;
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
    if (el.dataset.number) {
      var nid = el.dataset.number;
      if (API && !isApiEditable(nid)) return;
      var nf = state.fields[nid];
      if (!nf) return;
      var ndef = D.fieldDef(nid) || {};
      var nv = el.value.trim();
      if (nv !== '' && !new RegExp('^\\d*(\\.\\d{0,' + D.NUMBER_MAX_DECIMALS + '})?$').test(nv)) return;
      if (nv !== '' && ndef.max != null && D.parseNumber(nv) !== null && D.parseNumber(nv) > ndef.max) {
        nv = String(ndef.max); el.value = nv;
      }
      nf.value = nv;
      state.dirty = true;
      removeInvalid(nid);
      updateDerived();
      return;
    }
  });

  app.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'speak-words') {
      var kind = btn.dataset.kind;
      var trialKey = btn.dataset.trial;
      var text = kind === 'recall' ? D.recallReadText(trialKey) : D.recognitionReadText(trialKey);
      var res = D.SPEECH.tts(text);
      state.feedback = {
        type: 'info',
        text: res.ok ? '正在朗读本试单词（TTS 接口预留：当前使用浏览器语音；每秒 1 个词）。' : '当前环境不支持语音播报（TTS 接口预留）；请由主试朗读本试单词。'
      };
      render();
      return;
    }
    if (action === 'fill-trial-error') { fillTrialError(btn.dataset.kind, btn.dataset.trial); return; }
    if (action === 'fill-mean-score') { fillMeanScore(btn.dataset.kind); return; }
    if (action === 'fill-naming-score') { fillNamingScore(); return; }
    if (action === 'fill-commands-score') { fillStepScore('adas.cmd.', 'adas.commands', D.COMMAND_STEPS, '指令'); return; }
    if (action === 'fill-construction-score') { fillConstructionScore(); return; }
    if (action === 'fill-praxis-score') { fillStepScore('adas.praxis.', 'adas.ideational', D.PRAXIS_STEPS, '意向性练习'); return; }
    if (action === 'fill-orientation-score') { fillStepScore('adas.orient.', 'adas.orientation', D.ORIENT_QUESTIONS, '定向'); return; }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'adas-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
