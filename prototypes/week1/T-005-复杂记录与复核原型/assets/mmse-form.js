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
  var D = window.MMSE;
  var PENTAGON_SVG = D.PENTAGON_SVG;
  var WATCH_SVG = D.WATCH_SVG, PENCIL_SVG = D.PENCIL_SVG;
  var SECTIONS = D.SECTIONS;
  var SCORE_OPTIONS = D.SCORE_OPTIONS;

  var ACCOUNTS = {
    zhang: {
      key: 'zhang', label: '录入员 01', role: '医务人员 · 示例一院',
      actions: ['READ', 'EDIT', 'ASSESS', 'SUBMIT'],
      canAssess: true, canSubmit: true, visible: true, preload: null
    },
    staff_mmse: {
      key: 'staff_mmse', label: '录入员 02', role: '医务人员 · 示例一院',
      actions: ['READ', 'EDIT'],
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
        answer: '', unable: false, retries: '', score: 'UNANSWERED',
        evidence: '', evidenceUrl: '', evidenceKind: '', mediaStatus: '',
        recording: false, voiceSaved: false, voiceName: '', voiceUrl: '', voiceSource: '',
        rawTranscript: '', simplifiedNote: '', drawing: ''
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
      feedback: null, lastResponse: '', demoResult: '', doctorAudio: null, submittedSections: {}
    };
  }

  // 未评分版：提交记录 / 暂存的草稿保存在浏览器本地（localStorage），刷新后仍可回读
  function persistDraft() {
    if (HAS_SCORE) return;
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
    if (HAS_SCORE) return null;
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
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* ignore */ }
  }

  var state = freshState('zhang');
  var restoredDraft = restoreDraft();
  if (restoredDraft) state = restoredDraft;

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
      '</div></div>';
  }

  function voiceInfoHtml(item, f) {
    if (!f.voiceName && !f.rawTranscript) return '';
    if (!HAS_SCORE) return wechatVoiceHtml(item, f);
    return '<div class="mmse-voice-info">' +
      '<span class="status done">患者语音已保存：' + escapeHtml(f.voiceName || '（未命名）') + (f.voiceSource === '模拟录音' ? '（模拟录音）' : '') + '</span>' +
      (f.voiceUrl ? '<audio controls preload="none" src="' + escapeHtml(f.voiceUrl) + '"></audio>' : '') +
      '<p class="hint">原始语音转文字（faster-whisper 接口预留）：' + escapeHtml(f.rawTranscript || '') + '</p>' +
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
      ? '动作视频附件（示意，字段以 T-023 配置为准）· mmse.item_' + p + '.video'
      : '受试者临摹证据 · mmse.item_30.evidence';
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

  // 评分版（医生）：患者上传的执行视频 / 临摹图片在此查看（先放示例，真实环境替换为患者端提交的文件）
  function mediaBlockHtml(item, mediaKind) {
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

  // ---------- 患者语音：语音转文字辅助键盘填写（STT / Agents 简化接口预留） ----------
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
    // 预留的语音识别（STT）接口：后续接 faster-whisper；当前返回示例转写辅助键盘填写
    D.SPEECH.stt(audio, n, function (err, text) {
      f.rawTranscript = text || '';
      if (text) {
        groupItemsFor(n).forEach(function (g) {
          if (!state.fields[g].unable) state.fields[g].answer = text;
        });
      }
      state.dirty = true;
      state.feedback = HAS_SCORE ? {
        type: 'info',
        text: '语音转文字（faster-whisper 接口预留）：已将示例转写填入 2.' + n + '，可用键盘继续修改；患者语音 ' + f.voiceName + ' 已保存。'
      } : null;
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
      // 无麦克风环境：降级为模拟录音，仍通过预留 STT 接口给出示例转写辅助键盘填写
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
      '<video class="mmse-capture-live" autoplay muted playsinline></video>' +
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

  function closeCapture() {
    var dialog = ensureCaptureDialog();
    if (captureState) {
      if (captureState.mediaRecorder && captureState.mediaRecorder.state !== 'inactive') {
        try { captureState.mediaRecorder.onstop = null; captureState.mediaRecorder.stop(); } catch (e) { /* ignore */ }
      }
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
      if (ctx && video) ctx.drawImage(video, 0, 0, width, height);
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
    var chunks = [];
    var recorder;
    try { recorder = new MediaRecorder(captureState.stream); } catch (e) { finishCaptureVideo(''); return; }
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
    stopStream(stream);
    captureState = null;
    try { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); } catch (e) { /* ignore */ }
    dialog.innerHTML = '';
    clearMediaError(n);
    revalidateIfShown();
    render();
  }


  function account() { return ACCOUNTS[state.account]; }
  function canEdit() {
    return account().visible && account().canAssess &&
      (state.status === 'DRAFT' || state.status === 'RETURNED');
  }
  function canSubmit() {
    return account().visible && account().canSubmit &&
      (state.status === 'DRAFT' || state.status === 'RETURNED');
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
        total: (scored === 30 && scoreUnable === 0) ? ones : null
      };
    }
    var recorded = 0, answerUnable = 0, answerMissing = 0;
    for (i = 1; i <= 30; i++) {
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
    if (s.total !== null) return '30 项评分均为有效数值（1 / 0），合计 ' + s.total + ' / 30。总分由服务端规则生成，此处为本地预估。';
    if (s.unanswered > 0) return '还有 ' + s.unanswered + ' 项未评：缺项不按 0 分计，不生成总分。';
    return '有 ' + s.unable + ' 项“无法完成”：评分项不全为有效数值，不生成总分。';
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
      if (cur.retries !== old.retries) {
        var lines = cur.retries.split(/\r?\n/).map(function (line) { return line.trim(); }).filter(Boolean).slice(0, 5);
        changes.push({ fieldId: 'mmse.item_' + p + '.retries', occurrenceKey: 'default', answerState: lines.length ? 'ANSWERED' : 'UNANSWERED', value: lines.length ? lines : null });
      }
      if (HAS_SCORE && cur.score !== old.score) {
        var curScore = scoreDescriptor(cur.score);
        scoreChanges.push({ fieldId: 'mmse.item_' + p + '.score', occurrenceKey: 'default', answerState: curScore.answerState, value: curScore.value });
      }
    }
    if (changes.length) payload.changes = changes;
    if (scoreChanges.length) payload.scoreChanges = scoreChanges;
    return payload;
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
      '<div class="account"><div><span class="account-name">' + acc.label + '</span>' +
      '<span class="account-role">' + acc.role + '</span></div>' +
      '<a class="nav-button" href="' + back + '">' + icon('logout') + '退出当前用户</a></div>';
  }

  function demoSummary(acc) {
    if (acc.key === 'zhang') {
      return HAS_SCORE
        ? '有效操作 READ / EDIT / ASSESS / SUBMIT：已完成评分版，每题的评分控件直接写在原答旁边，可暂存草稿并提交待复核。'
        : '有效操作 READ / EDIT / ASSESS / SUBMIT：未完成／未评分版，不显示评分模块，仅记录原始回答与观察。';
    }
    if (acc.key === 'staff_mmse') {
      return HAS_SCORE
        ? '有效操作 READ / EDIT，缺少 ASSESS：MMSE 施测与评分字段只读（rec-01 修订号 4）；绕过前端写入评分返回 403 FORBIDDEN。'
        : '有效操作 READ / EDIT，缺少 ASSESS：MMSE 施测记录字段只读（rec-01 修订号 4）。';
    }
    return '未获 rec-01 记录授权：读取与写入统一返回 404 NOT_FOUND，不显示任何患者或记录信息。';
  }

  function demoBarHtml(acc) {
    var options = [
      ['zhang', 'zhang（医生 · READ / EDIT / ASSESS / SUBMIT）'],
      ['staff_mmse', 'staff_mmse（医务录入 · READ / EDIT，无 ASSESS）'],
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
      (HAS_SCORE ? '' : '<p class="hint">' + demoSummary(acc) + '</p>') + '</section>';
  }

  function profileHtml(acc) {
    return '<section class="panel profile-banner" aria-label="记录信息" style="margin-bottom:18px"><dl class="meta">' +
      '<div><dt>患者</dt><dd>示例患者甲 · P-001</dd></div>' +
      '<div><dt>评估日期</dt><dd>2026-12-16</dd></div>' +
      '<div><dt>记录编号</dt><dd>rec-01</dd></div>' +
      '<div><dt>量表版本</dt><dd>ad-course-mmse-v1</dd></div>' +
      '<div><dt>状态</dt><dd>' + statusBadgeHtml() + '</dd></div>' +
      '<div><dt>修订号</dt><dd class="code">' + state.revision + '</dd></div>' +
      '<div><dt>填报账号</dt><dd>' + acc.label + '（' + acc.key + '）</dd></div>' +
      '</dl></section>';
  }

  // 未评分版：即刻记忆 / 延迟回忆的题项只留语音输入，不显示题面文字
  function isVoiceOnly(item) {
    return !HAS_SCORE && !!item.voiceOnly;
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
  // 整节合并为一题提交的章节（未评分版的即刻记忆/延迟回忆；最终患者版的指令题也合并）
  function isGroupSection(sec) {
    if (HAS_SCORE) return false;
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
    return '请输入您的回答';
  }

  // 未评分版：这些整节合并的题目共用同一个患者回答（键入或语音输入）
  function groupItemsFor(n) {
    if (HAS_SCORE) return [n];
    for (var i = 0; i < SECTIONS.length; i++) {
      var sec = SECTIONS[i];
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
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    }
    state.doctorAudio = null;
  }
  function toggleDoctorAudio(n) {
    var item = findItem(n);
    if (!item) return;
    var synth = (typeof window !== 'undefined' && window.speechSynthesis) ? window.speechSynthesis : null;
    var cur = state.doctorAudio;
    if (cur && cur.item === n) {
      if (!cur.paused) {
        cur.paused = true;
        stopDoctorAudioTimer();
        if (synth && typeof synth.pause === 'function') { try { synth.pause(); } catch (e) { /* ignore */ } }
      } else {
        cur.paused = false;
        if (synth && typeof synth.resume === 'function') { try { synth.resume(); } catch (e) { /* ignore */ } }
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

  // 评分版（医生）：患者录音音轨（可拖动进度条 + 播放/暂停）
  var audioTrack = { item: null, time: 0, playing: false, timer: null };
  function trackDuration(n) {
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
    if (label) label.textContent = fmtClock(t) + ' / ' + fmtClock(dur);
  }
  function stopTrackTimer() {
    if (audioTrack.timer) { clearInterval(audioTrack.timer); audioTrack.timer = null; }
  }
  function stopTrack() {
    stopTrackTimer();
    var prev = audioTrack.item;
    audioTrack.item = null; audioTrack.time = 0; audioTrack.playing = false;
    if (prev !== null) refreshTrackNode(prev);
  }
  function startTrackTimer() {
    stopTrackTimer();
    audioTrack.timer = setInterval(function () {
      if (!audioTrack.playing || audioTrack.item === null) return;
      var n = audioTrack.item;
      var dur = trackDuration(n);
      audioTrack.time = Math.min(dur, audioTrack.time + 0.2);
      if (audioTrack.time >= dur) {
        audioTrack.playing = false;
        stopTrackTimer();
      }
      refreshTrackNode(n);
    }, 200);
  }
  function toggleTrack(n) {
    if (audioTrack.item === n && audioTrack.playing) {
      audioTrack.playing = false;
      stopTrackTimer();
      refreshTrackNode(n);
      return;
    }
    if (audioTrack.item !== n) {
      var prev = audioTrack.item;
      audioTrack.item = n;
      audioTrack.time = 0;
      audioTrack.playing = false;
      if (prev !== null) refreshTrackNode(prev);
    } else if (audioTrack.time >= trackDuration(n)) {
      audioTrack.time = 0;
    }
    audioTrack.playing = true;
    refreshTrackNode(n);
    startTrackTimer();
  }
  function seekTrack(n, value) {
    var dur = trackDuration(n);
    var t = Math.max(0, Math.min(dur, isNaN(value) ? 0 : value));
    if (audioTrack.item !== n) {
      var prev = audioTrack.item;
      audioTrack.item = n;
      audioTrack.playing = false;
      stopTrackTimer();
      if (prev !== null) refreshTrackNode(prev);
    }
    audioTrack.time = t;
    if (t >= dur) { audioTrack.playing = false; stopTrackTimer(); }
    refreshTrackNode(n);
  }
  function trackHtml(item) {
    var dur = trackDuration(item.n);
    var active = audioTrack.item === item.n;
    var t = active ? Math.min(audioTrack.time, dur) : 0;
    var playing = active && audioTrack.playing;
    var pct = dur ? Math.min(100, t / dur * 100) : 0;
    return '<div class="mmse-track" data-track="' + item.n + '" data-duration="' + dur + '">' +
      '<button type="button" class="mmse-track-toggle' + (playing ? ' is-playing' : '') + '" data-action="track-toggle" data-item="' + item.n + '"' +
      ' aria-label="' + (playing ? '暂停患者录音' : '播放患者录音') + '">' + (playing ? '❚❚' : '▶') + '</button>' +
      '<input type="range" class="mmse-track-range" min="0" max="' + dur + '" step="0.1" value="' + t.toFixed(1) + '" data-track-range="' + item.n + '"' +
      ' style="--p:' + pct.toFixed(1) + '%" aria-label="2.' + item.n + ' 患者录音进度">' +
      '<span class="mmse-track-time" data-track-time="' + item.n + '">' + fmtClock(t) + ' / ' + fmtClock(dur) + '</span>' +
      '</div>';
  }

  function voiceBtnHtml(item, f) {
    var editable = canEdit();
    var dis = editable ? '' : ' disabled';
    return '<button type="button" class="button mmse-voice-btn' + (HAS_SCORE ? '' : ' mmse-wx-voice-btn') + (f.recording ? ' is-recording' : '') +
      '" data-action="voice" data-item="' + item.n + '"' + dis + '>' +
      (HAS_SCORE ? '' : '<svg class="mmse-wx-mic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-5a3.5 3.5 0 0 0-7 0v5A3.5 3.5 0 0 0 12 15z"></path><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3.5M9 20.5h6"></path></svg>') +
      (f.recording ? '停止录音' : '语音输入') + '</button>';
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
    var dis = editable ? '' : ' disabled';
    var ansDis = (!editable || f.unable) ? ' disabled' : '';
    var ids = sec.items.map(function (it) { return it.n; }).join(',');
    var range = '2.' + rep.n + (last.n !== rep.n ? '–2.' + last.n : '');
    var stepsText = (PATIENT_FINAL && sec.finalStepsText) ? sec.finalStepsText : '';
    var mediaHtml = rep.video ? mediaBlockHtml(rep, 'video') : '';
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
      ' placeholder="' + (PATIENT_FINAL ? '请输入您的回答，或点击“语音输入”录音' : '键入患者回答，或点击“语音输入”录音') + '"' + ansDis + '>' +
      (PATIENT_FINAL
        ? '<label class="mmse-unable"><input type="checkbox" data-unable="' + rep.n + '" data-group="' + ids + '"' + (f.unable ? ' checked' : '') + dis + '> 无法完成</label>'
        : '') +
      voiceBtnHtml(rep, f) + '</div>' +
      '<p class="field-error mmse-inline-error" id="answer-' + p + '-error" hidden></p>' +
      voiceInfoHtml(rep, f) + mediaHtml +
      '</div>';
  }

  function itemHtml(item) {
    var p = pad(item.n);
    var f = state.fields[item.n];
    var editable = canEdit();
    var dis = editable ? '' : ' disabled';
    var ansDis = (!editable || f.unable) ? ' disabled' : '';
    var kind = item.kind || 'raw';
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
          (f.score === entry[0] ? ' checked' : '') + dis + '>' + entry[1] + '</label>';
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
    var drawPad = !HAS_SCORE && kind === 'draw';

    // 评分版（医生）：答题块换成审核块——患者录音 + 录音转文字，医生据此评分
    var reviewBlock = HAS_SCORE
      ? '<div class="mmse-review-block" id="answer-' + p + '">' +
        '<div class="mmse-review-row"><span class="mmse-track-label">患者录音</span>' + trackHtml(item) + '</div>' +
        '<div class="mmse-stt"><span class="mmse-answer-kind">录音转文字</span>' +
        '<p class="mmse-stt-text" id="transcript-' + p + '">' + escapeHtml(D.SPEECH.demoTranscript ? D.SPEECH.demoTranscript(item.n) : '') + '</p></div>' +
        '</div>' +
        '<div class="mmse-review-score">' + scoreHtml + '</div>' + errorHtml
      : '';

    var answerLine = drawPad
      ? drawPadHtml(item, f) + errorHtml
      : voiceOnly
        ? '<div class="mmse-answer-line mmse-voice-only" id="answer-' + p + '">' + voiceBtn + '</div>' + errorHtml + voiceInfoHtml(item, f)
        : HAS_SCORE
          ? reviewBlock
          : (PATIENT_FINAL ? '' : '<span class="mmse-answer-kind">' + displayAnswerLabel(kind) + '</span>') +
            '<div class="mmse-answer-line" id="answer-' + p + '">' + inputHtml +
            '<label class="mmse-unable"><input type="checkbox" data-unable="' + item.n + '"' + (f.unable ? ' checked' : '') + dis + '> 无法完成</label>' +
            voiceBtn + scoreHtml + '</div>' + errorHtml + voiceInfoHtml(item, f);

    var retryHtml = kind === 'retry' && HAS_SCORE
      ? '<div class="mmse-retries"><span class="mmse-answer-kind">补练呈现记录（第 2–6 遍）</span>' +
        '<textarea data-retries="' + item.n + '" placeholder="可选：首遍未完全答出时，按实际呈现顺序记录第 2–6 遍复述（每行一遍，最多 5 遍，不计分）"' + dis + '>' + escapeHtml(f.retries) + '</textarea></div>'
      : '';

    var mediaHtml = '';
    if (item.evidence) mediaHtml = HAS_SCORE ? mediaBlockHtml(item, 'image') : '';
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
        '动作题视频（2.25–2.28）通过附件接口上传并关联到本记录 rec-01，读取按记录归属授权；动作题视频在提交前须上传。</p>' : '') +
      '</div>';
  }

  function sectionHtml(sec) {
    // 未评分版：已提交的章节收起为只读状态，不能再回到本节修改，但记录已保存在 state / 本地存储中
    if (!HAS_SCORE && state.submittedSections[sec.id]) {
      return '<section class="panel stack mmse-section is-submitted" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
        '<div class="section-title"><h2 id="' + sec.id + '-title">' + sectionTitle(sec) + '</h2>' +
        '<span class="status done">' + (PATIENT_FINAL ? '已提交' : '已提交 · 不可回翻') + '</span></div></section>';
    }
    // 最终患者版：不显示大题说明框；即刻记忆的「朗读题目」按钮放到标题行右侧
    // 最终患者版不显示大题说明框；评分版（医生）去掉第一节题头说明
    var instruction = (PATIENT_FINAL || (HAS_SCORE && sec.id === 'section-1')) ? '' : sectionInstruction(sec);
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
    var body = isGroupSection(sec) ? voiceGroupHtml(sec) : sec.items.map(itemHtml).join('');
    var promptHtml = (PATIENT_FINAL && sec.finalPrompt)
      ? '<p class="mmse-final-prompt">' + escapeHtml(sec.finalPrompt) + '</p>'
      : '';
    var submitRow = !HAS_SCORE
      ? '<div class="row mmse-section-actions">' +
        '<button type="button" class="button" data-action="submit-section" data-section="' + sec.id + '">提交本节</button></div>'
      : '';
    return '<section class="panel stack mmse-section" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
      '<div class="section-title"><h2 id="' + sec.id + '-title">' + sectionTitle(sec) + '</h2>' +
      (PATIENT_FINAL ? titleSpeakBtn : '<span>' + sec.range + ' · 共 ' + sec.items.length + ' 题</span>') + '</div>' +
      promptHtml + instructionHtml +
      '<div>' + body + '</div>' + submitRow + '</section>';
  }

  function formHtml() {
    var editable = canEdit();
    var submit = canSubmit();
    var buttons = [
      editable ? '<button type="submit" class="button" name="intent" value="save">' + (PATIENT_FINAL ? '暂存' : '暂存草稿') + '</button>' : '',
      submit ? '<button type="submit" class="button primary" name="intent" value="submit">' + (PATIENT_FINAL ? '提交' : '提交待复核') + '</button>' : '',
      editable ? '<button type="button" class="button" data-action="reset-demo">' + (PATIENT_FINAL ? '清空重填' : '重置表单') + '</button>' : ''
    ].filter(Boolean).join('');
    var hintText;
    if (state.status === 'PENDING_REVIEW') {
      hintText = '当前记录为待复核状态：只读展示已提交内容，复核由获 REVIEW 的医生在复核页处理。';
    } else if (!account().canAssess) {
      hintText = '当前账号缺少 ASSESS：MMSE 施测记录字段只读（有效操作仅 READ / EDIT）；提交需 SUBMIT 权限。';
    } else if (HAS_SCORE) {
      hintText = '评分版（医生）：每题查看患者录音与录音转文字后评分。草稿允许暂缺；提交时检查 30 项人工评分均已填写或显式选择“无法完成”。';
    } else {
      hintText = '未完成／未评分版：本界面不含评分模块，仅记录原始回答、观察、语音转写辅助填写、动作视频（2.25–2.28）与临摹图片（2.30）。提交时检查 30 项原答／观察均已填写或勾选“无法完成”，并已上传所需的视频与图片。';
    }
    return '<form id="mmse-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      SECTIONS.map(sectionHtml).join('') +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      (PATIENT_FINAL ? '' : '<p class="hint">' + hintText + '</p>') +
      '</section></form>';
  }

  function asideHtml() {
    var links = SECTIONS.map(function (sec) {
      var navLabel = sectionNavLabel(sec);
      if (!HAS_SCORE && state.submittedSections[sec.id]) {
        return '<span class="section-link-done">' + navLabel + ' <span class="code">已提交</span></span>';
      }
      return '<a href="#' + sec.id + '">' + navLabel + ' <span id="' + sec.id + '-count" class="code"></span></a>';
    }).join('');
    var totalCard = PATIENT_FINAL ? '' : (HAS_SCORE
      ? '<div class="mmse-total-card"><h3>预估总分</h3><p id="mmse-total" class="metric" style="font-size:28px">—</p>' +
        '<p id="mmse-total-hint" class="hint"></p></div>'
      : '<div class="mmse-total-card"><h3>评分状态</h3><p class="metric" style="font-size:22px">未评分</p></div>');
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
      (PATIENT_FINAL ? '' :
        '<details class="mmse-preview"' + (state.lastResponse ? ' open' : '') + '><summary>接口数据预览（示意）</summary><pre id="payload-preview"></pre></details>' +
        (state.lastResponse ? '<div class="mmse-result"><h3>最近一次模拟响应</h3><pre>' + escapeHtml(state.lastResponse) + '</pre></div>' : '') +
        (state.demoResult ? '<div class="mmse-result"><h3>UC-03 模拟写入评分</h3><pre>' + escapeHtml(state.demoResult) + '</pre></div>' : '')) +
      '</aside>';
  }

  function render() {
    var topbarEl = document.getElementById('topbar');
    if (topbarEl) topbarEl.innerHTML = topbarHtml();
    var acc = account();
    var html = PATIENT_FINAL ? '' :
      ('<a class="back" href="index.html"><span class="icon icon-arrow icon-back" aria-hidden="true"></span>返回 T-005 原型导航</a>' +
        (HAS_SCORE ? demoBarHtml(acc) : ''));
    if (!acc.visible) {
      html += pageHeadHtml('无权访问或不存在', '当前账号未获该记录授权 · 统一 404 响应', '<span class="status returned">404 NOT_FOUND</span>');
      html += '<section class="panel stack">' +
        '<p class="notice error">无权访问或不存在。当前账号未获 rec-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-01 与 PATCH /api/scale-records/rec-01/answers 均返回 404 NOT_FOUND。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    if (PATIENT_FINAL) {
      html += pageHeadHtml('简明精神状态检查（MMSE）', '', '');
    } else {
      var subtitle = HAS_SCORE ? '' : '来源 SRC-01 p14–15 · 未完成／未评分版（无评分模块）';
      html += pageHeadHtml('简明精神状态检查（MMSE）', subtitle, statusBadgeHtml());
    }
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    if (HAS_SCORE) html += profileHtml(acc);
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
    initDrawPads();
  }

  function setText(selector, text) {
    var el = app.querySelector(selector);
    if (el) el.textContent = text;
  }

  function sectionDoneCount(sec) {
    if (HAS_SCORE) return sec.items.filter(function (item) { return state.fields[item.n].score !== 'UNANSWERED'; }).length;
    return sec.items.filter(function (item) { return answerDescriptor(state.fields[item.n]).answerState !== 'UNANSWERED'; }).length;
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
    }
    SECTIONS.forEach(function (sec) {
      setText('#' + sec.id + '-count', sectionDoneCount(sec) + ' / ' + sec.items.length);
    });
    var caption = app.querySelector('#save-caption');
    if (caption) {
      var text, mark = '';
      if (state.status === 'PENDING_REVIEW') { text = PATIENT_FINAL ? '已提交' : '已提交待复核'; mark = 'saved'; }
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
          var scoreError = app.querySelector('#score-' + p + '-error');
          if (scoreError) {
            scoreError.hidden = !scoreSet[n];
            scoreError.textContent = scoreSet[n] ? '请选择评分（或显式选择“无法完成”）。' : '';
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

  // 单节缺少的内容：评分版检查本节评分，未评分版检查本节原答／观察；
  // 两个版本都检查该节动作题视频（2.25–2.28）与临摹图片（2.30）。
  function sectionIssues(sec) {
    var issues = [];
    if (isGroupSection(sec)) {
      var rep = sec.items[0];
      var last = sec.items[sec.items.length - 1];
      var rangeLabel = '2.' + rep.n + (last.n !== rep.n ? '–2.' + last.n : '');
      if (answerDescriptor(state.fields[rep.n]).answerState === 'UNANSWERED') {
        issues.push({
          n: rep.n, kind: 'answer', id: 'answer-' + pad(rep.n),
          label: rangeLabel + (PATIENT_FINAL ? ' 的回答未填写' : ' 的患者回答未填写')
        });
      }
      if (rep.video && !state.fields[rep.n].evidence) {
        issues.push({
          n: rep.n, kind: 'media', id: 'media-' + pad(rep.n),
          label: rangeLabel + ' 的动作视频未上传'
        });
      }
      return issues;
    }
    sec.items.forEach(function (item) {
      var f = state.fields[item.n];
      var drawPad = !HAS_SCORE && item.kind === 'draw';
      var missing = HAS_SCORE
        ? f.score === 'UNANSWERED'
        : (!drawPad && answerDescriptor(f).answerState === 'UNANSWERED');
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
        if (item.video && !f.evidence) {
          issues.push({
            n: item.n, kind: 'media', id: 'media-' + pad(item.n),
            label: '2.' + item.n + '「' + shortText(qtext) + '」的动作视频未上传'
          });
        }
        if (item.evidence) {
          if (drawPad) {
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
      if (!HAS_SCORE) clearAnswerError(n);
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
      if (input) input.disabled = !canEdit() || target.checked;
      state.dirty = true;
      if (!HAS_SCORE) clearAnswerError(un);
      revalidateIfShown();
      updateDerived();
    } else if (target.matches('[data-file-item]')) {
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
      var result = D.SPEECH.tts(D.ttsText(ttsItem));
      if (HAS_SCORE) {
        state.feedback = {
          type: 'info',
          text: result.ok
            ? '正在朗读 2.' + speakN + ' 题目文字（TTS 接口预留：当前使用浏览器语音；原文字保留在题面）。'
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
    if (action === 'submit-section') {
      var submitSecId = button.dataset.section;
      var submitSec = null;
      var submitSecIdx = -1;
      for (var si = 0; si < SECTIONS.length; si++) {
        if (SECTIONS[si].id === submitSecId) { submitSec = SECTIONS[si]; submitSecIdx = si; break; }
      }
      if (!submitSec || !canEdit() || state.submittedSections[submitSec.id]) return;
      var secProblems = sectionIssues(submitSec);
      if (secProblems.length) {
        showValidationIssues(secProblems, true);
        return;
      }
      cancelDoctorAudio();
      state.submittedSections[submitSec.id] = true;
      state.revision += 1;
      state.savedFields = clone(state.fields);
      state.dirty = false;
      state.feedback = { type: 'ok', text: PATIENT_FINAL ? '本节已提交，不能返回修改。' : '本节已提交，记录已保存；不能回翻本节。' };
      persistDraft();
      render();
      // 自动定位到下一节未提交的部分
      for (var ni = submitSecIdx + 1; ni < SECTIONS.length; ni++) {
        if (!state.submittedSections[SECTIONS[ni].id]) {
          var nextSecEl = document.getElementById(SECTIONS[ni].id);
          if (nextSecEl) nextSecEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
          break;
        }
      }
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
      var response = { code: 'FORBIDDEN', message: '当前账号缺少该评分字段所需的 ASSESS 权限' };
      state.demoResult = 'PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' + JSON.stringify(request, null, 2) +
        '\n\nRESPONSE 403\n' + JSON.stringify(response, null, 2) +
        '\n\n拒绝后：该评分字段仍为 1，修订号仍为 ' + state.revision + '，无本次请求对应的评分变更日志；页面保持原分值。';
      render();
    }
  });

  app.addEventListener('submit', function (event) {
    if (event.target.id !== 'mmse-form') return;
    event.preventDefault();
    var intent = event.submitter ? event.submitter.value : '';
    if (intent === 'save') {
      if (!canEdit()) return;
      var request = buildPayload();
      if (!request.changes && !request.scoreChanges) {
        state.feedback = { type: 'info', text: PATIENT_FINAL ? '没有需要保存的修改。' : '没有需要暂存的修改，未递增修订号。' };
        render();
        return;
      }
      state.revision += 1;
      state.savedFields = clone(state.fields);
      state.dirty = false;
      var response = { recordId: 'rec-01', status: state.status, revision: state.revision };
      if (request.changes) response.answers = request.changes;
      if (request.scoreChanges) response.scores = request.scoreChanges;
      state.lastResponse = 'PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' +
        JSON.stringify(request, null, 2) + '\n\nRESPONSE 200\n' + JSON.stringify(response, null, 2);
      state.feedback = { type: 'ok', text: PATIENT_FINAL ? '已暂存。' : '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
      persistDraft();
      render();
      return;
    }
    if (intent === 'submit') {
      if (!canSubmit()) return;
      var issues = currentIssues();
      showValidationIssues(issues, true);
      if (issues.length) {
        revalidateIfShown();
        updateDerived();
        return;
      }
      var calls = [];
      var saveRequest = buildPayload();
      if (saveRequest.changes || saveRequest.scoreChanges) {
        var patchResponse = { recordId: 'rec-01', status: state.status, revision: state.revision + 1 };
        if (saveRequest.changes) patchResponse.answers = saveRequest.changes;
        if (saveRequest.scoreChanges) patchResponse.scores = saveRequest.scoreChanges;
        state.revision += 1;
        state.savedFields = clone(state.fields);
        calls.push('PATCH /api/scale-records/rec-01/answers\n\nREQUEST\n' + JSON.stringify(saveRequest, null, 2) +
          '\n\nRESPONSE 200\n' + JSON.stringify(patchResponse, null, 2));
      }
      var submitRequest = { expectedRevision: state.revision };
      state.revision += 1;
      state.status = 'PENDING_REVIEW';
      state.submissionId = 'sub-01';
      state.dirty = false;
      if (!HAS_SCORE) {
        SECTIONS.forEach(function (sec) { state.submittedSections[sec.id] = true; });
      }
      persistDraft();
      var submitResponse = { submissionId: 'sub-01', status: 'PENDING_REVIEW', revision: state.revision };
      calls.push('POST /api/scale-records/rec-01/submissions\n\nREQUEST\n' + JSON.stringify(submitRequest, null, 2) +
        '\n\nRESPONSE 201\n' + JSON.stringify(submitResponse, null, 2));
      state.lastResponse = calls.join('\n\n────────\n\n');
      state.feedback = {
        type: 'ok',
        text: PATIENT_FINAL ? '提交成功，感谢您的配合。' : (HAS_SCORE
          ? '已提交待复核（模拟）：submissionId=sub-01，状态 PENDING_REVIEW，revision=' + state.revision + '。真实环境由后端校验必填项并保存快照。'
          : '原始记录已提交待复核（未评分变体，模拟）：submissionId=sub-01，状态 PENDING_REVIEW，revision=' + state.revision + '。真实环境按 T-012 校验评分完整性，评分齐全后由获 ASSESS 的医务人员提交。')
      };
      render();
    }
  });

  if (!HAS_SCORE) {
    window.addEventListener('beforeunload', persistDraft);
  }

  render();
})();
