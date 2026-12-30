/* ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表）复核表单脚本（FE2）。
   与 adas-form-scored.html 共用 adas-form.css / mmse-form.css 与 adas-data.js。
   复核报告沿用 mmse-review.html / avlt-review.html / moca-review.html / mes-review.html 的结构：
   患者基本信息、量表评分结果（第 1–12 项分项得分与 ADAS-Cog 总分 0–75，是否同意与“问题是什么”，
   点击项目查看提交快照：逐词是否、轮次错误数、第 2–6 项逐项对/错、第 8–12 项所选评分选项、
   派生对照均值与对照总分）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字（手写板）、
   提交历史、审计轨迹、复核结论（通过前完成清单；退回弹窗原因必填，空白 422）。
   URL 带 recordId + submissionId 时通过 adas-api.js 接入 T-012 统一接口；否则为本地演示。 */
(function () {
  'use strict';

  var D = window.ADAS;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var SHARED_KEY = D.KEYS.shared;

  var API = window.ADAS_API && window.ADAS_API.enabled ? window.ADAS_API : null;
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
    date: '2026-12-30', recordId: 'rec-adas-01'
  };
  var NORM_NOTE = D.NORM_NOTE;

  var DIMENSIONS = D.ITEMS.map(function (it) {
    return { id: it.key, label: it.code + '. ' + it.title, fields: [it.field], max: it.max, decimal: !!it.decimal, item: it };
  });
  var ANALYSIS_DIMENSIONS = [
    { key: 'memory', label: '记忆（单词回忆、单词辨认）' },
    { key: 'language', label: '语言（命名、口头语言表达、找词困难、语言理解）' },
    { key: 'exec', label: '执行与结构（指令、结构性练习、意向性练习）' },
    { key: 'orientation', label: '定向（时间与地点定向）' },
    { key: 'attention', label: '注意（注意力）' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: '第 1–12 项分项得分是否齐全；第 1–7 项患者端提交内容（回忆文本、命名回答、指令视频、结构性练习画图、意向性练习视频、定向回答、单词辨认逐词「是／否」）是否可供对照；第 2–6 项逐项对/错与三轮错误数是否记录。' },
    { key: 'rules', title: '评分规则核对', hint: '第 1、7 项得分为三轮错误数平均值（展示两位小数）；第 2 项按 17 项错误数区间映射（0–2→0…15–17→5）；第 3、5 项为错误步数 0–5；第 4 项为错误幅数 0–4，未作图/描图/部分图形/文字代替记 5；第 6 项为错误项目总数 0–8；第 8–12 项为 0–5 总体评分（编码即分数）。' },
    { key: 'scores', title: '得分核对', hint: '核对第 1–12 项得分与 ADAS-Cog 总分（0–75，含第 12 项注意力，原始精度求和后四舍五入保留两位小数）；对照总分按第 1、7 项三轮原始错误数均值计算（MAT-020）。原表未标注界值，分值越高提示认知损害越重。' },
    { key: 'abnormal', title: '异常作答', hint: '未施测或无法判定时留空（配置未开放 allowUnable，answerStates 仅 ANSWERED／UNANSWERED）；第 7 项仅统计目标词中答“否”的个数，干扰词不计分；第 12 项 0 分“无，理解正常”与 2 分“有 2~3 次有 1 次注意力不集中”为原表照录（疑点 #3、#4）。' }
  ];

  function blankFields() {
    var fields = {};
    D.ALL_FIELDS.forEach(function (id) { fields[id] = { value: '' }; });
    return fields;
  }

  // 演示快照：第 1、7 项三轮错误数均为 5、4、4 → 原始均值 13/3≈4.33，人工核定分项 4.33；
  // 其余 10 项合计 9 分（命名 1、指令 1、结构 1、意向 0、定向 2、回忆指令 1、口头语言 1、找词 1、理解 0、注意 1）
  // → 人工总分 17.66；对照总分 9 + 13/3 + 13/3 = 17.67（MAT-020：展示两位小数，对照用原始计数）。
  function defaultSnapshotFields() {
    var f = blankFields();
    var err1 = { 'trial-1': 5, 'trial-2': 4, 'trial-3': 4 };
    D.RECALL_TRIALS.forEach(function (trial) {
      var n = err1[trial.key];
      for (var i = 1; i <= 10; i++) {
        f[D.recallResponseKey(trial.key, D.pad(i))].value = i <= n ? '0' : '1';
      }
      f[D.recallTrialErrorKey(trial.key)].value = String(n);
      f[D.patientRecallKey(trial.key)].value = trial.words.slice(n).map(function (w) { return w.word; }).join('，');
    });
    f['adas.word_recall'].value = '4.33';
    f['adas.word_recall.reference_mean'].value = '4.33';

    var err7 = { 'trial-1': 5, 'trial-2': 4, 'trial-3': 4 };
    D.RECOGNITION_TRIALS.forEach(function (trial) {
      var n = err7[trial.key];
      trial.items.forEach(function (item) {
        if (item.target) {
          f[D.recognitionResponseKey(trial.key, item.itemNo)].value = Number(item.itemNo) <= n ? '0' : '1';
        } else {
          f[D.recognitionDistractorKey(trial.key, item.sourceNo)].value = (trial.key === 'trial-2' && item.sourceNo === '02') ? '1' : '0';
        }
      });
      f[D.recognitionTrialErrorKey(trial.key)].value = String(n);
    });
    f['adas.word_recognition'].value = '4.33';
    f['adas.word_recognition.reference_mean'].value = '4.33';

    var wrongNaming = ['rattle', 'mask', 'harmonica', 'clip'];
    D.NAMING_ITEMS.forEach(function (it) {
      f['adas.naming.' + it.key].value = wrongNaming.indexOf(it.key) >= 0 ? '错' : '对';
      f[D.patientNamingKey(it.key)].value = wrongNaming.indexOf(it.key) >= 0 ? '不知道' : it.word;
    });
    f['adas.naming'].value = '1';

    D.COMMAND_STEPS.forEach(function (st, i) {
      f['adas.cmd.' + st.key].value = st.key === 'step5' ? '错' : '对';
      f[D.patientCommandKey(st.key)].value = 'adas-command-step' + (i + 1) + '-video.webm';
    });
    f['adas.commands'].value = '1';

    D.STRUCT_FIGURES.forEach(function (fig) {
      f['adas.struct.' + fig.key].value = fig.key === 'fig4' ? '错误' : '正确';
      var svg = (D.STRUCT_SVGS[fig.shape] || '').replace('currentColor', '#142139');
      if (svg) f[D.patientConstructionKey(fig.key)].value = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    f['adas.struct.unable_draw'].value = '';
    f['adas.construction'].value = '1';

    D.PRAXIS_STEPS.forEach(function (st) { f['adas.praxis.' + st.key].value = '对'; });
    f[D.PATIENT_IDEATIONAL_KEY].value = 'adas-ideational-video.webm';
    f['adas.ideational'].value = '0';

    var orientAnswers = { q1: '示例患者甲', q2: '12 月', q3: '30 号', q4: '2026 年', q5: '星期三', q6: '冬季', q7: '示例二院', q8: '上午 8 点' };
    D.ORIENT_QUESTIONS.forEach(function (q) {
      f['adas.orient.' + q.key].value = (q.key === 'q7' || q.key === 'q8') ? '错' : '对';
      f[D.patientOrientationKey(q.key)].value = orientAnswers[q.key] || '';
    });
    f['adas.orientation'].value = '2';

    f['adas.recall_instructions'].value = '1';
    f['adas.spoken_language'].value = '1';
    f['adas.word_finding'].value = '1';
    f['adas.comprehension'].value = '0';
    f['adas.attention'].value = '1';
    f['adas.total'].value = '17.66';
    f['adas.reference_total'].value = '17.67';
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
      data.updatedAt = '2026-12-30 11:02';
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }
  function sharedFields(fields) {
    var out = {};
    Object.keys(fields).forEach(function (id) {
      var f = fields[id];
      if (!f) return;
      if (f.value === '' || f.value == null) return;
      out[id] = { value: f.value == null ? '' : f.value };
    });
    return out;
  }

  function baseline() {
    return {
      account: 'zhang', status: 'PENDING_REVIEW', revision: 3, currentSub: 'sub-01',
      reviewSeq: 0, opinion: '', opinionError: '', suggestion: '', signature: '',
      agree: {}, disagreeIssue: {}, reviewChecks: {}, analysisChecks: {},
      feedback: null, returnLink: null, lastResponse: '', demoResult: '', returnReason: '', returnReviewer: '',
      fields: defaultSnapshotFields(),
      history: [{ submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', submittedAt: '2026-12-30 10:40', submittedBy: '录入员 01（zhang）', reviewedBy: '', reason: '', reviewId: '' }],
      audit: [{ time: '2026-12-30 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3（ADAS-Cog 总分 17.66 分）' }]
    };
  }
  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '' }; }
  function valueText(id) {
    var f = fieldOf(id);
    var txt = f.value == null ? '' : String(f.value);
    return txt;
  }
  function numericField(id) {
    var f = fieldOf(id);
    if (!f) return null;
    var raw = String(f.value == null ? '' : f.value).trim();
    if (raw === '') return null;
    if (/^\d+$/.test(raw)) return Number(raw);
    if (/^\d+\.\d+$/.test(raw)) return Number(raw);
    return null;
  }
  function scoreText(id) {
    var f = fieldOf(id);
    var n = numericField(id);
    if (n === null) return '未填';
    var def = D.fieldDef(id) || {};
    return def.type === 'NUMBER' ? D.formatScore(String(n)) : String(n);
  }
  function dimensionInfo(dim) {
    var vals = dim.fields.map(numericField);
    if (vals.some(function (v) { return v === null; })) return { text: '未填', raw: '未填', value: null };
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    var shown = dim.decimal ? D.format2(sum) : D.formatScore(String(sum));
    return { text: shown + ' / ' + dim.max, raw: shown, value: sum };
  }
  function computeTotal() {
    var vals = [], missing = 0;
    D.ITEMS.forEach(function (it) {
      var v = numericField(it.field);
      if (v === null) missing++; else vals.push(v);
    });
    if (missing) return null;
    var raw = vals.reduce(function (a, b) { return a + b; }, 0);
    return { raw: raw, rounded: D.round2(raw), value: vals };
  }
  function referenceTotalParts() {
    var others = [], missing = 0;
    D.ITEMS.forEach(function (it) {
      if (it.key === 'word_recall' || it.key === 'word_recognition') return;
      var v = numericField(it.field);
      if (v === null) missing++; else others.push(v);
    });
    if (missing) return null;
    var sum1 = 0, sum7 = 0;
    for (var i = 0; i < 3; i++) {
      var v1 = numericField(D.recallTrialErrorKey(D.RECALL_TRIALS[i].key));
      var v7 = numericField(D.recognitionTrialErrorKey(D.RECOGNITION_TRIALS[i].key));
      if (v1 === null || v7 === null) return null;
      sum1 += v1; sum7 += v7;
    }
    return { others: others.reduce(function (a, b) { return a + b; }, 0), m1: sum1 / 3, m7: sum7 / 3 };
  }
  function computeReferenceTotal() {
    var p = referenceTotalParts();
    if (!p) return null;
    var raw = p.others + p.m1 + p.m7;
    return { raw: raw, rounded: D.round2(raw), parts: p };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    D.SCORED_REQUIRED_FIELDS.forEach(function (id) {
      total++;
      var f = fieldOf(id);
      if (String(f.value == null ? '' : f.value).trim() !== '') done++;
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
    if (!acc.visible) return '未获 ' + D.SCALE.recordId + ' 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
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
  function yesNoBadge(value) {
    if (value === '1') return '<span class="adas-badge ok">是</span>';
    if (value === '0') return '<span class="adas-badge bad">否</span>';
    return '<span class="adas-badge empty">未填</span>';
  }
  function markBadge(value) {
    if (value === '对' || value === '正确') return '<span class="adas-badge ok">' + escapeHtml(value) + '</span>';
    if (value === '错' || value === '错误') return '<span class="adas-badge bad">' + escapeHtml(value) + '</span>';
    return '<span class="adas-badge empty">未评</span>';
  }
  function readonlyScoreRow(fieldId, label, hint) {
    var f = fieldOf(fieldId);
    var n = numericField(fieldId);
    var text = n === null ? '未填' : scoreText(fieldId);
    var cls = n === null ? 'empty' : 'ok';
    return '<div class="adas-score-row"><span class="adas-answer-kind">' + escapeHtml(label || D.fieldLabel(fieldId)) + '</span>' +
      '<span class="adas-badge ' + cls + '">' + escapeHtml(text) + '</span>' +
      (hint ? '<span class="adas-helper">' + escapeHtml(hint) + '</span>' : '') + '</div>';
  }
  function roundBlock(title, body) {
    return '<div class="adas-domain-round"><div class="adas-section-head"><h3>' + title + '</h3></div>' + body + '</div>';
  }

  // 复核端同步展示患者端第 1–7 项作答/媒体（本地演示从共享快照回读；真实接口模式仅回读统一接口字段）
  var PATIENT_SAMPLE_VIDEOS = ['assets/sample-video-25.mp4', 'assets/sample-video-26.mp4', 'assets/sample-video-27.mp4', 'assets/sample-video-28.mp4'];
  function patientRaw(id) {
    var f = fieldOf(id);
    return f && f.value != null ? String(f.value).trim() : '';
  }
  function patientTextHtml(id, label) {
    var v = patientRaw(id);
    if (!v) return API ? '' : '<div class="adas-patient-submitted is-empty"><span class="adas-answer-kind">' + escapeHtml(label) + '</span>' +
      '<p class="adas-patient-text">患者端尚未提交</p></div>';
    return '<div class="adas-patient-submitted"><span class="adas-answer-kind">' + escapeHtml(label) + '</span>' +
      '<p class="adas-patient-text">' + escapeHtml(v) + '</p></div>';
  }
  function patientAnswerHtml(id, label) {
    var v = patientRaw(id);
    return '<span class="adas-patient-answer' + (v ? '' : ' is-empty') + '">' + escapeHtml(label) + '：' +
      (v ? escapeHtml(v) : (API ? '—' : '未提交')) + '</span>';
  }
  function patientVideoHtml(id, title, sampleIndex) {
    var v = patientRaw(id);
    if (!v) return API ? '' : '<div class="adas-patient-evidence is-empty"><span class="adas-answer-kind">' + escapeHtml(title) + '</span>' +
      '<span class="hint">患者端尚未提交视频</span></div>';
    var direct = /^(blob:|data:|assets\/)/.test(v);
    var src = direct ? v : PATIENT_SAMPLE_VIDEOS[sampleIndex % PATIENT_SAMPLE_VIDEOS.length];
    var note = direct ? '' : '（原型本地演示以示例视频回放，文件名：' + escapeHtml(v) + '）';
    return '<div class="adas-patient-evidence"><span class="adas-answer-kind">' + escapeHtml(title) + '</span>' +
      (note ? '<span class="hint">' + note + '</span>' : '') +
      '<video class="mmse-patient-video adas-patient-video" controls preload="metadata" playsinline src="' + escapeHtml(src) + '"></video></div>';
  }
  function patientDrawingHtml(id, alt) {
    var v = patientRaw(id);
    if (!v) return API ? '' : '<div class="adas-patient-drawing-wrap is-empty"><span class="adas-answer-kind">患者端画图</span>' +
      '<span class="hint">尚未提交画图</span></div>';
    var img = (v.indexOf('data:image') === 0 || v.indexOf('assets/') === 0)
      ? '<img class="adas-patient-drawing" alt="' + escapeHtml(alt || '患者端画图') + '" src="' + escapeHtml(v) + '">'
      : '<span class="hint">患者端已提交画图（文件：' + escapeHtml(v) + '）</span>';
    return '<div class="adas-patient-drawing-wrap"><span class="adas-answer-kind">患者端画图</span>' + img + '</div>';
  }

  function recallTrialDetail(trial) {
    var rows = trial.words.map(function (w, i) {
      var id = D.recallResponseKey(trial.key, D.pad(i + 1));
      var f = fieldOf(id);
      return '<div class="adas-unit-row"><span class="adas-word-name"><span class="adas-no">' + D.pad(i + 1) + '</span>' + escapeHtml(w.word) + '</span>' + yesNoBadge(String(f.value || '')) + '</div>';
    }).join('');
    return roundBlock(escapeHtml(trial.code),
      patientTextHtml(D.patientRecallKey(trial.key), '患者端回忆内容（' + trial.code + '）') +
      '<div class="adas-unit-grid">' + rows + '</div>' +
      readonlyScoreRow(D.recallTrialErrorKey(trial.key), trial.code + ' 未能回忆单词数', '按逐词“否”的个数计数（0–10），未施测留空。'));
  }
  function recallDetail() {
    var mean = numericField('adas.word_recall.reference_mean');
    var others = D.RECALL_TRIALS.map(recallTrialDetail).join('');
    return roundBlock('1. 单词回忆（得分：' + escapeHtml(scoreText('adas.word_recall')) + ' / 10）',
      others +
      readonlyScoreRow('adas.word_recall', '单词回忆得分（人工核定）', '三次测试未能回忆单词数的平均数；可保留小数。') +
      '<p class="hint">三轮错误对照均值（adas.word_recall.reference_mean）：' + (mean === null ? '—（三轮错误数未齐）' : D.format2(mean)) + '（DERIVED，按三轮原始错误数求平均）。</p>');
  }
  function namingDetail() {
    var rows = D.NAMING_ITEMS.map(function (it) {
      var f = fieldOf('adas.naming.' + it.key);
      return '<div class="adas-unit-row"><span class="adas-word-name"><span class="adas-no">' + escapeHtml(it.word) + '</span><span class="adas-word-tag">' + escapeHtml(it.prompt) + '</span></span>' +
        '<span class="adas-review-patient-inline">' + patientAnswerHtml(D.patientNamingKey(it.key), '患者端回答') + '</span>' + markBadge(String(f.value || '')) + '</div>';
    }).join('');
    return roundBlock('2. 命名（得分：' + escapeHtml(scoreText('adas.naming')) + ' / 5）',
      '<div class="adas-unit-grid">' + rows + '</div>' +
      readonlyScoreRow('adas.naming', '命名得分（人工核定）', '评分记回答不正确名称数；' + D.NAMING_MAP_TEXT + '。'));
  }
  function stepDetail(title, itemKey, list, prefix, scoringHint, patientKind) {
    var rows = list.map(function (st, i) {
      var f = fieldOf(prefix + st.key);
      var text = st.text || st.q;
      var std = st.std ? '<span class="adas-word-tag">' + escapeHtml(st.std) + '</span>' : '';
      var patientInline = patientKind === 'orientation'
        ? '<span class="adas-review-patient-inline">' + patientAnswerHtml(D.patientOrientationKey(st.key), '患者端回答') + '</span>'
        : '';
      return '<div class="adas-unit-row"><span class="adas-word-name"><span class="adas-no">' + (i + 1) + '</span>' + escapeHtml(text) + std + '</span>' + patientInline + markBadge(String(f.value || '')) + '</div>';
    }).join('');
    var extra = '';
    if (patientKind === 'commands') {
      extra = '<div class="adas-patient-evidence-list"><h4>患者端提交视频（5 条指令）</h4>' +
        D.COMMAND_STEPS.map(function (st, i) {
          return patientVideoHtml(D.patientCommandKey(st.key), '指令 ' + (i + 1) + '：' + st.text, i);
        }).join('') + '</div>';
    } else if (patientKind === 'ideational') {
      extra = '<div class="adas-patient-evidence-list"><h4>患者端提交视频（完整指令）</h4>' +
        patientVideoHtml(D.PATIENT_IDEATIONAL_KEY, '意向性练习完整视频', 4) + '</div>';
    }
    var it = D.itemByKey(itemKey);
    return roundBlock(title + '（得分：' + escapeHtml(scoreText(it.field)) + ' / ' + it.max + '）',
      '<div class="adas-unit-grid">' + rows + '</div>' + extra +
      readonlyScoreRow(it.field, title + '得分（人工核定）', scoringHint));
  }
  function constructionDetail() {
    var cards = D.STRUCT_FIGURES.map(function (fig) {
      var f = fieldOf('adas.struct.' + fig.key);
      return '<div class="adas-figure-card">' +
        '<div class="adas-figure-card-head"><strong>' + escapeHtml(fig.no + ' ' + fig.name) + '</strong>' + markBadge(String(f.value || '')) + '</div>' +
        '<div class="adas-figure-svg">' + (D.STRUCT_SVGS[fig.shape] || '') + '</div>' +
        patientDrawingHtml(D.patientConstructionKey(fig.key), '患者端临摹 ' + fig.no + fig.name) +
        '<p class="adas-figure-rule">' + escapeHtml(fig.rule) + '</p></div>';
    }).join('');
    var special = fieldOf('adas.struct.unable_draw');
    return roundBlock('4. 结构性练习（得分：' + escapeHtml(scoreText('adas.construction')) + ' / 5）',
      '<div class="adas-figure-grid">' + cards + '</div>' +
      (special.value === '1' ? '<p class="notice error">已记录：未作图，或在图上描，或只有部分图形，或用文字代替图形（记 5 分）。</p>' : '') +
      readonlyScoreRow('adas.construction', '结构性练习得分（人工核定）', '0–4 分为错误幅数；未作图／描图／部分图形／文字代替记 5 分。'));
  }
  function recognitionTrialDetail(trial) {
    var rows = trial.items.map(function (item) {
      var isTarget = !!item.target;
      var id = isTarget ? D.recognitionResponseKey(trial.key, item.itemNo) : D.recognitionDistractorKey(trial.key, item.sourceNo);
      var f = fieldOf(id);
      var tag = isTarget ? '<span class="adas-word-tag is-target">目标词</span>' : '<span class="adas-word-tag is-distractor">干扰词</span>';
      return '<div class="adas-unit-row"><span class="adas-word-name"><span class="adas-no">' + escapeHtml(item.sourceNo) + '</span>' + escapeHtml(item.word) + tag + '</span>' + yesNoBadge(String(f.value || '')) + '</div>';
    }).join('');
    return roundBlock(escapeHtml(trial.code),
      '<div class="adas-unit-grid">' + rows + '</div>' +
      readonlyScoreRow(D.recognitionTrialErrorKey(trial.key), trial.code + ' 回答错误的目标单词数', '仅统计目标词中答“否”的个数（0–12）；干扰词不计分。'));
  }
  function recognitionDetail() {
    var mean = numericField('adas.word_recognition.reference_mean');
    return roundBlock('7. 单词辨认（得分：' + escapeHtml(scoreText('adas.word_recognition')) + ' / 12）',
      '<p class="hint">逐词「是／否」与患者端单词辨认共用同一 occurrence，已随提交快照回读。</p>' +
      D.RECOGNITION_TRIALS.map(recognitionTrialDetail).join('') +
      readonlyScoreRow('adas.word_recognition', '单词辨认得分（人工核定）', '三次测试回答错误的目标单词数的平均数；可保留小数。') +
      '<p class="hint">三轮错误对照均值（adas.word_recognition.reference_mean）：' + (mean === null ? '—（三轮错误数未齐）' : D.format2(mean)) + '（DERIVED，按三轮原始错误数求平均）。</p>');
  }
  function ratingDetail(itemKey) {
    var it = D.itemByKey(itemKey);
    var rating = D.RATING_ITEMS[itemKey];
    if (!it || !rating) return '';
    var f = fieldOf(it.field);
    var rows = rating.options.map(function (o) {
      var v = String(o[0]);
      var selected = String(f.value) === v;
      return '<div class="adas-readonly-list' + (selected ? ' is-selected' : '') + '"><div><span class="adas-no">' + v + '</span>' +
        '<span' + (selected ? ' style="font-weight:700"' : '') + '>' + escapeHtml(o[1]) + (selected ? '（已选）' : '') + '</span></div></div>';
    }).join('');
    return roundBlock(escapeHtml(it.code + ' ' + it.title) + '（得分：' + escapeHtml(scoreText(it.field)) + ' / 5）',
      '<p class="hint">' + escapeHtml(rating.instruction) + '</p>' + rows +
      readonlyScoreRow(it.field, it.title + '得分（人工核定）', '0–5 分，编码即分数；评定者根据测试过程总体判定。'));
  }
  function totalDetail() {
    var rows = DIMENSIONS.map(function (dim) {
      var info = dimensionInfo(dim);
      return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.raw) + '</strong></div>';
    }).join('');
    var total = computeTotal();
    var refTotal = computeReferenceTotal();
    return roundBlock('ADAS-Cog 总分（' + (total ? escapeHtml(D.format2(total.rounded)) : '—') + ' / 75）',
      '<div class="adas-total-list">' + rows + '</div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">ADAS-Cog 总分（12 项人工核定分之和）</span><span class="adas-derived-val">' + (total ? D.format2(total.rounded) : '未生成') + '</span></div>' +
      '<div class="adas-derived-row"><span class="adas-derived-label">对照总分（adas.reference_total）</span><span class="adas-derived-val">' + (refTotal ? D.format2(refTotal.rounded) : '未生成') + '</span></div>' +
      '<p class="hint">' + escapeHtml(NORM_NOTE) + ' 第 1、7 项分项按展示精度（两位小数）人工核定；对照总分按三轮原始错误数均值计算（MAT-020）。</p>');
  }
  function dimensionDetailHtml(dimId) {
    if (dimId === 'word_recall') return recallDetail();
    if (dimId === 'naming') return namingDetail();
    if (dimId === 'commands') return stepDetail('3. 指令', 'commands', D.COMMAND_STEPS, 'adas.cmd.', '评分记录不正确操作步骤数（0–5 分）。', 'commands');
    if (dimId === 'construction') return constructionDetail();
    if (dimId === 'ideational') return stepDetail('5. 意向性练习', 'ideational', D.PRAXIS_STEPS, 'adas.praxis.', '记录不正确步骤数（0–5 分）。', 'ideational');
    if (dimId === 'orientation') return stepDetail('6. 定向', 'orientation', D.ORIENT_QUESTIONS, 'adas.orient.', '评分记录错误项目的总数（0–8 分）。', 'orientation');
    if (dimId === 'word_recognition') return recognitionDetail();
    if (D.RATING_ITEMS[dimId]) return ratingDetail(dimId);
    if (dimId === 'total') return totalDetail();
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
      '<tr><td>受教育程度</td><td>' + PATIENT_INFO.education + '</td></tr>' +
      '<tr><td>评估量表</td><td>' + escapeHtml(D.SCALE.heading) + ' · ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : 'v1') + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '<tr><td>原表表头</td><td>研究方案编号 ' + escapeHtml(D.HEADER.protocolNo) + ' · 访视 ' + escapeHtml(D.HEADER.visit) + ' · 研究中心编号 ' + escapeHtml(D.HEADER.centerNo) + '</td></tr>' +
      '<tr><td>原表页脚</td><td>' + escapeHtml(D.HEADER.footer) + '（研究者签名与评估日期）</td></tr>' +
      '</tbody></table></div>' +
      '<p class="adas-ref-note">' + escapeHtml(NORM_NOTE) + ' 原表第 1 页项目表 12 项：单词回忆、命名、指令、结构性练习、意向性练习、定向、单词辨认、回忆测验指令、口头语言表达能力、找词困难、语言理解能力、注意力。</p>' +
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
    var total = computeTotal();
    var refTotal = computeReferenceTotal();
    var tag = total
      ? '<span class="status done">总分已生成（0–75）</span>'
      : '<span class="status pending">12 项齐全后生成总分</span>';
    var refText = refTotal ? D.format2(refTotal.rounded) : '—';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">ADAS-Cog 总分（第 1–12 项之和，含第 12 项注意力）</span>' +
      '<p class="mmse-report-total-value">' + (total ? escapeHtml(D.format2(total.rounded)) : '—') + '<span> / 75</span></p>' +
      '<p class="hint">对照总分（adas.reference_total）：' + escapeHtml(refText) +
      (refTotal ? '（其余 10 项 ' + D.format2(refTotal.parts.others) + ' + 第 1 项三轮均值 ' + D.format2(refTotal.parts.m1) + ' + 第 7 项三轮均值 ' + D.format2(refTotal.parts.m7) + '）' : '（需 12 项齐全且第 1、7 项三轮错误数齐全）') + '</p></div>' + tag + '</div>' +
      '<p class="hint">' + escapeHtml(NORM_NOTE) + ' 人工总分按 12 项人工核定分原始精度求和后四舍五入保留两位小数；对照总分按第 1、7 项三轮原始错误数均值计算（MAT-020）。</p>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>项目</th><th>得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击项目名称可弹出窗口，查看提交快照中的逐词「是／否」、每轮错误数、第 2–6 项逐项对/错与参考图形、第 8–12 项所选评分选项及派生对照均值／对照总分；第 1–7 项弹窗同时展示患者端提交的回忆文本、命名回答、指令视频、画图、意向性视频与定向回答。对结果选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<div class="table-wrap"><table class="adas-history-table"><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p></section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="adas-section-head"><h2 id="audit-title">审计轨迹</h2><span class="adas-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="adas-audit-list">' + items + '</ul></section>';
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
      '<p class="hint">记录／得分 ' + escapeHtml(dimensionInfo(dim).text) + ' · 提交快照 ' + escapeHtml(state.currentSub) + '</p>' +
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
    var total = computeTotal();
    var totals = DIMENSIONS.map(function (dim) {
      var info = dimensionInfo(dim);
      return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.text) + '</strong></div>';
    }).join('') + '<div><span>ADAS-Cog 总分</span><strong>' + (total ? escapeHtml(D.format2(total.rounded)) + ' / 75' : '未填') + '</strong></div>';
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p><p class="hint">快照核心得分字段 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="ADAS-Cog 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>各部分得分与 ADAS-Cog 总分</h3><div class="adas-total-list">' + totals + '</div>' +
      '<p class="hint mmse-cutoff-hint">' + escapeHtml(NORM_NOTE) + '</p></div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 ADAS-Cog 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 ADAS-Cog 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 ' + D.SCALE.recordId + ' 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml(escapeHtml(D.SCALE.heading), 'ADAS-Cog（第 1 套）复核 · 提交快照只读展示与复核报告', statusBadgeHtml());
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
    html += '<div class="workspace"><div class="stack mmse-report adas-report">' +
      basicInfoHtml() + scorePanelHtml(canReview) + reviewChecksPanelHtml(canReview) + analysisPanelHtml(canReview) +
      opinionPanelHtml(acc, canReview) + suggestionPanelHtml(canReview) + signaturePanelHtml(acc, canReview) +
      historyHtml() + auditHtml() + approvePanelHtml() +
      '</div>' + reviewAsideHtml() + '</div>';
    app.innerHTML = html;
  }

  function appendAudit(action, note) {
    state.audit.push({ time: '2026-12-30 11:02', who: account().accountName + '（' + account().key + '）', action: action, note: note });
  }
  function updateHistory(status, reviewId, reason, reviewer) {
    var hist = (state.history || []).slice();
    var hit = -1;
    for (var i = hist.length - 1; i >= 0; i--) if (hist[i].submissionId === state.currentSub) { hit = i; break; }
    var entry = {
      submissionId: state.currentSub,
      revision: hit >= 0 && hist[hit].revision != null ? hist[hit].revision : state.revision - 1,
      status: status, reason: reason || '', reviewedBy: reviewer || '', reviewedAt: '2026-12-30 11:02', reviewId: reviewId || '',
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
  function pad(n) { return String(n).padStart(2, '0'); }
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
        if (!entry) return;
        var id = D.uiKey(entry.fieldId, entry.occurrenceKey || 'default');
        if (!fields[id]) return;
        var f = fields[id];
        if (entry.answerState === 'ANSWERED' && entry.value != null) {
          f.value = String(entry.value);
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
