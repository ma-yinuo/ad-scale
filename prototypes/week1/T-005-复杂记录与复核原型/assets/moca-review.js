/* MoCA-B 复核表单脚本（FE2）。
   与 moca-form-scored.html 共用 moca-form.css / mmse-form.css 与 moca-data.js。
   复核报告沿用 mmse-review.html / avlt-review.html 的结构：患者基本信息、量表评分结果（逐维度得分、
   是否同意与“问题是什么”，点击维度查看提交快照）、评分复核情况、认知能力分析、综合复核意见、后续建议、
   复核人员签字（手写板）、提交历史、审计轨迹、复核结论（通过前完成清单；退回弹窗原因必填）。
   URL 带 recordId + submissionId 时通过 moca-api.js 接入 T-012 统一接口；否则为本地演示。 */
(function () {
  'use strict';

  var D = window.MOCA;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var SHARED_KEY = 'moca-t005-shared-record-v1';
  var VOICE_KEY = 'moca-t005-patient-voice-v1';

  var API = window.MOCA_API && window.MOCA_API.enabled ? window.MOCA_API : null;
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
  var PATIENT_INFO = { name: '示例患者甲', publicId: 'P-001', sex: '女', age: '72 岁', education: '小学', date: '2026-12-16', recordId: 'rec-moca-01' };
  var EDUCATION_NODE = 19; // 示例患者为小学：异常值 ≤ 19 分

  var DIMENSIONS = [
    { id: 'executive', label: '执行功能', field: 'moca_b.executive.score', max: 1 },
    { id: 'fluency', label: '词语流畅性（水果）', field: 'moca_b.fluency.score', max: 2 },
    { id: 'orientation', label: '定向', field: 'moca_b.orientation.score', max: 6 },
    { id: 'calculation', label: '计算', field: 'moca_b.calculation.score', max: 3 },
    { id: 'abstraction', label: '抽象', field: 'moca_b.abstraction.score', max: 3 },
    { id: 'recall', label: '延迟回忆', field: 'moca_b.recall.score', max: 5 },
    { id: 'perception', label: '视知觉', field: 'moca_b.perception.score', max: 3 },
    { id: 'naming', label: '命名', field: 'moca_b.naming.score', max: 4 },
    { id: 'attention_white', label: '注意·白底圆形', field: 'moca_b.attention.white.score', max: 1 },
    { id: 'attention_black', label: '注意·黑底圆形和正方形', field: 'moca_b.attention.black.score', max: 2 },
    { id: 'total', label: 'MoCA-B 总分', field: 'moca_b.total_score', max: 30 }
  ];
  var ANALYSIS_DIMENSIONS = [
    { key: 'executive', label: '执行功能' }, { key: 'immediate', label: '即刻回忆（不计分）' },
    { key: 'fluency', label: '词语流畅性（水果）' }, { key: 'orientation', label: '定向' },
    { key: 'calculation', label: '计算' }, { key: 'abstraction', label: '抽象' },
    { key: 'recall', label: '延迟回忆' }, { key: 'perception', label: '视知觉' },
    { key: 'naming', label: '命名' }, { key: 'attention', label: '注意（白底／黑底）' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: '执行功能、即刻回忆、流畅性、定向、计算、抽象、延迟回忆、视知觉、命名、注意及计时是否齐全。' },
    { key: 'rules', title: '评分规则核对', hint: '执行连线 0–1；流畅性 ≥13/8–12/≤7；定向每项 1 分；计算按付款方式数；抽象每组 1 分；延迟回忆仅自由回忆计分；视知觉/命名/注意按原表口径。' },
    { key: 'scores', title: '各项目得分核对', hint: '核对各项目人工评分与总分（0–30）；不将单个项目分视为相应认知域的表现。' },
    { key: 'abnormal', title: '异常作答', hint: '总分是否达到节点（文盲/小学 ≤19、中学 ≤22、大学 ≤24）；判定是否与判定标记一致。' }
  ];

  function blankFields() {
    var fields = {};
    D.FIELDS.forEach(function (def) {
      fields[def.id] = { value: def.type === 'CHOICES' ? [] : '', unable: false };
    });
    return fields;
  }
  function defaultSnapshotFields() {
    var f = blankFields();
    function set(id, value) { if (f[id]) f[id].value = value; }
    // 执行功能
    set('moca_b.executive.trace', '按数字 1→点阵→2→点阵…顺序连线正确，无明显错误'); set('moca_b.executive.score', '1');
    // 即刻回忆两遍
    ['01', '02', '03', '04', '05'].forEach(function (no, i) {
      set('moca_b.recall.immediate_1.word_' + no + '.mark', i < 3 ? '正确' : '错误');
      set('moca_b.recall.immediate_2.word_' + no + '.mark', i < 4 ? '正确' : '错误');
    });
    set('moca_b.recall.immediate_1.spoken', '桃花、萝卜、沙发'); set('moca_b.recall.immediate_2.spoken', '桃花、萝卜、沙发、蓝色');
    // 命名
    D.NAMING.forEach(function (item) { set('moca_b.naming.' + item.key + '.answer', item.answer); set('moca_b.naming.' + item.key + '.mark', '正确'); });
    set('moca_b.naming.score', '4');
    // 定向
    var orientAns = { time: '上午十点', weekday: '星期三', month: '十二月', year: '2026 年', place: '示例一院', city: '青岛市' };
    D.ORIENTATION.forEach(function (item) { set('moca_b.orientation.' + item.key + '.answer', orientAns[item.key]); set('moca_b.orientation.' + item.key + '.mark', '正确'); });
    set('moca_b.orientation.score', '6');
    // 延迟回忆：自由回忆 3 词（桃花、沙发、筷子）
    var freeCorrect = { '01': true, '02': false, '03': true, '04': false, '05': true };
    D.WORD_NOS.forEach(function (no) {
      set('moca_b.recall.free.word_' + no + '.mark', freeCorrect[no] ? '正确' : '错误');
      set('moca_b.recall.category.word_' + no + '.mark', freeCorrect[no] ? '错误' : '正确');
      set('moca_b.recall.choice.word_' + no + '.mark', '错误');
    });
    set('moca_b.recall.free.spoken', '桃花、沙发、筷子'); set('moca_b.recall.category.spoken', '萝卜、蓝色');
    set('moca_b.recall.choice.spoken', ''); set('moca_b.recall.score', '3');
    // 抽象：前两组正确，第三组错误
    set('moca_b.abstraction.practice', '水果');
    set('moca_b.abstraction.pair_1.answer', '交通工具'); set('moca_b.abstraction.pair_1.mark', '正确');
    set('moca_b.abstraction.pair_2.answer', '乐器'); set('moca_b.abstraction.pair_2.mark', '正确');
    set('moca_b.abstraction.pair_3.answer', '地理'); set('moca_b.abstraction.pair_3.mark', '错误');
    set('moca_b.abstraction.score', '2');
    // 流畅性 15 个词
    set('moca_b.fluency.period_1.words', '苹果、香蕉、橘子、梨');
    set('moca_b.fluency.period_2.words', '西瓜、葡萄、桃子、芒果');
    set('moca_b.fluency.period_3.words', '草莓、樱桃、柚子、荔枝');
    set('moca_b.fluency.period_4.words', '菠萝、哈密瓜、石榴');
    set('moca_b.fluency.count', '15'); set('moca_b.fluency.score', '2');
    // 视知觉 9 件
    D.PERCEPTION_OBJECTS.forEach(function (_, i) {
      var no = String(i + 1).padStart(2, '0');
      set('moca_b.perception.object_' + no + '.mark', i < 9 ? '正确' : '错误');
    });
    set('moca_b.perception.responses', '剪刀、T恤、香蕉、台灯、蜡烛、手表、杯子、叶子、钥匙');
    set('moca_b.perception.count', '9'); set('moca_b.perception.score', '3');
    // 计算 3 种方式
    f['moca_b.calculation.correct_slots'].value = ['①', '②', '③'];
    set('moca_b.calculation.responses', '10 元 + 1 元 × 3；5 元 × 2 + 1 元 × 3；1 元 × 13');
    set('moca_b.calculation.incorrect_responses', ''); set('moca_b.calculation.score', '3');
    // 注意：白底错误 1（1 分），黑底错误 3（1 分）
    set('moca_b.attention.white.read_digits', '1,5,8,3,9,2,0,3,9,4,6,2,1,6,8,7,4,6,7,5'); set('moca_b.attention.white.errors', '1'); set('moca_b.attention.white.score', '1');
    set('moca_b.attention.black.row_1.read_digits', '8,3,5,3,2,9,2,0,4,4,9,7,8,6,1,5,7,6,4'); set('moca_b.attention.black.row_2.read_digits', '3,5,8,3,9,2,0,3,9,4,0,2,1,6,8,7,4,6,7,5');
    set('moca_b.attention.black.errors', '3'); set('moca_b.attention.black.score', '1');
    // 计时与总分：1+2+6+3+2+3+3+4+1+1 = 26
    set('moca_b.started_at', '09:00'); set('moca_b.ended_at', '09:16'); set('moca_b.elapsed_seconds', '960');
    set('moca_b.total_score', '26');
    return f;
  }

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
  function sharedFields(fields) {
    var out = {};
    Object.keys(fields).forEach(function (id) {
      var f = fields[id];
      if (!f) return;
      var hasValue = !f.unable && (Array.isArray(f.value) ? f.value.length > 0 : (f.value !== '' && f.value != null));
      if (!f.unable && !hasValue) return;
      out[id] = { value: hasValue ? f.value : (Array.isArray(f.value) ? [] : ''), unable: !!f.unable };
    });
    return out;
  }
  function readPatientVoice(fieldId) {
    try {
      var raw = localStorage.getItem(VOICE_KEY);
      var map = raw ? JSON.parse(raw) : null;
      return map && map[fieldId] ? map[fieldId] : null;
    } catch (e) { return null; }
  }

  function baseline() {
    return {
      account: 'zhang', status: 'PENDING_REVIEW', revision: 3, currentSub: 'sub-01',
      reviewSeq: 0, opinion: '', opinionError: '', suggestion: '', signature: '',
      agree: {}, disagreeIssue: {}, reviewChecks: {}, analysisChecks: {},
      feedback: null, returnLink: null, lastResponse: '', demoResult: '', returnReason: '', returnReviewer: '',
      fields: defaultSnapshotFields(),
      history: [{ submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', submittedAt: '2026-12-16 10:40', submittedBy: '录入员 01（zhang）', reviewedBy: '', reason: '', reviewId: '' }],
      audit: [{ time: '2026-12-16 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3' }]
    };
  }
  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '', unable: false }; }
  function valueOf(id) { var f = state.fields[id]; return f ? (f.value == null ? '' : f.value) : ''; }
  function valueText(id) { var v = valueOf(id); return Array.isArray(v) ? v.join('、') : String(v); }
  function dimensionInfo(dim) {
    var f = fieldOf(dim.field);
    if (f.unable) return { text: '无法完成', cls: 'unable', value: null, raw: '无法完成' };
    var raw = valueText(dim.field);
    if (raw === '') return { text: '未填 / ' + dim.max, cls: 'empty', value: null, raw: '未填' };
    return { text: raw + ' / ' + dim.max, cls: 'ok', value: Number(raw), raw: raw };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    D.SCORED_REQUIRED_FIELDS.forEach(function (id) {
      total++;
      var f = fieldOf(id);
      if (f.unable || (Array.isArray(f.value) ? f.value.length > 0 : (f.value !== '' && f.value != null))) done++;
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
    if (!acc.visible) return '未获 rec-moca-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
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
  function markBadge(value, unable) {
    if (unable) return '<span class="moca-badge unable">无法完成</span>';
    if (value === '正确') return '<span class="moca-badge ok">正确</span>';
    if (value === '错误') return '<span class="moca-badge bad">错误</span>';
    return '<span class="moca-badge empty">未填</span>';
  }
  function readonlyMarkRow(fieldId, label) {
    var f = fieldOf(fieldId);
    return '<div class="moca-word-row is-readonly" data-word-row="' + fieldId + '"><span class="moca-word-name">' + escapeHtml(label) + '</span>' + markBadge(f.value, f.unable) + '</div>';
  }
  function readonlyText(label, fieldId) {
    var f = fieldOf(fieldId);
    var text = f.unable ? '无法完成' : valueText(fieldId);
    return '<div class="moca-spoken"><span class="moca-answer-kind">' + escapeHtml(label) + '</span>' +
      '<p class="moca-readonly-val moca-readonly-text' + (text === '' ? ' is-empty' : '') + '">' + escapeHtml(text || '未填') + '</p>' +
      (API ? '' : patientVoiceMiniHtml(fieldId)) + '</div>';
  }
  function patientVoiceMiniHtml(fieldId) {
    if (!D.SECTION_VOICES[fieldId] && D.fieldType(fieldId) !== 'TEXTS') return '';
    var rec = readPatientVoice(fieldId);
    if (!rec) return '';
    return '<div class="moca-stt"><span class="moca-answer-kind">患者原录音／转文字</span>' +
      (rec.dataUrl ? '<audio class="moca-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>' : '') +
      '<p class="moca-stt-text">' + escapeHtml(rec.transcript || '—') + '</p></div>';
  }
  function readonlyScoreRow(fieldId, max, hint) {
    var f = fieldOf(fieldId);
    var text = f.unable ? '无法完成' : (valueText(fieldId) === '' ? '未填' : valueText(fieldId) + ' / ' + max);
    var cls = f.unable ? 'unable' : (valueText(fieldId) === '' ? 'empty' : 'ok');
    return '<div class="moca-score-row"><span class="moca-answer-kind">' + escapeHtml(D.fieldLabel(fieldId)) + '</span>' +
      '<span class="moca-badge ' + cls + '">' + escapeHtml(text) + '</span>' +
      (hint ? '<span class="moca-helper">' + escapeHtml(hint) + '</span>' : '') + '</div>';
  }
  function roundBlock(title, body) {
    return '<div class="moca-domain-round"><div class="moca-section-head"><h3>' + title + '</h3></div>' + body + '</div>';
  }
  function readReviewTrialPlayed() {
    try { var raw = localStorage.getItem('moca-t005-trial-played-v1'); var o = raw ? JSON.parse(raw) : {}; return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; }
  }
  function immediatePanelHtml() {
    var played = readReviewTrialPlayed();
    var trials = ['immediate_1', 'immediate_2'].map(function (trial, idx) {
      var marks = D.WORD_NOS.map(function (no, wi) { return readonlyMarkRow('moca_b.recall.' + trial + '.word_' + no + '.mark', D.WORDS[wi]); }).join('');
      return roundBlock((idx === 0 ? '第一遍（不计分）' : '第二遍（不计分）') + ' · 医生录音' + (played[trial] ? '已播放（仅一次）' : '未播放'),
        '<div class="moca-word-grid">' + marks + '</div>' +
        readonlyText('实际回答（填空／患者录音）', 'moca_b.recall.' + trial + '.spoken'));
    }).join('');
    return '<section class="panel stack" id="report-immediate" aria-labelledby="immediate-title">' +
      '<div class="section-title"><h2 id="immediate-title">即刻回忆（两遍，不计分）</h2><span>提交快照原答与患者录音</span></div>' +
      trials + '<p class="hint">患者端按第一遍→第二遍顺序播放医生录音（每遍只能播放一次），两遍均以填空与患者语音录音作答；本项不计分，仅供评分与复核参考。</p></section>';
  }
  function trailPanelHtml() {
    var edges = D.readTrailEdges();
    return '<section class="panel stack" id="report-trail" aria-labelledby="trail-title">' +
      '<div class="section-title"><h2 id="trail-title">执行功能 · 患者连线图</h2><span>' +
      (edges.length ? '<span class="moca-badge ok">已同步 ' + edges.length + ' 条连线</span>' : '<span class="moca-badge empty">尚未收到患者连线</span>') +
      '</span></div>' +
      '<div class="moca-trail-wrap">' + D.trailBoardSvg(edges, {}) + '</div>' +
      '<p class="hint">连线图来自患者端（SRC-01 p30 H15 执行功能，原表连线图倒置，本页按正立方向还原）；提交快照中保留患者连线与观察记录，供复核人核对执行功能 0/1 分。</p></section>';
  }
  function dimensionDetailHtml(dimId) {
    if (dimId === 'executive') {
      return roundBlock('执行功能 · 患者连线图', '<div class="moca-trail-wrap">' + D.trailBoardSvg(D.readTrailEdges(), {}) + '</div>') +
        roundBlock('执行功能 · 连线', patientVoiceMiniHtml('moca_b.executive.trace') +
        readonlyText('执行连线作答观察', 'moca_b.executive.trace') +
        readonlyScoreRow('moca_b.executive.score', 1, '全程顺序正确为 1 分；有错误计 0 分。'));
    }
    if (dimId === 'fluency') {
      var fluencyRec = patientVoiceMiniHtml('moca-section-fluency') ||
        '<p class="moca-hint">尚未收到患者端流畅性录音／转写。</p>';
      return roundBlock('词语流畅性（水果）', '<p class="moca-hint">患者端仅保留一段 1 分钟录音及语音转写：</p>' + fluencyRec +
        readonlyScoreRow('moca_b.fluency.count', 1000, '水果计数 N') +
        readonlyScoreRow('moca_b.fluency.score', 2, 'N≥13 计 2 分；N=8–12 计 1 分；N≤7 计 0 分。'));
    }
    if (dimId === 'orientation') {
      var rows = patientVoiceMiniHtml('moca-section-orientation') + D.ORIENTATION.map(function (item) {
        return roundBlock(item.label, readonlyText('作答', 'moca_b.orientation.' + item.key + '.answer') +
          readonlyMarkRow('moca_b.orientation.' + item.key + '.mark', item.label + ' 判定'));
      }).join('');
      return rows + readonlyScoreRow('moca_b.orientation.score', 6, '正确回答一项给 1 分；时间误差在 ±2 小时内正确；星期和地点必须精确。');
    }
    if (dimId === 'calculation') {
      return roundBlock('计算 · 13 元付款', '<div class="moca-choice-grid"><span class="moca-choice-chip">正确方式原编号：' +
        escapeHtml(valueText('moca_b.calculation.correct_slots') || '未填') + '</span></div>' +
        readonlyText('13 元付款 · 实际方案', 'moca_b.calculation.responses') +
        readonlyText('错误方式原记', 'moca_b.calculation.incorrect_responses') +
        readonlyScoreRow('moca_b.calculation.score', 3, '提供 3 种计 3 分，2 种计 2 分，1 种计 1 分，未提供计 0 分。'));
    }
    if (dimId === 'abstraction') {
      var abs = readonlyText('抽象练习及提示后原话', 'moca_b.abstraction.practice') + D.ABSTRACTION.map(function (item) {
        return roundBlock(item.a + '和' + item.b, readonlyText('作答原话', 'moca_b.abstraction.' + item.key + '.answer') +
          readonlyMarkRow('moca_b.abstraction.' + item.key + '.mark', item.a + '—' + item.b + ' 判定'));
      }).join('');
      return abs + readonlyScoreRow('moca_b.abstraction.score', 3, '每组 1 分：' + D.ABSTRACTION.map(function (i) { return i.a + '/' + i.b + '：' + i.hint; }).join('；'));
    }
    function choiceSelectionsForReview() {
      var raw = null;
      try { raw = localStorage.getItem('moca-t005-choice-selections-v1'); } catch (e) { raw = null; }
      try { return raw ? (JSON.parse(raw) || {}) : {}; } catch (e) { return {}; }
    }
    if (dimId === 'recall') {
      var rec = ['immediate_1', 'immediate_2'].map(function (t) {
        return roundBlock((t === 'immediate_1' ? '即刻第一遍（不计分）' : '即刻第二遍（不计分）'),
          '<div class="moca-word-grid">' + D.WORD_NOS.map(function (no, i) { return readonlyMarkRow('moca_b.recall.' + t + '.word_' + no + '.mark', D.WORDS[i]); }).join('') + '</div>' +
          readonlyText('实际回答', 'moca_b.recall.' + t + '.spoken'));
      }).join('');
      var selForReview = choiceSelectionsForReview();
      var phases = D.RECALL_PHASES.map(function (phase) {
        if (phase.key === 'choice') {
          var qblocks = D.WORD_NOS.map(function (no, i) {
            var selected = selForReview[no] || '';
            var markId = 'moca_b.recall.choice.word_' + no + '.mark';
            var f = fieldOf(markId);
            var optsHtml = '<div class="moca-mcq-options is-static">' + phase.options[i].map(function (opt) {
              var isSel = selected === opt;
              return '<span class="moca-mcq-option' + (isSel ? ' is-selected' : '') + '">' + escapeHtml(opt) +
                (isSel ? '<em>患者选择</em>' : '') + '</span>';
            }).join('') + '</div>';
            return '<div class="moca-mcq-q moca-mcq-static" data-choice-question="' + no + '">' +
              '<p class="moca-mcq-question">第 ' + (i + 1) + ' 题：请选择刚才读过的词' +
              (selected ? '（患者选择：「' + escapeHtml(selected) + '」）' : '（患者未作答）') + '</p>' + optsHtml +
              '<div class="moca-mcq-verdict"><span class="moca-answer-kind">判断正误</span>' +
              markBadge(f.value, f.unable) + '<span class="hint">目标词：' + D.WORDS[i] + '</span></div></div>';
          }).join('');
          return roundBlock(phase.title + '（静态显示患者选择题答案后判断正误）',
            '<div class="moca-mcq-list">' + qblocks + '</div>' +
            readonlyText('实际回答（医师记录，可留空）', 'moca_b.recall.choice.spoken'));
        }
        return roundBlock(phase.title, '<div class="moca-word-grid">' + D.WORD_NOS.map(function (no, i) {
          var extra = phase.cues ? '（' + phase.cues[i] + '）' : '';
          return readonlyMarkRow('moca_b.recall.' + phase.key + '.word_' + no + '.mark', D.WORDS[i] + extra);
        }).join('') + '</div>' + readonlyText('实际回答', 'moca_b.recall.' + phase.key + '.spoken'));
      }).join('');
      return rec + phases + readonlyScoreRow('moca_b.recall.score', 5, '仅自由回忆正确词每个 1 分；分类提示与多选提示不计分。');
    }
    if (dimId === 'perception') {
      var marks = D.PERCEPTION_OBJECTS.map(function (name, i) {
        return readonlyMarkRow('moca_b.perception.object_' + String(i + 1).padStart(2, '0') + '.mark', name);
      }).join('');
      return roundBlock('视知觉 · 重叠物品', '<img class="moca-figure-img" src="assets/moca-overlap.png" alt="视知觉重叠物品图卡">' +
        '<div class="moca-word-grid">' + marks + '</div>' +
        readonlyText('重叠物体 · 实际指出的名称或功能', 'moca_b.perception.responses') +
        readonlyScoreRow('moca_b.perception.count', 10, '正确个数 N') +
        readonlyScoreRow('moca_b.perception.score', 3, 'N=9–10 计 3 分；N=6–8 计 2 分；N=4–5 计 1 分；N≤3 计 0 分。'));
    }
    if (dimId === 'naming') {
      var nam = patientVoiceMiniHtml('moca-section-naming') +
        '<div class="moca-animal-grid" style="margin-bottom:8px">' + D.NAMING.map(function (item, i) {
          return '<div class="moca-animal-card"><img class="moca-animal-img" src="assets/moca-animal-' + (i + 1) + '.png" alt="动物图 ' + (i + 1) + '"><span class="moca-figure-note">动物图 ' + (i + 1) + '</span></div>';
        }).join('') + '</div>' +
        D.NAMING.map(function (item) {
        return roundBlock('动物图 ' + (item.key.slice(-1)) + '（正确：' + item.answer + '）', readonlyText('原答', 'moca_b.naming.' + item.key + '.answer') +
          readonlyMarkRow('moca_b.naming.' + item.key + '.mark', '判定'));
      }).join('');
      return nam + readonlyScoreRow('moca_b.naming.score', 4, '每答对 1 个计 1 分。');
    }
    if (dimId === 'attention_white') {
      return roundBlock('白底 · 朗读圆形中的数字', '<p class="moca-hint">参考数列：' + D.ATTENTION_WHITE_DIGITS.join(' ') + '</p>' +
        readonlyText('朗读记录', 'moca_b.attention.white.read_digits') +
        readonlyScoreRow('moca_b.attention.white.errors', 1000, '错误数 N') +
        readonlyScoreRow('moca_b.attention.white.score', 1, '完全正确或只有一次错误计 1 分；2 个或 2 个以上错误计 0 分。'));
    }
    if (dimId === 'attention_black') {
      return roundBlock('黑底 · 朗读圆形和正方形中的数字', '<p class="moca-hint">仅朗读圆形和正方形中的数字，三角形中的数字不读；数列见附录题图。</p>' +
        readonlyText('上行 · 朗读记录', 'moca_b.attention.black.row_1.read_digits') +
        readonlyText('下行 · 朗读记录', 'moca_b.attention.black.row_2.read_digits') +
        readonlyScoreRow('moca_b.attention.black.errors', 1000, '错误数 N') +
        readonlyScoreRow('moca_b.attention.black.score', 2, '≤2 个错误计 2 分；3 个错误计 1 分；≥4 个错误计 0 分。'));
    }
    if (dimId === 'total') {
      var rows = DIMENSIONS.map(function (dim) {
        var info = dimensionInfo(dim);
        return '<div class="moca-total-list"><div><span>' + dim.label + '</span><strong>' + escapeHtml(info.raw) + '</strong></div></div>';
      }).join('');
      return roundBlock('H15 计时与总分', '<p class="moca-hint">开始时间 ' + escapeHtml(valueText('moca_b.started_at') || '未填') + ' · 结束时间 ' +
        escapeHtml(valueText('moca_b.ended_at') || '未填') + ' · 总时间 ' + escapeHtml(valueText('moca_b.elapsed_seconds') || '未填') + ' 秒</p>' +
        rows + readonlyScoreRow('moca_b.total_score', 30, '节点（异常值 ≤ 节点）：文盲／小学 19 分；中学 22 分；大学 24 分。'));
    }
    return '';
  }

  // ---------- 复核报告区块 ----------
  function basicInfoHtml() {
    var patientLine = API ? apiInfo.patient : (PATIENT_INFO.name + '（' + PATIENT_INFO.publicId + '）');
    var dateLine = API ? apiInfo.date : PATIENT_INFO.date;
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">一、患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者</td><td>' + escapeHtml(patientLine) + '</td></tr>' +
      '<tr><td>年龄</td><td>' + PATIENT_INFO.age + '</td></tr>' +
      '<tr><td>性别</td><td>' + PATIENT_INFO.sex + '</td></tr>' +
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '（节点 ≤' + EDUCATION_NODE + ' 分为异常）</td></tr>' +
      '<tr><td>评估量表</td><td>蒙特利尔认知评估基础量表（MoCA-B）· ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : 'v1') + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="moca-norm-note">节点（异常值是指小于等于节点）：文盲、小学 19 分；中学 22 分；大学 24 分。MoCA-B 的分析指标为总分，不能将单个项目分视为相应认知域的表现。</p>' +
      '</section>';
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
    var totalInfo = dimensionInfo(DIMENSIONS[DIMENSIONS.length - 1]);
    var tag = totalInfo.value != null && totalInfo.value <= EDUCATION_NODE
      ? '<span class="status pending">需要关注（总分 ≤ 节点 ' + EDUCATION_NODE + '）</span>'
      : '<span class="status done">未见明显异常</span>';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">MoCA-B 总分（分析指标为总分）</span>' +
      '<p class="mmse-report-total-value">' + (totalInfo.raw === '未填' || totalInfo.raw === '无法完成' ? '—' : totalInfo.raw) + '<span> / 30</span></p></div>' + tag + '</div>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>项目</th><th>得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击项目名称可弹出窗口，查看提交快照中的原答、判定与项目得分；对得分选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<div class="table-wrap"><table class="moca-history-table"><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p></section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="moca-section-head"><h2 id="audit-title">审计轨迹</h2><span class="moca-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="moca-audit-list">' + items + '</ul></section>';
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
    if (!ANALYSIS_DIMENSIONS.every(function (d) { return !!state.analysisChecks[d.key]; })) missing.push('认知能力分析 10 项');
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
      '<p class="hint">得分 ' + escapeHtml(dimensionInfo(dim).text) + ' · 提交快照 ' + escapeHtml(state.currentSub) + '</p>' +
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
      ['report-basic', '一、患者基本信息'], ['report-trail', '执行功能连线图'], ['report-immediate', '即刻回忆（不计分）'], ['report-scores', '二、量表评分结果'], ['report-checks', '三、评分复核情况'],
      ['report-analysis', '四、认知能力分析'], ['review-panel', '五、综合复核意见'], ['report-suggestion', '六、后续建议'],
      ['report-signature', '七、复核人员签字'], ['report-history', '提交历史'], ['report-audit', '审计轨迹'], ['report-approve', '复核结论']
    ].map(function (item) { return '<a href="#' + item[0] + '">' + escapeHtml(item[1]) + '</a>'; }).join('');
    var totals = DIMENSIONS.map(function (dim) {
      var info = dimensionInfo(dim);
      return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.raw) + '</strong></div>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p><p class="hint">快照必填字段 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="MoCA-B 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>各项目得分</h3><div class="moca-total-list">' + totals + '</div>' +
      '<p class="hint mmse-cutoff-hint">节点（≤ 节点为异常）：文盲／小学 19 · 中学 22 · 大学 24。</p></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 MoCA-B 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MoCA-B 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-moca-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('蒙特利尔认知评估基础量表（MoCA-B）', 'MoCA-B 复核 · 提交快照只读展示与复核报告', statusBadgeHtml());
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
    html += '<div class="workspace"><div class="stack mmse-report moca-report">' +
      basicInfoHtml() + trailPanelHtml() + immediatePanelHtml() + scorePanelHtml(canReview) + reviewChecksPanelHtml(canReview) + analysisPanelHtml(canReview) +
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
    var acc = account();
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
    var fields = blankFields();
    (entryLists || []).forEach(function (list) {
      (list || []).forEach(function (entry) {
        if (!entry || !fields[entry.fieldId]) return;
        var f = fields[entry.fieldId];
        if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = D.fieldType(entry.fieldId) === 'CHOICES' ? [] : ''; }
        else if (entry.answerState === 'ANSWERED' && entry.value != null) {
          if (Array.isArray(entry.value) && D.fieldType(entry.fieldId) !== 'CHOICES') f.value = entry.value.join('、');
          else f.value = Array.isArray(entry.value) ? entry.value.slice() : String(entry.value);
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
        state.fields[id].value = shared.fields[id].value == null ? (D.fieldType(id) === 'CHOICES' ? [] : '') : shared.fields[id].value;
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
