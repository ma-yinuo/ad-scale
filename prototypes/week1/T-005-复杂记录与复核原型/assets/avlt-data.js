/* AVLT-H（H3 听觉词汇学习测验）公共数据与小工具，供患者端、评分端与复核页共用。
   题项文字与词表取自 SRC-01 p16 H3；指导语与节点取自 SRC-04 p3（H3. AVLT-H）；
   字段 ID、选项与规则版本取自 docs/week1/field-dictionary-t010.csv 与
   resources/scales/avlt-v1.json（AVLT，ad-course-avlt-v1）。 */
(function () {
  'use strict';

  // 12 个目标词：字段编号 avlt.n{1..5}.word_XX.mark 按原表行序对应 word_01..word_12
  var TARGET_WORDS = [
    { no: '01', word: '大衣', category: '服饰类' },
    { no: '02', word: '司机', category: '职业类' },
    { no: '03', word: '海棠', category: '花朵类' },
    { no: '04', word: '木工', category: '职业类' },
    { no: '05', word: '长裤', category: '服饰类' },
    { no: '06', word: '百合', category: '花朵类' },
    { no: '07', word: '头巾', category: '服饰类' },
    { no: '08', word: '腊梅', category: '花朵类' },
    { no: '09', word: '士兵', category: '职业类' },
    { no: '10', word: '玉兰', category: '花朵类' },
    { no: '11', word: '律师', category: '职业类' },
    { no: '12', word: '手套', category: '服饰类' }
  ];

  // N6 分类线索回忆：原表按 3 类各 4 词排列，字段编号 avlt.n6.word_01..12.mark
  var N6_WORDS = [
    { no: '01', word: '腊梅', category: '花朵类' },
    { no: '02', word: '海棠', category: '花朵类' },
    { no: '03', word: '玉兰', category: '花朵类' },
    { no: '04', word: '百合', category: '花朵类' },
    { no: '05', word: '律师', category: '职业类' },
    { no: '06', word: '司机', category: '职业类' },
    { no: '07', word: '士兵', category: '职业类' },
    { no: '08', word: '木工', category: '职业类' },
    { no: '09', word: '长裤', category: '服饰类' },
    { no: '10', word: '手套', category: '服饰类' },
    { no: '11', word: '头巾', category: '服饰类' },
    { no: '12', word: '大衣', category: '服饰类' }
  ];

  var N6_CATEGORIES = ['花朵类', '职业类', '服饰类'];

  // N7 再认 24 词：原表分左右两栏各 12 词，target=true 即原表标 R 的「目标词」
  var N7_LEFT = [
    { id: 'left_01', word: '士兵', target: true },
    { id: 'left_02', word: '纽扣', target: false },
    { id: 'left_03', word: '百合', target: true },
    { id: 'left_04', word: '西装', target: false },
    { id: 'left_05', word: '耳环', target: false },
    { id: 'left_06', word: '玉兰', target: true },
    { id: 'left_07', word: '主任', target: false },
    { id: 'left_08', word: '荷花', target: false },
    { id: 'left_09', word: '头巾', target: true },
    { id: 'left_10', word: '司机', target: true },
    { id: 'left_11', word: '皮鞋', target: false },
    { id: 'left_12', word: '玉米', target: false }
  ];
  var N7_RIGHT = [
    { id: 'right_01', word: '长裤', target: true },
    { id: 'right_02', word: '手套', target: true },
    { id: 'right_03', word: '军人', target: false },
    { id: 'right_04', word: '海棠', target: true },
    { id: 'right_05', word: '杜鹃', target: false },
    { id: 'right_06', word: '木工', target: true },
    { id: 'right_07', word: '牡丹', target: false },
    { id: 'right_08', word: '大衣', target: true },
    { id: 'right_09', word: '衬衫', target: false },
    { id: 'right_10', word: '律师', target: true },
    { id: 'right_11', word: '校长', target: false },
    { id: 'right_12', word: '腊梅', target: true }
  ];
  var N7_WORDS = N7_LEFT.concat(N7_RIGHT);

  var WORD_LIST_TEXT = TARGET_WORDS.map(function (w) { return w.word; }).join('、');

  // N1–N5：12 词多轮回忆 / 延迟回忆（指导语逐字取自 SRC-04 p3「H3. A VLT-H」）
  var ROUNDS = [
    {
      key: 'n1', code: 'N1', index: 'N1', phase: 'immediate',
      title: '即刻回忆 · 第 1 轮', navLabel: '即刻第 1 轮', short: '即刻 1',
      instruction: '我要给你读 12 个词，请您仔细听，我都读完后，请您根据记忆尽可能多地说出这些词语，可以不考虑您说的顺序，现在开始，回忆得越多越好。',
      patientInstruction: '请点击「朗读 12 个词语」仔细听完，然后尽可能多地说出您记得的词语，顺序不限，回忆得越多越好。',
      readLabel: '朗读 12 个词语',
      hint: '对于受试者回答重复或错误，不给予反馈。每正确回忆 1 个词记 1 分，满分 12 分。'
    },
    {
      key: 'n2', code: 'N2', index: 'N2', phase: 'immediate',
      title: '即刻回忆 · 第 2 轮', navLabel: '即刻第 2 轮', short: '即刻 2',
      instruction: '现在我再读一遍同样的词，我都读完请您回忆，回忆包括刚才说过的词，不用管您说的次序，说得越多越好。',
      patientInstruction: '请再听一遍同样 12 个词语，听完后尽可能多地说出您记得的词语（包括刚才说过的词），顺序不限。',
      readLabel: '朗读 12 个词语',
      hint: '每正确回忆 1 个词记 1 分，满分 12 分。'
    },
    {
      key: 'n3', code: 'N3', index: 'N3', phase: 'immediate',
      title: '即刻回忆 · 第 3 轮', navLabel: '即刻第 3 轮', short: '即刻 3',
      instruction: '现在我读最后一遍同样的词，我都读完后请您回忆，回忆包括刚才说过的词语，不用管您说的次序，说得越多越好。',
      patientInstruction: '请再听最后一遍同样 12 个词语，听完后尽可能多地说出您记得的词语（包括刚才说过的词语），顺序不限。',
      readLabel: '朗读 12 个词语',
      hint: '每正确回忆 1 个词记 1 分，满分 12 分。'
    },
    {
      key: 'n4', code: 'N4', index: 'N4', phase: 'delay5',
      title: '5 分钟延迟回忆', navLabel: '5 分钟延迟', short: '5 分钟延迟',
      instruction: '5 分钟后——请您回忆一下我刚才读过的 12 个词语。',
      patientInstruction: '请在间隔约 5 分钟后回忆：刚才读过的 12 个词语都有哪些？',
      readLabel: '朗读题目',
      hint: '在完成其他测验约 5 分钟后进行；每正确回忆 1 个词记 1 分，满分 12 分。'
    },
    {
      key: 'n5', code: 'N5', index: 'N5', phase: 'delay20',
      title: '20 分钟延迟回忆', navLabel: '20 分钟延迟', short: '20 分钟延迟',
      instruction: '20 分钟——请您回忆一下我刚才读过的 12 个词语。',
      patientInstruction: '请在间隔约 20 分钟后回忆：刚才读过的 12 个词语都有哪些？',
      readLabel: '朗读题目',
      hint: '间隔 20 分钟后进行；每正确回忆 1 个词记 1 分，满分 12 分。手册 -1.0SD 节点（≤ 节点为异常）：50–59 岁 5 分，60–69 岁 4 分，70–79 岁 3 分。'
    }
  ];

  var N6 = {
    key: 'n6', code: 'N6', index: 'N6',
    title: '分类线索回忆', navLabel: '分类线索', short: '分类线索',
    instruction: '我刚才读的词可以分为三类，你知道花朵类的有哪些吗？职业类的有哪些？服饰类的又有哪些呢？',
    patientInstruction: '刚才的词语可以分为花朵类、职业类和服饰类。请分别回忆每一类中各有哪些词语。',
    hint: '按类别线索回忆，每正确回忆 1 个词记 1 分，满分 12 分。'
  };

  var N7 = {
    key: 'n7', code: 'N7', index: 'N7',
    title: '再认', navLabel: '再认', short: '再认',
    instruction: '我现在要读 24 个词语，12 个是我刚才读过的，12 个是新加入的，我每读完一个词语后请您告诉我这个词是我刚才读过的吗？',
    patientInstruction: '接下来一共 24 个词语，其中 12 个是刚才读过的，12 个是新加入的。每听到一个词，请选择「是」或「否」：这个词刚才读过吗？',
    hint: '再认总分 = 24 − 错误数（每答对 1 个词记 1 分，满分 24 分）。异常值 ≤ 节点：50–59 岁 20 分，60–69 岁 19 分，70–79 岁 18 分。'
  };

  var MARK_OPTIONS = ['回忆正确', '未正确回忆'];
  var RECOGNITION_OPTIONS = ['是', '否'];

  // 节点的适用年龄档（示例患者甲 72 岁 → 70–79 档）
  var NORM_GROUPS = [
    { age: '50–59 岁', recallNode: 5, recognitionNode: 20 },
    { age: '60–69 岁', recallNode: 4, recognitionNode: 19 },
    { age: '70–79 岁', recallNode: 3, recognitionNode: 18 }
  ];

  var REPORTED_FIELD = 'avlt.reported_score';

  function markField(roundKey, no) { return 'avlt.' + roundKey + '.word_' + no + '.mark'; }
  function scoreField(roundKey) { return 'avlt.' + roundKey + '.score'; }
  function spokenField(roundKey) { return 'avlt.' + roundKey + '.spoken'; }
  function recognitionField(id) { return 'avlt.n7.' + id + '.answer'; }

  var ROUND_FIELDS = {};
  ROUNDS.forEach(function (r) {
    ROUND_FIELDS[r.key] = {
      score: scoreField(r.key),
      spoken: spokenField(r.key),
      marks: TARGET_WORDS.map(function (w) { return markField(r.key, w.no); })
    };
  });
  ROUND_FIELDS.n6 = {
    score: scoreField('n6'),
    spoken: spokenField('n6'),
    marks: N6_WORDS.map(function (w) { return markField('n6', w.no); })
  };
  ROUND_FIELDS.n7 = {
    score: scoreField('n7'),
    spoken: null,
    marks: N7_WORDS.map(function (w) { return recognitionField(w.id); })
  };

  // 患者端只采集受试者可输入的部分：实际复述与再认判断
  var PATIENT_REQUIRED_FIELDS = [];
  ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].forEach(function (k) {
    PATIENT_REQUIRED_FIELDS.push(spokenField(k));
  });
  N7_WORDS.forEach(function (w) { PATIENT_REQUIRED_FIELDS.push(recognitionField(w.id)); });

  // 评分端需填写的字段：N1–N6 的词标记与正确数、N7 的 24 项再认判断与正确数；H3 表头得分人工选填
  var SCORED_REQUIRED_FIELDS = [];
  ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].forEach(function (k) {
    SCORED_REQUIRED_FIELDS = SCORED_REQUIRED_FIELDS.concat(ROUND_FIELDS[k].marks, [scoreField(k)]);
  });
  SCORED_REQUIRED_FIELDS = SCORED_REQUIRED_FIELDS.concat(ROUND_FIELDS.n7.marks, [scoreField('n7')]);

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  // 语音接口预留（与 MMSE 模板一致）：当前用浏览器 speechSynthesis，后续可替换为服务端 TTS。
  var SPEECH = {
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
    // 语音转文字（STT）接口预留：当前忽略音频内容，返回各轮示例转写，辅助键盘填写。
    stt: function (audioBlob, key, callback) {
      var text = DEMO_TRANSCRIPTS[key] || '';
      setTimeout(function () { callback(null, text); }, 0);
    }
  };

  var DEMO_TRANSCRIPTS = {
    n1: '大衣、司机、海棠、长裤、百合、腊梅',
    n2: '大衣、司机、海棠、木工、长裤、百合、腊梅、手套',
    n3: '大衣、司机、海棠、木工、长裤、百合、腊梅、士兵、玉兰、律师、手套',
    n4: '大衣、司机、海棠、长裤、百合、腊梅、玉兰',
    n5: '大衣、司机、海棠、百合、腊梅',
    n6: '花朵类：腊梅、海棠、玉兰、百合；职业类：律师、司机、士兵、木工；服饰类：长裤、头巾'
  };

  window.AVLT = {
    TARGET_WORDS: TARGET_WORDS,
    N6_WORDS: N6_WORDS,
    N6_CATEGORIES: N6_CATEGORIES,
    N7_LEFT: N7_LEFT,
    N7_RIGHT: N7_RIGHT,
    N7_WORDS: N7_WORDS,
    WORD_LIST_TEXT: WORD_LIST_TEXT,
    ROUNDS: ROUNDS,
    N6: N6,
    N7: N7,
    MARK_OPTIONS: MARK_OPTIONS,
    RECOGNITION_OPTIONS: RECOGNITION_OPTIONS,
    NORM_GROUPS: NORM_GROUPS,
    REPORTED_FIELD: REPORTED_FIELD,
    ROUND_FIELDS: ROUND_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DEMO_TRANSCRIPTS: DEMO_TRANSCRIPTS,
    markField: markField,
    scoreField: scoreField,
    spokenField: spokenField,
    recognitionField: recognitionField,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone,
    SPEECH: SPEECH
  };
})();
