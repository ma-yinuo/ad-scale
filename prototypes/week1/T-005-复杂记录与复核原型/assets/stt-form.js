/* STT（H6 形状连线测试）表单脚本（FE2）。
   两个版本共用本脚本与样式（外壳沿用 mmse-form.css，STT 补充样式见 stt-form.css）：
   - body[data-variant="patient"]：患者端，按顺序完成 STT-A／STT-B 的练习与正式测验共 4 个阶段：
     仿 MoCA 患者端执行连线的交互——不设「开始」按钮，直接在图板上点击数字连线，首次点击即自动开始计时
     （STT-A 按数字顺序；STT-B 按数字顺序且方形／圆形交替）；点错即时提示并计「错误提示」次数；
     可勾选「我无法完成本阶段」；只记录施测过程，不显示评分。
   - body[data-variant="scored"]：评分端（scored），10 个字段全部 requiresAssess：
     四阶段耗时（INTEGER 0–86400，秒）、STT-B 练习与正式测验提示次数（INTEGER 0–999）、四阶段施测观察（TEXT）；
     每个阶段直接显示患者端耗时（大号计时）与连线后的题图（患者连线叠加在题图上），留给医生评定记录；
     另有年龄分层节点对照、接口预览、暂存草稿与提交复核。
   字段、类型与规则版本取自 resources/scales/stt-v1.json（STT v1 / ad-course-stt-v1）；
   指导语、提示口径与节点取自 SRC-04 p4–5 H6；题图按 SRC-01 p17–20 原图位置还原为 SVG。
   URL 带 recordId 时（仅评分端）启用 T-012 统一接口（stt-api.js），否则为本地演示。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var D = window.STT;
  var PATIENT = document.body.dataset.variant === 'patient';
  var STORAGE_KEY = PATIENT ? D.KEYS.patientDraft : D.KEYS.scoredDraft;
  var SHARED_KEY = D.KEYS.shared;
  var TRACE_KEY = D.KEYS.patientTrace;
  var escapeHtml = D.escapeHtml, clone = D.clone, pad = D.pad;

  // 返回仓库中的前端原型界面（与 AVLT／VFT／MoCA 一致）：医生工作台 / 患者端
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

  // ---------- 统一接口（docs/week1/api.md）：仅评分端在 URL 带 recordId 时启用真实接口模式 ----------
  var API = (!PATIENT && window.STT_API && window.STT_API.enabled) ? window.STT_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {}, apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '当前登录账号', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '', apiScaleVersion = '', apiRuleVersion = '';

  // ---------- 状态与字段 ----------
  function freshState(accountKey) {
    return {
      account: accountKey, status: 'DRAFT', revision: 0, submissionId: null,
      fields: D.blankFields(), dirty: false, feedback: null, returnLink: null,
      lastResponse: '', history: [], returnReason: '', returnReviewer: '',
      editing: true, invalid: [], clickMsg: null, missingPhases: [], traceSubmitted: false
    };
  }

  // ---------- 患者端施测过程（四阶段连线：状态／用时／错误提示／路径） ----------
  function blankTrace() {
    var phases = {};
    D.PHASES.forEach(function (ph) { phases[ph.id] = { status: 'idle', elapsedMs: 0, errors: 0, path: [] }; });
    return { current: D.PHASES[0].id, phases: phases, submittedAt: '', savedAt: '2026-12-16 11:05' };
  }
  function applyTraceData(data) {
    if (!data || !data.phases) return;
    D.PHASES.forEach(function (ph) {
      var src = data.phases[ph.id];
      if (!src) return;
      var st = trace.phases[ph.id];
      // 刷新时进行中的阶段视为中止，回到未开始（已完成／无法完成的结果保留）
      var status = src.status === 'done' || src.status === 'unable' ? src.status : 'idle';
      st.status = status;
      st.elapsedMs = status === 'idle' ? 0 : (Number(src.elapsedMs) || 0);
      st.errors = status === 'idle' ? 0 : (Number(src.errors) || 0);
      st.path = status === 'done' && Array.isArray(src.path) ? src.path.slice() : [];
    });
    if (data.current && D.phaseById(data.current)) trace.current = data.current;
    trace.submittedAt = data.submittedAt || '';
  }
  function traceSnapshot() {
    var phases = {};
    D.PHASES.forEach(function (ph) {
      var st = trace.phases[ph.id];
      phases[ph.id] = { status: st.status === 'running' ? 'idle' : st.status, elapsedMs: st.elapsedMs || 0, errors: st.errors || 0, path: (st.path || []).slice() };
    });
    return { current: trace.current, phases: phases, submittedAt: trace.submittedAt || '', savedAt: '2026-12-16 11:05' };
  }
  function writePatientTrace() {
    if (!PATIENT) return;
    try { localStorage.setItem(TRACE_KEY, JSON.stringify(traceSnapshot())); } catch (e) { /* ignore */ }
  }
  function readPatientTrace() {
    try {
      var raw = localStorage.getItem(TRACE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function readPatientTracePhase(phaseId) {
    var t = readPatientTrace();
    if (!t || !t.phases || !t.phases[phaseId]) return null;
    var p = t.phases[phaseId];
    if (!p || (p.status !== 'done' && p.status !== 'unable')) return null;
    return p;
  }

  // ---------- 本地草稿与复核页共享状态 ----------
  function persistDraft() {
    if (API) return;
    try {
      var data = {
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        history: state.history || [],
        returnReason: state.returnReason || '', returnReviewer: state.returnReviewer || ''
      };
      if (PATIENT) { data.trace = traceSnapshot(); data.traceSubmitted = !!state.traceSubmitted; }
      else data.fields = state.fields;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) { /* 浏览器禁用本地存储时忽略 */ }
  }
  function restoreDraft() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data) return null;
      if (!PATIENT && !data.fields) return null;
      var draft = freshState(state.account);
      if (data.fields) {
        Object.keys(data.fields).forEach(function (id) {
          if (draft.fields[id]) {
            draft.fields[id].value = data.fields[id].value == null ? '' : data.fields[id].value;
            draft.fields[id].unable = !!data.fields[id].unable;
          }
        });
      }
      draft.status = data.status || 'DRAFT';
      draft.revision = data.revision || 0;
      draft.submissionId = data.submissionId || null;
      draft.history = data.history || [];
      draft.returnReason = data.returnReason || '';
      draft.returnReviewer = data.returnReviewer || '';
      draft.editing = draft.status !== 'RETURNED';
      if (PATIENT) {
        draft.traceSubmitted = !!data.traceSubmitted;
        if (data.trace) applyTraceData(data.trace);
      }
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
      var hasValue = !f.unable && fieldHasValue(id, f.value);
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
    if (!PATIENT && shared.fields) {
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
  var trace = blankTrace();
  if (!API) {
    var restored = restoreDraft();
    if (restored) state = restored;
    applySharedRecord();
  }

  // 患者端阶段秒表：首次点击图板上的数字（开始连接）即自动开始计时，连完最后一步数字时停止
  var runTimer = { phaseId: null, startedAt: 0, intervalId: null };
  function stopRunTimer() {
    if (runTimer.intervalId) { clearInterval(runTimer.intervalId); runTimer.intervalId = null; }
    runTimer.phaseId = null;
  }
  function phaseElapsed(phaseId) {
    if (runTimer.phaseId === phaseId) return Math.max(0, Date.now() - runTimer.startedAt);
    var st = trace.phases[phaseId];
    return st ? (st.elapsedMs || 0) : 0;
  }
  function interruptRunningPhase() {
    if (!runTimer.phaseId) return;
    var id = runTimer.phaseId;
    stopRunTimer();
    var st = trace.phases[id];
    if (st) { st.status = 'idle'; st.elapsedMs = 0; st.errors = 0; st.path = []; }
    state.clickMsg = null;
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
  // 患者端阶段是否允许施测（患者固定账号可作答；已提交给医生、待复核／已通过／已退回未点「继续修改」时锁定）
  function patientInputEditable() {
    if (!PATIENT) return false;
    if (!canEditStatus() || state.traceSubmitted) return false;
    return !!account().canAssess;
  }
  function canSubmit() {
    if (API) return canEditStatus() && apiAccount.actions.indexOf('SUBMIT') >= 0;
    if (PATIENT && state.traceSubmitted) return false;
    return canEdit() && account().canSubmit;
  }
  // 字段是否有值（与后端 MmseFields.Field.accepts / validText 口径一致）：
  // TEXT（施测观察）须去除首尾空白后非空（空字符串或纯空白视为未填 UNANSWERED，不发送 ANSWERED 空白文本）；
  // INTEGER 的 0（0 秒／0 次）是有效已答，与未填分开。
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
  function fieldHasValue(id, value) {
    if (value == null) return false;
    if (D.fieldType(id) === 'TEXT') return String(value).trim() !== '';
    return value !== '';
  }
  function isFilled(id) {
    var f = state.fields[id];
    return !!(f && (f.unable || fieldHasValue(id, f.value)));
  }
  function filledCount() { return D.ALL_FIELDS.filter(isFilled).length; }
  function removeInvalid(id) {
    var idx = state.invalid.indexOf(id);
    if (idx >= 0) state.invalid.splice(idx, 1);
    var el = app.querySelector('#' + cssId(fieldElementId(id)) + '-error');
    if (el) { el.hidden = true; el.textContent = ''; }
    var input = app.querySelector('#' + cssId(fieldElementId(id)));
    if (input) input.removeAttribute('aria-invalid');
  }
  function cssId(id) {
    try { return (window.CSS && CSS.escape) ? CSS.escape(id) : id; } catch (e) { return id; }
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
      ? ('STT v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : ('STT v' + D.SCALE.version + ' · 规则版本 ' + D.SCALE.ruleVersion);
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
      return '有效操作 READ / ASSESS / SUBMIT：评分端记录四阶段的耗时（秒）、STT-B 练习与正式测验提示次数、施测观察（10 个字段），暂存草稿并提交复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（缺少 ASSESS）：STT 10 个字段只读，editableFieldIds 为空；绕过前端写入返回 403 FORBIDDEN。';
    }
    return '未获 rec-stt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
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

  // ---------- 患者端：四阶段（A/B 练习与正式测验）+ 秒表 + 交互连线 ----------
  function patientMissingPhases() {
    return D.PHASES.filter(function (ph) {
      var st = trace.phases[ph.id];
      return !st || (st.status !== 'done' && st.status !== 'unable');
    }).map(function (ph) { return ph.id; });
  }
  function patientTraceText(phaseId) {
    var st = trace.phases[phaseId];
    if (!st) return '未开始';
    if (st.status === 'done') return D.formatElapsed(st.elapsedMs) + ' · 错误 ' + (st.errors || 0) + ' 次';
    if (st.status === 'unable') return '无法完成';
    if (st.status === 'running') return '计时中… ' + D.formatClock(phaseElapsed(phaseId));
    return '未开始';
  }
  function patientPhaseStripHtml() {
    var editable = patientInputEditable();
    var runningId = runTimer.phaseId;
    return '<div class="stt-phase-strip" role="group" aria-label="STT 四个阶段">' + D.PHASES.map(function (ph) {
      var st = trace.phases[ph.id];
      var cur = trace.current === ph.id;
      var cls = 'stt-phase-card' + (cur ? ' is-current' : '') + (st.status === 'done' ? ' is-done' : (st.status === 'unable' ? ' is-unable' : ''));
      var dis = (!editable || (runningId && runningId !== ph.id)) ? ' disabled' : '';
      return '<button type="button" class="' + cls + '" id="stt-phase-card-' + ph.id + '" data-action="select-phase" data-phase="' + ph.id + '"' +
        (cur ? ' aria-current="step"' : '') + dis + '>' +
        '<span class="stt-phase-step">' + ph.step + ' / 4 · ' + ph.part + '</span>' +
        '<span class="stt-phase-name">' + ph.kind + '</span>' +
        '<span class="stt-phase-state">' + escapeHtml(patientTraceText(ph.id)) + '</span></button>';
    }).join('') + '</div>';
  }
  function patientStatusText(phase, st) {
    if (st.status === 'running') {
      return '正在计时… 请按顺序点击数字' + (phase.rule === 'shape-alternate' ? '，并让两种图形梅花间竹地交替' : '') +
        '；点错会即时提示，请回到前一个正确的数字重新开始。';
    }
    if (st.status === 'done') {
      return '本阶段完成：用时 ' + D.formatElapsed(st.elapsedMs) + '，错误提示 ' + (st.errors || 0) + ' 次。最终用时、提示次数与施测观察由医生在评分端核对记录。';
    }
    if (st.status === 'unable') {
      return '已记为「无法完成本阶段」：由医生在评分端记录为无法完成（value 为 null）；取消勾选后可重新施测本阶段。';
    }
    return '请直接在图板上点击连线：首次点击数字即自动开始计时；' +
      (phase.rule === 'shape-alternate'
        ? 'STT-B 按数字顺序连接且两种图形要交替——正方形 1 → 圆形 2 → 正方形 3 → …（数字相同但图形不对也算做错）。'
        : 'STT-A 按数字 1 → 2 → 3 … 顺序连接，不必区分图形。') +
      '点错会即时提示，请回到前一个正确的数字继续。';
  }
  function patientTimerCardHtml(phase, st) {
    var editable = patientInputEditable();
    var running = st.status === 'running';
    var done = st.status === 'done';
    var unable = st.status === 'unable';
    var cls = 'stt-timer-card' + (running ? ' is-running' : (done ? ' is-done' : (unable ? ' is-unable' : '')));
    var display = st.status === 'idle' ? '00:00.0' : D.formatClock(phaseElapsed(phase.id));
    // 仿 MoCA 患者端执行连线：不设「开始」按钮，首次点击图板上的数字即自动开始计时；已完成／无法完成时可重新施测本阶段
    var btn = '';
    if (editable && (done || unable)) {
      btn = '<button type="button" class="button" data-action="restart-phase" data-phase="' + phase.id + '">重新施测本阶段</button>';
    } else if (!editable && !done && !unable) {
      btn = '<button type="button" class="button stt-start-btn" disabled>当前不可作答</button>';
    }
    return '<div class="' + cls + '" id="stt-timer-card">' +
      '<div class="stt-timer-top"><div class="stt-timer-display" id="stt-timer" role="timer" aria-live="off">' + display + '</div>' +
      '<span class="stt-badge ' + (done ? 'ok' : (unable ? 'unable' : (running ? 'empty' : 'empty'))) + '" id="stt-timer-state">' +
      (done ? '已完成' : (unable ? '无法完成' : (running ? '计时中' : '未开始 · 点击数字自动计时'))) + '</span></div>' +
      '<p class="hint" id="stt-timer-status">' + escapeHtml(patientStatusText(phase, st)) + '</p>' +
      '<div class="row stt-timer-actions">' + btn +
      '<label class="stt-unable"><input type="checkbox" data-phase-unable="' + phase.id + '"' + (unable ? ' checked' : '') + (editable ? '' : ' disabled') + '> 我无法完成本阶段（不会做）</label>' +
      '</div></div>';
  }
  function patientBoardCardHtml(phase, st) {
    var board = D.BOARDS[phase.board];
    var total = D.boardPath(phase.board).length;
    // 未开始或计时中且可作答时图板可直接点击（首次点击数字即自动开始计时）
    var interactive = (st.status === 'idle' || st.status === 'running') && patientInputEditable();
    var msg = state.clickMsg || { type: '', text: '' };
    var msgCls = 'stt-click-msg' + (msg.type === 'error' ? ' is-error' : (msg.type === 'ok' ? ' is-ok' : ''));
    var badgeCls = st.status === 'done' ? 'ok' : (st.status === 'unable' ? 'unable' : 'empty');
    return '<div class="stt-board-card" id="stt-board-card">' +
      '<div class="stt-board-head"><span class="stt-board-title">' + escapeHtml(phase.title) + ' 图板</span>' +
      '<span class="stt-trace-stats"><span class="stt-badge ' + badgeCls + '">' +
      (st.status === 'done' ? '已完成' : (st.status === 'unable' ? '无法完成' : (st.status === 'running' ? '计时中' : '点击数字开始'))) + '</span>' +
      '<span class="stt-hint">已连接 ' + (st.path || []).length + ' / ' + total + ' · 错误提示 ' + (st.errors || 0) + ' 次</span></span></div>' +
      '<div class="stt-board-wrap">' + D.boardSvg(phase.board, { interactive: interactive, path: st.path || [] }) + '</div>' +
      '<p class="' + msgCls + '" id="stt-click-msg" role="status">' + escapeHtml(msg.text || '') + '</p>' +
      '<p class="stt-hint">' + escapeHtml(board.summary) + ' · ' + escapeHtml(board.sourceRef) + '</p></div>';
  }
  function patientNextRowHtml(phase, st) {
    if (st.status !== 'done' && st.status !== 'unable') return '';
    var editable = patientInputEditable();
    var idx = 0;
    D.PHASES.forEach(function (ph, i) { if (ph.id === phase.id) idx = i; });
    var next = D.PHASES[idx + 1];
    if (next) {
      return '<div class="row">' +
        (editable ? '<button type="button" class="button primary" data-action="next-phase" data-phase="' + next.id + '">进入下一阶段：' + escapeHtml(next.part + ' ' + next.kind) + ' →</button>' : '') +
        '<span class="hint">需要修改本阶段可点「重新施测本阶段」。</span></div>';
    }
    return '<p class="hint">四个阶段已全部完成或记为无法完成，请核对后点击下方「' + (state.status === 'RETURNED' ? '重新提交' : '提交给医生') + '」。</p>';
  }
  function patientSectionHtml() {
    var phase = D.phaseById(trace.current) || D.PHASES[0];
    var st = trace.phases[phase.id];
    var editable = patientInputEditable();
    return '<section class="panel stack stt-section stt-patient-section' + (editable ? '' : ' is-submitted') + '" id="stt-phase-' + phase.id + '" aria-labelledby="stt-phase-title">' +
      '<div class="stt-section-head"><h2 id="stt-phase-title">' + escapeHtml(phase.title) + '</h2>' +
      '<span class="stt-range code">' + escapeHtml(phase.sourceRef) + ' · 由医生记录 ' + escapeHtml(phase.secondsField) +
      (phase.promptField ? '、' + escapeHtml(phase.promptField) : '') + '、' + escapeHtml(phase.observationField) + '</span></div>' +
      patientPhaseStripHtml() +
      '<div class="stt-instruction"><div class="row between"><p><b>指导语：</b>' + escapeHtml(D.INSTRUCTIONS[phase.id]) + '</p>' +
      '<button type="button" class="link" data-action="speak-instruction" data-phase="' + phase.id + '">朗读指导语</button></div>' +
      (phase.promptField ? '<p class="hint">' + escapeHtml(D.PROMPT_NOTE) + '</p>' : '') + '</div>' +
      patientTimerCardHtml(phase, st) +
      patientBoardCardHtml(phase, st) +
      patientNextRowHtml(phase, st) +
      '</section>';
  }
  function patientErrorsHtml() {
    if (!state.missingPhases || !state.missingPhases.length) {
      return '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>';
    }
    return '<div id="form-errors" class="notice error" role="alert" tabindex="-1"><strong>提交被拦截：还有 ' + state.missingPhases.length +
      ' 个阶段未完成</strong><ul class="stt-error-list">' + state.missingPhases.map(function (id) {
        var ph = D.phaseById(id);
        return '<li><a href="#stt-phase-card-' + id + '">' + escapeHtml(ph.part + ' ' + ph.kind) + '</a> <span class="code">需完成本阶段计时连线，或勾选「我无法完成本阶段」</span></li>';
      }).join('') + '</ul><p class="hint" style="color:inherit">未完成与「无法完成」分开记录：未完成不能自动记为错误或 0 分。</p></div>';
  }

  // ---------- 评分端（scored）：10 个评定者字段 ----------
  function fieldElementId(id) { return 'field-' + id.replace(/[^a-z0-9-]/gi, '-'); }
  function fieldError(id) {
    var f = state.fields[id];
    if (!f || f.unable) return '';
    var def = D.fieldDef(id);
    if (!def || def.type !== 'INTEGER') return '';
    if (f.value === '' || f.value == null) return '';
    if (!/^\d+$/.test(String(f.value))) return '请输入非负整数。';
    var n = Number(f.value);
    if (n < def.min || n > def.max) return '合法值为 ' + def.min + '–' + def.max + '（' + def.unit + '）。';
    return '';
  }
  function invalidFieldIds() {
    return D.ALL_FIELDS.filter(function (id) {
      var f = state.fields[id];
      return f && !f.unable && fieldError(id) !== '';
    });
  }
  function missingFields() {
    return D.ALL_FIELDS.filter(function (id) { return !isFilled(id); });
  }
  function fieldErrorHtml(id) {
    var msg = state.invalid.indexOf(id) >= 0 ? fieldError(id) : '';
    return '<p class="field-error" id="' + fieldElementId(id) + '-error"' + (msg ? '' : ' hidden') + '>' + escapeHtml(msg) + '</p>';
  }
  function secondsValue(fieldId) {
    var f = state.fields[fieldId];
    if (!f || f.unable || f.value === '' || f.value == null) return '';
    return Number(f.value);
  }
  function sideSecondsText(phase) {
    var f = state.fields[phase.secondsField];
    if (!f) return '—';
    if (f.unable) return '无法完成';
    if (f.value === '' || f.value == null) return '—';
    return f.value + ' 秒';
  }
  function sidePromptText(phase) {
    if (!phase.promptField) return '';
    var f = state.fields[phase.promptField];
    if (!f) return '—';
    if (f.unable) return '无法完成';
    if (f.value === '' || f.value == null) return '—';
    return f.value + ' 次';
  }
  function secondsHelperText(phase) {
    var group = D.nodeForAge(D.SCALE.patientAgeGroup);
    if (!phase.isTest) {
      return '练习与正式耗时独立保存（MAT-017）；节点仅比较 ' + phase.part + ' 正式耗时。';
    }
    var node = phase.nodeKind === 'b' ? group.b : group.a;
    var v = secondsValue(phase.secondsField);
    var stateText = v === '' ? '未记录' : (v >= node ? '已达节点（异常）' : '未达节点');
    return '节点（' + D.SCALE.patientAgeGroup + ' · ' + node + ' 秒）：' + stateText + '；异常值指大于等于节点。';
  }
  function promptHelperText(phase) {
    var t = readPatientTracePhase(phase.id);
    var extra = t && t.status === 'done' ? ' 患者端本次连线被系统提示错误 ' + (t.errors || 0) + ' 次（参考，不等同于提示次数）。' : '';
    return '无提示的 0 次与未施测分开（0–999）；约 10 秒仍未找到可指点，指点记为提示、不记错误（SRC-04 p5）。' + extra;
  }
  function nodeSummaryText(cmpA, cmpB) {
    return 'STT-A 正式：' + cmpA.text + '；STT-B 正式：' + cmpB.text + '。';
  }
  // 评分端「患者端施测结果」：直接显示患者端计时与连线情况（连线图见下方题图），评定记录留给医生
  function scoredPatientResultHtml(phase) {
    var t = readPatientTracePhase(phase.id);
    var total = D.boardPath(phase.board).length;
    var head = '<div class="row between"><span class="stt-answer-kind">患者端施测结果（供医生评定记录）</span>' +
      (t
        ? '<span class="stt-badge ' + (t.status === 'unable' ? 'unable' : 'ok') + '">' + (t.status === 'unable' ? '无法完成' : '已完成 · 连线见下方题图') + '</span>'
        : '<span class="stt-badge empty">尚未收到患者端连线</span>') + '</div>';
    if (!t) {
      return '<div class="stt-patient-result is-empty">' + head +
        '<p class="hint">患者端（stt-form-patient.html）在本阶段图板上点击数字即自动计时并连线；完成后这里会直接显示患者端耗时与连线后的题图，留给医生评定记录（未收到患者端数据时由评定者按纸面记录填写下方字段）。</p></div>';
    }
    if (t.status === 'unable') {
      return '<div class="stt-patient-result">' + head +
        '<p class="hint">患者端记录为「无法完成本阶段」（患者勾选）；请评定者按实际情况记录下方耗时、提示次数与施测观察。</p></div>';
    }
    return '<div class="stt-patient-result">' + head +
      '<div class="stt-patient-result-grid">' +
      '<div class="stt-result-stat is-primary"><span class="stt-result-label">患者端计时（耗时）</span>' +
      '<strong class="stt-result-value">' + D.formatElapsed(t.elapsedMs) + '</strong>' +
      '<span class="stt-result-sub">约 ' + D.elapsedSeconds(t.elapsedMs) + ' 秒；整数秒由医生评定后填入下方「耗时（秒）」</span></div>' +
      '<div class="stt-result-stat"><span class="stt-result-label">错误提示次数</span>' +
      '<strong class="stt-result-value">' + (t.errors || 0) + '<span> 次</span></strong>' +
      '<span class="stt-result-sub">患者在患者端点错时系统即时提示</span></div>' +
      '<div class="stt-result-stat"><span class="stt-result-label">已连接图形</span>' +
      '<strong class="stt-result-value">' + (t.path || []).length + '<span> / ' + total + '</span></strong>' +
      '<span class="stt-result-sub">连线路径已叠加显示在下方题图</span></div>' +
      '</div></div>';
  }
  function scoredBoardCardHtml(phase) {
    var board = D.BOARDS[phase.board];
    var t = readPatientTracePhase(phase.id);
    var path = t && t.status === 'done' ? (t.path || []) : [];
    var total = D.boardPath(phase.board).length;
    var traceNote = t
      ? (t.status === 'unable'
        ? '患者端记录：无法完成本阶段（未连线）。'
        : '患者端连线已叠加显示：已连接 ' + path.length + ' / ' + total + ' 处（用时与错误提示见上方「患者端施测结果」）；请医生对照题图评定并填写下方字段。')
      : '尚未收到患者端连线；可请患者先在患者端完成本阶段施测，或由评定者按纸面记录手工填写。';
    return '<div class="stt-board-card">' +
      '<div class="stt-board-head"><span class="stt-board-title">' + escapeHtml(board.title) + '</span>' +
      '<span class="stt-hint">' + escapeHtml(board.sourceRef) + ' · ' + escapeHtml(board.summary) + '</span></div>' +
      '<div class="stt-board-wrap">' + D.boardSvg(phase.board, { path: path }) + '</div>' +
      '<p class="stt-trace-note">' + escapeHtml(traceNote) + '</p></div>';
  }
  // 阶段控制项：是否施测（BOOLEAN，stt-v1 追加字段）；改为未施测时旧值保存后由服务端置 NOT_APPLICABLE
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
    return '<div class="stt-field-row stt-control-row" data-control-row="' + escapeHtml(controlId) + '">' +
      '<span class="stt-answer-kind">' + escapeHtml(def.label || controlId) + '</span>' +
      '<span class="stt-seg" role="radiogroup" aria-label="' + escapeHtml(def.label || controlId) + '">' +
      '<label><input type="radio" name="' + name + '" value="true" data-control-field="' + escapeHtml(controlId) + '"' + (on ? ' checked' : '') + dis + '> 已施测</label>' +
      '<label><input type="radio" name="' + name + '" value="false" data-control-field="' + escapeHtml(controlId) + '"' + (off ? ' checked' : '') + dis + '> 未施测</label>' +
      '</span></div>';
  }
  function secondsRowHtml(phase) {
    if (!fieldApplicable(phase.secondsField)) return '';
    var id = phase.secondsField;
    var f = state.fields[id];
    var editable = canEditField(id);
    var dis = (editable && !f.unable) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0 && fieldError(id) !== '';
    var elId = fieldElementId(id);
    return '<div class="stt-field-row' + (invalid ? ' is-invalid' : '') + '">' +
      '<label class="stt-num-label" for="' + elId + '">耗时（秒）' +
      '<input id="' + elId + '" type="number" min="' + D.DURATION_MIN + '" max="' + D.DURATION_MAX + '" step="1" inputmode="numeric" data-stt-seconds="' + phase.id + '" value="' + escapeHtml(f.value) + '"' +
      (invalid ? ' aria-invalid="true"' : '') + dis + '></label><span class="stt-helper">秒</span>' +
      '<label class="stt-unable"><input type="checkbox" data-unable-field="' + id + '"' + (f.unable ? ' checked' : '') + (editable ? '' : ' disabled') + '> 无法完成</label>' +
      '<span class="stt-helper" id="stt-' + phase.id + '-seconds-helper"></span>' +
      '</div>' + fieldErrorHtml(id);
  }
  function promptRowHtml(phase) {
    if (!phase.promptField) return '';
    if (!fieldApplicable(phase.promptField)) return '';
    var id = phase.promptField;
    var f = state.fields[id];
    var editable = canEditField(id);
    var dis = (editable && !f.unable) ? '' : ' disabled';
    var invalid = state.invalid.indexOf(id) >= 0 && fieldError(id) !== '';
    var elId = fieldElementId(id);
    return '<div class="stt-field-row' + (invalid ? ' is-invalid' : '') + '">' +
      '<label class="stt-num-label" for="' + elId + '">提示次数' +
      '<input id="' + elId + '" type="number" min="' + D.PROMPT_MIN + '" max="' + D.PROMPT_MAX + '" step="1" inputmode="numeric" data-stt-prompt="' + phase.id + '" value="' + escapeHtml(f.value) + '"' +
      (invalid ? ' aria-invalid="true"' : '') + dis + '></label><span class="stt-helper">次</span>' +
      '<label class="stt-unable"><input type="checkbox" data-unable-field="' + id + '"' + (f.unable ? ' checked' : '') + (editable ? '' : ' disabled') + '> 无法完成</label>' +
      '<span class="stt-helper" id="stt-' + phase.id + '-prompt-helper"></span>' +
      '</div>' + fieldErrorHtml(id);
  }
  function observationRowHtml(phase) {
    if (!fieldApplicable(phase.observationField)) return '';
    var id = phase.observationField;
    var f = state.fields[id];
    var editable = canEditField(id);
    var invalid = state.invalid.indexOf(id) >= 0 && fieldError(id) !== '';
    var elId = fieldElementId(id);
    return '<div class="stt-spoken">' +
      '<div class="stt-spoken-label"><span class="stt-answer-kind">施测观察（TEXT · 评定者原样记录，≤2000 字符；空白视为未填）</span>' +
      '<label class="stt-unable"><input type="checkbox" data-unable-field="' + id + '"' + (f.unable ? ' checked' : '') + (editable ? '' : ' disabled') + '> 无法完成</label></div>' +
      '<textarea id="' + elId + '" data-stt-observation="' + phase.id + '" maxlength="2000" placeholder="原样记录连线错误、纠正、未完成及纸面证据备注"' +
      (invalid ? ' aria-invalid="true"' : '') + ((editable && !f.unable) ? '' : ' disabled') + '>' + escapeHtml(f.value) + '</textarea>' +
      '</div>' + fieldErrorHtml(id);
  }
  function scoredPhaseHtml(phase) {
    return '<section class="question stt-phase" id="stt-phase-' + phase.id + '" aria-labelledby="stt-phase-' + phase.id + '-title">' +
      '<div class="stt-phase-head"><h3 id="stt-phase-' + phase.id + '-title"><span class="question-index">' + phase.step + '</span>' + escapeHtml(phase.title) + '</h3>' +
      '<span class="hint code">' + escapeHtml(phase.secondsField) + (phase.promptField ? ' · ' + escapeHtml(phase.promptField) : '') + ' · ' + escapeHtml(phase.observationField) + '</span></div>' +
      '<div class="stt-phase-body">' +
      controlToggleHtml(phase.administeredField) +
      '<div class="stt-instruction"><div class="row between"><p><b>指导语：</b>' + escapeHtml(D.INSTRUCTIONS[phase.id]) + '</p>' +
      '<button type="button" class="link" data-action="speak-instruction" data-phase="' + phase.id + '">朗读指导语</button></div>' +
      (phase.promptField ? '<p class="hint">' + escapeHtml(D.PROMPT_NOTE) + '</p>' : '') + '</div>' +
      scoredPatientResultHtml(phase) +
      scoredBoardCardHtml(phase) +
      secondsRowHtml(phase) +
      promptRowHtml(phase) +
      observationRowHtml(phase) +
      '</div></section>';
  }
  function patientTracePanelHtml() {
    if (PATIENT) return '';
    var t = readPatientTrace();
    var has = t && t.phases && D.PHASES.some(function (ph) {
      var p = t.phases[ph.id];
      return p && (p.status === 'done' || p.status === 'unable');
    });
    var head = '<div class="row between"><span class="stt-answer-kind">患者端施测记录（stt-form-patient.html 四阶段连线）</span>' +
      (has ? '<span class="stt-badge ok">患者端施测记录已同步</span>' : '<span class="stt-badge empty">尚未收到患者端施测记录</span>') +
      '<span class="row" style="gap:8px">' + (t && t.submittedAt ? '<span class="hint">提交 ' + escapeHtml(t.submittedAt) + '</span>' : '') +
      '<button type="button" class="link" data-action="sync-patient-trace">刷新</button></span></div>';
    if (!has) {
      return '<div class="stt-board-card" id="stt-patient-trace">' + head +
        '<p class="hint">患者端（stt-form-patient.html）完成阶段连线后，这里会列出各阶段患者端耗时、错误提示次数与已连接数；各阶段的耗时与连线后的题图直接显示在下方对应阶段，留给医生评定记录（最终字段以评定者记录为准）。</p></div>';
    }
    var rows = D.PHASES.map(function (ph) {
      var p = (t.phases && t.phases[ph.id]) || { status: 'idle' };
      var stateText = p.status === 'done' ? D.formatElapsed(p.elapsedMs) : (p.status === 'unable' ? '无法完成' : '未开始');
      var errText = p.status === 'done' ? (p.errors || 0) + ' 次' : '—';
      return '<div class="stt-trace-mini-row"><strong>' + escapeHtml(ph.part + ' ' + ph.kind) + '</strong>' +
        '<span class="stt-hint">患者端计时</span><span>' + escapeHtml(stateText) + '</span>' +
        '<span class="stt-hint">错误提示</span><span>' + escapeHtml(errText) + '</span>' +
        '<span class="stt-hint">已连 ' + ((p.path && p.path.length) || 0) + ' 处</span></div>';
    }).join('');
    return '<div class="stt-board-card" id="stt-patient-trace">' + head + '<div class="stt-trace-mini">' + rows + '</div>' +
      '<p class="hint">患者端只记录施测过程，不显示评分；各阶段「患者端计时」与连线后的题图直接显示在下方对应阶段，留给医生评定并填写耗时、提示次数与施测观察（stt.*.elapsed_seconds 需 ASSESS）。</p></div>';
  }
  function scoredSectionHtml() {
    return '<section class="panel stack stt-section" id="stt-section" aria-labelledby="stt-section-title">' +
      '<div class="stt-section-head"><h2 id="stt-section-title">H6 形状连线测试（STT）</h2>' +
      '<span class="stt-range code">STT v1 · 规则版本 ' + D.SCALE.ruleVersion + ' · 四阶段耗时 + STT-B 提示次数 + 施测观察（10 字段，不计分）</span></div>' +
      '<div class="stt-instruction"><p><b>施测说明（SRC-04 p4–5 H6）：</b>STT 是传统连线测验的变异版本：数字包含在正方形和圆形两种图形中；STT-A 按数字顺序连线（不必区分图形）；STT-B 按数字顺序连线时两种图形要梅花间竹地交替（正方形 1 → 圆形 2 → 正方形 3 …）。记录四个阶段的耗时（秒）；受试者连接错误应立即指出并让其从前面正确的图形重新开始；下一个数字约 10 秒仍找不到时指点位置记为提示（不计错误），STT-B 需记录提示次数。</p>' +
      '<p class="hint">字段 ' + D.ALL_FIELDS.map(escapeHtml).join('、') + ' 全部 requiresAssess、allowUnable，不计分；练习与正式耗时独立保存（MAT-017）。</p></div>' +
      patientTracePanelHtml() +
      D.PHASES.map(scoredPhaseHtml).join('') +
      '</section>';
  }

  // ---------- 表单与侧栏 ----------
  function formHtml() {
    if (PATIENT) {
      var editable = patientInputEditable();
      var submitLabel = state.status === 'RETURNED' ? '重新提交' : '提交给医生';
      var buttons = [
        editable ? '<button type="submit" class="button" name="intent" value="save">暂存</button>' : '',
        canSubmit() ? '<button type="submit" class="button primary" name="intent" value="submit">' + submitLabel + '</button>' : '',
        (editable && state.status === 'DRAFT') ? '<button type="button" class="button" data-action="reset-demo">清空重填</button>' : ''
      ].filter(Boolean).join('');
      return '<form id="stt-form" class="stack" novalidate>' +
        patientErrorsHtml() +
        patientSectionHtml() +
        '<section class="panel stack form-actions" aria-label="表单操作">' +
        '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
        '<div class="row">' + buttons + '</div></div>' +
        '<p class="hint" id="stt-form-hint"></p>' +
        '</section></form>';
    }
    var isReturned = state.status === 'RETURNED';
    var scoredSubmitLabel = isReturned ? '重新提交' : '提交复核';
    var scoreButtons = [
      canEdit() ? '<button type="submit" class="button" name="intent" value="save">' + (isReturned ? '保存' : '暂存草稿') + '</button>' : '',
      canSubmit() ? '<button type="submit" class="button primary" name="intent" value="submit">' + scoredSubmitLabel + '</button>' : '',
      (canEdit() && state.status === 'DRAFT' && !API) ? '<button type="button" class="button" data-action="reset-demo">重置表单</button>' : ''
    ].filter(Boolean).join('');
    var finalSubmit = canSubmit()
      ? '<section class="panel stt-final-submit" id="stt-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
        '<p class="hint" id="final-submit-hint"></p></div>' +
        '<button type="submit" class="button primary stt-final-submit-btn" name="intent" value="submit">' + scoredSubmitLabel + '</button></div></section>'
      : '<section class="panel stt-final-submit is-done" id="stt-final-submit"><div class="row between"><div><h2>量表总提交</h2>' +
        '<p class="hint">' + (state.status === 'PENDING_REVIEW'
          ? '已提交待复核，如需修改请由复核页退回。'
          : (state.status === 'RETURNED'
            ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
            : (state.status === 'APPROVED' ? '记录已通过复核，只读。' : '当前账号缺少 ASSESS/SUBMIT，量表字段只读。'))) + '</p></div>' +
        statusBadgeHtml() + '</div></section>';
    return '<form id="stt-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      scoredSectionHtml() + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + scoreButtons + '</div></div>' +
      '</section></form>';
  }

  function totalListHtml() {
    if (PATIENT) {
      return '<div class="mmse-total-card"><h3>四阶段施测进度</h3><div class="stt-total-list">' +
        D.PHASES.map(function (ph) {
          return '<div><span>' + ph.step + '. ' + ph.part + ' ' + ph.kind + '</span><strong id="stt-side-' + ph.id + '">' +
            escapeHtml(patientTraceText(ph.id)) + '</strong></div>';
        }).join('') + '</div>' +
        '<p class="hint">本页只记录施测过程，不显示评分；耗时、提示次数与施测观察由医生在评分端记录（stt.*.elapsed_seconds／prompt_count／observation）。</p></div>';
    }
    var rows = '';
    D.PHASES.forEach(function (ph) {
      rows += '<div><span>' + ph.step + '. ' + ph.part + ' ' + ph.kind + ' 耗时</span><strong id="stt-side-' + ph.id + '">' +
        escapeHtml(sideSecondsText(ph)) + '</strong></div>';
      if (ph.promptField) {
        rows += '<div><span>' + ph.part + ' ' + ph.kind + ' 提示次数</span><strong id="stt-side-' + ph.id + '-prompt">' +
          escapeHtml(sidePromptText(ph)) + '</strong></div>';
      }
    });
    var cmpA = D.compareNode('a', secondsValue('stt.a.test.elapsed_seconds'));
    var cmpB = D.compareNode('b', secondsValue('stt.b.test.elapsed_seconds'));
    return '<div class="mmse-total-card"><h3>耗时与提示次数（不计分）</h3><div class="stt-total-list">' + rows + '</div>' +
      '<p class="hint" id="stt-node-summary">' + escapeHtml(nodeSummaryText(cmpA, cmpB)) + '</p>' +
      '<p class="hint mmse-cutoff-hint">节点（' + D.SCALE.patientAgeGroup + '，异常值 ≥ 节点）：STT-A 100 秒 · STT-B 240 秒；仅比较相应 A／B 正式耗时。</p></div>';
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
      '<div class="table-wrap"><table class="stt-history-table"><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>';
  }
  function asideHtml() {
    var links = '';
    if (!PATIENT) {
      links = '<nav class="section-links" aria-label="表单章节">' +
        '<a href="#stt-patient-trace">患者端施测记录</a>' +
        D.PHASES.map(function (ph) {
          return '<a href="#stt-phase-' + ph.id + '">' + ph.step + '. ' + ph.part + ' ' + ph.kind + ' <span id="stt-' + ph.id + '-link-count" class="code"></span></a>';
        }).join('') + '</nav>';
    }
    var preview = PATIENT ? '' :
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '');
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + (PATIENT ? D.PHASES.length : D.ALL_FIELDS.length) +
      '" aria-valuenow="0" aria-label="STT 填写进度"><span class="progress-fill"></span></div>' +
      totalListHtml() +
      links + preview + historyInlineHtml() +
      '</aside>';
  }

  // ---------- 渲染 ----------
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 STT 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 STT 记录…</p>';
      return;
    }
    var acc = account();
    var backHref = new URLSearchParams(window.location.search).get('recordId')
      ? (PATIENT ? '/patients' : '/scales')
      : (PATIENT ? PATIENT_PORTAL_URL : WORKBENCH_URL);
    var backLabel = PATIENT ? '返回我的评估' : '返回医生工作台';
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>' + backLabel + '</a>' +
      (!PATIENT && !API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-stt-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-stt-01 与 PATCH /api/scale-records/rec-stt-01/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('形状连线测试（STT）', PATIENT
      ? 'STT · 形状连线测验（H6）· 依次完成 STT-A／STT-B 的练习与正式测验共 4 个阶段'
      : 'STT · 四阶段耗时（秒）+ STT-B 提示次数 + 施测观察（10 字段，不计分）', statusBadgeHtml());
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
          ? (PATIENT
            ? '按退回原因重新施测修改后点「暂存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。'
            : '按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。')
          : '请核对退回原因后点击「继续修改」。') + '</p></div>' +
        (state.editing ? '' : '<button type="button" class="button primary" data-action="continue-edit">继续修改</button>') +
        '</div>' +
        '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p></section>';
    }
    if (state.status === 'APPROVED') {
      html += '<p class="notice ok" id="approved-notice">记录已通过复核，当前为只读状态，不能修改或重新提交。</p>';
    }
    if (PATIENT && state.traceSubmitted && state.status === 'DRAFT') {
      html += '<p class="notice ok" id="trace-submitted-notice">已提交给医生：四阶段施测记录已同步到评分端，等待医生记录用时、提示次数与施测观察并提交复核。如需重新施测，请在记录被退回后点击「继续修改」。</p>';
    }
    if (PATIENT && state.status === 'DRAFT') {
      html += '<section class="panel stack"><p class="stt-patient-tip">本测验共 4 个阶段：STT-A 练习题 → STT-A 测验题 → STT-B 练习题 → STT-B 测验题。请直接在图板上按正确顺序点击数字：<b>首次点击数字即自动开始计时</b>（STT-A 只需按数字 1 → 2 → 3 … 顺序连接；STT-B 按数字顺序连接且两种图形要交替：正方形 → 圆形 → 正方形……）。点错会即时提示，请回到前一个正确的数字继续。连完本阶段后点「进入下一阶段」；若无法完成，请勾选「我无法完成本阶段」。本页只记录您的作答过程，不显示评分——用时、提示次数与施测观察由医生在评分端记录。</p></section>';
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
      var missingP = patientMissingPhases().length;
      if (missingP > 0) {
        return '还有 ' + missingP + ' 个阶段未完成：请按顺序完成计时连线（或勾选「我无法完成本阶段」）后才能' + (resubmit ? '重新提交' : '提交给医生') + '。';
      }
      return '四个阶段已完成，确认无误后点击「' + (resubmit ? '重新提交' : '提交给医生') + '」；用时、提示次数与施测观察由医生在评分端记录。';
    }
    var missing = D.ALL_FIELDS.length - filledCount();
    if (missing > 0) {
      return '还有 ' + missing + ' 项未完成（四阶段耗时、STT-B 提示次数与施测观察），整份填完后才能' + (resubmit ? '重新提交' : '提交复核') + '。';
    }
    return '10 个字段已填写，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
  }
  function updatePatientTimerDom() {
    if (!PATIENT || !runTimer.phaseId) return;
    var clock = app.querySelector('#stt-timer');
    if (clock) clock.textContent = D.formatClock(phaseElapsed(runTimer.phaseId));
  }
  function updateDerived() {
    if (!account().visible) return;
    if (PATIENT) {
      var donePhases = D.PHASES.filter(function (ph) { var st = trace.phases[ph.id]; return st && (st.status === 'done' || st.status === 'unable'); }).length;
      var totalErrors = D.PHASES.reduce(function (sum, ph) { var st = trace.phases[ph.id]; return sum + (st && st.status === 'done' ? (st.errors || 0) : 0); }, 0);
      setText('#score-percent', Math.round(donePhases * 100 / D.PHASES.length) + '%');
      setText('#score-count', '已完成 ' + donePhases + ' / 4 个阶段 · 错误提示 ' + totalErrors + ' 次');
      D.PHASES.forEach(function (ph) { setText('#stt-side-' + ph.id, patientTraceText(ph.id)); });
      var barP = app.querySelector('#score-progress');
      if (barP) {
        barP.setAttribute('aria-valuenow', String(donePhases));
        barP.style.setProperty('--portion', String(donePhases / D.PHASES.length));
      }
      var phint = app.querySelector('#stt-form-hint');
      if (phint) phint.textContent = finalHintText();
      updatePatientTimerDom();
      setCaption();
      return;
    }
    var required = D.ALL_FIELDS;
    var done = filledCount();
    setText('#score-percent', Math.round(done * 100 / required.length) + '%');
    setText('#score-count', '已填写 ' + done + ' / ' + required.length + ' 项 · 四阶段耗时、STT-B 提示次数与施测观察');
    D.PHASES.forEach(function (ph) {
      var secText = sideSecondsText(ph);
      setText('#stt-side-' + ph.id, secText);
      setText('#stt-' + ph.id + '-link-count', secText);
      if (ph.promptField) setText('#stt-side-' + ph.id + '-prompt', sidePromptText(ph));
      var sh = app.querySelector('#stt-' + ph.id + '-seconds-helper');
      if (sh) sh.textContent = secondsHelperText(ph);
      var ph2 = app.querySelector('#stt-' + ph.id + '-prompt-helper');
      if (ph2) ph2.textContent = promptHelperText(ph);
    });
    var cmpA = D.compareNode('a', secondsValue('stt.a.test.elapsed_seconds'));
    var cmpB = D.compareNode('b', secondsValue('stt.b.test.elapsed_seconds'));
    setText('#stt-node-summary', nodeSummaryText(cmpA, cmpB));
    var hint = app.querySelector('#final-submit-hint');
    if (hint) hint.textContent = finalHintText();
    var pre = app.querySelector('#payload-preview');
    if (pre) pre.textContent = JSON.stringify(API ? apiPreviewPayload() : localPayload(), null, 2);
    var bar = app.querySelector('#score-progress');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(done));
      bar.style.setProperty('--portion', String(done / required.length));
    }
    setCaption();
  }
  function setCaption() {
    var caption = app.querySelector('#save-caption');
    if (!caption) return;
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

  // ---------- 统一接口载荷（仅评分端） ----------
  // 字段实例键：优先取 GET /configuration 的 fields[].occurrenceKey（STT 全部字段当前均为 default）
  var apiOccurrence = {};
  function occurrenceFor(id) {
    return (API && apiOccurrence[id]) ? apiOccurrence[id] : 'default';
  }
  function displayToApi(id, value) {
    if (D.fieldType(id) === 'BOOLEAN') return value === true || value === 'true';
    if (D.fieldType(id) === 'INTEGER') return Number(value);
    return String(value == null ? '' : value);
  }
  // 按后端 MmseFields.Field.accepts 归一化：
  // ANSWERED 须为合法值（INTEGER 为配置范围内整数；TEXT 去首尾空白、非空、≤2000 字符）；
  // 无法完成 → UNABLE_TO_COMPLETE／value null；未填或空白文本 → UNANSWERED／value null。
  function entryFor(id, f) {
    if (!f) return null;
    var occ = occurrenceFor(id);
    if (f.unable) return { fieldId: id, occurrenceKey: occ, answerState: 'UNABLE_TO_COMPLETE', value: null };
    // T-028 控制项（BOOLEAN）：已施测/未施测以 ANSWERED 布尔提交
    if (D.fieldType(id) === 'BOOLEAN') {
      if (f.value === true || f.value === 'true') return { fieldId: id, occurrenceKey: occ, answerState: 'ANSWERED', value: true };
      if (f.value === false || f.value === 'false') return { fieldId: id, occurrenceKey: occ, answerState: 'ANSWERED', value: false };
      return { fieldId: id, occurrenceKey: occ, answerState: 'UNANSWERED', value: null };
    }
    if (f.value !== '' && f.value != null) {
      var v = displayToApi(id, f.value);
      if (D.fieldType(id) === 'TEXT') {
        v = String(v).trim().slice(0, 2000);
        if (v === '') return { fieldId: id, occurrenceKey: occ, answerState: 'UNANSWERED', value: null };
      }
      return { fieldId: id, occurrenceKey: occ, answerState: 'ANSWERED', value: v };
    }
    return { fieldId: id, occurrenceKey: occ, answerState: 'UNANSWERED', value: null };
  }
  function apiEntriesEqual(a, b) { return JSON.stringify(a || null) === JSON.stringify(b || null); }
  function buildApiChanges() {
    var changes = [];
    Object.keys(state.fields).forEach(function (id) {
      if (!apiEditable[id]) return;
      // T-028 显示条件：未施测阶段的条件字段不发送（服务端 applyConditions 把旧值降为 NOT_APPLICABLE）
      if (!fieldApplicable(id)) return;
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
    var fields = D.blankFields();
    (detail.answers || []).concat(detail.scores || []).forEach(function (entry) {
      if (!entry || !fields[entry.fieldId]) return;
      var f = fields[entry.fieldId];
      if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; }
      else if (entry.answerState === 'ANSWERED' && entry.value != null) {
        f.value = typeof entry.value === 'boolean' ? entry.value : String(entry.value);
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
      // 保存后重新读取详情：同步服务端 applyConditions 产生的 NOT_APPLICABLE 旧值与最新 editableFieldIds
      return loadApiRecord();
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
      state.returnLink = { url: '/scales', label: '返回量表记录' };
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
      var config = results[3];
      // 字段实例键取 GET /configuration 的 fields[].occurrenceKey（STT 全部字段当前均为 default；写 changes 时使用）
      if (config && Array.isArray(config.fields)) {
        config.fields.forEach(function (fc) {
          if (fc && fc.fieldId && fc.occurrenceKey && !apiOccurrence[fc.fieldId]) apiOccurrence[fc.fieldId] = fc.occurrenceKey;
        });
      }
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
  function showValidationIssues(missing, invalid) {
    missing = missing || [];
    invalid = invalid || [];
    state.invalid = missing.concat(invalid);
    render();
    var box = app.querySelector('#form-errors');
    if (!box) return;
    box.hidden = false;
    box.innerHTML = '<strong>提交被拦截：' + (missing.length
      ? '还有 ' + missing.length + ' 项未完成' + (invalid.length ? '，另有 ' + invalid.length + ' 项数值不合法' : '')
      : '有 ' + invalid.length + ' 项数值不合法') + '</strong><ul class="stt-error-list">' +
      missing.concat(invalid).map(function (id) {
        var reason = missing.indexOf(id) >= 0 ? '' : fieldError(id);
        return '<li><a href="#' + fieldElementId(id) + '">' + escapeHtml(D.fieldLabel(id)) + '</a> <span class="code">' + escapeHtml(id) + ' · occurrenceKey default</span>' +
          (reason ? ' <span class="field-error">' + escapeHtml(reason) + '</span>' : '') + '</li>';
      }).join('') +
      '</ul><p class="hint" style="color:inherit">未填与「无法完成」分开记录；未填不能自动记为错误或 0 分。STT 不计分，耗时达到或超过节点仅作异常提示。</p>';
    try { box.focus({ preventScroll: true }); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ }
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
    if (PATIENT) {
      if (!patientInputEditable()) return;
      interruptRunningPhase();
      state.revision += 1;
      state.dirty = false;
      state.invalid = [];
      state.missingPhases = [];
      state.feedback = { type: 'info', text: '施测进度已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
      state.lastResponse = '';
      persistDraft();
      writePatientTrace();
      render();
      return;
    }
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
    if (PATIENT) {
      if (!canSubmit()) return;
      interruptRunningPhase();
      var missingPhases = patientMissingPhases();
      if (missingPhases.length) {
        state.missingPhases = missingPhases;
        state.feedback = { type: 'error', text: '提交被拦截：还有 ' + missingPhases.length + ' 个阶段未完成，请先完成计时连线或勾选「我无法完成本阶段」。' };
        render();
        var box = app.querySelector('#form-errors');
        if (box) { try { box.focus({ preventScroll: true }); box.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { /* ignore */ } }
        return;
      }
      state.missingPhases = [];
      state.invalid = [];
      var resubmitP = state.status === 'RETURNED';
      state.dirty = false;
      // 患者端只提交「施测过程」（四阶段连线、错误提示与用时）：STT 的 10 个字段均为评定者字段（requiresAssess），
      // 由医生在评分端核对记录后再提交复核；因此患者提交不改写共享记录状态（已退回的记录在患者重新施测后保持已退回，待医生继续修改／重新提交）。
      state.traceSubmitted = true;
      trace.submittedAt = '2026-12-16 11:05';
      if (resubmitP) state.editing = false;
      state.feedback = {
        type: 'ok',
        text: (resubmitP ? '已重新施测并重新提交给医生（模拟）：' : '已提交给医生（模拟）：') +
          '四阶段施测记录已同步到评分端；用时、提示次数与施测观察由医生在评分端核对记录并提交复核（本页不显示评分）。'
      };
      state.lastResponse = 'POST /api/scale-records/rec-stt-01/submissions\n\nREQUEST\n' +
        JSON.stringify({ expectedRevision: state.revision }, null, 2) +
        '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-stt-01', traceSubmitted: true, submittedAt: trace.submittedAt, note: '患者端施测过程同步（非记录提交）' }, null, 2);
      state.returnLink = { url: PATIENT_PORTAL_URL, label: '返回患者端 · 我的评估' };
      persistDraft();
      writePatientTrace();
      writeShared({ patientTraceSubmitted: true, patientTraceAt: trace.submittedAt });
      render();
      return;
    }
    if (!canSubmit()) return;
    if (API) { apiSubmit(); return; }
    var missing = missingFields();
    var invalid = invalidFieldIds();
    if (missing.length || invalid.length) {
      state.feedback = { type: 'error', text: '提交被拦截：' + (missing.length ? '还有 ' + missing.length + ' 项未完成' : '') + (missing.length && invalid.length ? '，' : '') + (invalid.length ? '有 ' + invalid.length + ' 项数值不合法' : '') + '，请先补全（未填不能自动记为 0 分或错误）。' };
      showValidationIssues(missing, invalid);
      return;
    }
    state.invalid = [];
    var resubmit = state.status === 'RETURNED';
    state.revision += 1;
    state.dirty = false;
    var nextSeq = (state.history || []).length + 1;
    state.submissionId = 'sub-' + pad(nextSeq);
    state.status = 'PENDING_REVIEW';
    var hist = resubmit ? (state.history || []).slice() : [];
    hist.push({ submissionId: state.submissionId, revision: state.revision, status: 'PENDING_REVIEW', reason: '', reviewedBy: '' });
    state.history = hist;
    state.returnReason = '';
    state.returnReviewer = '';
    state.feedback = {
      type: 'ok',
      text: (resubmit ? '已重新提交（模拟）：' : '已提交（模拟）：') + state.submissionId + '，状态 待复核，revision=' + state.revision + '。复核页可读取本次提交的快照并进行通过或退回。'
    };
    state.lastResponse = 'POST /api/scale-records/rec-stt-01/submissions\n\nREQUEST\n' +
      JSON.stringify({ expectedRevision: state.revision - 1 }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-stt-01', submissionId: state.submissionId, status: state.status, revision: state.revision }, null, 2);
    state.returnLink = { url: WORKBENCH_URL, label: '返回医生工作台 · 量表记录' };
    persistDraft();
    writeShared({
      status: state.status, revision: state.revision, submissionId: state.submissionId,
      fields: sharedFieldsSnapshot(), history: state.history,
      returnReason: '', returnReviewer: ''
    });
    render();
  }

  // ---------- 患者端施测逻辑：首次点击自动计时／点选／下一阶段 ----------
  function tickPatientTimer() {
    if (!PATIENT || !runTimer.phaseId) return;
    updatePatientTimerDom();
  }
  // 重新施测本阶段：清空本阶段连线、错误提示与用时，回到「点击数字自动计时」的初始状态
  function restartPhase(phaseId) {
    if (!PATIENT || !patientInputEditable()) return;
    var ph = D.phaseById(phaseId);
    if (!ph) return;
    var st = trace.phases[phaseId];
    if (!st) return;
    if (runTimer.phaseId === phaseId) stopRunTimer();
    trace.current = phaseId;
    st.status = 'idle';
    st.elapsedMs = 0;
    st.errors = 0;
    st.path = [];
    state.clickMsg = null;
    state.invalid = [];
    state.missingPhases = [];
    state.feedback = null;
    state.dirty = true;
    persistDraft();
    writePatientTrace();
    render();
  }
  function finishPhase(phaseId) {
    var st = trace.phases[phaseId];
    var ph = D.phaseById(phaseId);
    if (!st || !ph) return;
    var elapsed = Math.max(0, Date.now() - runTimer.startedAt);
    stopRunTimer();
    st.status = 'done';
    st.elapsedMs = elapsed;
    state.clickMsg = null;
    state.dirty = true;
    state.missingPhases = [];
    var idx = 0;
    D.PHASES.forEach(function (p, i) { if (p.id === phaseId) idx = i; });
    var next = D.PHASES[idx + 1];
    state.feedback = {
      type: 'info',
      text: '本阶段完成：用时 ' + D.formatElapsed(elapsed) + '，错误提示 ' + (st.errors || 0) + ' 次。' +
        (next ? '请点击「进入下一阶段：' + next.part + ' ' + next.kind + '」。' : '四个阶段已全部完成，请核对后点击下方「提交给医生」。')
    };
    persistDraft();
    writePatientTrace();
    render();
  }
  function setPhaseUnable(phaseId, checked) {
    if (!PATIENT || !patientInputEditable()) return;
    var st = trace.phases[phaseId];
    if (!st) return;
    if (runTimer.phaseId === phaseId) stopRunTimer();
    st.status = checked ? 'unable' : 'idle';
    st.elapsedMs = 0;
    st.errors = 0;
    st.path = [];
    state.clickMsg = null;
    state.dirty = true;
    state.missingPhases = [];
    state.feedback = checked
      ? { type: 'info', text: '已记为「无法完成本阶段」；由医生在评分端记录为无法完成（value 为 null，不计 0 分）。' }
      : { type: 'info', text: '已取消「无法完成本阶段」，可重新开始本阶段施测。' };
    persistDraft();
    writePatientTrace();
    render();
  }
  function selectPhase(phaseId) {
    if (!PATIENT || !patientInputEditable() || runTimer.phaseId) return;
    if (!D.phaseById(phaseId) || trace.current === phaseId) return;
    trace.current = phaseId;
    state.clickMsg = null;
    state.missingPhases = [];
    state.feedback = null;
    render();
  }
  function shapeNodeLabel(node) { return D.shapeName(node.shape) + ' ' + node.no; }
  function boardNodeClick(nodeEl) {
    if (!PATIENT || !patientInputEditable()) return;
    var boardKey = nodeEl.getAttribute('data-stt-board');
    var nodeId = nodeEl.getAttribute('data-stt-node');
    var phaseId = trace.current;
    var ph = D.phaseById(phaseId);
    if (!ph || ph.board !== boardKey) return;
    var st = trace.phases[phaseId];
    if (!st || st.status === 'unable') return;
    // 仿 MoCA 患者端执行连线：在「未开始」状态点击图板上的数字即自动开始计时（无需单独点「开始」按钮）
    if (st.status === 'idle') {
      if (runTimer.phaseId && runTimer.phaseId !== phaseId) return;
      st.status = 'running';
      st.elapsedMs = 0;
      st.errors = 0;
      st.path = [];
      state.clickMsg = null;
      state.invalid = [];
      state.missingPhases = [];
      state.feedback = null;
      runTimer.phaseId = phaseId;
      runTimer.startedAt = Date.now();
      if (runTimer.intervalId) clearInterval(runTimer.intervalId);
      runTimer.intervalId = setInterval(tickPatientTimer, 100);
      state.dirty = true;
    }
    if (st.status !== 'running') return;
    var seq = D.boardPath(boardKey);
    var nextId = seq[st.path.length];
    if (!nextId) return;
    if (nodeId === nextId) {
      st.path.push(nodeId);
      if (st.path.length === seq.length) { finishPhase(phaseId); return; }
      var clicked = D.findNode(boardKey, nodeId);
      state.clickMsg = { type: 'ok', text: '正确：已连到 ' + shapeNodeLabel(clicked) + '。（已连 ' + st.path.length + ' / ' + seq.length + '）' };
    } else {
      st.errors = (st.errors || 0) + 1;
      var wrong = D.findNode(boardKey, nodeId);
      var expected = D.findNode(boardKey, nextId);
      var msg;
      if (wrong && expected && wrong.no === expected.no) {
        msg = '做错了：' + expected.no + ' 的图形不对——' + (ph.rule === 'shape-alternate' ? 'STT-B 两种图形要梅花间竹地交替，下一个应为 ' : '下一个应为 ') + shapeNodeLabel(expected) + '。';
      } else {
        msg = '做错了：不是顺序中的下一个' + (ph.rule === 'shape-alternate' ? '图形（须按数字顺序且两种图形交替）' : '数字') + '。';
      }
      msg += '请退回来，从前一个正确的数字再开始（错误提示 ' + st.errors + ' 次）。';
      state.clickMsg = { type: 'error', text: msg };
    }
    state.dirty = true;
    state.missingPhases = [];
    render();
  }

  // ---------- 评分端：直接显示患者端耗时与连线后的题图（评定记录留给医生） ----------

  // ---------- 交互 ----------
  function speakInstruction(phaseId) {
    var ph = D.phaseById(phaseId) || D.phaseById(trace.current) || D.PHASES[0];
    var res = D.SPEECH.tts('形状连线测试。' + ph.part + ph.kind + '。指导语：' + D.INSTRUCTIONS[ph.id]);
    state.feedback = {
      type: 'info',
      text: res.ok ? '正在朗读 ' + ph.part + ph.kind + ' 指导语（浏览器 TTS，接口预留；原文字保留在题面）。' : '当前环境不支持语音播报（TTS 接口预留）；指导语原文字保留。'
    };
    render();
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
    if (PATIENT) {
      stopRunTimer();
      try { localStorage.removeItem(TRACE_KEY); } catch (e) { /* ignore */ }
      trace = blankTrace();
    }
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(SHARED_KEY);
      if (!PATIENT) localStorage.removeItem(TRACE_KEY);
    } catch (e) { /* ignore */ }
    state = freshState(PATIENT ? 'patient' : 'zhang');
    render();
  }

  app.addEventListener('change', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (el.id === 'demo-account') { switchAccount(el.value); return; }
    if (el.dataset.controlField) {
      // T-028 显示条件控制项：是否施测该阶段
      var cid = el.dataset.controlField;
      if (!canEditField(cid)) return;
      var cf = state.fields[cid];
      if (!cf) return;
      cf.value = el.value === 'true';
      cf.unable = false;
      if (cf.value === false && D.controlledBy) {
        D.controlledBy(cid).forEach(function (dep) {
          var df = state.fields[dep];
          if (df) { df.value = ''; df.unable = false; }
        });
      }
      state.dirty = true;
      removeInvalid(cid);
      render();
      return;
    }
    if (el.dataset.phaseUnable) {
      if (!PATIENT) return;
      setPhaseUnable(el.dataset.phaseUnable, el.checked);
      return;
    }
    if (el.dataset.unableField) {
      var id = el.dataset.unableField;
      if (!canEditField(id)) return;
      var f = state.fields[id];
      if (!f) return;
      f.unable = el.checked;
      if (el.checked) f.value = '';
      state.dirty = true;
      removeInvalid(id);
      render();
    }
  });

  app.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.dataset) return;
    if (!PATIENT && el.dataset.sttSeconds) {
      var phS = D.phaseById(el.dataset.sttSeconds);
      if (!phS) return;
      var idS = phS.secondsField;
      if (!canEditField(idS) || state.fields[idS].unable) return;
      var vS = el.value.trim();
      if (vS !== '' && !/^\d+$/.test(vS)) return;
      if (vS !== '' && Number(vS) > D.DURATION_MAX) { vS = String(D.DURATION_MAX); el.value = vS; }
      state.fields[idS].value = vS;
      state.dirty = true;
      removeInvalid(idS);
      updateDerived();
      return;
    }
    if (!PATIENT && el.dataset.sttPrompt) {
      var phP = D.phaseById(el.dataset.sttPrompt);
      if (!phP || !phP.promptField) return;
      var idP = phP.promptField;
      if (!canEditField(idP) || state.fields[idP].unable) return;
      var vP = el.value.trim();
      if (vP !== '' && !/^\d+$/.test(vP)) return;
      if (vP !== '' && Number(vP) > D.PROMPT_MAX) { vP = String(D.PROMPT_MAX); el.value = vP; }
      state.fields[idP].value = vP;
      state.dirty = true;
      removeInvalid(idP);
      updateDerived();
      return;
    }
    if (!PATIENT && el.dataset.sttObservation) {
      var phO = D.phaseById(el.dataset.sttObservation);
      if (!phO) return;
      var idO = phO.observationField;
      if (!canEditField(idO) || state.fields[idO].unable) return;
      if (el.value.length > 2000) el.value = el.value.slice(0, 2000);
      state.fields[idO].value = el.value;
      state.dirty = true;
      removeInvalid(idO);
      updateDerived();
    }
  });

  app.addEventListener('click', function (ev) {
    var nodeEl = ev.target && ev.target.closest ? ev.target.closest('[data-stt-node]') : null;
    if (nodeEl && PATIENT) { boardNodeClick(nodeEl); return; }
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null;
    if (!btn) return;
    var action = btn.dataset.action;
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'speak-instruction') { speakInstruction(btn.dataset.phase); return; }
    if (action === 'restart-phase') { restartPhase(btn.dataset.phase); return; }
    if (action === 'select-phase') { selectPhase(btn.dataset.phase); return; }
    if (action === 'next-phase') { selectPhase(btn.dataset.phase); return; }
    if (action === 'sync-patient-trace') {
      var t = readPatientTrace();
      var has = t && D.PHASES.some(function (ph) { var p = t.phases && t.phases[ph.id]; return p && (p.status === 'done' || p.status === 'unable'); });
      state.feedback = { type: 'info', text: has ? '已重新读取患者端施测记录（四阶段连线、错误提示与用时）。' : '尚未收到患者端施测记录：请先在患者端完成阶段施测并提交。' };
      render();
      return;
    }
    if (action === 'continue-edit') {
      state.editing = true;
      if (PATIENT) state.traceSubmitted = false;
      state.feedback = null;
      render();
      return;
    }
  });

  app.addEventListener('keydown', function (ev) {
    if (!PATIENT) return;
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var nodeEl = ev.target && ev.target.closest ? ev.target.closest('[data-stt-node]') : null;
    if (!nodeEl) return;
    ev.preventDefault();
    boardNodeClick(nodeEl);
  });

  app.addEventListener('submit', function (ev) {
    if (!ev.target || ev.target.id !== 'stt-form') return;
    ev.preventDefault();
    var intent = (ev.submitter && ev.submitter.value) || 'save';
    if (intent === 'submit') submitForm(); else saveDraft();
  });

  if (API) loadApiRecord(); else render();
})();
