/* BNT 患者端 / 评分端表单脚本（FE2 · T-028 原型）。
   与仓库已提交的 MMSE 原型（prototypes/week1/T-005-复杂记录与复核原型/mmse-*.html）共用
   mmse-form.css 外壳与控件样式：左侧工作台顶栏、返回链接、演示控制、记录信息、分节面板、
   题目行（mmse-item）、原答输入（mmse-answer-line）、分段评分（mmse-segmented）、
   右侧填写进度/接口数据预览栏。
   - body[data-patient-final="1"]：患者端，仅记录受试者原始回答（首次命名 / 提示后作答 / 选择辨认），
     无人工判定与总分；提交由评分端医务人员完成（受试者/家属提交返回 403 FORBIDDEN）。
   - 其余：评分端，另含按阶段人工判定（judgement）与 BNT 人工总分（bnt.total_score）。
   数据来源：docs/week1/field-dictionary-t010.csv（BNT 121 字段）、
            docs/week1/resource-index-t010.csv（bnt.card_02–60 共 30 张题卡）、
            resources/scales/bnt-v1.json（ad-course-bnt-v1）、docs/week1/api.md。
   未带 recordId 时为本地演示（localStorage）；带 recordId 时走真实接口。 */
(function () {
  'use strict';

  var D = window.BNT;
  var ITEMS = D.ITEMS;
  var TOTAL_FIELD = D.TOTAL_FIELD;
  var app = document.querySelector('#app');
  var PATIENT_FINAL = document.body.dataset.patientFinal === '1';
  var HAS_SCORE = !PATIENT_FINAL;
  var API = window.BNT_API && window.BNT_API.enabled ? window.BNT_API : null;
  var RECORD_ID = API ? API.recordId : 'rec-bnt-01';
  var STORAGE_KEY = HAS_SCORE ? 'bnt-t028-scored-draft-v1' : 'bnt-t028-patient-draft-v1';
  var SHARED_KEY = 'bnt-t028-shared-v1';
  var PATIENT_ANSWERS_KEY = 'bnt-t028-patient-answers-v1'; // 患者端作答（评分端只读读取）

  // 与 MMSE 原型一致的仓库前端返回入口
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
      actions: ['READ', 'ASSESS', 'SUBMIT'], visible: true, canWrite: true, canSubmit: true
    },
    staff_mmse: {
      key: 'staff_mmse', label: '录入员 02', role: '医务人员 · 示例一院',
      actions: ['READ'], visible: true, canWrite: false, canSubmit: false
    },
    li: {
      key: 'li', label: '家属 01', role: '患者家属 · 示例一院',
      actions: [], visible: false, canWrite: false, canSubmit: false
    },
    patient: {
      key: 'patient', label: '示例患者甲', role: '患者 · P-001 · 示例一院',
      actions: ['READ'], visible: true, canWrite: true, canSubmit: false
    }
  };
  var ACCOUNT_ORDER = HAS_SCORE ? ['zhang', 'staff_mmse', 'li'] : ['patient'];
  var DEMO_OPTIONS = [
    ['zhang', 'zhang（医生 · READ / ASSESS / SUBMIT）'],
    ['staff_mmse', 'staff_mmse（医务录入 · READ，无 ASSESS · BNT 只读）'],
    ['li', 'li（家属 · 未获该记录授权）']
  ];

  // 分节：按题项来源 PDF 物理页（SRC-01 p16 / p17）组织，格式与 MMSE 的分节面板一致
  var SECTIONS = [
    {
      id: 'section-1', title: '一、命名题卡 · SRC-01 p16', navLabel: '一、p16 题卡',
      range: '题 2–31 · 共 16 题', items: ITEMS.filter(function (it) { return it.page === 16; })
    },
    {
      id: 'section-2', title: '二、命名题卡 · SRC-01 p17', navLabel: '二、p17 题卡',
      range: '题 33–60 · 共 14 题', items: ITEMS.filter(function (it) { return it.page === 17; })
    }
  ];

  var STATUS_BADGES = {
    DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
    RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
  };

  function blankItem() {
    return {
      initial: '', initialUnable: false,
      cueNeed: '', cueNeed2: '', cueUnable: false, cues: [],
      recognitionNeed: '', recognition: '', recognitionUnable: false,
      judgement: {}, judgementUnable: false,
      voice: {}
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
      if (!dst.voice || typeof dst.voice !== 'object') dst.voice = {};
      Object.keys(dst.voice).forEach(function (vk) {
        if (dst.voice[vk] && typeof dst.voice[vk] === 'object') dst.voice[vk].recording = false;
      });
      // 兼容旧草稿：cueGiven / recognitionGiven 迁移为 cueNeed / recognitionNeed（yes / no / ''）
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
  function freshState(account) {
    return {
      account: account || (HAS_SCORE ? 'zhang' : 'patient'),
      status: 'DRAFT', revision: 0, submissionId: null,
      fields: blankFields(), totalScore: '', totalUnable: false,
      dirty: false, feedback: null, savedAt: '',
      returnReason: '', returnReviewer: '',
      history: [], audit: [], editing: true, lastResponse: '', returnLink: null
    };
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function escapeHtml(v) { return D.escapeHtml(v); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function displayNo(item) {
    var raw = item.originalNo == null ? String(item.no) : String(item.originalNo);
    return raw.charAt(0) === '*' ? '＊' + raw.slice(1) : raw;
  }
  function nowText() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var state = freshState();
  var api = { loading: false, error: '', notFound: false, ctx: null, config: null, controlOf: {}, record: null, lastSubmissionId: '' };
  var apiWriting = false;
  var voiceRecordings = {}; // 患者端语音录制中的临时状态（不持久化）

  // ---------- localStorage / 共享状态 ----------
  function persistLocal() {
    if (API) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        fields: sanitizeFieldsForStorage(state.fields), totalScore: state.totalScore, totalUnable: state.totalUnable,
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        returnReason: state.returnReason, returnReviewer: state.returnReviewer,
        history: state.history, audit: state.audit, savedAt: state.savedAt, editing: state.editing
      }));
    } catch (e) { /* ignore */ }
  }
  function restoreLocal() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data) return null;
      var draft = freshState(state.account);
      draft.fields = normalizeFields(data.fields);
      draft.totalScore = data.totalScore == null ? '' : String(data.totalScore);
      draft.totalUnable = !!data.totalUnable;
      draft.status = data.status || 'DRAFT';
      draft.revision = typeof data.revision === 'number' ? data.revision : 0;
      draft.submissionId = data.submissionId || null;
      draft.returnReason = data.returnReason || '';
      draft.returnReviewer = data.returnReviewer || '';
      draft.history = data.history || [];
      draft.audit = data.audit || [];
      draft.savedAt = data.savedAt || '';
      draft.editing = data.editing !== false;
      return draft;
    } catch (e) { return null; }
  }
  function readShared() {
    if (API || !HAS_SCORE) return null;
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function writeShared(patch) {
    if (API || !HAS_SCORE) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      data.updatedAt = nowText();
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }

  // ---------- 患者端作答：患者端写入，评分端只读读取 ----------
  function pickPatientAnswers(fields) {
    var out = {};
    ITEMS.forEach(function (item) {
      var f = fields[item.no] || blankItem();
      out[item.no] = {
        initial: f.initial || '',
        initialUnable: !!f.initialUnable,
        cueNeed: (f.cueNeed === 'yes' || f.cueNeed === 'no') ? f.cueNeed : '',
        cueNeed2: (f.cueNeed2 === 'yes' || f.cueNeed2 === 'no') ? f.cueNeed2 : '',
        cueUnable: !!f.cueUnable,
        cues: (f.cues || []).map(function (c) {
          return { type: c.type || '语义', text: c.text || '', answer: c.answer || '' };
        }),
        recognitionNeed: (f.recognitionNeed === 'yes' || f.recognitionNeed === 'no') ? f.recognitionNeed : '',
        recognition: f.recognition || '',
        recognitionUnable: !!f.recognitionUnable
      };
    });
    return out;
  }
  function readPatientAnswers() {
    if (API) return null;
    try {
      var raw = localStorage.getItem(PATIENT_ANSWERS_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      return data && data.answers ? data.answers : null;
    } catch (e) { return null; }
  }
  function writePatientAnswers(fields) {
    if (API) return;
    try {
      localStorage.setItem(PATIENT_ANSWERS_KEY, JSON.stringify({
        savedAt: nowText(), answers: pickPatientAnswers(fields)
      }));
    } catch (e) { /* ignore */ }
  }
  function applyPatientAnswersToFields(fields, answers) {
    if (!answers) return;
    ITEMS.forEach(function (item) {
      var src = answers[item.no];
      if (!src) return;
      var f = fields[item.no];
      if (!f) return;
      f.initial = src.initial || '';
      f.initialUnable = !!src.initialUnable;
      f.cueNeed = (src.cueNeed === 'yes' || src.cueNeed === 'no') ? src.cueNeed : '';
      f.cueNeed2 = (src.cueNeed2 === 'yes' || src.cueNeed2 === 'no') ? src.cueNeed2 : '';
      f.cueUnable = !!src.cueUnable;
      f.cues = Array.isArray(src.cues) ? src.cues.map(function (c) {
        return { type: c.type || '语义', text: c.text || '', answer: c.answer || '' };
      }) : [];
      if (f.cueNeed === 'yes' && f.cues.length === 0) f.cues = defaultCues(item);
      f.recognitionNeed = (src.recognitionNeed === 'yes' || src.recognitionNeed === 'no') ? src.recognitionNeed : '';
      f.recognition = src.recognition || '';
      f.recognitionUnable = !!src.recognitionUnable;
    });
  }
  function syncPatientAnswersIntoState() {
    if (API || !HAS_SCORE) return; // 仅评分端（本地演示）读取患者端作答
    if (state.status !== 'DRAFT' && state.status !== 'RETURNED') return;
    var answers = readPatientAnswers();
    if (answers) applyPatientAnswersToFields(state.fields, answers);
  }
  function addAudit(action, note) {
    state.audit = state.audit || [];
    var acc = currentAccount();
    state.audit.push({ at: nowText(), by: acc.label, action: action, note: note || '' });
  }
  function initLocal() {
    var draft = restoreLocal();
    if (draft) state = draft;
    var shared = readShared();
    if (shared && shared.status) {
      state.status = shared.status;
      if (typeof shared.revision === 'number' && shared.revision > state.revision) state.revision = shared.revision;
      state.submissionId = shared.submissionId || state.submissionId;
      state.returnReason = shared.returnReason || '';
      state.returnReviewer = shared.returnReviewer || '';
      state.history = shared.history || state.history;
      state.audit = shared.audit || state.audit;
      if (shared.fields && (shared.status === 'PENDING_REVIEW' || shared.status === 'APPROVED' || !draft)) {
        state.fields = normalizeFields(shared.fields);
        state.totalScore = shared.totalScore == null ? '' : String(shared.totalScore);
        state.totalUnable = !!shared.totalUnable;
      }
    }
    if (HAS_SCORE && state.status === 'RETURNED') state.editing = false;
    else state.editing = editingStatus();
    syncPatientAnswersIntoState();
  }

  // ---------- 账号与权限 ----------
  function apiAccount() {
    var actions = (api.ctx && api.ctx.effectiveActions) || [];
    var editable = (api.ctx && api.ctx.editableFieldIds) || [];
    return {
      key: 'api', label: '当前账号', short: '医',
      role: '真实接口 · effectiveActions: ' + (actions.join(', ') || '—'),
      actions: actions, visible: true,
      canWrite: (actions.indexOf('EDIT') >= 0 || actions.indexOf('ASSESS') >= 0) && editable.length > 0,
      canSubmit: actions.indexOf('SUBMIT') >= 0
    };
  }
  function currentAccount() {
    if (API) return apiAccount();
    return ACCOUNTS[state.account] || ACCOUNTS[HAS_SCORE ? 'zhang' : 'patient'];
  }
  function editingStatus() { return state.status === 'DRAFT' || state.status === 'RETURNED'; }
  function canWrite() {
    if (!editingStatus()) return false;
    if (!API && state.status === 'RETURNED' && !state.editing) return false;
    var acc = currentAccount();
    if (!acc.visible) return false;
    return !!acc.canWrite;
  }
  function isPatientFieldId(fieldId) {
    // 控制项（是否实际给予提示 / 是否实际施测选择辨认）与患者内容同属患者端记录
    return /\.(initial_answer|cue_attempts|recognition_answer|cue_needed|recognition_needed)$/.test(fieldId);
  }
  // 复用 /configuration 返回的 displayCondition.fieldId（控制字段），缺配置时回退到 bnt-v1 控制项 ID
  function controlIdFor(dependentId, fallback) {
    if (API && api.controlOf && api.controlOf[dependentId]) return api.controlOf[dependentId];
    return fallback;
  }
  function fieldEditable(fieldId) {
    if (!canWrite()) return false;
    // 评分端不可填写患者内容（首次命名 / 提示后作答 / 选择辨认），只能从患者端读取；患者端仅填写患者内容
    if (HAS_SCORE && isPatientFieldId(fieldId)) return false;
    if (PATIENT_FINAL && !isPatientFieldId(fieldId)) return false;
    if (API) return !!(api.ctx && (api.ctx.editableFieldIds || []).indexOf(fieldId) >= 0);
    return true;
  }
  function canSubmitNow(acc) {
    if (!HAS_SCORE) return false;
    if (!editingStatus()) return false;
    if (API) return !!(api.ctx && (api.ctx.effectiveActions || []).indexOf('SUBMIT') >= 0);
    return !!(acc && acc.canSubmit);
  }
  function busy() { return api.loading || apiWriting; }

  // ---------- 数据小工具 ----------
  // 提示词固定两层：第 1 层为 PDF 原表提示词（item.hint），第 2 层为 AI 生成的深入提示词（item.hint2）
  function defaultCues(item) {
    return [
      { type: '语义', text: item.hint || '', answer: '' },
      { type: '语义', text: item.hint2 || '', answer: '' }
    ];
  }

  // ---------- 患者端语音输入（与仓库 MMSE 患者版同一套语音按钮 / 录制 / 语音识别区） ----------
  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }
  function voiceState(f, key) {
    if (!f.voice || typeof f.voice !== 'object') f.voice = {};
    var v = f.voice[key];
    if (!v) {
      v = { recording: false, saved: false, name: '', url: '', source: '', transcript: '' };
      f.voice[key] = v;
    }
    return v;
  }
  function voiceBtnHtml(no, target, v, disabled) {
    if (API || !PATIENT_FINAL) return '';
    return '<button type="button" class="button mmse-voice-btn mmse-wx-voice-btn' + (v.recording ? ' is-recording' : '') +
      '" data-action="voice" data-item="' + no + '" data-target="' + escapeHtml(target) + '"' + (disabled ? ' disabled' : '') + '>' +
      '<svg class="mmse-wx-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>' +
      (v.recording ? '停止录音' : '语音输入') + '</button>';
  }
  function wechatVoiceHtml(no, target, v) {
    if (API || !PATIENT_FINAL) return '';
    if (!v.saved && !v.transcript) return '';
    return '<div class="mmse-voice-info mmse-wx-voice">' +
      (v.url
        ? '<audio class="mmse-wx-voice-audio" controls preload="none" src="' + escapeHtml(v.url) + '"></audio>'
        : '<audio class="mmse-wx-voice-audio" controls preload="none" disabled></audio>') +
      '<div class="mmse-stt" data-stt-item="' + no + '" data-stt-target="' + escapeHtml(target) + '">' +
      '<span class="mmse-answer-kind">语音识别</span>' +
      '<p class="mmse-stt-text">' + escapeHtml(v.transcript || '—') + '</p>' +
      '</div></div>';
  }
  function finishVoice(no, target) {
    var item = D.byNo(no);
    if (!item) return;
    var f = state.fields[no];
    var v = voiceState(f, target);
    var key = no + '|' + target;
    var rec = voiceRecordings[key];
    delete voiceRecordings[key];
    v.recording = false;
    var voiceUrl = '';
    var simulated = !(rec && rec.blob);
    if (rec && rec.blob) {
      try { voiceUrl = URL.createObjectURL(rec.blob); } catch (e) { voiceUrl = ''; }
    }
    v.saved = true;
    v.name = 'bnt-patient-voice-' + pad2(no) + '-' + target.replace(':', '-') + '.webm';
    v.source = simulated ? '模拟录音' : '录音';
    v.url = voiceUrl;
    v.transcript = '';
    // 预留的语音识别（STT）接口：后续接 faster-whisper；当前返回示例转写辅助键盘填写
    D.SPEECH.stt(rec && rec.blob ? rec.blob : null, item, target, function (err, text) {
      v.transcript = text || '';
      if (text) {
        if (target === 'initial') {
          if (!f.initialUnable) f.initial = text;
        } else {
          var m = /^cue:(\d+)$/.exec(target);
          if (m) {
            var c = f.cues[Number(m[1])];
            if (c) c.answer = text;
          }
        }
      }
      state.dirty = true;
      state.feedback = {
        type: 'info',
        text: '语音转文字（预留 STT 接口）：已将示例转写填入对应填空，可继续用键盘修改；患者语音 ' + v.name + ' 已保存（原型演示）。'
      };
      if (rec && rec.blob && window.COMPLEX_ATTACHMENT) {
        window.COMPLEX_ATTACHMENT.attachVoice(rec.blob, v.name, function (fb) { state.feedback = fb; }, render);
      }
      render();
    });
  }
  function toggleVoice(no, target) {
    if (API || !PATIENT_FINAL) return;
    if (!canWrite()) return;
    var item = D.byNo(no);
    if (!item) return;
    var f = state.fields[no];
    var v = voiceState(f, target);
    var key = no + '|' + target;
    if (voiceRecordings[key]) {
      var active = voiceRecordings[key];
      if (active.mediaRecorder && active.mediaRecorder.state !== 'inactive') {
        try { active.mediaRecorder.stop(); } catch (e) { stopStream(active.stream); finishVoice(no, target); }
      } else {
        stopStream(active.stream);
        finishVoice(no, target);
      }
      return;
    }
    v.recording = true;
    render();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      // 无麦克风环境：降级为模拟录音，仍通过预留 STT 接口给出示例转写辅助键盘填写
      voiceRecordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
      finishVoice(no, target);
      return;
    }
    voiceRecordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!v.recording) { stopStream(stream); return; }
      var chunks = [];
      var recorder;
      try { recorder = new MediaRecorder(stream); } catch (e) {
        stopStream(stream);
        voiceRecordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
        finishVoice(no, target);
        return;
      }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stopStream(stream);
        var blob = null;
        try { blob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null; } catch (e) { blob = null; }
        if (voiceRecordings[key]) voiceRecordings[key].blob = blob;
        finishVoice(no, target);
      };
      voiceRecordings[key] = { stream: stream, mediaRecorder: recorder, chunks: chunks, blob: null };
      try { recorder.start(); } catch (e) {
        stopStream(stream);
        voiceRecordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
        finishVoice(no, target);
      }
    }).catch(function () {
      // 未获得麦克风权限：保留键盘填写，使用示例转写辅助
      voiceRecordings[key] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
      finishVoice(no, target);
    });
  }
  function sanitizeFieldsForStorage(fields) {
    var copy = clone(fields);
    Object.keys(copy).forEach(function (no) {
      var voices = copy[no] && copy[no].voice;
      if (!voices || typeof voices !== 'object') return;
      Object.keys(voices).forEach(function (k) {
        var v = voices[k];
        if (!v || typeof v !== 'object') return;
        delete v.url;
        v.recording = false;
      });
    });
    return copy;
  }
  function cueRecordsOf(f) {
    if (f.cueNeed !== 'yes' || f.cueUnable) return [];
    var maxTier = f.cueNeed2 === 'yes' ? 2 : 1; // 第 2 层提示需先选择「需要」才纳入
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
  function cueHasContent(f) {
    if (f.cueUnable) return true;
    return (f.cues || []).slice(0, 2).some(function (c) {
      return !!(c && String(c.answer || '').trim());
    });
  }
  function cueTier2HasAnswer(f) {
    var c = (f.cues || [])[1];
    return !!(c && String(c.answer || '').trim());
  }
  function stagesOf(f) {
    var stages = [{ key: 'initial', label: '首次命名' }];
    if (f.cueNeed === 'yes' && !f.cueUnable) {
      stages.push({ key: 'cue:0', label: '提示后作答 1', hint: String(((f.cues || [])[0] || {}).text || '').trim() });
      if (f.cueNeed2 === 'yes') {
        stages.push({ key: 'cue:1', label: '提示后作答 2', hint: String(((f.cues || [])[1] || {}).text || '').trim() });
      }
    }
    if (f.recognitionNeed === 'yes' && !f.recognitionUnable) stages.push({ key: 'recognition', label: '选择辨认' });
    return stages;
  }
  function deleteCueJudgements(f) {
    Object.keys(f.judgement || {}).forEach(function (k) {
      if (k.indexOf('cue:') === 0) delete f.judgement[k];
    });
  }
  function stageKeyFromLabel(label) {
    if (label === '首次命名') return 'initial';
    if (label === '选择辨认') return 'recognition';
    var m = /^提示后作答\s*(\d+)$/.exec(String(label || ''));
    if (m) return 'cue:' + (Number(m[1]) - 1);
    return null;
  }

  // ---------- 载荷与校验 ----------
  function entry(fieldId, answerState, value) {
    return { fieldId: fieldId, occurrenceKey: 'default', answerState: answerState, value: value };
  }
  function totalError() {
    if (state.totalUnable) return '';
    var t = String(state.totalScore == null ? '' : state.totalScore).trim();
    if (t === '') return '';
    if (!/^\d+$/.test(t) || Number(t) > 1000) return '须为 0–1000 的整数';
    return '';
  }
  function buildPayload() {
    var changes = [];
    var hidden = [];
    var errors = [];
    ITEMS.forEach(function (item) {
      var f = state.fields[item.no];
      var fds = item.fields;
      if (f.initialUnable) changes.push(entry(fds.initial, 'UNABLE_TO_COMPLETE', null));
      else if (String(f.initial || '').trim()) changes.push(entry(fds.initial, 'ANSWERED', String(f.initial).trim()));
      // 显示条件控制项（bnt-v1 追加布尔字段）：是否实际给予提示 / 是否实际施测选择辨认
      var cueControl = controlIdFor(fds.cue, fds.cueNeeded);
      var recControl = controlIdFor(fds.recognition, fds.recognitionNeeded);
      if (f.cueNeed === 'yes' || f.cueNeed === 'no') {
        changes.push(entry(cueControl, 'ANSWERED', f.cueNeed === 'yes'));
      }
      if (f.cueNeed === 'yes') {
        if (f.cueUnable) changes.push(entry(fds.cue, 'UNABLE_TO_COMPLETE', null));
        else {
          var recs = cueRecordsOf(f);
          if (recs.length) changes.push(entry(fds.cue, 'ANSWERED', recs));
        }
      } else if (cueHasContent(f)) {
        hidden.push(fds.cue);
      }
      if (f.recognitionNeed === 'yes' || f.recognitionNeed === 'no') {
        changes.push(entry(recControl, 'ANSWERED', f.recognitionNeed === 'yes'));
      }
      if (f.recognitionNeed === 'yes') {
        if (f.recognitionUnable) changes.push(entry(fds.recognition, 'UNABLE_TO_COMPLETE', null));
        else if (f.recognition) changes.push(entry(fds.recognition, 'ANSWERED', f.recognition));
      } else if (f.recognition || f.recognitionUnable) {
        hidden.push(fds.recognition);
      }
      if (!HAS_SCORE) return;
      if (f.judgementUnable) {
        changes.push(entry(fds.judgement, 'UNABLE_TO_COMPLETE', null));
      } else {
        var judged = [];
        stagesOf(f).forEach(function (st) {
          var result = f.judgement[st.key];
          if (result) judged.push({ stage: st.label, result: result });
        });
        if (judged.length) changes.push(entry(fds.judgement, 'ANSWERED', judged));
      }
    });
    if (HAS_SCORE) {
      if (state.totalUnable) {
        changes.push(entry(TOTAL_FIELD.fieldId, 'UNABLE_TO_COMPLETE', null));
      } else {
        var t = String(state.totalScore == null ? '' : state.totalScore).trim();
        if (t !== '') {
          if (!/^\d+$/.test(t) || Number(t) > 1000) {
            errors.push({ fieldId: TOTAL_FIELD.fieldId, message: '须为 0–1000 的整数' });
          } else {
            changes.push(entry(TOTAL_FIELD.fieldId, 'ANSWERED', Number(t)));
          }
        }
      }
    }
    if (API) {
      changes = changes.filter(function (c) { return fieldEditable(c.fieldId); });
      hidden = hidden.filter(function (id) { return fieldEditable(id); });
    }
    return { changes: changes, hidden: hidden, errors: errors };
  }
  function submitIssues() {
    var issues = [];
    ITEMS.forEach(function (item) {
      var f = state.fields[item.no];
      var name = displayNo(item) + ' ' + item.name;
      if (!String(f.initial || '').trim() && !f.initialUnable) {
        issues.push({ item: item.no, text: name + '：首次命名未记录（或标记无法完成）' });
      }
      if (f.cueNeed === 'yes' && !f.cueUnable) {
        var c0 = (f.cues || [])[0];
        if (!c0 || !String(c0.text || '').trim() || !String(c0.answer || '').trim()) {
          issues.push({ item: item.no, text: name + '：第 1 层提示缺少提示词或该次实际作答' });
        }
        if (f.cueNeed2 === '') {
          issues.push({ item: item.no, text: name + '：请选择是否需要第 2 层提示（需要 / 不需要）' });
        } else if (f.cueNeed2 === 'yes') {
          var c1 = (f.cues || [])[1];
          if (!c1 || !String(c1.text || '').trim() || !String(c1.answer || '').trim()) {
            issues.push({ item: item.no, text: name + '：第 2 层提示缺少提示词或该次实际作答' });
          }
        }
      }
      if (f.recognitionNeed === 'yes' && !f.recognitionUnable && !f.recognition) {
        issues.push({ item: item.no, text: name + '：选择辨认尚未选择' });
      }
      if (!HAS_SCORE || f.judgementUnable) return;
      stagesOf(f).forEach(function (st) {
        if (!f.judgement[st.key]) issues.push({ item: item.no, text: name + '：' + st.label + ' 尚未人工判定' });
      });
    });
    if (HAS_SCORE && !state.totalUnable) {
      var t = String(state.totalScore == null ? '' : state.totalScore).trim();
      if (t === '') issues.push({ item: ITEMS[0].no, text: 'BNT 人工总分未填（或标记无法完成）' });
      else if (!/^\d+$/.test(t) || Number(t) > 1000) {
        issues.push({ item: ITEMS[0].no, text: 'BNT 人工总分须为 0–1000 的整数' });
      }
    }
    return issues;
  }

  // ---------- 统计 ----------
  function progressStats() {
    var stats = { initialDone: 0, cueRecords: 0, recognitionDone: 0, judged: 0, hidden: 0 };
    ITEMS.forEach(function (item) {
      var f = state.fields[item.no];
      if (String(f.initial || '').trim() || f.initialUnable) stats.initialDone += 1;
      if (f.cueNeed === 'yes') stats.cueRecords += cueRecordsOf(f).length;
      else if (cueHasContent(f)) stats.hidden += 1;
      if (f.recognitionNeed === 'yes' && (f.recognition || f.recognitionUnable)) stats.recognitionDone += 1;
      else if (f.recognitionNeed !== 'yes' && (f.recognition || f.recognitionUnable)) stats.hidden += 1;
      if (HAS_SCORE && !f.judgementUnable) {
        stagesOf(f).forEach(function (st) { if (f.judgement[st.key]) stats.judged += 1; });
      }
    });
    return stats;
  }
  function judgeCountText() {
    if (!HAS_SCORE) return '';
    var ok = 0, bad = 0, total = 0;
    ITEMS.forEach(function (item) {
      var f = state.fields[item.no];
      if (f.judgementUnable) return;
      stagesOf(f).forEach(function (st) {
        var r = f.judgement[st.key];
        if (r === '正确') ok += 1;
        else if (r === '错误') bad += 1;
        if (r) total += 1;
      });
    });
    return '已判定 ' + total + ' 处 · √ ' + ok + ' / X ' + bad;
  }
  function sectionDoneCount(sec) {
    return sec.items.filter(function (item) {
      var f = state.fields[item.no];
      return String(f.initial || '').trim() || f.initialUnable;
    }).length;
  }
  function progressText(stats) {
    return '已记录首次命名 ' + stats.initialDone + ' / ' + ITEMS.length +
      ' · 提示记录 ' + stats.cueRecords + ' 条' +
      ' · 已施测辨认 ' + stats.recognitionDone + ' 题' +
      (HAS_SCORE ? ' · 已判定 ' + stats.judged + ' 处' : '') +
      (stats.hidden ? ' · 隐藏旧值 ' + stats.hidden + ' 个' : '');
  }

  // ---------- 渲染：外壳（与 MMSE 原型同格式） ----------
  function statusBadgeHtml() {
    var entry = STATUS_BADGES[state.status] || ['', state.status || '草稿'];
    return '<span class="status ' + entry[0] + '">' + escapeHtml(entry[1]) + '</span>';
  }
  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }
  function topbarHtml() {
    var acc = currentAccount();
    var nav, brandText, accountName, accountRole, logoutText;
    if (PATIENT_FINAL) {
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
      '<div class="account">' + (PATIENT_FINAL ? '<span class="account-avatar" aria-hidden="true">甲</span>' : '') +
      '<div><span class="account-name">' + escapeHtml(accountName) + '</span>' +
      '<span class="account-role">' + escapeHtml(accountRole) + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + logoutText + '</a></div>';
  }
  function renderTopbar() {
    var el = document.getElementById('topbar');
    if (el) el.innerHTML = topbarHtml();
  }
  function demoSummary(acc) {
    if (acc.key === 'zhang') {
      return '有效操作 READ / ASSESS / SUBMIT：评分端可记录受试者原始回答、按阶段人工判定与 BNT 人工总分；可暂存草稿并提交待复核。';
    }
    if (acc.key === 'staff_mmse') {
      return '有效操作 READ（BNT 字段 requiresAssess；该账号缺少 ASSESS，editableFieldIds 为空）：BNT 全部字段只读；绕过前端写入返回 403 FORBIDDEN。';
    }
    return '未获 rec-bnt-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
  }
  function demoBarHtml(acc) {
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + DEMO_OPTIONS.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row">' +
      '<button type="button" class="link" data-action="fill-sample">填入虚构示例</button>' +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button>' +
      '</div></div>' +
      '<p class="hint">' + escapeHtml(demoSummary(acc)) + '</p></section>';
  }
  function profileHtml(acc) {
    var filler = API ? (acc.label || '当前账号') : (PATIENT_FINAL ? '患者自填（患者 · 示例一院）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API && API.patientId ? API.patientId : '示例患者甲 · P-001';
    var dateLabel = API && API.assessedAt ? API.assessedAt : '2026-12-29';
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(patientLabel) + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(dateLabel) + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(RECORD_ID) + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>BNT v1 · 规则版本 ad-course-bnt-v1</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + escapeHtml(state.revision) + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + escapeHtml(filler) + '</dd></div>' +
      '</dl></section>';
  }
  function feedbackHtml() {
    if (!state.feedback) return '';
    var f = state.feedback;
    var cls = f.type === 'info' ? '' : (f.type === 'ok' ? ' ok' : (f.type === 'error' ? ' error' : ''));
    var html = '<p class="notice' + cls + ' mmse-feedback" role="status">' +
      (f.title ? '<strong>' + escapeHtml(f.title) + '</strong>：' : '') + escapeHtml(f.text || '');
    if (f.issues && f.issues.length) {
      html += '<ul>' + f.issues.slice(0, 10).map(function (it) {
        return '<li><a href="#item-' + pad2(it.item) + '">' + escapeHtml(it.text) + '</a></li>';
      }).join('') + (f.issues.length > 10 ? '<li>… 共 ' + f.issues.length + ' 项</li>' : '') + '</ul>';
    }
    return html + '</p>';
  }
  function returnedBannerHtml() {
    var editing = state.editing || API;
    return '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title">' +
      '<div class="row between"><div><h2 id="returned-title">已退回</h2>' +
      '<p class="hint">' + (editing
        ? '按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。'
        : '请核对退回原因后点击「继续修改」。') + '</p></div>' +
      (editing ? '' : '<button type="button" class="button primary" data-action="continue-edit">继续修改</button>') +
      '</div>' +
      '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') +
      (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p>' +
      '</section>';
  }
  function sectionInstruction(sec) {
    if (PATIENT_FINAL) {
      return sec.id === 'section-1'
        ? '请依次看每张命名题卡，说出图上的物品名称。由施测者协助记录您的回答；提示与选择辨认按实际施测阶段展开。'
        : '继续完成第 33–60 题的命名题卡。';
    }
    return '评分端从患者端读取首次命名、提示后作答与选择辨认（只读）；评定者仅做按阶段人工判定（√ 答对 / X 答错）并录入 BNT 人工总分（需 ASSESS）。';
  }

  // ---------- 渲染：题目 ----------
  function itemHtml(item) {
    var f = state.fields[item.no];
    var no = item.no;
    var p = pad2(no);
    var initialEd = fieldEditable(item.fields.initial);
    var cueEd = fieldEditable(item.fields.cue);
    var recEd = fieldEditable(item.fields.recognition);
    // 显示条件控制项（是否实际给予提示 / 是否实际施测选择辨认）：患者端可改，评分端只读
    var cueCtrlEd = fieldEditable(controlIdFor(item.fields.cue, item.fields.cueNeeded));
    var recCtrlEd = fieldEditable(controlIdFor(item.fields.recognition, item.fields.recognitionNeeded));
    var judgeEd = fieldEditable(item.fields.judgement);
    var card = item.card || {};
    var warnCard = card.status && card.status.indexOf('已目视核对') !== 0;
    var noText = displayNo(item);

    var html = '<div class="question mmse-item" id="item-' + p + '">';
    // 患者端不显示目标名称（否则等于给答案）；评分端供评定者核对题号与命名图名称
    html += '<div class="mmse-item-head"><h3><span class="question-index">' + escapeHtml(noText) + '</span>' +
      (PATIENT_FINAL ? '命名图卡' : escapeHtml(item.name)) + '</h3>' +
      '<div class="row">' +
      (PATIENT_FINAL ? '' : '<span class="status">' + escapeHtml(card.id || '') + ' · ' + escapeHtml(card.source || 'SRC-02') + ' 第 ' + escapeHtml(card.page) + ' 页</span>' +
        (warnCard ? '<span class="status returned">题图待 QA 复核</span>' : '')) +
      '</div></div>';

    // 命名图卡：由 SRC-02（2.量表模板.pdf）第 1–30 页裁出，去外侧页码后按 bnt.card_NN 命名
    html += '<div class="mmse-textcard bnt-card-frame"' + (PATIENT_FINAL ? ' data-card="' + escapeHtml(card.id || '') + '"' : '') + '>' +
      '<img class="bnt-card-img" src="assets/cards/' + escapeHtml(card.id || '') + '.jpg" ' +
      'alt="' + escapeHtml(PATIENT_FINAL ? '命名图卡' : ('命名图卡：' + item.name)) + '" ' +
      'data-card="' + escapeHtml(card.id || '') + '" loading="lazy">' +
      (PATIENT_FINAL ? '' : '<span class="hint">' + escapeHtml(card.id || '') + ' · 来源 ' + escapeHtml(card.source || 'SRC-02') + ' 第 ' + escapeHtml(card.page) + ' 页 · 命名图·' + escapeHtml(item.name) +
        (warnCard ? ' · 核对状态：' + escapeHtml(card.status) + '；' + escapeHtml(card.note || '') : '') + '</span>') +
      '</div>';

    // 1 首次命名（TEXT）
    var initialVoice = PATIENT_FINAL ? voiceState(f, 'initial') : null;
    html += '<span class="mmse-answer-kind">首次命名 · ' + escapeHtml(item.fields.initial) + (HAS_SCORE ? ' · 患者端只读' : '') + '</span>' +
      '<div class="mmse-answer-line" id="answer-' + p + '">' +
      '<input type="text" data-role="initial" data-item="' + no + '" value="' + escapeHtml(f.initial || '') + '" placeholder="记录受试者首次说出的名称（原话，保留错误原话）"' + ((!initialEd || f.initialUnable) ? ' disabled' : '') + '>' +
      '<label class="mmse-unable"><input type="checkbox" data-role="initial-unable" data-item="' + no + '"' + (f.initialUnable ? ' checked' : '') + (initialEd ? '' : ' disabled') + '> 无法完成</label>' +
      (PATIENT_FINAL ? voiceBtnHtml(no, 'initial', initialVoice, !initialEd || f.initialUnable) : '') +
      '</div>' +
      (PATIENT_FINAL ? wechatVoiceHtml(no, 'initial', initialVoice) : '') +
      '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>';

    // 2 提示和提示后作答（RECORDS）：两层逐层推进 —— 先选「是否需要提示 1」，需要则显示第 1 层原表提示词；
    //   之后显示「是否需要提示 2」，需要则显示第 2 层 AI 深入提示词
    var cueNeed = f.cueNeed === 'yes' ? 'yes' : (f.cueNeed === 'no' ? 'no' : '');
    var cueNeed2 = f.cueNeed2 === 'yes' ? 'yes' : (f.cueNeed2 === 'no' ? 'no' : '');
    var staleCue = cueNeed !== 'yes' && cueHasContent(f);
    var staleCue2 = cueNeed === 'yes' && !f.cueUnable && cueNeed2 !== 'yes' && cueTier2HasAnswer(f);
    var cueNeedName = 'cue-need-' + p;
    var cueNeed2Name = 'cue-need2-' + p;
    var c0 = (f.cues || [])[0] || { type: '语义', text: item.hint || '', answer: '' };
    var c1 = (f.cues || [])[1] || { type: '语义', text: item.hint2 || '', answer: '' };
    html += '<div class="mmse-retries">' +
      '<div class="mmse-answer-line">' +
      '<span class="mmse-answer-kind" style="margin:0">提示和提示后作答 · ' + escapeHtml(item.fields.cue) + (HAS_SCORE ? ' · 患者端只读' : '') + '</span>' +
      (cueNeed === 'yes' ? '<label class="mmse-unable"><input type="checkbox" data-role="cue-unable" data-item="' + no + '"' + (f.cueUnable ? ' checked' : '') + (cueEd ? '' : ' disabled') + '> 无法完成</label>' : '') +
      '</div>' +
      // 第 1 层：是否需要提示 1
      '<div class="mmse-answer-line bnt-cue-tier-line">' +
      '<span class="mmse-score-label">是否需要提示 1（原表提示词）</span>' +
      '<div class="mmse-segmented" role="radiogroup" aria-label="' + escapeHtml(noText + ' 是否需要提示 1') + '">' +
      '<label class="mmse-seg"><input type="radio" name="' + cueNeedName + '" data-role="cue-need" data-item="' + no + '" value="yes"' + (cueNeed === 'yes' ? ' checked' : '') + (cueCtrlEd ? '' : ' disabled') + '>需要</label>' +
      '<label class="mmse-seg"><input type="radio" name="' + cueNeedName + '" data-role="cue-need" data-item="' + no + '" value="no"' + (cueNeed === 'no' ? ' checked' : '') + (cueCtrlEd ? '' : ' disabled') + '>不需要</label>' +
      '</div></div>';
    if (cueNeed === '') {
      html += '<p class="hint">请选择是否需要提示 1（需要 / 不需要）；选择「需要」后显示第 1 层原表提示词与作答。</p>';
    } else if (cueNeed === 'no') {
      html += '<p class="hint">不需要提示：未施测提示与提示后作答。</p>';
      if (staleCue) {
        html += '<p class="notice">已选择「不需要」：旧值仅留痕，不参与有效数据、统计和计分（回读为 NOT_APPLICABLE）；改选「需要」后恢复为可编辑。</p>';
      }
    } else if (f.cueUnable) {
      html += '<p class="hint">已标记无法完成：cue_attempts 按 UNABLE_TO_COMPLETE / null 保存。</p>';
    } else {
      // 第 1 层信息：原表提示词 + 该次实际作答
      html += '<div class="bnt-cue-tier">' +
        '<p class="mmse-stimulus">第 1 层 · 原表提示词：<span class="bnt-cue-word">' + escapeHtml(c0.text || item.hint || '') + '</span></p>' +
        '<div class="mmse-answer-line">' +
        '<input type="text" class="bnt-cue-answer" data-role="cue-answer" data-item="' + no + '" data-cue="0" value="' + escapeHtml(c0.answer || '') + '" placeholder="第 1 层提示后的实际作答原话"' + (cueEd ? '' : ' disabled') + '>' +
        voiceBtnHtml(no, 'cue:0', voiceState(f, 'cue:0'), !cueEd) +
        '</div>' +
        wechatVoiceHtml(no, 'cue:0', voiceState(f, 'cue:0')) +
        '</div>';
      // 第 2 层：是否需要提示 2（仅在第 1 层选「需要」后显示）
      html += '<div class="mmse-answer-line bnt-cue-tier-line">' +
        '<span class="mmse-score-label">是否需要提示 2（深入提示词）</span>' +
        '<div class="mmse-segmented" role="radiogroup" aria-label="' + escapeHtml(noText + ' 是否需要提示 2') + '">' +
        '<label class="mmse-seg"><input type="radio" name="' + cueNeed2Name + '" data-role="cue-need2" data-item="' + no + '" value="yes"' + (cueNeed2 === 'yes' ? ' checked' : '') + (cueEd ? '' : ' disabled') + '>需要</label>' +
        '<label class="mmse-seg"><input type="radio" name="' + cueNeed2Name + '" data-role="cue-need2" data-item="' + no + '" value="no"' + (cueNeed2 === 'no' ? ' checked' : '') + (cueEd ? '' : ' disabled') + '>不需要</label>' +
        '</div></div>';
      if (cueNeed2 === '') {
        html += '<p class="hint">请选择是否需要提示 2（需要 / 不需要）；选择「需要」后显示第 2 层深入提示词与作答。</p>';
      } else if (cueNeed2 === 'no') {
        html += '<p class="hint">不需要第 2 层提示：第 2 层未施测。</p>';
        if (staleCue2) {
          html += '<p class="notice">第 2 层提示已关闭：旧值仅留痕，不参与有效数据（回读为 NOT_APPLICABLE）；改选「需要」后恢复为可编辑。</p>';
        }
      } else {
        // 第 2 层信息：深入提示词 + 该次实际作答
        html += '<div class="bnt-cue-tier">' +
          '<p class="mmse-stimulus">第 2 层 · 深入提示词：<span class="bnt-cue-word">' + escapeHtml(c1.text || item.hint2 || '') + '</span></p>' +
          '<div class="mmse-answer-line">' +
          '<input type="text" class="bnt-cue-answer" data-role="cue-answer" data-item="' + no + '" data-cue="1" value="' + escapeHtml(c1.answer || '') + '" placeholder="第 2 层提示后的实际作答原话"' + (cueEd ? '' : ' disabled') + '>' +
          voiceBtnHtml(no, 'cue:1', voiceState(f, 'cue:1'), !cueEd) +
          '</div>' +
          wechatVoiceHtml(no, 'cue:1', voiceState(f, 'cue:1')) +
          '</div>';
      }
      if (HAS_SCORE) html += '<p class="hint">提示词与作答由患者端填写，评分端只读。</p>';
    }
    html += '</div>';

    // 3 选择辨认（CHOICE）：先做「是否需要选择辨认」选择，再按具体内容做选择辨认
    var recNeed = f.recognitionNeed === 'yes' ? 'yes' : (f.recognitionNeed === 'no' ? 'no' : '');
    var staleRec = recNeed !== 'yes' && (f.recognition || f.recognitionUnable);
    var recNeedName = 'recognition-need-' + p;
    html += '<div class="mmse-retries">' +
      '<div class="mmse-answer-line">' +
      '<span class="mmse-answer-kind" style="margin:0">选择辨认 · ' + escapeHtml(item.fields.recognition) + (HAS_SCORE ? ' · 患者端只读' : '') + '</span>' +
      '<span class="mmse-score-label">是否需要选择辨认</span>' +
      '<div class="mmse-segmented" role="radiogroup" aria-label="' + escapeHtml(noText + ' 是否需要选择辨认') + '">' +
      '<label class="mmse-seg"><input type="radio" name="' + recNeedName + '" data-role="recognition-need" data-item="' + no + '" value="yes"' + (recNeed === 'yes' ? ' checked' : '') + (recCtrlEd ? '' : ' disabled') + '>需要</label>' +
      '<label class="mmse-seg"><input type="radio" name="' + recNeedName + '" data-role="recognition-need" data-item="' + no + '" value="no"' + (recNeed === 'no' ? ' checked' : '') + (recCtrlEd ? '' : ' disabled') + '>不需要</label>' +
      '</div>' +
      (recNeed === 'yes' ? '<label class="mmse-unable"><input type="checkbox" data-role="recognition-unable" data-item="' + no + '"' + (f.recognitionUnable ? ' checked' : '') + (recEd ? '' : ' disabled') + '> 无法完成</label>' : '') +
      '</div>';
    if (recNeed === '') {
      html += '<p class="hint">请选择是否需要选择辨认（需要 / 不需要）；选择「需要」后按具体内容选择（条件「实际施测选择辨认时」· T-028 when 配置预演）。</p>';
    } else if (recNeed === 'no') {
      html += '<p class="hint">不需要选择辨认：未施测三选一辨认；选择辨认结果独立于首次与提示后命名。</p>';
      if (staleRec) {
        html += '<p class="notice">已选择「不需要」：旧值仅留痕，不参与有效数据（回读为 NOT_APPLICABLE）；改选「需要」后恢复为可编辑。</p>';
      }
    } else {
      html += '<p class="hint">按左至右原顺序显示三项；保留所选文字；原符号只用于溯源。选择辨认结果独立于首次与提示后命名（条件「实际施测选择辨认时」）。</p>';
      html += '<div class="options">' + item.recognition.map(function (opt) {
        var dis = !(recEd && !f.recognitionUnable);
        return '<label class="option"><input type="radio" name="recognition-' + no + '" data-role="recognition" data-item="' + no + '" value="' + escapeHtml(opt.label) + '"' +
          (f.recognition === opt.label ? ' checked' : '') + (dis ? ' disabled' : '') + '>' +
          escapeHtml(opt.label) + ' <span class="bnt-inline-option-hint">原标 ' + escapeHtml(opt.mark) + '</span></label>';
      }).join('') + '</div>';
      if (HAS_SCORE) html += '<p class="hint">选择辨认答案由患者端记录，评分端只读。</p>';
    }
    html += '</div>';

    // 4 按阶段人工判定（仅评分端）：沿用 MMSE 分段评分控件样式
    if (HAS_SCORE) {
      var stages = stagesOf(f);
      html += '<div class="mmse-review-score">';
      if (f.judgementUnable) {
        html += '<div class="mmse-inline-score"><span class="mmse-score-label">人工判定</span>' +
          '<span class="status returned">本项判定无法完成（UNABLE_TO_COMPLETE / null）</span></div>';
      } else {
        stages.forEach(function (st) {
          var cur = f.judgement[st.key] || '';
          var radioName = 'judge-' + no + '-' + st.key.replace(':', '-');
          html += '<div class="mmse-inline-score" style="margin-top:6px" role="group" aria-label="' + escapeHtml(noText + ' ' + st.label + ' 人工判定') + '">' +
            '<span class="mmse-score-label">人工判定 · ' + escapeHtml(st.label) + (st.hint ? '（' + escapeHtml(st.hint) + '）' : '') + '</span>' +
            '<div class="mmse-segmented">' +
            '<label class="mmse-seg"><input type="radio" name="' + radioName + '" data-role="judge" data-item="' + no + '" data-stage="' + st.key + '" value=""' + (cur === '' ? ' checked' : '') + (judgeEd ? '' : ' disabled') + '>未判定</label>' +
            '<label class="mmse-seg"><input type="radio" name="' + radioName + '" data-role="judge" data-item="' + no + '" data-stage="' + st.key + '" value="正确"' + (cur === '正确' ? ' checked' : '') + (judgeEd ? '' : ' disabled') + '>√ 答对 1</label>' +
            '<label class="mmse-seg"><input type="radio" name="' + radioName + '" data-role="judge" data-item="' + no + '" data-stage="' + st.key + '" value="错误"' + (cur === '错误' ? ' checked' : '') + (judgeEd ? '' : ' disabled') + '>X 答错 0</label>' +
            '</div></div>';
        });
      }
      html += '<div class="mmse-answer-line" style="margin-top:6px">' +
        '<label class="mmse-unable"><input type="checkbox" data-role="judgement-unable" data-item="' + no + '"' + (f.judgementUnable ? ' checked' : '') + (judgeEd ? '' : ' disabled') + '> 本项判定无法完成</label>' +
        '<span class="hint">字段 ' + escapeHtml(item.fields.judgement) + ' · 按实际施测阶段逐笔人工标记，不补记未施测阶段；判定写入 changes（非 SCORE 型字段）。</span>' +
        '</div></div>';
    }

    html += '</div>';
    return html;
  }

  function sectionHtml(sec) {
    var editable = canWrite();
    return '<section class="panel stack mmse-section" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
      '<div class="section-title"><h2 id="' + sec.id + '-title">' + sec.title + '</h2>' +
      '<span>' + sec.range + '</span></div>' +
      '<div class="mmse-instruction"><p>' + escapeHtml(sectionInstruction(sec)) + '</p></div>' +
      '<div>' + sec.items.map(itemHtml).join('') + '</div>' +
      '<div class="row mmse-section-actions">' +
      '<button type="button" class="button" data-action="save-section" data-section="' + sec.id + '"' + (editable ? '' : ' disabled') + '>保存并继续</button>' +
      '</div></section>';
  }

  function totalSectionHtml() {
    var ed = fieldEditable(TOTAL_FIELD.fieldId);
    var err = totalError();
    return '<section class="panel stack mmse-section" id="bnt-total-section" aria-labelledby="bnt-total-title">' +
      '<div class="section-title"><h2 id="bnt-total-title">三、BNT 人工总分</h2><span>bnt.total_score · 需 ASSESS</span></div>' +
      '<span class="mmse-answer-kind">BNT 人工总分（人工录入，不自动求和）</span>' +
      '<div class="mmse-answer-line">' +
      '<input type="number" min="0" max="1000" step="1" data-role="total" value="' + escapeHtml(state.totalScore || '') + '" placeholder="0–1000 整数" aria-label="BNT 人工总分"' + ((!ed || state.totalUnable) ? ' disabled' : '') + '>' +
      '<label class="mmse-unable"><input type="checkbox" data-role="total-unable"' + (state.totalUnable ? ' checked' : '') + (ed ? '' : ' disabled') + '> 无法完成</label>' +
      '</div>' +
      (err ? '<p class="field-error" role="alert">bnt.total_score：' + escapeHtml(err) + '</p>' : '') +
      '<p class="hint">保留医疗评定者实录总分；有效范围与纳入阶段随口径确认（D06–D09），不自动求和。' +
      '参考统计（不代表总分）：<span id="judge-count">' + escapeHtml(judgeCountText()) + '</span></p>' +
      '</section>';
  }

  function finalSubmitHtml(acc) {
    if (!HAS_SCORE) return '';
    if (canSubmitNow(acc)) {
      var label = state.status === 'RETURNED' ? '重新提交' : '提交复核';
      return '<section class="panel mmse-final-submit" id="mmse-final-submit">' +
        '<div class="row between"><div><h2>量表总提交</h2>' +
        '<p class="hint">' + (state.status === 'RETURNED'
          ? '记录已退回：修改后点击「重新提交」，进入待复核并生成新的提交版本。'
          : '全部填写完成后点击「提交复核」；提交前原型会检查缺项（正式以服务端校验为准）。') + '</p></div>' +
        '<button type="button" class="button primary mmse-final-submit-btn" data-action="submit">' + label + '</button></div>' +
        '</section>';
    }
    var hint;
    if (state.status === 'PENDING_REVIEW') hint = '已提交待复核，如需修改请由复核页退回。';
    else if (state.status === 'APPROVED') hint = '记录已通过复核，只读。';
    else if (state.status === 'RETURNED') hint = '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。';
    else if (API) hint = '当前账号 effectiveActions 不含 SUBMIT，不能提交。';
    else hint = '当前账号无 ASSESS / SUBMIT 权限，不能提交。';
    return '<section class="panel mmse-final-submit is-done" id="mmse-final-submit">' +
      '<div class="row between"><div><h2>量表总提交</h2><p class="hint">' + escapeHtml(hint) + '</p></div>' +
      statusBadgeHtml() + '</div></section>';
  }

  function formActionsHtml(acc) {
    var editable = canWrite();
    var saveLabel = state.status === 'RETURNED' ? '保存' : (PATIENT_FINAL ? '暂存' : '暂存草稿');
    var buttons = [];
    if (editable) buttons.push('<button type="button" class="button" data-action="save">' + saveLabel + '</button>');
    if (!HAS_SCORE && canSubmitNow(acc)) {
      buttons.push('<button type="button" class="button primary" data-action="submit">' + (state.status === 'RETURNED' ? '重新提交' : '提交复核') + '</button>');
    }
    if (editable && state.status === 'DRAFT' && !API) {
      buttons.push('<button type="button" class="button" data-action="reset-demo">' + (PATIENT_FINAL ? '清空重填' : '重置表单') + '</button>');
    }
    var hintText;
    if (state.status === 'PENDING_REVIEW') hintText = '当前记录为待复核状态：只读展示已提交内容，复核由获 REVIEW 的医生在复核页处理。';
    else if (state.status === 'APPROVED') hintText = '记录已通过复核，当前为只读状态，不能修改或重新提交。';
    else if (state.status === 'RETURNED' && !state.editing && !API) hintText = '记录已退回：请核对退回原因后点击「继续修改」。';
    else if (state.status === 'RETURNED') hintText = '记录已退回：按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后进入「待复核」并生成新的提交版本。';
    else if (!currentAccount().canWrite) hintText = '当前账号缺少 ASSESS：BNT 字段 requiresAssess，editableFieldIds 为空、effectiveActions 仅为 READ，全部字段只读；提交需 SUBMIT 权限。';
    else if (HAS_SCORE) hintText = '评分端（医生）：首次命名、提示后作答与选择辨认从患者端读取（只读）；评定者仅填写按阶段人工判定与 BNT 人工总分。每节可「保存并继续」暂存评分进度；整份判定完成后点击量表底部的「提交复核」。';
    else hintText = '患者端：仅记录受试者原始回答（首次命名 / 提示后作答 / 选择辨认），不含人工判定与总分。每节「保存并继续」可暂存进度；正式提交由评分端医务人员完成。';
    return '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status">' +
      (state.savedAt ? '上次保存：' + escapeHtml(state.savedAt) : '') + '</p>' +
      '<div class="row">' + buttons.join('') + '</div></div>' +
      (PATIENT_FINAL ? '' : '<p class="hint">' + escapeHtml(hintText) + '</p>') +
      '</section>';
  }

  function formHtml(acc) {
    return '<form id="bnt-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      (HAS_SCORE ? '<p class="notice mmse-feedback" id="patient-readonly-note">评分端说明：首次命名、提示后作答、选择辨认由患者端填写并从患者端读取，评分端只读；医生仅填写按阶段人工判定与 BNT 人工总分。</p>' : '') +
      SECTIONS.map(sectionHtml).join('') +
      (HAS_SCORE ? totalSectionHtml() : '') +
      finalSubmitHtml(acc) +
      formActionsHtml(acc) +
      '</form>';
  }

  // ---------- 渲染：侧栏（与 MMSE 同一结构：进度 + 总分卡 + 章节链接 + 接口预览 + 提交历史） ----------
  function payloadText() {
    var p = buildPayload();
    var writable = canWrite();
    var text = JSON.stringify({ expectedRevision: state.revision, changes: writable ? p.changes : [] }, null, 2);
    if (p.hidden && p.hidden.length) {
      text += '\n\n// 已隐藏旧值（不提交；回读 NOT_APPLICABLE）：' + p.hidden.length + ' 个字段，如 ' + p.hidden[0];
    }
    if (p.errors && p.errors.length) {
      text += '\n// 422 ' + p.errors[0].fieldId + '：' + p.errors[0].message;
    }
    if (!writable) text += '\n// 当前账号不可写：保存将返回 403 FORBIDDEN';
    text += '\n\n// POST /api/scale-records/' + RECORD_ID + '/submissions\n// ' + JSON.stringify({ expectedRevision: state.revision });
    text += '\n// 原答、施测记录、人工判定与总分按当前 BNT v1 配置均为非 SCORE 型字段，统一走 changes；若配置改为 RATING/SCORE 再迁 scoreChanges';
    return text;
  }
  function historyAnswersHtml(entry) {
    var fields = normalizeFields(entry.fields || state.fields);
    var parts = [];
    ITEMS.forEach(function (item) {
      var f = fields[item.no];
      var text = String(f.initial || '').trim() || (f.initialUnable ? '无法完成' : '未填');
      var j = '';
      if (HAS_SCORE) {
        if (f.judgementUnable) j = '（判定无法完成）';
        else j = '（' + stagesOf(f).map(function (st) {
          var r = f.judgement[st.key];
          return r === '正确' ? '√' : (r === '错误' ? 'X' : '—');
        }).join(' ') + '）';
      }
      parts.push(displayNo(item) + ' ' + item.name + '：' + escapeHtml(text) + j);
    });
    return '<details class="mmse-history-details"><summary>查看该版本答卷</summary>' +
      '<p class="hint mmse-history-answers">' + parts.join('；') + '</p></details>';
  }
  function historyInlineHtml() {
    if (!state.history || !state.history.length) return '';
    var rows = state.history.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td>' + statusBadgeFor(h.status) + '</td>' +
        '<td>' + escapeHtml((h.review && h.review.reason) || h.reason || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td></tr>';
    }).join('');
    var details = state.history.map(function (h) {
      if (!h.fields) return '';
      return '<div class="mmse-history-entry"><strong>' + escapeHtml(h.submissionId || '—') + ' · ' + statusBadgeFor(h.status) + '</strong>' +
        ((h.review && h.review.reason) ? ' · 退回原因：' + escapeHtml(h.review.reason) : '') +
        historyAnswersHtml(h) + '</div>';
    }).join('');
    return '<div class="mmse-history-inline"><h3>提交历史与退回原因</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本。</p>' + details + '</div>';
  }
  function statusBadgeFor(status) {
    var entry = STATUS_BADGES[status] || ['', status || '—'];
    return '<span class="status ' + entry[0] + '">' + escapeHtml(entry[1]) + '</span>';
  }
  function asideHtml() {
    var stats = progressStats();
    var percent = Math.round(stats.initialDone * 100 / ITEMS.length);
    var portion = (stats.initialDone / ITEMS.length).toFixed(3);
    var totalCard = HAS_SCORE
      ? '<div class="mmse-total-card"><h3>BNT 人工总分</h3><p class="metric" style="font-size:28px">' +
        (state.totalUnable ? '无法完成' : (String(state.totalScore || '').trim() !== '' ? escapeHtml(state.totalScore) : '—')) + '</p>' +
        '<p class="hint">人工录入，不自动求和；有效范围与纳入阶段待口径确认（D06–D09）。' +
        '参考：' + escapeHtml(judgeCountText()) + '</p></div>'
      : '<div class="mmse-total-card"><h3>预估总分</h3><p class="metric" style="font-size:28px">—</p>' +
        '<p class="hint">患者端不显示人工判定与总分，不生成总分。</p></div>';
    var links = SECTIONS.map(function (sec) {
      return '<a href="#' + sec.id + '">' + escapeHtml(sec.navLabel) +
        ' <span class="code">' + sectionDoneCount(sec) + ' / ' + sec.items.length + '</span></a>';
    }).join('');
    var jumpLabel = HAS_SCORE ? '跳到下一道未评题' : '跳到下一道未填题';
    return '<aside class="panel aside stack" id="bnt-aside" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">' + percent + '%</p>' +
      '<p id="score-count" class="hint">' + escapeHtml(progressText(stats)) + '</p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + ITEMS.length + '" aria-valuenow="' + stats.initialDone + '" aria-label="BNT 填写进度" style="--portion:' + portion + '">' +
      '<span class="progress-fill"></span></div>' +
      totalCard +
      '<nav class="section-links" aria-label="表单章节">' + links +
      '<button type="button" class="link" data-action="next-todo">' + jumpLabel + '</button></nav>' +
      '<details class="mmse-preview"><summary>接口数据预览（示意）</summary><pre id="payload-preview">' + escapeHtml(payloadText()) + '</pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
      historyInlineHtml() +
      '</aside>';
  }

  function render() {
    if (API && (api.loading || api.error)) {
      if (api.loading) {
        renderTopbar();
        app.innerHTML = '<p class="muted" role="status">正在读取 BNT 记录…</p>';
        return;
      }
    }
    renderTopbar();
    var acc = currentAccount();
    var backHref = API
      ? (PATIENT_FINAL ? '/patients' : '/scales')
      : (PATIENT_FINAL ? PATIENT_PORTAL_URL : WORKBENCH_URL);
    var backLabel = PATIENT_FINAL ? '返回我的评估' : '返回医生工作台';
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>' + backLabel + '</a>' +
      (!PATIENT_FINAL && !API ? demoBarHtml(acc) : '');
    if (API && api.error && !api.notFound) {
      app.innerHTML = html + '<section class="panel stack" role="alert"><h2>无法打开 BNT 记录</h2>' +
        '<p class="error">' + escapeHtml(api.error) + '</p>' +
        '<p class="hint"><a href="/patients">返回患者档案</a></p></section>';
      return;
    }
    if ((API && api.notFound) || !acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 ' + escapeHtml(RECORD_ID) + ' 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/' + escapeHtml(RECORD_ID) + ' 与 PATCH /api/scale-records/' + escapeHtml(RECORD_ID) + '/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('波士顿命名测验（BNT）', '', statusBadgeHtml());
    html += feedbackHtml();
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += profileHtml(acc);
    if (state.status === 'RETURNED') html += returnedBannerHtml();
    if (state.status === 'APPROVED') {
      html += '<p class="notice ok" id="approved-notice">记录已通过复核，当前为只读状态，不能修改或重新提交。</p>';
    }
    html += '<div class="workspace">' + formHtml(acc) + asideHtml() + '</div>';
    app.innerHTML = html;
    if (PATIENT_FINAL && !API) writePatientAnswers(state.fields);
  }
  function updateLive() {
    var aside = document.getElementById('bnt-aside');
    if (aside) aside.outerHTML = asideHtml();
    var judgeCount = document.getElementById('judge-count');
    if (judgeCount) judgeCount.textContent = judgeCountText();
    if (PATIENT_FINAL && !API) writePatientAnswers(state.fields);
  }

  // ---------- 本地动作 ----------
  function saveLocal() {
    var p = buildPayload();
    state.revision += 1;
    state.dirty = false;
    state.savedAt = nowText();
    addAudit('保存草稿', '修订 ' + state.revision + '，' + p.changes.length + ' 个字段');
    persistLocal();
    if (state.status === 'RETURNED') {
      writeShared({
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: clone(state.fields), totalScore: state.totalScore, totalUnable: state.totalUnable,
        history: clone(state.history), audit: clone(state.audit),
        returnReason: state.returnReason, returnReviewer: state.returnReviewer
      });
    }
    state.lastResponse = 'HTTP/1.1 200 OK\n' + JSON.stringify({
      recordId: RECORD_ID, status: state.status, revision: state.revision
    }, null, 2);
    state.feedback = {
      type: 'ok',
      text: '草稿已保存（本地演示，修订号 ' + state.revision + '，' + p.changes.length + ' 个字段；刷新后从 localStorage 回读）。'
    };
    render();
  }
  function submitLocal() {
    var acc = currentAccount();
    state.revision += 1;
    state.savedAt = nowText();
    var seq = state.history.length + 1;
    var submissionId = 'sub-' + pad2(seq);
    state.status = 'PENDING_REVIEW';
    state.submissionId = submissionId;
    state.dirty = false;
    state.editing = false;
    state.returnReason = '';
    state.returnReviewer = '';
    state.history.push({
      submissionId: submissionId, at: state.savedAt, by: acc.label, revision: state.revision,
      status: 'PENDING_REVIEW', fields: clone(state.fields),
      totalScore: state.totalScore, totalUnable: state.totalUnable
    });
    addAudit('提交复核', submissionId + '（修订 ' + state.revision + '）');
    writeShared({
      status: 'PENDING_REVIEW', revision: state.revision, submissionId: submissionId,
      fields: clone(state.fields), totalScore: state.totalScore, totalUnable: state.totalUnable,
      history: clone(state.history), audit: clone(state.audit),
      returnReason: '', returnReviewer: '', reviewedAt: ''
    });
    persistLocal();
    state.lastResponse = 'HTTP/1.1 201 Created\n' + JSON.stringify({
      recordId: RECORD_ID, submissionId: submissionId, status: 'PENDING_REVIEW', revision: state.revision
    }, null, 2);
    state.feedback = {
      type: 'ok',
      text: '已提交待复核：submissionId ' + submissionId + '，状态 PENDING_REVIEW，修订号 ' + state.revision + '；可前往复核页查看。'
    };
    render();
  }
  function saveApi() {
    var p = buildPayload();
    apiWriting = true;
    state.feedback = null;
    render();
    API.patch('/scale-records/' + encodeURIComponent(RECORD_ID) + '/answers', {
      expectedRevision: state.revision, changes: p.changes
    }).then(function (res) {
      apiWriting = false;
      return loadApi().then(function () {
        state.lastResponse = 'HTTP/1.1 200 OK\n' + JSON.stringify(res || {}, null, 2);
        state.feedback = {
          type: 'ok',
          text: '已保存（真实接口）：修订号 ' + (res && res.revision != null ? res.revision : state.revision) +
            '，状态 ' + ((res && res.status) || state.status)
        };
        render();
      });
    }).catch(function (err) {
      apiWriting = false;
      state.feedback = { type: 'error', title: '保存失败', text: window.BNT_API.errorText(err) };
      render();
    });
  }
  function submitApi() {
    apiWriting = true;
    state.feedback = null;
    render();
    API.post('/scale-records/' + encodeURIComponent(RECORD_ID) + '/submissions', {
      expectedRevision: state.revision
    }).then(function (res) {
      apiWriting = false;
      api.lastSubmissionId = (res && res.submissionId) || api.lastSubmissionId || '';
      return loadApi().then(function () {
        state.submissionId = api.lastSubmissionId || state.submissionId;
        state.lastResponse = 'HTTP/1.1 201 Created\n' + JSON.stringify(res || {}, null, 2);
        state.feedback = {
          type: 'ok',
          text: '已提交待复核（真实接口）：submissionId ' + ((res && res.submissionId) || state.submissionId || '—') +
            '，修订号 ' + state.revision
        };
        render();
      });
    }).catch(function (err) {
      apiWriting = false;
      state.feedback = { type: 'error', title: '提交失败', text: window.BNT_API.errorText(err) };
      render();
    });
  }
  function doSave(sectionOnly) {
    if (busy()) return;
    syncPatientAnswersIntoState();
    if (!canWrite()) {
      state.feedback = { type: 'error', title: '403 FORBIDDEN', text: '当前账号无操作权限（无 ASSESS / 不可编辑字段）。' };
      render(); return;
    }
    if (!editingStatus()) {
      state.feedback = { type: 'error', title: '409 STATE_CONFLICT', text: '当前状态不可保存：' + state.status };
      render(); return;
    }
    var p = buildPayload();
    if (p.errors.length) {
      state.feedback = { type: 'error', title: '422 VALIDATION_FAILED', text: p.errors[0].fieldId + ' ' + p.errors[0].message };
      render(); return;
    }
    if (!p.changes.length) {
      state.feedback = { type: 'warn', text: '没有任何可保存的字段（至少记录一项后再保存）。' };
      render(); return;
    }
    if (API) { saveApi(); return; }
    saveLocal();
    if (sectionOnly) {
      state.feedback = { type: 'ok', text: '本节已保存并继续（本地演示，修订号 ' + state.revision + '）。' };
      render();
    }
  }
  function doSubmit() {
    if (busy()) return;
    syncPatientAnswersIntoState();
    var acc = currentAccount();
    if (!HAS_SCORE) {
      state.feedback = { type: 'error', title: '403 FORBIDDEN', text: '受试者/家属账号无 SUBMIT 权限；请由评分端医务人员提交。' };
      render(); return;
    }
    if (!canSubmitNow(acc)) {
      var title = '409 STATE_CONFLICT';
      var text = '当前状态不可提交：' + state.status;
      if (!API && acc.visible && !acc.canWrite) { title = '403 FORBIDDEN'; text = '当前账号无操作权限（无 ASSESS / SUBMIT）。'; }
      else if (!API && acc.actions && acc.actions.indexOf('SUBMIT') < 0) { title = '403 FORBIDDEN'; text = '当前账号无 SUBMIT 权限。'; }
      else if (API && acc.actions && acc.actions.indexOf('SUBMIT') < 0) { title = '403 FORBIDDEN'; text = 'effectiveActions 不含 SUBMIT。'; }
      state.feedback = { type: 'error', title: title, text: text };
      render(); return;
    }
    var p = buildPayload();
    if (p.errors.length) {
      state.feedback = { type: 'error', title: '422 VALIDATION_FAILED', text: p.errors[0].fieldId + ' ' + p.errors[0].message };
      render(); return;
    }
    // 真实接口模式下提交校验以服务端为准（缺少必填项返回 422 VALIDATION_FAILED 定位缺项，见 api.md §3.1）；本地演示保留原型预检
    var issues = API ? [] : submitIssues();
    if (issues.length) {
      state.feedback = {
        type: 'error', title: '422 VALIDATION_FAILED',
        text: '提交被拦截：还有 ' + issues.length + ' 项未完成（原型提交检查，正式以服务端校验为准）。',
        issues: issues
      };
      render();
      var fb = document.querySelector('.mmse-feedback');
      if (fb && fb.scrollIntoView) fb.scrollIntoView({ block: 'start' });
      return;
    }
    if (API) { submitApi(); return; }
    submitLocal();
  }
  function fillSample() {
    var patientFields = blankFields();
    ITEMS.forEach(function (item, idx) {
      var pf = patientFields[item.no];
      var correctOpt = item.recognition.filter(function (o) { return o.mark === '='; })[0];
      var correctLabel = correctOpt ? correctOpt.label : (item.recognition[0] ? item.recognition[0].label : '');
      pf.cueNeed = 'no';
      pf.cueNeed2 = '';
      pf.recognitionNeed = 'no';
      if (idx % 9 === 3) {
        pf.initial = '（示例误答）';
        pf.cueNeed = 'yes';
        pf.cueNeed2 = 'yes';
        pf.cues = [
          { type: '语义', text: item.hint, answer: '（示例误答）' },
          { type: '语义', text: item.hint2, answer: item.name }
        ];
        pf.recognitionNeed = 'yes';
        pf.recognition = correctLabel;
      } else if (idx % 11 === 5) {
        pf.initial = item.name;
        pf.recognitionNeed = 'yes';
        pf.recognition = correctLabel;
      } else {
        pf.initial = item.name;
      }
    });
    if (HAS_SCORE) {
      // 评分端：患者内容从患者端读取（此处写入虚构的患者端示例作答），医生只填人工判定与总分
      var nextFields = blankFields();
      if (API) {
        applyPatientAnswersToFields(nextFields, pickPatientAnswers(patientFields));
      } else {
        writePatientAnswers(patientFields);
        applyPatientAnswersToFields(nextFields, readPatientAnswers() || pickPatientAnswers(patientFields));
      }
      state.fields = nextFields;
      ITEMS.forEach(function (item, idx) {
        var f = state.fields[item.no];
        if (idx % 9 === 3) f.judgement = { initial: '错误', 'cue:0': '错误', 'cue:1': '正确', recognition: '正确' };
        else if (idx % 11 === 5) f.judgement = { initial: '正确', recognition: '正确' };
        else f.judgement = { initial: '正确' };
      });
      var ok = 0;
      ITEMS.forEach(function (item) {
        if (state.fields[item.no].judgement.initial === '正确') ok += 1;
      });
      state.totalScore = String(ok);
      state.totalUnable = false;
    } else {
      state.fields = patientFields;
      state.totalScore = '';
      state.totalUnable = false;
    }
    state.dirty = true;
    state.feedback = {
      type: 'info',
      text: HAS_SCORE
        ? '已载入患者端虚构示例作答（首次命名 / 提示后作答 / 选择辨认），并填入虚构的人工判定与总分；评分端患者内容只读。'
        : '已填入虚构示例，仅用于界面演示（所有数据均为虚构）。'
    };
    render();
  }
  function resetDemo() {
    if (API) return;
    state = freshState(state.account);
    state.feedback = null;
    state.lastResponse = '';
    try {
      localStorage.removeItem(STORAGE_KEY);
      if (HAS_SCORE) localStorage.removeItem(SHARED_KEY);
      localStorage.removeItem(PATIENT_ANSWERS_KEY);
    } catch (e) { /* ignore */ }
    render();
  }
  function clearAll() {
    state.fields = blankFields();
    state.totalScore = '';
    state.totalUnable = false;
    state.dirty = false;
    state.feedback = { type: 'info', text: '全部字段已清空（状态与修订号保留）。' };
    render();
  }
  function jumpNextTodo() {
    var target = null;
    ITEMS.forEach(function (item) {
      if (target) return;
      var f = state.fields[item.no];
      if (!String(f.initial || '').trim() && !f.initialUnable) target = item.no;
    });
    if (target == null) {
      state.feedback = { type: 'info', text: '30 题首次命名均已记录，没有待填题目。' };
      render();
      return;
    }
    var el = document.getElementById('item-' + pad2(target));
    if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- 事件 ----------
  function onInput(e) {
    var t = e.target;
    if (!t || !t.dataset) return;
    var role = t.dataset.role;
    if (!role) return;
    if (role === 'total') {
      state.totalScore = t.value;
      state.dirty = true;
      updateLive();
      return;
    }
    var item = D.byNo(Number(t.dataset.item));
    if (!item) return;
    var f = state.fields[item.no];
    if (role === 'initial') {
      f.initial = t.value;
    } else if (role === 'cue-text') {
      var ci = Number(t.dataset.cue);
      if (!f.cues[ci]) return;
      f.cues[ci].text = t.value;
    } else if (role === 'cue-answer') {
      var ai = Number(t.dataset.cue);
      if (!f.cues[ai]) return;
      f.cues[ai].answer = t.value;
    } else {
      return;
    }
    state.dirty = true;
    updateLive();
  }
  function onChange(e) {
    var t = e.target;
    if (!t) return;
    if (t.id === 'demo-account') {
      state.account = t.value;
      state.feedback = null;
      render();
      return;
    }
    var role = t.dataset && t.dataset.role;
    if (!role) return;
    if (role === 'total-unable') {
      state.totalUnable = t.checked;
      state.dirty = true;
      render();
      return;
    }
    var item = D.byNo(Number(t.dataset.item));
    if (!item) return;
    var f = state.fields[item.no];
    switch (role) {
      case 'initial-unable':
        f.initialUnable = t.checked;
        if (t.checked) f.initial = '';
        state.dirty = true;
        render();
        break;
      case 'cue-need':
        f.cueNeed = t.value === 'yes' ? 'yes' : 'no';
        if (f.cueNeed === 'yes') {
          if (f.cues.length === 0) f.cues = defaultCues(item);
        } else {
          f.cueUnable = false;
          f.cueNeed2 = '';
          deleteCueJudgements(f);
        }
        state.dirty = true;
        render();
        break;
      case 'cue-need2':
        f.cueNeed2 = t.value === 'yes' ? 'yes' : 'no';
        if (f.cueNeed2 !== 'yes') delete f.judgement['cue:1'];
        state.dirty = true;
        render();
        break;
      case 'cue-unable':
        f.cueUnable = t.checked;
        state.dirty = true;
        render();
        break;
      case 'cue-type': {
        var c = f.cues[Number(t.dataset.cue)];
        if (c) c.type = t.value;
        state.dirty = true;
        updateLive();
        break;
      }
      case 'recognition-need':
        f.recognitionNeed = t.value === 'yes' ? 'yes' : 'no';
        if (f.recognitionNeed !== 'yes') {
          f.recognitionUnable = false;
          delete f.judgement.recognition;
        }
        state.dirty = true;
        render();
        break;
      case 'recognition-unable':
        f.recognitionUnable = t.checked;
        if (t.checked) f.recognition = '';
        state.dirty = true;
        render();
        break;
      case 'recognition':
        f.recognition = t.value;
        state.dirty = true;
        updateLive();
        break;
      case 'judge':
        f.judgement[t.dataset.stage] = t.value;
        state.dirty = true;
        updateLive();
        break;
      case 'judgement-unable':
        f.judgementUnable = t.checked;
        state.dirty = true;
        render();
        break;
      default:
        break;
    }
  }
  function onClick(e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.dataset.action;
    var item = D.byNo(Number(el.dataset.item));
    if (action === 'voice') { toggleVoice(Number(el.dataset.item), el.dataset.target || 'initial'); return; }
    if (action === 'add-cue' && item) {
      if (PATIENT_FINAL) return; // 患者端不可添加提示记录
      var f = state.fields[item.no];
      f.cueNeed = 'yes';
      f.cueUnable = false;
      f.cues.push({ type: '语义', text: '', answer: '' });
      state.dirty = true;
      render();
      var inputs = document.querySelectorAll('[data-role="cue-text"][data-item="' + item.no + '"]');
      var last = inputs[inputs.length - 1];
      if (last && last.focus) last.focus();
      return;
    }
    if (action === 'remove-cue' && item) {
      if (PATIENT_FINAL) return; // 患者端不可删除提示记录
      var g = state.fields[item.no];
      var idx = Number(el.dataset.cue);
      if (idx >= 2 && idx < g.cues.length) { // 前两层固定提示词不可删除
        g.cues.splice(idx, 1);
        // 同步重排该次作答的语音状态键（cue:i）
        if (g.voice && typeof g.voice === 'object') {
          var nv = {};
          Object.keys(g.voice).forEach(function (k) {
            if (k.indexOf('cue:') !== 0) { nv[k] = g.voice[k]; return; }
            var ci = Number(k.slice(4));
            if (ci === idx) return;
            nv['cue:' + (ci > idx ? ci - 1 : ci)] = g.voice[k];
          });
          g.voice = nv;
        }
        deleteCueJudgements(g);
        state.dirty = true;
        render();
      }
      return;
    }
    if (action === 'save') { doSave(false); return; }
    if (action === 'save-section') { doSave(true); return; }
    if (action === 'submit') { doSubmit(); return; }
    if (action === 'fill-sample') { fillSample(); return; }
    if (action === 'clear-all') { clearAll(); return; }
    if (action === 'reset-demo') { resetDemo(); return; }
    if (action === 'continue-edit') { state.editing = true; render(); return; }
    if (action === 'next-todo') { jumpNextTodo(); return; }
  }

  // ---------- 真实接口 ----------
  function applyApiRecord(rec) {
    state = freshState('api');
    state.status = rec.status || 'DRAFT';
    state.revision = typeof rec.revision === 'number' ? rec.revision : 0;
    // 说明：GET /api/scale-records/{recordId} 不返回 submissionId（见 api.md §2）；
    // 当前提交快照 id 来自 POST /submissions 响应，或由复核页经评估历史查询 latestSubmissionId
    state.submissionId = api.lastSubmissionId || '';
    // RETURNED 状态详情携带 returnReview: { reason, reviewedBy }
    if (rec.returnReview) {
      state.returnReason = rec.returnReview.reason || '';
      state.returnReviewer = rec.returnReview.reviewedBy || '';
    }
    var ans = {};
    (rec.answers || []).forEach(function (e) { ans[e.fieldId] = e; });
    var scs = {};
    (rec.scores || []).forEach(function (e) { scs[e.fieldId] = e; });
    ITEMS.forEach(function (item) {
      var f = state.fields[item.no];
      var a = ans[item.fields.initial];
      if (a) {
        if (a.answerState === 'ANSWERED' && a.value != null) f.initial = String(a.value);
        else if (a.answerState === 'UNABLE_TO_COMPLETE') f.initialUnable = true;
      }
      // 显示条件控制项：读取 bnt.item_NN.cue_needed / recognition_needed（ANSWERED true/false）→ yes/no
      var ctrlCueId = controlIdFor(item.fields.cue, item.fields.cueNeeded);
      var ctrlRecId = controlIdFor(item.fields.recognition, item.fields.recognitionNeeded);
      var cg = ans[ctrlCueId];
      if (cg && cg.answerState === 'ANSWERED' && typeof cg.value === 'boolean') f.cueNeed = cg.value ? 'yes' : 'no';
      var rg = ans[ctrlRecId];
      if (rg && rg.answerState === 'ANSWERED' && typeof rg.value === 'boolean') f.recognitionNeed = rg.value ? 'yes' : 'no';
      var c = ans[item.fields.cue];
      if (c && c.answerState !== 'UNANSWERED' && c.answerState !== 'NOT_APPLICABLE') {
        if (f.cueNeed === '') f.cueNeed = 'yes'; // 旧记录无控制项时回退到按内容判断
        if (c.answerState === 'UNABLE_TO_COMPLETE') f.cueUnable = true;
        else if (Array.isArray(c.value)) {
          f.cues = c.value.map(function (v) {
            if (typeof v === 'string') return { type: '语义', text: '', answer: v };
            return { type: v.type || v.cueType || '语义', text: v.cueText || v.text || '', answer: v.answer || '' };
          });
          f.cueNeed2 = c.value.length >= 2 ? 'yes' : 'no';
        }
        if (f.cues.length === 0) f.cues = defaultCues(item);
      }
      var r = ans[item.fields.recognition];
      if (r && r.answerState !== 'UNANSWERED' && r.answerState !== 'NOT_APPLICABLE') {
        if (f.recognitionNeed === '') f.recognitionNeed = 'yes';
        if (r.answerState === 'UNABLE_TO_COMPLETE') f.recognitionUnable = true;
        else if (r.value != null) f.recognition = String(r.value);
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
    var t = scs[TOTAL_FIELD.fieldId] || ans[TOTAL_FIELD.fieldId];
    if (t && t.answerState !== 'UNANSWERED') {
      if (t.answerState === 'UNABLE_TO_COMPLETE') state.totalUnable = true;
      else if (t.value != null) state.totalScore = String(t.value);
    }
    state.dirty = false;
    state.editing = editingStatus();
  }
  function loadApi() {
    api.loading = true;
    api.error = '';
    return Promise.all([
      API.get('/scale-records/' + encodeURIComponent(RECORD_ID) + '/configuration'),
      API.get('/scale-records/' + encodeURIComponent(RECORD_ID))
    ]).then(function (res) {
      api.config = res[0];
      api.record = res[1];
      // 复用 /configuration 的 displayCondition：记录条件字段 → 控制字段（bnt-v1 的 cue_needed / recognition_needed）
      api.controlOf = {};
      var cfgFields = res[0] && res[0].fields;
      if (Array.isArray(cfgFields)) {
        cfgFields.forEach(function (cf) {
          var dc = cf && cf.displayCondition;
          if (cf && cf.fieldId && dc && dc.fieldId) api.controlOf[cf.fieldId] = dc.fieldId;
        });
      }
      var rec = res[1];
      api.ctx = {
        effectiveActions: rec.effectiveActions || [],
        editableFieldIds: rec.editableFieldIds || []
      };
      applyApiRecord(rec);
      api.loading = false;
      api.notFound = false;
    }).catch(function (err) {
      api.loading = false;
      api.notFound = !!(err && err.status === 404);
      api.error = window.BNT_API && window.BNT_API.errorText
        ? window.BNT_API.errorText(err) : String((err && err.message) || err);
    });
  }

  // ---------- 初始化 ----------
  app.addEventListener('input', onInput);
  app.addEventListener('change', onChange);
  app.addEventListener('click', onClick);
  if (API) {
    render();
    loadApi().then(function () { render(); });
  } else {
    initLocal();
    render();
  }
})();
