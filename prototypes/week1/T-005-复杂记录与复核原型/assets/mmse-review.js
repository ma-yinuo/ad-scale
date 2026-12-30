/* MMSE 复核表单脚本（FE2）。
   与 mmse-form-scored.html 共用 mmse-form.css 与 mmse-data.js，风格与登录页／医生工作台一致。
   复核限获 REVIEW 的医生处理当前待复核快照；退回原因去除首尾空白后必填；
   修订保存保持 RETURNED，重新提交生成新的 submissionId 快照。浏览器模拟，未接真实后端。 */
(function () {
  'use strict';

  var D = window.MMSE;
  var app = document.querySelector('#app');
  var SECTIONS = D.SECTIONS;
  var pad = D.pad, escapeHtml = D.escapeHtml, icon = D.icon;
  var answerLabel = D.answerLabel;

  // T-020：URL 带 recordId（及 submissionId）时启用 T-018 真实复核接口；否则保持原型本地演示
  var API = window.MMSE_API && window.MMSE_API.enabled ? window.MMSE_API : null;
  var apiLoading = !!API, apiError = '';
  var apiAccount = { key: 'api', accountName: '审核账号', role: '', hasReview: false, hasEdit: false, hasSubmit: false, visible: true };
  var apiInfo = { patient: '—', date: '—', record: '', submittedBy: '', scaleVersion: '', ruleVersion: '' };

  // 复核完成后返回 GitHub 仓库中的前端原型界面（医生工作台「量表复核」队列，与仓库 main 一致）
  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var WORKBENCH_URL = WORKBENCH_BASE + '&screen=review-queue';
  var RETURN_DELAY = 1200;
  var SHARED_KEY = 'mmse-t005-shared-record-v1';
  function workbenchUrl(screen) {
    return WORKBENCH_BASE + '&screen=' + screen;
  }
  function returnToWorkbench() {
    window.setTimeout(function () { window.location.assign(WORKBENCH_URL); }, RETURN_DELAY);
  }
  function readShared() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function reviewSnapshotFields() {
    var fields = {};
    for (var n = 1; n <= 30; n++) {
      var d = SNAPSHOT[n] || {};
      fields[n] = {
        answer: d.answer == null ? '' : String(d.answer),
        unable: d.answerState === 'UNABLE_TO_COMPLETE',
        score: d.score || 'UNANSWERED',
        retries: ''
      };
    }
    return fields;
  }
  function writeShared(patch) {
    if (API) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      if (!data.fields) data.fields = reviewSnapshotFields();
      data.updatedAt = '2026-12-16 11:05';
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }

  // 当前提交快照的内容（sub-01；重新提交生成的 sub-02 在本演示中沿用同一份虚构内容）
  // 2.4 日期差一天（0）、2.16 减 7 步骤错但相对上一步实际得数继续判（81→0，74→1，67→1）、
  // 2.24 复述漏字（0）、2.27 对折两次（0）；其余正确 → 26 / 30
  var SNAPSHOT = {
    1: { answer: '2049', score: 'ANSWERED:1', voice: 'patient-voice-01.webm（示意）', transcript: '2049' },
    2: { answer: '冬季', score: 'ANSWERED:1' },
    3: { answer: '12 月', score: 'ANSWERED:1' },
    4: { answer: '15 号', score: 'ANSWERED:0' },
    5: { answer: '星期三', score: 'ANSWERED:1' },
    6: { answer: '青岛市', score: 'ANSWERED:1' },
    7: { answer: '市南区', score: 'ANSWERED:1' },
    8: { answer: '医院附近', score: 'ANSWERED:1' },
    9: { answer: '二楼', score: 'ANSWERED:1' },
    10: { answer: '诊室', score: 'ANSWERED:1' },
    11: { answer: '皮球', score: 'ANSWERED:1' },
    12: { answer: '国旗', score: 'ANSWERED:1' },
    13: { answer: '树木', score: 'ANSWERED:1' },
    14: { answer: '93', score: 'ANSWERED:1' },
    15: { answer: '86', score: 'ANSWERED:1' },
    16: { answer: '81', score: 'ANSWERED:0' },
    17: { answer: '74', score: 'ANSWERED:1' },
    18: { answer: '67', score: 'ANSWERED:1' },
    19: { answer: '皮球', score: 'ANSWERED:1' },
    20: { answer: '国旗', score: 'ANSWERED:1' },
    21: { answer: '树木', score: 'ANSWERED:1' },
    22: { answer: '手表', score: 'ANSWERED:1' },
    23: { answer: '铅笔', score: 'ANSWERED:1' },
    24: { answer: '大家齐心拉紧绳', score: 'ANSWERED:0', voice: 'patient-voice-24.webm（示意）', transcript: '大家齐心协力拉紧绳' },
    25: { answer: '朗读正确，并做出闭眼动作', score: 'ANSWERED:1', video: 'mmse-item_25-闭眼动作.webm（示意）' },
    26: { answer: '右手拿起纸', score: 'ANSWERED:1', video: 'mmse-item_26-右手拿纸.webm（示意）' },
    27: { answer: '双手对折了两次', score: 'ANSWERED:0', video: 'mmse-item_27-双手对折.webm（示意）' },
    28: { answer: '放到左腿上', score: 'ANSWERED:1', video: 'mmse-item_28-放到左腿上.webm（示意）' },
    29: { answer: '今天天气很好。', score: 'ANSWERED:1', voice: 'patient-voice-29.webm（示意）', transcript: '今天天气很好' },
    30: { answer: '画出两个交叉五边形，交集呈四边形', score: 'ANSWERED:1', evidence: 'MMSE-临摹-示例患者甲.jpg（att-01）' }
  };

  var ACCOUNTS = {
    zhang: {
      // 与 GitHub main 最新版医生工作台侧栏账号一致
      key: 'zhang', accountName: '录入员 01', role: '医务人员 · 示例一院',
      hasReview: true, hasEdit: true, hasSubmit: true, visible: true
    },
    staff_mmse: {
      // 有普通 EDIT、无 ASSESS：MMSE 记录使用 ASSESS 而非 EDIT，字段不可写、不可提交、不可复核
      key: 'staff_mmse', accountName: '录入员 02', role: '医务人员 · 示例一院',
      hasReview: false, hasEdit: false, hasSubmit: false, visible: true
    },
    li: {
      key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院',
      hasReview: false, hasEdit: false, hasSubmit: false, visible: false
    }
  };

  // 复核报告：患者基本信息（示例虚构数据）
  var PATIENT_INFO = {
    id: 'MMSE-20261223-001', age: '72岁', sex: '女', education: '小学',
    scale: 'MMSE', date: '2026年12月23日'
  };
  // 评分复核情况：从浅到深的打勾选项；认知能力分析：程度选项
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: '30 项题目、原答与评分是否齐全。' },
    { key: 'rules', title: '评分规则核对', hint: '评分是否符合 MMSE 评分准则。' },
    { key: 'total', title: '总分计算', hint: '总分计算是否正确。' },
    { key: 'abnormal', title: '异常作答', hint: '是否存在计算、回忆等任务表现异常。' }
  ];

  function baseline() {
    return {
      account: 'zhang',
      status: 'PENDING_REVIEW',
      revision: 3,
      currentSub: 'sub-01',
      reviewSeq: 0,
      opinion: '',
      opinionError: '',
      reviseNote: '',
      agree: {},
      disagreeIssue: {},
      reviewChecks: {},
      analysisChecks: {},
      suggestion: '',
      signature: '',
      feedback: null,
      returnLink: null,
      lastResponse: '',
      demoResult: '',
      returnReason: '',
      returnReviewer: '',
      history: [
        {
          submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', reason: '',
          reviewId: '', reviewedBy: '', submittedBy: '录入员 01（zhang）', submittedAt: '2026-12-16 10:20'
        }
      ],
      snapshots: [
        {
          submissionId: 'sub-01', revision: 3, submittedAt: '2026-12-16 10:20',
          submittedBy: '录入员 01（zhang）', status: 'PENDING_REVIEW',
          reviewId: '—', reviewer: '—', reason: '—'
        }
      ],
      audit: [
        { time: '2026-12-16 10:18', who: '录入员 01（zhang）', action: '保存草稿', note: '30 项原答／观察与评分齐全，revision 3' },
        { time: '2026-12-16 10:20', who: '录入员 01（zhang）', action: '提交', note: '草稿→待复核；生成快照 sub-01，revision 3' }
      ]
    };
  }

  var state = baseline();

  function account() { return API ? apiAccount : ACCOUNTS[state.account]; }
  function currentSnapshot() {
    for (var i = state.snapshots.length - 1; i >= 0; i--) {
      if (state.snapshots[i].submissionId === state.currentSub) return state.snapshots[i];
    }
    // 从共享状态加载的新提交版本（如重新提交生成的 sub-02）从提交历史构造当前快照信息
    if (state.history && state.history.length) {
      for (var j = state.history.length - 1; j >= 0; j--) {
        if (state.history[j].submissionId === state.currentSub) {
          var h = state.history[j];
          return {
            submissionId: h.submissionId, revision: h.revision, status: h.status,
            submittedAt: h.submittedAt || '—', submittedBy: h.submittedBy || '—',
            reviewId: h.reviewId || '—', reviewer: h.reviewedBy || '—', reason: h.reason || '—'
          };
        }
      }
    }
    return state.snapshots[0];
  }
  function canReviewNow() {
    return account().visible && account().hasReview && state.status === 'PENDING_REVIEW';
  }
  function canReviseNow() {
    return account().visible && account().hasEdit && state.status === 'RETURNED';
  }
  function canResubmitNow() {
    return account().visible && account().hasSubmit && state.status === 'RETURNED';
  }

  function snapshotStats() {
    var correct = 0, wrong = 0, unable = 0, missing = 0;
    for (var n = 1; n <= 30; n++) {
      var score = SNAPSHOT[n].score;
      if (score === 'ANSWERED:1') correct++;
      else if (score === 'ANSWERED:0') wrong++;
      else if (score === 'UNABLE_TO_COMPLETE') unable++;
      else missing++;
    }
    return { correct: correct, wrong: wrong, unable: unable, missing: missing, total: (missing === 0 && unable === 0) ? correct : null };
  }

  // 按原有大题（认知维度）统计得分
  function sectionScore(sec) {
    var got = 0;
    sec.items.forEach(function (item) {
      if (SNAPSHOT[item.n] && SNAPSHOT[item.n].score === 'ANSWERED:1') got++;
    });
    return { got: got, total: sec.items.length };
  }
  function scoreBadge(score) {
    if (score === 'ANSWERED:1') return { cls: 'correct', label: '正确 1' };
    if (score === 'ANSWERED:0') return { cls: 'wrong', label: '错误 0' };
    if (score === 'UNABLE_TO_COMPLETE') return { cls: 'unable', label: '无法完成' };
    return { cls: 'unable', label: '未填' };
  }

  function statusBadgeHtml(status) {
    var map = {
      DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
      RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
    };
    var entry = map[status] || ['', status];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      '<p class="subtitle">' + subtitle + '</p></div>' + (right || '') + '</div>';
  }

  function topbarHtml() {
    var acc = account();
    var nav = [
      ['工作台', 'clock', workbenchUrl('doctor-home'), false],
      ['患者档案', 'document', workbenchUrl('patients'), false],
      ['量表记录', 'edit', workbenchUrl('evaluations'), true],
      ['就诊摘要与随访', 'check', workbenchUrl('care-plan'), false],
      ['消息', 'message', workbenchUrl('doctor-inbox'), false],
      ['帮助', 'help', workbenchUrl('doctor-help'), false]
    ];
    return '<div class="brand"><span class="brand-mark" aria-hidden="true">' + icon('brand') + '</span>AD 量表工作台</div>' +
      '<nav aria-label="主要导航">' + nav.map(function (entry) {
        return '<a class="nav-button" href="' + entry[2] + '"' + (entry[3] ? ' aria-current="page"' : '') + '>' + icon(entry[1]) + entry[0] + '</a>';
      }).join('') + '</nav>' +
      '<div class="account"><div><span class="account-name">' + acc.accountName + '</span>' +
      '<span class="account-role">' + acc.role + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + '退出当前用户</a></div>';
  }

  function demoSummary(acc) {
    if (!acc.visible) return '未获 rec-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
    if (!acc.hasReview) return '有效操作 READ，无 REVIEW（MMSE 记录使用 ASSESS 而非 EDIT，该账号缺少 ASSESS）：复核按钮禁用；直接调用复核接口返回 403 FORBIDDEN。';
    if (state.status === 'PENDING_REVIEW') return '有效操作 READ / REVIEW：可查看提交快照 ' + state.currentSub + '，通过或带原因退回。';
    if (state.status === 'RETURNED') {
      return (acc.hasEdit || acc.hasSubmit)
        ? '有效操作 READ / ASSESS / SUBMIT：记录已退回，可修订并重新提交生成新快照。'
        : '有效操作 READ：当前账号缺少 ASSESS / SUBMIT，不能修订或重新提交。';
    }
    return '有效操作 READ：记录已通过，只读查看历史快照与复核结论。';
  }

  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · READ / REVIEW / ASSESS / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ，无 REVIEW / ASSESS）'],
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

  function profileHtml(acc) {
    var snap = currentSnapshot();
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(API ? apiInfo.patient : '示例患者甲 · P-001') + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(API ? apiInfo.record : 'rec-01') + '</dd></div>' +
      '<div><dt>当前提交</dt><dd class="code">' + state.currentSub + '</dd></div>' +
      '<div><dt>提交时修订号</dt><dd class="code">' + snap.revision + '</dd></div>' +
      '<div><dt>当前修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml(state.status) + '</dd></div>' +
      '<div><dt>提交人 / 时间</dt><dd>' + escapeHtml(snap.submittedBy) + ' · ' + escapeHtml(snap.submittedAt) + '</dd></div>' +
      '<div><dt>复核账号</dt><dd>' + acc.accountName + '（' + acc.key + (acc.hasReview ? ' · 有 REVIEW' : ' · 无 REVIEW') + '）</dd></div>' +
      '</dl></section>';
  }

  function permTip(acc) {
    if (canReviewNow()) return '当前账号获 REVIEW：可处理当前待复核快照（expectedRevision ' + state.revision + '）。';
    if (state.status !== 'PENDING_REVIEW') {
      return '记录不在待复核状态（当前为 ' + statusText(state.status) + '）：按钮已禁用；重复复核返回 409。';
    }
    return '当前账号无 REVIEW 权限：按钮已禁用（家属／普通录入账号不能复核）；直接调用接口返回 403 FORBIDDEN。';
  }
  function statusText(status) {
    return { DRAFT: '草稿', PENDING_REVIEW: '待复核', RETURNED: '已退回', APPROVED: '已通过' }[status] || status;
  }

  function returnedWorkHtml(acc) {
    if (API) return '';
    if (state.status !== 'RETURNED') return '';
    var canRevise = canReviseNow();
    var canResubmit = canResubmitNow();
    return '<div class="mmse-returned-work stack">' +
      '<h3>退回后修订与重新提交（模拟）</h3>' +
      '<p class="hint">退回记录按原授权修订，保存后状态<b>保持 RETURNED</b>；重新提交须有 SUBMIT 的医务人员执行，并生成新的 submissionId 快照。旧快照与退回原因可回读。</p>' +
      '<label class="field" for="revise-note">修订说明（模拟）' +
      '<input id="revise-note" type="text" value="' + escapeHtml(state.reviseNote) + '" placeholder="例如：已核对 2.4 日期评分与 2.24 复述记录"' + (canRevise ? '' : ' disabled') + '></label>' +
      '<div class="row">' +
      '<button type="button" class="button" data-action="revise"' + (canRevise ? '' : ' disabled') + '>保存修订（模拟 PATCH）</button>' +
      (acc.hasSubmit
        ? '<button type="button" class="button primary" data-action="resubmit"' + (canResubmit ? '' : ' disabled') + '>重新提交（生成新快照）</button>'
        : (acc.visible ? '<button type="button" class="link" data-action="bypass-submit">模拟直接调用提交（应 403）</button>' : '')) +
      '</div></div>';
  }

  function reviewPanelHtml(acc) {
    var canReview = canReviewNow();
    var snap = currentSnapshot();
    return '<section class="panel stack" id="review-panel" aria-labelledby="review-title">' +
      '<div class="section-title"><h2 id="review-title">复核处理</h2>' +
      '<span>提交快照 ' + state.currentSub + ' · expectedRevision ' + state.revision + '</span></div>' +
      '<p class="hint">复核限获 REVIEW 的医生处理当前待复核快照；退回原因去除首尾空白后必填；复核不改写提交快照内容；重复复核或修订号过期返回 409。快照下方展示已保存的患者语音与原始语音转文字内容（Agents 文字简化接口预留）。</p>' +
      (state.status === 'RETURNED' ? '<p class="notice error">已退回：' + escapeHtml(snap.reason || '') + '（复核 ' + escapeHtml(snap.reviewId || '') + '，修订号 ' + snap.revision + '）。</p>' : '') +
      (state.status === 'APPROVED' ? '<p class="notice ok">已通过：复核结论 ' + escapeHtml(snap.reviewId || '') + '，提交快照 ' + escapeHtml(snap.submissionId || '') + ' 已通过，记录只读。</p>' : '') +
      '<label class="field" for="review-opinion">复核意见 / 退回原因' +
      '<textarea id="review-opinion" placeholder="通过可选填；退回时原因去除首尾空白后必填。"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.opinion) + '</textarea></label>' +
      (state.opinionError ? '<p class="field-error" id="opinion-error">' + escapeHtml(state.opinionError) + '</p>' : '') +
      '<div class="row">' +
      '<button type="button" class="button primary" data-action="approve"' + (canReview ? '' : ' disabled') + '>通过复核</button>' +
      '<button type="button" class="button" data-action="return"' + (canReview ? '' : ' disabled') + '>退回修改</button>' +
      '<span class="hint">' + permTip(acc) + '</span>' +
      '</div>' +
      returnedWorkHtml(acc) +
      (state.demoResult ? '<div class="mmse-result"><h3>模拟直接调用／重复复核</h3><pre>' + escapeHtml(state.demoResult) + '</pre></div>' : '') +
      '</section>';
  }

  function metricCard(label, value, hint) {
    return '<section class="panel stack metric-card"><h3>' + label + '</h3>' +
      '<p class="metric">' + value + '</p><p class="hint">' + hint + '</p></section>';
  }

  function snapshotLine(item) {
    var d = SNAPSHOT[item.n];
    var kind = item.kind || 'raw';
    var answerText = d.answerState === 'UNABLE_TO_COMPLETE'
      ? '无法完成'
      : (d.answer != null && d.answer !== '' ? '“' + d.answer + '”' : '未填');
    var emptyClass = (d.answer == null || d.answer === '' || d.answerState === 'UNABLE_TO_COMPLETE') ? ' empty' : '';
    var scoreClass, scoreLabel;
    if (d.score === 'ANSWERED:1') { scoreClass = 'correct'; scoreLabel = '正确 1'; }
    else if (d.score === 'ANSWERED:0') { scoreClass = 'wrong'; scoreLabel = '错误 0'; }
    else if (d.score === 'UNABLE_TO_COMPLETE') { scoreClass = 'unable'; scoreLabel = '无法完成'; }
    else { scoreClass = 'unable'; scoreLabel = '未填'; }
    return '<span class="mmse-answer-kind">' + answerLabel(kind) + '</span>' +
      '<span class="mmse-snap-answer' + emptyClass + '">' + escapeHtml(answerText) + '</span>' +
      '<span class="mmse-snap-score ' + scoreClass + '">' + scoreLabel + '</span>';
  }

  function snapshotVoiceHtml(item, d) {
    var voice = D.PATIENT_VOICE && D.PATIENT_VOICE[item.n] ? D.PATIENT_VOICE[item.n] : null;
    var loading = d.sttStatus === 'loading';
    var transcript;
    if (loading) {
      transcript = '<span class="mmse-stt-loading">正在识别患者语音（faster-whisper）…</span>';
    } else if (d.sttStatus === 'error') {
      transcript = '<span class="mmse-stt-error">语音识别失败：' + escapeHtml(d.sttError || '请重试') + '（点击「转文字」重试）</span>';
    } else {
      transcript = escapeHtml(d.transcript || '');
    }
    return '<div class="mmse-voice-info">' +
      '<div class="mmse-review-row">' +
      '<span class="status done">患者语音已保存：' + escapeHtml(d.voice) + '</span>' +
      (voice ? '<audio controls preload="none" src="' + escapeHtml(voice.src) + '"></audio>' : '') +
      (voice
        ? '<button type="button" class="mmse-stt-btn' + (loading ? ' is-loading' : '') + '" data-action="transcribe" data-item="' + item.n + '"' +
          (loading ? ' disabled' : '') + '>' + (loading ? '转文字中…' : (d.sttStatus === 'done' ? '重新转文字' : '转文字')) + '</button>'
        : '') +
      '</div>' +
      '<p class="hint">原始语音转文字（faster-whisper）：' + transcript + '</p>' +
      (d.sttStatus === 'done' ? '<p class="hint">患者语音由 faster-whisper 识别（示例患者录音）</p>' : '') +
      '<p class="hint">Agents 文字简化：接口预留，未接入；医生端当前保留原始转写内容。</p>' +
      '</div>';
  }

  function transcribeSnapshotVoice(n) {
    var d = SNAPSHOT[n];
    var voice = D.PATIENT_VOICE && D.PATIENT_VOICE[n] ? D.PATIENT_VOICE[n] : null;
    if (!d || !voice || d.sttStatus === 'loading') return;
    d.sttStatus = 'loading';
    d.sttError = '';
    render();
    refreshDomainDialog();
    fetch(voice.src, { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('无法读取示例患者录音（HTTP ' + response.status + '）');
      return response.blob();
    }).then(function (blob) {
      return new Promise(function (resolve) {
        D.SPEECH.stt(blob, n, function (err, text) { resolve({ err: err, text: text || '' }); });
      });
    }).then(function (result) {
      if (result.err) {
        d.sttStatus = 'error';
        d.sttError = result.err.message || '语音识别失败';
        render();
        refreshDomainDialog();
        return;
      }
      d.transcript = result.text || '';
      d.sttStatus = 'done';
      d.sttError = '';
      render();
      refreshDomainDialog();
    }).catch(function (error) {
      d.sttStatus = 'error';
      d.sttError = (error && error.message) || '无法读取示例患者录音';
      render();
      refreshDomainDialog();
    });
  }

  function snapshotItemHtml(item) {
    var p = pad(item.n);
    var d = SNAPSHOT[item.n];
    return '<div class="question mmse-review-item" id="review-item-' + p + '">' +
      '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + escapeHtml(item.text) + '</h3>' +
      '<span class="hint code">mmse.item_' + p + '.answer · mmse.item_' + p + '.score</span></div>' +
      (item.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
      '<div class="mmse-snap-line">' + snapshotLine(item) + '</div>' +
      (d.retries ? '<p class="hint" style="margin-top:4px">补练记录（第 2–6 遍）：' + escapeHtml(d.retries) + '</p>' : '') +
      (d.voice ? snapshotVoiceHtml(item, d) : '') +
      (d.video ? '<p class="hint" style="margin-top:4px">动作视频：<span class="status done">' + escapeHtml(d.video) + ' · 医生端可回放</span></p>' : '') +
      (d.evidence ? '<p class="hint" style="margin-top:4px">临摹图片：<span class="status done">' + escapeHtml(d.evidence) + ' · 医生端可查看</span></p>' : '') +
      '</div>';
  }

  function snapshotSectionsHtml() {
    return SECTIONS.map(function (sec) {
      return '<section class="panel stack mmse-section" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
        '<div class="section-title"><h2 id="' + sec.id + '-title">' + sec.title + '</h2>' +
        '<span>' + sec.range + ' · 共 ' + sec.items.length + ' 题</span></div>' +
        '<div>' + sec.items.map(snapshotItemHtml).join('') + '</div></section>';
    }).join('');
  }

  function historyHtml() {
    var rows = state.snapshots.map(function (snap) {
      return '<tr><td class="code">' + snap.submissionId + '</td><td class="code">' + snap.revision + '</td>' +
        '<td>' + statusBadgeHtml(snap.status) + '</td><td class="code">' + escapeHtml(snap.reviewId) + '</td>' +
        '<td>' + escapeHtml(snap.reviewer) + '</td><td>' + escapeHtml(snap.reason) + '</td>' +
        '<td class="code">' + escapeHtml(snap.submittedAt) + '</td></tr>';
    }).join('');
    var hasDecided = state.snapshots.some(function (snap) { return snap.reviewId !== '—'; });
    return '<section class="panel stack" id="snapshot-history" aria-labelledby="history-title">' +
      '<div class="section-title"><h2 id="history-title">提交快照与复核结论</h2><span>当前提交 ' + state.currentSub + '</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>submissionId</th><th>提交时修订号</th><th>结论状态</th>' +
      '<th>复核 ID</th><th>复核人</th><th>退回原因</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">每次提交最多一条复核结论；旧快照（如 sub-01 的退回结论与当时内容）仍可按授权回读。重复复核同一快照返回 409 STATE_CONFLICT，修订号过期返回 409 REVISION_CONFLICT。</p>' +
      (hasDecided && !API ? '<div><button type="button" class="link" data-action="bypass-repeat">模拟重复复核已处理快照（应返回 409）</button></div>' : '') +
      '</section>';
  }

  function auditHtml() {
    var rows = state.audit.map(function (entry) {
      return '<tr><td class="code">' + escapeHtml(entry.time) + '</td><td>' + escapeHtml(entry.who) + '</td>' +
        '<td>' + escapeHtml(entry.action) + '</td><td>' + escapeHtml(entry.note) + '</td></tr>';
    }).join('');
    return '<section class="panel stack" aria-labelledby="audit-title">' +
      '<h2 id="audit-title">审计 / 修改轨迹</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>说明</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">记录操作人、时间、状态变化、退回原因与关键修改轨迹；提交人与复核人分别留痕。</p></section>';
  }

  function asideHtml() {
    var s = snapshotStats();
    var sectionLinks = SECTIONS.map(function (sec) {
      return '<a href="#' + sec.id + '">' + sec.navLabel + ' <span class="code">' + sec.items.length + ' 项</span></a>';
    }).join('');
    var response = state.lastResponse || state.demoResult || '点击复核操作后查看请求与响应。';
    return '<aside class="panel aside stack" aria-label="复核概览">' +
      '<div><h2>复核概览</h2><p class="metric" aria-hidden="true">' + (s.total === null ? '—' : s.total) +
      '<span style="font-size:14px;color:var(--muted);font-weight:400"> / 30</span></p>' +
      '<p class="hint">正确 ' + s.correct + ' 项 · 错误 ' + s.wrong + ' 项 · 无法完成 ' + s.unable + ' 项 · 未评 ' + s.missing + ' 项</p></div>' +
      '<nav class="section-links" aria-label="快照章节">' + sectionLinks + '</nav>' +
      '<details class="mmse-preview"' + (state.lastResponse || state.demoResult ? ' open' : '') + '>' +
      '<summary>模拟接口请求／响应</summary><pre id="review-response">' + escapeHtml(response) + '</pre></details>' +
      '</aside>';
  }

  // ---------- 复核报告：弹窗（患者原回答与医生评分） ----------
  var domainDialog = null;
  function ensureDomainDialog() {
    if (!domainDialog) {
      domainDialog = document.createElement('dialog');
      domainDialog.className = 'mmse-domain-dialog';
      document.body.appendChild(domainDialog);
      domainDialog.addEventListener('click', function (ev) {
        var transcribeBtn = ev.target.closest && ev.target.closest('[data-action="transcribe"]');
        if (transcribeBtn) { transcribeSnapshotVoice(Number(transcribeBtn.dataset.item)); return; }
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
  function domainItemHtml(item) {
    var d = SNAPSHOT[item.n] || {};
    var answerText = d.answer == null || d.answer === '' ? '未填' : d.answer;
    var sb = scoreBadge(d.score);
    var extras = '';
    if (d.voice) extras += snapshotVoiceHtml(item, d);
    if (d.video) extras += '<p class="hint">动作视频：' + escapeHtml(d.video) + '</p>';
    if (d.retries) extras += '<p class="hint">补练记录（第 2–6 遍）：' + escapeHtml(d.retries) + '</p>';
    if (d.evidence) {
      if (API) {
        extras += '<p class="hint">临摹图片：<a href="/api/attachments/' + encodeURIComponent(d.evidence) + '/content" target="_blank" rel="noopener">查看附件 ' + escapeHtml(d.evidence) + '</a></p>';
      } else {
        extras += '<p class="hint">临摹图片：' + escapeHtml(d.evidence) + '</p>';
      }
    }
    return '<div class="mmse-domain-item">' +
      '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + escapeHtml(item.text) + '</h3></div>' +
      '<div class="mmse-snap-line">' +
      '<span class="mmse-answer-kind">患者原回答</span>' +
      '<span class="mmse-snap-answer' + (d.answer == null || d.answer === '' ? ' empty' : '') + '">' + escapeHtml(answerText) + '</span>' +
      '<span class="mmse-answer-kind">医生评分</span>' +
      '<span class="mmse-snap-score ' + sb.cls + '">' + sb.label + '</span>' +
      '</div>' + extras + '</div>';
  }
  function domainDialogContentHtml(sec) {
    var sc = sectionScore(sec);
    return '<div class="mmse-dialog-head"><h2>' + escapeHtml(sec.navLabel) + ' · 患者原回答与医生评分</h2>' +
      '<button type="button" class="button mmse-dialog-close" data-action="close-domain">关闭</button></div>' +
      '<p class="hint">' + escapeHtml(sec.title) + ' · 得分 ' + sc.got + ' / ' + sc.total + ' · 提交快照 ' + state.currentSub + '</p>' +
      '<div class="mmse-domain-list">' + sec.items.map(domainItemHtml).join('') + '</div>';
  }
  function refreshDomainDialog() {
    if (!domainDialog || !domainDialog.hasAttribute('open')) return;
    var sec = null;
    SECTIONS.forEach(function (s) { if (s.id === domainDialog.dataset.section) sec = s; });
    if (sec) domainDialog.innerHTML = domainDialogContentHtml(sec);
  }
  function openDomainDialog(secId) {
    var sec = null;
    SECTIONS.forEach(function (s) { if (s.id === secId) sec = s; });
    if (!sec) return;
    var dlg = ensureDomainDialog();
    dlg.dataset.section = sec.id;
    dlg.innerHTML = domainDialogContentHtml(sec);
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', '');
  }

  // ---------- 复核报告：复核人员签字板（弹窗手写，类似备忘录） ----------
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

  // ---------- 复核报告：各区块 HTML ----------
  function basicInfoHtml() {
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">一、患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者编号</td><td>' + PATIENT_INFO.id + '</td></tr>' +
      '<tr><td>年龄</td><td>' + PATIENT_INFO.age + '</td></tr>' +
      '<tr><td>性别</td><td>' + PATIENT_INFO.sex + '</td></tr>' +
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '</td></tr>' +
      '<tr><td>评估量表</td><td>' + PATIENT_INFO.scale + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + PATIENT_INFO.date + '</td></tr>' +
      '</tbody></table></div></section>';
  }
  function domainRowHtml(sec, canReview) {
    var sc = sectionScore(sec);
    var agree = state.agree[sec.id] || '';
    var dis = canReview ? '' : ' disabled';
    return '<tr id="domain-' + sec.id + '">' +
      '<td><button type="button" class="link mmse-domain-link" data-action="open-domain" data-section="' + sec.id + '">' + escapeHtml(sec.navLabel) + '</button></td>' +
      '<td class="code mmse-domain-score">' + sc.got + '/' + sc.total + '</td>' +
      '<td><span class="mmse-agree">' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + sec.id + '" data-agree="' + sec.id + '" value="yes"' + (agree === 'yes' ? ' checked' : '') + dis + '> 是</label>' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + sec.id + '" data-agree="' + sec.id + '" value="no"' + (agree === 'no' ? ' checked' : '') + dis + '> 否</label>' +
      '</span></td>' +
      '<td>' + (agree === 'no'
        ? '<input type="text" class="mmse-disagree-input" data-disagree="' + sec.id + '" value="' + escapeHtml(state.disagreeIssue[sec.id] || '') + '" placeholder="请填写问题是什么"' + dis + '>'
        : '<span class="hint">—</span>') + '</td>' +
      '</tr>';
  }
  function scorePanelHtml(canReview) {
    var stats = snapshotStats();
    var total = stats.total === null ? '—' : stats.total;
    var tag = (stats.total !== null && stats.total < 30)
      ? '<span class="status pending">需要关注</span>'
      : '<span class="status done">未见明显异常</span>';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">MMSE总分</span>' +
      '<p class="mmse-report-total-value">' + total + '<span> / 30</span></p></div>' + tag + '</div>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>认知维度</th><th>得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      SECTIONS.map(function (sec) { return domainRowHtml(sec, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击“认知维度”名称可弹出窗口，查看患者原回答与医生评分；对得分选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<div>' + SECTIONS.map(function (sec) {
        return '<div class="mmse-check-row">' +
          '<div class="mmse-check-label"><strong>' + escapeHtml(sec.navLabel) + '</strong></div>' +
          '<div class="mmse-check-options">' +
          gradedOptionsHtml('analysis-' + sec.id, 'data-analysis', sec.id, ANALYSIS_LEVELS, state.analysisChecks[sec.id] || '', canReview) +
          '</div></div>';
      }).join('') + '</div></section>';
  }
  function opinionPanelHtml(acc, canReview) {
    var snap = currentSnapshot();
    return '<section class="panel stack" id="review-panel" aria-labelledby="review-title">' +
      '<h2 id="review-title">五、综合复核意见</h2>' +
      '<label class="field" for="review-opinion">请复核者填写' +
      '<textarea id="review-opinion" rows="4" placeholder="请填写综合复核意见"' + (canReview ? '' : ' disabled') + '>' + escapeHtml(state.opinion) + '</textarea></label>' +
      '<p class="hint">本栏为复核报告内容（原型）；对接 POST /api/scale-records/{recordId}/submissions/{submissionId}/review 时，退回才携带 reason（去首尾空白后 1–1000 字符），通过不得携带非空 reason。</p>' +
      (state.opinionError ? '<p class="field-error" id="opinion-error">' + escapeHtml(state.opinionError) + '</p>' : '') +
      (state.status === 'APPROVED' ? '<p class="notice ok">已通过：复核结论 ' + escapeHtml(snap.reviewId || '') + '，提交快照 ' + escapeHtml(snap.submissionId || '') + ' 已通过，记录只读。</p>' : '') +
      (state.status === 'RETURNED' ? '<p class="notice error">已退回：' + escapeHtml(state.returnReason || snap.reason || '') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '；录入方重新打开记录可继续修改并重新提交。</p>' : '') +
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

  // 通过复核前的完成度检查：上方内容全部完成 + 医生签字
  function approveChecklist() {
    var missing = [];
    var agreeOk = SECTIONS.every(function (sec) {
      var a = state.agree[sec.id];
      if (!a) return false;
      if (a === 'no' && !((state.disagreeIssue[sec.id] || '').trim())) return false;
      return true;
    });
    if (!agreeOk) missing.push('各认知维度“是否同意”（选“否”需填写问题是什么）');
    var checksOk = REVIEW_ASPECTS.every(function (a) { return !!state.reviewChecks[a.key]; });
    if (!checksOk) missing.push('评分复核情况 4 项');
    var analysisOk = SECTIONS.every(function (sec) { return !!state.analysisChecks[sec.id]; });
    if (!analysisOk) missing.push('认知能力分析 7 项');
    if (!state.opinion.trim()) missing.push('综合复核意见');
    if (!state.suggestion.trim()) missing.push('后续建议');
    if (!state.signature) missing.push('复核人员签字');
    return missing;
  }
  function approveHintText(acc) {
    if (state.status === 'APPROVED') return '复核已通过，报告只读。';
    if (!canReviewNow()) return '当前账号无复核权限，不能通过复核。';
    var missing = approveChecklist();
    return missing.length
      ? '完成上方全部内容后可点击通过复核，还差：' + missing.join('、') + '。'
      : '以上内容已全部完成，可以点击“通过复核”。';
  }
  function approvePanelHtml(acc) {
    var ready = canReviewNow() && approveChecklist().length === 0;
    var canReview = canReviewNow();
    return '<section class="panel stack mmse-approve-panel" id="report-approve" aria-labelledby="approve-title">' +
      '<div class="row between"><div><h2 id="approve-title">复核结论</h2>' +
      '<p class="hint" id="approve-hint">' + escapeHtml(approveHintText(acc)) + '</p>' +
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
    if (hintEl) hintEl.textContent = approveHintText(account());
  }

  // ---------- 退回修改弹窗：填写退回原因后确认 ----------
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

  // ---------- 提交历史与退回原因（保留上一版答卷） ----------
  function historyFieldsFor(entry) {
    if (entry && entry.fields) return entry.fields;
    return reviewSnapshotFields();
  }
  function historyAnswersHtml(entry) {
    var fields = historyFieldsFor(entry);
    var parts = [];
    for (var n = 1; n <= 30; n++) {
      var f = fields[n] || {};
      var scoreText = '';
      if (f.score && f.score !== 'UNANSWERED') {
        scoreText = '（' + (f.score === 'ANSWERED:1' ? '正确 1' : (f.score === 'ANSWERED:0' ? '错误 0' : (f.score === 'UNABLE_TO_COMPLETE' ? '无法完成' : '未填'))) + '）';
      }
      parts.push('2.' + n + '：' + escapeHtml(f.answer || (f.unable ? '无法完成' : '未填')) + scoreText);
    }
    return '<details class="mmse-history-details"><summary>查看该版本答卷</summary><p class="hint mmse-history-answers">' + parts.join('；') + '</p></details>';
  }
  function historyPanelHtml() {
    var entries = state.history && state.history.length ? state.history : [];
    var rows = entries.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td>' +
        '<td>' + statusBadgeHtml(h.status) + '</td>' +
        '<td class="mmse-history-reason">' + escapeHtml(h.reason || '—') + '</td>' +
        '<td>' + escapeHtml(h.reviewedBy || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.submittedAt || '—') + '</td></tr>';
    }).join('');
    var details = entries.map(function (h) {
      return '<div class="mmse-history-entry"><strong>' + escapeHtml(h.submissionId || '—') + ' · ' +
        statusBadgeHtml(h.status) + '</strong>' + (h.reason ? ' · 退回原因：' + escapeHtml(h.reason) : '') +
        historyAnswersHtml(h) + '</div>';
    }).join('');
    return '<section class="panel stack" id="report-history" aria-labelledby="history-title">' +
      '<div class="section-title"><h2 id="history-title">提交历史与退回原因</h2><span>当前提交 ' + escapeHtml(state.currentSub) + '</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p>' +
      details + '</section>';
  }

  // 与医生版 mmse-form-scored.html 同一外壳：记录信息 + 左侧复核表单 + 右侧填写进度栏
  function reviewProfileHtml(acc) {
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(API ? apiInfo.patient : '示例患者甲 · P-001') + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(API ? apiInfo.date : '2026-12-16') + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(API ? apiInfo.record : 'rec-01') + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>' + (API
        ? escapeHtml('MMSE v' + (apiInfo.scaleVersion || '?') + ' · 规则版本 ' + (apiInfo.ruleVersion || '—'))
        : 'MMSE v1 · 规则版本 ad-course-mmse-v1') + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml(state.status) + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + (API ? escapeHtml(apiInfo.submittedBy || '—') : '录入员 01（zhang）') + '</dd></div>' +
      '<div><dt>复核账号</dt><dd>' + escapeHtml(acc.accountName) + '（' + acc.key + '）</dd></div>' +
      '</dl></section>';
  }

  function reviewAsideHtml() {
    var stats = snapshotStats();
    var done = 30 - stats.missing;
    var percent = Math.round(done * 100 / 30);
    var total = stats.total === null ? '—' : String(stats.total);
    var hint = stats.total === null
      ? '评分未完成，不生成总分。'
      : ('30 项均已评分' + (stats.unable > 0 ? '（“无法完成”' + stats.unable + ' 项按 0 分计）' : '') +
        '，合计 ' + stats.total + ' / 30。总分由服务端规则生成，此处为本地预估。');
    var links = SECTIONS.map(function (sec) {
      var sc = sectionScore(sec);
      return '<a href="#domain-' + sec.id + '">' + escapeHtml(sec.navLabel) + ' <span class="code">' + sc.got + ' / ' + sc.total + '</span></a>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取「综合复核意见」去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">' + percent + '%</p>' +
      '<p id="score-count" class="hint">已评 ' + done + ' / 30 项 · 有效数值 ' + (done - stats.unable) + ' 项 · 无法完成 ' + stats.unable + ' 项 · 未评 ' + stats.missing + ' 项</p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="30" aria-valuenow="' + done + '" aria-label="MMSE 填写进度" style="--portion:' + (done / 30).toFixed(3) + '">' +
      '<span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>预估总分</h3><p id="mmse-total" class="metric" style="font-size:28px">' + total + '</p>' +
      '<p id="mmse-total-hint" class="hint">' + escapeHtml(hint) + '</p>' +
      '<p class="hint mmse-cutoff-hint">节点分数：17 分（文盲）· 20 分（1–6 年）· 24 分（&gt;6 年）</p></div>' +
      '<nav class="section-links" aria-label="表单章节">' + links + '</nav>' +
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview">' + escapeHtml(preview) + '</pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
      (state.demoResult ? '<div class="mmse-result"><h3>模拟直接调用／重复复核</h3><pre>' + escapeHtml(state.demoResult) + '</pre></div>' : '') +
      '</aside>';
  }

  function render() {
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 MMSE 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MMSE 复核记录…</p>';
      return;
    }
    document.getElementById('topbar').innerHTML = topbarHtml();
    var acc = account();
    var html = '<a class="back" href="' + WORKBENCH_URL + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>';
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 rec-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    var canReview = canReviewNow();
    html += pageHeadHtml('简明精神状态检查（MMSE）', '', statusBadgeHtml(state.status));
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += reviewProfileHtml(acc);
    html += '<div class="workspace">' +
      '<div class="stack mmse-report mmse-review-form">' +
      basicInfoHtml() +
      scorePanelHtml(canReview) +
      reviewChecksPanelHtml(canReview) +
      analysisPanelHtml(canReview) +
      opinionPanelHtml(acc, canReview) +
      suggestionPanelHtml(canReview) +
      signaturePanelHtml(acc, canReview) +
      historyPanelHtml() +
      approvePanelHtml(acc) +
      '</div>' +
      reviewAsideHtml() +
      '</div>';
    app.innerHTML = html;
  }

  function addAudit(action, note, who) {
    state.audit.push({
      time: '2026-12-16 11:02',
      who: who || (account().accountName + '（' + account().key + '）'),
      action: action, note: note
    });
  }

  function review(decision, explicitReason) {
    var acc = account();
    var snap = currentSnapshot();
    var path = '/api/scale-records/rec-01/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: decision };
    if (decision === 'RETURN') req.reason = explicitReason !== undefined ? String(explicitReason).trim() : state.opinion.trim();
    state.demoResult = '';

    if (!acc.hasReview) {
      state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2) +
        '\n\n仅获 REVIEW 的医生可复核当前待复核快照。';
      render();
      return;
    }
    if (state.status !== 'PENDING_REVIEW') {
      state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2);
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
    if (decision === 'RETURN' && (req.reason === '' || req.reason.length > 1000)) {
      state.opinionError = '422 VALIDATION_FAILED：退回原因去除首尾空白后必填（1–1000 字符）。';
      state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 422\n' + JSON.stringify({
          code: 'VALIDATION_FAILED', message: '提交的数据未通过校验',
          fieldErrors: [{ fieldId: null, occurrenceKey: null, path: 'reason', message: '仅退回时填写原因，长度为 1 至 1000 字符' }]
        }, null, 2);
      state.feedback = { type: 'error', text: '退回被拦截：422 VALIDATION_FAILED，状态与修订号保持 待复核／' + state.revision + '，补填原因后可重试。' };
      render();
      return;
    }

    if (API) {
      state.opinionError = '';
      state.demoResult = '';
      var apiReq = { expectedRevision: state.revision, decision: decision };
      if (decision === 'RETURN') apiReq.reason = String(req.reason || '').trim();
      API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions/' +
        encodeURIComponent(state.currentSub) + '/review', apiReq).then(function (result) {
        state.revision = result.revision;
        state.status = result.status;
        var snapNow = currentSnapshot();
        snapNow.status = state.status;
        snapNow.reviewId = result.reviewId || '—';
        snapNow.reviewer = account().accountName;
        if (decision === 'RETURN') snapNow.reason = String(apiReq.reason || '');
        var histNow = (state.history || []).slice();
        for (var hi = histNow.length - 1; hi >= 0; hi--) {
          if (histNow[hi].submissionId === state.currentSub) {
            histNow[hi].status = state.status;
            histNow[hi].reviewId = result.reviewId || '';
            histNow[hi].reviewedBy = account().accountName;
            histNow[hi].reason = decision === 'RETURN' ? String(apiReq.reason || '') : '';
            break;
          }
        }
        state.history = histNow;
        state.returnReason = decision === 'RETURN' ? String(apiReq.reason || '') : '';
        state.returnReviewer = account().accountName;
        state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions/' + state.currentSub + '/review\n\nREQUEST\n' +
          JSON.stringify(apiReq, null, 2) + '\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
        state.feedback = {
          type: 'ok',
          text: decision === 'APPROVE'
            ? '复核通过：reviewId=' + (result.reviewId || '—') + '，状态 APPROVED，revision=' + result.revision + '。'
            : '已退回：reviewId=' + (result.reviewId || '—') + '，状态 RETURNED，revision=' + result.revision + '。'
        };
        state.returnLink = { url: '/scales', label: '返回量表记录' };
        addAudit(decision === 'APPROVE' ? '复核通过' : '复核退回',
          (decision === 'RETURN' ? '原因：' + String(apiReq.reason || '') + '；' : '') +
          '生成复核结论 ' + (result.reviewId || '—') + '，revision ' + result.revision);
        render();
      }).catch(function (error) {
        state.feedback = { type: 'error', text: '复核请求失败：' + API.errorText(error) };
        render();
      });
      return;
    }

    state.reviewSeq += 1;
    var reviewId = 'rev-' + pad(state.reviewSeq);
    state.revision += 1;
    state.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED';
    state.opinionError = '';
    var reasonText = decision === 'RETURN' ? String(req.reason || '').trim() : '';
    var reviewerLabel = acc.accountName + '（' + acc.key + '）';
    state.returnReason = reasonText;
    state.returnReviewer = reviewerLabel;
    snap.status = state.status;
    snap.reviewId = reviewId;
    snap.reviewer = acc.key;
    if (decision === 'RETURN') snap.reason = reasonText;
    // 更新提交历史：保留上一版答卷与退回原因（优先使用录入方提交时写入的共享答卷，而非静态示例）
    var sharedBefore = readShared();
    var previousFields = (sharedBefore && sharedBefore.fields) ? sharedBefore.fields : reviewSnapshotFields();
    var hist = (state.history || []).slice();
    var hit = -1;
    for (var hi = hist.length - 1; hi >= 0; hi--) {
      if (hist[hi].submissionId === state.currentSub) { hit = hi; break; }
    }
    if (hit < 0) {
      hist.push({ submissionId: state.currentSub, revision: state.revision - 1, status: state.status, fields: previousFields });
      hit = hist.length - 1;
    }
    hist[hit].status = state.status;
    hist[hit].reviewId = reviewId;
    hist[hit].reviewedBy = reviewerLabel;
    hist[hit].reason = reasonText;
    hist[hit].reviewedAt = '2026-12-16 11:02';
    if (!hist[hit].fields) hist[hit].fields = previousFields;
    state.history = hist;
    writeShared({
      status: state.status, revision: state.revision, submissionId: state.currentSub,
      returnReason: reasonText, returnReviewer: reviewerLabel, history: hist
    });
    var resp = { recordId: 'rec-01', submissionId: state.currentSub, reviewId: reviewId, status: state.status, revision: state.revision };
    state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify(resp, null, 2);
    state.feedback = {
      type: 'ok',
      text: (decision === 'APPROVE'
        ? '复核通过（模拟）：reviewId=' + reviewId + '，状态 APPROVED，revision=' + state.revision + '。记录对录入方保持只读。'
        : '已退回（模拟）：reviewId=' + reviewId + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录，录入方重新打开同一份记录可看到「已退回」、退回原因和「继续修改」。') +
        '即将返回医生工作台“量表复核”…'
    };
    state.returnLink = { url: WORKBENCH_URL, label: '返回医生工作台 · 量表复核' };
    addAudit(decision === 'APPROVE' ? '复核通过' : '复核退回',
      (decision === 'RETURN' ? '原因：' + reasonText + '；' : '') + '生成复核结论 ' + reviewId + '，revision ' + state.revision);
    render();
    returnToWorkbench();
  }

  // 后端 PATCH /answers 返回的可写字段清单（MMSE 使用 ASSESS；派生总分 mmse.total_score 不可写）
  function reviewEditableFieldIds() {
    var ids = [];
    for (var n = 1; n <= 30; n++) {
      var p = pad(n);
      ids.push('mmse.item_' + p + '.answer');
      ids.push('mmse.item_' + p + '.score');
      if (n >= 11 && n <= 13) ids.push('mmse.item_' + p + '.repeat_presented');
    }
    return ids;
  }

  function revise() {
    var acc = account();
    var path = '/api/scale-records/rec-01/answers';
    state.demoResult = '';
    if (!acc.hasEdit) {
      state.demoResult = 'PATCH ' + path + '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
      render();
      return;
    }
    if (state.status !== 'RETURNED') {
      state.demoResult = 'PATCH ' + path + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2);
      render();
      return;
    }
    var expected = state.revision;
    state.revision += 1;
    // 后端要求 changes / scoreChanges 至少传一项变更（空变更返回 400 INVALID_REQUEST）
    var req = {
      expectedRevision: expected,
      changes: [{ fieldId: 'mmse.item_04.answer', occurrenceKey: 'default', answerState: 'ANSWERED', value: '16 号' }]
    };
    var resp = {
      recordId: 'rec-01', scaleCode: 'MMSE', scaleVersion: '1', ruleVersion: 'ad-course-mmse-v1',
      status: 'RETURNED', revision: state.revision,
      answers: req.changes, scores: [],
      editableFieldIds: reviewEditableFieldIds()
    };
    state.lastResponse = 'PATCH ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 200\n' + JSON.stringify(resp, null, 2);
    state.feedback = { type: 'ok', text: '修订已保存（模拟）：状态保持 RETURNED，revision → ' + state.revision + '。' };
    addAudit('保存修订', (state.reviseNote.trim() || '修订草稿') + '；状态保持 RETURNED，revision ' + state.revision);
    render();
  }

  function resubmit() {
    var acc = account();
    var path = '/api/scale-records/rec-01/submissions';
    state.demoResult = '';
    if (!acc.hasSubmit) {
      state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify({ expectedRevision: state.revision }, null, 2) +
        '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2);
      render();
      return;
    }
    if (state.status !== 'RETURNED') {
      state.demoResult = 'POST ' + path + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2);
      render();
      return;
    }
    var expected = state.revision;
    state.revision += 1;
    var newSub = 'sub-' + pad(state.snapshots.length + 1);
    state.currentSub = newSub;
    state.status = 'PENDING_REVIEW';
    state.opinion = '';
    state.opinionError = '';
    state.reviseNote = '';
    state.snapshots.push({
      submissionId: newSub, revision: state.revision, submittedAt: '2026-12-16 11:05',
      submittedBy: '录入员 01（zhang）', status: 'PENDING_REVIEW',
      reviewId: '—', reviewer: '—', reason: '—'
    });
    state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify({ expectedRevision: expected }, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify({ recordId: 'rec-01', submissionId: newSub, status: 'PENDING_REVIEW', revision: state.revision }, null, 2);
    state.feedback = { type: 'ok', text: '已重新提交（模拟）：生成新快照 ' + newSub + '，状态 PENDING_REVIEW，revision=' + state.revision + '；旧快照 sub-01 的退回原因仍可回读。' };
    addAudit('重新提交', '已退回→待复核；生成新快照 ' + newSub + '（旧快照保留）', '录入员 01（zhang）');
    render();
  }

  function bypassReview() {
    var acc = account();
    var path = '/api/scale-records/rec-01/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: 'APPROVE' };
    state.lastResponse = '';
    state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号无操作权限' }, null, 2) +
      '\n\n' + acc.accountName + '（' + acc.key + '）无 REVIEW 权限，复核被拒绝；原状态与快照保持不变。';
    render();
  }

  function bypassRepeat() {
    var decided = null;
    for (var i = 0; i < state.snapshots.length; i++) {
      if (state.snapshots[i].reviewId !== '—') { decided = state.snapshots[i]; break; }
    }
    if (!decided) return;
    var path = '/api/scale-records/rec-01/submissions/' + decided.submissionId + '/review';
    var req = { expectedRevision: state.revision, decision: 'APPROVE' };
    state.lastResponse = '';
    state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '记录状态或提交对象不符' }, null, 2) +
      '\n\n原复核结论保持唯一；旧快照 ' + decided.submissionId + ' 仍可回读。';
    render();
  }

  // ---------- 事件委托 ----------
  app.addEventListener('input', function (event) {
    var target = event.target;
    if (target.id === 'review-opinion') {
      state.opinion = target.value;
      if (state.opinionError) {
        state.opinionError = '';
        var errEl = document.getElementById('opinion-error');
        if (errEl) errEl.hidden = true;
      }
    } else if (target.id === 'revise-note') {
      state.reviseNote = target.value;
    } else if (target.id === 'review-suggestion') {
      state.suggestion = target.value;
    } else if (target.matches('[data-disagree]')) {
      state.disagreeIssue[target.dataset.disagree] = target.value;
    }
    refreshApproveState();
  });

  app.addEventListener('change', function (event) {
    var target = event.target;
    if (target.id === 'demo-account') {
      state = baseline();
      state.account = target.value;
      render();
      return;
    }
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
      return;
    }
  });

  app.addEventListener('click', function (event) {
    var button = event.target.closest('[data-action]');
    if (!button) return;
    switch (button.dataset.action) {
      case 'approve': review('APPROVE'); break;
      case 'return': openReturnDialog(); break;
      case 'revise': revise(); break;
      case 'resubmit': resubmit(); break;
      case 'bypass-review': bypassReview(); break;
      case 'bypass-submit': resubmit(); break;
      case 'bypass-repeat': bypassRepeat(); break;
      case 'reset-demo': {
        var key = state.account;
        state = baseline();
        state.account = key;
        render();
        break;
      }
      case 'open-domain': openDomainDialog(button.dataset.section); break;
      case 'open-signature': openSignatureDialog(); break;
      case 'transcribe': transcribeSnapshotVoice(Number(button.dataset.item)); break;
    }
  });

  // ---------- T-020：真实接口模式（recordId + submissionId 来自 URL） ----------
  function applyApiRecord(detail, snapshot) {
    Object.keys(SNAPSHOT).forEach(function (k) { delete SNAPSHOT[k]; });
    for (var n = 1; n <= 30; n++) SNAPSHOT[n] = { answer: '', score: 'UNANSWERED' };
    if (snapshot) {
      (snapshot.answers || []).forEach(function (entry) {
        var m = /^mmse\.item_(\d+)\.(answer|retries|repeat_presented|evidence)$/.exec(entry.fieldId || '');
        if (!m) return;
        var d = SNAPSHOT[Number(m[1])];
        if (!d) return;
        if (m[2] === 'answer') {
          if (entry.answerState === 'UNABLE_TO_COMPLETE') d.answerState = 'UNABLE_TO_COMPLETE';
          else if (entry.answerState === 'ANSWERED' && entry.value != null) d.answer = String(entry.value);
        } else if (m[2] === 'retries') {
          if (entry.answerState === 'ANSWERED' && Array.isArray(entry.value)) d.retries = entry.value.join('；');
        } else if (m[2] === 'repeat_presented') {
          if (entry.answerState === 'ANSWERED' && entry.value === true) d.repeatPresented = true;
        } else if (m[2] === 'evidence') {
          if (entry.answerState === 'ANSWERED' && entry.value != null) d.evidence = String(entry.value);
        }
      });
      (snapshot.scores || []).forEach(function (entry) {
        var m = /^mmse\.item_(\d+)\.score$/.exec(entry.fieldId || '');
        if (!m) return;
        var d = SNAPSHOT[Number(m[1])];
        if (!d) return;
        if (entry.answerState === 'UNABLE_TO_COMPLETE') d.score = 'UNABLE_TO_COMPLETE';
        else if (entry.answerState === 'ANSWERED' && (entry.value === 0 || entry.value === 1)) d.score = 'ANSWERED:' + entry.value;
        else d.score = 'UNANSWERED';
      });
    }
    state.status = detail.status || 'DRAFT';
    state.revision = typeof detail.revision === 'number' ? detail.revision : 0;
    state.currentSub = (snapshot && snapshot.submissionId) || API.submissionId || '—';
    if (detail.scaleVersion) apiInfo.scaleVersion = String(detail.scaleVersion);
    if (detail.ruleVersion) apiInfo.ruleVersion = String(detail.ruleVersion);
    apiAccount.hasReview = (detail.effectiveActions || []).indexOf('REVIEW') >= 0;
    apiAccount.hasEdit = false;
    apiAccount.hasSubmit = false;
    apiAccount.visible = true;
    var review = snapshot && snapshot.review;
    apiInfo.record = API.recordId;
    apiInfo.submittedBy = (snapshot && snapshot.submittedBy) || '—';
    state.returnReason = review ? (review.reason || '') : '';
    state.returnReviewer = review ? (review.reviewedBy || '') : '';
    state.snapshots = [{
      submissionId: state.currentSub,
      revision: state.revision,
      submittedAt: (snapshot && snapshot.submittedAt) || '—',
      submittedBy: (snapshot && snapshot.submittedBy) || '—',
      status: state.status,
      reviewId: review ? (review.reviewId || '—') : '—',
      reviewer: review ? (review.reviewedBy || '—') : '—',
      reason: review ? (review.reason || '—') : '—'
    }];
    state.history = [{
      submissionId: state.currentSub,
      revision: state.revision,
      status: state.status,
      reason: review ? (review.reason || '') : '',
      reviewedBy: review ? (review.reviewedBy || '') : '',
      submittedAt: (snapshot && snapshot.submittedAt) || '—',
      submittedBy: (snapshot && snapshot.submittedBy) || '—',
      reviewId: review ? (review.reviewId || '') : ''
    }];
    state.audit = [{
      time: (snapshot && snapshot.submittedAt) || '—',
      who: (snapshot && snapshot.submittedBy) || '—',
      action: '提交',
      note: '生成快照 ' + state.currentSub + '，状态待复核，revision ' + state.revision
    }];
    if (review) {
      state.audit.push({
        time: review.reviewedAt || '—',
        who: review.reviewedBy || '—',
        action: review.decision === 'APPROVE' ? '复核通过' : '复核退回',
        note: (review.reason ? '原因：' + review.reason + '；' : '') + '生成复核结论 ' + (review.reviewId || '—')
      });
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
      if (API.assessedAt) apiInfo.date = String(API.assessedAt).slice(0, 10);
      if (patient) apiInfo.patient = (patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : '');
      else if (API.patientId) apiInfo.patient = '患者 ' + API.patientId;
      applyApiRecord(detail, snapshot);
      if (!snapshot) state.feedback = { type: 'info', text: '未找到提交快照（缺少 submissionId）：请从评估历史打开待复核记录。' };
      apiLoading = false;
      render();
    }).catch(function (error) {
      apiLoading = false;
      apiError = API.errorText(error);
      render();
    });
  }

  // 读取录入方/复核方共享的记录状态（重新提交后的新版本、退回原因、提交历史）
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
  })();

  render();
  if (API) loadApiReview();
})();
