/* CDR（临床痴呆评定量表）复核表单脚本（FE2）。
   与 cdr-form-scored.html 共用 cdr-form.css / mmse-form.css 与 cdr-data.js。
   复核报告沿用 mmse-review.html / avlt-review.html / moca-review.html / mes-review.html 的结构：
   一、患者基本信息；二、量表评分结果（六域评分、CDR 整体评分、CDR-SB 共 8 项，是否同意与“问题是什么”，
   点击项目查看提交快照的知情者访谈记录与受试者访谈作答）；三、评分复核情况；四、认知能力分析；
   五、综合复核意见；六、后续建议；七、复核人员签字（手写板）；提交历史；审计轨迹；
   复核结论（通过前完成清单；退回弹窗原因必填，空白 422）。
   URL 带 recordId + submissionId 时通过 cdr-api.js 接入 T-012 统一接口；否则为本地演示。 */
(function () {
  'use strict';

  var D = window.CDR;
  var app = document.querySelector('#app');
  var escapeHtml = D.escapeHtml, clone = D.clone;
  var SHARED_KEY = D.KEYS.shared;
  var SB_FIELD = D.SB_FIELD;

  var API = window.CDR_API && window.CDR_API.enabled ? window.CDR_API : null;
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
    zhang: { key: 'zhang', accountName: '录入员 01', role: '医生 · 示例一院', hasReview: true, visible: true },
    staff_mmse: { key: 'staff_mmse', accountName: '录入员 02', role: '医务录入 · 示例一院', hasReview: false, visible: true },
    li: { key: 'li', accountName: '家属 01', role: '患者家属 · 示例一院', hasReview: false, visible: false }
  };
  var PATIENT_INFO = {
    name: '示例患者甲', publicId: 'P-001', sex: '女', age: '72 岁', education: '大学',
    date: '2026-12-16', recordId: 'rec-cdr-01'
  };
  var NORM_NOTE = '分级：0 健康／0.5 可疑痴呆／1 轻度痴呆／2 中度痴呆／3 重度痴呆；CDR-SB 为六域得分算术和（0–18，步长 0.5）。';

  var DIMENSIONS = [
    { id: 'memory', label: '记忆（M）', kind: 'domain', fieldId: 'cdr.domain.memory', key: 'memory' },
    { id: 'orientation', label: '定向力', kind: 'domain', fieldId: 'cdr.domain.orientation', key: 'orientation' },
    { id: 'judgment', label: '判断与解决问题的能力', kind: 'domain', fieldId: 'cdr.domain.judgment', key: 'judgment' },
    { id: 'social', label: '社会事务', kind: 'domain', fieldId: 'cdr.domain.social', key: 'social' },
    { id: 'home_hobby', label: '家务与业余爱好', kind: 'domain', fieldId: 'cdr.domain.home_hobby', key: 'home_hobby' },
    { id: 'selfcare', label: '个人自理能力', kind: 'domain', fieldId: 'cdr.domain.selfcare', key: 'selfcare' },
    { id: 'global', label: 'CDR 整体评分（global CDR）', kind: 'global', fieldId: 'cdr.global', key: 'global' },
    { id: 'sb', label: 'CDR-SB（各域总分）', kind: 'sb', fieldId: 'cdr.sb', key: 'sb' }
  ];
  var ANALYSIS_DIMENSIONS = [
    { key: 'memory', label: '记忆（M，主要项目）' },
    { key: 'orientation', label: '定向力' },
    { key: 'judgment', label: '判断与解决问题／社会事务' },
    { key: 'life', label: '家务与业余爱好／个人自理能力' }
  ];
  var REVIEW_LEVELS = ['符合要求', '基本符合要求', '部分符合要求', '不符合要求'];
  var ANALYSIS_LEVELS = ['正常', '基本正常', '部分减弱', '明显减弱'];
  var REVIEW_ASPECTS = [
    { key: 'integrity', title: '量表完整性', hint: '知情者访谈 6 段记录（患者端知情者逐题作答自动汇总，每段 ≤1000 字）、受试者访谈判定 20 项必填（2a/2b、第 10 题延迟回忆、定向 8 题、判断和解决问题 9 题；评分端逐题对照患者端原始回答判断是否正确）、第 3 题已施测遍次的结果、六域评分 6 项与 CDR 整体评分 1 项是否齐全；CDR-SB 由六域汇总生成。' },
    { key: 'rules', title: '评分规则核对', hint: '只有当能力的减退是由认知障碍引起时才记分（躯体或抑郁等其他因素不影响评分）；功能障碍严重程度介于两级之间时按严重的一级评定；CDR 整体评分按原表 p7 原则（记忆为主要项目）人工判定，不取六域众数/平均（MAT-T011-02）；CDR-SB 为六域得分算术和（0–18，步长 0.5），两者互不换算。' },
    { key: 'scores', title: '得分核对', hint: '核对六域评分与整体评分的取值（0/0.5/1/2/3）及分级（0 健康／0.5 可疑痴呆／1 轻度痴呆／2 中度痴呆／3 重度痴呆）；核对 CDR-SB 是否等于六域得分之和；个人自理 4 项原始分为 0–3，域分由评定者综合判断，不是求和。' },
    { key: 'abnormal', title: '异常作答', hint: '第 3 题按 trial-1/2/3 独立保存，零项正确记为 ANSWERED []、未施测为 UNANSWERED（null）；第 10 题延迟回忆零项正确同为 ANSWERED []；选项编码不一致（相似性/区别 0/1/2、计算与定向 1/2、自知力 1/2/3）；“河流……运河”只有 0 与 2 两档（MAT-T011-04）；个人自理 4 项原始分与域分量纲不同。' }
  ];

  function blankFields() {
    var fields = {};
    D.ALL_INSTANCES.forEach(function (id) {
      fields[id] = D.fieldType(id) === 'CHOICES' ? { value: [], answered: false } : { value: '', answered: false };
    });
    return fields;
  }
  function setChoice(f, codes, answered) { f.value = codes.map(String); f.answered = answered !== false; }

  // 演示快照（对齐 MAT-T011-03 示例与 Batch5RulesTest／check_t017_mysql.py 的 CDR 场景）：
  // 第 3 题 trial-1 零项正确 []、trial-2 [1,2]、trial-3 未施测；延迟回忆 []；六域 0.5/0/0.5/0/0.5/0 → CDR-SB 1.5；整体 0.5 可疑痴呆
  function defaultSnapshotFields() {
    var f = blankFields();
    f['cdr.inf.memory_record'].value = '1.是；1a.是；2.有时；3.有时；4.是；5.否；6.有时；7.有时；8.很少；9.一周内：女儿周六来访并一起吃饭，一月内：社区体检；10.1953年5月12日；11.北京市；12.北京市第二中学；13.会计；14.会计；15.2008年退休（年龄原因）。';
    f['cdr.inf.orientation_record'].value = '1.通常；2.通常；3.通常；4.有时；5.很少；6.通常；7.有时；8.通常。';
    f['cdr.inf.judgment_record'].value = '1.不如以前好；2.有些丧失；3.有些丧失；4.因为思维障碍不如以前好；5.通常；6.通常。';
    f['cdr.inf.social_record'].value = '1.否；2.否；3.不适用；4.是；5.否；6.是；7.是；8.有时；9.有时；10.是；11.否；12.是。';
    f['cdr.inf.home_hobby_record'].value = '1a.做家务比以前慢，常忘记步骤；1b.仍能扫地、摆碗筷；2a.减少织毛衣；2b.仍能看电视；3.复杂做饭、独自购物；4.2 部分丧失 0.5；5.2 能进行日常活动，但达不到既往水平。';
    f['cdr.inf.selfcare_record'].value = '穿衣 1（有时系错扣子）；清洁与修饰 1（需要敦促）；吃饭 0（干净，餐具适当）；括约肌控制 0（控制正常）。';
    f['cdr.subj.memory_week'].value = '0';
    f['cdr.subj.memory_month'].value = '0.5';
    setChoice(f['cdr.subj.name_address_repeat@trial-1'], [], true);
    setChoice(f['cdr.subj.name_address_repeat@trial-2'], ['1', '2'], true);
    // trial-3 未施测（answered=false）
    setChoice(f['cdr.subj.name_address_recall'], [], true);
    f['cdr.subj.orientation_date'].value = '2';
    ['orientation_week', 'orientation_month', 'orientation_year', 'orientation_place', 'orientation_city', 'orientation_time', 'orientation_person']
      .forEach(function (k) { f['cdr.subj.' + k].value = '1'; });
    f['cdr.subj.sim_vegetable'].value = '0';
    f['cdr.subj.sim_furniture'].value = '1';
    f['cdr.subj.diff_lie'].value = '1';
    f['cdr.subj.diff_river'].value = '0';
    f['cdr.subj.calc_1yuan'].value = '1';
    f['cdr.subj.calc_6yuan'].value = '2';
    f['cdr.subj.calc_20minus3'].value = '1';
    f['cdr.subj.judge_city'].value = '0';
    f['cdr.subj.judge_insight'].value = '2';
    f['cdr.domain.memory'].value = '0.5';
    f['cdr.domain.orientation'].value = '0';
    f['cdr.domain.judgment'].value = '0.5';
    f['cdr.domain.social'].value = '0';
    f['cdr.domain.home_hobby'].value = '0.5';
    f['cdr.domain.selfcare'].value = '0';
    f['cdr.global'].value = '0.5';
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
  // 独立打开复核页（无共享/本地原始回答且非接口模式）时，演示快照使用与判定一致的示例原始回答
  var DEMO_RAW = {
    'cdr.subj.memory_week': '女儿周六来家里吃饭',
    'cdr.subj.memory_month': '社区体检',
    'cdr.subj.name_address_repeat@trial-1': '（未复述出姓名和地址）',
    'cdr.subj.name_address_repeat@trial-2': '张丹 北京市',
    'cdr.subj.name_address_recall': '（记不清了）',
    'cdr.subj.orientation_date': '15号',
    'cdr.subj.orientation_week': '星期三',
    'cdr.subj.orientation_month': '12月',
    'cdr.subj.orientation_year': '2026年',
    'cdr.subj.orientation_place': '医院',
    'cdr.subj.orientation_city': '北京',
    'cdr.subj.orientation_time': '上午十点',
    'cdr.subj.orientation_person': '女儿',
    'cdr.subj.sim_vegetable': '都是蔬菜',
    'cdr.subj.sim_furniture': '都是木头做的',
    'cdr.subj.diff_lie': '一个不好，一个好',
    'cdr.subj.diff_river': '一个是天然的一个是人工的',
    'cdr.subj.calc_1yuan': '20个',
    'cdr.subj.calc_6yuan': '27个',
    'cdr.subj.calc_20minus3': '17、14、11、8、5',
    'cdr.subj.judge_city': '问路人或警察，查地图，打114',
    'cdr.subj.judge_insight': '记性差，家人让我来看看'
  };
  function rawAnswers() {
    var out = {};
    try {
      var raw = localStorage.getItem(D.KEYS.subjectRaw);
      if (raw) { var data = JSON.parse(raw); if (data && typeof data === 'object') Object.assign(out, data); }
    } catch (e) { /* ignore */ }
    var shared = readShared();
    if (shared && shared.subjectRaw && typeof shared.subjectRaw === 'object') Object.assign(out, shared.subjectRaw);
    if (!Object.keys(out).length && !API) Object.assign(out, DEMO_RAW);
    return out;
  }
  function rawOf(id) {
    var map = rawAnswers();
    return String(map[id] == null ? '' : map[id]).trim();
  }
  function verdictText(id) {
    if (D.fieldType(id) === 'CHOICES') {
      var f = fieldOf(id);
      if (!f.answered) return '未施测';
      return choicesSummary(id) || '已施测（零项正确，[]）';
    }
    return valueText(id) || '未填';
  }
  function subjectJudgeRowHtml(id) {
    var raw = rawOf(id);
    return '<div class="cdr-readonly-item cdr-raw-judge">' +
      '<div><span class="cdr-ro-label">' + escapeHtml(D.fieldLabel(id)) + '</span>' +
      '<div class="cdr-ro-raw' + (raw ? '' : ' is-empty') + '">受试者回答（患者端原始记录）：' + escapeHtml(raw || '未记录') + '</div></div>' +
      '<span class="cdr-ro-value">医生判定：' + escapeHtml(verdictText(id)) + '</span></div>';
  }
  function sharedFields(fields) {
    var out = {};
    Object.keys(fields).forEach(function (id) {
      var f = fields[id];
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

  function baseline() {
    return {
      account: 'zhang', status: 'PENDING_REVIEW', revision: 3, currentSub: 'sub-01',
      reviewSeq: 0, opinion: '', opinionError: '', suggestion: '', signature: '',
      agree: {}, disagreeIssue: {}, reviewChecks: {}, analysisChecks: {},
      feedback: null, returnLink: null, lastResponse: '', demoResult: '', returnReason: '', returnReviewer: '',
      sbValue: '1.5',
      fields: defaultSnapshotFields(),
      history: [{ submissionId: 'sub-01', revision: 3, status: 'PENDING_REVIEW', submittedAt: '2026-12-16 10:40', submittedBy: '录入员 01（zhang）', reviewedBy: '', reason: '', reviewId: '' }],
      audit: [{ time: '2026-12-16 10:40', who: '录入员 01（zhang）', action: '提交待复核', note: '提交版本 sub-01，revision 3（CDR 整体评分 0.5 可疑痴呆，CDR-SB 1.5）' }]
    };
  }
  var state = baseline();

  function account() { return API ? apiAccount : (ACCOUNTS[state.account] || ACCOUNTS.zhang); }
  function fieldOf(id) { return state.fields[id] || { value: '', answered: false }; }
  function levelLabel(code) {
    var c = String(code == null ? '' : code).trim();
    if (c === '') return '';
    return D.DOMAIN_LEVEL_LABELS[c] || c;
  }
  function choiceText(fieldId) {
    var f = fieldOf(fieldId);
    var code = String(f.value == null ? '' : f.value).trim();
    if (code === '') return '';
    var label = D.optionLabel(fieldId, code);
    return label ? (code + ' ' + label) : code;
  }
  function choicesSummary(fieldId) {
    var f = fieldOf(fieldId);
    if (!f.answered) return '';
    var arr = (f.value || []).map(String);
    if (!arr.length) return '已施测（零项正确，[]）';
    return arr.map(function (code) {
      var label = D.optionLabel(fieldId, code);
      return label ? (code + ' ' + label) : code;
    }).join('、');
  }
  function valueText(id) {
    var f = fieldOf(id);
    var type = D.fieldType(id);
    if (type === 'CHOICES') return choicesSummary(id);
    if (type === 'CHOICE') return choiceText(id);
    return f.value == null ? '' : String(f.value);
  }
  function domainCode(fieldId) { return String((fieldOf(fieldId) || {}).value || '').trim(); }
  function sbValueText() {
    if (state.sbValue != null && String(state.sbValue).trim() !== '') return String(state.sbValue) + ' / 18';
    var sb = D.computeSb(state.fields);
    return sb.complete ? sb.text : '未填';
  }
  function sbRawValue() {
    if (state.sbValue != null && String(state.sbValue).trim() !== '') return String(state.sbValue);
    var sb = D.computeSb(state.fields);
    return sb.complete ? String(sb.value) : null;
  }
  function dimensionInfo(dim) {
    if (dim.kind === 'sb') {
      var v = sbRawValue();
      return v == null ? { text: '未填', raw: '未填', value: null, code: '' } : { text: v + ' / 18', raw: v, value: Number(v), code: '' };
    }
    var code = domainCode(dim.fieldId);
    if (D.DOMAIN_CODES.indexOf(code) < 0) return { text: '未填', raw: '未填', value: null, code: '' };
    return { text: code + ' ' + levelLabel(code), raw: code, value: Number(code), code: code };
  }
  function snapshotStats() {
    var total = 0, done = 0;
    D.SCORED_REQUIRED_FIELDS.forEach(function (id) {
      total++;
      var f = fieldOf(id);
      var filled = false;
      var type = D.fieldType(id);
      if (type === 'TEXT') filled = String(f.value == null ? '' : f.value).trim() !== '';
      else if (type === 'CHOICE') filled = String(f.value == null ? '' : f.value).trim() !== '';
      else if (type === 'CHOICES') filled = !!f.answered;
      if (filled) done++;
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
    if (!acc.visible) return '未获 rec-cdr-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见）。';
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
  function readonlyItemHtml(id, label, emptyText) {
    var text = valueText(id);
    return '<div class="cdr-readonly-item"><span class="cdr-ro-label">' + escapeHtml(label || D.fieldLabel(id)) + '</span>' +
      '<span class="cdr-ro-value' + (text === '' ? ' is-empty' : '') + '">' + escapeHtml(text === '' ? (emptyText || '未填') : text) + '</span></div>';
  }
  function subjectBlockHtml(domKey) {
    var ev = D.DOMAIN_EVIDENCE[domKey] || { inf: [], subj: [] };
    var html = '';
    if (ev.inf.length) {
      html += '<h4 class="cdr-review-sub-title">知情者访谈记录（提交快照）</h4>' + ev.inf.map(function (id) {
        return '<div class="cdr-spoken"><span class="cdr-answer-kind">' + escapeHtml(D.fieldLabel(id)) + ' <span class="code">' + id + '</span></span>' +
          '<p class="cdr-readonly-val' + (String(fieldOf(id).value || '').trim() === '' ? ' is-empty' : '') + '">' + escapeHtml(String(fieldOf(id).value || '').trim() || '未填') + '</p></div>';
      }).join('');
    }
    if (ev.subj.length) {
      html += '<h4 class="cdr-review-sub-title">受试者访谈判定（医生判定）与患者端原始回答</h4><div class="cdr-review-sub">' +
        ev.subj.map(subjectJudgeRowHtml).join('') + '</div>';
    }
    return html;
  }
  function roundBlock(title, body) {
    return '<div class="cdr-review-round"><h3>' + title + '</h3>' + body + '</div>';
  }
  function domainDetailHtml(domKey) {
    var dom = null;
    D.DOMAINS.forEach(function (d) { if (d.key === domKey) dom = d; });
    if (!dom) return '';
    var code = domainCode(dom.fieldId);
    var idx = D.DOMAIN_CODES.indexOf(code);
    var desc = idx >= 0
      ? '<div class="cdr-domain-desc-row is-selected" style="grid-template-columns:1fr"><span>' + escapeHtml(dom.desc[idx]) + '</span></div>'
      : '<p class="cdr-readonly-val is-empty">未评分</p>';
    return roundBlock(escapeHtml(dom.label) + '（' + escapeHtml(code === '' ? '未填' : code + ' ' + levelLabel(code)) + '）',
      '<div class="cdr-domain-desc">' + desc + '</div>' +
      (dom.hint ? '<p class="cdr-domain-hint">' + escapeHtml(dom.hint) + '</p>' : '') +
      subjectBlockHtml(domKey) +
      '<p class="hint">评分说明：' + escapeHtml(dom.label) + ' 域分取 0/0.5/1/2/3（健康／可疑痴呆／轻度痴呆／中度痴呆／重度痴呆），由评定者综合知情者与受试者两方信息判定；只有当能力减退由认知障碍引起时才记分。</p>');
  }
  function globalDetailHtml() {
    var code = domainCode(D.GLOBAL_FIELD);
    var rules = D.GLOBAL_RULES.map(function (r) {
      return '<li' + (r.indexOf('　') === 0 ? ' class="is-sub"' : '') + '>' + escapeHtml(r) + '</li>';
    }).join('');
    var six = '<div class="cdr-subtotal-list">' + D.DOMAINS.map(function (dom) {
      var c = domainCode(dom.fieldId);
      return '<div><span>' + escapeHtml(dom.label) + '</span><strong>' + escapeHtml(c === '' ? '未填' : c + ' ' + levelLabel(c)) + '</strong></div>';
    }).join('') + '</div>';
    return roundBlock('CDR 整体评分（global CDR）：' + escapeHtml(code === '' ? '未填' : code + ' ' + levelLabel(code)),
      '<div class="cdr-rules-box"><p>' + escapeHtml(D.GLOBAL_RULES_INTRO) + '</p><ul class="cdr-rules-list">' + rules + '</ul></div>' +
      '<h4 class="cdr-review-sub-title">六域评分（提交快照）</h4>' + six +
      '<p class="hint">' + escapeHtml(D.GLOBAL_NOTE) + '</p>' +
      '<p class="hint">' + escapeHtml(D.SUPPLEMENT_NOTE) + '</p>');
  }
  function sbDetailHtml() {
    var sb = D.computeSb(state.fields);
    var rows = D.DOMAINS.map(function (dom) {
      var c = domainCode(dom.fieldId);
      return '<div><span>' + escapeHtml(dom.label) + '</span><strong>' + escapeHtml(c === '' ? '未填' : c + ' ' + levelLabel(c)) + '</strong></div>';
    }).join('');
    return roundBlock('CDR-SB（各域总分）：' + escapeHtml(sbValueText()),
      '<div class="cdr-subtotal-list">' + rows + '</div>' +
      '<p class="hint">CDR-SB 指将全部 6 个功能域的得分相加所得的算术和（0–18，步长 0.5），由服务端按六域得分生成（' + SB_FIELD + '，DERIVED，客户端不写入）；与整体评分互不换算（MAT-T011-02）。</p>' +
      (sb.complete ? '<p class="hint">六域齐全：' + escapeHtml(sb.text) + '。</p>' : '<p class="hint">六域未齐全，暂不生成 CDR-SB。</p>'));
  }
  function dimensionDetailHtml(dimId) {
    if (dimId === 'global') return globalDetailHtml();
    if (dimId === 'sb') return sbDetailHtml();
    return domainDetailHtml(dimId);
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
      '<tr><td>评估量表</td><td>临床痴呆评定量表（Clinical Dementia Rating，CDR）· ' + escapeHtml(API ? (apiInfo.scaleVersion || '?') : 'v1') + '</td></tr>' +
      '<tr><td>评估日期</td><td>' + escapeHtml(dateLine) + '</td></tr>' +
      '</tbody></table></div>' +
      '<p class="cdr-review-note">CDR 记录两类分值：① 六域评分（0/0.5/1/2/3，根据知情者与受试者回答进行病情判断）与 CDR 整体评分（global CDR，0/0.5/1/2/3，保留人工判定，MAT-T011-02）；② CDR-SB（各域总分，六域得分算术和，0–18，步长 0.5）。两者互不换算。问题分两类：知情者访谈（家属／照护者）与受试者访谈（本人，评分端逐题判断是否正确），均在患者端记录、评分端判定。' + escapeHtml(NORM_NOTE) + '</p>' +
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
    var globalInfo = dimensionInfo(DIMENSIONS[6]);
    var sbInfo = dimensionInfo(DIMENSIONS[7]);
    var globalTag;
    if (globalInfo.code === '0') globalTag = '<span class="status done">健康</span>';
    else if (globalInfo.code === '0.5') globalTag = '<span class="status pending">可疑痴呆</span>';
    else if (globalInfo.code === '1') globalTag = '<span class="status pending">轻度痴呆</span>';
    else if (globalInfo.code === '2') globalTag = '<span class="status returned">中度痴呆</span>';
    else if (globalInfo.code === '3') globalTag = '<span class="status returned">重度痴呆</span>';
    else globalTag = '<span class="status">未填</span>';
    return '<section class="panel stack" id="report-scores" aria-labelledby="scores-title">' +
      '<h2 id="scores-title">二、量表评分结果</h2>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">CDR 整体评分（global CDR，人工判定）</span>' +
      '<p class="mmse-report-total-value">' + escapeHtml(globalInfo.code || '—') + '<span> / 3</span></p></div>' + globalTag + '</div>' +
      '<div class="mmse-report-total"><div><span class="mmse-report-total-label">CDR-SB（各域总分，六域得分算术和）</span>' +
      '<p class="mmse-report-total-value">' + escapeHtml(sbInfo.value == null ? '—' : String(sbInfo.value)) + '<span> / 18</span></p></div>' +
      '<span class="status done">' + (sbInfo.value == null ? '六域未齐全' : '六域齐全时生成') + '</span></div>' +
      '<p class="hint">六域评分与整体评分为评定者人工判定（requiresAssess）；CDR-SB 由服务端按六域得分求和生成，客户端不可写；两者互不换算（MAT-T011-02）。个人自理 4 项原始分为 0–3 整数，域分为 0/0.5/1/2/3 综合判断。</p>' +
      '<div class="table-wrap"><table class="mmse-domain-table"><thead><tr><th>项目</th><th>记录／得分</th><th>是否同意</th><th>问题是什么</th></tr></thead><tbody>' +
      DIMENSIONS.map(function (dim) { return domainRowHtml(dim, canReview); }).join('') +
      '</tbody></table></div>' +
      '<p class="hint">点击项目名称可弹出窗口，查看提交快照中的知情者访谈记录、受试者访谈作答、六域评分与整体评分原则；对结果选择“否”时，请在“问题是什么”中填写具体问题。</p>' +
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
      '<div class="table-wrap"><table class="cdr-history-table"><thead><tr><th>提交版本</th><th>修订号</th><th>状态</th><th>退回原因</th><th>复核人</th><th>提交时间</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本，已通过记录保持只读。</p></section>';
  }
  function auditHtml() {
    var items = (state.audit || []).map(function (entry) {
      return '<li><span class="code">' + escapeHtml(entry.time) + '</span> · <strong>' + escapeHtml(entry.who) + '</strong> · ' +
        escapeHtml(entry.action) + (entry.note ? '：' + escapeHtml(entry.note) : '') + '</li>';
    }).join('');
    return '<section class="panel stack" id="report-audit" aria-labelledby="audit-title">' +
      '<div class="cdr-section-head"><h2 id="audit-title">审计轨迹</h2><span class="cdr-range">操作人、时间与状态变化留痕</span></div>' +
      '<ul class="cdr-audit-list">' + items + '</ul></section>';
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
    var totals = DIMENSIONS.map(function (dim) {
      var info = dimensionInfo(dim);
      return '<div><span>' + escapeHtml(dim.label) + '</span><strong>' + escapeHtml(info.text) + '</strong></div>';
    }).join('');
    var preview = JSON.stringify({ expectedRevision: state.revision, decision: 'APPROVE' }, null, 2) +
      '\n\n// 退回：decision="RETURN"，reason 取退回弹窗原因去首尾空白后（1–1000 字符）';
    return '<aside class="panel aside stack" aria-label="复核进度">' +
      '<div><h2>复核进度</h2><p class="metric" aria-hidden="true">' + percent + '%</p><p class="hint">快照必填字段 ' + stats.done + ' / ' + stats.total + ' 项</p></div>' +
      '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + stats.total + '" aria-valuenow="' + stats.done + '" aria-label="CDR 复核进度" style="--portion:' + (stats.done / stats.total).toFixed(3) + '"><span class="progress-fill"></span></div>' +
      '<div class="mmse-total-card"><h3>六域评分、整体评分与 CDR-SB</h3><div class="cdr-subtotal-list">' + totals + '</div>' +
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
        ? '<section class="panel stack" role="alert"><h2>无法打开 CDR 复核记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 CDR 复核记录…</p>';
      return;
    }
    var acc = account();
    var backHref = API ? '/scales' : WORKBENCH_URL;
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回量表复核</a>' +
      (!API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack"><p class="notice error">无权访问或不存在。当前账号未获 rec-cdr-01 的读取授权，复核页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p></section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('临床痴呆评定量表（CDR）', 'CDR 复核 · 提交快照只读展示与复核报告（六域评分 / 整体评分 / CDR-SB）', statusBadgeHtml());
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
    html += '<div class="workspace"><div class="stack mmse-report cdr-report">' +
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
  function setFieldFromApi(f, id, value) {
    if (D.fieldType(id) === 'CHOICES') {
      f.value = Array.isArray(value) ? value.map(String) : [];
      f.answered = true;
    } else {
      f.value = value == null ? '' : String(value);
      f.answered = value != null;
    }
  }
  function applyApiAnswers(entryLists) {
    var fields = blankFields();
    (entryLists || []).forEach(function (list) {
      (list || []).forEach(function (entry) {
        if (!entry) return;
        if (entry.fieldId === SB_FIELD) {
          state.sbValue = entry.answerState === 'ANSWERED' && entry.value != null ? entry.value : null;
          return;
        }
        var instanceId = D.instanceId(entry.fieldId, entry.occurrenceKey);
        var f = fields[instanceId];
        if (!f) return;
        if (entry.answerState === 'ANSWERED' && entry.value != null) setFieldFromApi(f, instanceId, entry.value);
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
    state.sbValue = null;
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
    state.sbValue = null;
    if (shared.fields) {
      Object.keys(shared.fields).forEach(function (id) {
        if (!state.fields[id]) return;
        var src = shared.fields[id] || {};
        if (D.fieldType(id) === 'CHOICES') {
          state.fields[id].value = Array.isArray(src.value) ? src.value.map(String) : [];
          state.fields[id].answered = !!src.answered;
        } else {
          state.fields[id].value = src.value == null ? '' : String(src.value);
          state.fields[id].answered = !!src.answered;
        }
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
