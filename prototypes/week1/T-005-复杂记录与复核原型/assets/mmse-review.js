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
      key: 'zhang', accountName: '医生 01', role: '医生 · 示例一院',
      hasReview: true, hasEdit: true, hasSubmit: true, visible: true
    },
    staff_mmse: {
      key: 'staff_mmse', accountName: '录入员 02', role: '医务人员 · 示例一院',
      hasReview: false, hasEdit: true, hasSubmit: false, visible: true
    },
    li: {
      key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院',
      hasReview: false, hasEdit: false, hasSubmit: false, visible: false
    }
  };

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
      feedback: null,
      lastResponse: '',
      demoResult: '',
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

  function account() { return ACCOUNTS[state.account]; }
  function currentSnapshot() {
    for (var i = state.snapshots.length - 1; i >= 0; i--) {
      if (state.snapshots[i].submissionId === state.currentSub) return state.snapshots[i];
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
    var back = '../../../docs/week1/prototype/t004-fe1.html';
    var nav = [
      ['工作台', 'clock', back, false],
      ['患者档案', 'document', back, false],
      ['量表记录', 'edit', 'index.html', true],
      ['就诊摘要与随访', 'check', back, false],
      ['消息', 'message', back, false],
      ['帮助', 'help', back, false]
    ];
    return '<div class="brand"><span class="brand-mark" aria-hidden="true">' + icon('brand') + '</span>AD 量表工作台</div>' +
      '<nav aria-label="主要导航">' + nav.map(function (entry) {
        return '<a class="nav-button" href="' + entry[2] + '"' + (entry[3] ? ' aria-current="page"' : '') + '>' + icon(entry[1]) + entry[0] + '</a>';
      }).join('') + '</nav>' +
      '<div class="account"><div><span class="account-name">' + acc.accountName + '</span>' +
      '<span class="account-role">' + acc.role + '</span></div>' +
      '<a class="nav-button" href="' + back + '">' + icon('logout') + '退出当前用户</a></div>';
  }

  function demoSummary(acc) {
    if (!acc.visible) return '未获 rec-01 记录授权：读取与写入统一返回 404 NOT_FOUND，不显示任何患者或记录信息。';
    if (!acc.hasReview) return '有效操作 READ' + (acc.hasEdit ? ' / EDIT' : '') + '，无 REVIEW：复核按钮禁用；直接调用复核接口返回 403 FORBIDDEN。';
    if (state.status === 'PENDING_REVIEW') return '有效操作 READ / REVIEW：可查看提交快照 ' + state.currentSub + '，通过或带原因退回。';
    if (state.status === 'RETURNED') return '有效操作 READ / EDIT / ASSESS / SUBMIT：记录已退回，可修订并重新提交生成新快照。';
    return '有效操作 READ：记录已通过，只读查看历史快照与复核结论。';
  }

  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · 获 REVIEW / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ / EDIT，无 REVIEW）'],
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
      '<div><dt>患者</dt><dd>示例患者甲 · P-001</dd></div>' +
      '<div><dt>记录编号</dt><dd>rec-01</dd></div>' +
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

  function snapshotItemHtml(item) {
    var p = pad(item.n);
    var d = SNAPSHOT[item.n];
    return '<div class="question mmse-review-item" id="review-item-' + p + '">' +
      '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + escapeHtml(item.text) + '</h3>' +
      '<span class="hint code">mmse.item_' + p + '.answer · mmse.item_' + p + '.score</span></div>' +
      (item.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
      '<div class="mmse-snap-line">' + snapshotLine(item) + '</div>' +
      (d.retries ? '<p class="hint" style="margin-top:4px">补练记录（第 2–6 遍）：' + escapeHtml(d.retries) + '</p>' : '') +
      (d.voice ? '<div class="mmse-voice-info">' +
        '<span class="status done">患者语音已保存：' + escapeHtml(d.voice) + '</span>' +
        '<p class="hint">原始语音转文字（faster-whisper 接口预留）：' + escapeHtml(d.transcript || '') + '</p>' +
        '<p class="hint">Agents 文字简化：接口预留，未接入；医生端当前保留原始转写内容。</p>' +
        '</div>' : '') +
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
      (hasDecided ? '<div><button type="button" class="link" data-action="bypass-repeat">模拟重复复核已处理快照（应返回 409）</button></div>' : '') +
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

  function render() {
    document.getElementById('topbar').innerHTML = topbarHtml();
    var acc = account();
    var html = '<a class="back" href="index.html"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回 T-005 原型导航</a>' +
      demoBarHtml(acc);
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 rec-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-01 与复核接口均返回 404 NOT_FOUND。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    var snap = currentSnapshot();
    var stats = snapshotStats();
    html += pageHeadHtml('复核 · 简明精神状态检查（MMSE）',
      '示例患者甲 · P-001 · 示例一院 · 记录 rec-01 · 当前提交 ' + state.currentSub + ' · 来源 SRC-01 p14–15',
      statusBadgeHtml(state.status));
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    html += profileHtml(acc);
    html += '<div class="workspace"><div class="stack">' +
      reviewPanelHtml(acc) +
      '<div class="stats" aria-label="评分统计">' +
      metricCard('MMSE 总分', stats.total === null ? '—' : stats.total + ' / 30',
        stats.total === null ? '评分不全或含无法完成，未生成总分' : '由服务端规则生成 · 提交快照 ' + snap.submissionId) +
      metricCard('正确评分', stats.correct, 'ANSWERED／1 的题项数') +
      metricCard('错误评分', stats.wrong, '无法完成 ' + stats.unable + ' 项 · 未评 ' + stats.missing + ' 项') +
      '</div>' +
      '<section class="stack" aria-label="提交快照内容"><div class="section-title" style="max-width:1380px">' +
      '<h2>提交快照内容（只读）</h2><span>提交快照 ' + snap.submissionId + ' · 提交时修订号 ' + snap.revision + '</span></div>' +
      snapshotSectionsHtml() + '</section>' +
      historyHtml() + auditHtml() +
      '</div>' + asideHtml() + '</div>';
    app.innerHTML = html;
  }

  function addAudit(action, note, who) {
    state.audit.push({
      time: '2026-12-16 11:02',
      who: who || (account().accountName + '（' + account().key + '）'),
      action: action, note: note
    });
  }

  function review(decision) {
    var acc = account();
    var snap = currentSnapshot();
    var path = '/api/scale-records/rec-01/submissions/' + state.currentSub + '/review';
    var req = { expectedRevision: state.revision, decision: decision };
    if (decision === 'RETURN') req.reason = state.opinion;
    state.demoResult = '';

    if (!acc.hasReview) {
      state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号缺少复核权限' }, null, 2) +
        '\n\n仅获 REVIEW 的医生可复核当前待复核快照。';
      render();
      return;
    }
    if (state.status !== 'PENDING_REVIEW') {
      state.demoResult = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '提交对象或状态不允许本次复核' }, null, 2);
      render();
      return;
    }
    if (decision === 'RETURN' && state.opinion.trim() === '') {
      state.opinionError = '422 VALIDATION_FAILED：退回原因去除首尾空白后必填。';
      state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
        '\n\nRESPONSE 422\n' + JSON.stringify({
          code: 'VALIDATION_FAILED', message: '退回原因必填',
          fieldErrors: [{ path: '/reason', code: 'REQUIRED', message: '请填写退回原因' }]
        }, null, 2);
      state.feedback = { type: 'error', text: '退回被拦截：422 VALIDATION_FAILED，状态与修订号保持 待复核／' + state.revision + '，补填原因后可重试。' };
      render();
      return;
    }

    state.reviewSeq += 1;
    var reviewId = 'rev-' + pad(state.reviewSeq);
    state.revision += 1;
    state.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED';
    state.opinionError = '';
    snap.status = state.status;
    snap.reviewId = reviewId;
    snap.reviewer = acc.key;
    if (decision === 'RETURN') snap.reason = state.opinion.trim();
    var resp = { reviewId: reviewId, submissionId: state.currentSub, status: state.status, revision: state.revision };
    state.lastResponse = 'POST ' + path + '\n\nREQUEST\n' + JSON.stringify(req, null, 2) +
      '\n\nRESPONSE 201\n' + JSON.stringify(resp, null, 2);
    state.feedback = {
      type: 'ok',
      text: decision === 'APPROVE'
        ? '复核通过（模拟）：reviewId=' + reviewId + '，状态 APPROVED，revision=' + state.revision + '。真实环境由后端落库并保持快照唯一。'
        : '已退回（模拟）：reviewId=' + reviewId + '，状态 RETURNED，revision=' + state.revision + '；退回原因已记录，可在下方模拟修订并重新提交。'
    };
    addAudit(decision === 'APPROVE' ? '复核通过' : '复核退回',
      (decision === 'RETURN' ? '原因：' + state.opinion.trim() + '；' : '') + '生成复核结论 ' + reviewId + '，revision ' + state.revision);
    render();
  }

  function revise() {
    var acc = account();
    var path = '/api/scale-records/rec-01/answers';
    state.demoResult = '';
    if (!acc.hasEdit || state.status !== 'RETURNED') {
      state.demoResult = 'PATCH ' + path + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '当前状态不允许修订' }, null, 2);
      render();
      return;
    }
    var expected = state.revision;
    state.revision += 1;
    var req = { expectedRevision: expected, changes: [] };
    var resp = { recordId: 'rec-01', status: 'RETURNED', revision: state.revision };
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
        '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: acc.key === 'li' ? '家属不能正式提交' : '当前账号缺少 SUBMIT 权限' }, null, 2);
      render();
      return;
    }
    if (state.status !== 'RETURNED') {
      state.demoResult = 'POST ' + path + '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '当前状态不允许提交' }, null, 2);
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
      '\n\nRESPONSE 201\n' + JSON.stringify({ submissionId: newSub, status: 'PENDING_REVIEW', revision: state.revision }, null, 2);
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
      '\n\nRESPONSE 403\n' + JSON.stringify({ code: 'FORBIDDEN', message: '当前账号缺少复核权限' }, null, 2) +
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
      '\n\nRESPONSE 409\n' + JSON.stringify({ code: 'STATE_CONFLICT', message: '该提交已有复核结论或不在待复核状态' }, null, 2) +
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
    }
  });

  app.addEventListener('change', function (event) {
    if (event.target.id === 'demo-account') {
      state = baseline();
      state.account = event.target.value;
      render();
    }
  });

  app.addEventListener('click', function (event) {
    var button = event.target.closest('[data-action]');
    if (!button) return;
    switch (button.dataset.action) {
      case 'approve': review('APPROVE'); break;
      case 'return': review('RETURN'); break;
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
    }
  });

  render();
})();
