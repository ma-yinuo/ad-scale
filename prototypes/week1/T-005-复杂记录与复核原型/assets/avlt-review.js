/* AVLT-H（听觉词汇学习测验）复核表单脚本（FE2）。
   与 avlt-form-scored.html 共用 avlt-form.css / mmse-form.css 与 avlt-data.js，风格与登录页／医生工作台一致。
   复核报告按 mmse-review.html 的复核结构：患者基本信息、量表评分结果（逐维度同意/问题）、
   评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计、复核结论。
   URL 带 recordId + submissionId 时通过 avlt-api.js 接入统一接口（GET 提交快照 + POST review）；
   否则保持浏览器本地演示。退回原因去除首尾空白后必填；重复复核返回 409。 */
(function () {
  'use strict';

  var D = window.AVLT;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, pad = D.pad;
  var ROUNDS = D.ROUNDS;
  var ROUND_KEYS = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7'];
  var REPORTED = D.REPORTED_FIELD;
  var SHARED_KEY = 'avlt-t005-shared-record-v1';

  // 统一接口模式：URL 带 recordId（及 submissionId）时启用 T-012 / scale-records 真实接口
  var API = window.AVLT_API && window.AVLT_API.enabled ? window.AVLT_API : null;
  var apiLoading = !!API, apiError = '';
  var apiAccount = { key: 'api', accountName: '当前账号', role: '当前登录账号', hasReview: false, hasEdit: false, hasSubmit: false, visible: true };
  var apiInfo = { patient: '—', date: '—', record: '', submittedBy: '—', submittedAt: '—', scaleVersion: '', ruleVersion: '' };

  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var WORKBENCH_URL = WORKBENCH_BASE + '&screen=review-queue';
  function workbenchUrl(screen) { return WORKBENCH_BASE + '&screen=' + screen; }
  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  var ACCOUNTS = {
    zhang: { key: 'zhang', accountName: '录入员 01', role: '医务人员 · 示例一院', hasReview: true, hasEdit: true, hasSubmit: true, visible: true },
    staff_mmse: { key: 'staff_mmse', accountName: '录入员 02', role: '医务人员 · 示例一院', hasReview: false, hasEdit: false, hasSubmit: false, visible: true },
    li: { key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院', hasReview: false, hasEdit: false, hasSubmit: false, visible: false }
  };

  var PATIENT_INFO = {
    name: '示例患者甲', publicId: 'P-001', sex: '女', age: '72 岁', education: '小学',
    date: '2026-12-16', recordId: 'rec-avlt-01', scaleVersion: 'v1', ruleVersion: 'ad-course-avlt-v1', examiner: '录入员 01（zhang）'
  };

  // 复核报告维度：即刻回忆 N1–N3 合并为一项，其余各轮单列，H3 表头得分人工记录
  var DIMENSIONS = [
    { id: 'immediate', label: '即刻回忆（N1–N3）', keys: ['n1', 'n2', 'n3'], max: 36 },
    { id: 'n4', label: '5 分钟延迟回忆（N4）', keys: ['n4'], max: 12 },
    { id: 'n5', label: '20 分钟延迟回忆（N5）', keys: ['n5'], max: 12 },
    { id: 'n6', label: '分类线索回忆（N6）', keys: ['n6'], max: 12 },
    { id: 'n7', label: '再认（N7）', keys: ['n7'], max: 24 },
    { id: 'h3', label: 'H3 表头得分', keys: ['h3'], max: null }
  ];
  var ANALYSIS_DIMENSIONS = [
    { key: 'immediate', label: '即刻回忆（N1–N3）' },
    { key: 'n4', label: '5 分钟延迟回忆（N4）' },
    { key: 'n5', label: '20 分钟延迟回忆（N5）' },
    { key: 'n6', label: '分类线索回忆（N6）' },
    { key: 'n7', label: '再认（N7）' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: 'N1–N7 词标记、实际复述、正确数与再认判断是否齐全。' },
    { key: 'rules', title: '评分规则核对', hint: '每正确 1 分；再认总分 = 24 − 错误数；是否符合 AVLT-H 评分准则。' },
    { key: 'scores', title: '各轮得分核对', hint: 'N1–N6 各 12 分、N7 24 分；H3 表头得分人工记录、各轮结果单列，不生成单一“AVLT 分”。' },
    { key: 'abnormal', title: '异常作答', hint: '延迟回忆／再认是否达到 -1.0SD 节点；实际复述是否含重复或侵入词。' }
  ];

  // 演示快照：N1 6、N2 8、N3 9、N4 7、N5 5、N6 10、N7 21（错误 3）；H3 表头得分按字段字典留空
  var DEFAULT_CORRECT = {
    n1: ['01', '02', '03', '05', '06', '08'],
    n2: ['01', '02', '03', '04', '05', '06', '08', '12'],
    n3: ['01', '02', '03', '04', '05', '06', '08', '10', '12'],
    n4: ['01', '02', '03', '05', '06', '08', '10'],
    n5: ['01', '02', '03', '06', '08'],
    n6: ['01', '02', '03', '04', '06', '07', '08', '09', '11', '12']
  };
  var DEFAULT_SPOKEN = {
    n1: '大衣、司机、海棠、长裤、百合、腊梅',
    n2: '大衣、司机、海棠、木工、长裤、百合、腊梅、手套',
    n3: '大衣、司机、海棠、木工、长裤、百合、腊梅、士兵、玉兰、律师、手套',
    n4: '大衣、司机、海棠、长裤、百合、腊梅、玉兰',
    n5: '大衣、司机、海棠、百合、腊梅',
    n6: '花朵类：腊梅、海棠、玉兰、百合；职业类：司机、士兵、木工；服饰类：长裤、头巾、大衣'
  };
  // 再认答错 3 个非目标词（答「是」）：left_02 纽扣、left_07 主任、right_05 杜鹃
  var DEFAULT_RECOGNITION_ERRORS = ['left_02', 'left_07', 'right_05'];

  function blankFields() {
    var fields = {};
    ROUND_KEYS.forEach(function (key) {
      fields[D.scoreField(key)] = { value: '', unable: false };
    });
    ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].forEach(function (key) {
      fields[D.spokenField(key)] = { value: '', unable: false };
    });
    fields[REPORTED] = { value: '', unable: false };
    ROUNDS.forEach(function (r) {
      D.TARGET_WORDS.forEach(function (w) { fields[D.markField(r.key, w.no)] = { value: '', unable: false }; });
    });
    D.N6_WORDS.forEach(function (w) { fields[D.markField('n6', w.no)] = { value: '', unable: false }; });
    D.N7_WORDS.forEach(function (w) { fields[D.recognitionField(w.id)] = { value: '', unable: false }; });
    return fields;
  }

  function recognitionCounts(fields) {
    var src = fields || state.fields;
    var correct = 0, errors = 0, answered = 0;
    D.N7_WORDS.forEach(function (w) {
      var f = src[D.recognitionField(w.id)];
      if (!f || !f.value) return;
      answered++;
      var saysYes = f.value === '是';
      var isCorrect = w.target ? saysYes : !saysYes;
      if (isCorrect) correct++; else errors++;
    });
    return { correct: correct, errors: errors, answered: answered };
  }

  function defaultSnapshotFields() {
    var fields = blankFields();
    ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].forEach(function (key) {
      fields[D.spokenField(key)].value = DEFAULT_SPOKEN[key];
    });
    ROUNDS.forEach(function (r) {
      D.TARGET_WORDS.forEach(function (w) {
        var id = D.markField(r.key, w.no);
        fields[id].value = DEFAULT_CORRECT[r.key].indexOf(w.no) >= 0 ? '回忆正确' : '未正确回忆';
      });
    });
    D.N6_WORDS.forEach(function (w) {
      var id = D.markField('n6', w.no);
      fields[id].value = DEFAULT_CORRECT.n6.indexOf(w.no) >= 0 ? '回忆正确' : '未正确回忆';
    });
    D.N7_WORDS.forEach(function (w) {
      var id = D.recognitionField(w.id);
      var wrong = DEFAULT_RECOGNITION_ERRORS.indexOf(w.id) >= 0;
      var saysYes = w.target ? true : false;
      if (wrong) saysYes = !saysYes;
      fields[id].value = saysYes ? '是' : '否';
    });
    ROUND_KEYS.forEach(function (key) {
      var count = 0;
      if (key === 'n7') {
        count = recognitionCounts(fields).correct;
      } else {
        D.ROUND_FIELDS[key].marks.forEach(function (id) { if (fields[id] && fields[id].value === '回忆正确') count++; });
      }
      fields[D.scoreField(key)].value = String(count);
    });
    return fields;
  }

  function readShared() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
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
      var hasValue = !f.unable && f.value !== '' && f.value != null;
      if (!f.unable && !hasValue) return;
      out[id] = { value: hasValue ? f.value : '', unable: !!f.unable };
    });
    return out;
  }

  function baseline() {
    return {
      account: 'zhang', status: 'PENDING_REVIEW', revision: 3, currentSub: 'sub-01',
      reviewSeq: 0, opinion: '', opinionError: '', suggestion: '', signature: '',
      agree: {}, disagreeIssue: {}, reviewChecks: {}, analysisChecks: {},
      feedback: null, returnLink: null,
      lastResponse: '', demoResult: '', returnReason: '', returnReviewer: '',
      fields: defaultSnapshotFields(),
      history: [{ submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', submittedAt: '2026-12-16 10:40', submittedBy: '录入员 01（zhang）', reviewedBy: '', reason: '', reviewId: '' }],
      audit: [{ time: '2026-12-16 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3' }]
    };
  }

  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '', unable: false }; }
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
  function scoreInfo(key) {
    var f = fieldOf(D.scoreField(key));
    var max = key === 'n7' ? 24 : 12;
    if (f.unable) return { text: '无法完成', cls: 'unable', value: null, max: max };
    if (f.value === '' || f.value == null) return { text: '未填 / ' + max, cls: 'empty', value: null, max: max };
    return { text: String(f.value) + ' / ' + max, cls: 'ok', value: Number(f.value), max: max };
  }
  function dimensionScore(dim) {
    if (dim.id === 'h3') {
      var rep = fieldOf(REPORTED);
      if (rep.unable) return { text: '无法记录', cls: 'unable', value: null, max: null, tag: '无法记录' };
      if (rep.value === '' || rep.value == null) return { text: '未填', cls: 'empty', value: null, max: null, tag: '未填' };
      return { text: rep.value + ' 分', cls: 'ok', value: Number(rep.value), max: null, tag: '已填' };
    }
    var total = 0;
    for (var i = 0; i < dim.keys.length; i++) {
      var info = scoreInfo(dim.keys[i]);
      if (info.value == null) {
        return { text: info.cls === 'unable' ? '无法完成' : '未填', cls: info.cls, value: null, max: dim.max, tag: info.cls === 'unable' ? '无法完成' : '未填' };
      }
      total += info.value;
    }
    return { text: total + ' / ' + dim.max, cls: 'ok', value: total, max: dim.max, tag: '已填' };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    ROUND_KEYS.forEach(function (key) {
      var ids = D.ROUND_FIELDS[key].marks.concat([D.scoreField(key)]);
      if (key !== 'n7') ids.push(D.spokenField(key));
      total += ids.length;
      ids.forEach(function (id) {
        var f = fieldOf(id);
        if (f.unable || (f.value !== '' && f.value != null)) done++;
      });
    });
    return { done: done, total: total };
  }

  // ---------- 顶栏 / 页头 / 记录信息 / 演示控制 ----------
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
    var map = {
      DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
      RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
    };
    var st = status || state.status;
    var entry = map[st] || ['', st];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }
  function demoSummary(acc) {
    if (!acc.visible) return '未获 rec-avlt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
    if (!acc.hasReview) return '有效操作 READ，无 REVIEW（AVLT 评分字段使用 ASSESS）：复核按钮不可用；直接调用复核接口返回 403 FORBIDDEN。';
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
      (!acc.hasReview && acc.visible && state.status === 'PENDING_REVIEW'
        ? '<button type="button" class="link" data-action="bypass-review">模拟直接调用复核（应 403）</button>' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button>' +
      '</div></div>' +
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
  }
  function currentSnapshot() {
    if (state.history && state.history.length) {
      for (var i = state.history.length - 1; i >= 0; i--) {
        if (state.history[i].submissionId === state.currentSub) {
          var h = state.history[i];
          return {
            submissionId: h.submissionId, revision: h.revision, status: h.status || state.status,
            submittedAt: h.submittedAt || '—', submittedBy: h.submittedBy || '—',
            reviewId: h.reviewId || '—', reviewer: h.reviewedBy || '—', reason: h.reason || '—'
          };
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
  function canReviewNow() {
    return account().visible && account().hasReview && state.status === 'PENDING_REVIEW';
  }

  // ---------- 只读答案渲染辅助 ----------
  function markBadge(value, unable) {
    if (unable) return '<span class="avlt-badge unable">无法完成</span>';
    if (value === '回忆正确') return '<span class="avlt-badge ok">回忆正确</span>';
    if (value === '未正确回忆') return '<span class="avlt-badge bad">未正确回忆</span>';
    return '<span class="avlt-badge empty">未填</span>';
  }
  function readonlyMarkRow(word, index, fieldId) {
    var f = fieldOf(fieldId);
    return '<div class="avlt-word-row is-readonly" data-word-row="' + fieldId + '">' +
      '<span class="avlt-word-name"><span class="avlt-no">' + pad(index) + '</span>' + word.word + '</span>' +
      markBadge(f.value, f.unable) + '</div>';
  }
  function readonlyRecRow(w, side, index) {
    var id = D.recognitionField(w.id);
    var f = fieldOf(id);
    var badge;
    if (f.unable) badge = '<span class="avlt-badge unable">无法完成</span>';
    else if (!f.value) badge = '<span class="avlt-badge empty">未填</span>';
    else {
      var saysYes = f.value === '是';
      var correct = w.target ? saysYes : !saysYes;
      badge = '<span class="avlt-badge ' + (correct ? 'ok' : 'bad') + '">答「' + f.value + '」· ' + (correct ? '正确' : '错误') + '</span>';
    }
    return '<div class="avlt-word-row is-readonly" data-word-row="' + id + '">' +
      '<span class="avlt-word-name"><span class="avlt-no">' + (side === 'left' ? '左' : '右') + index + '</span>' + w.word +
      (w.target ? '<span class="avlt-cat-tag">R</span>' : '') + '</span>' + badge + '</div>';
  }
  function spokenBlock(key) {
    var f = fieldOf(D.spokenField(key));
    var text = f.unable ? '无法完成' : (f.value ? f.value : '');
    return '<div class="avlt-spoken"><span class="avlt-answer-kind">实际复述</span>' +
      '<p class="avlt-readonly-val avlt-readonly-text' + (text === '' ? ' is-empty' : '') + '">' + escapeHtml(text || '未填') + '</p></div>';
  }
  function scoreBadgeHtml(key) {
    var info = scoreInfo(key);
    return '<span class="avlt-badge ' + (info.cls === 'ok' ? 'ok' : (info.cls === 'empty' ? 'empty' : 'unable')) + '">' + info.text + '</span>';
  }
  function roundReadonlyBlock(key) {
    var r = roundOf(key);
    if (key === 'n7') {
      var rc = recognitionCounts();
      var left = D.N7_LEFT.map(function (w, i) { return readonlyRecRow(w, 'left', i + 1); }).join('');
      var right = D.N7_RIGHT.map(function (w, i) { return readonlyRecRow(w, 'right', i + 1); }).join('');
      return '<div class="avlt-domain-round" id="domain-detail-n7">' +
        '<div class="avlt-section-head"><h3>N7 再认</h3><span>正确数 ' + scoreBadgeHtml('n7') + '</span></div>' +
        '<p class="avlt-hint">指导语：' + escapeHtml(D.N7.instruction) + '</p>' +
        '<p class="avlt-rec-note">标 R 的 12 个词为刚才读过的目标词。当前判断参考：答对 ' + rc.correct + ' · 答错 ' + rc.errors + '（已答 ' + rc.answered + ' / 24）；再认正确数 = 答对的判断个数 = 24 − 错误数。</p>' +
        '<div class="avlt-rec-grid"><div class="avlt-rec-col"><h3>左列（左 1–12）</h3>' + left + '</div>' +
        '<div class="avlt-rec-col"><h3>右列（右 1–12）</h3>' + right + '</div></div></div>';
    }
    var rows = D.TARGET_WORDS.map(function (w, i) { return readonlyMarkRow(w, i + 1, D.markField(key, w.no)); }).join('');
    return '<div class="avlt-domain-round" id="domain-detail-' + key + '">' +
      '<div class="avlt-section-head"><h3>' + r.code + ' ' + r.title + '</h3><span>正确数 ' + scoreBadgeHtml(key) + '</span></div>' +
      '<p class="avlt-hint">指导语：' + escapeHtml(r.instruction) + '</p>' +
      '<div class="avlt-word-grid">' + rows + '</div>' + spokenBlock(key) + '</div>';
  }
  function n6ReadonlyBlock() {
    var groups = D.N6_CATEGORIES.map(function (cat) {
      var rows = D.N6_WORDS.filter(function (w) { return w.category === cat; })
        .map(function (w) { return readonlyMarkRow(w, Number(w.no), D.markField('n6', w.no)); }).join('');
      return '<div class="avlt-cat"><h3>' + cat + '（4 词）</h3><div class="avlt-word-grid">' + rows + '</div></div>';
    }).join('');
    return '<div class="avlt-domain-round" id="domain-detail-n6">' +
      '<div class="avlt-section-head"><h3>N6 分类线索回忆</h3><span>正确数 ' + scoreBadgeHtml('n6') + '</span></div>' +
      '<p class="avlt-hint">指导语：' + escapeHtml(D.N6.instruction) + '</p>' +
      '<div class="avlt-cats">' + groups + '</div>' + spokenBlock('n6') + '</div>';
  }
  function h3ReadonlyBlock() {
    var rep = fieldOf(REPORTED);
    var text = rep.unable ? '无法记录' : (rep.value === '' || rep.value == null ? '未填' : rep.value + ' 分');
    return '<div class="avlt-domain-round" id="domain-detail-h3">' +
      '<div class="avlt-section-head"><h3>H3 表头得分</h3><span>人工评分</span></div>' +
      '<p class="avlt-hint">人工记录，保留原始；各轮结果单列，暂缓自动回填（字段字典）。</p>' +
      '<p><span class="avlt-readonly-val' + (text === '未填' ? ' is-empty' : '') + '">' + escapeHtml(text) + '</span></p></div>';
  }
  function dimensionDetailHtml(dimId) {
    if (dimId === 'immediate') return roundReadonlyBlock('n1') + roundReadonlyBlock('n2') + roundReadonlyBlock('n3');
    if (dimId === 'n4' || dimId === 'n5') return roundReadonlyBlock(dimId);
    if (dimId === 'n6') return n6ReadonlyBlock();
    if (dimId === 'n7') return roundReadonlyBlock('n7');
    if (dimId === 'h3') return h3ReadonlyBlock();
    return '';
  }

  // ---------- 复核报告区块（模仿 mmse-review.html） ----------
  function basicInfoHtml() {
    var patientLine = API ? apiInfo.patient : (PATIENT_INFO.name + '（' + PATIENT_INFO.publicId + '）');
    var dateLine = API ? apiInfo.date : PATIENT_INFO.date;
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">一、患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者</td><td>' + escapeHtml(patientLine) + '</td></tr>' +
      '<tr><td>年龄</td><td>' + PATIENT_INFO.age + '</td></tr>' +
      '<tr><td>性别</td><td>' + PATIENT_INFO.sex + '</td></tr>' +
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '</td></tr>' +
      '<tr><td>评估量表</td><td>听觉词汇学习测验（AVLT-H）· ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : PATIENT_INFO.scaleVersion) + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="avlt-norm-note">节点（手册 -1.0SD，≤ 节点为异常）：延迟回忆 —— 50–59 岁 5 分，60–69 岁 4 分，70–79 岁 3 分；再认 —— 50–59 岁 20 分，60–69 岁 19 分，70–79 岁 18 分。示例患者 72 岁，适用 70–79 岁档（延迟回忆 ≤3、再认 ≤18）。</p>' +
      '</section>';
  }
  function domainRowHtml(dim, canReview) {
    var info = dimensionScore(dim);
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
        : '<span class="hint">—</span>') + '</td>' +
      '</tr>';
  }
  function scorePanelHtml(canReview) {
    var n5 = scoreInfo('n5'), n7 = scoreInfo('n7');
    var tag = (n5.value != null && n5.value <= 3) || (n7.value != null && n7.value <= 18)
      ? '<span class="status pending">需要关注（达节点）</span>'
      : '<span class="status done">未见明显异常</span>';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">延迟回忆 N5 / 再认 N7（不生成单一 AVLT 分）</span>' +
      '<p class="mmse-report-total-value">' + (n5.value == null ? '—' : n5.value) + '<span>/12</span> · ' + (n7.value == null ? '—' : n7.value) + '<span>/24</span></p></div>' + tag + '</div>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>维度</th><th>得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击维度名称可弹出窗口，查看提交快照中的词标记／实际复述／再认判断与各轮正确数；对得分选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<h2 id="checks-title">三、评分复核情况</h2>' +
      '<div>' + REVIEW_ASPECTS.map(function (aspect) {
        return '<div class="mmse-check-row">' +
          '<div class="mmse-check-label"><strong>' + aspect.title + '</strong><span class="hint">' + aspect.hint + '</span></div>' +
          '<div class="mmse-check-options">' +
          gradedOptionsHtml('review-check-' + aspect.key, 'data-review-check', aspect.key, REVIEW_LEVELS, state.reviewChecks[aspect.key] || '', canReview) +
          '</div></div>';
      }).join('') + '</div></section>';
  }
  function analysisPanelHtml(canReview) {
    return '<section class="panel stack" id="report-analysis" aria-labelledby="analysis-title">' +
      '<h2 id="analysis-title">四、认知能力分析</h2>' +
      '<div>' + ANALYSIS_DIMENSIONS.map(function (dim) {
        return '<div class="mmse-check-row">' +
          '<div class="mmse-check-label"><strong>' + escapeHtml(dim.label) + '</strong></div>' +
          '<div class="mmse-check-options">' +
          gradedOptionsHtml('analysis-' + dim.key, 'data-analysis', dim.key, ANALYSIS_LEVELS, state.analysisChecks[dim.key] || '', canReview) +
          '</div></div>';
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
      '<textarea id="review-suggestion" rows="4" placeholder="请填写后续建议（选填）"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.suggestion) + '</textarea></label>' +
      '</section>';
  }
  function signaturePanelHtml(acc, canReview) {
    var signed = !!state.signature;
    return '<section class="panel stack" id="report-signature" aria-labelledby="sig-title">' +
      '<h2 id="sig-title">七、复核人员签字</h2>' +
      '<div class="mmse-signature-box">' +
      (signed
        ? '<img class="mmse-signature-img" alt="复核人员签名" src="' + state.signature + '">'
        : '<span class="hint">尚未签字</span>') +
      '<button type="button" class="button' + (signed ? '' : ' primary') + '" data-action="open-signature"' + (canReview ? '' : ' disabled') + '>' + (signed ? '重新签字' : '点击签字') + '</button>' +
      '</div>' +
      '<p class="hint">复核人员：' + (signed ? '已签字（' + escapeHtml(acc.accountName) + '）' : '待填写') + ' · 医生审核：待签字</p>' +
      '</section>';
  }
  function historyHtml() {
    var entries = state.history || [];
    if (!entries.length) return '';
    var rows = entries.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td>' +
        '<td>' + statusBadgeHtml(h.status || 'PENDING_REVIEW') + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td>' +
        '<td>' + escapeHtml(h.reviewedBy || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.submittedAt || '—') + '</td></tr>';
    }).join('');
    return '<section class="panel stack" id="report-history" aria-labelledby="history-title">' +
      '<div class="section-title"><h2 id="history-title">提交历史与退回原因</h2><span>当前提交 ' + escapeHtml(state.currentSub) + '</span></div>' +
      '<div class="table-wrap"><table class="avlt-history-table"><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p>' +
      '</section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="avlt-section-head"><h2 id="audit-title">审计轨迹</h2><span class="avlt-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="avlt-audit-list">' + items + '</ul></section>';
  }

  // 通过复核前的完成度检查：逐维度同意、4 项复核情况、5 项认知分析、意见、建议、签字
  function approveChecklist() {
    var missing = [];
    var agreeOk = DIMENSIONS.every(function (dim) {
      var a = state.agree[dim.id];
      if (!a) return false;
      if (a === 'no' && !((state.disagreeIssue[dim.id] || '').trim())) return false;
      return true;
    });
    if (!agreeOk) missing.push('各维度“是否同意”（选“否”需填写问题是什么）');
    if (!REVIEW_ASPECTS.every(function (a) { return !!state.reviewChecks[a.key]; })) missing.push('评分复核情况 4 项');
    if (!ANALYSIS_DIMENSIONS.every(function (d) { return !!state.analysisChecks[d.key]; })) missing.push('认知能力分析 5 项');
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
    return missing.length
      ? '完成上方全部内容后可点击通过复核，还差：' + missing.join('、') + '。'
      : '以上内容已全部完成，可以点击“通过复核”。';
  }
  function approvePanelHtml(acc) {
    var canReview = canReviewNow();
    var ready = canReview && approveChecklist().length === 0;
    return '<section class="panel stack mmse-approve-panel" id="report-approve" aria-labelledby="approve-title">' +
      '<div class="row between"><div><h2 id="approve-title">复核结论</h2>' +
      '<p class="hint" id="approve-hint">' + escapeHtml(approveHintText()) + '</p>' +
      '<p class="hint">点「退回」后填写退回原因并确认（去除首尾空白后必填，1–1000 字符）；通过复核时接口不携带 reason。</p></div>' +
      '<div class="row">' +
      '<button type="button" class="button" data-action="return"' + (canReview ? '' : ' disabled') + '>退回</button>' +
      '<button type="button" class="button primary mmse-approve-btn" data-action="approve"' + (ready ? '' : ' disabled') + '>通过复核</button></div></div>' +
      '</section>';
  }
  function refreshApproveState() {
    var btn = app.querySelector('.mmse-approve-btn');
    if (!btn) return;
    btn.disabled = !(canReviewNow() && approveChecklist().length === 0);
    var hintEl = app.querySelector('#approve-hint');
    if (hintEl) hintEl.textContent = approveHintText();
  }

  // ---------- 弹窗：患者原回答 / 签名 / 退回原因 ----------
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
    var info = dimensionScore(dim);
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>' + escapeHtml(dim.label) + ' · 提交快照内容</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-action="close-domain">关闭</button></div>' +
      '<p class="hint">得分 ' + escapeHtml(info.text) + ' · 提交快照 ' + escapeHtml(state.currentSub) + '</p>' +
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
    signatureDialog.innerHTML = '';
    sigCanvas = null;
  }
  function bindSigCanvas(canvas) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var drawing = false;
    function pt(ev) {
      var r = canvas.getBoundingClientRect();
      return { x: (ev.clientX - r.left) * canvas.width / r.width, y: (ev.clientY - r.top) * canvas.height / r.height };
    }
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      drawing = true;
      sigHasStroke = true;
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      var p = pt(ev);
      ctx.strokeStyle = '#142139'; ctx.fillStyle = '#142139'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!drawing) return;
      ev.preventDefault();
      var p = pt(ev);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    });
    function end(ev) {
      if (!drawing) return;
      drawing = false;
      try { if (ev && ev.pointerId !== undefined) canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }
  function openSignatureDialog() {
    if (!canReviewNow()) return;
    var dlg = ensureSignatureDialog();
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>复核人员签字</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-sig-action="cancel">关闭</button></div>' +
      '<p class="hint">请在下方签字板手写签名，完成后点击“完成签字”。</p>' +
      '<div class="mmse-sig-pad"><canvas class="mmse-sig-canvas" width="760" height="260"></canvas></div>' +
      '<div class="row mmse-sig-actions">' +
      '<button type="button" class="button" data-sig-action="clear">清空</button>' +
      '<button type="button" class="button primary" data-sig-action="save">完成签字</button></div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
    sigCanvas = dlg.querySelector('.mmse-sig-canvas');
    sigHasStroke = false;
    bindSigCanvas(sigCanvas);
    if (state.signature) {
      var img = new Image();
      img.onload = function () {
        try { sigCanvas.getContext('2d').drawImage(img, 0, 0, sigCanvas.width, sigCanvas.height); sigHasStroke = true; } catch (e) { /* ignore */ }
      };
      img.src = state.signature;
    }
  }
  function handleSigAction(action) {
    if (action === 'cancel') { closeSignatureDialog(); return; }
    if (!sigCanvas) return;
    if (action === 'clear') {
      sigCanvas.getContext('2d').clearRect(0, 0, sigCanvas.width, sigCanvas.height);
      sigHasStroke = false;
      return;
    }
    if (action === 'save') {
      if (!sigHasStroke) {
        var hintEl = signatureDialog ? signatureDialog.querySelector('.hint') : null;
        if (hintEl) hintEl.textContent = '请先在签字板手写签名，再点击“完成签字”。';
        return;
      }
      try { state.signature = sigCanvas.toDataURL('image/png'); } catch (e) { state.signature = ''; }
      closeSignatureDialog();
      render();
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
    dlg.innerHTML = '<div class="mmse-dialog-head"><h2>退回修改</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-return-action="cancel">关闭</button></div>' +
      '<p class="hint">请填写退回原因（去除首尾空白后必填，1–1000 字符）。确认后记录状态变为「已退回」，录入方重新打开同一份记录可看到「已退回」、退回原因和「继续修改」。</p>' +
      '<label class="field" for="return-reason">退回原因' +
      '<textarea id="return-reason" rows="4" placeholder="请填写退回原因">' + escapeHtml(state.returnReason || '') + '</textarea></label>' +
      '<p class="field-error" id="return-reason-error" hidden></p>' +
      '<div class="row mmse-sig-actions"><button type="button" class="button" data-return-action="cancel">取消</button>' +
      '<button type="button" class="button primary" data-return-action="confirm">确认退回</button></div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
    var ta = dlg.querySelector('#return-reason');
    if (ta) { try { ta.focus(); } catch (e) { /* ignore */ } }
  }
  function handleReturnDialogAction(action) {
    if (action === 'cancel') { closeReturnDialog(); return; }
    if (action !== 'confirm' || !returnDialog) return;
    var ta = returnDialog.querySelector('#return-reason');
    var reason = ta ? ta.value.trim() : '';
    var err = returnDialog.querySelector('#return-reason-error');
    if (!reason || reason.length > 1000) {
      if (err) {
        err.hidden = false;
        err.textContent = '422 VALIDATION_FAILED：仅退回时填写原因，去除首尾空白后长度为 1 至 1000 字符。';
      }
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
    ].map(function (item) {
      return '<a href="#' + item[0] + '">' + escapeHtml(item[1]) + '</a>';
    }).join('');
    var totals = ROUND_KEYS.map(function (key) {
      var info = scoreInfo(key);
      return '<div><span>' + roundOf(key).code + '</span><strong>' + escapeHtml(info.text) + '</strong></div>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p>' +
      '<p class="hint">快照已填字段 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="AVLT 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>各轮正确数</h3><div class="avlt-total-list">' + totals + '</div>' +
      '<p class="hint mmse-cutoff-hint">不生成单一“AVLT 分”；N5 与 N7 对照 -1.0SD 节点。</p></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 AVLT 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 AVLT 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-avlt-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('听觉词汇学习测验（AVLT）', 'AVLT-H 复核 · 提交快照只读展示与复核报告', statusBadgeHtml());
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    if (state.status === 'RETURNED') {
      html += '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title">' +
        '<h2 id="returned-title">已退回</h2><p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p>' +
        '<p class="hint">录入方重新打开同一份记录会看到「已退回」、退回原因和「继续修改」；保存修订保持 RETURNED，重新提交生成新的提交版本。</p></section>';
    }
    if (state.status === 'APPROVED') {
      html += '<p class="notice ok" id="approved-notice">复核通过：当前提交版本已通过，记录对录入方保持只读。</p>';
    }
    html += reviewProfileHtml(acc);
    var canReview = canReviewNow();
    html += '<div class="workspace">' +
      '<div class="stack mmse-report avlt-report">' +
      basicInfoHtml() +
      scorePanelHtml(canReview) +
      reviewChecksPanelHtml(canReview) +
      analysisPanelHtml(canReview) +
      opinionPanelHtml(acc, canReview) +
      suggestionPanelHtml(canReview) +
      signaturePanelHtml(acc, canReview) +
      historyHtml() +
      auditHtml() +
      approvePanelHtml(acc) +
      '</div>' + reviewAsideHtml() + '</div>';
    app.innerHTML = html;
  }

  function appendAudit(action, note) {
    state.audit.push({
      time: '2026-12-16 11:02',
      who: account().accountName + '（' + account().key + '）',
      action: action, note: note
    });
  }
  function updateHistory(status, reviewId, reason, reviewer) {
    var hist = (state.history || []).slice();
    var hit = -1;
    for (var i = hist.length - 1; i >= 0; i--) {
      if (hist[i].submissionId === state.currentSub) { hit = i; break; }
    }
    var entry = {
      submissionId: state.currentSub,
      revision: hit >= 0 && hist[hit].revision != null ? hist[hit].revision : state.revision - 1,
      status: status, reason: reason || '', reviewedBy: reviewer || '', reviewedAt: '2026-12-16 11:02',
      reviewId: reviewId || '',
      submittedAt: hit >= 0 && hist[hit].submittedAt ? hist[hit].submittedAt : '—',
      submittedBy: hit >= 0 && hist[hit].submittedBy ? hist[hit].submittedBy : '录入员 01（zhang）'
    };
    if (hit >= 0) hist[hit] = Object.assign({}, hist[hit], entry);
    else hist.push(entry);
    state.history = hist;
  }

  function review(decision, explicitReason) {
    var acc = account();
    if (!acc.visible) return;
    state.demoResult = '';
    state.feedback = null;
    state.returnLink = null;
    if (!canReviewNow()) {
      var denyPath = '/api/scale-records/' + (API ? API.recordId : PATIENT_INFO.recordId) + '/submissions/' + state.currentSub + '/review';
      if (!acc.hasReview) {
        state.demoResult = 'POST ' + denyPath + '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
        state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与修订号不变。' };
      } else {
        state.demoResult = 'POST ' + denyPath + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2);
        state.feedback = { type: 'error', text: '重复复核或状态不符：409 STATE_CONFLICT，当前状态保持 ' + state.status + '。' };
      }
      render();
      return;
    }
    if (decision === 'APPROVE') {
      var missingBefore = approveChecklist();
      if (missingBefore.length) {
        state.feedback = { type: 'error', text: '通过复核前请先完成：' + missingBefore.join('、') + '。' };
        render();
        return;
      }
    }
    var reason = decision === 'RETURN' && explicitReason !== undefined ? String(explicitReason).trim() : state.opinion.trim();
    if (decision === 'RETURN' && (reason === '' || reason.length > 1000)) {
      state.opinionError = '422 VALIDATION_FAILED：退回原因去除首尾空白后必填（1–1000 字符）。';
      state.feedback = { type: 'error', text: '退回被拦截：422 VALIDATION_FAILED，状态与修订号保持 待复核／' + state.revision + '，补填原因后可重试。' };
      render();
      return;
    }
    if (API) {
      var apiReq = { expectedRevision: state.revision, decision: decision };
      if (decision === 'RETURN') apiReq.reason = reason;
      state.opinionError = '';
      API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions/' +
        encodeURIComponent(state.currentSub) + '/review', apiReq).then(function (result) {
        var reviewerLabel = acc.accountName + '（' + acc.key + '）';
        state.revision = result.revision != null ? result.revision : state.revision + 1;
        state.status = result.status || (decision === 'APPROVE' ? 'APPROVED' : 'RETURNED');
        state.returnReason = decision === 'RETURN' ? reason : '';
        state.returnReviewer = reviewerLabel;
        updateHistory(state.status, result.reviewId || '', state.returnReason, reviewerLabel);
        appendAudit(decision === 'APPROVE' ? '复核通过' : '复核退回',
          (decision === 'RETURN' ? '原因：' + reason + '；' : '') + '生成复核结论 ' + (result.reviewId || '—') + '，revision ' + state.revision);
        state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions/' + state.currentSub + '/review\n\nREQUEST\n' +
          JSON.stringify(apiReq, null, 2) + '\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
        state.feedback = {
          type: 'ok',
          text: decision === 'APPROVE'
            ? '复核通过：reviewId=' + (result.reviewId || '—') + '，状态 APPROVED，revision=' + state.revision + '。'
            : '已退回：reviewId=' + (result.reviewId || '—') + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录。'
        };
        state.returnLink = { url: '/scales', label: '返回量表记录' };
        render();
      }).catch(function (error) {
        state.feedback = { type: 'error', text: '复核请求失败：' + API.errorText(error) };
        render();
      });
      return;
    }
    // 演示模式（localStorage 共享状态）
    state.opinionError = '';
    state.reviewSeq += 1;
    var reviewId = 'rev-' + pad(state.reviewSeq);
    state.revision += 1;
    state.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED';
    var reviewerLabel = acc.accountName + '（' + acc.key + '）';
    state.returnReason = decision === 'RETURN' ? reason : '';
    state.returnReviewer = reviewerLabel;
    updateHistory(state.status, reviewId, state.returnReason, reviewerLabel);
    appendAudit(decision === 'APPROVE' ? '复核通过' : '复核退回',
      (decision === 'RETURN' ? '原因：' + reason + '；' : '') + '生成复核结论 ' + reviewId + '，revision ' + state.revision);
    var path = '/api/scale-records/' + PATIENT_INFO.recordId + '/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision - 1, decision: decision };
    if (decision === 'RETURN') req.reason = reason;
    var resp = { recordId: PATIENT_INFO.recordId, submissionId: state.currentSub, reviewId: reviewId, status: state.status, revision: state.revision };
    state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify(resp, null, 2);
    state.feedback = {
      type: 'ok',
      text: (decision === 'APPROVE'
        ? '复核通过（模拟）：reviewId=' + reviewId + '，状态 APPROVED，revision=' + state.revision + '。记录对录入方保持只读。'
        : '已退回（模拟）：reviewId=' + reviewId + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录，录入方重新打开同一份记录可看到「已退回」、退回原因和「继续修改」。')
    };
    state.returnLink = { url: WORKBENCH_URL, label: '返回医生工作台 · 量表复核' };
    writeShared({
      status: state.status, revision: state.revision, submissionId: state.currentSub,
      returnReason: state.returnReason, returnReviewer: state.returnReviewer, history: state.history
    });
    render();
  }

  function bypassReview() {
    var acc = account();
    var path = '/api/scale-records/' + (API ? API.recordId : PATIENT_INFO.recordId) + '/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: 'APPROVE' };
    state.lastResponse = '';
    state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2) +
      '\n\n' + acc.accountName + '（' + acc.key + '）无 REVIEW 权限，复核被拒绝；原状态与快照保持不变。';
    state.feedback = { type: 'error', text: '复核被拒绝：当前账号缺少 REVIEW（403 FORBIDDEN），状态与修订号不变。' };
    render();
  }
  function switchAccount(key) {
    if (!ACCOUNTS[key] || state.account === key) return;
    state.account = key;
    state.feedback = null;
    state.demoResult = '';
    state.opinionError = '';
    render();
  }
  function resetDemo() {
    var acc = state.account;
    try { localStorage.removeItem(SHARED_KEY); } catch (e) { /* ignore */ }
    state = baseline();
    state.account = acc;
    render();
  }

  // ---------- 统一接口模式：读取详情与提交快照 ----------
  function apiToDisplay(id, value) {
    if (value == null) return '';
    if (Array.isArray(value)) return value.join('、');
    return String(value);
  }
  function applyApiAnswers(entryLists) {
    var fields = blankFields();
    (entryLists || []).forEach(function (list) {
      (list || []).forEach(function (entry) {
        if (!entry || !fields[entry.fieldId]) return;
        var f = fields[entry.fieldId];
        if (entry.answerState === 'UNABLE_TO_COMPLETE') { f.unable = true; f.value = ''; }
        else if (entry.answerState === 'ANSWERED' && entry.value != null) {
          f.value = apiToDisplay(entry.fieldId, entry.value);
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
      submissionId: state.currentSub,
      revision: state.revision,
      status: detail.status || 'DRAFT',
      reason: review ? (review.reason || '') : '',
      reviewedBy: review ? (review.reviewedBy || '') : '',
      reviewId: review ? (review.reviewId || '') : '',
      submittedAt: (snapshot && snapshot.submittedAt) || '—',
      submittedBy: (snapshot && snapshot.submittedBy) || '—'
    }];
    state.audit = [{
      time: (snapshot && snapshot.submittedAt) || '—',
      who: (snapshot && snapshot.submittedBy) || '—',
      action: '提交',
      note: '生成快照 ' + state.currentSub + '，状态 ' + (detail.status || '—') + '，revision ' + state.revision
    }];
    if (review) {
      state.audit.push({
        time: review.reviewedAt || '—',
        who: review.reviewedBy || '—',
        action: review.decision === 'APPROVE' ? '复核通过' : '复核退回',
        note: (review.reason ? '原因：' + review.reason + '；' : '') + '生成复核结论 ' + (review.reviewId || '—')
      });
    }
    if (snapshot) {
      applyApiAnswers([snapshot.answers, snapshot.scores]);
    } else {
      applyApiAnswers([detail.answers, detail.scores]);
      state.feedback = { type: 'info', text: '未找到提交快照（缺少 submissionId）：当前展示记录草稿内容；请从评估历史打开待复核快照。' };
    }
  }
  function loadApiReview() {
    if (!API) return;
    apiLoading = true;
    apiError = '';
    var detailReq = API.get('/scale-records/' + encodeURIComponent(API.recordId));
    var meReq = API.get('/auth/me').catch(function () { return null; });
    var patientReq = API.patientId
      ? API.get('/patients/' + encodeURIComponent(API.patientId)).catch(function () { return null; })
      : Promise.resolve(null);
    var snapshotReq = API.submissionId
      ? API.get('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions/' + encodeURIComponent(API.submissionId))
      : Promise.resolve(null);
    Promise.all([detailReq, snapshotReq, meReq, patientReq]).then(function (results) {
      var detail = results[0] || {};
      var snapshot = results[1];
      var me = results[2];
      var patient = results[3];
      if (me && me.displayName) apiAccount.accountName = me.displayName;
      apiInfo.date = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiInfo.patient = patient
        ? ((patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : ''))
        : (API.patientId ? '患者 ' + API.patientId : '—');
      applyApiRecord(detail, snapshot);
      apiLoading = false;
      render();
    }).catch(function (error) {
      apiLoading = false;
      apiError = API.errorText(error);
      render();
    });
  }

  // 读取录入方/复核方共享的记录状态（演示模式：重新提交后的新版本、退回原因、提交历史）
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

  // ---------- 事件委托 ----------
  app.addEventListener('input', function (event) {
    var target = event.target;
    if (target.id === 'review-opinion') {
      state.opinion = target.value;
      if (state.opinionError) {
        state.opinionError = '';
        var errEl = app.querySelector('#opinion-error');
        if (errEl) errEl.remove();
      }
    } else if (target.id === 'review-suggestion') {
      state.suggestion = target.value;
    } else if (target.matches('[data-disagree]')) {
      state.disagreeIssue[target.dataset.disagree] = target.value;
    }
    refreshApproveState();
  });
  app.addEventListener('change', function (event) {
    var target = event.target;
    if (target.id === 'demo-account') { switchAccount(target.value); return; }
    if (target.matches('[data-agree]')) {
      state.agree[target.dataset.agree] = target.value;
      render();
      return;
    }
    if (target.matches('[data-review-check]')) {
      state.reviewChecks[target.dataset.reviewCheck] = target.value;
      refreshApproveState();
      return;
    }
    if (target.matches('[data-analysis]')) {
      state.analysisChecks[target.dataset.analysis] = target.value;
      refreshApproveState();
    }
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
