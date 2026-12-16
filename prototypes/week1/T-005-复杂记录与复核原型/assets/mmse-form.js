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
  var D = window.MMSE;
  var PENTAGON_SVG = D.PENTAGON_SVG;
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
        rawTranscript: '', simplifiedNote: ''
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
      feedback: null, lastResponse: '', demoResult: ''
    };
  }

  var state = freshState('zhang');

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

  function voiceInfoHtml(item, f) {
    if (!f.voiceName && !f.rawTranscript) return '';
    return '<div class="mmse-voice-info">' +
      '<span class="status done">患者语音已保存：' + escapeHtml(f.voiceName || '（未命名）') + (f.voiceSource === '模拟录音' ? '（模拟录音）' : '') + '</span>' +
      (f.voiceUrl ? '<audio controls preload="none" src="' + escapeHtml(f.voiceUrl) + '"></audio>' : '') +
      '<p class="hint">原始语音转文字（faster-whisper 接口预留）：' + escapeHtml(f.rawTranscript || '') + '</p>' +
      '<div class="row"><button type="button" class="link" data-action="simplify" data-item="' + item.n + '">Agents 文字简化（接口预留）</button>' +
      (f.simplifiedNote ? '<span class="hint">' + escapeHtml(f.simplifiedNote) + '</span>' : '') + '</div></div>';
  }

  function mediaBlockHtml(item, mediaKind) {
    var p = pad(item.n);
    var f = state.fields[item.n];
    var editable = canEdit();
    var dis = editable ? '' : ' disabled';
    var isVideo = mediaKind === 'video';
    var fieldTag = isVideo
      ? '动作视频附件（示意，字段以 T-023 配置为准）· mmse.item_' + p + '.video'
      : '受试者临摹证据 · mmse.item_30.evidence';
    var hintLabel = isVideo
      ? '要求做动作的题目：患者需上传执行视频（可本地上传，也可申请摄像权限录制）'
      : '上交图片的题目：可本地上传图片，也可申请拍照权限拍摄';
    var uploaded;
    if (f.evidence) {
      uploaded = '<span class="status done">已上传：' + escapeHtml(f.evidence) + '</span>';
      if (f.evidenceUrl) {
        uploaded += isVideo
          ? '<video class="mmse-media-preview" controls preload="metadata" src="' + escapeHtml(f.evidenceUrl) + '"></video>'
          : '<img class="mmse-media-preview" alt="2.' + item.n + ' 临摹作答图片预览" src="' + escapeHtml(f.evidenceUrl) + '">';
      }
    } else {
      uploaded = '<span class="hint">' + (isVideo ? '未上传：要求做动作的题目需上传执行视频。' : '未上传：请上传受试者临摹图片。') + '</span>';
    }
    return '<div class="mmse-media" id="media-' + p + '">' +
      '<span class="mmse-answer-kind">' + fieldTag + '</span>' +
      '<span class="hint">' + hintLabel + '</span>' +
      uploaded +
      '<div class="row">' +
      '<button type="button" class="button" data-action="upload-local" data-kind="' + mediaKind + '" data-item="' + item.n + '"' + dis + '>' + (isVideo ? '本地上传视频' : '本地上传图片') + '</button>' +
      '<button type="button" class="button" data-action="request-camera" data-kind="' + (isVideo ? 'video' : 'photo') + '" data-item="' + item.n + '"' + dis + '>' + (isVideo ? '申请摄像权限录制' : '申请拍照权限') + '</button>' +
      '<span class="hint" id="media-status-' + p + '">' + escapeHtml(f.mediaStatus || '') + '</span>' +
      '</div>' +
      '<input type="file" class="hidden-file" id="file-' + p + '" accept="' + (isVideo ? 'video/*' : 'image/*') + '" data-file-item="' + item.n + '" data-file-kind="' + mediaKind + '"' + dis + '>' +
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
    // 预留的语音转文字（STT）接口：后续接 faster-whisper；当前返回示例转写辅助键盘填写
    D.SPEECH.stt(audio, n, function (err, text) {
      f.rawTranscript = text || '';
      if (text && !f.unable) f.answer = text;
      state.dirty = true;
      state.feedback = {
        type: 'info',
        text: '语音转文字（faster-whisper 接口预留）：已将示例转写填入 2.' + n + '，可用键盘继续修改；患者语音 ' + f.voiceName + ' 已保存。'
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
      f.mediaStatus = '当前环境不支持摄像头，请使用本地上传';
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
      state.fields[n].mediaStatus = '未获得' + (kind === 'photo' ? '拍照' : '摄像') + '权限（可改用本地上传）';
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
        ? '有效操作 READ / EDIT，缺少 ASSESS：MMSE 施测与评分字段只读（rec-01 修订号 4，mmse.item_01.score=1）；绕过前端写入评分返回 403 FORBIDDEN。'
        : '有效操作 READ / EDIT，缺少 ASSESS：MMSE 施测记录字段只读（rec-01 修订号 4，mmse.item_01.answer="2049"）。';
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
      '<p class="hint">' + demoSummary(acc) + '</p></section>';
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
      ? '<textarea data-answer="' + item.n + '" placeholder="' + answerPlaceholder(kind) + '"' + ansDis + '>' + escapeHtml(f.answer) + '</textarea>'
      : '<input type="text" data-answer="' + item.n + '" value="' + escapeHtml(f.answer) + '" placeholder="' + answerPlaceholder(kind) + '"' + ansDis + '>';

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

    var voiceBtn = '<button type="button" class="button mmse-voice-btn' + (f.recording ? ' is-recording' : '') +
      '" data-action="voice" data-item="' + item.n + '"' + dis + '>' + (f.recording ? '停止录音' : '语音输入') + '</button>';

    var answerLine = '<span class="mmse-answer-kind">' + answerLabel(kind) + '</span>' +
      '<div class="mmse-answer-line" id="answer-' + p + '">' + inputHtml +
      '<label class="mmse-unable"><input type="checkbox" data-unable="' + item.n + '"' + (f.unable ? ' checked' : '') + dis + '> 无法完成</label>' +
      voiceBtn + scoreHtml + '</div>' + errorHtml + voiceInfoHtml(item, f);

    var retryHtml = kind === 'retry'
      ? '<div class="mmse-retries"><span class="mmse-answer-kind">补练呈现记录（第 2–6 遍）· mmse.item_' + p + '.retries</span>' +
        '<textarea data-retries="' + item.n + '" placeholder="可选：首遍未完全答出时，按实际呈现顺序记录第 2–6 遍复述（每行一遍，最多 5 遍，不计分）"' + dis + '>' + escapeHtml(f.retries) + '</textarea></div>'
      : '';

    var mediaHtml = '';
    if (item.evidence) mediaHtml = mediaBlockHtml(item, 'image');
    else if (item.video) mediaHtml = mediaBlockHtml(item, 'video');

    var stimulusHtml = item.stimulus ? '<p class="mmse-stimulus">评定者朗读：' + escapeHtml(item.stimulus) + '</p>' : '';
    var cardHtml = item.textcard
      ? '<div class="mmse-textcard"><span class="hint">文字卡 · 来源 ' + escapeHtml(item.textcardSource || 'SRC-01 p15') + '</span>' +
        '<b>' + escapeHtml(item.textcard) + '</b><span class="hint">请受试者念一念，并按这句话的意思去做</span></div>'
      : '';
    var figureHtml = item.figure
      ? '<div class="mmse-textcard"><span class="hint">题图 · 来源 SRC-01 p15</span>' + PENTAGON_SVG +
        '<span class="hint">请受试者照着这个样子画下来（10 个角、2 个五边形交叉、交集为四边形）</span></div>'
      : '';

    return '<div class="question mmse-item" id="item-' + p + '">' +
      (item.instruction ? '<div class="mmse-instruction" style="margin-bottom:10px"><p>' + escapeHtml(item.instruction) + '</p></div>' : '') +
      '<div class="mmse-item-head"><h3><span class="question-index">2.' + item.n + '</span>' + escapeHtml(item.text) + '</h3>' +
      '<div class="row"><span class="hint code">' + fieldHint + '</span>' +
      '<button type="button" class="link mmse-tts" data-action="speak" data-item="' + item.n + '">朗读题目</button></div></div>' +
      (item.hint ? '<p class="hint mmse-item-hint">' + escapeHtml(item.hint) + '</p>' : '') +
      stimulusHtml + cardHtml + figureHtml +
      answerLine + retryHtml + mediaHtml +
      (mediaHtml ? '<p class="hint" style="margin-top:8px">视频／图片通过附件接口上传并关联到本记录 rec-01，读取按记录归属授权；动作题视频（2.25–2.28）与临摹图片（2.30）在提交前须上传。</p>' : '') +
      '</div>';
  }

  function sectionHtml(sec) {
    return '<section class="panel stack mmse-section" id="' + sec.id + '" aria-labelledby="' + sec.id + '-title">' +
      '<div class="section-title"><h2 id="' + sec.id + '-title">' + sec.title + '</h2>' +
      '<span>' + sec.range + ' · 共 ' + sec.items.length + ' 题</span></div>' +
      (sec.instruction ? '<div class="mmse-instruction"><p>' + escapeHtml(sec.instruction) + '</p></div>' : '') +
      '<div>' + sec.items.map(itemHtml).join('') + '</div></section>';
  }

  function formHtml() {
    var editable = canEdit();
    var submit = canSubmit();
    var buttons = [
      editable ? '<button type="submit" class="button" name="intent" value="save">暂存草稿</button>' : '',
      submit ? '<button type="submit" class="button primary" name="intent" value="submit">提交待复核</button>' : '',
      editable ? '<button type="button" class="button" data-action="reset-demo">重置表单</button>' : ''
    ].filter(Boolean).join('');
    var hintText;
    if (state.status === 'PENDING_REVIEW') {
      hintText = '当前记录为待复核状态：只读展示已提交内容，复核由获 REVIEW 的医生在复核页处理。';
    } else if (!account().canAssess) {
      hintText = '当前账号缺少 ASSESS：MMSE 施测记录字段只读（有效操作仅 READ / EDIT）；提交需 SUBMIT 权限。';
    } else if (HAS_SCORE) {
      hintText = '已完成评分版：每题评分直接写在原答旁边，每题附“朗读题目”与“语音输入”（STT 接口预留 faster-whisper）。草稿允许暂缺；提交时检查 30 项人工评分均已填写或显式选择“无法完成”，并要求 2.25–2.28 动作视频与 2.30 临摹图片已上传。';
    } else {
      hintText = '未完成／未评分版：本界面不含评分模块，仅记录原始回答、观察、语音转写辅助填写、动作视频（2.25–2.28）与临摹图片（2.30）。提交时检查 30 项原答／观察均已填写或勾选“无法完成”，并已上传所需的视频与图片。';
    }
    return '<form id="mmse-form" class="stack" novalidate>' +
      '<div id="form-errors" class="notice error" role="alert" tabindex="-1" hidden></div>' +
      SECTIONS.map(sectionHtml).join('') +
      '<section class="panel stack form-actions" aria-label="表单操作">' +
      '<div class="row between"><p id="save-caption" class="save-caption" role="status"></p>' +
      '<div class="row">' + buttons + '</div></div>' +
      '<p class="hint">' + hintText + '</p>' +
      '</section></form>';
  }

  function asideHtml() {
    var links = SECTIONS.map(function (sec) {
      return '<a href="#' + sec.id + '">' + sec.navLabel + ' <span id="' + sec.id + '-count" class="code"></span></a>';
    }).join('');
    var totalCard = HAS_SCORE
      ? '<div class="mmse-total-card"><h3>预估总分</h3><p id="mmse-total" class="metric" style="font-size:28px">—</p>' +
        '<p id="mmse-total-hint" class="hint"></p></div>'
      : '<div class="mmse-total-card"><h3>评分状态</h3><p class="metric" style="font-size:22px">未评分</p>' +
        '<p class="hint">本界面不含评分模块：评分由获 ASSESS 的医务人员在评分版界面配对录入；当前仅保留原始回答与观察。</p></div>';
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
        '<p class="notice error">无权访问或不存在。当前账号未获 rec-01 的读取授权，页面不显示任何患者姓名、诊断或记录字段，也不说明记录是否存在。</p>' +
        '<p class="hint">GET /api/scale-records/rec-01 与 PATCH /api/scale-records/rec-01/answers 均返回 404 NOT_FOUND。切换上方演示账号可查看 zhang 与 staff_mmse 的界面。</p>' +
        '</section>';
      app.innerHTML = html;
      return;
    }
    var subtitle = '示例患者甲 · P-001 · 示例一院 · 记录 rec-01 · 来源 SRC-01 p14–15 · ' +
      (HAS_SCORE ? '已完成评分版（评分随题内联）' : '未完成／未评分版（无评分模块）');
    html += pageHeadHtml('简明精神状态检查（MMSE）', subtitle, statusBadgeHtml());
    if (state.feedback) {
      html += '<p class="notice' + (state.feedback.type === 'info' ? '' : ' ' + state.feedback.type) + ' mmse-feedback" role="status">' + escapeHtml(state.feedback.text) + '</p>';
    }
    html += profileHtml(acc);
    html += '<div class="workspace">' + formHtml() + asideHtml() + '</div>';
    app.innerHTML = html;
    updateDerived();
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
      if (state.status === 'PENDING_REVIEW') { text = '已提交待复核'; mark = 'saved'; }
      else if (state.dirty) { text = '有未保存的修改'; }
      else if (state.revision > 0) { text = '草稿已暂存'; mark = 'saved'; }
      else { text = '草稿（尚未保存）'; }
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
            answerError.textContent = answerSet[n] ? '请填写原始回答／观察记录，或勾选“无法完成”。' : '';
          }
        }
        var media = app.querySelector('#media-' + p);
        if (media) {
          media.classList.toggle('is-invalid', !!mediaSet[n]);
          var mediaError = app.querySelector('#media-' + p + '-error');
          if (mediaError) {
            mediaError.hidden = !mediaSet[n];
            mediaError.textContent = mediaSet[n]
              ? (item.video ? '请上传执行视频（本地上传或申请摄像权限录制）。' : '请上传临摹图片（本地上传或申请拍照权限）。')
              : '';
          }
        }
      });
    });
    var box = app.querySelector('#form-errors');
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

  // 当前缺少的内容：评分版检查 30 项评分，未评分版检查 30 项原答／观察；
  // 两个版本都检查动作题视频（2.25–2.28）与临摹图片（2.30）。
  function currentIssues() {
    var issues = [];
    SECTIONS.forEach(function (sec) {
      sec.items.forEach(function (item) {
        var f = state.fields[item.n];
        var missing = HAS_SCORE
          ? f.score === 'UNANSWERED'
          : answerDescriptor(f).answerState === 'UNANSWERED';
        if (missing) {
          issues.push({
            n: item.n, kind: HAS_SCORE ? 'score' : 'answer',
            id: (HAS_SCORE ? 'score-' : 'answer-') + pad(item.n),
            label: HAS_SCORE
              ? '2.' + item.n + '「' + shortText(item.text) + '」的评定者评分未填写'
              : '2.' + item.n + '「' + shortText(item.text) + '」的原始回答／观察未填写'
          });
        }
        if (item.video && !f.evidence) {
          issues.push({
            n: item.n, kind: 'media', id: 'media-' + pad(item.n),
            label: '2.' + item.n + '「' + shortText(item.text) + '」的动作视频未上传'
          });
        }
        if (item.evidence && !f.evidence) {
          issues.push({
            n: item.n, kind: 'media', id: 'media-' + pad(item.n),
            label: '2.' + item.n + '「' + shortText(item.text) + '」的临摹图片未上传'
          });
        }
      });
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
    if (target.matches('[data-answer]')) {
      var n = Number(target.dataset.answer);
      state.fields[n].answer = target.value;
      if (state.fields[n].answer.trim() !== '' && state.fields[n].unable) {
        state.fields[n].unable = false;
        var unable = app.querySelector('[data-unable="' + n + '"]');
        if (unable) unable.checked = false;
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
      state.fields[un].unable = target.checked;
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
        mediaStatus: '已通过本地上传选择' + (fKind === 'image' ? '图片' : '视频')
      });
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
        }
      }
      return;
    }
    var button = event.target.closest('[data-action]');
    if (!button) return;
    var action = button.dataset.action;
    if (action === 'speak') {
      var speakN = Number(button.dataset.item);
      var result = D.SPEECH.tts(D.ttsText(findItem(speakN)));
      state.feedback = {
        type: 'info',
        text: result.ok
          ? '正在朗读 2.' + speakN + ' 题目文字（TTS 接口预留：当前使用浏览器语音；原文字保留在题面）。'
          : 'TTS 接口预留：当前环境不支持浏览器语音播报，题面原文字保留。'
      };
      render();
      return;
    }
    if (action === 'voice') {
      toggleVoice(Number(button.dataset.item));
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
    if (action === 'reset-demo') {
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
        '\n\n拒绝后：mmse.item_01.score 仍为 1，修订号仍为 ' + state.revision + '，无本次请求对应的评分变更日志；页面保持原分值。';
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
        state.feedback = { type: 'info', text: '没有需要暂存的修改，未递增修订号。' };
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
      state.feedback = { type: 'ok', text: '草稿已暂存（模拟）：revision → ' + state.revision + '。浏览器演示，未接真实后端。' };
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
      var submitResponse = { submissionId: 'sub-01', status: 'PENDING_REVIEW', revision: state.revision };
      calls.push('POST /api/scale-records/rec-01/submissions\n\nREQUEST\n' + JSON.stringify(submitRequest, null, 2) +
        '\n\nRESPONSE 201\n' + JSON.stringify(submitResponse, null, 2));
      state.lastResponse = calls.join('\n\n────────\n\n');
      state.feedback = {
        type: 'ok',
        text: HAS_SCORE
          ? '已提交待复核（模拟）：submissionId=sub-01，状态 PENDING_REVIEW，revision=' + state.revision + '。真实环境由后端校验必填项并保存快照。'
          : '原始记录已提交待复核（未评分变体，模拟）：submissionId=sub-01，状态 PENDING_REVIEW，revision=' + state.revision + '。真实环境按 T-012 校验评分完整性，评分齐全后由获 ASSESS 的医务人员提交。'
      };
      render();
    }
  });

  render();
})();
