/* CDR（临床痴呆评定量表，Clinical Dementia Rating）表单脚本（FE2）。
   两个版本共用本脚本与样式（外壳沿用 mmse-form.css，CDR 补充样式见 cdr-form.css）：
   - body[data-variant="patient"]：患者端（访谈记录页）——**受试者与知情者的问题都在本页**，明确区分两类回答人：
     · 第一部分 知情者访谈（知情者：家属／照护者）：原表第 1–4 页 6 段（记忆 1–15、定向 1–8、判断与解决问题 1–6、
       社会活动 1–12、家务与爱好 1a–5、个人生活自理 4 项×0–3）逐题作答，自动汇总为 6 个 TEXT 字段（≤1000，可修改）；
     · 第二部分 受试者访谈（受试者：本人）：记忆（2a/2b、第 3 题三遍姓名地址复述、第 10 题延迟回忆）、定向 8 题、
       判断和解决问题 9 题——本页只记录受试者原始回答（原话）；是否正确/编码由医生在评分端判定。
     患者端提交只同步作答（知情者访谈记录经统一接口 changes 写入；受试者原始回答为本地记录），不改写记录状态。
   - body[data-variant="scored"]：评分端（只判定）——一、知情者访谈记录（只读展示，供病情判断）；二、受试者访谈判定
     （逐题对照患者端「受试者回答」选择正确/不正确等编码，写入 cdr.subj.*，EDIT 级）；三、六域评分（根据知情者回答进行
     病情判断，0/0.5/1/2/3，requiresAssess）；四、CDR 整体评分（保留人工判定，附 p7 原则）；五、CDR-SB（六域和，DERIVED）。
   字段、类型与规则版本取自 resources/scales/cdr-v1.json（CDR v1 / ad-course-cdr-v1，35 字段）；
   访谈提纲、六域评分表与整体评分原则取自 SRC-05《5.CDR.pdf》第 1–8 页与
   docs/week1/field-dictionary-cdr-adas-notes.md（MAT-T011-01–04）。
   URL 带 recordId 时启用 T-012 统一接口（cdr-api.js），否则为本地演示（localStorage 共享）。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.CDR;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? D.KEYS.patientDraft : D.KEYS.scoredDraft;
  var SHARED_KEY = D.KEYS.shared;
  var RAW_KEY = D.KEYS.subjectRaw;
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
      key: 'zhang', label: '录入员 01', role: '医生 · 示例一院',
      actions: ['READ', 'EDIT', 'ASSESS', 'SUBMIT'], canEdit: true, canAssess: true, canSubmit: true, visible: true
    },
    staff_mmse: {
      key: 'staff_mmse', label: '录入员 02', role: '医务录入 · 示例一院',
      actions: ['READ', 'EDIT'], canEdit: true, canAssess: false, canSubmit: false, visible: true
    },
    li: {
      key: 'li', label: '家属 01', role: '患者家属 · 示例一院',
      actions: [], canEdit: false, canAssess: false, canSubmit: false, visible: false
    }
  };
  var PATIENT_ACCOUNT = {
    key: 'patient', label: '访谈记录（示例患者甲 · P-001）', role: '受试者／知情者访谈 · 示例一院',
    actions: ['READ', 'EDIT', 'SUBMIT'], canEdit: true, canAssess: false, canSubmit: true, visible: true
  };

  // ---------- 统一接口（docs/week1/api.md）：URL 带 recordId 时启用真实接口模式 ----------
  var API = window.CDR_API && window.CDR_API.enabled ? window.CDR_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canEdit: false, canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';
  var apiSb = null;

  function blankFields() {
    var fields = {};
    D.ALL_INSTANCES.forEach(function (id) {
      fields[id] = D.fieldType(id) === 'CHOICES' ? { value: [], answered: false } : { value: '', answered: false };
    });
    return fields;
  }

  function freshState(accountKey) {
    return {
      account: accountKey, status: 'DRAFT', revision: 0, submissionId: null,
      fields: blankFields(), dirty: false, feedback: null, returnLink: null,
      lastResponse: '', history: [], returnReason: '', returnReviewer: '',
      editing: true, invalid: [],
      infAnswers: {}, manualRecords: {}, rawAnswers: {}
    };
  }

  // ---------- 本地草稿与三页共享状态 ----------
  function persistDraft() {
    if (API) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: state.fields, history: state.history || [],
        returnReason: state.returnReason || '', returnReviewer: state.returnReviewer || '',
        infAnswers: state.infAnswers || {}, manualRecords: state.manualRecords || {}, rawAnswers: state.rawAnswers || {}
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
        if (!draft.fields[id]) return;
        var src = data.fields[id] || {};
        var isChoices = D.fieldType(id) === 'CHOICES';
        draft.fields[id] = {
          value: isChoices ? (Array.isArray(src.value) ? src.value.map(String) : []) : (src.value == null ? '' : String(src.value)),
          answered: !!src.answered
        };
      });
      draft.status = data.status || 'DRAFT';
      draft.revision = data.revision || 0;
      draft.submissionId = data.submissionId || null;
      draft.history = data.history || [];
      draft.returnReason = data.returnReason || '';
      draft.returnReviewer = data.returnReviewer || '';
      draft.infAnswers = data.infAnswers && typeof data.infAnswers === 'object' ? data.infAnswers : {};
      draft.manualRecords = data.manualRecords && typeof data.manualRecords === 'object' ? data.manualRecords : {};
      draft.rawAnswers = data.rawAnswers && typeof data.rawAnswers === 'object' ? data.rawAnswers : {};
      draft.editing = draft.status !== 'RETURNED';
      return draft;
    } catch (e) { return null; }
  }
  function readRawStore() {
    try {
      var raw = localStorage.getItem(RAW_KEY);
      var data = raw ? JSON.parse(raw) : null;
      return data && typeof data === 'object' ? data : {};
    } catch (e) { return {}; }
  }
  function persistRawAnswers() {
    try { localStorage.setItem(RAW_KEY, JSON.stringify(state.rawAnswers || {})); } catch (e) { /* ignore */ }
  }
  // 评分端/复核端读取受试者原始回答：本地存储 + 共享快照（本地演示）
  function rawAnswers() {
    var out = readRawStore();
    var shared = readShared();
    if (shared && shared.subjectRaw && typeof shared.subjectRaw === 'object') Object.assign(out, shared.subjectRaw);
    return out;
  }
  function rawOf(instanceId) {
    var map = rawAnswers();
    return String(map[instanceId] == null ? '' : map[instanceId]).trim();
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
      if (D.fieldType(id) === 'CHOICES') {
        if (!f.answered) return;
        out[id] = { value: (f.value || []).map(String), answered: true };
      } else {
        var v = f.value == null ? '' : String(f.value);
        if (v.trim() === '') return;
        out[id] = { value: v, answered: false };
      }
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
  function copyFieldFromShared(id, src) {
    if (!state.fields[id] || !src) return false;
    var isChoices = D.fieldType(id) === 'CHOICES';
    state.fields[id].value = isChoices ? (Array.isArray(src.value) ? src.value.map(String) : []) : (src.value == null ? '' : String(src.value));
    state.fields[id].answered = !!src.answered;
    return true;
  }
  function applySharedRecord() {
    if (API) return false;
    var shared = readShared();
    if (!shared) return false;
    if (shared.status && shared.status !== 'DRAFT') {
      if (shared.history && shared.history.length) state.history = shared.history;
      state.status = shared.status;
      if (typeof shared.revision === 'number') state.revision = shared.revision;
      if (shared.submissionId) state.submissionId = shared.submissionId;
      state.returnReason = shared.returnReason || '';
      state.returnReviewer = shared.returnReviewer || '';
      if (shared.fields) Object.keys(shared.fields).forEach(function (id) { copyFieldFromShared(id, shared.fields[id]); });
      state.dirty = false;
      state.editing = state.status !== 'RETURNED';
      return true;
    }
    // 患者端提交的知情者访谈记录：评分端草稿读取并合并（只覆盖知情者 6 段 TEXT；受试者判定字段由评分端写入）
    if (!PATIENT && shared.fields) {
      var merged = false;
      D.INFORMANT_FIELDS.forEach(function (id) { if (shared.fields[id]) merged = copyFieldFromShared(id, shared.fields[id]) || merged; });
      return merged;
    }
    return false;
  }

  var state = freshState(API ? 'api' : (PATIENT ? 'patient' : 'zhang'));
  if (!API) {
    var restored = restoreDraft();
    if (restored) state = restored;
    if (PATIENT) {
      state.rawAnswers = Object.assign({}, readRawStore(), state.rawAnswers || {});
      if (Object.keys(state.rawAnswers).length) persistRawAnswers();
    } else {
      applySharedRecord();
    }
  }

  // ---------- 权限 ----------
  function account() { return API ? apiAccount : (PATIENT ? PATIENT_ACCOUNT : (ACCOUNTS[state.account] || ACCOUNTS.zhang)); }
  function canEditStatus() {
    if (!account().visible) return false;
    if (state.status === 'PENDING_REVIEW' || state.status === 'APPROVED') return false;
    if (state.status === 'RETURNED' && !state.editing) return false;
    return true;
  }
  function canEdit() {
    if (!canEditStatus()) return false;
    if (API) return (Object.keys(apiEditable).length > 0) && (apiAccount.actions.indexOf('EDIT') >= 0 || apiAccount.actions.indexOf('ASSESS') >= 0);
    return !!account().canEdit;
  }
  function canEditField(id) {
    if (API) return canEditStatus() && !!apiEditable[D.parseInstance(id).fieldId];
    if (!canEdit()) return false;
    if (D.fieldRequiresAssess(id)) return !!account().canAssess;
    return true;
  }
  // 患者端「受试者原始回答」为本地记录（非配置字段）：跟随页面可编辑状态
  function canEditRaw() {
    if (!account().visible || !canEditStatus()) return false;
    if (API) return apiAccount.actions.indexOf('EDIT') >= 0 || apiAccount.actions.indexOf('ASSESS') >= 0;
    return !!account().canEdit;
  }
  function canSubmit() {
    if (API) return canEditStatus() && apiAccount.actions.indexOf('SUBMIT') >= 0;
    return canEdit() && account().canSubmit;
  }

  // ---------- 字段状态 ----------
  function fieldOf(id) { return state.fields[id]; }
  function isSubjectInstance(id) { return D.SUBJECT_INSTANCES.indexOf(id) >= 0; }
  function isFilled(id) {
    if (PATIENT && isSubjectInstance(id)) return String(state.rawAnswers[id] == null ? '' : state.rawAnswers[id]).trim() !== '';
    var f = state.fields[id];
    if (!f) return false;
    var type = D.fieldType(id);
    if (type === 'TEXT') {
      var raw = String(f.value == null ? '' : f.value).trim();
      var max = (D.fieldDef(id) || {}).maxLength || D.SCALE.maxTextLength;
      return raw !== '' && raw.length <= max;
    }
    if (type === 'CHOICE') {
      var code = String(f.value == null ? '' : f.value).trim();
      if (code === '') return false;
      return D.fieldOptions(id).some(function (o) { return o.code === code; });
    }
    if (type === 'CHOICES') return !!f.answered;
    return false;
  }
  function requiredFields() { return PATIENT ? D.PATIENT_REQUIRED_FIELDS : D.SCORED_REQUIRED_FIELDS; }
  function filledCount() { return requiredFields().filter(isFilled).length; }
  function sectionFilled(ids) { return ids.filter(isFilled).length; }
  function domainFilledCount() { return D.DOMAIN_FIELDS.filter(isFilled).length; }
  function repeatAdministered() {
    return D.REPEAT_TRIALS.filter(function (t) {
      var f = state.fields[D.instanceId(D.REPEAT_FIELD, t)];
      return !!(f && f.answered);
    }).length;
  }
  function removeInvalid(id) {
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
  }
  function levelLabel(code) {
    var c = String(code == null ? '' : code).trim();
    if (c === '') return '';
    return D.DOMAIN_LEVEL_LABELS[c] || c;
  }
  function domainScoreText(code) {
    var c = String(code == null ? '' : code).trim();
    if (c === '') return '未评分';
    return c + ' ' + levelLabel(c);
  }
  function sbDisplayText() {
    if (API) return apiSb != null ? String(apiSb) + ' / 18' : '六域未齐全，未生成';
    var sb = D.computeSb(state.fields);
    return sb.complete ? sb.text : '六域未齐全，未生成';
  }
  function sectionByField(fieldId) {
    for (var i = 0; i < D.INFORMANT_SECTIONS.length; i++) if (D.INFORMANT_SECTIONS[i].fieldId === fieldId) return D.INFORMANT_SECTIONS[i];
    return null;
  }
  function anchorKey(s) { return String(s == null ? '' : s).replace(/[^a-z0-9一-龥-]/gi, '-'); }

  // ---------- 知情者访谈：逐题作答状态与记录自动汇总 ----------
  function infAns(fieldId) { return state.infAnswers[fieldId] || {}; }
  function infPromptTotal(sec) {
    if (sec.selfcareTable) return sec.selfcareTable.rows.length;
    return (sec.prompts || []).length;
  }
  function infPromptAnswered(sec) {
    var ans = infAns(sec.fieldId), n = 0;
    if (sec.selfcareTable) {
      var sc = ans.selfcare || {};
      sec.selfcareTable.rows.forEach(function (row) { if (sc[row[0]] !== undefined && sc[row[0]] !== '') n++; });
      return n;
    }
    (sec.prompts || []).forEach(function (pr) {
      var a = ans[pr.key] || {};
      if (pr.type === 'choice') { if (a.choice) n++; }
      else if (String(a.text == null ? '' : a.text).trim() !== '') n++;
    });
    return n;
  }
  function refreshInformantRecord(fieldId, force) {
    if (!PATIENT) return;
    if (state.manualRecords[fieldId] && !force) return;
    var sec = sectionByField(fieldId);
    if (!sec || !state.fields[fieldId]) return;
    var text = D.composeInformantRecord(sec, state.infAnswers[fieldId]);
    state.fields[fieldId].value = text;
    state.fields[fieldId].answered = text !== '';
    state.dirty = true;
    if (text !== '') removeInvalid(fieldId);
    var ta = app.querySelector('textarea[data-text="' + fieldId + '"]');
    if (ta) ta.value = text;
    var countEl = app.querySelector('#cdr-count-' + fieldId.replace(/[^a-z0-9-]/gi, '-'));
    if (countEl) countEl.textContent = text.length + ' / ' + D.SCALE.maxTextLength;
    updateDerived();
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
      accountRole = '受试者／知情者访谈 · P-001 · 示例一院';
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
    var filler = API ? (apiAccount.label || '当前账号') : (PATIENT ? '访谈记录（示例患者甲 · P-001）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API ? (apiPatientLabel || '—') : '示例患者甲 · P-001';
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-16';
    var recordLabel = API ? API.recordId : D.SCALE.recordId;
    var versionLabel = API
      ? ('CDR v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : ('CDR v' + D.SCALE.version + ' · 规则版本 ' + D.SCALE.ruleVersion);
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
      return '有效操作 READ / EDIT / ASSESS / SUBMIT：评分端只做判定——二、受试者访谈判定（cdr.subj.*，EDIT）＋ 三、六域评分（根据知情者回答进行病情判断，requiresAssess）＋ 四、CDR 整体评分（人工判定）；一、知情者访谈记录只读展示；CDR-SB 由六域得分汇总（DERIVED）；暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ / EDIT（缺少 ASSESS）：受试者访谈判定（cdr.subj.*，EDIT）可填写；六域评分与 CDR 整体评分只读，绕过前端写入返回 403 FORBIDDEN（P1-03 / UC-03），无 SUBMIT 不能提交复核。';
    }
    return '未获 rec-cdr-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
  }
  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · READ / EDIT / ASSESS / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ / EDIT，无 ASSESS）'],
      ['li', 'li（家属 · 未获该记录授权）']
    ];
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + options.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row">' +
      (!acc.canAssess && acc.visible && canEditStatus() ? '<button type="button" class="link" data-action="bypass-assess">模拟绕过前端写入 cdr.global（应 403）</button>' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button></div></div>' +
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
  }

  // ---------- 通用控件 ----------
  function segHtml(id, options, disabled) {
    var f = fieldOf(id) || { value: '' };
    var dis = (disabled || !canEditField(id)) ? ' disabled' : '';
    var name = 'seg-' + id.replace(/[^a-z0-9-]/gi, '-');
    return '<span class="cdr-seg" role="group" id="seg-' + id.replace(/[^a-z0-9-]/gi, '-') + '">' + options.map(function (opt) {
      var val = String(opt[0]);
      return '<label>' +
        '<input type="radio" name="' + name + '" value="' + escapeHtml(val) + '" data-set-radio="' + id + '"' +
        (String(f.value) === val ? ' checked' : '') + dis + '><span>' + escapeHtml(opt[1]) + '</span></label>';
    }).join('') + '</span>';
  }
  function textareaHtml(id, placeholder, maxLength, rows) {
    var f = fieldOf(id) || { value: '' };
    var dis = canEditField(id) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0;
    return '<textarea id="field-' + id.replace(/[^a-z0-9-]/gi, '-') + '" data-text="' + id + '" placeholder="' + escapeHtml(placeholder) + '"' +
      (maxLength ? ' maxlength="' + maxLength + '"' : '') + (rows ? ' rows="' + rows + '"' : '') +
      (invalid ? ' aria-invalid="true"' : '') + dis + '>' + escapeHtml(f.value) + '</textarea>';
  }
  function rawTextareaHtml(instanceId, placeholder) {
    var val = state.rawAnswers[instanceId] || '';
    return '<textarea class="cdr-inf-text cdr-raw-input" data-raw="' + instanceId + '" rows="2" placeholder="' + escapeHtml(placeholder) + '"' +
      (canEditRaw() ? '' : ' disabled') + '>' + escapeHtml(val) + '</textarea>';
  }
  // 姓名地址多选（评分端判定）：未施测 / 已施测（已施测可零项正确 → ANSWERED []）
  function choicesHtml(instanceId, raw) {
    var f = fieldOf(instanceId) || { value: [], answered: false };
    var editable = canEditField(instanceId);
    var answered = !!f.answered;
    var opts = D.fieldOptions(instanceId);
    var values = (f.value || []).map(String);
    var name = 'tog-' + instanceId.replace(/[^a-z0-9-]/gi, '-');
    var rawLine = raw !== undefined
      ? '<span class="cdr-raw-chip">受试者回答：<strong>' + escapeHtml(raw || '未记录') + '</strong></span>'
      : '';
    var toggles = '<span class="cdr-trial-state" role="group" aria-label="是否已施测">' +
      '<label><input type="radio" name="' + name + '" value="unanswered" data-cho-toggle="' + instanceId + '"' + (!answered ? ' checked' : '') + (editable ? '' : ' disabled') + '>未施测</label>' +
      '<label class="is-answered"><input type="radio" name="' + name + '" value="answered" data-cho-toggle="' + instanceId + '"' + (answered ? ' checked' : '') + (editable ? '' : ' disabled') + '>已施测</label></span>';
    var checks = '<span class="cdr-choice-checks">' + opts.map(function (o) {
      var checked = values.indexOf(o.code) >= 0;
      return '<label class="cdr-check"><input type="checkbox" data-cho-check="' + instanceId + '" value="' + escapeHtml(o.code) + '"' +
        (checked ? ' checked' : '') + ((editable && answered) ? '' : ' disabled') + '>' + escapeHtml(o.code + ' ' + o.label) + '</label>';
    }).join('') + '</span>';
    return rawLine + toggles + checks;
  }

  // ---------- 患者端：知情者访谈（知情者：家属／照护者）逐题作答 ----------
  function informantPromptHtml(fieldId, pr) {
    var a = infAns(fieldId)[pr.key] || {};
    var editable = canEditField(fieldId);
    var dis = editable ? '' : ' disabled';
    var name = 'infseg-' + fieldId.replace(/[^a-z0-9-]/gi, '-') + '-' + anchorKey(pr.key);
    var html = '<div class="cdr-inf-q"><p class="cdr-inf-q-text"><span class="cdr-q-no">' + escapeHtml(pr.no) + '</span>' + escapeHtml(pr.text) + '</p>';
    if (pr.type === 'choice') {
      html += '<div class="cdr-seg" role="group">' + pr.choices.map(function (c) {
        return '<label><input type="radio" name="' + name + '" value="' + escapeHtml(c[0]) + '" data-inf-choice="' + fieldId + '" data-inf-key="' + escapeHtml(pr.key) + '"' +
          (String(a.choice) === String(c[0]) ? ' checked' : '') + dis + '><span>' + escapeHtml(c[1]) + '</span></label>';
      }).join('') + '</div>';
    } else {
      html += '<textarea class="cdr-inf-text" data-inf-text="' + fieldId + '" data-inf-key="' + escapeHtml(pr.key) + '" rows="2" placeholder="' +
        escapeHtml(pr.placeholder || '填写知情者回答（选填）') + '"' + dis + '>' + escapeHtml(a.text || '') + '</textarea>';
    }
    if (pr.extra) {
      html += '<input type="text" class="cdr-inf-extra" data-inf-extra="' + fieldId + '" data-inf-key="' + escapeHtml(pr.key) + '" value="' + escapeHtml(a.extra || '') +
        '" placeholder="' + escapeHtml(pr.extra.label + '：' + (pr.extra.placeholder || '')) + '"' + dis + '>';
    }
    return html + '</div>';
  }
  function selfcarePromptsHtml(sec) {
    var fieldId = sec.fieldId;
    var ans = infAns(fieldId);
    var sc = ans.selfcare || {};
    var editable = canEditField(fieldId);
    var dis = editable ? '' : ' disabled';
    return sec.selfcareTable.rows.map(function (row) {
      var name = 'infsc-' + fieldId.replace(/[^a-z0-9-]/gi, '-') + '-' + anchorKey(row[0]);
      var cur = sc[row[0]];
      return '<div class="cdr-inf-q"><p class="cdr-inf-q-text"><span class="cdr-q-no">' + escapeHtml(row[0]) + '</span>个人生活自理：' + escapeHtml(row[0]) + '</p>' +
        '<div class="cdr-seg" role="group">' + D.selfcareChoices(row).map(function (c) {
          return '<label><input type="radio" name="' + name + '" value="' + c.code + '" data-inf-sc="' + fieldId + '" data-inf-row="' + escapeHtml(row[0]) + '"' +
            (String(cur) === c.code ? ' checked' : '') + dis + '><span>' + c.code + ' ' + escapeHtml(c.label) + '</span></label>';
        }).join('') + '</div></div>';
    }).join('');
  }
  function selfcareTableDetailsHtml(sec) {
    var t = sec.selfcareTable;
    return '<details class="cdr-q-details"><summary>原表评分表（4 项 × 0–3）</summary>' +
      '<div class="cdr-selfcare-wrap"><table class="cdr-selfcare-table"><thead><tr>' +
      t.headers.map(function (h) { return '<th>' + escapeHtml(h) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + t.rows.map(function (row) {
        return '<tr>' + row.map(function (c) { return '<td>' + escapeHtml(c) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></details>';
  }
  function informantSectionHtml(sec) {
    var id = sec.fieldId;
    var f = fieldOf(id) || { value: '' };
    var editable = canEditField(id);
    var invalid = state.invalid.indexOf(id) >= 0;
    var len = String(f.value || '').length;
    var max = D.SCALE.maxTextLength;
    var prompts = sec.selfcareTable ? selfcarePromptsHtml(sec) : (sec.prompts || []).map(function (pr) { return informantPromptHtml(id, pr); }).join('');
    return '<section class="panel stack cdr-section cdr-patient-section cdr-role-informant" id="cdr-inf-' + sec.key + '" aria-labelledby="cdr-inf-' + sec.key + '-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-inf-' + sec.key + '-title"><span class="cdr-role-tag is-informant">知情者</span>' + sec.no + ' ' + escapeHtml(sec.title) + '</h2>' +
      '<span class="cdr-range code" id="cdr-inf-count-' + sec.key + '"></span></div>' +
      '<div class="cdr-instruction"><p>' + escapeHtml(sec.instruction) + '</p></div>' +
      (sec.selfcareTable ? selfcareTableDetailsHtml(sec) : '') +
      '<div class="cdr-inf-prompts">' + prompts + '</div>' +
      (sec.note ? '<p class="cdr-item-hint">' + escapeHtml(sec.note) + '</p>' : '') +
      '<div class="cdr-record-wrap"><div class="cdr-record-head"><span class="cdr-answer-kind">知情者访谈记录（自动汇总，可修改）</span>' +
      '<span class="row" style="gap:8px"><button type="button" class="link" data-action="regenerate-record" data-field="' + id + '"' + (editable ? '' : ' disabled') + '>按所选答案重新生成记录</button>' +
      '<span class="cdr-record-count" id="cdr-count-' + id.replace(/[^a-z0-9-]/gi, '-') + '">' + len + ' / ' + max + '</span></span></div>' +
      textareaHtml(id, sec.placeholder, max, 3) + '</div>' +
      '</section>';
  }

  // ---------- 患者端：受试者访谈（受试者本人）只记录原始回答 ----------
  function patientSubjectItemHtml(item) {
    var head = '<div class="cdr-item-head"><h3><span class="question-index">' + escapeHtml(item.no) + '</span>' + escapeHtml(item.prompt) + '</h3>';
    if (item.type === 'choice') {
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + '</span></div>' +
        (item.instruction ? '<div class="cdr-item-example">' + escapeHtml(item.instruction) + '</div>' : '') +
        (item.example ? '<div class="cdr-item-example">' + escapeHtml(item.example) + '</div>' : '') +
        '<div class="cdr-raw-line"><span class="cdr-answer-kind">受试者回答（原始记录）</span>' +
        rawTextareaHtml(item.id, '记录受试者原话回答（如：具体日期、物品名称、相似之处等）') + '</div>' +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '</div>';
    }
    if (item.type === 'repeat') {
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + ' · trial-1/2/3</span></div>' +
        (item.instruction ? '<div class="cdr-item-example">' + escapeHtml(item.instruction) + '</div>' : '') +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '<div class="cdr-trial-list">' + D.REPEAT_TRIALS.map(function (t) {
          var inst = D.instanceId(item.id, t);
          return '<div class="cdr-trial-row" data-trial-instance="' + inst + '"><span class="cdr-trial-label">' + escapeHtml(D.TRIAL_LABELS[t]) + '</span>' +
            '<span class="cdr-raw-grow">' + rawTextareaHtml(inst, '记录受试者第 ' + t.slice(-1) + ' 遍实际复述的姓名和地址（未施测留空）') + '</span></div>';
        }).join('') + '</div>' +
        '</div>';
    }
    if (item.type === 'recall') {
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + '</span></div>' +
        (item.instruction ? '<div class="cdr-item-example">' + escapeHtml(item.instruction) + '</div>' : '') +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '<div class="cdr-raw-line"><span class="cdr-answer-kind">受试者回答（延迟回忆）</span>' +
        rawTextareaHtml(item.id, '记录受试者回忆出的姓名和地址（零项正确也请记录原话）') + '</div>' +
        '</div>';
    }
    return '';
  }
  function subjectGroupBodyHtml(sec) {
    return sec.items.map(PATIENT ? patientSubjectItemHtml : scoredSubjectItemHtml).join('');
  }
  function roleBannerHtml() {
    return '<section class="panel stack cdr-role-banner" aria-label="回答人区分">' +
      '<div class="cdr-role-card is-informant"><span class="cdr-role-tag is-informant">知情者</span>' +
      '<div><strong>第一部分 · 知情者访谈（家属／照护者回答）</strong>' +
      '<p class="hint">原表第 1–4 页 6 段：记忆（第 1–15 题）、定向（第 1–8 题）、判断与解决问题（第 1–6 题）、社会活动（第 1–12 题）、家务与爱好（第 1a–5 题）、个人生活自理（4 项 × 0–3）；逐题选择后自动汇总为 6 段知情者访谈记录。</p></div></div>' +
      '<div class="cdr-role-card is-subject"><span class="cdr-role-tag is-subject">受试者</span>' +
      '<div><strong>第二部分 · 受试者访谈（受试者本人回答）</strong>' +
      '<p class="hint">原表第 4–6 页：记忆（2a/2b、第 3 题姓名地址最多三遍即时复述、第 10 题延迟回忆）、定向 8 题、判断和解决问题 9 题；本页只记录受试者原话，是否正确与编码由医生在评分端判定。</p></div></div>' +
      '</section>';
  }
  function patientSectionsHtml() {
    var inf = D.INFORMANT_SECTIONS.map(informantSectionHtml).join('');
    var subj = D.SUBJECT_SECTIONS.map(function (sec) {
      return '<section class="panel stack cdr-section cdr-patient-section cdr-role-subject" id="cdr-' + sec.key + '" aria-labelledby="cdr-' + sec.key + '-title">' +
        '<div class="cdr-section-head"><h2 id="cdr-' + sec.key + '-title"><span class="cdr-role-tag is-subject">受试者</span>' + sec.no + '、' + escapeHtml(sec.title) + '</h2>' +
        '<span class="cdr-range code" id="cdr-' + sec.key + '-count"></span></div>' +
        '<div class="cdr-instruction"><p>' + escapeHtml(sec.instruction) + '</p></div>' +
        subjectGroupBodyHtml(sec) + '</section>';
    }).join('');
    return '<section class="panel stack cdr-section cdr-part" id="cdr-part-informant" aria-labelledby="cdr-part-informant-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-part-informant-title">第一部分　知情者访谈（知情者：家属／照护者）</h2><span class="cdr-range code" id="cdr-inf-total"></span></div>' +
      '<p class="hint">以下问题由知情者（家属／照护者）回答；主试逐题选择/记录，并在每段「知情者访谈记录」中核对自动汇总结果（可修改，≤1000 字）。</p>' +
      inf + '</section>' +
      '<section class="panel stack cdr-section cdr-part" id="cdr-part-subject" aria-labelledby="cdr-part-subject-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-part-subject-title">第二部分　受试者访谈（受试者本人）</h2><span class="cdr-range code" id="cdr-subj-total"></span></div>' +
      '<p class="hint">以下问题由受试者本人回答；本页只记录受试者原话（原始回答），正确与否及编码由医生在评分端逐题判定。</p>' +
      subj + '</section>';
  }

  // ---------- 评分端：只读展示知情者访谈记录 ----------
  function informantReadonlyHtml() {
    return '<section class="panel stack cdr-section" id="cdr-informant" aria-labelledby="cdr-informant-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-informant-title">一、知情者访谈记录（患者端知情者作答，只读）</h2><span class="cdr-range code" id="cdr-informant-count"></span></div>' +
      '<div class="cdr-instruction"><p>知情者访谈 6 段记录由患者端「第一部分 知情者访谈（家属／照护者）」逐题作答自动汇总并同步；评分端只读展示，作为六域评分（根据知情者回答进行病情判断）的依据（原表第 1–4 页）。</p></div>' +
      '<div class="row"><button type="button" class="link" data-action="sync-patient-subject">同步患者端作答</button>' +
      '<span class="hint">患者端（cdr-form-patient.html）提交后，这里可读取知情者访谈记录与受试者原始回答。</span></div>' +
      D.INFORMANT_SECTIONS.map(function (sec) {
        var text = String((fieldOf(sec.fieldId) || {}).value || '').trim();
        var qlist = '';
        if (sec.prompts && sec.prompts.length) {
          qlist = '<details class="cdr-q-details"><summary>原表题目（' + escapeHtml(sec.range) + '）</summary><ol class="cdr-q-list">' +
            sec.prompts.map(function (pr) {
              var opt = pr.type === 'choice' ? pr.choices.map(function (c) { return c[0] + '.' + c[1]; }).join('；') : (pr.placeholder || '开放式记录');
              return '<li><span class="cdr-q-no">' + escapeHtml(pr.no) + '</span>' + escapeHtml(pr.text) + ' <span class="cdr-q-options">【' + escapeHtml(opt) + '】</span></li>';
            }).join('') + '</ol></details>';
        } else if (sec.selfcareTable) {
          qlist = selfcareTableDetailsHtml(sec);
        }
        return '<div class="cdr-informant-item" id="cdr-item-' + sec.fieldId.replace(/\./g, '-') + '">' +
          '<div class="cdr-informant-head"><h3><span class="question-index">' + escapeHtml(sec.no) + '</span><span class="cdr-role-tag is-informant">知情者</span>' + escapeHtml(sec.title) + '</h3>' +
          '<span class="hint code">' + sec.fieldId + ' · TEXT ≤' + D.SCALE.maxTextLength + '</span></div>' +
          '<div class="cdr-spoken"><span class="cdr-answer-kind">知情者访谈记录</span>' +
          '<p class="cdr-readonly-val' + (text ? '' : ' is-empty') + '">' + escapeHtml(text || '未收到患者端知情者访谈记录（请先在患者端第一部分填写并提交）') + '</p></div>' +
          qlist + '</div>';
      }).join('') + '</section>';
  }

  // ---------- 评分端：受试者访谈判定（医生判断问题是否正确） ----------
  function rawLineHtml(raw, emptyText) {
    return '<div class="cdr-raw-line"><span class="cdr-answer-kind">受试者回答（患者端原始记录）</span>' +
      '<span class="cdr-raw-answer' + (raw ? '' : ' is-empty') + '">' + escapeHtml(raw || (emptyText || '未记录（患者端未同步）')) + '</span></div>';
  }
  function scoredSubjectItemHtml(item) {
    var head = '<div class="cdr-item-head"><h3><span class="question-index">' + escapeHtml(item.no) + '</span>' + escapeHtml(item.prompt) + '</h3>';
    if (item.type === 'choice') {
      var options = D.fieldOptions(item.id).map(function (o) { return [o.code, o.label]; });
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + '</span></div>' +
        (item.example ? '<div class="cdr-item-example">' + escapeHtml(item.example) + '</div>' : '') +
        rawLineHtml(rawOf(item.id)) +
        '<div class="cdr-opt-row"><span class="cdr-answer-kind">医生判定</span>' + segHtml(item.id, options) + '</div>' +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '</div>';
    }
    if (item.type === 'repeat') {
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + ' · trial-1/2/3</span></div>' +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '<div class="cdr-trial-list">' + D.REPEAT_TRIALS.map(function (t) {
          var inst = D.instanceId(item.id, t);
          return '<div class="cdr-trial-row" data-trial-instance="' + inst + '"><span class="cdr-trial-label">' + escapeHtml(D.TRIAL_LABELS[t]) + '</span>' +
            choicesHtml(inst, rawOf(inst)) + '</div>';
        }).join('') + '</div>' +
        '</div>';
    }
    if (item.type === 'recall') {
      return '<div class="cdr-item" id="cdr-item-' + item.id.replace(/\./g, '-') + '">' +
        head + '<span class="hint code">' + item.id + '</span></div>' +
        (item.hint ? '<p class="cdr-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '<div class="cdr-trial-row" data-trial-instance="' + item.id + '"><span class="cdr-trial-label">延迟回忆</span>' +
        choicesHtml(item.id, rawOf(item.id)) + '</div>' +
        '</div>';
    }
    return '';
  }
  function scoredSubjectBlockHtml() {
    var ordinal = { memory: '（一）', orientation: '（二）', judgment: '（三）' };
    return '<section class="panel stack cdr-section" id="cdr-subject" aria-labelledby="cdr-subject-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-subject-title">二、受试者访谈判定（医生判断问题是否正确）</h2><span class="cdr-range code" id="cdr-subject-count"></span></div>' +
      '<div class="cdr-instruction"><p>受试者访谈问题与原始回答在患者端「第二部分 受试者访谈（受试者本人）」记录；评分端逐题对照「受试者回答」判断是否正确并选择编码（判定字段 <span class="code">cdr.subj.*</span>，EDIT 级）：2a/2b 按正确程度 0/0.5/1；定向 8 题与计算 3 题 1 正确／2 不正确；相似性/区别/判断按原表编码；第 3 题按 <span class="code">trial-1/2/3</span> 勾选正确成分（零项正确记 ANSWERED []，未施测留空）；第 10 题延迟回忆同理（零项正确 ANSWERED []）。</p></div>' +
      D.SUBJECT_SECTIONS.map(function (sec) {
        return '<div class="cdr-subj-group" id="cdr-' + sec.key + '"><h3>' + (ordinal[sec.key] || '') + escapeHtml(sec.title) + '</h3>' +
          (sec.key === 'judgment' ? '<div class="cdr-instruction"><p>' + escapeHtml(sec.instruction) + '</p></div>' : '') +
          subjectGroupBodyHtml(sec) + '</div>';
      }).join('') + '</section>';
  }

  // ---------- 评分端：六域评分 / 整体评分 / CDR-SB ----------
  function domainRefHtml(dom) {
    var ev = D.DOMAIN_EVIDENCE[dom.key] || { inf: [] };
    if (!ev.inf.length) return '';
    var text = String((fieldOf(ev.inf[0]) || {}).value || '').trim();
    return '<details class="cdr-q-details"><summary>知情者访谈记录（' + escapeHtml(D.fieldLabel(ev.inf[0])) + '，评分参考）</summary>' +
      '<p class="cdr-readonly-val' + (text ? '' : ' is-empty') + '" style="display:block;margin:8px 12px 10px">' +
      escapeHtml(text || '未收到患者端知情者访谈记录') + '</p></details>';
  }
  function domainBlockHtml(dom) {
    var id = dom.fieldId;
    var f = fieldOf(id) || { value: '' };
    var val = String(f.value == null ? '' : f.value).trim();
    var editable = canEditField(id);
    var invalid = state.invalid.indexOf(id) >= 0;
    var segs = D.DOMAIN_CODES.map(function (code) {
      return '<label>' +
        '<input type="radio" name="seg-' + id.replace(/[^a-z0-9-]/gi, '-') + '" value="' + code + '" data-set-radio="' + id + '"' +
        (val === code ? ' checked' : '') + (editable ? '' : ' disabled') + '>' +
        '<span class="cdr-lv">' + code + '</span><span class="cdr-lv-label">' + escapeHtml(D.DOMAIN_SHORT_LABELS[code]) + '</span></label>';
    }).join('');
    var desc = D.DOMAIN_CODES.map(function (code, i) {
      return '<div class="cdr-domain-desc-row' + (val === code ? ' is-selected' : '') + '" data-code="' + code + '">' +
        '<span class="cdr-lv-code">' + code + ' ' + escapeHtml(D.DOMAIN_LEVEL_LABELS[code]) + '</span>' +
        '<span>' + escapeHtml(dom.desc[i]) + '</span></div>';
    }).join('');
    return '<div class="cdr-domain-block' + (val !== '' ? ' is-filled' : '') + '" id="cdr-item-' + id.replace(/\./g, '-') + '" data-domain-block="' + id + '">' +
      '<div class="cdr-domain-head"><h3><span class="cdr-no">' + dom.no + '.</span>' + escapeHtml(dom.label) + '</h3>' +
      '<span><span class="cdr-domain-score" id="cdr-domain-score-' + dom.key + '">' + escapeHtml(domainScoreText(val)) + '</span> <span class="hint code">' + id + ' · requiresAssess</span></span></div>' +
      domainRefHtml(dom) +
      '<div class="cdr-domain-seg" role="group" aria-label="' + escapeHtml(dom.label) + ' 评分">' + segs + '</div>' +
      (dom.hint ? '<p class="cdr-domain-hint">' + escapeHtml(dom.hint) + '</p>' : '') +
      '<div class="cdr-domain-desc">' + desc + '</div>' +
      (invalid ? '<p class="field-error">请为该功能域选择评分</p>' : '') +
      '</div>';
  }
  function domainSectionHtml() {
    return '<section class="panel stack cdr-section" id="cdr-domains" aria-labelledby="cdr-domains-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-domains-title">三、六个功能域评分（根据知情者与受试者回答进行病情判断）</h2><span class="cdr-range code" id="cdr-domains-count"></span></div>' +
      '<div class="cdr-instruction"><p>' + escapeHtml(D.GLOBAL_RULES_INTRO) + '</p></div>' +
      '<p class="hint">六域字段均为 <span class="code">requiresAssess</span>：需医生 ASSESS 权限；无 ASSESS 的账号只读（绕过前端写入返回 403 FORBIDDEN）。域分为评定者综合判断，不是访谈原始分求和；每个域下方可展开对应「知情者访谈记录」作为判断参考；个人自理 4 项原始分为 0–3 整数，域分取 0/0.5/1/2/3（MAT-T011-02）。</p>' +
      D.DOMAINS.map(domainBlockHtml).join('') + '</section>';
  }
  function globalSectionHtml() {
    var id = D.GLOBAL_FIELD;
    var f = fieldOf(id) || { value: '' };
    var val = String(f.value == null ? '' : f.value).trim();
    var editable = canEditField(id);
    var invalid = state.invalid.indexOf(id) >= 0;
    var segs = D.DOMAIN_CODES.map(function (code) {
      return '<label><input type="radio" name="seg-cdr-global" value="' + code + '" data-set-radio="' + id + '"' +
        (val === code ? ' checked' : '') + (editable ? '' : ' disabled') + '>' +
        '<span class="cdr-lv">' + code + '</span><span class="cdr-lv-label">' + escapeHtml(D.DOMAIN_LEVEL_LABELS[code]) + '</span></label>';
    }).join('');
    var rules = D.GLOBAL_RULES.map(function (r) {
      return '<li' + (r.indexOf('　') === 0 ? ' class="is-sub"' : '') + '>' + escapeHtml(r) + '</li>';
    }).join('');
    return '<section class="panel stack cdr-section" id="cdr-global" aria-labelledby="cdr-global-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-global-title">四、CDR 整体评分（global CDR）</h2><span class="cdr-range code">' + id + ' · CHOICE 0/0.5/1/2/3 · requiresAssess</span></div>' +
      '<p class="hint">' + escapeHtml(D.GLOBAL_NOTE) + '</p>' +
      '<div class="cdr-rules-box"><p>' + escapeHtml(D.GLOBAL_RULES_INTRO) + '</p><ul class="cdr-rules-list">' + rules + '</ul></div>' +
      '<div class="cdr-global-block" id="cdr-global-block">' +
      '<div class="cdr-domain-head"><h3>整体评分（人工判定，不自动计算）</h3>' +
      '<span class="cdr-domain-score" id="cdr-global-score">' + escapeHtml(domainScoreText(val)) + '</span></div>' +
      '<div class="cdr-domain-seg" role="group" aria-label="CDR 整体评分">' + segs + '</div>' +
      '<p class="cdr-domain-hint">' + escapeHtml(D.SUPPLEMENT_NOTE) + '</p>' +
      (invalid ? '<p class="field-error">请选择 CDR 整体评分</p>' : '') +
      '</div></section>';
  }
  function sbPanelHtml() {
    var text = sbDisplayText();
    return '<section class="panel stack cdr-section" id="cdr-sb" aria-labelledby="cdr-sb-title">' +
      '<div class="cdr-section-head"><h2 id="cdr-sb-title">五、CDR-SB（各域总分）</h2><span class="cdr-range code">' + D.SB_FIELD + ' · DERIVED（服务端生成，只读）</span></div>' +
      '<div class="cdr-sb-row"><div><strong>CDR-SB（将每项的评分相加）</strong>' +
      '<p class="hint">六域得分算术和（0–18，步长 0.5）。' + escapeHtml(D.NORM_NOTE) + ' 与整体评分互不换算（MAT-T011-02）；' + (API ? '接口模式下回读服务端 scores 中的 cdr.sb。' : '本地演示按六域得分实时计算，六域齐全才生成。') + '</p></div>' +
      '<span class="cdr-sb-value' + (text.indexOf('未生成') >= 0 ? ' is-empty' : '') + '" id="cdr-sb-value">' + escapeHtml(text) + '</span></div>' +
      '<div class="cdr-subtotal-list">' + D.DOMAINS.map(function (dom) {
        var code = String((fieldOf(dom.fieldId) || {}).value || '').trim();
        return '<div><span>' + escapeHtml(dom.label) + '</span><strong id="cdr-sb-domain-' + dom.key + '">' +
          escapeHtml(code ? (code + ' ' + (D.DOMAIN_SHORT_LABELS[code] || code)) : '未评分') + '</strong></div>';
      }).join('') + '</div></section>';
  }
  function scoredSectionsHtml() {
    return informantReadonlyHtml() + scoredSubjectBlockHtml() + domainSectionHtml() + globalSectionHtml() + sbPanelHtml();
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
    var sections = PATIENT ? (roleBannerHtml() + patientSectionsHtml()) : scoredSectionsHtml();
    var finalSubmit = !PATIENT
      ? (canSubmit()
        ? '<section class="panel cdr-final-submit" id="cdr-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary cdr-final-submit-btn" name="intent" value="submit">' + submitLabel + '</button></div></section>'
        : '<section class="panel cdr-final-submit is-done" id="cdr-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，六域评分与整体评分只读。'))) + '</p></div>' +
          statusBadgeHtml() + '</div></section>')
      : '';
    return '<form id="cdr-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      '<section class="panel stack cdr-section"><div class="cdr-intro-box"><p>' + escapeHtml(D.INTRO) + '</p></div></section>' +
      sections + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT ? '<p class="hint" id="cdr-form-hint"></p>' : '') +
      '</section></form>';
  }
  function sectionLinks() {
    if (PATIENT) {
      return '<a href="#cdr-part-informant"><strong>一、知情者访谈（家属／照护者）</strong></a>' +
        D.INFORMANT_SECTIONS.map(function (sec) {
          return '<a href="#cdr-inf-' + sec.key + '" class="cdr-sub-link">　' + escapeHtml(sec.navLabel) + ' <span class="code" id="cdr-inf-link-' + sec.key + '"></span></a>';
        }).join('') +
        '<a href="#cdr-part-subject"><strong>二、受试者访谈（受试者本人）</strong></a>' +
        D.SUBJECT_SECTIONS.map(function (sec) {
          return '<a href="#cdr-' + sec.key + '" class="cdr-sub-link">　' + escapeHtml(sec.navLabel) + ' <span class="code" id="cdr-link-' + sec.key + '"></span></a>';
        }).join('');
    }
    return '<a href="#cdr-informant">一、知情者访谈记录（只读）</a>' +
      '<a href="#cdr-subject">二、受试者访谈判定 <span class="code" id="cdr-link-subject"></span></a>' +
      D.SUBJECT_SECTIONS.map(function (sec) {
        return '<a href="#cdr-' + sec.key + '" class="cdr-sub-link">　' + escapeHtml(sec.title) + ' <span class="code" id="cdr-link-' + sec.key + '"></span></a>';
      }).join('') +
      '<a href="#cdr-domains">三、六个功能域评分</a>' +
      '<a href="#cdr-global">四、CDR 整体评分</a>' +
      '<a href="#cdr-sb">五、CDR-SB（各域总分）</a>';
  }
  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>说明</h3>' +
        '<p class="hint">本页含两类回答人的问题：<strong>知情者（家属／照护者）</strong>与<strong>受试者（本人）</strong>；只记录作答，不显示评分。</p>' +
        '<p class="hint">六域评分、CDR 整体评分与 CDR-SB 由医生在评分端完成：根据知情者回答进行病情判断，并逐题判断受试者回答是否正确。</p></div>';
    }
    var rows = D.DOMAINS.map(function (dom) {
      return '<div><span>' + escapeHtml(dom.shortLabel) + '</span><strong id="cdr-aside-' + dom.key + '">' + escapeHtml(domainScoreText((fieldOf(dom.fieldId) || {}).value)) + '</strong></div>';
    }).join('') +
      '<div><span>整体评分（global CDR）</span><strong id="cdr-aside-global">' + escapeHtml(domainScoreText((fieldOf(D.GLOBAL_FIELD) || {}).value)) + '</strong></div>' +
      '<div><span>CDR-SB（各域总分）</span><strong id="cdr-aside-sb">' + escapeHtml(sbDisplayText()) + '</strong></div>';
    return '<div class="mmse-total-card"><h3>六域评分、整体评分与 CDR-SB</h3><div class="cdr-subtotal-list">' + rows + '</div>' +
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
      '<div class="table-wrap"><table class="cdr-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + requiredFields().length +
      '" aria-valuenow="0" aria-label="CDR 填写进度"><span class="progress-fill"></span></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 CDR 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 CDR 记录…</p>';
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
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-cdr-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-cdr-01 与 PATCH /api/scale-records/rec-cdr-01/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('临床痴呆评定量表（CDR）', PATIENT
      ? 'CDR v1 · 第一部分 知情者访谈（家属／照护者）· 第二部分 受试者访谈（受试者本人）· 患者端只记录作答'
      : 'CDR v1 · 知情者访谈记录（只读）/ 受试者访谈判定 / 六域评分 / 整体评分 / CDR-SB（35 字段，双分值）', statusBadgeHtml());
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
      html += '<section class="panel stack"><p class="cdr-patient-tip">本页为 CDR 访谈记录页（患者端）：<strong>第一部分 知情者访谈</strong>由知情者（家属／照护者）回答，<strong>第二部分 受试者访谈</strong>由受试者本人回答——页面中带「知情者」「受试者」标签的区块分别对应两类回答人。本页只记录作答，不显示六域评分、整体评分与 CDR-SB；提交后同步给医生评分端（由医生判断受试者回答是否正确，并根据知情者回答进行病情判断）。</p></section>';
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
    var missing = requiredFields().filter(function (id) { return !isFilled(id); });
    if (missing.length) {
      return PATIENT
        ? '还有 ' + missing.length + ' 项未完成（知情者访谈记录 6 段 + 受试者访谈必填原始回答 20 项），完成后才能' + (resubmit ? '重新提交' : '提交给医生') + '。'
        : '还有 ' + missing.length + ' 项必填未完成（知情者访谈记录 6 段、受试者访谈判定 20 项、六域评分 6 项、CDR 整体评分 1 项），完成后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return PATIENT
      ? '知情者访谈记录与受试者访谈必填原始回答已填写，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」。'
      : '知情者访谈记录、受试者访谈判定、六域评分与整体评分已填写，CDR-SB 由六域得分汇总（不写入）；审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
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
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项必填（知情者 6 段记录 · 受试者 20 项回答）');
      setText('#cdr-inf-total', '记录 ' + sectionFilled(D.INFORMANT_FIELDS) + ' / 6 段');
      D.INFORMANT_SECTIONS.forEach(function (sec) {
        var answered = infPromptAnswered(sec);
        var total = infPromptTotal(sec);
        var filled = isFilled(sec.fieldId);
        setText('#cdr-inf-count-' + sec.key, '已答 ' + answered + ' / ' + total + ' 题 · ' + (filled ? '记录已生成' : '记录未填'));
        setText('#cdr-inf-link-' + sec.key, filled ? '已填' : answered + '/' + total);
      });
      setText('#cdr-subj-total', '回答 ' + sectionFilled(D.SUBJECT_REQUIRED_FIELDS) + ' / ' + D.SUBJECT_REQUIRED_FIELDS.length + ' 项');
      D.SUBJECT_SECTIONS.forEach(function (sec) {
        var reqIds = sec.items.filter(function (item) { return item.type !== 'repeat'; }).map(function (item) { return item.id; });
        var secFilled = reqIds.filter(isFilled).length;
        setText('#cdr-' + sec.key + '-count', secFilled + ' / ' + reqIds.length + ' 项');
        setText('#cdr-link-' + sec.key, secFilled + '/' + reqIds.length);
      });
      var phint = app.querySelector('#cdr-form-hint');
      if (phint) phint.textContent = finalHintText();
    } else {
      setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项必填（知情者 6 · 受试者判定 20 · 六域 6 · 整体 1）');
      setText('#cdr-informant-count', '已收到 ' + sectionFilled(D.INFORMANT_FIELDS) + ' / 6 段记录');
      setText('#cdr-subject-count', '已判定 ' + sectionFilled(D.SUBJECT_REQUIRED_FIELDS) + ' / ' + D.SUBJECT_REQUIRED_FIELDS.length + ' 项 · 第 3 题已施测 ' + repeatAdministered() + ' / 3 遍');
      setText('#cdr-link-subject', sectionFilled(D.SUBJECT_REQUIRED_FIELDS) + '/' + D.SUBJECT_REQUIRED_FIELDS.length);
      D.SUBJECT_SECTIONS.forEach(function (sec) {
        var reqIds = sec.items.filter(function (item) { return item.type !== 'repeat'; }).map(function (item) { return item.id; });
        var secFilled = reqIds.filter(isFilled).length;
        setText('#cdr-link-' + sec.key, secFilled + '/' + reqIds.length);
      });
      setText('#cdr-domains-count', '已评 ' + domainFilledCount() + ' / 6 域');
      D.DOMAINS.forEach(function (dom) {
        var code = String((fieldOf(dom.fieldId) || {}).value || '').trim();
        var txt = domainScoreText(code);
        setText('#cdr-domain-score-' + dom.key, txt);
        setText('#cdr-aside-' + dom.key, txt);
        setText('#cdr-sb-domain-' + dom.key, code ? (code + ' ' + (D.DOMAIN_SHORT_LABELS[code] || code)) : '未评分');
      });
      var gtxt = domainScoreText(String((fieldOf(D.GLOBAL_FIELD) || {}).value || ''));
      setText('#cdr-global-score', gtxt);
      setText('#cdr-aside-global', gtxt);
      var sbTxt = sbDisplayText();
      setText('#cdr-sb-value', sbTxt);
      setText('#cdr-aside-sb', sbTxt);
      var sbEl = app.querySelector('#cdr-sb-value');
      if (sbEl) sbEl.classList.toggle('is-empty', sbTxt.indexOf('未生成') >= 0 || sbTxt === '未齐');
      var hint = app.querySelector('#final-submit-hint');
      if (hint) hint.textContent = finalHintText();
      var pre = app.querySelector('#payload-preview');
      if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : localPayload(), null, 2);
    }
    var caption = app.querySelector('#save-caption');
    if (caption) {
      var text, mark = '';
      if (state.status === 'PENDING_REVIEW') { text = '已提交待' + (PATIENT ? '医生判定' : '复核'); mark = 'saved'; }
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
  function entryFor(instanceId, f) {
    var parsed = D.parseInstance(instanceId);
    var def = D.fieldDef(parsed.fieldId);
    var base = { fieldId: parsed.fieldId, occurrenceKey: parsed.occurrenceKey };
    if (!def) return Object.assign(base, { answerState: 'UNANSWERED', value: null });
    if (def.type === 'TEXT') {
      var raw = String(f && f.value != null ? f.value : '').trim();
      if (raw === '') return Object.assign(base, { answerState: 'UNANSWERED', value: null });
      return Object.assign(base, { answerState: 'ANSWERED', value: raw.slice(0, def.maxLength || D.SCALE.maxTextLength) });
    }
    if (def.type === 'CHOICE') {
      var code = String(f && f.value != null ? f.value : '').trim();
      var valid = (def.options || []).some(function (o) { return o.code === code; });
      if (!valid) return Object.assign(base, { answerState: 'UNANSWERED', value: null });
      return Object.assign(base, { answerState: 'ANSWERED', value: code });
    }
    if (def.type === 'CHOICES') {
      if (!f || !f.answered) return Object.assign(base, { answerState: 'UNANSWERED', value: null });
      var validCodes = (def.options || []).map(function (o) { return o.code; });
      var seen = {}, arr = [];
      (f.value || []).forEach(function (v) {
        var s = String(v);
        if (validCodes.indexOf(s) >= 0 && !seen[s]) { seen[s] = true; arr.push(Number(s)); }
      });
      arr.sort(function (a, b) { return a - b; });
      return Object.assign(base, { answerState: 'ANSWERED', value: arr });
    }
    return Object.assign(base, { answerState: 'UNANSWERED', value: null });
  }
  function entriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    D.ALL_INSTANCES.forEach(function (id) {
      var fieldId = D.parseInstance(id).fieldId;
      if (!apiEditable[fieldId]) return;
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
    var ids = PATIENT ? D.PATIENT_FIELDS : D.ALL_INSTANCES;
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
    apiAccount.canEdit = apiAccount.actions.indexOf('EDIT') >= 0 || apiAccount.canAssess;
    apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0;
  }
  function applyApiEditable(ids) {
    apiEditable = {};
    (ids || []).forEach(function (id) { apiEditable[id] = true; });
  }
  function setFieldFromApi(f, instanceId, value) {
    if (D.fieldType(instanceId) === 'CHOICES') {
      f.value = Array.isArray(value) ? value.map(String) : [];
      f.answered = true;
    } else {
      f.value = value == null ? '' : String(value);
      f.answered = value != null;
    }
  }
  function applyApiEntries(fields, list) {
    (list || []).forEach(function (entry) {
      if (!entry) return;
      if (entry.fieldId === D.SB_FIELD) {
        apiSb = entry.answerState === 'ANSWERED' && entry.value != null ? entry.value : null;
        return;
      }
      var instanceId = D.instanceId(entry.fieldId, entry.occurrenceKey);
      var f = fields[instanceId];
      if (!f) return;
      if (entry.answerState === 'ANSWERED' && entry.value != null) setFieldFromApi(f, instanceId, entry.value);
    });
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
    applyApiEntries(fields, detail.answers || []);
    applyApiEntries(fields, detail.scores || []);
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
    if (result.scores && result.scores.length) {
      result.scores.forEach(function (e) {
        if (e && e.fieldId === D.SB_FIELD) apiSb = e.answerState === 'ANSWERED' && e.value != null ? e.value : null;
      });
    }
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
        : (API.patientId ? '患者 ' + API.patientId : '');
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
  function anchorFor(id) {
    var p = D.parseInstance(id);
    if (p.fieldId === D.GLOBAL_FIELD) return 'cdr-global';
    if (p.fieldId === D.SB_FIELD) return 'cdr-sb';
    if (p.fieldId.indexOf('cdr.inf.') === 0) {
      var sec = sectionByField(p.fieldId);
      return sec ? ('cdr-inf-' + sec.key) : 'cdr-part-informant';
    }
    return 'cdr-item-' + p.fieldId.replace(/\./g, '-');
  }
  function showValidationIssues(missing) {
    state.invalid = missing.slice();
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = missing.length === 0;
    if (!missing.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + missing.length + ' 项未完成</strong><ul class="cdr-error-list">' +
      missing.map(function (id) {
        var p = D.parseInstance(id);
        var label = PATIENT && isSubjectInstance(id) ? ('受试者回答：' + D.fieldLabel(id)) : D.fieldLabel(id);
        return '<li><a href="#' + anchorFor(id) + '">' + escapeHtml(label) + '</a> <span class="code">' +
          escapeHtml(p.fieldId) + (p.occurrenceKey !== 'default' ? ' · ' + escapeHtml(p.occurrenceKey) : ' · occurrenceKey default') + '</span></li>';
      }).join('') +
      '</ul><p class="hint" style="color:inherit">' + (PATIENT
        ? '请补全知情者访谈记录（6 段，可由逐题作答自动汇总）与受试者访谈必填原始回答（20 项）；第 3 题按实际施测遍次记录原话（未施测可留空）。'
        : '未填与「无法完成」不适用（CDR 配置未开放 UNABLE_TO_COMPLETE）：必填项需逐项填写；六域评分与整体评分由医生人工判定，CDR-SB 由六域得分汇总。') + '</p>';
    box.focus({ preventScroll: true });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
    if (PATIENT) persistRawAnswers();
    render();
  }
  function submitForm() {
    if (!canSubmit()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    if (missing.length) {
      state.feedback = { type: 'error', text: '提交被拦截：还有 ' + missing.length + ' 项未完成，请先补全。' };
      showValidationIssues(missing);
      return;
    }
    state.invalid = [];
    state.dirty = false;
    if (PATIENT) {
      // 患者端提交：同步知情者访谈记录与受试者原始回答给医生评分端，不改写记录状态（对齐 STT 患者端约定）
      state.revision += 1;
      persistRawAnswers();
      state.feedback = {
        type: 'ok',
        text: '已提交（模拟）：知情者访谈记录 ' + sectionFilled(D.INFORMANT_FIELDS) + ' / 6 段 + 受试者访谈原始回答 ' + sectionFilled(D.SUBJECT_REQUIRED_FIELDS) + ' / ' + D.SUBJECT_REQUIRED_FIELDS.length + ' 项必填已同步给医生评分端。记录状态保持草稿，由医生在评分端判断受试者回答是否正确、根据知情者回答进行六域评分与整体评分后提交复核。'
      };
      state.lastResponse = 'POST /api/scale-records/rec-cdr-01/patient-interview\n\nREQUEST\n' +
        JSON.stringify({ informantRecords: sectionFilled(D.INFORMANT_FIELDS), subjectRawAnswers: sectionFilled(D.SUBJECT_REQUIRED_FIELDS) }, null, 2) +
        '\n\nRESPONSE 200\n' + JSON.stringify({ recordId: 'rec-cdr-01', status: 'DRAFT', revision: state.revision, sync: 'patient-interview' }, null, 2);
      state.returnLink = { url: PATIENT_PORTAL_URL, label: '返回患者端 · 我的评估' };
      persistDraft();
      writeShared({ fields: sharedFieldsSnapshot(), subjectRaw: state.rawAnswers, patientSubmitted: true, patientSubmittedAt: '2026-12-16 11:05' });
      render();
      return;
    }
    var resubmit = state.status === 'RETURNED';
    state.revision += 1;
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
    var sbText = sbDisplayText();
    state.feedback = {
      type: 'ok',
      text: (resubmit ? '已重新提交（模拟）：' : '已提交（模拟）：') + state.submissionId + '，状态 待复核，revision=' + state.revision +
        '。CDR-SB（六域得分之和）' + sbText + '，整体评分 ' + domainScoreText((fieldOf(D.GLOBAL_FIELD) || {}).value) + '；复核页可读取本次提交快照并进行通过或退回。'
    };
    state.lastResponse = 'POST /api/scale-records/rec-cdr-01/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-cdr-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
    state.returnLink = { url: WORKBENCH_URL, label: '返回医生工作台 · 量表记录' };
    persistDraft();
    writeShared({
      status: state.status, revision: state.revision, submissionId: state.submissionId,
      fields: sharedFieldsSnapshot(), subjectRaw: rawAnswers(), history: state.history,
      returnReason: '', returnReviewer: ''
    });
    render();
  }

  // ---------- 评分端：模拟无 ASSESS 权限写入（UC-03 / P1-03 / staff 可写 cdr.subj.*） ----------
  function bypassAssess() {
    var acc = account();
    var req = {
      expectedRevision: state.revision,
      changes: [{ fieldId: D.GLOBAL_FIELD, occurrenceKey: 'default', answerState: 'ANSWERED', value: '0.5' }]
    };
    state.lastResponse = 'PATCH /api/scale-records/' + (API ? API.recordId : D.SCALE.recordId) + '/answers\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
    state.feedback = {
      type: 'error',
      text: '写入被拒绝：当前账号（' + acc.label + '）缺少 ASSESS 权限，cdr.global 为 requiresAssess 字段，返回 403 FORBIDDEN；分值与修订号不变。'
    };
    render();
  }

  // ---------- 评分端：同步患者端作答 ----------
  function syncPatientSubject() {
    if (API) {
      loadApiRecord();
      return;
    }
    var shared = readShared();
    var merged = 0;
    if (shared && shared.fields) {
      D.INFORMANT_FIELDS.forEach(function (id) {
        if (shared.fields[id] && copyFieldFromShared(id, shared.fields[id])) merged += 1;
      });
    }
    var rawMap = rawAnswers();
    var rawCount = Object.keys(rawMap).length;
    if (!merged && !rawCount) {
      state.feedback = { type: 'info', text: '尚未收到患者端作答：请先在患者端（cdr-form-patient.html）填写并提交知情者访谈与受试者访谈。' };
      render();
      return;
    }
    state.dirty = state.dirty || merged > 0;
    state.feedback = { type: 'info', text: '已同步患者端作答：知情者访谈记录 ' + sectionFilled(D.INFORMANT_FIELDS) + ' / 6 段；受试者原始回答 ' + rawCount + ' 条（供逐题判定对照）。' };
    render();
  }

  // ---------- 交互 ----------
  function switchAccount(key) {
    if (PATIENT || state.account === key) return;
    if (state.account === 'zhang' && state.dirty) persistDraft();
    state = freshState(key);
    if (key === 'zhang' || key === 'staff_mmse') {
      var restored = restoreDraft();
      if (restored) state = restored;
      if (key === 'zhang') applySharedRecord();
    }
    render();
  }
  function resetDemo() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      if (PATIENT) localStorage.removeItem(RAW_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  function refreshDomainDom(fieldId) {
    var code = String((state.fields[fieldId] || {}).value || '').trim();
    if (fieldId === D.GLOBAL_FIELD) {
      var gs = app.querySelector('#cdr-global-score');
      if (gs) gs.textContent = domainScoreText(code);
      var gb = app.querySelector('#cdr-global-block');
      if (gb) gb.classList.toggle('is-filled', code !== '');
      return;
    }
    var block = app.querySelector('[data-domain-block="' + fieldId + '"]');
    if (!block) return;
    block.classList.toggle('is-filled', code !== '');
    var scoreEl = block.querySelector('.cdr-domain-score');
    if (scoreEl) scoreEl.textContent = domainScoreText(code);
    Array.prototype.forEach.call(block.querySelectorAll('.cdr-domain-desc-row'), function (row) {
      row.classList.toggle('is-selected', row.getAttribute('data-code') === code);
    });
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    // 患者端：知情者逐题选择（不依赖 canEdit 的字段清单，但需可编辑该访谈记录）
    if (el.dataset.infChoice) {
      var ifid = el.dataset.infChoice;
      if (!canEditField(ifid)) return;
      var ians = state.infAnswers[ifid] || (state.infAnswers[ifid] = {});
      var iansKey = ians[el.dataset.infKey] || (ians[el.dataset.infKey] = {});
      iansKey.choice = el.value;
      state.dirty = true;
      refreshInformantRecord(ifid);
      return;
    }
    if (el.dataset.infSc) {
      var sfid = el.dataset.infSc;
      if (!canEditField(sfid)) return;
      var sans = state.infAnswers[sfid] || (state.infAnswers[sfid] = {});
      if (!sans.selfcare) sans.selfcare = {};
      sans.selfcare[el.dataset.infRow] = el.value;
      state.dirty = true;
      refreshInformantRecord(sfid);
      return;
    }
    if (!canEdit()) return;
    if (el.dataset.setRadio) {
      var id = el.dataset.setRadio;
      if (API && !apiEditable[D.parseInstance(id).fieldId]) return;
      var f = state.fields[id];
      if (!f) return;
      f.value = el.value;
      f.answered = true;
      state.dirty = true;
      removeInvalid(id);
      if (D.DOMAIN_FIELDS.indexOf(id) >= 0 || id === D.GLOBAL_FIELD) refreshDomainDom(id);
      updateDerived();
      return;
    }
    if (el.dataset.choToggle) {
      var tid = el.dataset.choToggle;
      if (API && !apiEditable[D.parseInstance(tid).fieldId]) return;
      var tf = state.fields[tid];
      if (!tf) return;
      tf.answered = el.value === 'answered';
      state.dirty = true;
      removeInvalid(tid);
      render();
      return;
    }
    if (el.dataset.choCheck) {
      var cid = el.dataset.choCheck;
      if (API && !apiEditable[D.parseInstance(cid).fieldId]) return;
      var cf = state.fields[cid];
      if (!cf || !cf.answered) return;
      var arr = (cf.value || []).map(String);
      var code = el.value;
      var idx = arr.indexOf(code);
      if (el.checked) { if (idx < 0) arr.push(code); } else if (idx >= 0) arr.splice(idx, 1);
      arr.sort(function (a, b) { return Number(a) - Number(b); });
      cf.value = arr;
      state.dirty = true;
      removeInvalid(cid);
      updateDerived();
    }
  });

  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    // 患者端：知情者开放式问答 / 补充输入
    if (el.dataset.infText) {
      var ifid = el.dataset.infText;
      if (!canEditField(ifid)) return;
      var ians = state.infAnswers[ifid] || (state.infAnswers[ifid] = {});
      var iansKey = ians[el.dataset.infKey] || (ians[el.dataset.infKey] = {});
      iansKey.text = el.value;
      state.dirty = true;
      refreshInformantRecord(ifid);
      return;
    }
    if (el.dataset.infExtra) {
      var efid = el.dataset.infExtra;
      if (!canEditField(efid)) return;
      var eans = state.infAnswers[efid] || (state.infAnswers[efid] = {});
      var eansKey = eans[el.dataset.infKey] || (eans[el.dataset.infKey] = {});
      eansKey.extra = el.value;
      state.dirty = true;
      refreshInformantRecord(efid);
      return;
    }
    // 患者端：受试者原始回答（本地记录）
    if (el.dataset.raw) {
      if (!canEditRaw()) return;
      var rid = el.dataset.raw;
      state.rawAnswers[rid] = el.value;
      state.dirty = true;
      persistRawAnswers();
      removeInvalid(rid);
      updateDerived();
      return;
    }
    if (!canEdit()) return;
    if (el.dataset.text) {
      var tid = el.dataset.text;
      if (API && !apiEditable[D.parseInstance(tid).fieldId]) return;
      var tf = state.fields[tid];
      if (!tf) return;
      var max = (D.fieldDef(tid) || {}).maxLength || D.SCALE.maxTextLength;
      var v = el.value;
      if (v.length > max) { v = v.slice(0, max); el.value = v; }
      tf.value = v;
      tf.answered = v.trim() !== '';
      state.dirty = true;
      removeInvalid(tid);
      // 患者端知情者访谈记录被人工修改后，后续逐题作答不再覆盖（可点「按所选答案重新生成记录」恢复）
      if (PATIENT && sectionByField(tid)) state.manualRecords[tid] = true;
      var countEl = app.querySelector('#cdr-count-' + tid.replace(/[^a-z0-9-]/gi, '-'));
      if (countEl) {
        countEl.textContent = v.length + ' / ' + max;
        countEl.classList.toggle('is-over', v.length > max);
      }
      updateDerived();
    }
  });

  app.addEventListener('click', function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'continue-edit') { state.editing = true; state.feedback = null; render(); return; }
    if (action === 'bypass-assess') { bypassAssess(); return; }
    if (action === 'sync-patient-subject') { syncPatientSubject(); return; }
    if (action === 'regenerate-record') {
      var fid = btn.dataset.field;
      if (!canEditField(fid)) return;
      delete state.manualRecords[fid];
      refreshInformantRecord(fid, true);
      state.feedback = { type: 'info', text: '已按所选答案重新生成「' + D.fieldLabel(fid) + '」记录（仍可人工修改）。' };
      render();
    }
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'cdr-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
