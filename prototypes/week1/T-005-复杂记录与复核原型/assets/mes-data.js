/* MES（H8 记忆与执行功能量表，memory and execution scales）公共数据与小工具，供患者端、评分端与复核页共用。
   量表名称、句子要点、拍指序列与手指动作取自 SRC-01 p23–24 H8 与 SRC-04 p5–6 H8；
   字段 ID、类型、范围、选项与规则版本取自 resources/scales/mes-v1.json（MES v1 / ad-course-mes-v1，148 字段）与
   docs/week1/field-dictionary-t010.csv。 */
(function () {
  'use strict';

  var SCALE = {
    code: 'MES',
    name: '记忆与执行功能量表',
    en: 'memory and execution scales',
    heading: 'H8. 记忆与执行功能量表（memory and execution scales，MES）',
    version: '1',
    ruleVersion: 'ad-course-mes-v1',
    recordId: 'rec-mes-01',
    source: 'SRC-01 p23–24 H8 · SRC-04 p5–6 H8',
    threshold: 75
  };

  // 第一题（N1–N5 共用）：句子 10 个方括号要点（方括号内为要点，方括号外为非要点）
  var SENTENCE = '李小明有2只灰色的小狗，住在永安县河西镇58号';
  var SENTENCE_BRACKETS = '[李][小明]有[2只][灰色]的[小狗]，住在[永安][县][河西][镇][58号]';
  var SENTENCE_READ = '李，小明，有两，只灰色的小狗，住在永安，县，河西，镇，五十八号。';
  var UNITS = [
    { no: '01', text: '李' },
    { no: '02', text: '小明' },
    { no: '03', text: '2只' },
    { no: '04', text: '灰色' },
    { no: '05', text: '小狗' },
    { no: '06', text: '永安' },
    { no: '07', text: '县' },
    { no: '08', text: '河西' },
    { no: '09', text: '镇' },
    { no: '10', text: '58号' }
  ];
  var UNIT_SCORE_NOTE = '每个要点完全正确得 1 分（“58号”说成“38号”、“灰色的小狗”说成“小灰狗”均不得分）；要点次序颠倒不扣分；非要点（如“有”“住在”）不计分。';

  // 第一题学习与回忆轮次：N1/N2/N3 前三轮学习（读出句子，不给受试者看）；N4 短延迟（第4次回忆，不再复述）；N5 长延迟（第5次回忆）
  var RECALL_ROUNDS = [
    {
      key: 'recall_1', code: 'N1', title: '首次学习（N1）', navLabel: 'N1 首次学习',
      instruction: '读出句子，不要给受试者看。要一口气读完，不要在中途回答受试者提问。',
      patientInstruction: '请听医生朗读句子，读完后请尽可能完整地复述这句话（可以说出您记住的内容）。',
      hint: UNIT_SCORE_NOTE + '本回合满分 10 分。', read: true
    },
    {
      key: 'recall_2', code: 'N2', title: '第二次学习（N2）', navLabel: 'N2 第二次学习',
      instruction: '再读一遍同样的句子，请受试者回忆并复述。',
      patientInstruction: '请再听一遍同样的句子，读完后请尽可能完整地复述。',
      hint: UNIT_SCORE_NOTE + '本回合满分 10 分。', read: true
    },
    {
      key: 'recall_3', code: 'N3', title: '第三次学习（N3）', navLabel: 'N3 第三次学习',
      instruction: '再读第三遍同样的句子。假如受试第一次和第二次全部回忆正确，仍需要学习第三次；第三次回忆结束时，告知受试“请把它记住，等会儿要请你回忆”。',
      patientInstruction: '请再听最后一遍同样的句子，读完后请尽可能完整地复述。',
      hint: UNIT_SCORE_NOTE + '本回合满分 10 分。', read: true
    },
    {
      key: 'recall_4', code: 'N4', title: '短延迟回忆（N4）', navLabel: 'N4 短延迟回忆',
      instruction: '短延迟回忆：第 4 次回忆（不再复述）。评分方法同第一题。',
      patientInstruction: '请回忆刚才听到过的句子，尽可能完整地说出来。',
      hint: UNIT_SCORE_NOTE + '本回合满分 10 分；本轮不再复述句子。', read: false
    },
    {
      key: 'recall_5', code: 'N5', title: '长延迟回忆（N5）', navLabel: 'N5 长延迟回忆',
      instruction: '长延迟回忆：第 5 次回忆。评分方法同第一题。',
      patientInstruction: '请再回忆一下刚才听到过的句子，尽可能完整地说出来。',
      hint: UNIT_SCORE_NOTE + '本回合满分 10 分。', read: false
    }
  ];

  // 第二题：厨房物品流畅性（30 秒，全部记录）
  var FLUENCY = {
    key: 'fluency', code: '2', title: '厨房物品流畅性', navLabel: '厨房物品流畅性',
    wordsField: 'mes.fluency.words', scoreField: 'mes.fluency.score',
    instruction: '流畅性：列举“厨房里的东西”，30 秒，全部记录。',
    patientInstruction: '请尽可能多地说出“厨房里的东西”，时间 30 秒，全部记录。',
    hint: '正确举例一个 1 分，满分 10 分（由评定者判断举例是否正确）；施测后无作答词可记为空列表 []。',
    seconds: 30
  };

  // 第三题（1）矛盾刺激 与 第六题（2）敲-不敲：各 15 拍原文序列
  var TAPPING = [
    {
      key: 'conflict', code: '拍指（1）', title: '拍指 · 矛盾刺激（拍指 1）', navLabel: '拍指（1）矛盾刺激',
      instruction: '矛盾刺激：“我敲二次，你敲一次。我敲一次，你敲二次。”',
      patientInstruction: '请按要求敲击：医生敲 2 次，你敲 1 次；医生敲 1 次，你敲 2 次。',
      sequence: [1, 1, 2, 1, 2, 2, 2, 1, 1, 2, 1, 2, 2, 1, 1],
      rule: '主试敲 2 次 → 受试敲 1 次；主试敲 1 次 → 受试敲 2 次（受试应答为相反次数）。',
      hint: '满分 10 分；圈出错误数字，每个错误扣除 1 分，直到 0 分；记录耗时（第 6 项评分方法同第 3 项）。',
      expected: function (stim) { return 3 - stim; }
    },
    {
      key: 'go_no_go', code: '拍指（2）', title: '拍指 · 敲-不敲（拍指 2）', navLabel: '拍指（2）敲-不敲',
      instruction: '敲-不敲：“我敲一次，你也敲一次。我敲二次，你不敲。”',
      patientInstruction: '请按要求敲击：医生敲 1 次，你也敲 1 次；医生敲 2 次，你不敲（记 0）。',
      sequence: [1, 2, 1, 2, 1, 1, 2, 2, 1, 1, 2, 1, 2, 1, 2],
      rule: '主试敲 1 次 → 受试敲 1 次；主试敲 2 次 → 受试不敲（0）。',
      hint: '评分方法同第三题（错一个扣一分，扣完为止）；记录耗时。',
      expected: function (stim) { return stim === 1 ? 1 : 0; }
    }
  ];
  var TAP_ERROR_OPTIONS = ['正确', '错误'];

  // 第五题：手指结构（5 个连续动作 × 左右手各 2 次尝试与评分；MAT-018：左右手、两次尝试与无法完成状态独立保存）
  var MOTOR_TITLE = '手指结构';
  var MOTOR_NOTE = '都是连续动作，要求动作次序和手势形态同时正确（即时间和空间两方面同时正确）。只对正确的动作评分：2 分 = 第一次动作正确；1 分 = 第 2 次动作正确；0 分 = 两次动作都不正确（以下为主试者所做动作要领，不要读给受试者听）。';
  var MOTOR_ACTIONS = [
    { key: 'action_01', title: '拇指依次触另四指', desc: '拇指连续接触示指、中指、环指、小指的指尖（连续组成 4 个 O 型）' },
    { key: 'action_02', title: '剪刀状', desc: '拇指夹在屈曲的示指和中指间，其他手指屈曲—剪刀状（示指和中指做剪刀的动作，其他手指屈曲）' },
    { key: 'action_03', title: '望远镜—倾听—喝水', desc: '手像试管一样卷起来放在眼前（望远镜状）—同侧耳朵上（倾听状）—嘴巴前面（喝水状）' },
    { key: 'action_04', title: '画十字', desc: '画十字（依次触碰前额、前胸、对侧和同侧的肩胛）' },
    { key: 'action_05', title: '握拳—掌缘—手平放', desc: '握拳头—掌缘往下砍—手指并拢平放在桌面，手背朝下' }
  ];
  var SIDES = [{ key: 'right', label: '右手' }, { key: 'left', label: '左手' }];
  var MOTOR_OPTIONS = [[2, '2 首次正确'], [1, '1 第二次正确'], [0, '0 两次均错']];

  var TOTAL_FIELD = 'mes.total_score';

  // ---------- 字段 ID ----------
  function recallField(roundKey, suffix) { return 'mes.' + roundKey + '.' + suffix; }
  function unitField(roundKey, no) { return 'mes.' + roundKey + '.unit_' + no + '.score'; }
  function tapResponseField(key, no) { return 'mes.' + key + '.tap_' + no + '.response'; }
  function tapErrorField(key, no) { return 'mes.' + key + '.tap_' + no + '.error'; }
  function motorAttemptsField(actionKey, side) { return 'mes.motor.' + actionKey + '.' + side + '.attempts'; }
  function motorScoreField(actionKey, side) { return 'mes.motor.' + actionKey + '.' + side + '.score'; }

  // ---------- 字段定义（与 resources/scales/mes-v1.json 148 字段一一对应） ----------
  var FIELDS = [];
  function addField(id, type, extra) {
    var def = { id: id, type: type, allowUnable: true, requiresAssess: true };
    if (extra) Object.keys(extra).forEach(function (k) { def[k] = extra[k]; });
    FIELDS.push(def);
  }
  RECALL_ROUNDS.forEach(function (r) {
    addField(recallField(r.key, 'score'), 'INTEGER', { min: 0, max: 10, label: r.code + '·回合得分' });
    addField(recallField(r.key, 'spoken'), 'TEXT', { label: r.code + '·实际复述' });
    UNITS.forEach(function (u) { addField(unitField(r.key, u.no), 'INTEGER', { min: 0, max: 1, label: r.code + '·要点 ' + u.no + ' ' + u.text }); });
  });
  addField(FLUENCY.wordsField, 'TEXTS', { allowEmpty: true, label: '厨房物品·30秒按序记录' });
  addField(FLUENCY.scoreField, 'INTEGER', { min: 0, max: 10, label: '厨房物品流畅性得分' });
  TAPPING.forEach(function (t) {
    addField('mes.' + t.key + '.elapsed_seconds', 'INTEGER', { min: 0, max: 1000, label: t.title + '·耗时（秒）' });
    addField('mes.' + t.key + '.score', 'INTEGER', { min: 0, max: 10, label: t.title + '·得分' });
    for (var i = 1; i <= 15; i++) {
      var no = String(i).padStart(2, '0');
      addField(tapResponseField(t.key, no), 'INTEGER', { min: 0, max: 1000, label: t.title + '·第' + i + '拍受试者敲击' });
      addField(tapErrorField(t.key, no), 'CHOICE', { options: TAP_ERROR_OPTIONS, label: t.title + '·第' + i + '拍是否错误' });
    }
  });
  addField('mes.motor.score', 'INTEGER', { min: 0, max: 20, label: MOTOR_TITLE + '得分' });
  MOTOR_ACTIONS.forEach(function (a) {
    SIDES.forEach(function (s) {
      addField(motorAttemptsField(a.key, s.key), 'RECORDS', { allowEmpty: true, label: a.title + '·' + s.label + '各次观察' });
      addField(motorScoreField(a.key, s.key), 'INTEGER', { min: 0, max: 2, label: a.title + '·' + s.label + '评分' });
    });
  });
  addField(TOTAL_FIELD, 'INTEGER', { min: 0, max: 100, label: 'MES 总分' });

  var FIELD_BY_ID = {};
  FIELDS.forEach(function (f) { FIELD_BY_ID[f.id] = f; });
  function fieldDef(id) { return FIELD_BY_ID[id] || null; }
  function fieldType(id) { var d = FIELD_BY_ID[id]; return d ? d.type : 'TEXT'; }
  function fieldLabel(id) { var d = FIELD_BY_ID[id]; return d ? d.label : id; }

  var ALL_FIELDS = FIELDS.map(function (f) { return f.id; });

  // 患者端只采集受试者可口头作答的部分：五轮学习/回忆的实际复述 + 厨房物品词语
  var PATIENT_FIELDS = RECALL_ROUNDS.map(function (r) { return recallField(r.key, 'spoken'); }).concat([FLUENCY.wordsField]);
  var PATIENT_REQUIRED_FIELDS = PATIENT_FIELDS.slice();

  // 评分端核心评分字段（本地演示提交前完整度提示；统一接口模式交由服务端校验）
  var SCORED_REQUIRED_FIELDS = RECALL_ROUNDS.map(function (r) { return recallField(r.key, 'score'); })
    .concat([FLUENCY.scoreField, 'mes.conflict.score', 'mes.go_no_go.score', 'mes.motor.score', TOTAL_FIELD]);

  // ---------- 语音接口预留（与 MMSE / AVLT / MoCA 模板一致） ----------
  var DEMO_TRANSCRIPTS = {
    'mes.recall_1.spoken': '李，小明，有两只灰色的小狗，住在永安县河西镇',
    'mes.recall_2.spoken': '李小明有两只灰色的小狗，住在永安县河西镇58号',
    'mes.recall_3.spoken': '李小明有两只灰色的小狗，住在永安县河西镇58号',
    'mes.recall_4.spoken': '李小明有两只灰色的小狗，住在永安县河西镇58号',
    'mes.recall_5.spoken': '李小明有两只灰色的小狗，住在永安县',
    'mes.fluency.words': '锅、碗、勺子、筷子、菜刀、砧板、冰箱、电饭煲、水壶、微波炉'
  };

  var SPEECH = {
    // 预留：文字转语音（TTS）接口。当前使用浏览器 speechSynthesis，后续可替换为服务端 TTS。
    tts: function (text, onEnd) {
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          window.speechSynthesis.cancel();
          var parts = String(text || '').split(/[。；\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
          var queue = parts.length ? parts : [String(text || '')];
          var idx = 0;
          var speakNext = function () {
            if (idx >= queue.length) { if (onEnd) onEnd(); return; }
            var utterance = new SpeechSynthesisUtterance(queue[idx++]);
            utterance.lang = 'zh-CN';
            utterance.rate = 0.85;
            utterance.onend = speakNext;
            utterance.onerror = speakNext;
            window.speechSynthesis.speak(utterance);
          };
          speakNext();
          return { ok: true, mode: 'browser-speechSynthesis', reserved: 'TTS 接口预留：后续可替换为服务端语音' };
        } catch (e) { /* 降级为未接入 */ }
      }
      if (onEnd) setTimeout(onEnd, 0);
      return { ok: false, mode: 'reserved', reserved: 'TTS 接口预留：当前环境不支持语音播报' };
    },
    cancel: function () {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
      }
    },
    // 预留：语音转文字（STT）接口。后续接 faster-whisper，在医生界面保存患者语音后调用。
    // 当前实现：忽略音频内容，回调返回该字段的示例转写文本，辅助键盘填写。
    stt: function (audioBlob, key, callback) {
      var text = DEMO_TRANSCRIPTS[key] || '';
      setTimeout(function () { callback(null, text); }, 0);
    },
    // 预留：Agents 文字简化接口（后续接入），当前保留原始转写内容。
    simplify: function (rawText) {
      return {
        status: 'RESERVED', text: null, original: rawText || '',
        note: 'Agents 文字简化接口预留，未接入；当前保留原始转写。'
      };
    },
    demoTranscript: function (key) { return DEMO_TRANSCRIPTS[key] || ''; }
  };

  // 浏览器本地演示与三页共享用的存储键
  var KEYS = {
    patientDraft: 'mes-patient-final-record-v1',
    scoredDraft: 'mes-t005-scored-record-v1',
    shared: 'mes-t005-shared-record-v1',
    voice: 'mes-t005-patient-voice-v1'
  };

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function parseWords(text) {
    return String(text == null ? '' : text)
      .split(/[\r\n,，、;；]+/)
      .map(function (w) { return w.trim(); })
      .filter(Boolean);
  }
  function wordsText(words) { return (words || []).join('、'); }
  function roundByKey(key) {
    for (var i = 0; i < RECALL_ROUNDS.length; i++) if (RECALL_ROUNDS[i].key === key) return RECALL_ROUNDS[i];
    return null;
  }
  function tapByKey(key) {
    for (var i = 0; i < TAPPING.length; i++) if (TAPPING[i].key === key) return TAPPING[i];
    return null;
  }
  function motorActionByKey(key) {
    for (var i = 0; i < MOTOR_ACTIONS.length; i++) if (MOTOR_ACTIONS[i].key === key) return MOTOR_ACTIONS[i];
    return null;
  }

  window.MES = {
    SCALE: SCALE,
    SENTENCE: SENTENCE,
    SENTENCE_BRACKETS: SENTENCE_BRACKETS,
    SENTENCE_READ: SENTENCE_READ,
    UNITS: UNITS,
    UNIT_SCORE_NOTE: UNIT_SCORE_NOTE,
    RECALL_ROUNDS: RECALL_ROUNDS,
    FLUENCY: FLUENCY,
    TAPPING: TAPPING,
    TAP_ERROR_OPTIONS: TAP_ERROR_OPTIONS,
    MOTOR_TITLE: MOTOR_TITLE,
    MOTOR_NOTE: MOTOR_NOTE,
    MOTOR_ACTIONS: MOTOR_ACTIONS,
    SIDES: SIDES,
    MOTOR_OPTIONS: MOTOR_OPTIONS,
    TOTAL_FIELD: TOTAL_FIELD,
    FIELDS: FIELDS,
    ALL_FIELDS: ALL_FIELDS,
    PATIENT_FIELDS: PATIENT_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DEMO_TRANSCRIPTS: DEMO_TRANSCRIPTS,
    SPEECH: SPEECH,
    KEYS: KEYS,
    fieldDef: fieldDef,
    fieldType: fieldType,
    fieldLabel: fieldLabel,
    recallField: recallField,
    unitField: unitField,
    tapResponseField: tapResponseField,
    tapErrorField: tapErrorField,
    motorAttemptsField: motorAttemptsField,
    motorScoreField: motorScoreField,
    roundByKey: roundByKey,
    tapByKey: tapByKey,
    motorActionByKey: motorActionByKey,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone,
    parseWords: parseWords,
    wordsText: wordsText
  };
})();
