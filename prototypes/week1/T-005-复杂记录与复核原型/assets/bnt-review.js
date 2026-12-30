/* BNT 复核端脚本（FE2 · T-028 原型）。
   与仓库已提交的 MMSE 复核原型（mmse-review.html）同外壳、同格式：
   左侧工作台顶栏、返回链接、演示控制、记录信息、七节复核报告（基本 info / 评分结果 /
   评分复核情况 / 复核明细 / 综合复核意见 / 后续建议 / 复核人员签字）+ 提交历史 + 复核结论，
   右侧填写进度与接口数据预览；退回用弹窗填写原因（去首尾空白后必填），通过不携带 reason。
   本地模式与评分端共用 localStorage 键 bnt-t028-shared-v1；URL 带 recordId 时走真实接口。 */
(function () {
  'use strict';

  var D = window.BNT;
  var ITEMS = D.ITEMS;
  var app = document.querySelector('#app');
  var API = window.BNT_API && window.BNT_API.enabled ? window.BNT_API : null;
  var RECORD_ID = API ? API.recordId : 'rec-bnt-01';
  var SHARED_KEY = 'bnt-t028-shared-v1';

  // 与 MMSE 复核原型一致的仓库前端入口
  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  function workbenchUrl(screen) { return WORKBENCH_BASE + '&screen=' + screen; }
  var WORKBENCH_URL = workbenchUrl('review-queue');

  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }

  var ACCOUNTS = {
    zhang: {
      key: 'zhang', accountName: '录入员 01', role: '医生 · 示例一院',
      hasReview: true, hasEdit: true, hasSubmit: true, visible: true
    },
    staff_mmse: {
      key: 'staff_mmse', accountName: '录入员 02', role: '医务录入 · 示例一院',
      hasReview: false, hasEdit: false, hasSubmit: false, visible: true
    },
    li: {
      key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院',
      hasReview: false, hasEdit: false, hasSubmit: false, visible: false
    }
  };
  var DEMO_OPTIONS = [
    ['zhang', 'zhang（医生 · READ / REVIEW / ASSESS / SUBMIT）'],
    ['staff_mmse', 'staff_mmse（医务录入 · READ，无 REVIEW / ASSESS）'],
    ['li', 'li（家属 · 未获该记录授权）']
  ];

  var STATUS_BADGES = {
    DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
    RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
  };
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var REVIEW_ASPECTS = [
    { key: 'initial', title: '首次命名记录', hint: '30 题首次命名是否按受试者原话完整记录。' },
    { key: 'cue', title: '提示和提示后作答', hint: '仅在实际给予提示时记录；提示类型、原话与该次作答是否齐全。' },
    { key: 'recognition', title: '选择辨认', hint: '三选项顺序与原标是否正确；辨认结果独立于命名。' },
    { key: 'judgement', title: '人工判定与总分', hint: '按阶段逐笔判定是否完整；BNT 人工总分是否按口径录入。' }
  ];

  var state = {
    account: 'zhang',
    source: null,
    agree: {},
    disagreeIssue: {},
    reviewChecks: {},
    opinion: '',
    suggestion: '',
    signature: '',
    feedback: null,
    returnLink: null,
    lastResponse: '',
    loading: false,
    error: '',
    notFound: false,
    apiCtx: { effectiveActions: [], revision: 0, status: '', submissionId: '' },
    apiWriting: false
  };

  function escapeHtml(v) { return D.escapeHtml(v); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function nowText() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function displayNo(item) {
    var raw = item.originalNo == null ? String(item.no) : String(item.originalNo);
    return raw.charAt(0) === '*' ? '＊' + raw.slice(1) : raw;
  }
  function statusBadgeHtml(status) {
    var entry = STATUS_BADGES[status] || ['', status || '草稿'];
    return '<span class="status ' + entry[0] + '">' + escapeHtml(entry[1]) + '</span>';
  }
  function statusText(status) {
    return { DRAFT: '草稿', PENDING_REVIEW: '待复核', RETURNED: '已退回', APPROVED: '已通过' }[status] || status;
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }

  function blankItem() {
    return {
      initial: '', initialUnable: false,
      cueNeed: '', cueNeed2: '', cueUnable: false, cues: [],
      recognitionNeed: '', recognition: '', recognitionUnable: false,
      judgement: {}, judgementUnable: false
    };
  }
  function blankFields() {
    var fields = {};
    ITEMS.forEach(function (item) { fields[item.no] = blankItem(); });
    return fields;
  }
  function normalizeFields(raw) {
    var fields = blankFields();
    if (!raw) return fields;
    Object.keys(raw).forEach(function (no) {
      if (!fields[no]) return;
      var src = raw[no];
      var dst = fields[no];
      Object.keys(dst).forEach(function (k) {
        if (src[k] !== undefined) dst[k] = src[k];
      });
      if (!Array.isArray(dst.cues)) dst.cues = [];
      if (!dst.judgement || typeof dst.judgement !== 'object') dst.judgement = {};
      // 兼容旧快照：cueGiven / recognitionGiven 迁移为 cueNeed / recognitionNeed
      if (src.cueNeed === undefined && src.cueGiven !== undefined) dst.cueNeed = src.cueGiven ? 'yes' : '';
      if (src.recognitionNeed === undefined && src.recognitionGiven !== undefined) dst.recognitionNeed = src.recognitionGiven ? 'yes' : '';
      if (dst.cueNeed !== 'yes' && dst.cueNeed !== 'no') dst.cueNeed = '';
      if (src.cueNeed2 === undefined) {
        var legacyCues = Array.isArray(dst.cues) ? dst.cues : [];
        dst.cueNeed2 = (dst.cueNeed === 'yes' && legacyCues[1] && String(legacyCues[1].answer || '').trim()) ? 'yes' : '';
      }
      if (dst.cueNeed2 !== 'yes' && dst.cueNeed2 !== 'no') dst.cueNeed2 = '';
      if (dst.recognitionNeed !== 'yes' && dst.recognitionNeed !== 'no') dst.recognitionNeed = '';
    });
    return fields;
  }
  function cueRecordsOf(f) {
    if (f.cueNeed !== 'yes' || f.cueUnable) return [];
    var maxTier = f.cueNeed2 === 'yes' ? 2 : 1; // 第 2 层提示需患者选择「需要」才纳入
    var out = [];
    (f.cues || []).slice(0, maxTier).forEach(function (c) {
      var rec = {
        type: c.type || '语义',
        cueText: String(c.text || '').trim(),
        answer: String(c.answer || '').trim()
      };
      if (rec.cueText || rec.answer) out.push(rec);
    });
    return out;
  }
  function stagesOf(f) {
    var stages = [{ key: 'initial', label: '首次命名' }];
    if (f.cueNeed === 'yes' && !f.cueUnable) {
      stages.push({ key: 'cue:0', label: '提示后作答 1' });
      if (f.cueNeed2 === 'yes') stages.push({ key: 'cue:1', label: '提示后作答 2' });
    }
    if (f.recognitionNeed === 'yes' && !f.recognitionUnable) stages.push({ key: 'recognition', label: '选择辨认' });
    return stages;
  }
  function stageKeyFromLabel(label) {
    if (label === '首次命名') return 'initial';
    if (label === '选择辨认') return 'recognition';
    var m = /^提示后作答\s*(\d+)$/.exec(String(label || ''));
    if (m) return 'cue:' + (Number(m[1]) - 1);
    return null;
  }

  // ---------- 账号 ----------
  function currentAccount() {
    if (API) {
      var actions = state.apiCtx.effectiveActions || [];
      return {
        key: 'api', accountName: '审核账号', role: '真实接口 · effectiveActions: ' + (actions.join(', ') || '—'),
        hasReview: actions.indexOf('REVIEW') >= 0, hasEdit: actions.indexOf('EDIT') >= 0,
        hasSubmit: actions.indexOf('SUBMIT') >= 0, visible: true
      };
    }
    return ACCOUNTS[state.account] || ACCOUNTS.zhang;
  }
  function canReviewNow() {
    if (!state.source) return false;
    if (state.source.status !== 'PENDING_REVIEW') return false;
    var acc = currentAccount();
    if (!acc.visible) return false;
    return !!acc.hasReview;
  }
  function canResubmitNow() { return false; }

  // ---------- 示例快照 / localStorage ----------
  function sampleFields() {
    var fields = blankFields();
    ITEMS.forEach(function (item, idx) {
      var f = fields[item.no];
      var correctOpt = item.recognition.filter(function (o) { return o.mark === '='; })[0];
      var correctLabel = correctOpt ? correctOpt.label : '';
      f.cueNeed = 'no';
      f.cueNeed2 = '';
      f.recognitionNeed = 'no';
      if (idx % 9 === 3) {
        f.initial = '（示例误答）';
        f.cueNeed = 'yes';
        f.cueNeed2 = 'yes';
        f.cues = [
          { type: '语义', text: item.hint, answer: '（示例误答）' },
          { type: '语义', text: item.hint2, answer: item.name }
        ];
        f.recognitionNeed = 'yes';
        f.recognition = correctLabel;
        f.judgement = { initial: '错误', 'cue:0': '错误', 'cue:1': '正确', recognition: '正确' };
      } else if (idx % 11 === 5) {
        f.initial = item.name;
        f.recognitionNeed = 'yes';
        f.recognition = correctLabel;
        f.judgement = { initial: '正确', recognition: '正确' };
      } else {
        f.initial = item.name;
        f.judgement = { initial: '正确' };
      }
    });
    return fields;
  }
  function sampleSource() {
    var fields = sampleFields();
    var ok = 0;
    ITEMS.forEach(function (item) {
      if (fields[item.no].judgement.initial === '正确') ok += 1;
    });
    var at = '2026-12-29 10:20';
    return {
      status: 'PENDING_REVIEW', revision: 5, submissionId: 'sub-01',
      submittedAt: at, submittedBy: '录入员 01（zhang）',
      fields: fields, totalScore: String(ok), totalUnable: false,
      history: [{
        submissionId: 'sub-01', at: at, by: '录入员 01（zhang）', revision: 5,
        status: 'PENDING_REVIEW', fields: clone(fields), totalScore: String(ok), totalUnable: false
      }],
      audit: [
        { at: '2026-12-29 10:05', by: '录入员 01（zhang）', action: '保存草稿', note: '修订 4' },
        { at: '2026-12-29 10:20', by: '录入员 01（zhang）', action: '提交复核', note: 'sub-01（修订 5）' }
      ]
    };
  }
  function readShared() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return data && data.fields ? data : null;
    } catch (e) { return null; }
  }
  function writeShared(data) {
    if (API) return;
    try { localStorage.setItem(SHARED_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
  }
  function initLocal() {
    var shared = readShared();
    state.source = shared || sampleSource();
    state.source.fields = normalizeFields(state.source.fields);
    if (!Array.isArray(state.source.history)) state.source.history = [];
    if (!Array.isArray(state.source.audit)) state.source.audit = [];
    if (!state.source.history.length) {
      state.source.history.push({
        submissionId: state.source.submissionId || 'sub-01',
        at: state.source.submittedAt || '2026-12-29 10:20',
        by: state.source.submittedBy || '录入员 01（zhang）',
        revision: state.source.revision || 0,
        status: state.source.status || 'PENDING_REVIEW',
        fields: clone(state.source.fields),
        totalScore: state.source.totalScore || '',
        totalUnable: !!state.source.totalUnable
      });
    }
  }

  // ---------- 快照 ----------
  function currentSnapshot() {
    var src = state.source;
    var hist = src.history && src.history.length ? src.history[src.history.length - 1] : null;
    return {
      submissionId: src.submissionId,
      at: src.submittedAt,
      by: src.submittedBy,
      fields: normalizeFields(src.fields),
      totalScore: src.totalScore != null ? String(src.totalScore) : '',
      totalUnable: !!src.totalUnable,
      status: src.status,
      review: (hist && hist.review) || src.review || null,
      revision: src.revision || 0,
      submittedRevision: hist && hist.revision != null ? hist.revision : (src.revision || 0)
    };
  }
  function snapshotStats(snap) {
    var stats = { initialDone: 0, cues: 0, recognition: 0, judged: 0, ok: 0, bad: 0, unable: 0, total: 0 };
    ITEMS.forEach(function (item) {
      var f = snap.fields[item.no];
      if (String(f.initial || '').trim() || f.initialUnable) stats.initialDone += 1;
      if (f.cueNeed === 'yes' && !f.cueUnable) stats.cues += cueRecordsOf(f).length;
      if (f.recognitionNeed === 'yes' && (f.recognition || f.recognitionUnable)) stats.recognition += 1;
      if (f.initialUnable || f.cueUnable || f.recognitionUnable || f.judgementUnable) stats.unable += 1;
      if (!f.judgementUnable) {
        stagesOf(f).forEach(function (st) {
          var r = f.judgement[st.key];
          if (r === '正确') stats.ok += 1;
          else if (r === '错误') stats.bad += 1;
          if (r) stats.judged += 1;
        });
      }
    });
    stats.total = ITEMS.length;
    return stats;
  }
  function sectionStats(fields, items) {
    var out = { done: 0, cues: 0, recognition: 0, ok: 0, bad: 0 };
    items.forEach(function (item) {
      var f = fields[item.no] || blankItem();
      if (String(f.initial || '').trim() || f.initialUnable) out.done += 1;
      if (f.cueNeed === 'yes' && !f.cueUnable) out.cues += cueRecordsOf(f).length;
      if (f.recognitionNeed === 'yes' && (f.recognition || f.recognitionUnable)) out.recognition += 1;
      if (!f.judgementUnable) {
        stagesOf(f).forEach(function (st) {
          var r = f.judgement[st.key];
          if (r === '正确') out.ok += 1;
          else if (r === '错误') out.bad += 1;
        });
      }
    });
    return out;
  }
  function judgeText(result) {
    if (result === '正确') return '√ 答对';
    if (result === '错误') return 'X 答错';
    return '未判定';
  }
  function judgePill(result) {
    if (result === '正确') return '<span class="mmse-snap-score correct">√ 答对</span>';
    if (result === '错误') return '<span class="mmse-snap-score wrong">X 答错</span>';
    return '<span class="mmse-snap-answer empty">未判定</span>';
  }
  function initialAnswerHtml(f) {
    if (String(f.initial || '').trim()) return '<span class="mmse-snap-answer">「' + escapeHtml(f.initial) + '」</span>';
    if (f.initialUnable) return '<span class="mmse-snap-score unable">无法完成</span>';
    return '<span class="mmse-snap-answer empty">未填写</span>';
  }
  function judgeSummary(f) {
    if (f.judgementUnable) return '<span class="mmse-snap-score unable">判定无法完成</span>';
    var stages = stagesOf(f);
    var parts = stages.map(function (st) {
      var r = f.judgement[st.key];
      var cls = r === '正确' ? 'correct' : (r === '错误' ? 'wrong' : '');
      return '<span class="mmse-snap-score ' + (cls || '') + '" style="' + (cls ? '' : 'background:#f1f5fb;color:#52647e') + '">' + escapeHtml(st.label) + ' ' + (r === '正确' ? '√' : (r === '错误' ? 'X' : '—')) + '</span>';
    }).join(' ');
    return parts || '<span class="mmse-snap-answer empty">未判定</span>';
  }

  // ---------- 渲染：外壳 ----------
  function topbarHtml() {
    var acc = currentAccount();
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
      '<div class="account"><div><span class="account-name">' + escapeHtml(acc.accountName) + '</span>' +
      '<span class="account-role">' + escapeHtml(acc.role) + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + '退出当前用户</a></div>';
  }
  function renderTopbar() {
    var el = document.getElementById('topbar');
    if (el) el.innerHTML = topbarHtml();
  }
  function demoSummary(acc) {
    if (!acc.visible) return '未获 rec-bnt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
    if (!acc.hasReview) return '有效操作 READ，无 REVIEW（BNT 字段 requiresAssess，该账号缺少 ASSESS）：复核按钮禁用；直接调用复核接口返回 403 FORBIDDEN。';
    if (state.source && state.source.status === 'PENDING_REVIEW') {
      return '有效操作 READ / REVIEW：可查看提交快照 ' + (state.source.submissionId || '—') + '，完成复核报告后通过或带原因退回。';
    }
    if (state.source && state.source.status === 'RETURNED') {
      return '有效操作 READ：记录已退回，可查看退回原因与历史快照；录入方在评分端修订并重新提交。';
    }
    if (state.source && state.source.status === 'APPROVED') return '有效操作 READ：记录已通过，只读查看历史快照与复核结论。';
    return '有效操作 READ：当前状态不可复核（重复复核返回 409 STATE_CONFLICT）。';
  }
  function demoBarHtml(acc) {
    var canBypass = acc.visible && !acc.hasReview && state.source && state.source.status === 'PENDING_REVIEW';
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + DEMO_OPTIONS.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row">' +
      (canBypass ? '<button type="button" class="link" data-action="bypass-review">模拟直接调用复核（应 403）</button>' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button>' +
      '</div></div>' +
      '<p class="hint">' + escapeHtml(demoSummary(acc)) + '</p></section>';
  }
  function feedbackHtml() {
    if (!state.feedback) return '';
    var f = state.feedback;
    var cls = f.type === 'info' ? '' : (f.type === 'ok' ? ' ok' : (f.type === 'error' ? ' error' : ''));
    return '<p class="notice' + cls + ' mmse-feedback" role="status">' + escapeHtml(f.text || '') + '</p>';
  }
  function profileHtml(acc, snap) {
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(API && API.patientId ? API.patientId : '示例患者甲 · P-001') + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(API && API.assessedAt ? API.assessedAt : '2026-12-29') + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(RECORD_ID) + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>BNT v1 · 规则版本 ad-course-bnt-v1</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml(state.source.status) + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + escapeHtml(state.source.revision) + '</dd></div>' +
      '<div><dt>当前提交</dt><dd class="code">' + escapeHtml(snap.submissionId || '—') + '</dd></div>' +
      '<div><dt>提交人 / 时间</dt><dd>' + escapeHtml(snap.by || '—') + ' · ' + escapeHtml(snap.at || '—') + '</dd></div>' +
      '<div><dt>复核账号</dt><dd>' + escapeHtml(acc.accountName) + '（' + escapeHtml(acc.key) + (acc.hasReview ? ' · 有 REVIEW' : ' · 无 REVIEW') + '）</dd></div>' +
      '</dl></section>';
  }

  // ---------- 渲染：复核报告各节 ----------
  function basicInfoHtml(snap) {
    return '<section class="panel stack" id="report-basic" aria-labelledby="basic-title">' +
      '<h2 id="basic-title">一、患者基本信息</h2>' +
      '<div class="table-wrap"><table class="mmse-basic-table"><thead><tr><th>项目</th><th>内容</th></tr></thead><tbody>' +
      '<tr><td>患者编号</td><td>P-001（示例患者甲 · 虚构）</td></tr>' +
      '<tr><td>评估量表</td><td>BNT v1 · 规则版本 ad-course-bnt-v1 · 30 张命名图卡（bnt.card_02–60）</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(API && API.assessedAt ? API.assessedAt : '2026-12-29') + '</td></tr>' +
      '<tr><td>记录编号</td><td>' + escapeHtml(RECORD_ID) + '</td></tr>' +
      '<tr><td>提交版本</td><td class="code">' + escapeHtml(snap.submissionId || '—') + '</td></tr>' +
      '<tr><td>提交人 / 提交时间</td><td>' + escapeHtml(snap.by || '—') + ' · ' + escapeHtml(snap.at || '—') + '</td></tr>' +
      '<tr><td>提交时修订号 / 当前修订号</td><td class="code">' + escapeHtml(snap.submittedRevision) + ' / ' + escapeHtml(state.source.revision) + '</td></tr>' +
      '<tr><td>提交快照</td><td>提交时冻结的整份只读答卷副本（30 题原答、提示/选择辨认记录、人工判定与总分）。用于：复核只读核对；退回原因与历次修改留痕；历史版本回读；审计；重新提交生成新快照，旧快照保留不改。</td></tr>' +
      '</tbody></table></div></section>';
  }
  function agreeRowHtml(item, snap, canFill) {
    var f = snap.fields[item.no];
    var agree = state.agree[item.no] || '';
    var dis = canFill ? '' : ' disabled';
    var cueText = f.cueNeed === 'yes'
      ? (f.cueUnable ? '无法完成' : cueRecordsOf(f).length + ' 条')
      : (f.cueNeed === 'no' ? '不需要' : '未记录');
    var recText = f.recognitionNeed === 'yes'
      ? (f.recognitionUnable ? '无法完成' : (f.recognition ? '所选答案：' + escapeHtml(f.recognition) : '未填'))
      : (f.recognitionNeed === 'no' ? '不需要' : '未记录');
    return '<tr id="domain-item-' + pad2(item.no) + '">' +
      '<td class="bnt-col-name"><button type="button" class="link mmse-domain-link" data-action="open-domain" data-item="' + item.no + '">' + escapeHtml(displayNo(item)) + ' ' + escapeHtml(item.name) + '</button></td>' +
      '<td class="bnt-col-answer">' + initialAnswerHtml(f) + '</td>' +
      '<td>' + cueText + '</td>' +
      '<td>' + recText + '</td>' +
      '<td>' + judgeSummary(f) + '</td>' +
      '<td class="bnt-col-agree"><span class="mmse-agree">' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + item.no + '" data-agree="' + item.no + '" value="yes"' + (agree === 'yes' ? ' checked' : '') + ' ' + dis + '> 是</label>' +
      '<label class="mmse-agree-opt"><input type="radio" name="agree-' + item.no + '" data-agree="' + item.no + '" value="no"' + (agree === 'no' ? ' checked' : '') + ' ' + dis + '> 否</label>' +
      '</span></td>' +
      '<td>' + (agree === 'no'
        ? '<input type="text" class="mmse-disagree-input" data-disagree="' + item.no + '" value="' + escapeHtml(state.disagreeIssue[item.no] || '') + '" placeholder="请填写问题是什么"' + dis + '>'
        : '<span class="hint">—</span>') + '</td>' +
      '</tr>';
  }
  function scorePanelHtml(snap, canFill) {
    var stats = snapshotStats(snap);
    var totalText = snap.totalUnable ? '无法完成' : (String(snap.totalScore || '').trim() !== '' ? snap.totalScore : '—');
    var agreeDone = ITEMS.filter(function (item) { return !!state.agree[item.no]; }).length;
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<div class="section-title"><h2 id="scores-title">二、量表评分结果</h2>' +
      (canFill ? '<button type="button" class="link" data-action="agree-all">全部同意</button>' : '') + '</div>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">BNT 人工总分</span>' +
      '<p class="mmse-report-total-value">' + escapeHtml(totalText) + '<span> 分（人工录入）</span></p></div>' +
      '<span class="status">不自动求和</span></div>' +
      '<p class="hint">' + escapeHtml('首次命名 ' + stats.initialDone + ' / ' + stats.total + ' 题 · 提示记录 ' + stats.cues + ' 条 · 选择辨认 ' + stats.recognition + ' 题 · 人工判定 √ ' + stats.ok + ' / X ' + stats.bad + ' 处（共 ' + stats.judged + ' 处）' + (stats.unable ? ' · 无法完成 ' + stats.unable + ' 处' : '')) + '</p>' +
      '<div class="table-wrap"><table class="mmse-domain-table bnt-review-table"><thead><tr>' +
      '<th>题目</th><th>首次命名</th><th>提示记录</th><th>选择辨认</th><th>人工判定</th><th>是否同意</th><th>问题是什么</th>' +
      '</tr></thead><tbody>' +
      ITEMS.map(function (item) { return agreeRowHtml(item, snap, canFill); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击“题目”名称可展开下方「四、复核明细」中的对应条目；“选择辨认”列在患者使用选择辨认时显示所选答案（「所选答案：…」）；对作答或评分选择“否”时，请在“问题是什么”中填写具体问题。' +
      (canFill ? '（已同意 ' + agreeDone + ' / ' + ITEMS.length + ' 题）' : '') + '</p>' +
      '</section>';
  }
  function gradedOptionsHtml(name, attr, val, options, selected, canFill) {
    return options.map(function (opt) {
      return '<label class="mmse-check-opt"><input type="radio" name="' + name + '" ' + attr + '="' + val + '" value="' + escapeHtml(opt) + '"' +
        (selected === opt ? ' checked' : '') + (canFill ? '' : ' disabled') + '> ' + escapeHtml(opt) + '</label>';
    }).join('');
  }
  function reviewChecksPanelHtml(canFill) {
    return '<section class="panel stack" id="report-checks" aria-labelledby="checks-title">' +
      '<h2 id="checks-title">三、评分复核情况</h2>' +
      '<div>' + REVIEW_ASPECTS.map(function (aspect) {
        return '<div class="mmse-check-row">' +
          '<div class="mmse-check-label"><strong>' + escapeHtml(aspect.title) + '</strong><span class="hint">' + escapeHtml(aspect.hint) + '</span></div>' +
          '<div class="mmse-check-options">' +
          gradedOptionsHtml('review-check-' + aspect.key, 'data-review-check', aspect.key, REVIEW_LEVELS, state.reviewChecks[aspect.key] || '', canFill) +
          '</div></div>';
      }).join('') + '</div></section>';
  }
  function itemDetailHtml(item, snap) {
    var f = snap.fields[item.no];
    var no = item.no;
    var p = pad2(no);
    var card = item.card || {};
    var stages = stagesOf(f);
    var cueRecs = cueRecordsOf(f);
    var recOpt = null;
    item.recognition.forEach(function (o) { if (o.label === f.recognition) recOpt = o; });
    var summaryTags = '';
    if (f.cueNeed === 'yes' && !f.cueUnable) summaryTags += '<span class="mmse-answer-kind" style="margin:0">提示 ' + cueRecs.length + ' 条</span>';
    if (f.recognitionNeed === 'yes') summaryTags += '<span class="mmse-answer-kind" style="margin:0">选择辨认：' + escapeHtml(f.recognition || (f.recognitionUnable ? '无法完成' : '未填')) + '</span>';
    if (f.initialUnable || f.cueUnable || f.recognitionUnable || f.judgementUnable) {
      summaryTags += '<span class="mmse-snap-score unable">无法完成</span>';
    }
    var html = '<details class="review-item" id="review-item-' + p + '">' +
      '<summary><span class="question-index">' + escapeHtml(displayNo(item)) + '</span><strong>' + escapeHtml(item.name) + '</strong>' +
      initialAnswerHtml(f) + (f.judgementUnable ? '' : judgePill(f.judgement.initial)) + summaryTags + '</summary>' +
      '<div class="review-body"><div class="review-kv">' +
      '<dt>字段 ID</dt><dd><span class="code">' + escapeHtml(item.fields.initial) + '</span> · <span class="code">' + escapeHtml(item.fields.cue) + '</span> · <span class="code">' + escapeHtml(item.fields.recognition) + '</span> · <span class="code">' + escapeHtml(item.fields.judgement) + '</span></dd>' +
      '<dt>题图</dt><dd><img class="bnt-card-img bnt-card-thumb" src="assets/cards/' + escapeHtml(card.id || '') + '.jpg" alt="命名图卡：' + escapeHtml(item.name) + '" data-card="' + escapeHtml(card.id || '') + '" loading="lazy"></dd>' +
      '<dt>题卡来源</dt><dd>' + escapeHtml(card.id || '') + ' · ' + escapeHtml(card.source || 'SRC-02') + ' 第 ' + escapeHtml(card.page) + ' 页 · ' + escapeHtml(card.name || '') +
      (card.note ? ' <span class="hint">（' + escapeHtml(card.status || '') + '；' + escapeHtml(card.note) + '）</span>' : '') + '</dd>' +
      '<dt>首次命名</dt><dd>' + initialAnswerHtml(f) + ' ' + (f.judgementUnable ? '' : judgePill(f.judgement.initial)) + '</dd>';
    if (f.cueNeed === 'yes' && f.cueUnable) {
      html += '<dt>提示和提示后作答</dt><dd><span class="mmse-snap-score unable">无法完成</span></dd>';
    } else if (f.cueNeed === 'yes' && cueRecs.length) {
      html += '<dt>提示和提示后作答</dt><dd><div class="table-wrap"><table class="bnt-records"><thead><tr><th>#</th><th>类型</th><th>提示词</th><th>该次实际作答</th><th>判定</th></tr></thead><tbody>' +
        cueRecs.map(function (c, i) {
          var res = f.judgement['cue:' + i];
          var wordLabel = i === 0 ? ' <span class="hint">原表提示词</span>' : (i === 1 ? ' <span class="hint">深入提示词</span>' : ' <span class="hint">补充提示记录</span>');
          return '<tr><td class="bnt-cue-no">' + (i + 1) + '</td><td>' + escapeHtml(c.type) + '</td><td>' + escapeHtml(c.cueText || '—') + wordLabel + '</td><td>' + escapeHtml(c.answer || '—') + '</td><td>' +
            (f.judgementUnable ? '<span class="hint">—</span>' : judgePill(res)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        (f.cueNeed2 === 'yes' ? '' : '<p class="hint">第 2 层提示：' + (f.cueNeed2 === 'no' ? '不需要（未施测）' : '未记录选择') + '</p>') +
        '</dd>';
    } else if (f.cueNeed === 'yes') {
      html += '<dt>提示和提示后作答</dt><dd><span class="mmse-snap-answer empty">需要提示但尚未记录</span></dd>';
    } else {
      html += '<dt>提示和提示后作答</dt><dd><span class="mmse-snap-answer empty">' +
        (f.cueNeed === 'no' ? '不需要提示（未施测）' : '未记录是否需要提示（未施测）') + '</span></dd>';
    }
    if (f.recognitionNeed === 'yes' && f.recognitionUnable) {
      html += '<dt>选择辨认</dt><dd><span class="mmse-snap-score unable">无法完成</span></dd>';
    } else if (f.recognitionNeed === 'yes' && f.recognition) {
      html += '<dt>选择辨认</dt><dd><span class="mmse-snap-answer">所选答案：「' + escapeHtml(f.recognition) + '」</span>' +
        (recOpt ? ' <span class="hint">（原始符号 ' + escapeHtml(recOpt.mark) + '，仅用于溯源）</span>' : '') +
        ' ' + (f.judgementUnable ? '' : judgePill(f.judgement.recognition)) + '</dd>';
    } else if (f.recognitionNeed === 'yes') {
      html += '<dt>选择辨认</dt><dd><span class="mmse-snap-answer empty">需要选择辨认但尚未选择</span></dd>';
    } else {
      html += '<dt>选择辨认</dt><dd><span class="mmse-snap-answer empty">' +
        (f.recognitionNeed === 'no' ? '不需要选择辨认（未施测）' : '未记录是否需要选择辨认（未施测）') + '</span></dd>';
    }
    if (f.judgementUnable) {
      html += '<dt>人工判定</dt><dd><span class="mmse-snap-score unable">本项判定无法完成（UNABLE_TO_COMPLETE / null）</span></dd>';
    } else {
      html += '<dt>人工判定</dt><dd>' + stages.map(function (st) {
        return '<span class="mmse-snap-answer">' + escapeHtml(st.label) + '：' + escapeHtml(judgeText(f.judgement[st.key])) + '</span>';
      }).join(' ') + '</dd>';
    }
    html += '</div></div></details>';
    return html;
  }
  function detailPanelHtml(snap) {
    var intro = '<section class="panel stack" id="report-detail" aria-labelledby="detail-title">' +
      '<h2 id="detail-title">四、复核明细与条目分析</h2>';
    var sections = [
      { id: 'detail-1', title: 'p16 题卡分区（题 2–31 · 16 题）', items: ITEMS.filter(function (it) { return it.page === 16; }) },
      { id: 'detail-2', title: 'p17 题卡分区（题 33–60 · 14 题）', items: ITEMS.filter(function (it) { return it.page === 17; }) }
    ];
    var summaryHtml = sections.map(function (sec) {
      var st = sectionStats(snap.fields, sec.items);
      return '<div class="mmse-check-row">' +
        '<div class="mmse-check-label"><strong>' + escapeHtml(sec.title) + '</strong>' +
        '<span class="hint">首次命名 ' + st.done + ' / ' + sec.items.length + ' · 提示记录 ' + st.cues + ' 条 · 选择辨认 ' + st.recognition + ' 题 · 人工判定 √ ' + st.ok + ' / X ' + st.bad + '</span></div>' +
        '<div class="mmse-check-options"><span class="hint">' + escapeHtml(sec.id === 'detail-1' ? 'SRC-01 p16 · 图卡 bnt.card_02–31' : 'SRC-01 p17 · 图卡 bnt.card_33–60') + '</span></div>' +
        '</div>';
    }).join('');
    return intro +
      '<div>' + summaryHtml + '</div>' +
      '<p class="hint">以下 30 题为提交快照只读明细：原始回答、提示记录、选择辨认与按阶段人工判定均与评分端分列保存（REQ-008）。</p>' +
      ITEMS.map(function (item) { return itemDetailHtml(item, snap); }).join('') +
      '</section>';
  }
  function opinionPanelHtml(acc, canFill) {
    var snap = currentSnapshot();
    var html = '<section class="panel stack" id="review-panel" aria-labelledby="review-title">' +
      '<h2 id="review-title">五、综合复核意见</h2>' +
      '<label class="field" for="review-opinion">请复核者填写' +
      '<textarea id="review-opinion" rows="4" placeholder="请填写综合复核意见"' + (canFill ? '' : ' disabled') + '>' + escapeHtml(state.opinion) + '</textarea></label>' +
      '<p class="hint">本栏为复核报告内容；对接 POST /api/scale-records/{recordId}/submissions/{submissionId}/review 时，退回才在弹窗中填写 reason（去首尾空白后 1–1000 字符），通过不得携带非空 reason。</p>';
    if (state.source.status === 'APPROVED') {
      html += '<p class="notice ok">已通过：复核结论 ' + escapeHtml((snap.review && snap.review.reviewId) || '') + '，提交快照 ' + escapeHtml(snap.submissionId || '') + ' 已通过，记录只读。</p>';
    }
    if (state.source.status === 'RETURNED') {
      var r = (snap.review && snap.review) || {};
      html += '<p class="notice error">已退回：' + escapeHtml(r.reason || state.source.returnReason || '') +
        (r.reviewer || state.source.returnReviewer ? '（复核人：' + escapeHtml(r.reviewer || state.source.returnReviewer) + '）' : '') +
        '；录入方重新打开记录可继续修改并重新提交。</p>';
    }
    return html + '</section>';
  }
  function suggestionPanelHtml(canFill) {
    return '<section class="panel stack" id="report-suggestion" aria-labelledby="suggestion-title">' +
      '<h2 id="suggestion-title">六、后续建议</h2>' +
      '<label class="field" for="review-suggestion">请复核者填写（选填，仅报告展示，不进入复核接口）' +
      '<textarea id="review-suggestion" rows="3" placeholder="请填写后续建议（选填）"' + (canFill ? '' : ' disabled') + '>' + escapeHtml(state.suggestion) + '</textarea></label>' +
      '</section>';
  }
  function signaturePanelHtml(acc, canFill) {
    var signed = !!state.signature;
    return '<section class="panel stack" id="report-signature" aria-labelledby="sig-title">' +
      '<h2 id="sig-title">七、复核人员签字</h2>' +
      '<div class="mmse-signature-box">' +
      (signed
        ? '<div class="bnt-signature-text" role="img" aria-label="复核人员签名">' + escapeHtml(acc.accountName) + ' · ' + escapeHtml(state.signature) + '</div>'
        : '<span class="hint">尚未签字</span>') +
      '<button type="button" class="button' + (signed ? '' : ' primary') + '" data-action="toggle-sign"' + (canFill ? '' : ' disabled') + '>' + (signed ? '重新签字' : '点击签字') + '</button>' +
      '</div>' +
      '<p class="hint">复核人员：' + (signed ? '已签字（' + escapeHtml(acc.accountName) + ' · ' + escapeHtml(state.signature) + '）' : '待填写') + ' · 医生审核：待签字</p>' +
      '</section>';
  }
  function historyPanelHtml(snap) {
    var entries = state.source.history && state.source.history.length ? state.source.history : [{
      submissionId: snap.submissionId, revision: snap.submittedRevision, status: snap.status,
      at: snap.at, by: snap.by, fields: snap.fields, review: snap.review, totalScore: snap.totalScore, totalUnable: snap.totalUnable
    }];
    var rows = entries.map(function (h) {
      var rv = h.review || {};
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td>' +
        '<td>' + statusBadgeHtml(h.status || '—') + '</td>' +
        '<td class="mmse-history-reason">' + escapeHtml(rv.reason || '—') + '</td>' +
        '<td>' + escapeHtml(rv.reviewer || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.at || '—') + '</td></tr>';
    }).join('');
    var details = entries.map(function (h) {
      if (!h.fields) return '';
      var fields = normalizeFields(h.fields);
      var parts = ITEMS.map(function (item) {
        var f = fields[item.no];
        var t = String(f.initial || '').trim() || (f.initialUnable ? '无法完成' : '未填');
        var j = f.judgementUnable ? '（判定无法完成）'
          : '（' + stagesOf(f).map(function (st) {
              var r = f.judgement[st.key];
              return r === '正确' ? '√' : (r === '错误' ? 'X' : '—');
            }).join(' ') + '）';
        return displayNo(item) + ' ' + escapeHtml(item.name) + '：' + escapeHtml(t) + j;
      });
      var rv = h.review || {};
      return '<div class="mmse-history-entry"><strong>' + escapeHtml(h.submissionId || '—') + ' · ' + statusBadgeHtml(h.status || '—') + '</strong>' +
        (rv.reason ? ' · 退回原因：' + escapeHtml(rv.reason) : '') +
        '<details class="mmse-history-details"><summary>查看该版本答卷</summary><p class="hint mmse-history-answers">' + parts.join('；') + '</p></details></div>';
    }).join('');
    var audit = state.source.audit && state.source.audit.length
      ? '<details class="mmse-history-details"><summary>操作轨迹（' + state.source.audit.length + ' 条）</summary>' +
        '<p class="hint mmse-history-answers">' + state.source.audit.slice().reverse().map(function (a) {
          return escapeHtml((a.at || '') + ' · ' + (a.by || '') + ' · ' + (a.action || '') + (a.note ? '：' + a.note : ''));
        }).join('；') + '</p></details>'
      : '';
    return '<section class="panel stack" id="report-history" aria-labelledby="history-title">' +
      '<div class="section-title"><h2 id="history-title">提交历史与退回原因</h2><span>当前提交 ' + escapeHtml(snap.submissionId || '—') + '</span></div>' +
      '<div class="table-wrap"><table><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">提交快照 = 提交时冻结的只读答卷副本，用于复核核对、退回留痕、历史版本回读与审计；上一版答卷与退回原因保留在历史中，重新提交生成新的提交版本，已通过记录保持只读。</p>' +
      details + audit + '</section>';
  }
  function approveChecklist() {
    var missing = [];
    var agreeOk = ITEMS.every(function (item) { return !!state.agree[item.no]; });
    if (!agreeOk) missing.push('量表评分结果（30 题是否同意）');
    var checksOk = REVIEW_ASPECTS.every(function (a) { return !!state.reviewChecks[a.key]; });
    if (!checksOk) missing.push('评分复核情况 ' + REVIEW_ASPECTS.length + ' 项');
    if (!state.opinion.trim()) missing.push('综合复核意见');
    if (!state.signature) missing.push('复核人员签字');
    return missing;
  }
  function approveHintText(acc) {
    if (state.source.status === 'APPROVED') return '复核已通过，报告只读。';
    if (state.source.status === 'RETURNED') return '记录已退回，等待录入方修订后重新提交新快照。';
    if (!canReviewNow()) return '当前账号无 REVIEW 权限，不能通过复核。';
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
      '<p class="hint">点「退回」后在弹窗填写退回原因并确认（去除首尾空白后必填，1–1000 字符）；通过复核时接口不携带 reason。</p></div>' +
      '<div class="row">' +
      '<button type="button" class="button" data-action="return"' + (canReview ? '' : ' disabled') + '>退回</button>' +
      '<button type="button" class="button primary mmse-approve-btn" data-action="approve"' + (ready ? '' : ' disabled') + '>通过复核</button></div></div>' +
      '</section>';
  }
  function asideHtml(snap) {
    var stats = snapshotStats(snap);
    var percent = Math.round(stats.initialDone * 100 / ITEMS.length);
    var portion = (stats.initialDone / ITEMS.length).toFixed(3);
    var agreeDone = ITEMS.filter(function (item) { return !!state.agree[item.no]; }).length;
    var checksDone = REVIEW_ASPECTS.filter(function (a) { return !!state.reviewChecks[a.key]; }).length;
    var totalText = snap.totalUnable ? '无法完成' : (String(snap.totalScore || '').trim() !== '' ? escapeHtml(snap.totalScore) : '—');
    var links = [
      ['#report-basic', '一、患者基本信息', ''],
      ['#report-scores', '二、量表评分结果', agreeDone + ' / ' + ITEMS.length],
      ['#report-checks', '三、评分复核情况', checksDone + ' / ' + REVIEW_ASPECTS.length],
      ['#report-detail', '四、复核明细', '30 题'],
      ['#review-panel', '五、综合复核意见', state.opinion.trim() ? '已填' : '未填'],
      ['#report-suggestion', '六、后续建议', state.suggestion.trim() ? '已填' : '—'],
      ['#report-signature', '七、复核人员签字', state.signature ? '已签' : '未签'],
      ['#report-approve', '复核结论', state.source.status === 'PENDING_REVIEW' ? '待复核' : statusText(state.source.status)]
    ].map(function (l) {
      return '<a href="' + l[0] + '">' + escapeHtml(l[1]) + (l[2] ? ' <span class="code">' + escapeHtml(l[2]) + '</span>' : '') + '</a>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.source.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗输入（去首尾空白后 1–1000 字符）' +
      '\n// POST /api/scale-records/' + RECORD_ID + '/submissions/' + (snap.submissionId || '{submissionId}') + '/review';
    return '<aside class="panel aside stack" id="bnt-review-aside" aria-label="复核进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">' + percent + '%</p>' +
      '<p id="score-count" class="hint">' + escapeHtml('已记录首次命名 ' + stats.initialDone + ' / ' + stats.total + ' 题 · 提示记录 ' + stats.cues + ' 条 · 选择辨认 ' + stats.recognition + ' 题 · 已判定 ' + stats.judged + ' 处') + '</p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + ITEMS.length + '" aria-valuenow="' + stats.initialDone + '" aria-label="BNT 复核进度" style="--portion:' + portion + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>BNT 人工总分</h3><p class="metric" style="font-size:28px">' + totalText + '</p>' +
      '<p class="hint">人工录入，不自动求和；参考统计：√ ' + stats.ok + ' / X ' + stats.bad + '（已判定 ' + stats.judged + ' 处）' +
      (stats.unable ? '；无法完成 ' + stats.unable + ' 处' : '') + '。</p></div>' +
      '<nav class="section-links" aria-label="报告章节">' + links + '</nav>' +
      '<details class="mmse-preview"><summary>接口数据预览（示意）</summary><pre id="payload-preview">' + escapeHtml(preview) + '</pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
      '</aside>';
  }

  function render() {
    renderTopbar();
    // 真实接口模式首帧：快照/记录尚未读取完成时不渲染报告（避免空 source 访问）
    if (API && (state.loading || (!state.source && !state.error && !state.notFound))) {
      app.innerHTML = '<p class="muted" role="status">正在读取 BNT 复核记录…</p>';
      return;
    }
    var acc = currentAccount();
    var html = '<a class="back" href="' + WORKBENCH_URL + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>';
    if (!API) html += demoBarHtml(acc);
    if (API && state.error && !state.notFound) {
      app.innerHTML = html + '<section class="panel stack" role="alert"><h2>无法打开 BNT 复核记录</h2>' +
        '<p class="error">' + escapeHtml(state.error) + '</p>' +
        '<p class="hint"><a href="/patients">返回患者档案</a></p></section>';
      return;
    }
    if ((API && state.notFound) || !acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 ' + escapeHtml(RECORD_ID) + ' 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/' + escapeHtml(RECORD_ID) + ' 与复核接口均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    var snap = currentSnapshot();
    var canFill = canReviewNow();
    html += pageHeadHtml('波士顿命名测验（BNT）', '', statusBadgeHtml(state.source.status));
    html += feedbackHtml();
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += profileHtml(acc, snap);
    html += '<div class="workspace">' +
      '<div class="stack mmse-report mmse-review-form">' +
      basicInfoHtml(snap) +
      scorePanelHtml(snap, canFill) +
      reviewChecksPanelHtml(canFill) +
      detailPanelHtml(snap) +
      opinionPanelHtml(acc, canFill) +
      suggestionPanelHtml(canFill) +
      signaturePanelHtml(acc, canFill) +
      historyPanelHtml(snap) +
      approvePanelHtml(acc) +
      '</div>' +
      asideHtml(snap) +
      '</div>';
    app.innerHTML = html;
  }
  function updateLive() {
    var snap = currentSnapshot();
    var aside = document.getElementById('bnt-review-aside');
    if (aside) aside.outerHTML = asideHtml(snap);
    var hintEl = document.getElementById('approve-hint');
    if (hintEl) hintEl.textContent = approveHintText(currentAccount());
    var btn = document.querySelector('.mmse-approve-btn');
    if (btn) btn.disabled = !(canReviewNow() && approveChecklist().length === 0);
  }

  // ---------- 退回弹窗（与 MMSE 复核页同一弹窗结构） ----------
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
      '<textarea id="return-reason" rows="4" placeholder="请填写退回原因"></textarea></label>' +
      '<p class="field-error" id="return-reason-error" hidden></p>' +
      '<div class="row mmse-sig-actions"><button type="button" class="button" data-return-action="cancel">取消</button>' +
      '<button type="button" class="button primary" data-return-action="confirm">确认退回</button></div>';
    if (typeof dlg.showModal === 'function') { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } }
    else dlg.setAttribute('open', '');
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
        err.textContent = '422 VALIDATION_FAILED · path: "reason"：仅退回时填写原因，长度为 1 至 1000 字符。';
      }
      if (ta) ta.focus();
      return;
    }
    closeReturnDialog();
    review('RETURN', reason);
  }

  // ---------- 复核动作 ----------
  function review(decision, reason) {
    if (API) { actApi(decision, reason); return; }
    var acc = currentAccount();
    if (!acc.visible) return;
    if (!acc.hasReview) {
      state.feedback = { type: 'error', text: '403 FORBIDDEN：当前账号无 REVIEW 权限（effectiveActions 仅 READ）。' };
      render(); return;
    }
    var shared = readShared() || state.source;
    if (shared.status !== 'PENDING_REVIEW') {
      state.feedback = { type: 'error', text: '409 STATE_CONFLICT：当前状态不可复核（' + shared.status + '，记录状态或提交对象不符）。' };
      render(); return;
    }
    var trimmed = String(reason || '').trim();
    if (decision === 'RETURN' && (!trimmed || trimmed.length > 1000)) {
      state.feedback = { type: 'error', text: '422 VALIDATION_FAILED · path: "reason"：仅退回时填写原因，长度为 1 至 1000 字符。' };
      render(); return;
    }
    if (decision === 'APPROVE') trimmed = '';
    var at = nowText();
    var who = acc.accountName + '（' + acc.key + '）';
    shared.revision = (shared.revision || 0) + 1;
    shared.status = decision === 'APPROVE' ? 'APPROVED' : 'RETURNED';
    shared.returnReason = decision === 'RETURN' ? trimmed : '';
    shared.returnReviewer = decision === 'RETURN' ? who : '';
    shared.reviewedAt = at;
    shared.reviewedBy = who;
    shared.history = shared.history || [];
    var latest = shared.history.length ? shared.history[shared.history.length - 1] : null;
    var reviewId = 'rev-' + pad2(shared.history.length || 1);
    if (latest) {
      latest.status = shared.status;
      latest.revision = shared.revision;
      latest.review = { decision: decision, reason: decision === 'RETURN' ? trimmed : '', reviewer: who, at: at, reviewId: reviewId };
    }
    shared.audit = shared.audit || [];
    shared.audit.push({
      at: at, by: who,
      action: decision === 'APPROVE' ? '复核通过（APPROVE）' : '复核退回（RETURN）',
      note: decision === 'RETURN' ? '原因：' + trimmed : reviewId + '，修订 ' + shared.revision
    });
    shared.fields = normalizeFields(shared.fields);
    writeShared(shared);
    state.source = shared;
    state.lastResponse = 'HTTP/1.1 201 Created\n' + JSON.stringify({
      recordId: RECORD_ID, submissionId: shared.submissionId, reviewId: reviewId,
      status: shared.status, revision: shared.revision
    }, null, 2);
    state.feedback = {
      type: 'ok',
      text: decision === 'APPROVE'
        ? '复核通过（APPROVED）：' + reviewId + '，修订号 ' + shared.revision + '；记录只读。重复复核将返回 409 STATE_CONFLICT。'
        : '已退回修改（RETURNED）：' + reviewId + '，修订号 ' + shared.revision + '；退回原因已记录，录入方可在评分端修改后重新提交。'
    };
    state.returnLink = { url: WORKBENCH_URL, label: '返回量表复核队列' };
    render();
  }
  // 提交快照 id 约定：GET /api/scale-records/{recordId} 不返回 submissionId（见 api.md §2）；
  // 优先用 URL 的 submissionId，缺省时按 api.md 的 GET /api/patients/{patientId}/assessments
  // 在评估历史条目 records[].latestSubmissionId 中定位该记录的当前提交快照。
  function resolveSubmissionId(rec) {
    if (API.submissionId) return Promise.resolve(API.submissionId);
    if (rec && rec.latestSubmissionId) return Promise.resolve(rec.latestSubmissionId);
    if (!API.patientId) return Promise.resolve('');
    return API.get('/patients/' + encodeURIComponent(API.patientId) + '/assessments?size=100').then(function (resp) {
      var items = (resp && resp.items) || [];
      for (var i = 0; i < items.length; i++) {
        var records = items[i].records || [];
        for (var j = 0; j < records.length; j++) {
          if (records[j].recordId === RECORD_ID && records[j].latestSubmissionId) {
            return records[j].latestSubmissionId;
          }
        }
      }
      return '';
    }).catch(function () { return ''; });
  }
  function loadApi() {
    state.loading = true;
    state.error = '';
    return API.get('/scale-records/' + encodeURIComponent(RECORD_ID)).then(function (rec) {
      var actions = rec.effectiveActions || [];
      state.apiCtx = {
        effectiveActions: actions,
        revision: typeof rec.revision === 'number' ? rec.revision : 0,
        status: rec.status || 'DRAFT',
        submissionId: ''
      };
      return resolveSubmissionId(rec).then(function (sid) {
      state.apiCtx.submissionId = sid;
      var snapPromise = sid
        ? API.get('/scale-records/' + encodeURIComponent(RECORD_ID) + '/submissions/' + encodeURIComponent(sid))
        : Promise.resolve(null);
      return snapPromise.then(function (snap) {
        var answers = (snap && snap.answers) || [];
        var scores = (snap && snap.scores) || [];
        var fields = blankFields();
        var ans = {}; answers.forEach(function (e) { ans[e.fieldId] = e; });
        var scs = {}; scores.forEach(function (e) { scs[e.fieldId] = e; });
        ITEMS.forEach(function (item) {
          var f = fields[item.no];
          var a = ans[item.fields.initial];
          if (a) {
            if (a.answerState === 'ANSWERED' && a.value != null) f.initial = String(a.value);
            else if (a.answerState === 'UNABLE_TO_COMPLETE') f.initialUnable = true;
          }
          // 显示条件控制项：快照中 bnt.item_NN.cue_given / recognition_given 为布尔值 true/false
          var cg = ans[item.fields.cueGiven];
          if (cg && cg.answerState === 'ANSWERED' && typeof cg.value === 'boolean') f.cueNeed = cg.value ? 'yes' : 'no';
          var rg = ans[item.fields.recognitionGiven];
          if (rg && rg.answerState === 'ANSWERED' && typeof rg.value === 'boolean') f.recognitionNeed = rg.value ? 'yes' : 'no';
          var c = ans[item.fields.cue];
          if (c && c.answerState !== 'UNANSWERED' && c.answerState !== 'NOT_APPLICABLE') {
            if (f.cueNeed === '') f.cueNeed = 'yes';
            if (c.answerState === 'UNABLE_TO_COMPLETE') f.cueUnable = true;
            else if (Array.isArray(c.value)) {
              f.cues = c.value.map(function (v) {
                if (typeof v === 'string') return { type: '语义', text: '', answer: v };
                return { type: v.type || v.cueType || '语义', text: v.cueText || v.text || '', answer: v.answer || '' };
              });
              f.cueNeed2 = c.value.length >= 2 ? 'yes' : 'no';
            }
            if (f.cues.length === 0) f.cues.push({ type: '语义', text: '', answer: '' });
          } else if (c && c.answerState === 'NOT_APPLICABLE' && f.cueNeed === '') {
            f.cueNeed = 'no';
          }
          var r = ans[item.fields.recognition];
          if (r && r.answerState !== 'UNANSWERED' && r.answerState !== 'NOT_APPLICABLE') {
            if (f.recognitionNeed === '') f.recognitionNeed = 'yes';
            if (r.answerState === 'UNABLE_TO_COMPLETE') f.recognitionUnable = true;
            else if (r.value != null) f.recognition = String(r.value);
          } else if (r && r.answerState === 'NOT_APPLICABLE' && f.recognitionNeed === '') {
            f.recognitionNeed = 'no';
          }
          var j = scs[item.fields.judgement] || ans[item.fields.judgement];
          if (j && j.answerState !== 'UNANSWERED') {
            if (j.answerState === 'UNABLE_TO_COMPLETE') f.judgementUnable = true;
            else if (Array.isArray(j.value)) {
              j.value.forEach(function (v) {
                if (v && typeof v === 'object') {
                  var k = stageKeyFromLabel(v.stage || v.label || '');
                  if (k && v.result) f.judgement[k] = v.result;
                }
              });
            }
          }
        });
        var totalScore = '';
        var totalUnable = false;
        var t = scs['bnt.total_score'] || ans['bnt.total_score'];
        if (t && t.answerState !== 'UNANSWERED') {
          if (t.answerState === 'UNABLE_TO_COMPLETE') totalUnable = true;
          else if (t.value != null) totalScore = String(t.value);
        }
        state.source = {
          status: rec.status || 'DRAFT',
          revision: state.apiCtx.revision,
          submissionId: (snap && snap.submissionId) || sid || '',
          submittedAt: (snap && snap.submittedAt) || '',
          submittedBy: (snap && snap.submittedBy) || '',
          fields: fields, totalScore: totalScore, totalUnable: totalUnable,
          review: (snap && snap.review) || null,
          returnReason: (snap && snap.review && snap.review.reason) || '',
          returnReviewer: (snap && snap.review && snap.review.reviewedBy) || '',
          reviewedAt: (snap && snap.review && snap.review.reviewedAt) || '',
          history: [], audit: []
        };
        state.loading = false;
        state.notFound = false;
      });
      });
    }).catch(function (err) {
      state.loading = false;
      state.notFound = !!(err && err.status === 404);
      state.error = window.BNT_API && window.BNT_API.errorText ? window.BNT_API.errorText(err) : String((err && err.message) || err);
    });
  }
  function actApi(decision, reason) {
    if (state.apiWriting) return;
    var acc = currentAccount();
    if (!acc.hasReview) {
      state.feedback = { type: 'error', text: '403 FORBIDDEN：当前账号无 REVIEW 权限。' };
      render(); return;
    }
    var trimmed = String(reason || '').trim();
    if (decision === 'RETURN' && (!trimmed || trimmed.length > 1000)) {
      state.feedback = { type: 'error', text: '422 VALIDATION_FAILED · path: "reason"：仅退回时填写原因，长度为 1 至 1000 字符。' };
      render(); return;
    }
    // 与后端 ReviewRequest 对齐：APPROVE 不携带 reason；RETURN 须去首尾空白 1–1000 字符；BNT 非双评量表不带 selectedOccurrenceKey
    var body = { expectedRevision: state.source.revision, decision: decision };
    if (decision === 'RETURN') body.reason = trimmed;
    state.apiWriting = true;
    state.feedback = null;
    render();
    API.post('/scale-records/' + encodeURIComponent(RECORD_ID) + '/submissions/' + encodeURIComponent(state.source.submissionId) + '/review', body)
      .then(function (res) {
        state.apiWriting = false;
        return loadApi().then(function () {
          state.lastResponse = 'HTTP/1.1 201 Created\n' + JSON.stringify(res || {}, null, 2);
          state.feedback = {
            type: 'ok',
            text: decision === 'APPROVE'
              ? '复核通过（真实接口）：reviewId ' + ((res && res.reviewId) || '—') + '，状态 ' + state.source.status + '，修订号 ' + state.source.revision
              : '已退回修改（真实接口）：reviewId ' + ((res && res.reviewId) || '—') + '，状态 ' + state.source.status + '，修订号 ' + state.source.revision
          };
          render();
        });
      })
      .catch(function (err) {
        state.apiWriting = false;
        state.feedback = { type: 'error', text: '复核失败：' + window.BNT_API.errorText(err) };
        render();
      });
  }

  // ---------- 事件 ----------
  app.addEventListener('input', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'review-opinion') { state.opinion = t.value; updateLive(); return; }
    if (t.id === 'review-suggestion') { state.suggestion = t.value; updateLive(); return; }
    if (t.dataset && t.dataset.disagree) {
      state.disagreeIssue[t.dataset.disagree] = t.value;
      return;
    }
  });
  app.addEventListener('change', function (e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'demo-account') {
      state.account = t.value;
      state.feedback = null;
      render();
      return;
    }
    if (t.dataset && t.dataset.agree) {
      state.agree[t.dataset.agree] = t.value;
      render();
      return;
    }
    if (t.dataset && t.dataset.reviewCheck) {
      state.reviewChecks[t.dataset.reviewCheck] = t.value;
      updateLive();
      return;
    }
  });
  app.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.dataset.action;
    if (action === 'open-domain') {
      var item = D.byNo(Number(el.dataset.item));
      if (!item) return;
      var target = document.getElementById('review-item-' + pad2(item.no));
      if (target) {
        target.open = true;
        if (target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (action === 'agree-all') {
      if (!canReviewNow()) return;
      ITEMS.forEach(function (it) { state.agree[it.no] = 'yes'; });
      render();
      return;
    }
    if (action === 'toggle-sign') {
      if (!canReviewNow()) return;
      state.signature = nowText();
      render();
      return;
    }
    if (action === 'bypass-review') {
      var acc = currentAccount();
      state.feedback = {
        type: 'error',
        text: acc.hasReview
          ? '当前账号有 REVIEW；仅无 REVIEW 账号可演示 403。'
          : '403 FORBIDDEN：当前账号无 REVIEW 权限（有效操作仅 READ），不能复核。'
      };
      render();
      return;
    }
    if (action === 'reset-demo') {
      try { localStorage.removeItem(SHARED_KEY); } catch (err) { /* ignore */ }
      state.source = sampleSource();
      state.agree = {}; state.disagreeIssue = {}; state.reviewChecks = {};
      state.opinion = ''; state.suggestion = ''; state.signature = '';
      state.feedback = { type: 'info', text: '演示已重置：示例提交快照 sub-01（修订 5 · PENDING_REVIEW）。' };
      state.returnLink = null;
      state.lastResponse = '';
      render();
      return;
    }
    if (action === 'return') { openReturnDialog(); return; }
    if (action === 'approve') {
      if (!canReviewNow()) {
        state.feedback = { type: 'error', text: '403 FORBIDDEN：当前账号无 REVIEW 权限。' };
        render(); return;
      }
      if (approveChecklist().length) {
        state.feedback = { type: 'error', text: '通过复核前需先完成：' + approveChecklist().join('、') + '。' };
        render(); return;
      }
      review('APPROVE', '');
      return;
    }
  });

  // ---------- 初始化 ----------
  if (API) {
    render();
    loadApi().then(function () { render(); });
  } else {
    initLocal();
    render();
  }
})();
