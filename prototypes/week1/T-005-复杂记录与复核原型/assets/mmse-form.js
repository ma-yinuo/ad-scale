/* MMSE 表单提交界面脚本（FE2）。
   两个版本共用本脚本与 mmse-form.css：
   - body[data-variant="scored"]：已完成／评分版，评分控件直接内联在每题原答旁边；
   - body[data-variant="unscored"]：未完成或完成但未评分版，不显示评分模块。
   题项文字与题图取自 SRC-01 p14–15 H2；字段 ID、合法值与规则版本取自
   docs/week1/field-dictionary.csv（MMSE，ad-course-mmse-v1）。浏览器模拟，未接真实后端。 */
(function () {
  'use strict';

  var app = document.querySelector('#app');
  var HAS_SCORE = document.body.dataset.variant !== 'unscored';
  var PATIENT_FINAL = document.body.dataset.patientFinal === '1';
  var STORAGE_KEY = PATIENT_FINAL ? 'mmse-patient-final-record-v1' : 'mmse-t005-unscored-record-v1';
  // 与 mmse-review.js 共用的记录状态（退回/通过/重新提交后的状态、退回原因、提交历史与上一版答卷）
  var SHARED_KEY = 'mmse-t005-shared-record-v1';
  // 患者版摄像头按镜像显示（自拍视角）；拍照输出同步镜像
  var MIRROR_CAMERA = PATIENT_FINAL;
  // 填完表格后返回 GitHub 仓库中的前端原型界面（docs/week1/prototype/，与仓库 main 一致）
  var REPO_PROTOTYPE = '../../../docs/week1/prototype/';
  var WORKBENCH_BASE = REPO_PROTOTYPE + 'index.html?demo-signed-in=1';
  var LOGIN_URL = REPO_PROTOTYPE + 'login.html';
  var PATIENT_PORTAL_BASE = REPO_PROTOTYPE + 'patient.html';
  var PATIENT_PORTAL_URL = PATIENT_PORTAL_BASE + '#assessments';
  var RETURN_DELAY = 1200;
  function workbenchUrl(screen) {
    return WORKBENCH_BASE + '&screen=' + screen;
  }
  var WORKBENCH_URL = workbenchUrl('evaluations');
  var D = window.MMSE;
  // T-020：URL 带 recordId 时启用 T-018 真实接口模式；否则保持原型本地演示
  var API = window.MMSE_API && window.MMSE_API.enabled ? window.MMSE_API : null;
  var apiLoading = !!API, apiError = '', apiEditable = {};
  var apiWriting = false, apiSubmitting = false;
  var apiAccount = { key: 'api', label: '当前账号', role: '', actions: [], canAssess: false, canSubmit: false, visible: true };
  var apiPatientLabel = '', apiDateLabel = '';
  var apiScaleVersion = '', apiRuleVersion = '', apiHasEvidence = false, apiFieldsById = {};
  var apiEvidenceUrls = {};
  var PENTAGON_SVG = D.PENTAGON_SVG;
  var WATCH_SVG = D.WATCH_SVG, PENCIL_SVG = D.PENCIL_SVG;
  var SECTIONS = D.SECTIONS;
  var SCORE_OPTIONS = D.SCORE_OPTIONS;

  var ACCOUNTS = {
    zhang: {
      key: 'zhang', label: '录入员 01', role: '医务人员 · 示例一院',
      // 后端 MmseService：MMSE 记录使用 ASSESS（不返回 EDIT）
      actions: ['READ', 'ASSESS', 'SUBMIT'],
      canAssess: true, canSubmit: true, visible: true, preload: null
    },
    staff_mmse: {
      key: 'staff_mmse', label: '录入员 02', role: '医务人员 · 示例一院',
      // 有普通 EDIT、无 ASSESS：MMSE 字段不可写，后端 effectiveActions 仅 READ
      actions: ['READ'],
      canAssess: false, canSubmit: false, visible: true,
      preload: { revision: 4, fields: { 1: { answer: '2049', score: 'ANSWERED:1' } } }
    },
    li: {
      key: 'li', label: '家属 01', role: '患者家属 · 示例一院',
      actions: [], canAssess: false, canSubmit: false, visible: false, preload: null
    }
  };

  var pad = D.pad, escapeHtml = D.escapeHtml, clone = D.clone, icon = D.icon, shortText = D.shortText;
  var answerLabel = D.answerLabel, answerPlaceholder = D.answerPlaceholder;

  function blankFields() {
    var fields = {};
    for (var n = 1; n <= 30; n++) {
      fields[n] = {
        answer: '', unable: false, retries: '', repeatPresented: false, score: 'UNANSWERED',
        evidence: '', evidenceUrl: '', evidenceKind: '', mediaStatus: '',
        recording: false, voiceSaved: false, voiceName: '', voiceUrl: '', voiceSource: '',
        rawTranscript: '', simplifiedNote: '', drawing: '',
        sttStatus: '', sttError: ''
      };
    }
    return fields;
  }

  function freshState(accountKey) {
    var acc = ACCOUNTS[accountKey];
    var fields = blankFields();
    var revision = 0;
    if (acc.preload) {
      revision = acc.preload.revision;
      Object.keys(acc.preload.fields).forEach(function (n) {
        Object.assign(fields[n], acc.preload.fields[n]);
      });
    }
    return {
      account: accountKey, status: 'DRAFT', revision: revision, submissionId: null,
      fields: fields, savedFields: clone(fields), dirty: false,
      feedback: null, returnLink: null, lastResponse: '', demoResult: '', doctorAudio: null, submittedSections: {},
      returnReason: '', returnReviewer: '', editing: true, history: []
    };
  }

  // 未评分版：提交记录 / 暂存的草稿保存在浏览器本地（localStorage），刷新后仍可回读
  function persistDraft() {
    if (HAS_SCORE || API) return;
    try {
      var fields = {};
      Object.keys(state.fields).forEach(function (n) {
        var src = state.fields[n], dst = {};
        Object.keys(src).forEach(function (k) {
          // 录音/图片的 blob URL 与进行中的录音状态不能跨刷新保留
          if (k === 'voiceUrl' || k === 'evidenceUrl' || k === 'recording') return;
          dst[k] = src[k];
        });
        fields[n] = dst;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        status: state.status, revision: state.revision, submissionId: state.submissionId,
        fields: fields, submittedSections: state.submittedSections || {}
      }));
    } catch (e) { /* 浏览器禁用本地存储时忽略 */ }
  }

  function restoreDraft() {
    if (HAS_SCORE || API) return null;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || !data.fields) return null;
      var draft = freshState('zhang');
      Object.keys(data.fields).forEach(function (n) {
        if (draft.fields[n]) Object.assign(draft.fields[n], data.fields[n]);
      });
      draft.status = data.status || 'DRAFT';
      draft.revision = data.revision || 0;
      draft.submissionId = data.submissionId || null;
      draft.submittedSections = data.submittedSections || {};
      draft.savedFields = clone(draft.fields);
      return draft;
    } catch (e) { return null; }
  }

  function clearDraft() {
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(SHARED_KEY); } catch (e) { /* ignore */ }
  }

  // ---------- 与复核页共用的记录状态 ----------
  function readShared() {
    try {
      var raw = localStorage.getItem(SHARED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }
  function formSnapshotFields() {
    var fields = {};
    for (var n = 1; n <= 30; n++) {
      var f = state.fields[n];
      fields[n] = { answer: f.answer, unable: !!f.unable, score: f.score, retries: f.retries || '' };
    }
    return fields;
  }
  function writeShared(patch) {
    if (API) return;
    try {
      var prev = readShared() || {};
      var data = Object.assign({}, prev, patch || {});
      data.fields = formSnapshotFields();
      data.updatedAt = '2026-12-16 11:05';
      localStorage.setItem(SHARED_KEY, JSON.stringify(data));
    } catch (e) { /* ignore */ }
  }
  function applySharedRecord() {
    if (API) return false;
    var shared = readShared();
    if (!shared || !shared.status) return false;
    if (shared.history && shared.history.length) state.history = shared.history;
    if (shared.status === 'DRAFT') return false;
    state.status = shared.status;
    if (typeof shared.revision === 'number') state.revision = shared.revision;
    state.submissionId = shared.submissionId || state.submissionId;
    state.returnReason = shared.returnReason || '';
    state.returnReviewer = shared.returnReviewer || '';
    if (shared.fields) {
      Object.keys(shared.fields).forEach(function (n) {
        if (!state.fields[n]) return;
        var src = shared.fields[n];
        state.fields[n].answer = src.answer == null ? '' : String(src.answer);
        state.fields[n].unable = !!src.unable;
        state.fields[n].score = src.score || 'UNANSWERED';
        state.fields[n].retries = src.retries || '';
      });
    }
    state.savedFields = clone(state.fields);
    state.dirty = false;
    state.editing = state.status !== 'RETURNED';
    return true;
  }

  // 填完表格并提交成功后，返回 GitHub 仓库中的前端原型界面
  // 医生/录入版 → 医生工作台「量表记录」（index.html…&screen=evaluations）；患者版 → 患者端「我的评估」（patient.html#assessments）
  function returnTarget() {
    if (API) return PATIENT_FINAL ? '/patients' : '/scales';
    return PATIENT_FINAL ? PATIENT_PORTAL_URL : WORKBENCH_URL;
  }
  function returnToRepoFrontend() {
    var target = returnTarget();
    window.setTimeout(function () { window.location.assign(target); }, RETURN_DELAY);
  }

  var state = freshState('zhang');
  if (API) {
    state.account = 'api';
  } else {
    var restoredDraft = restoreDraft();
    if (restoredDraft) state = restoredDraft;
    applySharedRecord();
  }

  var recordings = {};
  var captureDialog = null;
  var captureState = null;
  var mediaCounter = { photo: 0, video: 0 };

  function findItem(n) {
    for (var i = 0; i < SECTIONS.length; i++) {
      for (var j = 0; j < SECTIONS[i].items.length; j++) {
        if (SECTIONS[i].items[j].n === n) return SECTIONS[i].items[j];
      }
    }
    return null;
  }

  function ensureCaptureDialog() {
    if (!captureDialog) {
      captureDialog = document.createElement('dialog');
      captureDialog.id = 'capture-dialog';
      document.body.appendChild(captureDialog);
    }
    return captureDialog;
  }

  function stopStream(stream) {
    if (!stream) return;
    try { stream.getTracks().forEach(function (track) { track.stop(); }); } catch (e) { /* ignore */ }
  }

  // 未评分版：保存的语音只保留播放控件；下方留语音识别接口（识别结果由 D.SPEECH.stt 提供）
  function wechatVoiceHtml(item, f) {
    var p = pad(item.n);
    return '<div class="mmse-voice-info mmse-wx-voice">' +
      (f.voiceUrl
        ? '<audio class="mmse-wx-voice-audio" controls preload="none" src="' + escapeHtml(f.voiceUrl) + '"></audio>'
        : '<audio class="mmse-wx-voice-audio" controls preload="none" disabled></audio>') +
      '<div class="mmse-stt" id="stt-' + p + '" data-stt-item="' + item.n + '">' +
      '<span class="mmse-answer-kind">语音识别</span>' +
      '<p class="mmse-stt-text">' + escapeHtml(f.rawTranscript || '—') + '</p>' +
      '</div>' +
      (API ? '<p class="hint">语音文件用于本次识别回填原答；保存时原答文本随答案写入记录（后端暂不保存语音文件）。</p>' : '') +
      '</div>';
  }

  function voiceInfoHtml(item, f) {
    if (!f.voiceName && !f.rawTranscript) return '';
    if (!HAS_SCORE) return wechatVoiceHtml(item, f);
    return '<div class="mmse-voice-info">' +
      '<span class="status done">患者语音已保存：' + escapeHtml(f.voiceName || '（未命名）') + (f.voiceSource === '模拟录音' ? '（模拟录音）' : '') + '</span>' +
      (f.voiceUrl ? '<audio controls preload="none" src="' + escapeHtml(f.voiceUrl) + '"></audio>' : '') +
      '<p class="hint">原始语音转文字（faster-whisper）：' + escapeHtml(f.rawTranscript || '') + '</p>' +
      '<div class="row"><button type="button" class="link" data-action="simplify" data-item="' + item.n + '">Agents 文字简化（接口预留）</button>' +
      (f.simplifiedNote ? '<span class="hint">' + escapeHtml(f.simplifiedNote) + '</span>' : '') + '</div></div>';
  }

  // 未评分版：图片/视频按微信这类社交应用的样式上传（从相册选择，或拍摄/拍照）
  function wechatMediaBlockHtml(item, mediaKind) {
    var p = pad(item.n);
    var f = state.fields[item.n];
    var editable = canEdit();
    var dis = editable ? '' : ' disabled';
    var isVideo = mediaKind === 'video';
    var fieldTag = isVideo
      ? '动作视频（原型演示；后端 MMSE v1/v2 暂无视频字段）· 2.' + item.n
      : '受试者临摹证据 · mmse.item_30.evidence（MMSE v2）';
    var hintLabel = PATIENT_FINAL
      ? (isVideo ? '请上传执行视频（可从相册选择，也可拍摄录制）' : '请上传图片（可从相册选择，也可拍照上传）')
      : (isVideo
        ? '要求做动作的题目：患者需上传执行视频（可从相册选择，也可拍摄录制）'
        : '上交图片的题目：可从相册选择，也可拍照上传');
    var uploaded;
    if (f.evidence) {
      uploaded = '<div class="mmse-wx-media-sent">' +
        (f.evidenceUrl
          ? (isVideo
            ? '<video class="mmse-wx-media-video" controls preload="metadata" src="' + escapeHtml(f.evidenceUrl) + '"></video>'
            : '<img class="mmse-wx-media-img" alt="2.' + item.n + ' 临摹作答图片" src="' + escapeHtml(f.evidenceUrl) + '">')
          : '') +
        '<div class="mmse-wx-media-meta"><span class="mmse-wx-media-name">' + escapeHtml(f.evidence) + '</span>' +
        '<span class="status done">已发送</span></div></div>';
    } else {
      uploaded = PATIENT_FINAL ? '' : '<span class="hint">' + (isVideo ? '尚未上传：请从相册选择或拍摄执行视频。' : '尚未上传：请从相册选择或拍照上传临摹图片。') + '</span>';
    }
    var albumIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3"></rect>' +
      '<circle cx="8.5" cy="9.5" r="1.6"></circle><path d="M4 16.5l4.8-4.2 3.6 3.2 3-2.6L20 17"></path></svg>';
    var cameraIcon = isVideo
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="12.5" height="11" rx="2.5"></rect><path d="M15.5 10.5l5.5-3v9l-5.5-3z"></path></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3l1.5-2h7l1.5 2h3A1.5 1.5 0 0 1 21.5 10v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 18v-8A1.5 1.5 0 0 1 4 8.5z"></path><circle cx="12" cy="13.8" r="3.2"></circle></svg>';
    return '<div class="mmse-media mmse-wx-media" id="media-' + p + '">' +
      (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">' + fieldTag + '</span>') +
      (PATIENT_FINAL ? '' : '<span class="hint">' + hintLabel + '</span>') +
      uploaded +
      '<div class="mmse-wx-picker">' +
      '<button type="button" class="mmse-wx-tile" data-action="upload-local" data-kind="' + mediaKind + '" data-item="' + item.n + '"' + dis + '>' +
      '<span class="mmse-wx-tile-icon">' + albumIcon + '</span><span class="mmse-wx-tile-label">相册</span><span class="mmse-wx-tile-sub">从相册选择</span></button>' +
      '<button type="button" class="mmse-wx-tile" data-action="request-camera" data-kind="' + (isVideo ? 'video' : 'photo') + '" data-item="' + item.n + '"' + dis + '>' +
      '<span class="mmse-wx-tile-icon">' + cameraIcon + '</span><span class="mmse-wx-tile-label">拍摄</span><span class="mmse-wx-tile-sub">' + (isVideo ? '录制视频' : '拍照') + '</span></button>' +
      '</div>' +
      '<span class="hint" id="media-status-' + p + '">' + escapeHtml(f.mediaStatus || '') + '</span>' +
      '<input type="file" class="hidden-file" id="file-' + p + '" accept="' + (isVideo ? 'video/*' : 'image/*') + '" data-file-item="' + item.n + '" data-file-kind="' + mediaKind + '"' + dis + '>' +
      '<p class="field-error" id="media-' + p + '-error" hidden></p>' +
      '</div>';
  }

  // 真实接口模式（MMSE v2）临摹附件：正式上传 / 关联 mmse.item_30.evidence / 回读；v1 无此字段不显示
  function apiEvidenceBlockHtml(item) {
    var p = pad(item.n);
    var f = state.fields[item.n];
    if (!apiHasEvidence) return '';
    var fieldId = 'mmse.item_30.evidence';
    var canUp = canEditField(fieldId);
    var view = f.evidence
      ? (f.evidenceUrl
        ? '<img class="mmse-patient-drawing" alt="2.' + item.n + ' 临摹作答图片" src="' + escapeHtml(f.evidenceUrl) + '">'
        : '<span class="hint">已关联附件 ' + escapeHtml(f.evidence) + '（正在读取图片…）</span>')
      : '<span class="hint">尚未上传临摹图片</span>';
    var upload = canUp
      ? '<div class="row mmse-evidence-actions"><label class="button mmse-evidence-upload">上传临摹图片' +
        '<input type="file" class="hidden-file" accept="image/png,image/jpeg" data-evidence-file="' + item.n + '"></label>' +
        '<span class="hint">仅支持 PNG/JPEG，≤ 1 MiB；上传后关联 mmse.item_30.evidence</span></div>'
      : '<span class="hint">当前账号无 ASSESS_EVIDENCE 权限或记录不可编辑，仅可查看。</span>';
    return '<div class="mmse-media mmse-patient-media" id="media-' + p + '">' +
      '<span class="mmse-answer-kind">患者临摹图片 · mmse.item_30.evidence（MMSE v' + escapeHtml(apiScaleVersion || '?') + '）</span>' +
      '<div class="mmse-patient-media-view">' + view + '</div>' + upload +
      '<span class="hint" id="media-status-' + p + '">' + escapeHtml(f.mediaStatus || '') + '</span>' +
      '<p class="field-error" id="media-' + p + '-error" hidden></p>' +
      '</div>';
  }

  // 评分版（医生）：患者上传的执行视频 / 临摹图片在此查看（示例仅演示模式；真实接口模式仅显示当前原答与已上传附件）
  function mediaBlockHtml(item, mediaKind) {
    if (API) {
      if (mediaKind === 'video') return '';
      if (item.evidence) return apiEvidenceBlockHtml(item);
      return '';
    }
    if (!HAS_SCORE) return wechatMediaBlockHtml(item, mediaKind);
    var p = pad(item.n);
    var isVideo = mediaKind === 'video';
    var view = isVideo
      ? '<video class="mmse-patient-video" controls preload="metadata" playsinline src="assets/sample-video-' + p + '.mp4"></video>'
      : '<img class="mmse-patient-drawing" alt="患者临摹作答图片（示例）" src="assets/sample-patient-drawing.png">';
    return '<div class="mmse-media mmse-patient-media" id="media-' + p + '">' +
      '<span class="mmse-answer-kind">' + (isVideo ? '患者执行视频' : '患者临摹图片') + '</span>' +
      '<div class="mmse-patient-media-view">' + view + '</div>' +
      '<p class="field-error" id="media-' + p + '-error" hidden></p>' +
      '</div>';
  }

  // ---------- 患者语音：语音转文字辅助键盘填写（faster-whisper 服务；Agents 简化接口预留） ----------
  function finishVoice(n) {
    var f = state.fields[n];
    var rec = recordings[n];
    delete recordings[n];
    f.recording = false;
    var voiceUrl = '';
    var simulated = !(rec && rec.blob);
    if (rec && rec.blob) {
      try { voiceUrl = URL.createObjectURL(rec.blob); } catch (e) { voiceUrl = ''; }
    }
    f.voiceSaved = true;
    f.voiceName = 'patient-voice-' + pad(n) + '.webm';
    f.voiceSource = simulated ? '模拟录音' : '录音';
    f.voiceUrl = voiceUrl;
    f.rawTranscript = '';
    f.simplifiedNote = '';
    var audio = rec && rec.blob ? rec.blob : null;
    if (audio) {
      // 真实录音：上传到本地 faster-whisper 服务识别（无音频时的模拟录音由 SPEECH.stt 退回示例转写）
      state.feedback = { type: 'info', text: '正在识别患者语音（faster-whisper）…' };
      render();
    }
    D.SPEECH.stt(audio, n, function (err, text, meta) {
      var demoSource = !meta || meta.source !== 'faster-whisper';
      if (err) {
        f.rawTranscript = '';
        state.dirty = true;
        state.feedback = {
          type: 'error',
          text: '语音识别失败：' + err.message + '。患者语音 ' + f.voiceName + ' 已保存，可重试录音或直接用键盘填写。'
        };
        if (!HAS_SCORE) clearAnswerError(n);
        revalidateIfShown();
        render();
        return;
      }
      f.rawTranscript = text || '';
      if (text) {
        groupItemsFor(n).forEach(function (g) {
          if (!state.fields[g].unable) state.fields[g].answer = text;
        });
      }
      state.dirty = true;
      var sourceLabel = demoSource ? '模拟录音示例转写' : 'faster-whisper';
      var resultText = text
        ? '已将' + (demoSource ? '示例转写' : '识别结果') + '填入 2.' + n + '，可用键盘继续修改'
        : '未识别到语音内容，请重试或直接用键盘填写';
      state.feedback = {
        type: 'info',
        text: '语音转文字（' + sourceLabel + '）：' + resultText + '；患者语音 ' + f.voiceName + ' 已保存。'
      };
      if (!HAS_SCORE) clearAnswerError(n);
      revalidateIfShown();
      render();
    });
  }

  function toggleVoice(n) {
    if (!canEdit()) return;
    if (recordings[n]) {
      var active = recordings[n];
      if (active.mediaRecorder && active.mediaRecorder.state !== 'inactive') {
        try { active.mediaRecorder.stop(); } catch (e) { stopStream(active.stream); finishVoice(n); }
      } else {
        stopStream(active.stream);
        finishVoice(n);
      }
      return;
    }
    var f = state.fields[n];
    f.recording = true;
    render();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      // 无麦克风环境：降级为模拟录音，由 SPEECH.stt 返回示例转写辅助键盘填写（标注模拟）
      recordings[n] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
      finishVoice(n);
      return;
    }
    recordings[n] = { stream: null, mediaRecorder: null, chunks: [], blob: null, pending: true };
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      if (!state.fields[n].recording) { stopStream(stream); return; } // 等待授权期间已停止
      var chunks = [];
      var recorder;
      try { recorder = new MediaRecorder(stream); } catch (e) {
        stopStream(stream);
        recordings[n] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
        finishVoice(n);
        return;
      }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      recorder.onstop = function () {
        stopStream(stream);
        var blob = null;
        try { blob = chunks.length ? new Blob(chunks, { type: chunks[0].type || 'audio/webm' }) : null; } catch (e) { blob = null; }
        if (recordings[n]) recordings[n].blob = blob;
        finishVoice(n);
      };
      recordings[n] = { stream: stream, mediaRecorder: recorder, chunks: chunks, blob: null };
      try { recorder.start(); } catch (e) {
        stopStream(stream);
        recordings[n] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
        finishVoice(n);
      }
    }).catch(function () {
      // 未获得麦克风权限：保留键盘填写，使用示例转写辅助
      recordings[n] = { stream: null, mediaRecorder: null, chunks: [], blob: null };
      finishVoice(n);
    });
  }

  // ---------- 视频／图片上传：本地上传或申请摄像／拍照权限 ----------
  function captureDialogHtml(kind, n) {
    var item = findItem(n);
    var title = (kind === 'photo' ? '申请拍照权限 · ' : '申请摄像权限录制 · ') + '2.' + n + ' ' + escapeHtml(item ? item.text : '');
    var actions = kind === 'photo'
      ? '<button type="button" class="button primary" data-capture="take-photo">拍照并保存</button>'
      : '<button type="button" class="button primary" data-capture="start-record">开始录制</button>' +
        '<button type="button" class="button" data-capture="stop-record" disabled>停止录制</button>';
    return '<div class="mmse-capture-head"><h2 id="capture-title">' + title + '</h2></div>' +
      '<video class="mmse-capture-live' + (MIRROR_CAMERA ? ' is-mirrored' : '') + '" autoplay muted playsinline></video>' +
      '<div class="mmse-capture-actions">' + actions +
      '<button type="button" class="button" data-capture="cancel">取消</button>' +
      '<span class="hint" id="capture-status">' +
      (kind === 'photo' ? '对准受试者临摹纸面后点击“拍照并保存”。' : '点击“开始录制”，完成动作后点击“停止录制”。') +
      '</span></div>';
  }

  function openCapture(kind, n) {
    if (!canEdit()) return;
    var f = state.fields[n];
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      f.mediaStatus = HAS_SCORE ? '当前环境不支持摄像头，请使用本地上传' : '当前环境不支持摄像头，请从相册选择';
      render();
      return;
    }
    f.mediaStatus = '正在申请' + (kind === 'photo' ? '拍照' : '摄像') + '权限…';
    render();
    var constraints = kind === 'video' ? { video: true, audio: true } : { video: true };
    navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
      captureState = { kind: kind, n: n, stream: stream, mediaRecorder: null };
      var dialog = ensureCaptureDialog();
      dialog.innerHTML = captureDialogHtml(kind, n);
      var video = dialog.querySelector('.mmse-capture-live');
      try { video.srcObject = stream; } catch (e) { /* ignore */ }
      var startBtn = dialog.querySelector('[data-capture="start-record"]');
      var stopBtn = dialog.querySelector('[data-capture="stop-record"]');
      var shotBtn = dialog.querySelector('[data-capture="take-photo"]');
      if (startBtn) startBtn.addEventListener('click', startCaptureRecording);
      if (stopBtn) stopBtn.addEventListener('click', stopCaptureRecording);
      if (shotBtn) shotBtn.addEventListener('click', takeCapturePhoto);
      dialog.querySelectorAll('[data-capture="cancel"]').forEach(function (btn) {
        btn.addEventListener('click', closeCapture);
      });
      dialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeCapture(); }, { once: true });
      if (typeof dialog.showModal === 'function') {
        try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
      } else { dialog.setAttribute('open', ''); }
      var statusEl = document.getElementById('media-status-' + pad(n));
      if (statusEl) statusEl.textContent = '已获得' + (kind === 'photo' ? '拍照' : '摄像') + '权限，请在弹窗中完成' + (kind === 'photo' ? '拍照' : '录制');
    }).catch(function () {
      captureState = null;
      state.fields[n].mediaStatus = '未获得' + (kind === 'photo' ? '拍照' : '摄像') + '权限（可改用' + (HAS_SCORE ? '本地上传' : '相册选择') + '）';
      render();
    });
  }

  function stopMirrorCapture() {
    if (!captureState) return;
    if (captureState.mirrorFrame) {
      try { cancelAnimationFrame(captureState.mirrorFrame); } catch (e) { /* ignore */ }
      captureState.mirrorFrame = null;
    }
    captureState.mirrorCanvas = null;
  }

  function closeCapture() {
    var dialog = ensureCaptureDialog();
    if (captureState) {
      if (captureState.mediaRecorder && captureState.mediaRecorder.state !== 'inactive') {
        try { captureState.mediaRecorder.onstop = null; captureState.mediaRecorder.stop(); } catch (e) { /* ignore */ }
      }
      stopMirrorCapture();
      stopStream(captureState.stream);
      captureState = null;
    }
    try { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
    dialog.innerHTML = '';
  }

  function takeCapturePhoto() {
    if (!captureState) return;
    var dialog = ensureCaptureDialog();
    var video = dialog.querySelector('.mmse-capture-live');
    var width = video && video.videoWidth ? video.videoWidth : 640;
    var height = video && video.videoHeight ? video.videoHeight : 480;
    var canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    var dataUrl = '';
    try {
      var ctx = canvas.getContext('2d');
      if (ctx && video) {
        // 患者版：拍照结果与镜像预览保持一致
        if (MIRROR_CAMERA) { ctx.translate(width, 0); ctx.scale(-1, 1); }
        ctx.drawImage(video, 0, 0, width, height);
      }
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    } catch (e) { dataUrl = ''; }
    var n = captureState.n;
    mediaCounter.photo += 1;
    var f = state.fields[n];
    f.evidence = 'mmse-item_' + pad(n) + '-photo-' + pad(mediaCounter.photo) + '.jpg';
    f.evidenceKind = 'image';
    f.evidenceUrl = dataUrl;
    f.mediaStatus = '已拍照保存（摄像头拍摄）';
    syncGroupEvidence(n);
    state.dirty = true;
    closeCapture();
    clearMediaError(n);
    revalidateIfShown();
    render();
  }

  function startCaptureRecording() {
    if (!captureState) return;
    var dialog = ensureCaptureDialog();
    var startBtn = dialog.querySelector('[data-capture="start-record"]');
    var stopBtn = dialog.querySelector('[data-capture="stop-record"]');
    var status = dialog.querySelector('#capture-status');
    if (typeof MediaRecorder === 'undefined') {
      finishCaptureVideo('');
      return;
    }
    var recordStream = captureState.stream;
    // 患者版：录制结果同步镜像（与镜像预览一致）
    if (MIRROR_CAMERA) {
      try {
        var live = dialog.querySelector('.mmse-capture-live');
        var mw = live && live.videoWidth ? live.videoWidth : 640;
        var mh = live && live.videoHeight ? live.videoHeight : 480;
        var mirrorCanvas = document.createElement('canvas');
        mirrorCanvas.width = mw; mirrorCanvas.height = mh;
        var mirrorCtx = mirrorCanvas.getContext('2d');
        var mirroredStream = mirrorCanvas.captureStream ? mirrorCanvas.captureStream(30) : null;
        if (mirrorCtx && mirroredStream && live) {
          captureState.stream.getAudioTracks().forEach(function (track) {
            try { mirroredStream.addTrack(track); } catch (e) { /* ignore */ }
          });
          captureState.mirrorCanvas = mirrorCanvas;
          var drawMirror = function () {
            if (!captureState || captureState.mirrorCanvas !== mirrorCanvas) return;
            mirrorCtx.save();
            mirrorCtx.translate(mw, 0);
            mirrorCtx.scale(-1, 1);
            mirrorCtx.drawImage(live, 0, 0, mw, mh);
            mirrorCtx.restore();
            captureState.mirrorFrame = requestAnimationFrame(drawMirror);
          };
          captureState.mirrorFrame = requestAnimationFrame(drawMirror);
          recordStream = mirroredStream;
        }
      } catch (e) { recordStream = captureState.stream; }
    }
    var chunks = [];
    var recorder;
    try { recorder = new MediaRecorder(recordStream); } catch (e) { finishCaptureVideo(''); return; }
    recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
    recorder.onstop = function () {
      var url = '';
      if (chunks.length) {
        try { url = URL.createObjectURL(new Blob(chunks, { type: chunks[0].type || 'video/webm' })); } catch (e) { url = ''; }
      }
      finishCaptureVideo(url);
    };
    captureState.mediaRecorder = recorder;
    try {
      recorder.start();
      if (startBtn) startBtn.disabled = true;
      if (stopBtn) stopBtn.disabled = false;
      if (status) status.textContent = '正在录制动作视频…完成动作后点击“停止录制”。';
    } catch (e) {
      finishCaptureVideo('');
    }
  }

  function stopCaptureRecording() {
    if (!captureState || !captureState.mediaRecorder) { finishCaptureVideo(''); return; }
    try {
      if (captureState.mediaRecorder.state !== 'inactive') captureState.mediaRecorder.stop();
      else finishCaptureVideo('');
    } catch (e) { finishCaptureVideo(''); }
  }

  function finishCaptureVideo(url) {
    if (!captureState) return;
    var n = captureState.n;
    var stream = captureState.stream;
    var recorder = captureState.mediaRecorder;
    var dialog = ensureCaptureDialog();
    mediaCounter.video += 1;
    var f = state.fields[n];
    f.evidence = 'mmse-item_' + pad(n) + '-video-' + pad(mediaCounter.video) + '.webm' + (url ? '' : '（模拟）');
    f.evidenceKind = 'video';
    f.evidenceUrl = url;
    f.mediaStatus = url ? '已录制并保存动作视频' : '已保存动作视频（示意：当前环境不支持录制）';
    syncGroupEvidence(n);
    state.dirty = true;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.onstop = null; recorder.stop(); } catch (e) { /* ignore */ }
    }
    stopMirrorCapture();
    stopStream(stream);
    captureState = null;
    try { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
    dialog.innerHTML = '';
    clearMediaError(n);
    revalidateIfShown();
    render();
  }


  function account() { return API ? apiAccount : ACCOUNTS[state.account]; }
  // 真实接口模式下按 editableFieldIds 做字段级权限控制（部分字段授权时其余字段只读）
  function canEditField(fieldId) {
    if (!canEdit()) return false;
    if (API) return !!apiEditable[fieldId];
    return true;
  }
  function canEdit() {
    return !apiSubmitting && account().visible && account().canAssess &&
      (state.status === 'DRAFT' || (state.status === 'RETURNED' && state.editing));
  }
  function canSubmit() {
    return !apiSubmitting && account().visible && account().canSubmit &&
      (state.status === 'DRAFT' || (state.status === 'RETURNED' && state.editing));
  }
  function isSerialGroup(sec) { return !!sec.serialGroup; }
  function isDoctorVideoOnlyItem(n) {
    if (PATIENT_FINAL || API) return false;
    var item = findItem(n);
    return !!(item && item.doctorVideoOnly);
  }
  function statusBadgeFor(status) {
    var map = { DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'], RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过'] };
    var entry = map[status] || ['', status];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }

  function answerDescriptor(f) {
    if (f.unable) return { answerState: 'UNABLE_TO_COMPLETE', value: null };
    if (f.answer.trim() !== '') return { answerState: 'ANSWERED', value: f.answer };
    return { answerState: 'UNANSWERED', value: null };
  }
  function scoreDescriptor(choice) {
    if (choice === 'ANSWERED:1') return { answerState: 'ANSWERED', value: 1 };
    if (choice === 'ANSWERED:0') return { answerState: 'ANSWERED', value: 0 };
    if (choice === 'UNABLE_TO_COMPLETE') return { answerState: 'UNABLE_TO_COMPLETE', value: null };
    return { answerState: 'UNANSWERED', value: null };
  }

  function summary() {
    var i, choice, descriptor;
    if (HAS_SCORE) {
      var scored = 0, scoreUnable = 0, scoreUnanswered = 0, ones = 0;
      for (i = 1; i <= 30; i++) {
        choice = state.fields[i].score;
        if (choice === 'UNANSWERED') scoreUnanswered++;
        else {
          scored++;
          if (choice === 'UNABLE_TO_COMPLETE') scoreUnable++;
          else if (choice === 'ANSWERED:1') ones++;
        }
      }
      return {
        done: scored, numeric: scored - scoreUnable, unable: scoreUnable, unanswered: scoreUnanswered,
        // 评分准则（总分 30 分）：“无法完成”按 0 分计；仅当 30 项全部已评时生成总分
        total: scored === 30 ? ones : null
      };
    }
    var recorded = 0, answerUnable = 0, answerMissing = 0;
    for (i = 1; i <= 30; i++) {
      // 医生端三步指令只保留执行视频：有视频即计为已记录
      if (isDoctorVideoOnlyItem(i)) {
        if (state.fields[i].evidence) recorded++;
        else answerMissing++;
        continue;
      }
      descriptor = answerDescriptor(state.fields[i]);
      if (descriptor.answerState === 'UNANSWERED') answerMissing++;
      else {
        recorded++;
        if (descriptor.answerState === 'UNABLE_TO_COMPLETE') answerUnable++;
      }
    }
    return { done: recorded, numeric: recorded - answerUnable, unable: answerUnable, unanswered: answerMissing, total: null };
  }

  function totalHint(s) {
    if (s.total !== null) {
      return '30 项均已评分' + (s.unable > 0 ? '（“无法完成”' + s.unable + ' 项按 0 分计）' : '') +
        '，合计 ' + s.total + ' / 30。总分由服务端规则生成，此处为本地预估。';
    }
    if (s.unanswered > 0) return '还有 ' + s.unanswered + ' 项未评：缺项不按 0 分计，不生成总分。';
    return '评分未完成，不生成总分。';
  }

  // 后端 MmseFields：仅 2.11–2.13 有 retries / repeat_presented，且 retries 仅在
  // repeat_presented=ANSWERED(true) 时适用（当前显示条件未满足会被 422 拒绝）。
  function retryLines(text) {
    return String(text || '').split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 5);
  }

  // ---------- T-020：真实接口模式（recordId 来自 URL） ----------
  function applyApiEffective(actions) {
    apiAccount.actions = actions || [];
    apiAccount.canAssess = apiAccount.actions.indexOf('ASSESS') >= 0;
    apiAccount.canSubmit = apiAccount.actions.indexOf('SUBMIT') >= 0;
  }
  function applyApiEditable(ids) {
    apiEditable = {};
    (ids || []).forEach(function (id) { apiEditable[id] = true; });
  }
  function applyApiDetail(detail) {
    state.status = detail.status || 'DRAFT';
    state.revision = typeof detail.revision === 'number' ? detail.revision : 0;
    state.editing = state.status === 'DRAFT' || state.status === 'RETURNED';
    var returnReview = detail.returnReview || {};
    state.returnReason = returnReview.reason || '';
    state.returnReviewer = returnReview.reviewedBy || '';
    if (detail.scaleVersion) apiScaleVersion = String(detail.scaleVersion);
    if (detail.ruleVersion) apiRuleVersion = String(detail.ruleVersion);
    applyApiEffective(detail.effectiveActions);
    applyApiEditable(detail.editableFieldIds);
    var fields = blankFields();
    (detail.answers || []).forEach(function (entry) {
      var m = /^mmse\.item_(\d+)\.(answer|retries|repeat_presented|evidence)$/.exec(entry.fieldId || '');
      if (!m) return;
      var f = fields[Number(m[1])];
      if (!f) return;
      if (m[2] === 'answer') {
        if (entry.answerState === 'UNABLE_TO_COMPLETE') f.unable = true;
        else if (entry.answerState === 'ANSWERED' && entry.value != null) f.answer = String(entry.value);
      } else if (m[2] === 'retries') {
        if (entry.answerState === 'ANSWERED' && Array.isArray(entry.value)) {
          f.retries = entry.value.join('\n');
          f.repeatPresented = true;
        }
      } else if (m[2] === 'repeat_presented') {
        if (entry.answerState === 'ANSWERED' && entry.value === true) f.repeatPresented = true;
      } else if (m[2] === 'evidence') {
        if (entry.answerState === 'ANSWERED' && entry.value != null) {
          f.evidence = String(entry.value);
          f.evidenceKind = 'image';
          f.evidenceUrl = apiEvidenceUrls[f.evidence] || '';
          f.mediaStatus = '已上传临摹附件';
        }
      }
    });
    (detail.scores || []).forEach(function (entry) {
      var m = /^mmse\.item_(\d+)\.score$/.exec(entry.fieldId || '');
      if (!m) return;
      var f = fields[Number(m[1])];
      if (!f) return;
      if (entry.answerState === 'UNABLE_TO_COMPLETE') f.score = 'UNABLE_TO_COMPLETE';
      else if (entry.answerState === 'ANSWERED' && (entry.value === 0 || entry.value === 1)) f.score = 'ANSWERED:' + entry.value;
      else f.score = 'UNANSWERED';
    });
    state.fields = fields;
    state.savedFields = clone(fields);
    state.dirty = false;
    if (fields[30] && fields[30].evidence && !fields[30].evidenceUrl) hydrateApiEvidence(fields[30].evidence);
  }
  function hydrateApiEvidence(attachmentId) {
    if (!API || !API.blobUrl || !attachmentId) return;
    if (apiEvidenceUrls[attachmentId]) return;
    API.blobUrl('/attachments/' + encodeURIComponent(attachmentId) + '/content').then(function (url) {
      apiEvidenceUrls[attachmentId] = url;
      if (state.fields[30] && state.fields[30].evidence === attachmentId) {
        state.fields[30].evidenceUrl = url;
        if (state.savedFields && state.savedFields[30]) state.savedFields[30].evidenceUrl = url;
        render();
      }
    }).catch(function () { /* keep uuid text fallback */ });
  }
  function apiFail(error) {
    state.feedback = { type: 'error', text: '请求失败：' + API.errorText(error) };
  }
  function disableApiWriteControls() {
    app.querySelectorAll('[name="intent"], [data-action="save-section"], [data-evidence-file]')
      .forEach(function (control) { control.disabled = true; });
  }
  function renderKeepingApiInputFocus() {
    var active = document.activeElement;
    var field = active && app.contains(active) && active.matches('[data-answer], [data-retries]')
      ? active : null;
    render();
    if (!field) return;
    var selector = field.hasAttribute('data-answer') ? 'data-answer' : 'data-retries';
    var next = app.querySelector('[' + selector + '="' + field.getAttribute(selector) + '"]');
    if (!next || next.disabled) return;
    next.focus({ preventScroll: true });
    if (field.selectionStart !== null) {
      next.setSelectionRange(field.selectionStart, field.selectionEnd, field.selectionDirection);
    }
  }
  function apiAcceptDraft(result, savedFields) {
    state.revision = result.revision;
    state.status = result.status || state.status;
    state.savedFields = savedFields;
    if (result.editableFieldIds) applyApiEditable(result.editableFieldIds);
    var pending = buildPayload();
    state.dirty = !!(pending.changes || pending.scoreChanges);
  }
  function apiSave(afterSave) {
    if (apiWriting) return;
    var request = buildPayload();
    if (!request.changes && !request.scoreChanges) {
      state.feedback = { type: 'info', text: '没有需要保存的修改。' };
      render();
      if (afterSave) afterSave();
      return;
    }
    var savedFields = clone(state.fields);
    apiWriting = true;
    disableApiWriteControls();
    API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) {
      apiAcceptDraft(result, savedFields);
      state.lastResponse = 'PATCH /api/scale-records/' + API.recordId + '/answers\n\nREQUEST\n' +
        JSON.stringify(request, null, 2) + '\n\nRESPONSE 200\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '草稿已保存：revision → ' + state.revision + '。' };
    }).catch(apiFail).finally(function () {
      apiWriting = false;
      renderKeepingApiInputFocus();
      if (afterSave && state.feedback.type === 'ok') afterSave();
    });
  }
  function apiUploadEvidence(file) {
    if (!API || !file || apiWriting) return;
    var f = state.fields[30];
    if (!/^image\/(png|jpeg)$/.test(file.type)) {
      f.mediaStatus = '格式不符：仅支持 PNG 或 JPEG 图片';
      state.feedback = { type: 'error', text: '上传失败：仅支持 PNG 或 JPEG 图片。' };
      render();
      return;
    }
    if (file.size > 1048576) {
      f.mediaStatus = '文件过大：图片不能超过 1 MiB';
      state.feedback = { type: 'error', text: '上传失败：图片大小不能超过 1 MiB。' };
      render();
      return;
    }
    f.mediaStatus = '正在上传临摹图片…';
    apiWriting = true;
    render();
    var fd = new FormData();
    fd.append('recordId', API.recordId);
    fd.append('file', file);
    API.upload('/attachments', fd).then(function (meta) {
      var attachmentId = meta && meta.attachmentId;
      if (!attachmentId) throw new Error('响应缺少 attachmentId');
      return API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', {
        expectedRevision: state.revision,
        changes: [{ fieldId: 'mmse.item_30.evidence', occurrenceKey: 'default', answerState: 'ANSWERED', value: attachmentId }]
      }).then(function (result) { return { meta: meta, result: result }; });
    }).then(function (out) {
      var id = out.meta.attachmentId;
      state.fields[30].evidence = id;
      state.fields[30].evidenceKind = 'image';
      state.fields[30].mediaStatus = '已上传临摹附件';
      var url = '';
      try { url = URL.createObjectURL(file); } catch (e) { url = ''; }
      apiEvidenceUrls[id] = url;
      state.fields[30].evidenceUrl = url;
      var savedFields = clone(state.savedFields);
      savedFields[30].evidence = id;
      apiAcceptDraft(out.result, savedFields);
      state.feedback = { type: 'ok', text: '临摹图片已上传并关联 mmse.item_30.evidence（附件 ' + id + '）。' };
    }).catch(function (error) {
      state.fields[30].mediaStatus = '上传失败：' + API.errorText(error);
      apiFail(error);
    }).finally(function () {
      apiWriting = false;
      renderKeepingApiInputFocus();
    });
  }
  function apiSubmit() {
    if (apiWriting) return;
    var request = buildPayload();
    var savedFields = clone(state.fields);
    apiWriting = true;
    apiSubmitting = true;
    render();
    var chain = Promise.resolve();
    if (request.changes || request.scoreChanges) {
      chain = API.patch('/scale-records/' + encodeURIComponent(API.recordId) + '/answers', request).then(function (result) {
        apiAcceptDraft(result, savedFields);
      });
    }
    chain.then(function () {
      return API.post('/scale-records/' + encodeURIComponent(API.recordId) + '/submissions', { expectedRevision: state.revision });
    }).then(function (result) {
      state.status = result.status || 'PENDING_REVIEW';
      state.submissionId = result.submissionId;
      state.revision = result.revision;
      state.editing = false;
      state.dirty = false;
      state.lastResponse = 'POST /api/scale-records/' + API.recordId + '/submissions\n\nRESPONSE 201\n' + JSON.stringify(result, null, 2);
      state.feedback = { type: 'ok', text: '已提交待复核：submissionId=' + result.submissionId + '，状态 PENDING_REVIEW，revision=' + state.revision + '。' };
      state.returnLink = { url: PATIENT_FINAL ? '/patients' : '/scales', label: PATIENT_FINAL ? '返回患者端' : '返回量表记录' };
    }).catch(apiFail).finally(function () {
      apiWriting = false;
      apiSubmitting = false;
      render();
    });
  }
  function loadApiRecord() {
    if (!API) return;
    apiLoading = true;
    apiError = '';
    var base = '/scale-records/' + encodeURIComponent(API.recordId);
    var patientReq = API.patientId
      ? API.get('/patients/' + encodeURIComponent(API.patientId)).catch(function () { return null; })
      : Promise.resolve(null);
    var meReq = API.get('/auth/me').catch(function () { return null; });
    var configReq = API.get(base + '/configuration').catch(function () { return null; });
    Promise.all([
      API.get(base),
      meReq,
      patientReq,
      configReq
    ]).then(function (results) {
      var detail = results[0] || {};
      var me = results[1];
      var patient = results[2];
      var config = results[3];
      if (me && me.displayName) apiAccount.label = me.displayName;
      apiDateLabel = API.assessedAt ? String(API.assessedAt).slice(0, 10) : '—';
      apiPatientLabel = patient
        ? (patient.name || '患者') + (patient.localNo ? ' · ' + patient.localNo : '')
        : (API.patientId ? '患者 ' + API.patientId : '—');
      apiFieldsById = {};
      apiHasEvidence = false;
      if (config && Array.isArray(config.fields)) {
        config.fields.forEach(function (f) {
          if (f && f.fieldId) apiFieldsById[f.fieldId] = f;
        });
        apiHasEvidence = !!apiFieldsById['mmse.item_30.evidence'];
      } else {
        apiHasEvidence = String(detail.scaleVersion || '') === '2';
      }
      applyApiDetail(detail);
      apiLoading = false;
      render();
    }).catch(function (error) {
      apiLoading = false;
      apiError = API.errorText(error);
      render();
    });
  }

  // 暂存/保存当前进度（PATCH /answers）：返回已退回状态时状态保持 RETURNED；草稿允许缺项
  function performDraftSave() {
    if (!canEdit()) return null;
    var request = buildPayload();
    if (!request.changes && !request.scoreChanges) return null;
    state.revision += 1;
    state.savedFields = clone(state.fields);
    state.dirty = false;
    var response = Object.assign(summaryFields(), { status: state.status, revision: state.revision });
    if (request.changes) response.answers = request.changes;
    if (request.scoreChanges) response.scores = request.scoreChanges;
    response.editableFieldIds = editableFieldIds();
    state.lastResponse = 'PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' +
      JSON.stringify(request, null, 2) + '\n\nRESPONSE 200\n' + JSON.stringify(response, null, 2);
    if (state.status === 'DRAFT' && state.revision > 0 && !readShared()) {
      // 草稿先不写入共享退回记录，避免覆盖复核页初始状态
    }
    if (state.status === 'RETURNED') {
      writeShared({
        status: 'RETURNED', revision: state.revision, submissionId: state.submissionId,
        returnReason: state.returnReason, returnReviewer: state.returnReviewer, history: state.history
      });
    }
    persistDraft();
    return response;
  }

  function buildPayload() {
    var payload = { expectedRevision: state.revision };
    var changes = [], scoreChanges = [];
    for (var n = 1; n <= 30; n++) {
      var cur = state.fields[n], old = state.savedFields[n];
      var p = pad(n);
      var curAns = answerDescriptor(cur), oldAns = answerDescriptor(old);
      if (curAns.answerState !== oldAns.answerState || curAns.value !== oldAns.value) {
        changes.push({ fieldId: 'mmse.item_' + p + '.answer', occurrenceKey: 'default', answerState: curAns.answerState, value: curAns.value });
      }
      if (n >= 11 && n <= 13) {
        if (API) {
          // 补练字段：repeat_presented 为显示条件控制项，retries 仅在 repeat_presented=ANSWERED(true) 时适用
          var curRep = !!cur.repeatPresented, oldRep = !!old.repeatPresented;
          if (curRep !== oldRep) {
            changes.push({
              fieldId: 'mmse.item_' + p + '.repeat_presented', occurrenceKey: 'default',
              answerState: curRep ? 'ANSWERED' : 'UNANSWERED', value: curRep ? true : null
            });
          }
          if (curRep && cur.retries !== old.retries) {
            var apiLines = retryLines(cur.retries);
            changes.push({
              fieldId: 'mmse.item_' + p + '.retries', occurrenceKey: 'default',
              answerState: apiLines.length ? 'ANSWERED' : 'UNANSWERED', value: apiLines.length ? apiLines : null
            });
          }
        } else if (cur.retries !== old.retries) {
          var lines = retryLines(cur.retries), oldLines = retryLines(old.retries);
          if (lines.length && !oldLines.length) {
            changes.push({ fieldId: 'mmse.item_' + p + '.repeat_presented', occurrenceKey: 'default', answerState: 'ANSWERED', value: true });
          }
          changes.push({ fieldId: 'mmse.item_' + p + '.retries', occurrenceKey: 'default', answerState: lines.length ? 'ANSWERED' : 'UNANSWERED', value: lines.length ? lines : null });
        }
      }
      if (HAS_SCORE && cur.score !== old.score) {
        var curScore = scoreDescriptor(cur.score);
        scoreChanges.push({ fieldId: 'mmse.item_' + p + '.score', occurrenceKey: 'default', answerState: curScore.answerState, value: curScore.value });
      }
    }
    if (API) {
      changes = changes.filter(function (item) {
        var id = item.fieldId;
        if (/\.repeat_presented$/.test(id)) return !!apiEditable[id];
        if (/\.retries$/.test(id)) return !!apiEditable[id] || !!apiEditable[id.replace(/\.retries$/, '.repeat_presented')];
        return !!apiEditable[id];
      });
      scoreChanges = scoreChanges.filter(function (item) { return apiEditable[item.fieldId]; });
    }
    if (changes.length) payload.changes = changes;
    if (scoreChanges.length) payload.scoreChanges = scoreChanges;
    return payload;
  }

  function summaryFields() {
    return { recordId: 'rec-01', scaleCode: 'MMSE', scaleVersion: '1', ruleVersion: 'ad-course-mmse-v1' };
  }

  // 后端 GET/PATCH 返回的可写字段清单（MMSE 使用 ASSESS；派生总分不可写）
  function editableFieldIds() {
    if (API) return Object.keys(apiEditable);
    if (!canEdit()) return [];
    var ids = [];
    for (var n = 1; n <= 30; n++) {
      var p = pad(n);
      ids.push('mmse.item_' + p + '.answer');
      ids.push('mmse.item_' + p + '.score');
      if (n >= 11 && n <= 13) {
        ids.push('mmse.item_' + p + '.repeat_presented');
        if (retryLines(state.fields[n].retries).length) ids.push('mmse.item_' + p + '.retries');
      }
    }
    return ids;
  }

  function statusBadgeHtml() {
    var map = {
      DRAFT: ['', '草稿'], PENDING_REVIEW: ['pending', '待复核'],
      RETURNED: ['returned', '已退回'], APPROVED: ['done', '已通过']
    };
    var entry = map[state.status] || ['', state.status];
    return '<span class="status ' + entry[0] + '">' + entry[1] + '</span>';
  }

  function pageHeadHtml(title, subtitle, right) {
    return '<div class="page-head"><div><h1 tabindex="-1">' + title + '</h1>' +
      (subtitle ? '<p class="subtitle">' + subtitle + '</p>' : '') + '</div>' + (right || '') + '</div>';
  }

  function topbarHtml() {
    var acc = account();
    // 侧栏内容与 GitHub main 最新版前端一致：患者端与医生工作台各自的导航、账号区和退出文案
    var nav;
    var brandText, accountName, accountRole, logoutText;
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
      '<div><span class="account-name">' + accountName + '</span>' +
      '<span class="account-role">' + accountRole + '</span></div>' +
      '<a class="nav-button" href="' + LOGIN_URL + '">' + icon('logout') + logoutText + '</a></div>';
  }

  function demoSummary(acc) {
    if (acc.key === 'zhang') {
      return HAS_SCORE
        ? '有效操作 READ / ASSESS / SUBMIT：已完成评分版，每题的评分控件直接写在原答旁边，可暂存草稿并提交待复核。'
        : '有效操作 READ / ASSESS / SUBMIT：未完成／未评分版，不显示评分模块，仅记录原始回答与观察。';
    }
    if (acc.key === 'staff_mmse') {
      return HAS_SCORE
        ? '有效操作 READ（MMSE 记录使用 ASSESS 而非 EDIT；该账号缺少 ASSESS，editableFieldIds 为空）：MMSE 施测与评分字段只读（rec-01 修订号 4）；绕过前端写入评分返回 403 FORBIDDEN。'
        : '有效操作 READ（MMSE 记录使用 ASSESS 而非 EDIT；该账号缺少 ASSESS，editableFieldIds 为空）：MMSE 施测记录字段只读（rec-01 修订号 4）。';
    }
    return '未获 rec-01 记录授权：读取与写入统一返回 404 NOT_FOUND（记录不存在或不可见），不显示任何患者或记录信息。';
  }

  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · READ / ASSESS / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ，无 ASSESS · MMSE 只读）'],
      ['li', 'li（家属 · 未获该记录授权）']
    ];
    return '<section class="notice mmse-demo" aria-label="演示控制">' +
      '<div class="row between"><label class="field" for="demo-account">演示账号' +
      '<select id="demo-account">' + options.map(function (entry) {
        return '<option value="' + entry[0] + '"' + (state.account === entry[0] ? ' selected' : '') + '>' + entry[1] + '</option>';
      }).join('') + '</select></label>' +
      '<div class="row">' +
      (HAS_SCORE && !acc.canAssess && acc.visible ? '<button type="button" class="link" data-action="bypass-score">模拟绕过前端写入评分 0（UC-03）</button>' : '') +
      '<button type="button" class="link" data-action="reset-demo">重置演示</button>' +
      '</div></div>' +
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
  }

  function profileHtml(acc) {
    var filler = API ? (acc.label || '当前账号') : (PATIENT_FINAL ? '患者自填（患者 · 示例一院）' : (acc.label + '（' + acc.key + '）'));
    var patientLabel = API ? (apiPatientLabel || '—') : '示例患者甲 · P-001';
    var dateLabel = API ? (apiDateLabel || '—') : '2026-12-16';
    var recordLabel = API ? API.recordId : 'rec-01';
    var versionLabel = API
      ? ('MMSE v' + (apiScaleVersion || '?') + ' · 规则版本 ' + (apiRuleVersion || '—'))
      : 'MMSE v1 · 规则版本 ad-course-mmse-v1';
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>' + escapeHtml(patientLabel) + '</dd></div>' +
      '<div><dt>评估日期</dt><dd>' + escapeHtml(dateLabel) + '</dd></div>' +
      '<div><dt>记录编号</dt><dd>' + escapeHtml(recordLabel) + '</dd></div>' +
      '<div><dt>量表版本</dt><dd>' + escapeHtml(versionLabel) + '</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + filler + '</dd></div>' +
      '</dl></section>';
  }

  // 未评分版：即刻记忆 / 延迟回忆的题项只留语音输入，不显示题面文字（真实接口模式不包含语音，改为文本输入与回读）
  function isVoiceOnly(item) {
    return !HAS_SCORE && !API && !!item.voiceOnly;
  }

  // 最终患者版（PATIENT_FINAL）：去掉所有面向开发者和医生的内容，题面/说明使用患者版文字
  function sectionInstruction(sec) {
    if (PATIENT_FINAL && sec.finalInstruction !== undefined) return sec.finalInstruction;
    if (!HAS_SCORE && sec.patientInstruction) return sec.patientInstruction;
    return sec.instruction || '';
  }
  function sectionTitle(sec) {
    return (PATIENT_FINAL && sec.finalTitle) ? sec.finalTitle : sec.title;
  }
  function sectionNavLabel(sec) {
    return (PATIENT_FINAL && sec.finalNavLabel) ? sec.finalNavLabel : sec.navLabel;
  }
  // 整节合并为一题提交的章节（即刻记忆 2.11–2.13、延迟回忆 2.19–2.21；患者版指令题也合并）
  function isGroupSection(sec) {
    if (HAS_SCORE) return !!sec.voiceGroup;
    return !!sec.voiceGroup || (PATIENT_FINAL && !!sec.finalVoiceGroup);
  }
  function itemQuestionText(item) {
    return (PATIENT_FINAL && item.patientText) ? item.patientText : item.text;
  }
  function itemInstructionText(item) {
    return (PATIENT_FINAL && item.patientInstruction !== undefined) ? item.patientInstruction : item.instruction;
  }
  function displayAnswerLabel(kind) {
    if (PATIENT_FINAL) return kind === 'sentence' ? '您的句子' : '您的回答';
    return answerLabel(kind);
  }
  function displayAnswerPlaceholder(kind) {
    if (!PATIENT_FINAL) return answerPlaceholder(kind);
    if (kind === 'observe') return '请输入或语音描述完成情况';
    if (kind === 'sentence') return '请写下您的句子';
    return '请输入您的回答，或点击“语音输入”录音';
  }

  // 未评分版：这些整节合并的题目共用同一个患者回答（键入或语音输入）
  function groupItemsFor(n) {
    if (HAS_SCORE) return [n];
    for (var i = 0; i < SECTIONS.length; i++) {
      var sec = SECTIONS[i];
      // 患者版连续减 7：5 次得数合并为一个连续作答（键入或语音输入共用同一回答）
      if (PATIENT_FINAL && sec.serialGroup) {
        for (var k = 0; k < sec.items.length; k++) {
          if (sec.items[k].n === n) return sec.items.map(function (it) { return it.n; });
        }
        continue;
      }
      if (!isGroupSection(sec)) continue;
      for (var j = 0; j < sec.items.length; j++) {
        if (sec.items[j].n === n) return sec.items.map(function (it) { return it.n; });
      }
    }
    return [n];
  }

  // 合并题的上传证据同步到同组其他题（如指令题 2.26–2.28 共用一段动作视频）
  function syncGroupEvidence(n) {
    var src = state.fields[n];
    groupItemsFor(n).forEach(function (g) {
      if (g === n) return;
      state.fields[g].evidence = src.evidence;
      state.fields[g].evidenceKind = src.evidenceKind;
      state.fields[g].evidenceUrl = src.evidenceUrl;
      state.fields[g].mediaStatus = src.mediaStatus;
    });
  }

  // 医生录音：按一下播放，播放中按一下暂停，再按一下继续
  var doctorAudioTimer = null;
  function stopDoctorAudioTimer() {
    if (doctorAudioTimer) { clearTimeout(doctorAudioTimer); doctorAudioTimer = null; }
  }
  function cancelDoctorAudio() {
    stopDoctorAudioTimer();
    if (typeof window !== 'undefined' && window.ADSpeech && typeof window.ADSpeech.stop === 'function') {
      try { window.ADSpeech.stop(); } catch (e) { /* ignore */ }
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    state.doctorAudio = null;
  }
  function toggleDoctorAudio(n) {
    var item = findItem(n);
    if (!item) return;
    var synth = (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null;
    var speechSvc = (typeof window !== 'undefined' && window.ADSpeech && typeof window.ADSpeech.pause === 'function') ? window.ADSpeech : null;
    var cur = state.doctorAudio;
    if (cur && cur.item === n) {
      if (!cur.paused) {
        cur.paused = true;
        stopDoctorAudioTimer();
        if (speechSvc) { try { speechSvc.pause(); } catch (e) { /* ignore */ } }
        else if (synth && typeof synth.pause === 'function') { try { synth.pause(); } catch (e) { /* ignore */ } }
      } else {
        cur.paused = false;
        if (speechSvc) { try { speechSvc.resume(); } catch (e) { /* ignore */ } }
        else if (synth && typeof synth.resume === 'function') { try { synth.resume(); } catch (e) { /* ignore */ } }
        if (cur.simulated) {
          doctorAudioTimer = setTimeout(function () {
            if (state.doctorAudio && state.doctorAudio.item === n) { state.doctorAudio = null; render(); }
          }, cur.remaining || 2000);
        }
      }
      render();
      return;
    }
    stopDoctorAudioTimer();
    // 评分版（医生）：播放患者录音（示例转写文本模拟）；其余页面：播放医生录音
    var text = HAS_SCORE
      ? (D.SPEECH.demoTranscript ? D.SPEECH.demoTranscript(n) : (item.doctorAudio || item.text))
      : (item.doctorAudio || item.text);
    state.doctorAudio = { item: n, paused: false, simulated: false, remaining: 0 };
    render();
    var result = D.SPEECH.tts(text, function () {
      if (state.doctorAudio && state.doctorAudio.item === n) {
        state.doctorAudio = null;
        render();
      }
    });
    if (!result.ok) {
      // 环境不支持浏览器语音：按字数模拟朗读时长，结束后自动复位
      state.doctorAudio.simulated = true;
      state.doctorAudio.remaining = Math.max(2000, Array.from(text).length * 400);
      doctorAudioTimer = setTimeout(function () {
        if (state.doctorAudio && state.doctorAudio.item === n) { state.doctorAudio = null; render(); }
      }, state.doctorAudio.remaining);
    }
  }
  function doctorAudioBtnHtml(n, idleLabel) {
    var cur = state.doctorAudio;
    var active = !!(cur && cur.item === n);
    var paused = active && cur.paused;
    var cls = 'mmse-doctor-audio' + (active ? (paused ? ' is-paused' : ' is-playing') : '');
    var icon = active && !paused
      ? '<span class="mmse-doctor-audio-pause" aria-hidden="true"></span>'
      : '<span class="mmse-doctor-audio-icon" aria-hidden="true"></span>';
    var baseLabel = idleLabel || '医生录音';
    var label = active ? (paused ? '继续' : '暂停') : baseLabel;
    return '<button type="button" class="' + cls + '" data-action="doctor-audio" data-item="' + n + '"' +
      ' aria-pressed="' + (active ? 'true' : 'false') + '" aria-label="' + (active ? (paused ? '继续播放' : '暂停播放') : '播放') + baseLabel + '">' +
      icon + label + '</button>';
  }

  // 评分版（医生）：患者录音音轨——播放示例患者语音（assets/patient-voice/*.webm），
  // 可拖动进度条 + 播放/暂停，旁边的「转文字」调用本地 faster-whisper 服务识别。
  var audioTrack = { item: null, time: 0, playing: false, src: '', audio: null };
  function patientVoice(n) {
    return D.PATIENT_VOICE && D.PATIENT_VOICE[n] ? D.PATIENT_VOICE[n] : null;
  }
  function trackDuration(n) {
    var audio = audioTrack.audio;
    if (audio && audioTrack.item === n && isFinite(audio.duration) && audio.duration > 0) return audio.duration;
    var voice = patientVoice(n);
    if (voice && voice.seconds) return voice.seconds;
    var text = D.SPEECH.demoTranscript ? (D.SPEECH.demoTranscript(n) || '') : '';
    return Math.max(3, Math.min(12, Math.ceil(Array.from(text).length / 2) + 1));
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.floor(sec + 0.001));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function refreshTrackNode(n) {
    var node = document.querySelector('.mmse-track[data-track="' + n + '"]');
    if (!node) return;
    var active = audioTrack.item === n;
    var dur = Number(node.dataset.duration) || trackDuration(n);
    var t = active ? Math.min(audioTrack.time, dur) : 0;
    var playing = active && audioTrack.playing;
    var pct = dur ? Math.min(100, t / dur * 100) : 0;
    var btn = node.querySelector('.mmse-track-toggle');
    var range = node.querySelector('.mmse-track-range');
    var label = node.querySelector('.mmse-track-time');
    if (btn) {
      btn.textContent = playing ? '❚❚' : '▶';
      btn.classList.toggle('is-playing', playing);
      btn.setAttribute('aria-label', playing ? '暂停患者录音' : '播放患者录音');
    }
    if (range) {
      range.value = String(t);
      range.style.setProperty('--p', pct.toFixed(1) + '%');
    }
    if (label) label.textContent = fmtClock(t) + ' / ' + fmtClock(Math.ceil(dur));
  }
  function ensureTrackAudio() {
    if (audioTrack.audio) return audioTrack.audio;
    var audio = new Audio();
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', function () {
      var n = audioTrack.item;
      if (n === null) return;
      var node = document.querySelector('.mmse-track[data-track="' + n + '"]');
      if (node && isFinite(audio.duration) && audio.duration > 0) node.dataset.duration = String(audio.duration);
      refreshTrackNode(n);
    });
    audio.addEventListener('timeupdate', function () {
      if (audioTrack.item === null) return;
      audioTrack.time = audio.currentTime;
      refreshTrackNode(audioTrack.item);
    });
    audio.addEventListener('ended', function () {
      var n = audioTrack.item;
      audioTrack.playing = false;
      audioTrack.time = 0;
      if (n !== null) refreshTrackNode(n);
    });
    audio.addEventListener('pause', function () {
      if (audioTrack.item === null) return;
      audioTrack.playing = false;
      refreshTrackNode(audioTrack.item);
    });
    audio.addEventListener('play', function () {
      if (audioTrack.item === null) return;
      audioTrack.playing = true;
      refreshTrackNode(audioTrack.item);
    });
    audioTrack.audio = audio;
    return audio;
  }
  function stopTrack() {
    var prev = audioTrack.item;
    if (audioTrack.audio) {
      try { audioTrack.audio.pause(); } catch (e) { /* ignore */ }
    }
    audioTrack.item = null; audioTrack.time = 0; audioTrack.playing = false;
    if (prev !== null) refreshTrackNode(prev);
  }
  function toggleTrack(n) {
    var voice = patientVoice(n);
    if (!voice) {
      state.feedback = { type: 'error', text: '2.' + n + ' 没有可播放的示例患者录音。' };
      render();
      return;
    }
    var audio = ensureTrackAudio();
    if (audioTrack.item === n && audioTrack.playing && !audio.paused) {
      audio.pause();
      audioTrack.playing = false;
      refreshTrackNode(n);
      return;
    }
    if (audioTrack.item !== n || audioTrack.src !== voice.src) {
      var prev = audioTrack.item;
      audio.pause();
      audio.src = voice.src;
      audioTrack.src = voice.src;
      audioTrack.item = n;
      audioTrack.time = 0;
      audioTrack.playing = false;
      if (prev !== null && prev !== n) refreshTrackNode(prev);
    }
    if (isFinite(audio.duration) && audio.duration > 0 && audio.currentTime >= audio.duration - 0.05) {
      try { audio.currentTime = 0; } catch (e) { /* ignore */ }
    }
    audioTrack.playing = true;
    var playing = audio.play();
    if (playing && playing.catch) playing.catch(function () {
      audioTrack.playing = false;
      refreshTrackNode(n);
    });
    refreshTrackNode(n);
  }
  function seekTrack(n, value) {
    var voice = patientVoice(n);
    var audio = ensureTrackAudio();
    var dur = trackDuration(n);
    var t = Math.max(0, Math.min(dur, isNaN(value) ? 0 : value));
    if (voice && (audioTrack.item !== n || audioTrack.src !== voice.src)) {
      var prev = audioTrack.item;
      audio.src = voice.src;
      audioTrack.src = voice.src;
      audioTrack.item = n;
      audioTrack.playing = false;
      if (prev !== null && prev !== n) refreshTrackNode(prev);
    }
    audioTrack.time = t;
    if (audioTrack.item === n) {
      try { audio.currentTime = t; } catch (e) { /* ignore */ }
    }
    refreshTrackNode(n);
  }
  function trackHtml(item) {
    var dur = Math.ceil(trackDuration(item.n));
    var active = audioTrack.item === item.n;
    var t = active ? Math.min(audioTrack.time, dur) : 0;
    var playing = active && audioTrack.playing;
    var pct = dur ? Math.min(100, t / dur * 100) : 0;
    var hasVoice = !!patientVoice(item.n);
    return '<div class="mmse-track" data-track="' + item.n + '" data-duration="' + dur + '">' +
      '<button type="button" class="mmse-track-toggle' + (playing ? ' is-playing' : '') + '" data-action="track-toggle" data-item="' + item.n + '"' +
      (hasVoice ? '' : ' disabled') +
      ' aria-label="' + (playing ? '暂停患者录音' : '播放患者录音') + '">' + (playing ? '❚❚' : '▶') + '</button>' +
      '<input type="range" class="mmse-track-range" min="0" max="' + dur + '" step="0.1" value="' + t.toFixed(1) + '" data-track-range="' + item.n + '"' +
      ' style="--p:' + pct.toFixed(1) + '%" aria-label="2.' + item.n + ' 患者录音进度">' +
      '<span class="mmse-track-time" data-track-time="' + item.n + '">' + fmtClock(t) + ' / ' + fmtClock(dur) + '</span>' +
      '</div>';
  }
  function transcribeBtnHtml(n) {
    var f = state.fields[n];
    var loading = f.sttStatus === 'loading';
    return '<button type="button" class="mmse-stt-btn' + (loading ? ' is-loading' : '') + '" data-action="transcribe" data-item="' + n + '"' +
      (loading ? ' disabled' : '') + '>' + (loading ? '转文字中…' : (f.sttStatus === 'done' ? '重新转文字' : '转文字')) + '</button>';
  }
  function scoredTranscriptHtml(n) {
    var f = state.fields[n];
    var p = pad(n);
    if (f.sttStatus === 'loading') {
      return '<p class="mmse-stt-text mmse-stt-loading" id="transcript-' + p + '" role="status">正在识别患者语音（faster-whisper）…</p>';
    }
    if (f.sttStatus === 'error') {
      return '<p class="mmse-stt-text mmse-stt-error" id="transcript-' + p + '" role="alert">语音识别失败：' + escapeHtml(f.sttError || '请重试') + '（点击「转文字」重试）</p>';
    }
    if (f.sttStatus === 'done') {
      return '<p class="mmse-stt-text" id="transcript-' + p + '">' + escapeHtml(f.rawTranscript || '（未识别到语音内容，请重试）') + '</p>' +
        '<p class="hint">患者语音由 faster-whisper 识别（示例患者录音）</p>';
    }
    return '<p class="mmse-stt-text mmse-stt-empty" id="transcript-' + p + '">点击「转文字」识别示例患者录音（faster-whisper）</p>';
  }
  function scoredVoiceBlockHtml(rep) {
    return '<div class="mmse-review-row"><span class="mmse-track-label">患者录音</span>' + trackHtml(rep) + transcribeBtnHtml(rep.n) + '</div>' +
      '<div class="mmse-stt"><span class="mmse-answer-kind">录音转文字</span>' + scoredTranscriptHtml(rep.n) + '</div>';
  }
  function transcribePatientVoice(n) {
    var f = state.fields[n];
    if (!HAS_SCORE || f.sttStatus === 'loading') return;
    var voice = patientVoice(n);
    if (!voice) {
      state.feedback = { type: 'error', text: '2.' + n + ' 没有可供识别的示例患者录音。' };
      render();
      return;
    }
    f.sttStatus = 'loading';
    f.sttError = '';
    render();
    fetch(voice.src, { cache: 'no-store' }).then(function (response) {
      if (!response.ok) throw new Error('无法读取示例患者录音（HTTP ' + response.status + '）');
      return response.blob();
    }).then(function (blob) {
      return new Promise(function (resolve) {
        D.SPEECH.stt(blob, n, function (err, text) { resolve({ err: err, text: text || '' }); });
      });
    }).then(function (result) {
      if (result.err) {
        f.sttStatus = 'error';
        f.sttError = result.err.message || '语音识别失败';
        render();
        return;
      }
      f.rawTranscript = result.text || '';
      f.sttStatus = 'done';
      f.sttError = '';
      render();
    }).catch(function (error) {
      f.sttStatus = 'error';
      f.sttError = (error && error.message) || '无法读取示例患者录音';
      render();
    });
  }

  // 语音输入是否可用：演示模式看 canEdit()；真实接口模式按该字段（或题组各题）answer 授权
  function voiceInputEditable(n) {
    if (!canEdit()) return false;
    if (!API) return true;
    var group = groupItemsFor(n);
    for (var i = 0; i < group.length; i++) {
      if (!apiEditable['mmse.item_' + pad(group[i]) + '.answer']) return false;
    }
    return true;
  }

  function voiceBtnHtml(item, f) {
    // 患者语音输入在演示模式与真实接口模式均可用：录音→本地 faster-whisper 识别→回填原答并随原答保存；
    // 真实接口模式按字段授权决定是否可点（T-018 暂不保存语音文件本身）。
    var editable = voiceInputEditable(item.n);
    var dis = editable ? '' : ' disabled';
    return '<button type="button" class="button mmse-voice-btn' + (HAS_SCORE ? '' : ' mmse-wx-voice-btn') + (f.recording ? ' is-recording' : '') +
      '" data-action="voice" data-item="' + item.n + '"' + dis + '>' +
      (HAS_SCORE ? '' : '<svg class="mmse-wx-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>') +
      (f.recording ? '停止录音' : '语音输入') + '</button>';
  }

  // 2.11–2.13 补练（repeat_presented 控制 + retries 第 2–6 遍记录，最多 5 行）
  function practiceBlockHtml(item, f) {
    if (item.kind !== 'retry') return '';
    var p = pad(item.n);
    if (API) {
      var repField = 'mmse.item_' + p + '.repeat_presented';
      var retField = 'mmse.item_' + p + '.retries';
      var canRep = canEditField(repField) || canEditField(retField);
      var retDis = (f.repeatPresented && canRep) ? '' : ' disabled';
      return '<div class="mmse-retries" id="practice-' + p + '">' +
        '<label class="mmse-practice-check"><input type="checkbox" data-repeat="' + item.n + '"' +
        (f.repeatPresented ? ' checked' : '') + (canRep ? '' : ' disabled') + '> 已实际重复呈现（第 2–6 遍）</label>' +
        '<span class="mmse-answer-kind">补练呈现记录（第 2–6 遍）</span>' +
        '<textarea data-retries="' + item.n + '" placeholder="首遍未完全答出时，逐行记录第 2–6 遍复述（每行一遍，最多 5 遍，不计分）"' + retDis + '>' + escapeHtml(f.retries) + '</textarea>' +
        (f.repeatPresented ? '' : '<p class="hint">先勾选“已实际重复呈现”，满足后端显示条件后可填写补练记录。</p>') +
        '</div>';
    }
    return HAS_SCORE
      ? '<div class="mmse-retries"><span class="mmse-answer-kind">补练呈现记录（第 2–6 遍）</span>' +
        '<textarea data-retries="' + item.n + '" placeholder="可选：首遍未完全答出时，按实际呈现顺序记录第 2–6 遍复述（每行一遍，最多 5 遍，不计分）"' + (canEdit() ? '' : ' disabled') + '>' + escapeHtml(f.retries) + '</textarea></div>'
      : '';
  }

  // 未评分版：临摹题（2.30）用「备忘录」式画布作答——鼠标、手指或触控笔直接绘画
  var drawPads = {};
  var alertDialog = null;
  function drawPadHtml(item, f) {
    var p = pad(item.n);
    return (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">受试者临摹作答</span>') +
      '<div class="mmse-draw" id="answer-' + p + '">' +
      '<div class="mmse-draw-toolbar">' +
      (PATIENT_FINAL ? '' : '<span class="hint">按住鼠标或手指，照着题图在这里绘画</span>') +
      '<div class="row">' +
      '<button type="button" class="button mmse-draw-btn" data-action="draw-undo" data-item="' + item.n + '"' + (canEdit() ? '' : ' disabled') + '>撤销</button>' +
      '<button type="button" class="button mmse-draw-btn" data-action="draw-clear" data-item="' + item.n + '"' + (canEdit() ? '' : ' disabled') + '>清空</button>' +
      '</div></div>' +
      '<canvas class="mmse-draw-canvas" data-draw="' + item.n + '" width="960" height="420" aria-label="2.' + item.n + ' 临摹画布"></canvas>' +
      '</div>';
  }

  function canvasPoint(canvas, ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) * canvas.width / rect.width,
      y: (ev.clientY - rect.top) * canvas.height / rect.height
    };
  }

  function commitDrawing(n, canvas) {
    var f = state.fields[n];
    var dataUrl = '';
    try { dataUrl = canvas.toDataURL('image/png'); } catch (e) { dataUrl = ''; }
    f.drawing = dataUrl;
    f.answer = dataUrl ? '手绘临摹图形（已保存）' : '';
    state.dirty = true;
    clearAnswerError(n);
    revalidateIfShown();
    updateDerived();
  }

  function bindDrawCanvas(canvas, n) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    var drawing = false;
    function start(ev) {
      if (!canEdit()) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      ev.preventDefault();
      drawing = true;
      var pt = canvasPoint(canvas, ev);
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      if (!drawPads[n]) drawPads[n] = { history: [] };
      drawPads[n].history.push(state.fields[n].drawing || '');
      ctx.strokeStyle = '#142139';
      ctx.fillStyle = '#142139';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
    }
    function move(ev) {
      if (!drawing) return;
      ev.preventDefault();
      var pt = canvasPoint(canvas, ev);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    }
    function end(ev) {
      if (!drawing) return;
      drawing = false;
      try { if (ev && ev.pointerId !== undefined) canvas.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      commitDrawing(n, canvas);
    }
    canvas.addEventListener('pointerdown', start);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', function (ev) {
      if (drawing && ev.pointerType === 'mouse' && ev.buttons === 0) end(ev);
    });
  }

  function initDrawPads() {
    var canvases = app.querySelectorAll('canvas[data-draw]');
    for (var i = 0; i < canvases.length; i++) {
      var canvas = canvases[i];
      if (canvas.dataset.bound === '1') continue;
      canvas.dataset.bound = '1';
      var n = Number(canvas.dataset.draw);
      bindDrawCanvas(canvas, n);
      if (state.fields[n] && state.fields[n].drawing) {
        (function (cv, dataUrl) {
          var img = new Image();
          img.onload = function () {
            try { cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); } catch (e) { /* ignore */ }
          };
          img.src = dataUrl;
        })(canvas, state.fields[n].drawing);
      }
    }
  }

  // 未评分版：即刻记忆 / 延迟回忆合并为一张答题卡（医生录音 + 键入或语音回答，不列小题）
  function voiceGroupHtml(sec) {
    var rep = sec.items[0];
    var last = sec.items[sec.items.length - 1];
    var p = pad(rep.n);
    var f = state.fields[rep.n];
    var editable = canEdit();
    var groupAnswerEditable = API
      ? sec.items.every(function (it) { return canEditField('mmse.item_' + pad(it.n) + '.answer'); })
      : editable;
    var dis = groupAnswerEditable ? '' : ' disabled';
    var ansDis = (!groupAnswerEditable || f.unable) ? ' disabled' : '';
    var ids = sec.items.map(function (it) { return it.n; }).join(',');
    var range = '2.' + rep.n + (last.n !== rep.n ? '–2.' + last.n : '');
    var stepsText = (PATIENT_FINAL && sec.finalStepsText) ? sec.finalStepsText : '';
    var mediaHtml = rep.video ? mediaBlockHtml(rep, 'video') : '';
    var groupPlaceholder = PATIENT_FINAL ? '请输入您的回答，或点击“语音输入”录音' : '键入患者回答，或点击“语音输入”录音';
    return '<div class="question mmse-item mmse-voice-group" id="item-' + p + '">' +
      '<div class="mmse-item-head"><h3><span class="question-index">' + range + '</span>' +
      (sec.hasDoctorAudio ? doctorAudioBtnHtml(rep.n) : '') +
      (stepsText ? escapeHtml(stepsText) : '') + '</h3>' +
      (stepsText
        ? '<div class="row"><button type="button" class="link mmse-tts" data-action="speak" data-item="' + rep.n + '">朗读题目</button></div>'
        : '') + '</div>' +
      (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">' + displayAnswerLabel('raw') + '</span>') +
      '<div class="mmse-answer-line mmse-voice-group-answer" id="answer-' + p + '">' +
      '<input type="text" data-answer="' + rep.n + '" data-group="' + ids + '" value="' + escapeHtml(f.answer) + '"' +
      ' placeholder="' + groupPlaceholder + '"' + ansDis + '>' +
      (PATIENT_FINAL
        ? '<label class="mmse-unable"><input type="checkbox" data-unable="' + rep.n + '" data-group="' + ids + '"' + (f.unable ? ' checked' : '') + dis + '> 无法完成</label>'
        : '') +
      voiceBtnHtml(rep, f) + '</div>' +
      '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>' +
      voiceInfoHtml(rep, f) + mediaHtml +
      '</div>';
  }

  // 评分版（医生）：即刻记忆 / 延迟回忆与患者版一致，三个问题合并为一张题卡；
  // 共用一个患者录音与录音转文字，三个 1 分评分项仍分别对应 mmse.item_11–13 / 19–21.score。
  function scoredVoiceGroupHtml(sec) {
    var rep = sec.items[0];
    var last = sec.items[sec.items.length - 1];
    var p = pad(rep.n);
    var editable = canEdit();
    var range = '2.' + rep.n + (last.n !== rep.n ? '–2.' + last.n : '');
    var groupTitle = sec.id === 'section-2' ? '复述三样东西' : (sec.id === 'section-4' ? '回忆刚才的三样东西' : sec.navLabel);
    var scoreRows = sec.items.map(function (item) {
      var ip = pad(item.n);
      var f = state.fields[item.n];
      var scoreDis = canEditField('mmse.item_' + ip + '.score') ? '' : ' disabled';
      var segs = SCORE_OPTIONS.map(function (entry) {
        return '<label class="mmse-seg"><input type="radio" name="score-' + ip + '" value="' + entry[0] + '" data-score="' + item.n + '"' +
          (f.score === entry[0] ? ' checked' : '') + scoreDis + '>' + entry[1] + '</label>';
      }).join('');
      var answerText = f.unable ? '无法完成' : (f.answer.trim() ? f.answer : '未填');
      var apiAnswer = API
        ? '<div class="mmse-api-answer-line"><span class="mmse-answer-kind">患者原答</span><span class="mmse-api-answer-text">' + escapeHtml(answerText) + '</span></div>'
        : '';
      return '<div class="mmse-item mmse-group-score-row" id="item-' + ip + '">' +
        '<div class="mmse-group-score-head"><span class="question-index">2.' + item.n + '</span>' + escapeHtml(item.text) + '</div>' +
        apiAnswer +
        '<div class="mmse-inline-score" id="score-' + ip + '" role="group" aria-label="2.' + item.n + ' 评定者评分" aria-describedby="score-' + ip + '-error">' +
        '<span class="mmse-score-label">评分</span><div class="mmse-segmented">' + segs + '</div></div>' +
        '<p class="field-error mmse-inline-error" id="score-' + ip + '-error" hidden></p>' +
        practiceBlockHtml(item, f) +
        '</div>';
    }).join('');
    var mediaBlock = API
      ? ((rep.video && !apiHasEvidence) ? '' : (rep.video ? mediaBlockHtml(rep, 'video') : ''))
      : '<div class="mmse-review-block" id="answer-' + p + '">' +
        scoredVoiceBlockHtml(rep) +
        '</div>';
    return '<div class="question mmse-item mmse-voice-group mmse-scored-group" id="group-' + sec.id + '">' +
      '<div class="mmse-item-head"><h3><span class="question-index">' + range + '</span>' + escapeHtml(groupTitle) + '</h3>' +
      '<div class="row">' +
      (PATIENT_FINAL ? '' : '<button type="button" class="link mmse-tts" data-action="speak" data-item="' + rep.n +
        '" data-speak-text="' + escapeHtml(groupTitle + '：' + sec.items.map(function (item) { return item.text; }).join('、')) + '">朗读题目</button>') +
      '</div></div>' +
      (rep.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(rep.hint) + '</p>' : '') +
      mediaBlock +
      '<div class="mmse-group-scores">' + scoreRows + '</div>' +
      '</div>';
  }

  // 连续减 7（2.14–2.18）：合成一组，组头只显示并朗读一次完整指导语；
  // 医生端保留「第 1 次得数」到「第 5 次得数」五个输入格，逐项记录并评分。
  function serialInstruction(sec) {
    if (PATIENT_FINAL) return sec.finalInstruction || sec.patientInstruction || sec.instruction || '';
    if (!HAS_SCORE && sec.patientInstruction) return sec.patientInstruction;
    return sec.instruction || '';
  }

  function serial7GroupHtml(sec) {
    var rep = sec.items[0];
    var last = sec.items[sec.items.length - 1];
    var p = pad(rep.n);
    var editable = canEdit();
    var dis = editable ? '' : ' disabled';
    var instruction = serialInstruction(sec);
    var range = '2.' + rep.n + '–' + (last.n !== rep.n ? '2.' + last.n : '2.' + rep.n);
    // 患者版：合并为一个题，患者连续进行（一个回答，可语音输入或键盘输入）
    if (PATIENT_FINAL) {
      var pf = state.fields[rep.n];
      var groupIds = sec.items.map(function (item) { return item.n; }).join(',');
      var pfEditable = API
        ? sec.items.every(function (it) { return canEditField('mmse.item_' + pad(it.n) + '.answer'); })
        : editable;
      var ansDis = (!pfEditable || pf.unable) ? ' disabled' : '';
      return '<div class="question mmse-item mmse-serial-group mmse-serial-single" id="serial-group-14">' +
        '<div class="mmse-item-head"><h3><span class="question-index">' + range + '</span>连续减 7</h3>' +
        '<div class="row"><button type="button" class="link mmse-tts" data-action="speak" data-item="' + rep.n +
        '" data-speak-text="' + escapeHtml(instruction) + '">朗读指导语</button></div></div>' +
        '<div class="mmse-instruction mmse-serial-instruction"><p>' + escapeHtml(instruction) + '</p></div>' +
        '<p class="hint mmse-serial-hint">可以点击“语音输入”连续说出每次得数，也可以在输入框里用键盘填写；一直算完（医生说“停”）为止。</p>' +
        '<div class="mmse-answer-line mmse-serial-answer" id="answer-' + p + '">' +
        '<input type="text" data-answer="' + rep.n + '" data-group="' + groupIds + '" value="' + escapeHtml(pf.answer) +
        '" placeholder="请输入连续减 7 的每次得数，或点击“语音输入”录音"' + ansDis + '>' +
        '<label class="mmse-unable"><input type="checkbox" data-unable="' + rep.n + '" data-group="' + groupIds + '"' +
        (pf.unable ? ' checked' : '') + (pfEditable ? '' : ' disabled') + '> 无法完成</label>' +
        voiceBtnHtml(rep, pf) + '</div>' +
        '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>' +
        voiceInfoHtml(rep, pf) +
        '</div>';
    }
    var rows = sec.items.map(function (item, idx) {
      var n = item.n, ip = pad(n);
      var f = state.fields[n];
      var label = item.attemptLabel || ('第 ' + (idx + 1) + ' 次得数');
      var rowAnsEditable = canEditField('mmse.item_' + ip + '.answer');
      var rowScoreEditable = canEditField('mmse.item_' + ip + '.score');
      var rowAnsDis = (!rowAnsEditable || (!HAS_SCORE && f.unable)) ? ' disabled' : '';
      var rowDis = rowAnsEditable ? '' : ' disabled';
      var rowScoreDis = rowScoreEditable ? '' : ' disabled';
      var inputHtml = '<input type="text" data-answer="' + n + '" value="' + escapeHtml(f.answer) + '" placeholder="' +
        (PATIENT_FINAL ? '请输入得数' : '记录受试者实际报出的数') + '"' + rowAnsDis + '>';
      if (HAS_SCORE) {
        var segs = SCORE_OPTIONS.map(function (entry) {
          return '<label class="mmse-seg"><input type="radio" name="score-' + ip + '" value="' + entry[0] + '" data-score="' + n + '"' +
            (f.score === entry[0] ? ' checked' : '') + rowScoreDis + '>' + entry[1] + '</label>';
        }).join('');
        return '<div class="mmse-item mmse-serial-row" id="item-' + ip + '">' +
          '<div class="mmse-serial-head"><span class="question-index">2.' + n + '</span><strong>' + escapeHtml(label) + '</strong></div>' +
          '<div class="mmse-answer-line mmse-serial-answer" id="answer-' + ip + '">' + inputHtml + '</div>' +
          '<p class="field-error mmse-inline-error" id="answer-' + ip + '-error" hidden></p>' +
          '<div class="mmse-inline-score" id="score-' + ip + '" role="group" aria-label="2.' + n + ' 评定者评分" aria-describedby="score-' + ip + '-error">' +
          '<span class="mmse-score-label">评分</span><div class="mmse-segmented">' + segs + '</div></div>' +
          '<p class="field-error mmse-inline-error" id="score-' + ip + '-error" hidden></p>' +
          '</div>';
      }
      return '<div class="mmse-item mmse-serial-row" id="item-' + ip + '">' +
        '<div class="mmse-serial-head"><span class="question-index">2.' + n + '</span><strong>' + escapeHtml(label) + '</strong></div>' +
        (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">受试者原始回答</span>') +
        '<div class="mmse-answer-line mmse-serial-answer" id="answer-' + ip + '">' + inputHtml +
        '<label class="mmse-unable"><input type="checkbox" data-unable="' + n + '"' + (f.unable ? ' checked' : '') + rowDis + '> 无法完成</label>' +
        voiceBtnHtml(item, f) + '</div>' +
        '<p class="field-error mmse-inline-error" id="answer-' + ip + '-error" hidden></p>' +
        voiceInfoHtml(item, f) +
        '</div>';
    }).join('');
    return '<div class="question mmse-item mmse-serial-group" id="serial-group-14">' +
      '<div class="mmse-item-head"><h3><span class="question-index">' + range + '</span>连续减 7</h3>' +
      '<div class="row"><button type="button" class="link mmse-tts" data-action="speak" data-item="' + rep.n +
      '" data-speak-text="' + escapeHtml(instruction) + '">朗读指导语</button></div></div>' +
      '<div class="mmse-instruction mmse-serial-instruction"><p>' + escapeHtml(instruction) + '</p></div>' +
      (HAS_SCORE && !API
        ? '<div class="mmse-review-block" id="serial-audio-' + p + '">' +
          scoredVoiceBlockHtml(rep) + '</div>'
        : '') +
      (!PATIENT_FINAL && API ? '' : '<p class="hint mmse-serial-hint">' + (PATIENT_FINAL
        ? '按医生要求依次填写每次算出的得数（可点击“语音输入”说出每次得数）；医生口头说“停”后，剩余项可以留空。'
        : '逐项 1 分：第 1 次以 100−7=93 判定；之后按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83，第一步 0 分、第二步 1 分）。医生口头说“停”后，未报的项可留空并先保存草稿。') + '</p>') +
      '<div class="mmse-serial-rows">' + rows + '</div>' +
      '</div>';
  }

  function itemHtml(item) {
    var p = pad(item.n);
    var f = state.fields[item.n];
    var editable = canEdit();
    var answerEditable = canEditField('mmse.item_' + p + '.answer');
    var scoreEditable = canEditField('mmse.item_' + p + '.score');
    var dis = editable ? '' : ' disabled';
    var scoreDis = scoreEditable ? '' : ' disabled';
    var unableDis = answerEditable ? '' : ' disabled';
    var ansDis = (!answerEditable || f.unable) ? ' disabled' : '';
    var kind = item.kind || 'raw';
    // 医生端三步指令（2.26–2.28）：演示模式删除患者录音和输入只保留视频；
    // 真实接口模式不包含视频，改为实际观察文本录入/回读 + 评分。
    if (!PATIENT_FINAL && item.doctorVideoOnly && !API) {
      var vScoreHtml = '';
      if (HAS_SCORE) {
        var vSegs = SCORE_OPTIONS.map(function (entry) {
          return '<label class="mmse-seg"><input type="radio" name="score-' + p + '" value="' + entry[0] + '" data-score="' + item.n + '"' +
            (f.score === entry[0] ? ' checked' : '') + dis + '>' + entry[1] + '</label>';
        }).join('');
        vScoreHtml = '<div class="mmse-review-score"><div class="mmse-inline-score" id="score-' + p + '" role="group" aria-label="2.' + item.n + ' 评定者评分" aria-describedby="score-' + p + '-error">' +
          '<span class="mmse-score-label">评分</span><div class="mmse-segmented">' + vSegs + '</div></div></div>' +
          '<p class="field-error mmse-inline-error" id="score-' + p + '-error" hidden></p>';
      }
      var vMedia = mediaBlockHtml(item, 'video');
      return '<div class="question mmse-item" id="item-' + p + '">' +
        '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + escapeHtml(itemQuestionText(item)) + '</h3>' +
        '<div class="row"></div></div>' +
        (HAS_SCORE && item.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
        '<p class="hint mmse-video-only-hint">' + (HAS_SCORE ? '三步指令医生端仅保留患者执行视频，请观看视频后逐项评分。' : '三步指令仅上传并查看患者执行视频。') + '</p>' +
        vMedia + vScoreHtml +
        '</div>';
    }
    var useTextarea = kind === 'sentence' || kind === 'draw';
    var fieldHint = HAS_SCORE
      ? 'mmse.item_' + p + '.answer · mmse.item_' + p + '.score'
      : 'mmse.item_' + p + '.answer' + (kind === 'retry' ? ' · mmse.item_' + p + '.retries' : '') + (item.evidence ? ' · mmse.item_30.evidence' : '');

    var inputHtml = useTextarea
      ? '<textarea data-answer="' + item.n + '" placeholder="' + displayAnswerPlaceholder(kind) + '"' + ansDis + '>' + escapeHtml(f.answer) + '</textarea>'
      : '<input type="text" data-answer="' + item.n + '" value="' + escapeHtml(f.answer) + '" placeholder="' + displayAnswerPlaceholder(kind) + '"' + ansDis + '>';

    var scoreHtml = '';
    if (HAS_SCORE) {
      var segs = SCORE_OPTIONS.map(function (entry) {
        return '<label class="mmse-seg"><input type="radio" name="score-' + p + '" value="' + entry[0] + '" data-score="' + item.n + '"' +
          (f.score === entry[0] ? ' checked' : '') + scoreDis + '>' + entry[1] + '</label>';
      }).join('');
      scoreHtml = '<div class="mmse-inline-score" id="score-' + p + '" role="group" aria-label="2.' + item.n + ' 评定者评分" aria-describedby="score-' + p + '-error">' +
        '<span class="mmse-score-label">评分</span><div class="mmse-segmented">' + segs + '</div></div>';
    }

    var errorHtml = HAS_SCORE
      ? '<p class="field-error mmse-inline-error" id="score-' + p + '-error" hidden></p>'
      : '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>';

    var voiceBtn = voiceBtnHtml(item, f);

    var voiceOnly = isVoiceOnly(item);
    var doctorAudioBtn = voiceOnly ? doctorAudioBtnHtml(item.n) : '';
    var drawPad = !HAS_SCORE && kind === 'draw' && !API;

    // 评分版（医生）：演示模式显示患者录音（示例音频）+ 转文字；真实接口模式只显示当前原答（2.26–2.28 保留实际观察录入）。
    var reviewBlock = '';
    if (HAS_SCORE) {
      if (API) {
        var apiAnswerText = f.unable ? '无法完成' : (f.answer.trim() ? f.answer : '未填');
        var apiAnswerBlock;
        if (item.n >= 26 && item.n <= 28) {
          apiAnswerBlock = '<span class="mmse-answer-kind">实际观察</span>' +
            '<div class="mmse-answer-line mmse-observation-line" id="answer-' + p + '">' +
            '<input type="text" data-answer="' + item.n + '" value="' + escapeHtml(f.answer) + '" placeholder="记录受试者实际观察到的完成情况"' + ansDis + '></div>' +
            '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>';
        } else {
          apiAnswerBlock = '<div class="mmse-api-answer" id="answer-' + p + '">' +
            '<span class="mmse-answer-kind">患者原答</span>' +
            '<p class="mmse-api-answer-text">' + escapeHtml(apiAnswerText) + '</p></div>';
        }
        reviewBlock = apiAnswerBlock + '<div class="mmse-review-score">' + scoreHtml + '</div>' + errorHtml;
      } else if (kind === 'draw') {
        reviewBlock = '<div class="mmse-review-score">' + scoreHtml + '</div>' + errorHtml;
      } else {
        reviewBlock = '<div class="mmse-review-block" id="answer-' + p + '">' +
          scoredVoiceBlockHtml(item) +
          '</div>' +
          '<div class="mmse-review-score">' + scoreHtml + '</div>' + errorHtml;
      }
    }

    var answerLine = drawPad
      ? drawPadHtml(item, f) + errorHtml
      : voiceOnly
        ? '<div class="mmse-answer-line mmse-voice-only" id="answer-' + p + '">' + voiceBtn + '</div>' + errorHtml + voiceInfoHtml(item, f)
        : HAS_SCORE
          ? reviewBlock
          : (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">' + displayAnswerLabel(kind) + '</span>') +
            '<div class="mmse-answer-line" id="answer-' + p + '">' + inputHtml +
            '<label class="mmse-unable"><input type="checkbox" data-unable="' + item.n + '"' + (f.unable ? ' checked' : '') + unableDis + '> 无法完成</label>' +
            voiceBtn + scoreHtml + '</div>' + errorHtml + voiceInfoHtml(item, f);

    var retryHtml = practiceBlockHtml(item, f);

    var mediaHtml = '';
    if (item.evidence) mediaHtml = (HAS_SCORE || API) ? mediaBlockHtml(item, 'image') : '';
    else if (item.video) mediaHtml = mediaBlockHtml(item, 'video');

    // 未评分版：语言与命名题（2.22 手表 / 2.23 铅笔）在题面上方展示实物图
    var photoHtml = (!HAS_SCORE && item.photo)
      ? '<div class="mmse-object-photo' + (item.photo === 'watch' ? ' is-watch' : '') + '">' +
        (item.photo === 'watch' ? WATCH_SVG : PENCIL_SVG) + '</div>'
      : '';

    // 最终患者版：2.24 的句子改为“医生录音”播放，不再直接显示文字
    var stimulusHtml;
    if (item.stimulus) {
      if (PATIENT_FINAL && item.doctorAudio) {
        stimulusHtml = '<div class="mmse-doctor-line">' + doctorAudioBtnHtml(item.n) + '</div>';
      } else {
        stimulusHtml = '<p class="mmse-stimulus">' + (PATIENT_FINAL ? '' : '评定者朗读：') + escapeHtml(item.stimulus) + '</p>';
      }
    } else {
      stimulusHtml = '';
    }
    var cardHtml = item.textcard
      ? (PATIENT_FINAL
        ? '<div class="mmse-textcard"><b>' + escapeHtml(item.textcard) + '</b><span class="hint">请念出这句话，并照着它的意思去做</span></div>'
        : '<div class="mmse-textcard"><span class="hint">文字卡 · 来源 ' + escapeHtml(item.textcardSource || 'SRC-01 p15') + '</span>' +
          '<b>' + escapeHtml(item.textcard) + '</b><span class="hint">请受试者念一念，并按这句话的意思去做</span></div>')
      : '';
    var figureHtml = item.figure
      ? (PATIENT_FINAL
        ? '<div class="mmse-textcard">' + PENTAGON_SVG + '<span class="hint">请照着这个样子画下来</span></div>'
        : '<div class="mmse-textcard"><span class="hint">题图 · 来源 SRC-01 p15</span>' + PENTAGON_SVG +
          '<span class="hint">请受试者照着这个样子画下来（10 个角、2 个五边形交叉、交集为四边形）</span></div>')
      : '';

    var qText = itemQuestionText(item);
    var qInstruction = itemInstructionText(item);

    return '<div class="question mmse-item" id="item-' + p + '">' +
      (qInstruction && !PATIENT_FINAL ? '<div class="mmse-instruction" style="margin-bottom:10px"><p>' + escapeHtml(qInstruction) + '</p></div>' : '') +
      '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + (voiceOnly ? doctorAudioBtn : escapeHtml(qText)) + '</h3>' +
      '<div class="row">' +
      (voiceOnly || HAS_SCORE ? '' : (PATIENT_FINAL && item.doctorAudio
        ? ''
        : '<button type="button" class="link mmse-tts" data-action="speak" data-item="' + item.n + '">朗读题目</button>')) + '</div></div>' +
      (HAS_SCORE && item.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
      photoHtml + stimulusHtml + cardHtml + figureHtml +
      answerLine + retryHtml + mediaHtml +
      (mediaHtml && !PATIENT_FINAL && !HAS_SCORE ? '<p class="hint" style="margin-top:8px">' +
        '后端附件接口（POST /api/attachments，multipart：recordId + file）目前仅支持 MMSE v2 的 mmse.item_30.evidence 临摹图片（PNG/JPEG，≤1 MiB、最多 8 份，需 ASSESS_EVIDENCE）；动作题视频为原型演示，后端暂无对应视频字段。</p>' : '') +
      '</div>';
  }

  function sectionHtml(sec) {
    // 最终患者版：不显示大题说明框；即刻记忆的「朗读题目」按钮放到标题行右侧
    // 连续减 7 的完整指导语只在合并后的组头显示/朗读一次
    var instruction = (PATIENT_FINAL || (HAS_SCORE && sec.id === 'section-1') || isSerialGroup(sec)) ? '' : sectionInstruction(sec);
    var speakBtn = (!HAS_SCORE && sec.speakInstruction && instruction)
      ? '<button type="button" class="link mmse-tts" data-action="speak-instruction" data-section="' + sec.id + '">朗读题目</button>'
      : '';
    var titleSpeakBtn = (PATIENT_FINAL && sec.speakInstruction)
      ? '<button type="button" class="link mmse-tts" data-action="speak-instruction" data-section="' + sec.id + '">朗读题目</button>'
      : '';
    var instructionHtml = instruction
      ? (speakBtn
        ? '<div class="mmse-instruction mmse-instruction-say"><p>' + escapeHtml(instruction) + '</p>' + speakBtn + '</div>'
        : '<div class="mmse-instruction"><p>' + escapeHtml(instruction) + '</p></div>')
      : '';
    var body;
    if (isSerialGroup(sec)) body = serial7GroupHtml(sec);
    else if (isGroupSection(sec)) body = HAS_SCORE ? scoredVoiceGroupHtml(sec) : voiceGroupHtml(sec);
    else body = sec.items.map(itemHtml).join('');
    var promptHtml = (PATIENT_FINAL && sec.finalPrompt)
      ? '<p class="mmse-final-prompt">' + escapeHtml(sec.finalPrompt) + '</p>'
      : '';
    var submitRow = '<div class="row mmse-section-actions">' +
      '<button type="button" class="button" data-action="save-section" data-section="' + sec.id + '"' + (canEdit() ? '' : ' disabled') + '>保存并继续</button></div>';
    return '<section class="panel stack mmse-section" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
      '<div class="section-title"><h2 id="' + sec.id + '-title">' + sectionTitle(sec) + '</h2>' +
      (PATIENT_FINAL ? titleSpeakBtn : '<span>' + sec.range + ' · 共 ' + sec.items.length + ' 题</span>') + '</div>' +
      promptHtml + instructionHtml +
      '<div>' + body + '</div>' + submitRow + '</section>';
  }

  function formHtml() {
    var editable = canEdit();
    var submit = canSubmit();
    var isReturned = state.status === 'RETURNED';
    var saveLabel = isReturned ? '保存' : (PATIENT_FINAL ? '暂存' : '暂存草稿');
    var submitLabel = isReturned ? '重新提交' : '提交复核';
    var buttons = [
      editable ? '<button type="submit" class="button" name="intent" value="save">' + saveLabel + '</button>' : '',
      (submit && !HAS_SCORE) ? '<button type="submit" class="button primary" name="intent" value="submit">' + submitLabel + '</button>' : '',
      (editable && state.status === 'DRAFT' && !API) ? '<button type="button" class="button" data-action="reset-demo">' + (PATIENT_FINAL ? '清空重填' : '重置表单') + '</button>' : ''
    ].filter(Boolean).join('');
    var hintText;
    if (state.status === 'PENDING_REVIEW') {
      hintText = '当前记录为待复核状态：只读展示已提交内容，复核由获 REVIEW 的医生在复核页处理。';
    } else if (state.status === 'APPROVED') {
      hintText = '记录已通过复核，当前为只读状态，不能修改或重新提交。';
    } else if (state.status === 'RETURNED' && !state.editing) {
      hintText = '记录已退回：请核对退回原因后点击「继续修改」。';
    } else if (state.status === 'RETURNED') {
      hintText = '记录已退回：按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后进入「待复核」并生成新的提交版本。';
    } else if (!account().canAssess) {
      hintText = '当前账号缺少 ASSESS：后端对 MMSE 记录使用 ASSESS 而非 EDIT，该账号 effectiveActions 仅为 READ、editableFieldIds 为空，施测记录字段只读；提交需 SUBMIT 权限。';
    } else if (HAS_SCORE) {
      hintText = '评分版（医生）：每道题需先听患者录音、看录音转文字，再按题干下方的评分提示给分（每题 1 分，共 30 分）。每节可「保存并继续」暂存进度；整份填完后点击量表底部的「提交复核」。';
    } else {
      hintText = '未完成／未评分版：本界面不含评分模块，仅记录原始回答、观察、语音转写辅助填写、动作视频（2.25–2.28）与临摹图片（2.30）。每节「保存并继续」可暂存进度；整份填完后点击「提交复核」。';
    }
    // 评分版（医生）：量表最后增加“提交复核 / 重新提交”按钮
    var finalSubmit = HAS_SCORE
      ? (canSubmit()
        ? '<section class="panel mmse-final-submit" id="mmse-final-submit">' +
          '<div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint" id="final-submit-hint"></p></div>' +
          '<button type="submit" class="button primary mmse-final-submit-btn" name="intent" value="final-submit">' + submitLabel + '</button></div>' +
          '</section>'
        : '<section class="panel mmse-final-submit is-done" id="mmse-final-submit">' +
          '<div class="row between"><div><h2>量表总提交</h2>' +
          '<p class="hint">' + (state.status === 'PENDING_REVIEW'
            ? '已提交待复核，如需修改请由复核页退回。'
            : (state.status === 'RETURNED'
              ? '记录已退回：点击「继续修改」后，有提交权限的医务人员可点「重新提交」。'
              : '记录已通过复核，只读。')) + '</p></div>' +
          statusBadgeFor(state.status) + '</div>' +
          '</section>')
      : '';
    return '<form id="mmse-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      SECTIONS.map(sectionHtml).join('') + finalSubmit +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT_FINAL ? '' : '<p class="hint">' + hintText + '</p>') +
      '</section></form>';
  }

  function asideHtml() {
    var links = SECTIONS.map(function (sec) {
      var navLabel = sectionNavLabel(sec);
      return '<a href="#' + sec.id + '">' + navLabel + ' <span id="' + sec.id + '-count" class="code"></span></a>';
    }).join('');
    // 三个表单变体共用同一侧边栏结构：填写进度 + 预估总分 + 章节链接 + 接口预览
    var totalCard = HAS_SCORE
      ? '<div class="mmse-total-card"><h3>预估总分</h3><p id="mmse-total" class="metric" style="font-size:28px">—</p>' +
        '<p id="mmse-total-hint" class="hint"></p>' +
        '<p class="hint mmse-cutoff-hint">节点分数：17 分（文盲）· 20 分（1–6 年）· 24 分（&gt;6 年）</p></div>'
      : '<div class="mmse-total-card"><h3>预估总分</h3><p id="mmse-total" class="metric" style="font-size:28px">—</p>' +
        '<p id="mmse-total-hint" class="hint">未评分：本界面不显示评分模块，不生成总分。</p>' +
        '<p class="hint mmse-cutoff-hint">节点分数：17 分（文盲）· 20 分（1–6 年）· 24 分（&gt;6 年）</p></div>';
    var nextAction = HAS_SCORE
      ? '<button type="button" class="link" data-action="next-unscored">跳到下一道未评题</button>'
      : '<button type="button" class="link" data-action="next-unrecorded">跳到下一道未填题</button>';
    return '<aside class="panel aside stack" aria-label="填写进度">' +
      '<div><h2>填写进度</h2><p id="score-percent" class="metric" aria-hidden="true">0%</p>' +
      '<p id="score-count" class="hint"></p></div>' +
      '<div id="score-progress" class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="30" aria-valuenow="0" aria-label="MMSE 填写进度">' +
      '<span class="progress-fill"></span></div>' +
      totalCard +
      '<nav class="section-links" aria-label="表单章节">' + links + nextAction + '</nav>' +
      '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
      (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
      (state.demoResult ? '<div class="mmse-result"><h3>UC-03 模拟写入评分</h3><pre>' + escapeHtml(state.demoResult) + '</pre></div>' : '') +
      historyInlineHtml() +
      '</aside>';
  }

  // 提交历史：保留上一版答卷与退回原因；重新提交后新增提交版本
  function historyInlineHtml() {
    if (!state.history || !state.history.length) return '';
    var rows = state.history.map(function (h) {
      return '<tr><td class="code">' + escapeHtml(h.submissionId || '—') + '</td>' +
        '<td>' + statusBadgeFor(h.status) + '</td>' +
        '<td>' + escapeHtml(h.reason || '—') + '</td>' +
        '<td class="code">' + escapeHtml(h.revision != null ? String(h.revision) : '—') + '</td></tr>';
    }).join('');
    var details = state.history.map(function (h) {
      if (!h.fields) return '';
      var parts = [];
      for (var n = 1; n <= 30; n++) {
        var f = h.fields[n] || {};
        var scoreText = '';
        if (f.score && f.score !== 'UNANSWERED') {
          scoreText = '（' + (f.score === 'ANSWERED:1' ? '正确 1' : (f.score === 'ANSWERED:0' ? '错误 0' : (f.score === 'UNABLE_TO_COMPLETE' ? '无法完成' : '未填'))) + '）';
        }
        parts.push('2.' + n + '：' + escapeHtml(f.answer || (f.unable ? '无法完成' : '未填')) + scoreText);
      }
      return '<details class="mmse-history-details"><summary>' + escapeHtml(h.submissionId || '—') + ' 答卷' +
        (h.reason ? '（退回原因：' + escapeHtml(h.reason) + '）' : '') + '</summary>' +
        '<p class="hint mmse-history-answers">' + parts.join('；') + '</p></details>';
    }).join('');
    return '<div class="mmse-history-inline"><h3>提交历史与退回原因</h3>' +
      '<div class="table-wrap"><table><thead><tr><th>提交版本</th><th>状态</th><th>退回原因</th><th>修订号</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="hint">上一版答卷与退回原因保留在历史中；重新提交生成新的提交版本。</p>' + details + '</div>';
  }

  function render() {
    if (API && (apiLoading || apiError)) {
      app.innerHTML = apiError
        ? '<section class="panel stack" role="alert"><h2>无法打开 MMSE 记录</h2><p class="error">' + escapeHtml(apiError) + '</p><p class="hint"><a href="/patients">返回患者档案</a></p></section>'
        : '<p class="muted" role="status">正在读取 MMSE 记录…</p>';
      return;
    }
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    var acc = account();
    // 医生版与患者版共用同一外壳：返回链接、页面标题、记录信息、左侧表单 + 右侧进度栏
    var backHref = PATIENT_FINAL ? PATIENT_PORTAL_URL : WORKBENCH_URL;
    var backLabel = PATIENT_FINAL ? '返回我的评估' : '返回医生工作台';
    var html = '<a class="back" href="' + backHref + '"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>' + backLabel + '</a>' +
      (!PATIENT_FINAL && !API ? demoBarHtml(acc) : '');
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 rec-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-01 与 PATCH /api/scale-records/rec-01/answers 均返回 404 NOT_FOUND（记录不存在或不可见）。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    html += pageHeadHtml('简明精神状态检查（MMSE）', '', statusBadgeHtml());
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (state.returnLink) {
      html += '<p class="mmse-return-row"><a class="button primary mmse-return-link" href="' + escapeHtml(state.returnLink.url) + '">' + escapeHtml(state.returnLink.label) + '</a></p>';
    }
    html += profileHtml(acc);
    if (state.status === 'RETURNED') {
      html += '<section class="panel stack mmse-returned-banner" id="returned-banner" aria-labelledby="returned-title">' +
        '<div class="row between"><div><h2 id="returned-title">已退回</h2>' +
        '<p class="hint">' + (state.editing
          ? '按权限修改后点「保存」，状态仍为「已退回」；有提交权限的医务人员点「重新提交」后，才进入「待复核」并生成新的提交版本。'
          : '请核对退回原因后点击「继续修改」。') + '</p></div>' +
        (state.editing ? '' : '<button type="button" class="button primary" data-action="continue-edit">继续修改</button>') +
        '</div>' +
        '<p class="notice error">退回原因：' + escapeHtml(state.returnReason || '（未填写）') +
        (state.returnReviewer ? '（复核人：' + escapeHtml(state.returnReviewer) + '）' : '') + '</p>' +
        '</section>';
    }
    if (state.status === 'APPROVED') {
      html += '<p class="notice ok" id="approved-notice">记录已通过复核，当前为只读状态，不能修改或重新提交。</p>';
    }
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    if (apiWriting) disableApiWriteControls();
    updateDerived();
    initDrawPads();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }

  function sectionDoneCount(sec) {
    if (HAS_SCORE) return sec.items.filter(function (item) {
      return state.fields[item.n].score !== 'UNANSWERED';
    }).length;
    return sec.items.filter(function (item) {
      if (!PATIENT_FINAL && !API && item.doctorVideoOnly) return !!state.fields[item.n].evidence;
      return answerDescriptor(state.fields[item.n]).answerState !== 'UNANSWERED';
    }).length;
  }

  function updateDerived() {
    if (!account().visible) return;
    var s = summary();
    var percent = Math.round(s.done * 100 / 30);
    setText('#score-percent', percent + '%');
    setText('#score-count', HAS_SCORE
      ? '已评 ' + s.done + ' / 30 项 · 有效数值 ' + s.numeric + ' 项 · 无法完成 ' + s.unable + ' 项 · 未评 ' + s.unanswered + ' 项'
      : '已记录 ' + s.done + ' / 30 项 · 无法完成 ' + s.unable + ' 项 · 未填 ' + s.unanswered + ' 项');
    var bar = app.querySelector('#score-progress');
    if (bar) {
      bar.setAttribute('aria-valuenow', String(s.done));
      bar.style.setProperty('--portion', String(s.done / 30));
    }
    if (HAS_SCORE) {
      setText('#mmse-total', s.total === null ? '—' : String(s.total));
      setText('#mmse-total-hint', totalHint(s));
      var finalHint = app.querySelector('#final-submit-hint');
      if (finalHint) {
        var resubmit = state.status === 'RETURNED';
        finalHint.textContent = s.unanswered > 0
          ? '已评 ' + s.done + ' / 30 项，还有 ' + s.unanswered + ' 项未完成，整份填完后才能' + (resubmit ? '重新提交' : '提交复核') + '。'
          : '30 项评分已全部完成，审核无误后点击「' + (resubmit ? '重新提交' : '提交复核') + '」。';
      }
    }
    SECTIONS.forEach(function (sec) {
      setText('#' + sec.id + '-count', sectionDoneCount(sec) + ' / ' + sec.items.length);
    });
    var caption = app.querySelector('#save-caption');
    if (caption) {
      var text, mark = '';
      if (state.status === 'PENDING_REVIEW') { text = PATIENT_FINAL ? '已提交待复核' : '已提交待复核'; mark = 'saved'; }
      else if (state.status === 'APPROVED') { text = '已通过复核（只读）'; mark = 'saved'; }
      else if (state.status === 'RETURNED') { text = state.dirty ? '已退回 · 有未保存的修改' : '已退回'; }
      else if (state.dirty) { text = '有未保存的修改'; }
      else if (state.revision > 0) { text = PATIENT_FINAL ? '已暂存' : '草稿已暂存'; mark = 'saved'; }
      else { text = PATIENT_FINAL ? '尚未保存' : '草稿（尚未保存）'; }
      caption.textContent = text;
      caption.dataset.state = mark;
    }
    var pre = app.querySelector('#payload-preview');
    if (pre) {
      var payload = buildPayload();
      pre.textContent = JSON.stringify(payload, null, 2) +
        ((!payload.changes && !payload.scoreChanges)
          ? '\n\n// 当前无可保存改动；' + (account().canAssess ? '' : '当前账号缺少 ASSESS，字段只读。')
          : '');
    }
    var nextBtn = app.querySelector('[data-action="next-unscored"], [data-action="next-unrecorded"]');
    if (nextBtn) nextBtn.hidden = s.unanswered === 0;
  }

  function firstPendingItem() {
    for (var i = 0; i < SECTIONS.length; i++) {
      for (var j = 0; j < SECTIONS[i].items.length; j++) {
        var n = SECTIONS[i].items[j].n;
        if (HAS_SCORE) {
          if (state.fields[n].score === 'UNANSWERED') return n;
        } else if (!PATIENT_FINAL && !API && SECTIONS[i].items[j].doctorVideoOnly) {
          if (!state.fields[n].evidence) return n;
        } else if (answerDescriptor(state.fields[n]).answerState === 'UNANSWERED') {
          return n;
        }
      }
    }
    return null;
  }

  function clearScoreError(n) {
    var p = pad(n);
    var group = app.querySelector('#score-' + p);
    if (group) group.setAttribute('aria-invalid', 'false');
    var error = app.querySelector('#score-' + p + '-error');
    if (error) { error.hidden = true; error.textContent = ''; }
    var row = app.querySelector('#item-' + p);
    if (row) row.classList.remove('mmse-row-invalid');
  }
  function clearAnswerError(n) {
    var p = pad(n);
    var line = app.querySelector('#answer-' + p);
    if (line) line.classList.remove('is-invalid');
    var input = app.querySelector('[data-answer="' + n + '"]');
    if (input) input.setAttribute('aria-invalid', 'false');
    var error = app.querySelector('#answer-' + p + '-error');
    if (error) { error.hidden = true; error.textContent = ''; }
  }
  function clearMediaError(n) {
    var p = pad(n);
    var block = app.querySelector('#media-' + p);
    if (block) block.classList.remove('is-invalid');
    var error = app.querySelector('#media-' + p + '-error');
    if (error) { error.hidden = true; error.textContent = ''; }
  }

  function issueSet(issues, kind) {
    var set = {};
    issues.forEach(function (issue) { if (issue.kind === kind) set[issue.n] = true; });
    return set;
  }

  function showValidationIssues(issues, shouldFocus) {
    var scoreSet = issueSet(issues, 'score');
    var answerSet = issueSet(issues, 'answer');
    var mediaSet = issueSet(issues, 'media');
    SECTIONS.forEach(function (sec) {
      sec.items.forEach(function (item) {
        var n = item.n, p = pad(n);
        if (HAS_SCORE) {
          var group = app.querySelector('#score-' + p);
          if (group) group.setAttribute('aria-invalid', scoreSet[n] ? 'true' : 'false');
          var rowEl = app.querySelector('#item-' + p);
          if (rowEl) rowEl.classList.toggle('mmse-row-invalid', !!(scoreSet[n] || answerSet[n]));
          var scoreError = app.querySelector('#score-' + p + '-error');
          if (scoreError) {
            scoreError.hidden = !scoreSet[n];
            scoreError.textContent = scoreSet[n] ? '请选择评分（或显式选择“无法完成”）。' : '';
          }
          if (n >= 14 && n <= 18) {
            var serialLine = app.querySelector('#answer-' + p);
            var serialInput = app.querySelector('[data-answer="' + n + '"]');
            if (serialLine) serialLine.classList.toggle('is-invalid', !!answerSet[n]);
            if (serialInput) serialInput.setAttribute('aria-invalid', answerSet[n] ? 'true' : 'false');
            var serialError = app.querySelector('#answer-' + p + '-error');
            if (serialError) {
              serialError.hidden = !answerSet[n];
              serialError.textContent = answerSet[n] ? '请填写受试者实际报出的得数。' : '';
            }
          }
        } else {
          var line = app.querySelector('#answer-' + p);
          var input = app.querySelector('[data-answer="' + n + '"]');
          if (line) line.classList.toggle('is-invalid', !!answerSet[n]);
          if (input) input.setAttribute('aria-invalid', answerSet[n] ? 'true' : 'false');
          var answerError = app.querySelector('#answer-' + p + '-error');
          if (answerError) {
            answerError.hidden = !answerSet[n];
            answerError.textContent = answerSet[n]
              ? (PATIENT_FINAL
                ? ((line && line.querySelector('[data-group]'))
                  ? '请输入您的回答，或点击“语音输入”录音。'
                  : (item.kind === 'draw' ? '请在画布中绘制临摹图形。' : '请填写您的回答。'))
                : ((line && line.querySelector('[data-group]'))
                  ? '请键入患者回答，或点击“语音输入”录音。'
                  : (isVoiceOnly(item)
                    ? '请点击“语音输入”记录患者回答。'
                    : (!HAS_SCORE && item.kind === 'draw'
                      ? '请在画布中绘制临摹图形。'
                      : '请填写原始回答／观察记录，或勾选“无法完成”。'))))
              : '';
          }
        }
        var media = app.querySelector('#media-' + p);
        if (media) {
          media.classList.toggle('is-invalid', !!mediaSet[n]);
          var mediaError = app.querySelector('#media-' + p + '-error');
          if (mediaError) {
            mediaError.hidden = !mediaSet[n];
            mediaError.textContent = mediaSet[n]
              ? (PATIENT_FINAL
                ? (item.video ? '请上传执行视频。' : '请上传临摹图片。')
                : (item.video ? '请上传执行视频（本地上传或申请摄像权限录制）。' : '请上传临摹图片（本地上传或申请拍照权限）。'))
              : '';
          }
        }
      });
    });
    var box = app.querySelector('#form-errors');
    // 最终患者版：提交提醒改为红色弹窗，关闭/点击条目后定位到未填位置
    if (PATIENT_FINAL) {
      if (box) { box.hidden = true; box.innerHTML = ''; }
      if (!issues.length) {
        if (alertDialog && alertDialog.hasAttribute('open')) closeAlertDialog('');
        return;
      }
      showAlertDialog(issues);
      return;
    }
    if (!box) return;
    // 评分版（医生）：评分未完成时先弹窗提示，确认后再定位到相应题目（各行已标红）
    if (HAS_SCORE) {
      box.hidden = true;
      box.innerHTML = '';
      if (!issues.length) {
        if (alertDialog && alertDialog.hasAttribute('open')) closeAlertDialog('');
        return;
      }
      showScoreAlertDialog(issues);
      return;
    }
    box.hidden = issues.length === 0;
    if (!issues.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<strong>提交被拦截：还有 ' + issues.length + ' 项未完成</strong><ul>' +
      issues.map(function (issue) {
        return '<li><a href="#' + issue.id + '" data-error-target="' + issue.id + '" data-error-item="' + issue.n + '" data-error-kind="' + issue.kind + '">' + escapeHtml(issue.label) + '</a></li>';
      }).join('') +
      '</ul><p class="hint" style="color:inherit">真实环境返回 422 VALIDATION_FAILED，按 fieldId + occurrenceKey 定位到字段；原状态与修订号不变。</p>';
    if (shouldFocus) {
      box.focus({ preventScroll: true });
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // 最终患者版：未完成题目提醒（红色弹窗）+ 定位到未填位置
  function ensureAlertDialog() {
    if (!alertDialog) {
      alertDialog = document.createElement('dialog');
      alertDialog.id = 'mmse-alert-dialog';
      alertDialog.className = 'mmse-alert';
      document.body.appendChild(alertDialog);
      alertDialog.addEventListener('click', function (ev) {
        var link = ev.target.closest ? ev.target.closest('a[data-alert-jump]') : null;
        if (link) { ev.preventDefault(); closeAlertDialog(link.getAttribute('data-alert-jump')); return; }
        if (ev.target === alertDialog || (ev.target.closest && ev.target.closest('[data-alert-close]'))) {
          closeAlertDialog('');
        }
      });
      alertDialog.addEventListener('cancel', function (ev) { ev.preventDefault(); closeAlertDialog(''); });
    }
    return alertDialog;
  }
  function jumpToIssueTarget(issueId) {
    if (!issueId) return;
    var el = document.getElementById(issueId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    var field = el.querySelector('[data-answer], button:not(:disabled), input[type="radio"]:not(:disabled)');
    if (field) {
      try { field.focus({ preventScroll: true }); } catch (e) { try { field.focus(); } catch (e2) { /* ignore */ } }
    }
  }
  function closeAlertDialog(jumpId) {
    if (!alertDialog) return;
    var target = jumpId || alertDialog.dataset.jump || '';
    try { alertDialog.close(); } catch (e) { alertDialog.removeAttribute('open'); }
    alertDialog.innerHTML = '';
    alertDialog.dataset.jump = '';
    if (target) jumpToIssueTarget(target);
  }
  function showAlertDialog(issues) {
    var dlg = ensureAlertDialog();
    dlg.dataset.jump = issues[0] ? issues[0].id : '';
    dlg.innerHTML = '<div class="mmse-alert-card" role="alertdialog" aria-modal="true" aria-label="未完成题目提醒">' +
      '<h2 class="mmse-alert-title">还有 ' + issues.length + ' 题未完成</h2>' +
      '<p class="mmse-alert-sub">请先完成下面这些题目，再提交：</p>' +
      '<ul class="mmse-alert-list">' +
      issues.map(function (issue) {
        return '<li><a href="#' + issue.id + '" data-alert-jump="' + issue.id + '">' + escapeHtml(issue.label) + '</a></li>';
      }).join('') +
      '</ul>' +
      '<div class="row mmse-alert-actions"><button type="button" class="button primary mmse-alert-ok" data-alert-close>知道了，去完成</button></div>' +
      '</div>';
    if (typeof dlg.showModal === 'function') {
      try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
    } else {
      dlg.setAttribute('open', '');
    }
  }

  // 评分版（医生）：评分未完成弹窗，确认后定位到相应题目
  function showScoreAlertDialog(issues) {
    var dlg = ensureAlertDialog();
    dlg.dataset.jump = issues[0] ? issues[0].id : '';
    dlg.innerHTML = '<div class="mmse-alert-card" role="alertdialog" aria-modal="true" aria-label="评分未完成提醒">' +
      '<h2 class="mmse-alert-title">评分未完成</h2>' +
      '<p class="mmse-alert-sub">还有 ' + issues.length + ' 项未完成（未评分或未记录得数），确认后定位到相应题目：</p>' +
      '<ul class="mmse-alert-list">' +
      issues.map(function (issue) {
        return '<li><a href="#' + issue.id + '" data-alert-jump="' + issue.id + '">' + escapeHtml(issue.label) + '</a></li>';
      }).join('') +
      '</ul>' +
      '<div class="row mmse-alert-actions"><button type="button" class="button primary mmse-alert-ok" data-alert-close>确认并定位</button></div>' +
      '</div>';
    if (typeof dlg.showModal === 'function') {
      try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); }
    } else {
      dlg.setAttribute('open', '');
    }
  }

  // 单节缺少的内容：评分版检查本节评分，未评分版检查本节原答／观察；
  // 两个版本都检查该节动作题视频（2.25–2.28）与临摹图片（2.30）。
  function sectionIssues(sec) {
    var issues = [];
    if (isSerialGroup(sec)) {
      if (PATIENT_FINAL) {
        var sRep = sec.items[0], sLast = sec.items[sec.items.length - 1];
        if (answerDescriptor(state.fields[sRep.n]).answerState === 'UNANSWERED') {
          issues.push({
            n: sRep.n, kind: 'answer', id: 'answer-' + pad(sRep.n),
            label: '2.' + sRep.n + (sLast.n !== sRep.n ? '–2.' + sLast.n : '') + ' 连续减 7 的回答未填写'
          });
        }
        return issues;
      }
      sec.items.forEach(function (item) {
        var n = item.n, f = state.fields[n];
        var label = item.attemptLabel || item.text;
        var answerMissing = answerDescriptor(f).answerState === 'UNANSWERED';
        if (answerMissing) {
          issues.push({
            n: n, kind: 'answer', id: 'answer-' + pad(n),
            label: '2.' + n + '「' + label + '」' + (PATIENT_FINAL ? '未填写' : (HAS_SCORE ? '的实际得数未记录' : '的原始回答未填写'))
          });
        }
        if (HAS_SCORE && f.score === 'UNANSWERED') {
          issues.push({
            n: n, kind: 'score', id: 'score-' + pad(n),
            label: '2.' + n + '「' + label + '」的评定者评分未填写'
          });
        }
      });
      return issues;
    }
    if (isGroupSection(sec)) {
      if (HAS_SCORE) {
        sec.items.forEach(function (item) {
          if (state.fields[item.n].score === 'UNANSWERED') {
            issues.push({
              n: item.n, kind: 'score', id: 'score-' + pad(item.n),
              label: '2.' + item.n + '「' + shortText(item.text) + '」的评定者评分未填写'
            });
          }
        });
        return issues;
      }
      var rep = sec.items[0];
      var last = sec.items[sec.items.length - 1];
      var rangeLabel = '2.' + rep.n + (last.n !== rep.n ? '–2.' + last.n : '');
      if (answerDescriptor(state.fields[rep.n]).answerState === 'UNANSWERED') {
        issues.push({
          n: rep.n, kind: 'answer', id: 'answer-' + pad(rep.n),
          label: rangeLabel + (PATIENT_FINAL ? ' 的回答未填写' : ' 的患者回答未填写')
        });
      }
      if (rep.video && !API && !state.fields[rep.n].evidence) {
        issues.push({
          n: rep.n, kind: 'media', id: 'media-' + pad(rep.n),
          label: rangeLabel + ' 的动作视频未上传'
        });
      }
      return issues;
    }
    sec.items.forEach(function (item) {
      var f = state.fields[item.n];
      var drawPad = !HAS_SCORE && item.kind === 'draw' && !API;
      var videoOnlyDoctor = !PATIENT_FINAL && item.doctorVideoOnly && !API;
      var apiEvidenceAnswerOptional = API && !!item.evidence;
      var missing = HAS_SCORE
        ? f.score === 'UNANSWERED'
        : (!drawPad && !videoOnlyDoctor && !apiEvidenceAnswerOptional && answerDescriptor(f).answerState === 'UNANSWERED');
      var qtext = PATIENT_FINAL ? itemQuestionText(item) : item.text;
      if (missing) {
        issues.push({
          n: item.n, kind: HAS_SCORE ? 'score' : 'answer',
          id: (HAS_SCORE ? 'score-' : 'answer-') + pad(item.n),
          label: HAS_SCORE
            ? '2.' + item.n + '「' + shortText(qtext) + '」的评定者评分未填写'
            : (isVoiceOnly(item)
              ? '2.' + item.n + ' 的语音回答未录制'
              : '2.' + item.n + '「' + shortText(qtext) + '」' + (PATIENT_FINAL ? '未填写' : '的原始回答／观察未填写'))
        });
      }
      // 评分版（医生）：患者端提交的视频/临摹图片在此查看示例，不再要求医生上传，故不做媒体缺项校验
      if (!HAS_SCORE) {
        if (!API && item.video && !f.evidence) {
          issues.push({
            n: item.n, kind: 'media', id: 'media-' + pad(item.n),
            label: '2.' + item.n + '「' + shortText(qtext) + '」的动作视频未上传'
          });
        }
        if (item.evidence) {
          if (API && !apiHasEvidence) {
            // MMSE v1 无 mmse.item_30.evidence 附件字段：不要求上传、不显示附件入口
          } else if (drawPad) {
            if (!f.drawing) {
              issues.push({
                n: item.n, kind: 'answer', id: 'answer-' + pad(item.n),
                label: '2.' + item.n + '「' + shortText(qtext) + '」的临摹图形未绘制'
              });
            }
          } else if (!f.evidence) {
            issues.push({
              n: item.n, kind: 'media', id: 'media-' + pad(item.n),
              label: '2.' + item.n + '「' + shortText(qtext) + '」的临摹图片未上传'
            });
          }
        }
      }
    });
    return issues;
  }

  // 当前缺少的内容（全部章节）。
  function currentIssues() {
    var issues = [];
    SECTIONS.forEach(function (sec) {
      issues = issues.concat(sectionIssues(sec));
    });
    return issues;
  }

  function revalidateIfShown() {
    var box = app.querySelector('#form-errors');
    if (box && !box.hidden) showValidationIssues(currentIssues(), false);
  }

  // ---------- 事件委托 ----------
  app.addEventListener('input', function (event) {
    var target = event.target;
    if (target.matches('[data-track-range]')) {
      seekTrack(Number(target.dataset.trackRange), Number(target.value));
      return;
    }
    if (target.matches('[data-answer]')) {
      var n = Number(target.dataset.answer);
      var groupIds = target.dataset.group ? target.dataset.group.split(',').map(Number) : groupItemsFor(n);
      groupIds.forEach(function (g) {
        state.fields[g].answer = target.value;
        if (target.value.trim() !== '' && state.fields[g].unable) state.fields[g].unable = false;
      });
      if (target.value.trim() !== '') {
        var unable = app.querySelector('[data-unable="' + n + '"]');
        if (unable && unable.checked) unable.checked = false;
      }
      state.dirty = true;
      if (!HAS_SCORE || (n >= 14 && n <= 18) || (API && n >= 26 && n <= 28)) clearAnswerError(n);
      revalidateIfShown();
      updateDerived();
    } else if (target.matches('[data-retries]')) {
      var rn = Number(target.dataset.retries);
      state.fields[rn].retries = target.value;
      state.dirty = true;
      updateDerived();
    }
  });

  app.addEventListener('change', function (event) {
    var target = event.target;
    if (target.id === 'demo-account') {
      cancelDoctorAudio();
      stopTrack();
      state = freshState(target.value);
      render();
    } else if (target.matches('[data-score]')) {
      if (!HAS_SCORE) return;
      var n = Number(target.dataset.score);
      state.fields[n].score = target.value;
      state.dirty = true;
      clearScoreError(n);
      revalidateIfShown();
      updateDerived();
    } else if (target.matches('[data-unable]')) {
      var un = Number(target.dataset.unable);
      var unGroup = target.dataset.group ? target.dataset.group.split(',').map(Number) : groupItemsFor(un);
      unGroup.forEach(function (g) { state.fields[g].unable = target.checked; });
      var input = app.querySelector('[data-answer="' + un + '"]');
      if (input) input.disabled = !canEditField('mmse.item_' + pad(un) + '.answer') || target.checked;
      state.dirty = true;
      if (!HAS_SCORE) clearAnswerError(un);
      revalidateIfShown();
      updateDerived();
    } else if (target.matches('[data-repeat]')) {
      var rpn = Number(target.dataset.repeat);
      state.fields[rpn].repeatPresented = !!target.checked;
      if (!target.checked) state.fields[rpn].retries = '';
      state.dirty = true;
      revalidateIfShown();
      updateDerived();
      render();
    } else if (target.matches('[data-evidence-file]')) {
      if (!API) { target.value = ''; return; }
      var evFile = target.files && target.files[0];
      if (!evFile) return;
      apiUploadEvidence(evFile);
      target.value = '';
    } else if (target.matches('[data-file-item]')) {
      if (API) return;
      var fItem = Number(target.dataset.fileItem);
      var fKind = target.dataset.fileKind;
      var file = target.files && target.files[0];
      if (!file) return;
      var okType = fKind === 'image' ? /^image\//.test(file.type) : /^video\//.test(file.type);
      if (!okType) {
        state.fields[fItem].mediaStatus = '格式不符：请选择' + (fKind === 'image' ? '图片' : '视频') + '文件';
        render();
        return;
      }
      var url = '';
      try { url = URL.createObjectURL(file); } catch (e) { url = ''; }
      Object.assign(state.fields[fItem], {
        evidence: file.name, evidenceKind: fKind, evidenceUrl: url,
        mediaStatus: (HAS_SCORE ? '已通过本地上传选择' : '已从相册选择') + (fKind === 'image' ? '图片' : '视频')
      });
      syncGroupEvidence(fItem);
      state.dirty = true;
      clearMediaError(fItem);
      revalidateIfShown();
      render();
    }
  });

  app.addEventListener('click', function (event) {
    var errorLink = event.target.closest('a[data-error-target]');
    if (errorLink) {
      event.preventDefault();
      var itemN = Number(errorLink.dataset.errorItem);
      var errorKind = errorLink.dataset.errorKind;
      if (errorKind === 'media') {
        var mediaBlock = app.querySelector('#media-' + pad(itemN));
        if (mediaBlock) {
          mediaBlock.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var mediaBtn = mediaBlock.querySelector('button:not(:disabled)');
          if (mediaBtn) mediaBtn.focus();
        }
      } else if (HAS_SCORE) {
        var group = app.querySelector('#score-' + pad(itemN));
        if (group) {
          group.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var radio = group.querySelector('input[type="radio"]:not(:disabled)');
          if (radio) radio.focus();
        }
      } else {
        var line = app.querySelector('#answer-' + pad(itemN));
        if (line) {
          line.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var field = line.querySelector('[data-answer]');
          if (field && !field.disabled) field.focus();
          else {
            var voiceEl = line.querySelector('[data-action="voice"]');
            if (voiceEl && !voiceEl.disabled) voiceEl.focus();
          }
        }
      }
      return;
    }
    var button = event.target.closest('[data-action]');
    if (!button) return;
    var action = button.dataset.action;
    if (action === 'speak') {
      var speakN = Number(button.dataset.item);
      var speakItem = findItem(speakN);
      var ttsItem = speakItem;
      if (PATIENT_FINAL && speakItem) {
        ttsItem = {};
        for (var ttk in speakItem) {
          if (Object.prototype.hasOwnProperty.call(speakItem, ttk)) ttsItem[ttk] = speakItem[ttk];
        }
        ttsItem.text = itemQuestionText(speakItem);
        if (speakItem.patientInstruction !== undefined) ttsItem.instruction = speakItem.patientInstruction;
        // 合并的指令题（2.26–2.28）：朗读三个步骤
        for (var ss = 0; ss < SECTIONS.length; ss++) {
          var gsec = SECTIONS[ss];
          if (gsec.finalStepsText && gsec.items[0].n === speakN) {
            ttsItem.text = gsec.finalStepsText;
            ttsItem.instruction = '';
            ttsItem.stimulus = '';
            ttsItem.textcard = '';
          }
        }
      }
      var result = D.SPEECH.tts(button.dataset.speakText || D.ttsText(ttsItem));
      if (HAS_SCORE) {
        state.feedback = {
          type: 'info',
          text: result.ok
            ? '正在朗读 2.' + speakN + ' 题目文字（' + (result.mode === 'speech-broadcast' ? '语音播报服务 edge-tts / Piper；原文字保留在题面' : '浏览器语音；原文字保留在题面') + '）。'
            : 'TTS 接口预留：当前环境不支持浏览器语音播报，题面原文字保留。'
        };
        render();
      }
      return;
    }
    if (action === 'voice') {
      toggleVoice(Number(button.dataset.item));
      return;
    }
    if (action === 'draw-undo') {
      var undoN = Number(button.dataset.item);
      var undoCanvas = app.querySelector('canvas[data-draw="' + undoN + '"]');
      var undoPad = drawPads[undoN];
      if (undoCanvas && undoPad && undoPad.history.length) {
        var prevDrawing = undoPad.history.pop();
        var undoCtx = undoCanvas.getContext('2d');
        undoCtx.clearRect(0, 0, undoCanvas.width, undoCanvas.height);
        var undoField = state.fields[undoN];
        undoField.drawing = prevDrawing || '';
        undoField.answer = prevDrawing ? '手绘临摹图形（已保存）' : '';
        if (prevDrawing) {
          var undoImg = new Image();
          undoImg.onload = function () {
            try { undoCtx.drawImage(undoImg, 0, 0, undoCanvas.width, undoCanvas.height); } catch (e) { /* ignore */ }
          };
          undoImg.src = prevDrawing;
        }
        state.dirty = true;
        clearAnswerError(undoN);
        revalidateIfShown();
        updateDerived();
      }
      return;
    }
    if (action === 'draw-clear') {
      var clearN = Number(button.dataset.item);
      var clearCanvas = app.querySelector('canvas[data-draw="' + clearN + '"]');
      if (clearCanvas) {
        clearCanvas.getContext('2d').clearRect(0, 0, clearCanvas.width, clearCanvas.height);
      }
      drawPads[clearN] = { history: [] };
      state.fields[clearN].drawing = '';
      state.fields[clearN].answer = '';
      state.dirty = true;
      clearAnswerError(clearN);
      revalidateIfShown();
      updateDerived();
      return;
    }
    if (action === 'doctor-audio') {
      toggleDoctorAudio(Number(button.dataset.item));
      return;
    }
    if (action === 'track-toggle') {
      toggleTrack(Number(button.dataset.item));
      return;
    }
    if (action === 'transcribe') {
      transcribePatientVoice(Number(button.dataset.item));
      return;
    }
    if (action === 'simplify') {
      var simplifyN = Number(button.dataset.item);
      if (!canEdit()) return;
      var simplified = D.SPEECH.simplify(state.fields[simplifyN].rawTranscript);
      state.fields[simplifyN].simplifiedNote = simplified.note;
      render();
      return;
    }
    if (action === 'upload-local') {
      var fileInput = app.querySelector('#file-' + pad(Number(button.dataset.item)));
      if (fileInput && !fileInput.disabled) fileInput.click();
      return;
    }
    if (action === 'request-camera') {
      openCapture(button.dataset.kind, Number(button.dataset.item));
      return;
    }
    if (action === 'speak-instruction') {
      var saySecId = button.dataset.section;
      for (var sayIdx = 0; sayIdx < SECTIONS.length; sayIdx++) {
        if (SECTIONS[sayIdx].id === saySecId) {
          var saySec = SECTIONS[sayIdx];
          D.SPEECH.tts((PATIENT_FINAL && saySec.finalSpeech) ? saySec.finalSpeech : sectionInstruction(saySec));
        }
      }
      return;
    }
    if (action === 'save-section') {
      var saveSecId = button.dataset.section;
      var saveSecIdx = -1;
      for (var si = 0; si < SECTIONS.length; si++) {
        if (SECTIONS[si].id === saveSecId) { saveSecIdx = si; break; }
      }
      if (saveSecIdx < 0 || !canEdit()) return;
      function scrollToNextSection() {
        if (saveSecIdx + 1 < SECTIONS.length) {
          var nextSecEl = document.getElementById(SECTIONS[saveSecIdx + 1].id);
          if (nextSecEl) nextSecEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      cancelDoctorAudio();
      if (API) { apiSave(scrollToNextSection); return; }
      var savedResp = performDraftSave();
      state.feedback = {
        type: 'ok',
        text: savedResp
          ? (state.status === 'RETURNED'
            ? '本节进度已保存（模拟）：状态保持「已退回」，revision → ' + state.revision + '，可继续修改下一节。'
            : '本节进度已保存（模拟）：revision → ' + state.revision + '，可继续填写下一节。')
          : '本节没有新的修改可保存，可继续填写下一节。'
      };
      render();
      // 保存并继续：定位到下一节（最后一节则停留）
      scrollToNextSection();
      return;
    }
    if (action === 'continue-edit') {
      if (state.status !== 'RETURNED') return;
      state.editing = true;
      state.feedback = { type: 'info', text: '已进入修改状态：按权限编辑后点「保存」，状态保持「已退回」；有提交权限的医务人员可点「重新提交」。' };
      render();
      var firstInput = app.querySelector('[data-answer]:not(:disabled), [data-score]:not(:disabled), [data-retries]:not(:disabled)');
      if (firstInput) { try { firstInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      return;
    }
    if (action === 'reset-demo') {
      cancelDoctorAudio();
      stopTrack();
      clearDraft();
      state = freshState(state.account);
      render();
    } else if (action === 'next-unscored' || action === 'next-unrecorded') {
      var next = firstPendingItem();
      if (next === null) return;
      if (HAS_SCORE) {
        var nextGroup = app.querySelector('#score-' + pad(next));
        if (nextGroup) {
          nextGroup.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var nextRadio = nextGroup.querySelector('input[type="radio"]:not(:disabled)');
          if (nextRadio) nextRadio.focus();
        }
      } else if (isDoctorVideoOnlyItem(next)) {
        var nextMedia = app.querySelector('#media-' + pad(next));
        if (nextMedia) {
          nextMedia.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var nextMediaBtn = nextMedia.querySelector('button:not(:disabled)');
          if (nextMediaBtn) nextMediaBtn.focus();
        }
      } else {
        var nextLine = app.querySelector('#answer-' + pad(next));
        if (nextLine) {
          nextLine.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var nextInput = nextLine.querySelector('[data-answer]');
          if (nextInput && !nextInput.disabled) nextInput.focus();
          else {
            var nextVoice = nextLine.querySelector('[data-action="voice"]');
            if (nextVoice && !nextVoice.disabled) nextVoice.focus();
          }
        }
      }
    } else if (action === 'attach') {
      if (!canEdit()) return;
      state.fields[30].evidence = 'MMSE-临摹-示例患者甲.jpg（att-01）';
      state.dirty = true;
      state.feedback = { type: 'ok', text: '附件已关联到 rec-01（模拟 att-01）；真实环境通过附件接口上传并按记录归属授权读取。' };
      render();
    } else if (action === 'bypass-score') {
      if (!HAS_SCORE) return;
      var request = {
        expectedRevision: state.revision,
        scoreChanges: [
          { fieldId: 'mmse.item_01.score', occurrenceKey: 'default', answerState: 'ANSWERED', value: 0 }
        ]
      };
      var response = { code: 'FORBIDDEN', message: '当前账号无操作权限' };
      state.demoResult = 'PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' + JSON.stringify(request, null, 2) +
        '\n\nRESPONSE 403\n' + JSON.stringify(response, null, 2) +
        '\n\n拒绝后：该评分字段仍为 1，修订号仍为 ' + state.revision + '，无本次请求对应的评分变更日志；页面保持原分值（该账号缺少 ASSESS 权限）。';
      render();
    }
  });

  app.addEventListener('submit', function (event) {
    if (event.target.id !== 'mmse-form') return;
    event.preventDefault();
    var intent = event.submitter ? event.submitter.value : '';
    if (intent === 'save') {
      if (!canEdit()) return;
      if (API) { apiSave(); return; }
      var wasReturned = state.status === 'RETURNED';
      var saved = performDraftSave();
      if (!saved) {
        state.feedback = { type: 'info', text: PATIENT_FINAL ? '没有需要保存的修改。' : '没有需要保存的修改，未递增修订号。' };
        render();
        return;
      }
      state.feedback = {
        type: 'ok',
        text: wasReturned
          ? '修改已保存（模拟）：状态保持「已退回」，revision → ' + state.revision + '。'
          : (PATIENT_FINAL ? '已暂存。' : '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。')
      };
      render();
      return;
    }
    if (intent === 'submit' || (HAS_SCORE && intent === 'final-submit')) {
      if (!canSubmit()) return;
      var issues = currentIssues();
      showValidationIssues(issues, true);
      if (issues.length) {
        revalidateIfShown();
        updateDerived();
        return;
      }
      if (API) { apiSubmit(); return; }
      var wasReturned = state.status === 'RETURNED';
      var calls = [];
      var saveRequest = buildPayload();
      if (saveRequest.changes || saveRequest.scoreChanges) {
        var patchResponse = Object.assign(summaryFields(), { status: state.status, revision: state.revision + 1 });
        if (saveRequest.changes) patchResponse.answers = saveRequest.changes;
        if (saveRequest.scoreChanges) patchResponse.scores = saveRequest.scoreChanges;
        patchResponse.editableFieldIds = editableFieldIds();
        state.revision += 1;
        state.savedFields = clone(state.fields);
        calls.push('PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' + JSON.stringify(saveRequest, null, 2) +
          '\n\nRESPONSE 200\n' + JSON.stringify(patchResponse, null, 2));
      }
      var submitRequest = { expectedRevision: state.revision };
      state.revision += 1;
      var history = (state.history || []).slice();
      var newSub = (wasReturned || history.length) ? ('sub-' + pad(history.length + 1)) : 'sub-01';
      var submitter = PATIENT_FINAL ? '患者自填' : (account().label + '（' + account().key + '）');
      var newEntry = {
        submissionId: newSub, revision: state.revision, status: 'PENDING_REVIEW',
        submittedAt: '2026-12-16 11:05', submittedBy: submitter,
        reason: '', reviewedBy: '', reviewId: '',
        fields: formSnapshotFields()
      };
      if (wasReturned) newEntry.previousReason = state.returnReason || '';
      history.push(newEntry);
      state.status = 'PENDING_REVIEW';
      state.submissionId = newSub;
      state.history = history;
      state.returnReason = '';
      state.returnReviewer = '';
      state.editing = false;
      state.dirty = false;
      state.submittedSections = {};
      persistDraft();
      writeShared({
        status: 'PENDING_REVIEW', revision: state.revision, submissionId: newSub,
        returnReason: '', returnReviewer: '', history: state.history
      });
      var submitResponse = { recordId: 'rec-01', submissionId: newSub, status: 'PENDING_REVIEW', revision: state.revision };
      calls.push('POST /api/scale-records/rec-01/submissions\n\nREQUEST\n' + JSON.stringify(submitRequest, null, 2) +
        '\n\nRESPONSE 201\n' + JSON.stringify(submitResponse, null, 2));
      state.lastResponse = calls.join('\n\n────────\n\n');
      state.feedback = {
        type: 'ok',
        text: wasReturned
          ? '已重新提交（模拟）：生成新的提交版本 ' + newSub + '，状态 PENDING_REVIEW，revision=' + state.revision + '；上一版答卷与退回原因保留在历史中。即将返回…'
          : (PATIENT_FINAL
            ? '提交成功，感谢您的配合。即将返回患者端“我的评估”…'
            : (HAS_SCORE
              ? '已提交待复核（模拟）：submissionId=' + newSub + '，状态 PENDING_REVIEW，revision=' + state.revision + '。即将返回医生工作台“量表记录”…'
              : '原始记录已提交待复核（未评分变体，模拟）：submissionId=' + newSub + '，状态 PENDING_REVIEW，revision=' + state.revision + '。即将返回医生工作台“量表记录”…'))
      };
      state.returnLink = { url: returnTarget(), label: PATIENT_FINAL ? '返回患者端 · 我的评估' : '返回医生工作台 · 量表记录' };
      render();
      returnToRepoFrontend();
    }
  });

  if (!HAS_SCORE) {
    window.addEventListener('beforeunload', persistDraft);
  }

  render();
  if (API) loadApiRecord();
})();
