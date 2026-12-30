/* STT（H6 形状连线测试）复核表单脚本（FE2）。
   与 stt-form-scored.html 共用 stt-form.css / mmse-form.css 与 stt-data.js。
   复核报告沿用 mmse-review / avlt-review / vft-review 的结构：
   患者基本信息、量表评分结果（STT-A／STT-B 正式耗时与年龄分层节点对照、10 个字段记录，是否同意与“问题是什么”，
   点击项目查看提交快照与患者端施测记录）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字（手写板）、
   提交历史、审计轨迹、复核结论（通过前完成清单；退回弹窗原因必填；无 REVIEW 403；重复复核 409）。
   URL 带 recordId + submissionId 时通过 stt-api.js 接入 T-012 统一接口；否则为本地演示。 */
(function () {
  'use strict';

  var D = window.STT;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var SHARED_KEY = D.KEYS.shared;
  var TRACE_KEY = D.KEYS.patientTrace;

  // 统一接口模式：URL 带 recordId（及 submissionId）时启用 T-012 / scale-records 真实接口
  var API = window.STT_API && window.STT_API.enabled ? window.STT_API : null;
  var apiLoading = !!API, apiError = '';
  var apiAccount = { key: 'api', accountName: '当前账号', role: '当前登录账号', hasReview: false, visible: true };
  var apiInfo = { patient: '—', date: '—', record: '', submittedBy: '—', submittedAt: '—', scaleVersion: '', ruleVersion: '' };

  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var WORKBENCH_URL = WORKBENCH_BASE + '&screen=review-queue';
  function workbenchUrl(screen) { return WORKBENCH_BASE + '&screen=' + screen; }
  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  var ACCOUNTS = {
    zhang: { key: 'zhang', accountName: '录入员 01', role: '医务人员 · 示例一院', hasReview: true, visible: true },
    staff_mmse: { key: 'staff_mmse', accountName: '录入员 02', role: '医务人员 · 示例一院', hasReview: false, visible: true },
    li: { key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院', hasReview: false, visible: false }
  };
  // 示例患者甲 72 岁（70–79 岁年龄组：STT-A 节点 100 秒 · STT-B 节点 240 秒；中学及以上）
  var PATIENT_INFO = {
    name: '示例患者甲', publicId: 'P-001', sex: '女', age: '72 岁', ageGroup: '70–79 岁', education: '大学',
    date: '2026-12-16', recordId: 'rec-stt-01'
  };
  var AGE_NODE = D.nodeForAge(PATIENT_INFO.ageGroup);
  var NORM_NOTE = D.NODE_NOTE;

  // 量表评分结果维度：10 个字段（耗时 INTEGER 秒、提示次数 INTEGER 次、施测观察 TEXT，全部 requiresAssess、不计分）
  var DIMENSIONS = [
    { id: 'a_practice_seconds', label: 'STT-A 练习耗时', field: 'stt.a.practice.elapsed_seconds', kind: 'seconds', phase: 'a_practice' },
    { id: 'a_practice_observation', label: 'STT-A 练习施测观察', field: 'stt.a.practice.observation', kind: 'observation', phase: 'a_practice' },
    { id: 'a_test_seconds', label: 'STT-A 正式测验耗时', field: 'stt.a.test.elapsed_seconds', kind: 'seconds', phase: 'a_test' },
    { id: 'a_test_observation', label: 'STT-A 正式测验施测观察', field: 'stt.a.test.observation', kind: 'observation', phase: 'a_test' },
    { id: 'b_practice_seconds', label: 'STT-B 练习耗时', field: 'stt.b.practice.elapsed_seconds', kind: 'seconds', phase: 'b_practice' },
    { id: 'b_practice_prompt', label: 'STT-B 练习提示次数', field: 'stt.b.practice.prompt_count', kind: 'count', phase: 'b_practice' },
    { id: 'b_practice_observation', label: 'STT-B 练习施测观察', field: 'stt.b.practice.observation', kind: 'observation', phase: 'b_practice' },
    { id: 'b_test_seconds', label: 'STT-B 正式测验耗时', field: 'stt.b.test.elapsed_seconds', kind: 'seconds', phase: 'b_test' },
    { id: 'b_test_prompt', label: 'STT-B 正式测验提示次数', field: 'stt.b.test.prompt_count', kind: 'count', phase: 'b_test' },
    { id: 'b_test_observation', label: 'STT-B 正式测验施测观察', field: 'stt.b.test.observation', kind: 'observation', phase: 'b_test' }
  ];
  var ANALYSIS_DIMENSIONS = [
    { key: 'speed', label: '视觉搜索与加工速度（STT-A 正式耗时）' },
    { key: 'flexibility', label: '认知灵活性与图形交替（STT-B 正式耗时）' },
    { key: 'prompt', label: '提示次数与错误纠正' },
    { key: 'node', label: '耗时与年龄分层参考节点' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: 'STT 四个阶段（A／B 练习与正式测验）的耗时、施测观察及 STT-B 提示次数是否齐全；无法完成与未填是否分开记录。' },
    { key: 'rules', title: '施测与计时规则核对', hint: '耗时按秒记录（INTEGER 0–86400）；提示次数为非负整数（0–999），无提示的 0 次与未施测分开；观察原样记录连线错误、纠正、未完成及纸面证据备注；练习与正式耗时独立保存（MAT-017）。' },
    { key: 'scores', title: '耗时与节点核对', hint: 'STT 不计分；核对 STT-A／STT-B 正式测验耗时与年龄分层 -1.0SD 节点（异常值 ≥ 节点：示例患者 72 岁 → STT-A 100 秒、STT-B 240 秒）。' },
    { key: 'abnormal', title: '异常作答与提示记录', hint: '复核连线错误、纠正与提示次数记录是否一致；确认患者端施测记录与评定者耗时是否吻合；达到节点时注明。' }
  ];

  function readShared() {
    if (API) return null;
    try { var raw = localStorage.getItem(SHARED_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function writeShared(patch) {
    if (API) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      if (!data.fields) data.fields = sharedFields(state.fields);
      data.updatedAt = '2026-12-16 11:05';
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }
  // 字段是否有值：TEXT（施测观察）去除首尾空白后非空才算已答（与后端 validText 口径一致）
  function hasFieldValue(id, value) {
    if (value == null) return false;
    if (D.fieldType(id) === 'TEXT') return String(value).trim() !== '';
    return value !== '';
  }
  function sharedFields(fields) {
    var out = {};
    Object.keys(fields).forEach(function (id) {
      var f = fields[id];
      if (!f) return;
      var hasValue = !f.unable && hasFieldValue(id, f.value);
      if (!f.unable && !hasValue) return;
      out[id] = { value: hasValue ? f.value : '', unable: !!f.unable };
    });
    return out;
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

  function baseline() {
    return {
      account: 'zhang', status: 'PENDING_REVIEW', revision: 3, currentSub: 'sub-01',
      reviewSeq: 0, opinion: '', opinionError: '', suggestion: '', signature: '',
      agree: {}, disagreeIssue: {}, reviewChecks: {}, analysisChecks: {},
      feedback: null, returnLink: null, lastResponse: '', demoResult: '', returnReason: '', returnReviewer: '',
      fields: D.defaultSnapshotFields(),
      history: [{ submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', submittedAt: '2026-12-16 10:40', submittedBy: '录入员 01（zhang）', reviewedBy: '', reason: '', reviewId: '' }],
      audit: [{ time: '2026-12-16 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3（STT 四阶段耗时、STT-B 提示次数与施测观察）' }]
    };
  }
  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '', unable: false }; }
  function valueOf(id) { var f = state.fields[id]; return f ? (f.value == null ? '' : f.value) : ''; }
  function dimByField(fieldId) {
    for (var i = 0; i < DIMENSIONS.length; i++) if (DIMENSIONS[i].field === fieldId) return DIMENSIONS[i];
    return null;
  }
  function dimensionInfo(dim) {
    var f = fieldOf(dim.field);
    if (f.unable) return { text: '无法完成', raw: '无法完成', cls: 'unable', value: null };
    var raw = valueOf(dim.field);
    raw = raw == null ? '' : String(raw);
    // TEXT（施测观察）：与后端 validText 口径一致，去除首尾空白后为空视为未填（UNANSWERED）
    if (dim.kind === 'observation') raw = raw.trim();
    if (raw === '') return { text: '未填', raw: '未填', cls: 'empty', value: null };
    if (dim.kind === 'seconds') return { text: raw + ' 秒', raw: raw + ' 秒', cls: 'ok', value: Number(raw) };
    if (dim.kind === 'count') return { text: raw + ' 次', raw: raw + ' 次', cls: 'ok', value: Number(raw) };
    var shortText = raw.length > 18 ? raw.slice(0, 18) + '…' : raw;
    return { text: shortText, raw: raw, cls: 'ok', value: null };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    D.ALL_FIELDS.forEach(function (id) {
      total++;
      var f = fieldOf(id);
      if (f.unable || hasFieldValue(id, f.value)) done++;
    });
    return { done: done, total: total };
  }

  // ---------- 顶栏 / 页头 / 记录信息 ----------
  function topbarHtml() {
    var acc = account();
    var nav = [
      ['工作台', 'clock', workbenchUrl('doctor-home'), false],
      ['患者档案', 'document', workbenchUrl('patients'), false],
      ['量表记录', 'edit', workbenchUrl('evaluations'), false],
      ['量表复核', 'check', workbenchUrl('review-queue'), true],
      ['消息', 'message', workbenchUrl('doctor-inbox'), false],
      ['帮助', 'help', workbenchUrl('doctor-help'), false]
    ];
    return '<div class="brand"><span class="brand-mark" aria-hidden="true">' + icon('brand') + '</span>AD 量表工作台</div>' +
      '<nav aria-label="主要导航">' + nav.map(function (entry) {
        return '<a class="nav-button" href="' + entry[2] + '"' + (entry[3] ? ' aria-current="page"' : '') + '>' + icon(entry[1]) + entry[0] + '</a>';
      }).join('') + '</nav>' +
      '<div class="account"><div><span class="account-name">' + escapeHtml(acc.accountName) + '</span>' +
      '<span class="account-role">' + escapeHtml(acc.role) + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + '退出当前用户</a></div>';
  }
  function statusBadgeHtml(status) {
    var map = { DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'], RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过'] };
    var st = status || state.status;
    var entry = map[st] || ['', st];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }
  function demoSummary(acc) {
    if (!acc.visible) return '未获 rec-stt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
    if (!acc.hasReview) return '有效操作 READ，无 REVIEW：复核按钮不可用；直接调用复核接口返回 403 FORBIDDEN。';
    if (state.status === 'PENDING_REVIEW') return '有效操作 READ / REVIEW：可查看提交快照 ' + state.currentSub + '，完成复核报告后通过或带原因退回。';
    if (state.status === 'RETURNED') return '记录已退回：复核结论唯一，重复复核返回 409；录入方可在评分端继续修改并重新提交。';
    return '记录已通过：只读查看提交快照与复核结论。';
  }
  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · 有 REVIEW）'],
      ['staff_mmse', 'staff_mmse（医务录入 · 无 REVIEW）'],
      ['li', 'li（家属 · 未获该记录授权）']
    ];
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + options.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row">' +
      (!acc.hasReview && acc.visible && state.status === 'PENDING_REVIEW' ? '<button type="button" class="link" data-action="bypass-review">模拟直接调用复核（应 403）</button>' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button></div></div>' +
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
  }
  function currentSnapshot() {
    if (state.history && state.history.length) {
      for (var i = state.history.length - 1; i >= 0; i--) {
        if (state.history[i].submissionId === state.currentSub) {
          var h = state.history[i];
          return { submissionId: h.submissionId, revision: h.revision, status: h.status || state.status, submittedAt: h.submittedAt || '—', submittedBy: h.submittedBy || '—', reviewId: h.reviewId || '—', reviewer: h.reviewedBy || '—', reason: h.reason || '—' };
        }
      }
    }
    return { submissionId: state.currentSub, revision: state.revision, status: state.status, submittedAt: '—', submittedBy: '—', reviewId: '—', reviewer: '—', reason: '—' };
  }
  function reviewProfileHtml(acc) {
    var snap = currentSnapshot();
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(API ? apiInfo.patient : (PATIENT_INFO.name + ' · ' + PATIENT_INFO.publicId)) + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(API ? apiInfo.record : PATIENT_INFO.recordId) + '</dd></div>' +
      '<div><dt>当前提交</dt><dd class="code">' + escapeHtml(state.currentSub) + '</dd></div>' +
      '<div><dt>提交时修订号</dt><dd class="code">' + escapeHtml(String(snap.revision != null ? snap.revision : '—')) + '</dd></div>' +
      '<div><dt>当前修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>提交人 / 时间</dt><dd>' + escapeHtml(snap.submittedBy) + ' · ' + escapeHtml(snap.submittedAt) + '</dd></div>' +
      '<div><dt>复核账号</dt><dd>' + escapeHtml(acc.accountName) + '（' + escapeHtml(acc.key) + (acc.hasReview ? ' · 有 REVIEW' : ' · 无 REVIEW') + '）</dd></div>' +
      '</dl></section>';
  }
  function canReviewNow() { return account().visible && account().hasReview && state.status === 'PENDING_REVIEW'; }

  // ---------- 只读渲染辅助 ----------
  function roundBlock(title, body) {
    return '<div class="stt-domain-round"><div class="stt-section-head"><h3>' + title + '</h3></div>' + body + '</div>';
  }
  function readonlyBadge(text, cls) {
    return '<span class="stt-badge ' + cls + '">' + escapeHtml(text) + '</span>';
  }
  function phaseDetailHtml(phase, highlightField) {
    var t = readPatientTracePhase(phase.id);
    var path = t && t.status === 'done' ? (t.path || []) : [];
    var total = D.boardPath(phase.board).length;
    var traceBlock;
    if (!t) {
      traceBlock = '<div class="stt-trace-mini"><div class="stt-trace-mini-row">未收到患者端施测记录（本地演示或经评分端手工录入）；上方题图为原图，无患者连线。</div></div>';
    } else if (t.status === 'unable') {
      traceBlock = '<div class="stt-trace-mini"><div class="stt-trace-mini-row"><span class="stt-answer-kind">患者端施测结果</span>' +
        '<span class="stt-badge unable">无法完成</span><span>患者端记录为无法完成本阶段（未连线）。</span></div></div>';
    } else {
      traceBlock = '<div class="stt-trace-mini"><div class="stt-trace-mini-row"><span class="stt-answer-kind">患者端施测结果</span>' +
        '<span class="stt-badge ok">已完成 · 连线见上方题图</span>' +
        '<span>患者端计时 <strong>' + escapeHtml(D.formatElapsed(t.elapsedMs)) + '</strong></span>' +
        '<span>错误提示 <strong>' + (t.errors || 0) + ' 次</strong></span>' +
        '<span>已连接 <strong>' + path.length + ' / ' + total + '</strong></span></div></div>';
    }
    var boardCard = '<div class="stt-board-card"><div class="stt-board-head"><span class="stt-board-title">' + escapeHtml(phase.title) + '</span>' +
      '<span class="stt-hint">' + escapeHtml(phase.sourceRef) + '</span></div>' +
      '<div class="stt-board-wrap stt-mini-board">' + D.boardSvg(phase.board, { path: path }) + '</div>' +
      traceBlock + '</div>';
    var rows = D.phaseFields(phase).map(function (fid) {
      var fd = D.fieldDef(fid);
      var f = fieldOf(fid);
      var raw = valueOf(fid);
      raw = raw == null ? '' : String(raw);
      if (fd.type === 'TEXT') raw = raw.trim();
      var text, cls;
      if (f.unable) { text = '无法完成'; cls = 'unable'; }
      else if (raw === '') { text = '未填'; cls = 'empty'; }
      else if (fd.type === 'INTEGER') { text = raw + ' ' + (fd.unit || ''); cls = 'ok'; }
      else { text = raw; cls = 'ok'; }
      var badge = (fd.type === 'TEXT' && cls === 'ok') ? readonlyBadge('已记录', 'ok') : readonlyBadge(text, cls);
      return '<div class="stt-spoken' + (fid === highlightField ? ' stt-detail-target' : '') + '">' +
        '<div class="stt-spoken-label"><span class="stt-answer-kind">' + escapeHtml(D.fieldLabel(fid)) + ' <span class="code">' + escapeHtml(fid) + '</span></span>' + badge + '</div>' +
        (fd.type === 'TEXT'
          ? '<p class="stt-readonly-val' + (cls === 'ok' ? '' : ' is-empty') + '">' + escapeHtml(text) + '</p>'
          : '') +
        '</div>';
    }).join('');
    var nodeNote = '';
    if (phase.isTest) {
      var node = phase.nodeKind === 'b' ? AGE_NODE.b : AGE_NODE.a;
      var sf = fieldOf(phase.secondsField);
      var cmp = D.compareNode(phase.nodeKind, sf.unable ? '' : valueOf(phase.secondsField));
      var valueText = sf.unable ? '无法完成' : (valueOf(phase.secondsField) === '' ? '未记录' : valueOf(phase.secondsField) + ' 秒');
      nodeNote = '<p class="stt-review-note">' + phase.part + ' 正式耗时 ' + escapeHtml(valueText) + ' · 年龄分层 ' + escapeHtml(AGE_NODE.age) +
        ' 节点 ' + node + ' 秒 → ' + escapeHtml(sf.unable ? '无法完成，不做节点比较' : cmp.text) + '（异常值指大于等于节点）。</p>';
    }
    return roundBlock(escapeHtml(phase.part + ' ' + phase.kind) + '（' + escapeHtml(phase.title) + '）', boardCard + rows + nodeNote);
  }
  function dimensionDetailHtml(dimId) {
    var dim = null;
    DIMENSIONS.forEach(function (d) { if (d.id === dimId) dim = d; });
    if (!dim) return '';
    var phase = D.phaseById(dim.phase);
    if (!phase) return '';
    return phaseDetailHtml(phase, dim.field);
  }

  // ---------- 复核报告区块 ----------
  function basicInfoHtml() {
    var patientLine = API ? apiInfo.patient : (PATIENT_INFO.name + '（' + PATIENT_INFO.publicId + '）');
    var dateLine = API ? apiInfo.date : PATIENT_INFO.date;
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">一、患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者</td><td>' + escapeHtml(patientLine) + '</td></tr>' +
      '<tr><td>年龄</td><td>' + PATIENT_INFO.age + '（' + AGE_NODE.age + '年龄组：STT-A 节点 ' + AGE_NODE.a + ' 秒 · STT-B 节点 ' + AGE_NODE.b + ' 秒）</td></tr>' +
      '<tr><td>性别</td><td>' + PATIENT_INFO.sex + '</td></tr>' +
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '（节点按「中学及以上」口径，SRC-04 p4–5 H6）</td></tr>' +
      '<tr><td>评估量表</td><td>形状连线测试（STT）· ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : 'v1') + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="stt-review-note">' + escapeHtml(NORM_NOTE) + 'STT 记录四阶段耗时、STT-B 提示次数与施测观察，不计分；练习与正式耗时独立保存（MAT-017）。</p>' +
      '</section>';
  }
  function nodeTileHtml(kind) {
    var phase = D.phaseById(kind === 'a' ? 'a_test' : 'b_test');
    var node = kind === 'a' ? AGE_NODE.a : AGE_NODE.b;
    var f = fieldOf(phase.secondsField);
    var raw = valueOf(phase.secondsField);
    raw = raw == null ? '' : String(raw);
    var cmp = D.compareNode(kind, f.unable ? '' : raw);
    var valueHtml;
    if (f.unable) valueHtml = '无法完成';
    else if (raw === '') valueHtml = '—<span> 秒</span>';
    else valueHtml = escapeHtml(raw) + '<span> 秒</span>';
    var tag;
    if (f.unable) tag = '<span class="status returned">无法完成</span>';
    else if (cmp.value == null) tag = '<span class="status">未记录</span>';
    else if (cmp.abnormal) tag = '<span class="status pending">达到节点（≥ ' + node + ' 秒 · 异常）</span>';
    else tag = '<span class="status done">未达节点（< ' + node + ' 秒）</span>';
    return '<div class="stt-node-tile"><span class="stt-node-tile-label">' + phase.part + ' 正式测验耗时（' + escapeHtml(phase.secondsField) + '）</span>' +
      '<p class="stt-node-tile-value">' + valueHtml + '</p>' +
      '<div class="stt-node-tile-meta">' + tag + '<span>年龄分层 ' + escapeHtml(AGE_NODE.age) + ' · 节点 ' + node + ' 秒</span></div></div>';
  }
  function domainRowHtml(dim, canReview) {
    var info = dimensionInfo(dim);
    var agree = state.agree[dim.id] || '';
    var dis = canReview ? '' : ' disabled';
    return '<tr id="domain-' + dim.id + '">' +
      '<td><button type="button" class="link mmse-domain-link" data-action="open-domain" data-domain="' + dim.id + '">' + escapeHtml(dim.label) + '</button></td>' +
      '<td class="code mmse-domain-score">' + escapeHtml(info.text) + '</td>' +
      '<td><span class="mmse-agree">' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + dim.id + '" data-agree="' + dim.id + '" value="yes"' + (agree === 'yes' ? ' checked' : '') + dis + '> 是</label>' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + dim.id + '" data-agree="' + dim.id + '" value="no"' + (agree === 'no' ? ' checked' : '') + dis + '> 否</label>' +
      '</span></td>' +
      '<td>' + (agree === 'no'
        ? '<input type="text" class="mmse-disagree-input" data-disagree="' + dim.id + '" value="' + escapeHtml(state.disagreeIssue[dim.id] || '') + '" placeholder="请填写问题是什么"' + dis + '>'
        : '<span class="hint">—</span>') + '</td></tr>';
  }
  function scorePanelHtml(canReview) {
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="stt-node-tiles">' + nodeTileHtml('a') + nodeTileHtml('b') + '</div>' +
      '<p class="hint">STT 不计分：记录四个阶段的耗时（秒）、STT-B 两阶段提示次数与施测观察（共 10 个字段，全部 requiresAssess）；异常值指耗时大于等于年龄分层 -1.0SD 节点，节点只比较相应 A／B 正式耗时（MAT-017），练习值用于留痕。</p>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>项目</th><th>记录／结果</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击项目名称可弹出窗口，查看提交快照中的字段值、对应阶段的题图与患者端施测记录；对结果选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
      '</section>';
  }
  function gradedOptionsHtml(name, attr, val, options, selected, canReview) {
    return options.map(function (opt) {
      return '<label class="mmse-check-opt"><input type="radio" name="' + name + '" ' + attr + '="' + val + '" value="' + escapeHtml(opt) + '"' +
        (selected === opt ? ' checked' : '') + (canReview ? '' : ' disabled') + '> ' + escapeHtml(opt) + '</label>';
    }).join('');
  }
  function reviewChecksPanelHtml(canReview) {
    return '<section class="panel stack" id="report-checks" aria-labelledby="checks-title">' +
      '<h2 id="checks-title">三、评分复核情况</h2><div>' + REVIEW_ASPECTS.map(function (aspect) {
        return '<div class="mmse-check-row"><div class="mmse-check-label"><strong>' + aspect.title + '</strong><span class="hint">' + aspect.hint + '</span></div>' +
          '<div class="mmse-check-options">' + gradedOptionsHtml('review-check-' + aspect.key, 'data-review-check', aspect.key, REVIEW_LEVELS, state.reviewChecks[aspect.key] || '', canReview) + '</div></div>';
      }).join('') + '</div></section>';
  }
  function analysisPanelHtml(canReview) {
    return '<section class="panel stack" id="report-analysis" aria-labelledby="analysis-title">' +
      '<h2 id="analysis-title">四、认知能力分析</h2><div>' + ANALYSIS_DIMENSIONS.map(function (dim) {
        return '<div class="mmse-check-row"><div class="mmse-check-label"><strong>' + escapeHtml(dim.label) + '</strong></div>' +
          '<div class="mmse-check-options">' + gradedOptionsHtml('analysis-' + dim.key, 'data-analysis', dim.key, ANALYSIS_LEVELS, state.analysisChecks[dim.key] || '', canReview) + '</div></div>';
      }).join('') + '</div></section>';
  }
  function opinionPanelHtml(acc, canReview) {
    var snap = currentSnapshot();
    return '<section class="panel stack" id="review-panel" aria-labelledby="review-title">' +
      '<h2 id="review-title">五、综合复核意见</h2>' +
      '<label class="field" for="review-opinion">请复核者填写' +
      '<textarea id="review-opinion" rows="4" placeholder="请填写综合复核意见"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.opinion) + '</textarea></label>' +
      '<p class="hint">本栏为复核报告内容；退回时在「复核结论」点「退回」填写退回原因（去首尾空白后 1–1000 字符），通过复核时接口不携带 reason。</p>' +
      (state.opinionError ? '<p class="field-error" id="opinion-error">' + escapeHtml(state.opinionError) + '</p>' : '') +
      (state.status === 'APPROVED' ? '<p class="notice ok">已通过：复核结论 ' + escapeHtml(snap.reviewId || '') + '，提交快照 ' + escapeHtml(snap.submissionId || '') + ' 已通过，记录只读。</p>' : '') +
      (state.status === 'RETURNED' ? '<p class="notice error">已退回：' + escapeHtml(state.returnReason || snap.reason || '') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '；录入方重新打开同一份记录可继续修改并重新提交。</p>' : '') +
      '</section>';
  }
  function suggestionPanelHtml(canReview) {
    return '<section class="panel stack" id="report-suggestion" aria-labelledby="suggestion-title">' +
      '<h2 id="suggestion-title">六、后续建议</h2>' +
      '<label class="field" for="review-suggestion">请复核者填写' +
      '<textarea id="review-suggestion" rows="4" placeholder="请填写后续建议（选填）"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.suggestion) + '</textarea></label></section>';
  }
  function signaturePanelHtml(acc, canReview) {
    var signed = !!state.signature;
    return '<section class="panel stack" id="report-signature" aria-labelledby="sig-title">' +
      '<h2 id="sig-title">七、复核人员签字</h2>' +
      '<div class="mmse-signature-box">' +
      (signed ? '<img class="mmse-signature-img" alt="复核人员签名" src="' + state.signature + '">' : '<span class="hint">尚未签字</span>') +
      '<button type="button" class="button' + (signed ? '' : ' primary') + '" data-action="open-signature"' + (canReview ? '' : ' disabled') + '>' + (signed ? '重新签字' : '点击签字') + '</button>' +
      '</div><p class="hint">复核人员：' + (signed ? '已签字（' + escapeHtml(acc.accountName) + '）' : '待填写') + ' · 医生审核：待签字</p></section>';
  }
  function historyHtml() {
    var entries = state.history || [];
    if (!entries.length) return '';
    var rows = entries.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td>' +
        '<td>' + statusBadgeHtml(h.status || 'PENDING_REVIEW') + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td><td>' + escapeHtml(h.reviewedBy || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.submittedAt || '—') + '</td></tr>';
    }).join('');
    return '<section class="panel stack" id="report-history" aria-labelledby="history-title">' +
      '<div class="section-title"><h2 id="history-title">提交历史与退回原因</h2><span>当前提交 ' + escapeHtml(state.currentSub) + '</span></div>' +
      '<div class="table-wrap"><table class="stt-history-table"><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p></section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="stt-section-head"><h2 id="audit-title">审计轨迹</h2><span class="stt-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="stt-audit-list">' + items + '</ul></section>';
  }
  function approveChecklist() {
    var missing = [];
    var agreeOk = DIMENSIONS.every(function (dim) {
      var a = state.agree[dim.id];
      if (!a) return false;
      if (a === 'no' && !((state.disagreeIssue[dim.id] || '').trim())) return false;
      return true;
    });
    if (!agreeOk) missing.push('各项目“是否同意”（选“否”需填写问题是什么）');
    if (!REVIEW_ASPECTS.every(function (a) { return !!state.reviewChecks[a.key]; })) missing.push('评分复核情况 4 项');
    if (!ANALYSIS_DIMENSIONS.every(function (d) { return !!state.analysisChecks[d.key]; })) missing.push('认知能力分析 4 项');
    if (!state.opinion.trim()) missing.push('综合复核意见');
    if (!state.suggestion.trim()) missing.push('后续建议');
    if (!state.signature) missing.push('复核人员签字');
    return missing;
  }
  function approveHintText() {
    if (state.status === 'APPROVED') return '复核已通过，报告只读。';
    if (state.status !== 'PENDING_REVIEW') return '记录不在待复核状态，不能通过复核。';
    if (!canReviewNow()) return '当前账号无复核权限，不能通过复核。';
    var missing = approveChecklist();
    return missing.length ? '完成上方全部内容后可点击通过复核，还差：' + missing.join('、') + '。' : '以上内容已全部完成，可以点击“通过复核”。';
  }
  function approvePanelHtml() {
    var canReview = canReviewNow();
    var ready = canReview && approveChecklist().length === 0;
    return '<section class="panel stack mmse-approve-panel" id="report-approve" aria-labelledby="approve-title">' +
      '<div class="row between"><div><h2 id="approve-title">复核结论</h2>' +
      '<p class="hint" id="approve-hint">' + escapeHtml(approveHintText()) + '</p>' +
      '<p class="hint">点「退回」后填写退回原因并确认（去除首尾空白后必填，1–1000 字符）；通过复核时接口不携带 reason。</p></div>' +
      '<div class="row"><button type="button" class="button" data-action="return"' + (canReview ? '' : ' disabled') + '>退回</button>' +
      '<button type="button" class="button primary mmse-approve-btn" data-action="approve"' + (ready ? '' : ' disabled') + '>通过复核</button></div></div></section>';
  }
  function refreshApproveState() {
    var btn = app.querySelector('.mmse-approve-btn');
    if (!btn) return;
    btn.disabled = !(canReviewNow() && approveChecklist().length === 0);
    var hintEl = app.querySelector('#approve-hint');
    if (hintEl) hintEl.textContent = approveHintText();
  }

  // ---------- 弹窗 ----------
  var domainDialog = null;
  function ensureDomainDialog() {
    if (!domainDialog) {
      domainDialog = document.createElement('dialog');
      domainDialog.className = 'mmse-domain-dialog';
      document.body.appendChild(domainDialog);
      domainDialog.addEventListener('click', function (ev) {
        if (ev.target === domainDialog || (ev.target.closest && ev.target.closest('[data-action="close-domain"]'))) closeDomainDialog();
      });
      domainDialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeDomainDialog(); });
    }
    return domainDialog;
  }
  function closeDomainDialog() {
    if (!domainDialog) return;
    try { domainDialog.close(); } catch (e) { domainDialog.removeAttribute('open'); }
    domainDialog.innerHTML = '';
  }
  function openDomainDialog(dimId) {
    var dim = null;
    DIMENSIONS.forEach(function (d) { if (d.id === dimId) dim = d; });
    if (!dim) return;
    var dlg = ensureDomainDialog();
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>' + escapeHtml(dim.label) + ' · 提交快照内容</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-action="close-domain">关闭</button></div>' +
      '<p class="hint">记录／结果 ' + escapeHtml(dimensionInfo(dim).text) + ' · 提交快照 ' + escapeHtml(state.currentSub) + '</p>' +
      '<div class="mmse-domain-list">' + dimensionDetailHtml(dimId) + '</div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
  }

  var signatureDialog = null, sigCanvas = null, sigHasStroke = false;
  function ensureSignatureDialog() {
    if (!signatureDialog) {
      signatureDialog = document.createElement('dialog');
      signatureDialog.className = 'mmse-signature-dialog';
      document.body.appendChild(signatureDialog);
      signatureDialog.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('[data-sig-action]') : null;
        if (btn) { handleSigAction(btn.dataset.sigAction); return; }
        if (ev.target === signatureDialog) closeSignatureDialog();
      });
      signatureDialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeSignatureDialog(); });
    }
    return signatureDialog;
  }
  function closeSignatureDialog() {
    if (!signatureDialog) return;
    try { signatureDialog.close(); } catch (e) { signatureDialog.removeAttribute('open'); }
    signatureDialog.innerHTML = ''; sigCanvas = null;
  }
  function bindSigCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var drawing = false;
    function pt(ev) { var r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left) * canvas.width / r.width, y: (ev.clientY - r.top) * canvas.height / r.height }; }
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault(); drawing = true; sigHasStroke = true;
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      var p = pt(ev);
      ctx.strokeStyle = '#142139'; ctx.fillStyle = '#142139'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (ev) { if (!drawing) return; ev.preventDefault(); var p = pt(ev); ctx.lineTo(p.x, p.y); ctx.stroke(); });
    function end(ev) { if (!drawing) return; drawing = false; try { if (ev && ev.pointerId !== undefined) canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ } }
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
  }
  function openSignatureDialog() {
    if (!canReviewNow()) return;
    var dlg = ensureSignatureDialog();
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>复核人员签字</h2><button type="button" class="button mmse-dialog-close" data-sig-action="cancel">关闭</button></div>' +
      '<p class="hint">请在下方签字板手写签名，完成后点击“完成签字”。</p>' +
      '<div class="mmse-sig-pad"><canvas class="mmse-sig-canvas" width="760" height="260"></canvas></div>' +
      '<div class="row mmse-sig-actions"><button type="button" class="button" data-sig-action="clear">清空</button>' +
      '<button type="button" class="button primary" data-sig-action="save">完成签字</button></div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
    sigCanvas = dlg.querySelector('.mmse-sig-canvas'); sigHasStroke = false;
    bindSigCanvas(sigCanvas);
  }
  function handleSigAction(action) {
    if (action === 'cancel') { closeSignatureDialog(); return; }
    if (!sigCanvas) return;
    if (action === 'clear') { sigCanvas.getContext('2d').clearRect(0, 0, sigCanvas.width, sigCanvas.height); sigHasStroke = false; return; }
    if (action === 'save') {
      if (!sigHasStroke) {
        var hintEl = signatureDialog ? signatureDialog.querySelector('.hint') : null;
        if (hintEl) hintEl.textContent = '请先在签字板手写签名，再点击“完成签字”。';
        return;
      }
      try { state.signature = sigCanvas.toDataURL('image/png'); } catch (e) { state.signature = ''; }
      closeSignatureDialog(); render();
    }
  }

  var returnDialog = null;
  function ensureReturnDialog() {
    if (!returnDialog) {
      returnDialog = document.createElement('dialog');
      returnDialog.className = 'mmse-signature-dialog mmse-return-dialog';
      document.body.appendChild(returnDialog);
      returnDialog.addEventListener('click', function (ev) {
        var btn = ev.target.closest ? ev.target.closest('[data-return-action]') : null;
        if (btn) { handleReturnDialogAction(btn.dataset.returnAction); return; }
        if (ev.target === returnDialog) closeReturnDialog();
      });
      returnDialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeReturnDialog(); });
    }
    return returnDialog;
  }
  function closeReturnDialog() {
    if (!returnDialog) return;
    try { returnDialog.close(); } catch (e) { returnDialog.removeAttribute('open'); }
    returnDialog.innerHTML = '';
  }
  function openReturnDialog() {
    if (!canReviewNow()) return;
    var dlg = ensureReturnDialog();
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>退回修改</h2><button type="button" class="button mmse-dialog-close" data-return-action="cancel">关闭</button></div>' +
      '<p class="hint">请填写退回原因（去除首尾空白后必填，1–1000 字符）。确认后记录状态变为「已退回」，录入方重新打开同一份记录可看到「已退回」、退回原因和「继续修改」。</p>' +
      '<label class="field" for="return-reason">退回原因<textarea id="return-reason" rows="4" placeholder="请填写退回原因">' + escapeHtml(state.returnReason || '') + '</textarea></label>' +
      '<p class="field-error" id="return-reason-error" hidden></p>' +
      '<div class="row mmse-sig-actions"><button type="button" class="button" data-return-action="cancel">取消</button>' +
      '<button type="button" class="button primary" data-return-action="confirm">确认退回</button></div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
    var ta = dlg.querySelector('#return-reason'); if (ta) { try { ta.focus(); } catch (e) { /* ignore */ } }
  }
  function handleReturnDialogAction(action) {
    if (action === 'cancel') { closeReturnDialog(); return; }
    if (action !== 'confirm' || !returnDialog) return;
    var ta = returnDialog.querySelector('#return-reason');
    var reason = ta ? ta.value.trim() : '';
    var err = returnDialog.querySelector('#return-reason-error');
    if (!reason || reason.length > 1000) {
      if (err) { err.hidden = false; err.textContent = '422 VALIDATION_FAILED：仅退回时填写原因，去除首尾空白后长度为 1 至 1000 字符。'; }
      if (ta) ta.focus();
      return;
    }
    closeReturnDialog();
    review('RETURN', reason);
  }

  // ---------- 侧栏 ----------
  function reviewAsideHtml() {
    var stats = snapshotStats();
    var percent = Math.round(stats.done * 100 / stats.total);
    var links = [
      ['report-basic', '一、患者基本信息'], ['report-scores', '二、量表评分结果'], ['report-checks', '三、评分复核情况'],
      ['report-analysis', '四、认知能力分析'], ['review-panel', '五、综合复核意见'], ['report-suggestion', '六、后续建议'],
      ['report-signature', '七、复核人员签字'], ['report-history', '提交历史'], ['report-audit', '审计轨迹'], ['report-approve', '复核结论']
    ].map(function (item) { return '<a href="#' + item[0] + '">' + escapeHtml(item[1]) + '</a>'; }).join('');
    var rows = '';
    D.PHASES.forEach(function (ph) {
      var dimS = dimByField(ph.secondsField);
      var infoS = dimensionInfo(dimS);
      rows += '<div><span>' + ph.step + '. ' + ph.part + ' ' + ph.kind + ' 耗时</span><strong>' + escapeHtml(infoS.raw) + '</strong></div>';
      if (ph.promptField) {
        var infoP = dimensionInfo(dimByField(ph.promptField));
        rows += '<div><span>' + ph.part + ' ' + ph.kind + ' 提示次数</span><strong>' + escapeHtml(infoP.raw) + '</strong></div>';
      }
    });
    var fA = fieldOf('stt.a.test.elapsed_seconds');
    var fB = fieldOf('stt.b.test.elapsed_seconds');
    var cmpA = D.compareNode('a', fA.unable ? '' : valueOf('stt.a.test.elapsed_seconds'));
    var cmpB = D.compareNode('b', fB.unable ? '' : valueOf('stt.b.test.elapsed_seconds'));
    rows += '<div><span>STT-A 正式 vs 节点 ' + AGE_NODE.a + ' 秒</span><strong>' + escapeHtml(fA.unable ? '无法完成' : (cmpA.value == null ? '—' : (cmpA.abnormal ? '达到节点' : '未达节点'))) + '</strong></div>';
    rows += '<div><span>STT-B 正式 vs 节点 ' + AGE_NODE.b + ' 秒</span><strong>' + escapeHtml(fB.unable ? '无法完成' : (cmpB.value == null ? '—' : (cmpB.abnormal ? '达到节点' : '未达节点'))) + '</strong></div>';
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p><p class="hint">快照必填字段 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="STT 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>耗时、提示次数与节点</h3><div class="stt-total-list">' + rows + '</div>' +
      '<p class="hint mmse-cutoff-hint">节点（' + escapeHtml(AGE_NODE.age) + '，异常值 ≥ 节点）：STT-A ' + AGE_NODE.a + ' 秒 · STT-B ' + AGE_NODE.b + ' 秒。</p></div>' +
      '<nav class="section-links" aria-label="复核内容">' + links + '</nav>' +
      '<details class="mmse-preview"' + (state.lastResponse || state.demoResult ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview">' + escapeHtml(preview) + '</pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
      (state.demoResult ? '<div class="mmse-result"><h3>模拟直接调用／重复复核</h3><pre>' + escapeHtml(state.demoResult) + '</pre></div>' : '') +
      '</aside>';
  }

  // ---------- 渲染 ----------
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 STT 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 STT 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-stt-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('形状连线测试（STT）', 'STT 复核 · 提交快照只读展示与复核报告', statusBadgeHtml());
    if (state.feedback) html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    if (state.returnLink) html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    if (state.status === 'RETURNED') {
      html += '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title"><h2 id="returned-title">已退回</h2>' +
        '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') + (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p>' +
        '<p class="hint">录入方重新打开同一份记录会看到「已退回」、退回原因和「继续修改」；保存修订保持 RETURNED，重新提交生成新的提交版本。</p></section>';
    }
    if (state.status === 'APPROVED') html += '<p class="notice ok" id="approved-notice">复核通过：当前提交版本已通过，记录对录入方保持只读。</p>';
    html += reviewProfileHtml(acc);
    var canReview = canReviewNow();
    html += '<div class="workspace"><div class="stack mmse-report stt-report">' +
      basicInfoHtml() + scorePanelHtml(canReview) + reviewChecksPanelHtml(canReview) + analysisPanelHtml(canReview) +
      opinionPanelHtml(acc, canReview) + suggestionPanelHtml(canReview) + signaturePanelHtml(acc, canReview) +
      historyHtml() + auditHtml() + approvePanelHtml() +
      '</div>' + reviewAsideHtml() + '</div>';
    app.innerHTML = html;
  }

  function appendAudit(action, note) {
    state.audit.push({ time: '2026-12-16 11:02', who: account().accountName + '（' + account().key + '）', action: action, note: note });
  }
  function updateHistory(status, reviewId, reason, reviewer) {
    var hist = (state.history || []).slice();
    var hit = -1;
    for (var i = hist.length - 1; i >= 0; i--) if (hist[i].submissionId === state.currentSub) { hit = i; break; }
    var entry = {
      submissionId: state.currentSub,
      revision: hit >= 0 && hist[hit].revision != null ? hist[hit].revision : state.revision - 1,
      status: status, reason: reason || '', reviewedBy: reviewer || '', reviewedAt: '2026-12-16 11:02', reviewId: reviewId || '',
      submittedAt: hit >= 0 && hist[hit].submittedAt ? hist[hit].submittedAt : '—',
      submittedBy: hit >= 0 && hist[hit].submittedBy ? hist[hit].submittedBy : '录入员 01（zhang）'
    };
    if (hit >= 0) hist[hit] = Object.assign({}, hist[hit], entry); else hist.push(entry);
    state.history = hist;
  }

  function review(decision, explicitReason) {
    var acc = account();
    if (!acc.visible) return;
    state.demoResult = ''; state.feedback = null; state.returnLink = null;
    if (!canReviewNow()) {
      var denyPath = '/api/scale-records/' + (API ? API.recordId : PATIENT_INFO.recordId) + '/submissions/' + state.currentSub + '/review';
      if (!acc.hasReview) {
        state.demoResult = 'POST ' + denyPath + '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
        state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与修订号不变。' };
      } else {
        state.demoResult = 'POST ' + denyPath + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2);
        state.feedback = { type: 'error', text: '重复复核或状态不符：409 STATE_CONFLICT，当前状态保持 ' + state.status + '。' };
      }
      render(); return;
    }
    if (decision === 'APPROVE') {
      var missingBefore = approveChecklist();
      if (missingBefore.length) { state.feedback = { type: 'error', text: '通过复核前请先完成：' + missingBefore.join('、') + '。' }; render(); return; }
    }
    var reason = decision === 'RETURN' && explicitReason !== undefined ? String(explicitReason).trim() : state.opinion.trim();
    if (decision === 'RETURN' && (reason === '' || reason.length > 1000)) {
      state.opinionError = '422 VALIDATION_FAILED：退回原因去除首尾空白后必填（1–1000 字符）。';
      state.feedback = { type: 'error', text: '退回被拦截：422 VALIDATION_FAILED，状态与修订号保持 待复核／' + state.revision + '，补填原因后可重试。' };
      render(); return;
    }
    if (API) {
      var apiReq = { expectedRevision: state.revision, decision: decision };
      if (decision === 'RETURN') apiReq.reason = reason;
      state.opinionError = '';
      API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions/' + encodeURIComponent(state.currentSub) + '/review', apiReq).then(function (result) {
        var reviewerLabel = acc.accountName + '（' + acc.key + '）';
        state.revision = result.revision != null ? result.revision : state.revision + 1;
        state.status = result.status || (decision === 'APPROVE' ? 'APPROVED' : 'RETURNED');
        state.returnReason = decision === 'RETURN' ? reason : '';
        state.returnReviewer = reviewerLabel;
        updateHistory(state.status, result.reviewId || '', state.returnReason, reviewerLabel);
        appendAudit(decision === 'APPROVE' ? '复核通过' : '复核退回', (decision === 'RETURN' ? '原因：' + reason + '；' : '') + '生成复核结论 ' + (result.reviewId || '—') + '，revision ' + state.revision);
        state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions/' + state.currentSub + '/review\n\nREQUEST\n' + JSON.stringify(apiReq, null, 2) + '\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
        state.feedback = { type: 'ok', text: decision === 'APPROVE' ? '复核通过：reviewId=' + (result.reviewId || '—') + '，状态 APPROVED，revision=' + state.revision + '。' : '已退回：reviewId=' + (result.reviewId || '—') + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录。' };
        state.returnLink = { url: '/scales', label: '返回量表记录' };
        render();
      }).catch(function (error) { state.feedback = { type: 'error', text: '复核请求失败：' + API.errorText(error) }; render(); });
      return;
    }
    state.opinionError = '';
    state.reviewSeq += 1;
    var reviewId = 'rev-' + D.pad(state.reviewSeq);
    state.revision += 1;
    state.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED';
    var reviewerLabel = acc.accountName + '（' + acc.key + '）';
    state.returnReason = decision === 'RETURN' ? reason : '';
    state.returnReviewer = reviewerLabel;
    updateHistory(state.status, reviewId, state.returnReason, reviewerLabel);
    appendAudit(decision === 'APPROVE' ? '复核通过' : '复核退回', (decision === 'RETURN' ? '原因：' + reason + '；' : '') + '生成复核结论 ' + reviewId + '，revision ' + state.revision);
    var path = '/api/scale-records/' + PATIENT_INFO.recordId + '/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision - 1, decision: decision };
    if (decision === 'RETURN') req.reason = reason;
    var resp = { recordId: PATIENT_INFO.recordId, submissionId: state.currentSub, reviewId: reviewId, status: state.status, revision: state.revision };
    state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) + '\n\nRESPONSE 201\n' + JSON.stringify(resp, null, 2);
    state.feedback = { type: 'ok', text: decision === 'APPROVE' ? '复核通过（模拟）：reviewId=' + reviewId + '，状态 APPROVED，revision=' + state.revision + '。记录对录入方保持只读。' : '已退回（模拟）：reviewId=' + reviewId + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录，录入方重新打开同一份记录可看到「已退回」、退回原因和「继续修改」。' };
    state.returnLink = { url: WORKBENCH_URL, label: '返回医生工作台 · 量表复核' };
    writeShared({ status: state.status, revision: state.revision, submissionId: state.currentSub, returnReason: state.returnReason, returnReviewer: state.returnReviewer, history: state.history });
    render();
  }
  function bypassReview() {
    var path = '/api/scale-records/' + (API ? API.recordId : PATIENT_INFO.recordId) + '/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: 'APPROVE' };
    state.lastResponse = '';
    state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) + '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
    state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与修订号不变。' };
    render();
  }
  function switchAccount(key) {
    if (!ACCOUNTS[key] || state.account === key) return;
    state.account = key; state.feedback = null; state.demoResult = ''; state.opinionError = ''; render();
  }
  function resetDemo() {
    var acc = state.account;
    try { localStorage.removeItem(SHARED_KEY); } catch (e) { /* ignore */ }
    state = baseline(); state.account = acc; render();
  }

  // ---------- 统一接口模式 ----------
  function applyApiAnswers(entryLists) {
    var fields = D.blankFields();
    (entryLists || []).forEach(function (list) {
      (list || []).forEach(function (entry) {
        if (!entry || !fields[entry.fieldId]) return;
        var f = fields[entry.fieldId];
        if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; }
        else if (entry.answerState === 'ANSWERED' && entry.value != null) {
          f.value = String(entry.value);
          f.unable = false;
        }
      });
    });
    state.fields = fields;
  }
  function applyApiRecord(detail, snapshot) {
    state.status = detail.status || 'DRAFT';
    state.revision = typeof detail.revision === 'number' ? detail.revision : 0;
    state.currentSub = (snapshot && snapshot.submissionId) || API.submissionId || '—';
    if (detail.scaleVersion) apiInfo.scaleVersion = String(detail.scaleVersion);
    if (detail.ruleVersion) apiInfo.ruleVersion = String(detail.ruleVersion);
    apiAccount.hasReview = (detail.effectiveActions || []).indexOf('REVIEW') >= 0;
    apiInfo.record = API.recordId;
    apiInfo.submittedBy = (snapshot && snapshot.submittedBy) || '—';
    apiInfo.submittedAt = (snapshot && snapshot.submittedAt) || '—';
    var review = snapshot && snapshot.review;
    state.returnReason = review ? (review.reason || '') : '';
    state.returnReviewer = review ? (review.reviewedBy || '') : '';
    state.history = [{
      submissionId: state.currentSub, revision: state.revision, status: detail.status || 'DRAFT',
      reason: review ? (review.reason || '') : '', reviewedBy: review ? (review.reviewedBy || '') : '',
      reviewId: review ? (review.reviewId || '') : '',
      submittedAt: (snapshot && snapshot.submittedAt) || '—', submittedBy: (snapshot && snapshot.submittedBy) || '—'
    }];
    state.audit = [{
      time: (snapshot && snapshot.submittedAt) || '—', who: (snapshot && snapshot.submittedBy) || '—', action: '提交',
      note: '生成快照 ' + state.currentSub + '，状态 ' + (detail.status || '—') + '，revision ' + state.revision
    }];
    if (review) {
      state.audit.push({
        time: review.reviewedAt || '—', who: review.reviewedBy || '—',
        action: review.decision === 'APPROVE' ? '复核通过' : '复核退回',
        note: (review.reason ? '原因：' + review.reason + '；' : '') + '生成复核结论 ' + (review.reviewId || '—')
      });
    }
    if (snapshot) applyApiAnswers([snapshot.answers, snapshot.scores]);
    else { applyApiAnswers([detail.answers, detail.scores]); state.feedback = { type: 'info', text: '未找到提交快照（缺少 submissionId）：当前展示记录草稿内容；请从评估历史打开待复核快照。' }; }
  }
  function loadApiReview() {
    if (!API) return;
    apiLoading = true; apiError = '';
    var detailReq = API.get('/scale-records/' + encodeURIComponent(API.recordId));
    var meReq = API.get('/auth/me').catch(function () { return null; });
    var patientReq = API.patientId ? API.get('/patients/' + encodeURIComponent(API.patientId)).catch(function () { return null; }) : Promise.resolve(null);
    var snapshotReq = API.submissionId ? API.get('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions/' + encodeURIComponent(API.submissionId)) : Promise.resolve(null);
    Promise.all([detailReq, snapshotReq, meReq, patientReq]).then(function (results) {
      var detail = results[0] || {};
      var snapshot = results[1];
      var me = results[2];
      var patient = results[3];
      if (me && me.displayName) apiAccount.accountName = me.displayName;
      apiInfo.date = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiInfo.patient = patient ? ((patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : '')) : (API.patientId ? '患者 ' + API.patientId : '—');
      applyApiRecord(detail, snapshot);
      apiLoading = false; render();
    }).catch(function (error) { apiLoading = false; apiError = API.errorText(error); render(); });
  }
  (function applySharedToReview() {
    if (API) return;
    var shared = readShared();
    if (!shared || !shared.status) return;
    if (shared.history && shared.history.length) state.history = shared.history;
    state.status = shared.status;
    if (typeof shared.revision === 'number') state.revision = shared.revision;
    if (shared.submissionId) state.currentSub = shared.submissionId;
    state.returnReason = shared.returnReason || '';
    state.returnReviewer = shared.returnReviewer || '';
    if (shared.fields) {
      Object.keys(shared.fields).forEach(function (id) {
        if (!state.fields[id]) return;
        state.fields[id].value = shared.fields[id].value == null ? '' : shared.fields[id].value;
        state.fields[id].unable = !!shared.fields[id].unable;
      });
    }
  })();

  // ---------- 事件 ----------
  app.addEventListener('input', function (event) {
    var target = event.target;
    if (target.id === 'review-opinion') {
      state.opinion = target.value;
      if (state.opinionError) { state.opinionError = ''; var errEl = app.querySelector('#opinion-error'); if (errEl) errEl.remove(); }
    } else if (target.id === 'review-suggestion') state.suggestion = target.value;
    else if (target.matches('[data-disagree]')) state.disagreeIssue[target.dataset.disagree] = target.value;
    refreshApproveState();
  });
  app.addEventListener('change', function (event) {
    var target = event.target;
    if (target.id === 'demo-account') { switchAccount(target.value); return; }
    if (target.matches('[data-agree]')) { state.agree[target.dataset.agree] = target.value; render(); return; }
    if (target.matches('[data-review-check]')) { state.reviewChecks[target.dataset.reviewCheck] = target.value; refreshApproveState(); return; }
    if (target.matches('[data-analysis]')) { state.analysisChecks[target.dataset.analysis] = target.value; refreshApproveState(); }
  });
  app.addEventListener('click', function (event) {
    var button = event.target && event.target.closest ? event.target.closest('[data-action]') : null;
    if (!button) return;
    var action = button.dataset.action;
    if (action === 'approve') review('APPROVE');
    else if (action === 'return') openReturnDialog();
    else if (action === 'bypass-review') bypassReview();
    else if (action === 'reset-demo') resetDemo();
    else if (action === 'open-domain') openDomainDialog(button.dataset.domain);
    else if (action === 'open-signature') openSignatureDialog();
  });

  if (API) loadApiReview(); else render();
})();
