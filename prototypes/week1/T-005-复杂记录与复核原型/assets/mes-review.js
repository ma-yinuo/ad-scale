/* MES（H8 记忆与执行功能量表）复核表单脚本（FE2）。
   与 mes-form-scored.html 共用 mes-form.css / mmse-form.css 与 mes-data.js。
   复核报告沿用 mmse-review.html / avlt-review.html / moca-review.html 的结构：
   患者基本信息、量表评分结果（学习回忆 / 短延迟 / 长延迟 / 厨房物品流畅性 / 拍指两项 / 手指结构 / MES 总分，
   是否同意与“问题是什么”，点击项目查看提交记录）、评分复核情况、认知能力分析、综合复核意见、后续建议、
   复核人员签字（手写板）、提交历史、审计轨迹、复核结论（通过前完成清单；退回弹窗原因必填）。
   URL 带 recordId + submissionId 时通过 mes-api.js 接入 T-012 统一接口；否则为本地演示。 */
(function () {
  'use strict';

  var D = window.MES;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var SHARED_KEY = D.KEYS.shared;
  var VOICE_KEY = D.KEYS.voice;
  var VIDEO_KEY = D.KEYS.video;
  var TOTAL_FIELD = D.TOTAL_FIELD;

  var API = window.MES_API && window.MES_API.enabled ? window.MES_API : null;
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
  var PATIENT_INFO = {
    name: '示例患者甲', publicId: 'P-001', sex: '女', age: '72 岁', education: '大学',
    date: '2026-12-16', recordId: 'rec-mes-01'
  };
  var THRESHOLD = D.SCALE.threshold; // 75
  var NORM_NOTE = '节点：界值：所有教育程度 75 分（按原表记录，仅参考提示，异常判定由复核者核定）。';

  var DIMENSIONS = [
    { id: 'recall_learning', label: '学习回忆（N1–N3）', fields: ['mes.recall_1.score', 'mes.recall_2.score', 'mes.recall_3.score'], max: 30 },
    { id: 'recall_4', label: '短延迟回忆（N4）', fields: ['mes.recall_4.score'], max: 10 },
    { id: 'recall_5', label: '长延迟回忆（N5）', fields: ['mes.recall_5.score'], max: 10 },
    { id: 'fluency', label: '厨房物品流畅性', fields: ['mes.fluency.score'], max: 10 },
    { id: 'conflict', label: '拍指（1）矛盾刺激', fields: ['mes.conflict.score'], max: 10 },
    { id: 'go_no_go', label: '拍指（2）敲-不敲', fields: ['mes.go_no_go.score'], max: 10 },
    { id: 'motor', label: '手指结构', fields: ['mes.motor.score'], max: 20 },
    { id: 'total', label: 'MES 总分', fields: [TOTAL_FIELD], max: 100 }
  ];
  var ANALYSIS_DIMENSIONS = [
    { key: 'memory', label: '记忆（学习与延迟回忆 N1–N5）' },
    { key: 'exec', label: '执行（拍指 矛盾刺激／敲-不敲）' },
    { key: 'fluency', label: '语言流畅性（厨房物品）' },
    { key: 'motor', label: '手指结构（动作序列）' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: 'N1–N3 学习、N4 短延迟、N5 长延迟、厨房物品流畅性、拍指两项（各 15 拍应答与判定、耗时）、手指结构（5 动作×左右手各次观察与评分）与 MES 总分是否齐全。' },
    { key: 'rules', title: '评分规则核对', hint: '每个要点完全正确得 1 分、次序颠倒不扣分；流畅性正确举例一个 1 分、封顶 10 分；拍指满分 10 分、每错扣 1 分、扣完为止；手指结构 2 分=首次正确／1 分=第二次正确／0 分=两次均错；缺项留空不自动补 0。' },
    { key: 'scores', title: '得分核对', hint: '核对各小结与 MES 总分（0–100，留存人工总分）；参考界值：所有教育程度 75 分（按原表记录，仅参考提示）。' },
    { key: 'abnormal', title: '异常作答', hint: '左右手、两次尝试与无法完成状态独立保存；单侧无法施测时保留另一侧评分，含手部缺项时暂缓自动汇总。' }
  ];

  function blankFields() {
    var fields = {};
    D.ALL_FIELDS.forEach(function (id) { fields[id] = { value: '', value2: '', unable: false, emptyList: false }; });
    return fields;
  }
  function bit(n) { return String(n); }
  function setUnit(f, roundKey, idx, val) { f[D.unitField(roundKey, pad(idx))].value = String(val); }
  // 演示记录：N1=7、N2=9、N3=10、N4=8、N5=7、流畅性=8、矛盾刺激=9、敲-不敲=8、手指结构=16 → MES 总分 82
  function defaultSnapshotFields() {
    var f = blankFields();
    function fullSentence() { return '李小明有2只灰色的小狗，住在永安县河西镇58号'; }
    // N1：要点 1–7 正确、8–10 未得分 → 7 分
    for (var i = 1; i <= 10; i++) setUnit(f, 'recall_1', i, i <= 7 ? 1 : 0);
    f['mes.recall_1.score'].value = '7';
    f['mes.recall_1.spoken'].value = '李、小明、有2只灰色的小狗，住在永安县河西镇';
    // N2：要点 1–7、9、10 正确、8 未得分 → 9 分
    for (i = 1; i <= 10; i++) setUnit(f, 'recall_2', i, i === 8 ? 0 : 1);
    f['mes.recall_2.score'].value = '9';
    f['mes.recall_2.spoken'].value = fullSentence();
    // N3：10 分
    for (i = 1; i <= 10; i++) setUnit(f, 'recall_3', i, 1);
    f['mes.recall_3.score'].value = '10';
    f['mes.recall_3.spoken'].value = fullSentence();
    // N4：要点 1–6、8、10 正确 → 8 分
    for (i = 1; i <= 10; i++) setUnit(f, 'recall_4', i, (i <= 6 || i === 8 || i === 10) ? 1 : 0);
    f['mes.recall_4.score'].value = '8';
    f['mes.recall_4.spoken'].value = fullSentence();
    // N5：要点 1–7 正确 → 7 分
    for (i = 1; i <= 10; i++) setUnit(f, 'recall_5', i, i <= 7 ? 1 : 0);
    f['mes.recall_5.score'].value = '7';
    f['mes.recall_5.spoken'].value = '李小明有2只灰色的小狗，住在永安县';
    // 厨房物品流畅性：10 个词，评定者核定得 8 分
    f[D.FLUENCY.wordsField].value = '锅、碗、勺子、筷子、菜刀、砧板、冰箱、电饭煲、水壶、微波炉';
    f[D.FLUENCY.scoreField].value = '8';
    // 拍指：按原文 15 拍序列填应答，参考判定由期望应答推定；矛盾刺激错 1 拍（9 分）、敲-不敲错 2 拍（8 分）
    D.TAPPING.forEach(function (t, ti) {
      var wrongIdx = ti === 0 ? [7] : [4, 11];
      f['mes.' + t.key + '.elapsed_seconds'].value = ti === 0 ? '55' : '48';
      t.sequence.forEach(function (stim, idx) {
        var no = pad(idx + 1);
        var exp = t.expected(stim);
        var wrong = wrongIdx.indexOf(idx + 1) >= 0;
        f[D.tapResponseField(t.key, no)].value = String(wrong ? (exp === 0 ? 1 : stim) : exp);
        f[D.tapErrorField(t.key, no)].value = wrong ? '错误' : '正确';
      });
      f['mes.' + t.key + '.score'].value = ti === 0 ? '9' : '8';
    });
    // 手指结构：右手 2,2,2,1,2 = 9；左手 2,1,2,0,2 = 7 → 16 分
    var motorScores = { right: [2, 2, 2, 1, 2], left: [2, 1, 2, 0, 2] };
    D.MOTOR_ACTIONS.forEach(function (a, ai) {
      D.SIDES.forEach(function (s) {
        var sv = motorScores[s.key][ai];
        f[D.motorScoreField(a.key, s.key)].value = String(sv);
        if (sv === 2) {
          f[D.motorAttemptsField(a.key, s.key)].value = '第 1 次动作次序与手势正确';
        } else if (sv === 1) {
          f[D.motorAttemptsField(a.key, s.key)].value = '第 1 次手势不完整';
          f[D.motorAttemptsField(a.key, s.key)].value2 = '第 2 次动作次序与手势正确';
        } else {
          f[D.motorAttemptsField(a.key, s.key)].value = '两次动作均未正确完成';
        }
      });
    });
    f['mes.motor.score'].value = '16';
    f[TOTAL_FIELD].value = '82';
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
      if (!f.unable && !f.emptyList && (f.value === '' || f.value == null) && (f.value2 === '' || f.value2 == null)) return;
      out[id] = { value: f.value == null ? '' : f.value, value2: f.value2 == null ? '' : f.value2, unable: !!f.unable, emptyList: !!f.emptyList };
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
      audit: [{ time: '2026-12-16 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3（MES 总分 82 分）' }]
    };
  }
  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '', value2: '', unable: false, emptyList: false }; }
  function valueText(id) {
    var f = fieldOf(id);
    var v = f.value;
    if (Array.isArray(v)) return D.wordsText(v);
    var txt = v == null ? '' : String(v);
    if (f.value2) txt = txt ? (txt + '；' + f.value2) : String(f.value2);
    return txt;
  }
  function numericField(id) {
    var f = fieldOf(id);
    if (!f || f.unable) return null;
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '' || !/^\d+$/.test(raw)) return null;
    return Number(raw);
  }
  function scoreText(id) {
    var f = fieldOf(id);
    if (f.unable) return '无法完成';
    var n = numericField(id);
    return n === null ? '未填' : String(n);
  }
  function dimensionInfo(dim) {
    var parts = dim.fields.map(fieldOf);
    if (parts.every(function (f) { return f.unable; })) return { text: '无法完成', raw: '无法完成', value: null };
    var vals = dim.fields.map(numericField);
    if (vals.some(function (v) { return v === null; })) return { text: '未填', raw: '未填', value: null };
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    return { text: sum + ' / ' + dim.max, raw: String(sum), value: sum };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    D.SCORED_REQUIRED_FIELDS.forEach(function (id) {
      total++;
      var f = fieldOf(id);
      if (f.unable || String(f.value == null ? '' : f.value).trim() !== '') done++;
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
    if (!acc.visible) return '未获 rec-mes-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
    if (!acc.hasReview) return '有效操作 READ，无 REVIEW：复核按钮不可用；直接调用复核接口返回 403 FORBIDDEN。';
    if (state.status === 'PENDING_REVIEW') return '有效操作 READ / REVIEW：可查看提交记录 ' + state.currentSub + '，完成复核报告后通过或带原因退回。';
    if (state.status === 'RETURNED') return '记录已退回：复核结论唯一，重复复核返回 409；录入方可在评分端继续修改并重新提交。';
    return '记录已通过：只读查看提交记录与复核结论。';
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
      '<div class="row">' +
      (!acc.hasReview && acc.visible && state.status === 'PENDING_REVIEW' ? '' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置</button></div></div></section>';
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
      '<div><dt>提交时版本号</dt><dd class="code">' + escapeHtml(String(snap.revision != null ? snap.revision : '—')) + '</dd></div>' +
      '<div><dt>当前版本号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>提交人 / 时间</dt><dd>' + escapeHtml(snap.submittedBy) + ' · ' + escapeHtml(snap.submittedAt) + '</dd></div>' +
            '<div><dt>复核账号</dt><dd>' + escapeHtml(acc.accountName) + '（' + escapeHtml(acc.key) + '）</dd></div>' +
      '</dl></section>';
  }
  function canReviewNow() { return account().visible && account().hasReview && state.status === 'PENDING_REVIEW'; }

  // ---------- 只读渲染辅助 ----------
  function markBadge(value, unable) {
    if (unable) return '<span class="mes-badge unable">无法完成</span>';
    if (value === '1') return '<span class="mes-badge ok">正确 1</span>';
    if (value === '0') return '<span class="mes-badge bad">0 分</span>';
    return '<span class="mes-badge empty">未评</span>';
  }
  function readonlyValueText(label, fieldId) {
    var f = fieldOf(fieldId);
    var text = f.unable ? '无法完成' : valueText(fieldId);
    return '<div class="mes-spoken"><span class="mes-answer-kind">' + escapeHtml(label) + '</span>' +
      '<p class="mes-readonly-val' + (text === '' ? ' is-empty' : '') + '">' + escapeHtml(text || '未填') + '</p></div>';
  }
  function readonlyScoreRow(fieldId, label, hint) {
    var f = fieldOf(fieldId);
    var text = f.unable ? '无法完成' : (numericField(fieldId) === null ? '未填' : String(numericField(fieldId)));
    var cls = f.unable ? 'unable' : (numericField(fieldId) === null ? 'empty' : 'ok');
    return '<div class="mes-score-row"><span class="mes-answer-kind">' + escapeHtml(label || D.fieldLabel(fieldId)) + '</span>' +
      '<span class="mes-badge ' + cls + '">' + escapeHtml(text) + '</span>' +
      (hint ? '<span class="mes-helper">' + escapeHtml(hint) + '</span>' : '') + '</div>';
  }
  function patientVoiceMiniHtml(fieldId) {
    var rec = readPatientVoice(fieldId);
    if (!rec) return '';
    return '<div class="mes-stt"><span class="mes-answer-kind">患者原录音／转文字</span>' +
      (rec.dataUrl ? '<audio class="mes-voice-audio" controls preload="none" src="' + escapeHtml(rec.dataUrl) + '"></audio>' : '') +
      '<p class="mes-stt-text">' + escapeHtml(rec.transcript || '—') + '</p></div>';
  }
  function readPatientVideo(id) {
    if (API) {
      var attachment = submittedVideos[id];
      return attachment ? { dataUrl: '/api/attachments/' + encodeURIComponent(attachment) + '/content' } : null;
    }
    try {
      var raw = localStorage.getItem(VIDEO_KEY);
      var map = raw ? JSON.parse(raw) : null;
      return map && typeof map === 'object' && map[id] ? map[id] : null;
    } catch (e) { return null; }
  }
  function patientVideoReviewHtml(id, title) {
    var rec = readPatientVideo(id);
    if (!rec) return '<div class="mes-patient-video is-empty"><span class="mes-answer-kind">' + escapeHtml(title) + '</span><span class="hint">患者端尚未提交视频</span></div>';
    var src = rec.dataUrl || '';
    return '<div class="mes-patient-video"><span class="mes-answer-kind">' + escapeHtml(title) + '</span>' +
      (src ? '<video class="mmse-patient-video" controls preload="metadata" playsinline src="' + escapeHtml(src) + '"></video>' : '<span class="hint">患者已提交视频：' + escapeHtml(rec.name || '') + '</span>') +
      (rec.source ? '<span class="hint mes-patient-video-meta">' + escapeHtml(rec.source + (rec.savedAt ? ' · ' + rec.savedAt : '')) + '</span>' : '') + '</div>';
  }
  function roundBlock(title, body) {
    return '<div class="mes-domain-round"><div class="mes-section-head"><h3>' + title + '</h3></div>' + body + '</div>';
  }
  function recallRoundDetail(r) {
    var spokenId = D.recallField(r.key, 'spoken');
    var units = '<div class="mes-unit-grid">' + D.UNITS.map(function (u) {
      var uid = D.unitField(r.key, u.no);
      var f = fieldOf(uid);
      return '<div class="mes-unit-row"><span class="mes-unit-name"><span class="mes-no">' + u.no + '</span>' + escapeHtml(u.text) + '</span>' +
        markBadge(String(f.value || ''), f.unable) + '</div>';
    }).join('') + '</div>';
    return roundBlock(r.code + ' ' + escapeHtml(r.title) + '（回合得分：' + escapeHtml(scoreText(D.recallField(r.key, 'score'))) + ' 分）',
      readonlyValueText('实际复述（按原话记录）', spokenId) + patientVoiceMiniHtml(spokenId) + units +
      readonlyScoreRow(D.recallField(r.key, 'score'), r.code + ' 回合得分', '每个要点完全正确得 1 分，满分 10 分；要点次序颠倒不扣分。'));
  }
  function tappingDetail(t) {
    var rows = t.sequence.map(function (stim, i) {
      var no = pad(i + 1);
      var errId = D.tapErrorField(t.key, no);
      var respId = D.tapResponseField(t.key, no);
      var f = fieldOf(errId);
      var exp = t.expected(stim);
      var badge;
      if (f.unable) badge = '<span class="mes-badge unable">无法完成</span>';
      else if (f.value === '正确') badge = '<span class="mes-badge ok">正确</span>';
      else if (f.value === '错误') badge = '<span class="mes-badge bad">错误</span>';
      else badge = '<span class="mes-badge empty">未标</span>';
      var resp = fieldOf(respId);
      var respText = resp.unable ? '无法完成' : (String(resp.value || '').trim() === '' ? '未填' : String(resp.value));
      return '<tr><td class="code">' + (i + 1) + '</td><td>' + stim + '</td><td class="code">' + (exp === 0 ? '不敲（0）' : '敲 ' + exp + ' 次') + '</td><td>' + escapeHtml(respText) + '</td><td>' + badge + '</td></tr>';
    }).join('');
    return roundBlock(escapeHtml(t.title),
      patientVideoReviewHtml('mes.' + t.key + '.video', t.title + ' · 患者端视频') +
      readonlyScoreRow('mes.' + t.key + '.elapsed_seconds', '耗时（秒）', '说明要求记录耗时') +
      readonlyScoreRow('mes.' + t.key + '.score', t.title + '得分', '满分 10 分，每错扣 1 分，最低 0 分。') +
      '<div class="mes-tap-wrap"><table class="mes-tap-table"><thead><tr><th>拍</th><th>主试敲击</th><th>应答参考</th><th>受试者敲击（次）</th><th>是否错误</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">' + escapeHtml(t.rule + ' ' + t.hint) + '</p>');
  }
  function motorDetail() {
    var blocks = D.MOTOR_ACTIONS.map(function (a, i) {
      var sides = D.SIDES.map(function (s) {
        var attId = D.motorAttemptsField(a.key, s.key);
        var scId = D.motorScoreField(a.key, s.key);
        var f = fieldOf(attId);
        var obs = [];
        if (f.value) obs.push('第 1 次：' + f.value);
        if (f.value2) obs.push('第 2 次：' + f.value2);
        if (f.unable) obs.push('无法完成');
        return '<div class="mes-readonly-list"><div><span class="mes-no">' + s.label + '</span>' +
          '<span><strong>' + escapeHtml(scoreText(scId)) + ' 分</strong>（2=首次正确；1=第二次正确；0=两次均错）' +
          (obs.length ? ' · ' + escapeHtml(obs.join('；')) : ' · 未记录观察') + '</span></div></div>';
      }).join('');
      return '<div class="mes-motor-block"><h3>' + (i + 1) + '. ' + escapeHtml(a.title) + '</h3>' +
        '<p class="mes-motor-desc">' + escapeHtml(a.desc) + '</p>' + sides + '</div>';
    }).join('');
    return roundBlock(D.MOTOR_TITLE + '（' + escapeHtml(scoreText('mes.motor.score')) + ' 分）', patientVideoReviewHtml('mes.motor.video', '手指结构 · 患者端视频') + blocks);
  }
  function dimensionDetailHtml(dimId) {
    if (dimId === 'recall_learning') {
      return D.RECALL_ROUNDS.slice(0, 3).map(recallRoundDetail).join('');
    }
    if (dimId === 'recall_4') return recallRoundDetail(D.RECALL_ROUNDS[3]);
    if (dimId === 'recall_5') return recallRoundDetail(D.RECALL_ROUNDS[4]);
    if (dimId === 'fluency') {
      var wid = D.FLUENCY.wordsField;
      var f = fieldOf(wid);
      var words = D.parseWords(f.value);
      var body = f.unable ? '<p class="mes-readonly-val is-empty">无法完成</p>'
        : (f.emptyList && !words.length ? '<p class="mes-readonly-val">空列表 []（确定无作答词）</p>'
          : (words.length ? '<div class="mes-words-chips">' + words.map(function (w, i) { return '<span class="mes-word-chip"><i>' + (i + 1) + '</i>' + escapeHtml(w) + '</span>'; }).join('') + '</div>'
            : '<p class="mes-readonly-val is-empty">未填</p>'));
      return roundBlock('厨房物品流畅性（30 秒）',
        patientVoiceMiniHtml(wid) +
        '<div class="mes-spoken"><span class="mes-answer-kind">厨房物品·30 秒按序记录</span>' + body + '</div>' +
        readonlyScoreRow(D.FLUENCY.scoreField, '厨房物品流畅性得分', '正确举例一个 1 分，满分 10 分（由评定者判断举例是否正确）。'));
    }
    if (dimId === 'conflict') return tappingDetail(D.TAPPING[0]);
    if (dimId === 'go_no_go') return tappingDetail(D.TAPPING[1]);
    if (dimId === 'motor') return motorDetail();
    if (dimId === 'total') {
      var rows = DIMENSIONS.slice(0, -1).map(function (dim) {
        var info = dimensionInfo(dim);
        return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.raw) + '</strong></div>';
      }).join('');
      return roundBlock('MES 总分（' + escapeHtml(scoreText(TOTAL_FIELD)) + ' / 100）',
        '<div class="mes-total-list">' + rows + '</div>' +
        readonlyScoreRow(TOTAL_FIELD, 'MES 总分（留存人工总分）', '含手部缺项时暂缓自动汇总。') +
        '<p class="mes-ref-note">' + escapeHtml(NORM_NOTE) + '</p>');
    }
    return '';
  }

  // ---------- 复核报告区块 ----------
  function basicInfoHtml() {
    var patientLine = API ? apiInfo.patient : (PATIENT_INFO.name + '（' + PATIENT_INFO.publicId + '）');
    var dateLine = API ? apiInfo.date : PATIENT_INFO.date;
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者</td><td>' + escapeHtml(patientLine) + '</td></tr>' +
      '<tr><td>年龄</td><td>' + PATIENT_INFO.age + '</td></tr>' +
      '<tr><td>性别</td><td>' + PATIENT_INFO.sex + '</td></tr>' +
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '</td></tr>' +
      '<tr><td>评估量表</td><td>记忆与执行功能量表（memory and execution scales，MES）· ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : 'v1') + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="mes-ref-note">' + escapeHtml(NORM_NOTE) + '七项评分：学习回忆（N1–N3）、厨房物品流畅性、拍指（矛盾刺激／敲-不敲）、短延迟回忆（N4）、手指结构、长延迟回忆（N5）与总分。</p>' +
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
    var totalDim = DIMENSIONS[DIMENSIONS.length - 1];
    var totalInfo = dimensionInfo(totalDim);
    var tag = totalInfo.value != null && totalInfo.value < THRESHOLD
      ? '<span class="status pending">总分低于界值 ' + THRESHOLD + '（参考）</span>'
      : '<span class="status done">总分不低于界值 ' + THRESHOLD + '</span>';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">MES 总分（留存人工总分）</span>' +
      '<p class="mmse-report-total-value">' + (totalInfo.value == null ? '—' : escapeHtml(String(totalInfo.value))) + '<span> / 100</span></p></div>' + tag + '</div>' +
      '<p class="hint">界值：所有教育程度 75 分（按原表记录，仅参考提示）。各小结与总分为人工记录；含手部缺项时暂缓自动汇总。</p>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>项目</th><th>记录／得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击项目名称可弹出窗口，查看提交记录中的要点评分、实际复述、拍指应答与判定、手指结构观察与患者原录音；对结果选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<h2 id="checks-title">评分复核情况</h2><div>' + REVIEW_ASPECTS.map(function (aspect) {
        return '<div class="mmse-check-row"><div class="mmse-check-label"><strong>' + aspect.title + '</strong><span class="hint">' + aspect.hint + '</span></div>' +
          '<div class="mmse-check-options">' + gradedOptionsHtml('review-check-' + aspect.key, 'data-review-check', aspect.key, REVIEW_LEVELS, state.reviewChecks[aspect.key] || '', canReview) + '</div></div>';
      }).join('') + '</div></section>';
  }
  function analysisPanelHtml(canReview) {
    return '<section class="panel stack" id="report-analysis" aria-labelledby="analysis-title">' +
      '<h2 id="analysis-title">认知能力分析</h2><div>' + ANALYSIS_DIMENSIONS.map(function (dim) {
        return '<div class="mmse-check-row"><div class="mmse-check-label"><strong>' + escapeHtml(dim.label) + '</strong></div>' +
          '<div class="mmse-check-options">' + gradedOptionsHtml('analysis-' + dim.key, 'data-analysis', dim.key, ANALYSIS_LEVELS, state.analysisChecks[dim.key] || '', canReview) + '</div></div>';
      }).join('') + '</div></section>';
  }
  function opinionPanelHtml(acc, canReview) {
    var snap = currentSnapshot();
    return '<section class="panel stack" id="review-panel" aria-labelledby="review-title">' +
      '<h2 id="review-title">综合复核意见</h2>' +
      '<label class="field" for="review-opinion">请复核者填写' +
      '<textarea id="review-opinion" rows="4" placeholder="请填写综合复核意见"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.opinion) + '</textarea></label>' +
      (state.opinionError ? '<p class="field-error" id="opinion-error">' + escapeHtml(state.opinionError) + '</p>' : '') +
      (state.status === 'APPROVED' ? '<p class="notice ok">已通过：复核结论 ' + escapeHtml(snap.reviewId || '') + '，提交记录 ' + escapeHtml(snap.submissionId || '') + ' 已通过，记录只读。</p>' : '') +
      (state.status === 'RETURNED' ? '<p class="notice error">已退回：' + escapeHtml(state.returnReason || snap.reason || '') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '；录入方重新打开同一份记录可继续修改并重新提交。</p>' : '') +
      '</section>';
  }
  function suggestionPanelHtml(canReview) {
    return '<section class="panel stack" id="report-suggestion" aria-labelledby="suggestion-title">' +
      '<h2 id="suggestion-title">后续建议</h2>' +
      '<label class="field" for="review-suggestion">请复核者填写' +
      '<textarea id="review-suggestion" rows="4" placeholder="请填写后续建议（选填）"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.suggestion) + '</textarea></label></section>';
  }
  function signaturePanelHtml(acc, canReview) {
    var signed = !!state.signature;
    return '<section class="panel stack" id="report-signature" aria-labelledby="sig-title">' +
      '<h2 id="sig-title">复核人员签字</h2>' +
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
      '<div class="table-wrap"><table class="mes-history-table"><thead><tr><th>提交版本</th><th>版本号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p></section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="mes-section-head"><h2 id="audit-title">审计轨迹</h2><span class="mes-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="mes-audit-list">' + items + '</ul></section>';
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
      '<p class="hint">点「退回」后填写退回原因并确认（去除首尾空白后必填，1–1000 字符）。</p></div>' +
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
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>' + escapeHtml(dim.label) + ' · 提交记录内容</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-action="close-domain">关闭</button></div>' +
      '<p class="hint">记录／得分 ' + escapeHtml(dimensionInfo(dim).text) + ' · 提交记录 ' + escapeHtml(state.currentSub) + '</p>' +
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
      ['report-basic', '患者基本信息'], ['report-scores', '量表评分结果'], ['report-checks', '评分复核情况'],
      ['report-analysis', '认知能力分析'], ['review-panel', '综合复核意见'], ['report-suggestion', '后续建议'],
      ['report-signature', '复核人员签字'], ['report-history', '提交历史'], ['report-audit', '审计轨迹'], ['report-approve', '复核结论']
    ].map(function (item) { return '<a href="#' + item[0] + '">' + escapeHtml(item[1]) + '</a>'; }).join('');
    var totals = DIMENSIONS.map(function (dim) {
      var info = dimensionInfo(dim);
      return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.text) + '</strong></div>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p><p class="hint">记录核心得分项 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="MES 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>各部分得分与 MES 总分</h3><div class="mes-total-list">' + totals + '</div>' +
      '<p class="hint mmse-cutoff-hint">节点（界值）：所有教育程度 75 分；含手部缺项时暂缓自动汇总。</p></div>' +
      '<nav class="section-links" aria-label="复核内容">' + links + '</nav>' +
      '' +
      (state.lastResponse ? '' : '') +
      (state.demoResult ? '' : '') +
      '</aside>';
  }

  // ---------- 渲染 ----------
  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 MES 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MES 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '', '');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-mes-01 的读取授权，复核页面不显示任何患者信息。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('记忆与执行功能量表（MES）', '', statusBadgeHtml());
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
    html += '<div class="workspace"><div class="stack mmse-report mes-report">' +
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
        state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与版本号不变。' };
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
      state.feedback = { type: 'error', text: '退回被拦截：422 VALIDATION_FAILED，状态与版本号保持 待复核／' + state.revision + '，补填原因后可重试。' };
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
    var reviewId = 'rev-' + pad(state.reviewSeq);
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
  function pad(n) { return String(n).padStart(2, '0'); }
  function bypassReview() {
    var acc = account();
    var path = '/api/scale-records/' + (API ? API.recordId : PATIENT_INFO.recordId) + '/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: 'APPROVE' };
    state.lastResponse = '';
    state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) + '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
    state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与版本号不变。' };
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
  function applyApiAnswers(entryLists) {
    var fields = blankFields();
    (entryLists || []).forEach(function (list) {
      (list || []).forEach(function (entry) {
        if (!entry || !fields[entry.fieldId]) return;
        var f = fields[entry.fieldId];
        if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; f.value2 = ''; f.emptyList = false; }
        else if (entry.answerState === 'ANSWERED' && entry.value != null) {
          setFieldFromApi(f, entry.fieldId, entry.value);
          f.unable = false;
        }
      });
    });
    state.fields = fields;
  }
  var submittedVideos = {};
  function applyApiRecord(detail, snapshot) {
    submittedVideos = {};
    ((snapshot && snapshot.answers) || []).forEach(function (entry) {
      if (entry.answerState === 'ANSWERED' && typeof entry.value === 'string') {
        submittedVideos[entry.fieldId] = entry.value;
      }
    });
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
      note: '生成记录 ' + state.currentSub + '，状态 ' + (detail.status || '—') + '，revision ' + state.revision
    }];
    if (review) {
      state.audit.push({
        time: review.reviewedAt || '—', who: review.reviewedBy || '—',
        action: review.decision === 'APPROVE' ? '复核通过' : '复核退回',
        note: (review.reason ? '原因：' + review.reason + '；' : '') + '生成复核结论 ' + (review.reviewId || '—')
      });
    }
    if (snapshot) applyApiAnswers([snapshot.answers, snapshot.scores]);
    else { applyApiAnswers([detail.answers, detail.scores]); state.feedback = { type: 'info', text: '未找到提交记录（缺少 submissionId）：当前展示记录草稿内容；请从评估历史打开待复核记录。' }; }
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
        state.fields[id].value2 = shared.fields[id].value2 == null ? '' : shared.fields[id].value2;
        state.fields[id].unable = !!shared.fields[id].unable;
        state.fields[id].emptyList = !!shared.fields[id].emptyList;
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
