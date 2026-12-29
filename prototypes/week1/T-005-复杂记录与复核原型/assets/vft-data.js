/* VFT（H4 词语流畅性测试）公共数据与小工具，供患者端、评分端与复核页共用。
   指导语与教育分层参考节点取自 SRC-04 p3 H4；四个 15 秒时段取自 SRC-01 p16 H4；
   字段 ID、类型、合法值与规则版本取自 resources/scales/vft-v1.json（VFT v1 / ad-course-vft-v1）与
   docs/week1/field-dictionary.csv：
   - vft.period_1–4.words：TEXTS（allowEmpty／allowUnable／requiresAssess），
     有序文本列表，确定无作答词记为空列表 []，未施测留空（UNANSWERED）；
   - vft.total_score：INTEGER（0–500，allowUnable／requiresAssess，publicCode correct_count），
     评定者人工总分，按原表记录，不自动合计（重复词与类别边缘项计数口径由评定者核定 MAT-T010-02）。 */
(function () {
  'use strict';

  var SCALE = {
    code: 'VFT',
    name: '词语流畅性测试',
    en: 'verbal fluency test',
    heading: 'H4 词语流畅性测试（verbal fluency test，VFT）',
    version: '1',
    ruleVersion: 'ad-course-vft-v1',
    publicScale: 'vft',
    recordId: 'rec-vft-01',
    source: 'SRC-01 p16 H4 · SRC-04 p3 H4',
    category: '动物',
    durationSeconds: 60,
    periodSeconds: 15
  };

  // 指导语原文（SRC-04 p3 H4）：1 分钟内尽可能多地说出动物名称
  var INSTRUCTION = '请您在 1 分钟的时间内尽可能快的说出您知道的动物的名字，说的越多越好。准备好了吗？开始！';

  // 原表 H4 四列时段：各自对应独立字段 vft.period_1–4.words（occurrenceKey 均为 default）
  var PERIODS = [
    { n: 1, id: 'period-1', range: '1–15 秒', fieldId: 'vft.period_1.words', publicCode: 'animals[seconds_01_15].words', sourceRef: 'SRC-01 p16 H4 1–15秒' },
    { n: 2, id: 'period-2', range: '16–30 秒', fieldId: 'vft.period_2.words', publicCode: 'animals[seconds_16_30].words', sourceRef: 'SRC-01 p16 H4 16–30秒' },
    { n: 3, id: 'period-3', range: '31–45 秒', fieldId: 'vft.period_3.words', publicCode: 'animals[seconds_31_45].words', sourceRef: 'SRC-01 p16 H4 31–45秒' },
    { n: 4, id: 'period-4', range: '46–60 秒', fieldId: 'vft.period_4.words', publicCode: 'animals[seconds_46_60].words', sourceRef: 'SRC-01 p16 H4 46–60秒' }
  ];

  var TOTAL_FIELD = 'vft.total_score';
  var TOTAL_MIN = 0;
  var TOTAL_MAX = 500;

  // 教育分层参考节点（SRC-04 p3 H4）：-1.0SD；异常值指小于等于节点。仅参考提示，不参与自动判定或计分。
  var NODES = [
    { education: '初中', threshold: 12 },
    { education: '高中', threshold: 13 },
    { education: '大学', threshold: 14 }
  ];

  var PERIOD_FIELDS = PERIODS.map(function (p) { return p.fieldId; });
  var ALL_FIELDS = PERIOD_FIELDS.concat([TOTAL_FIELD]);
  // 按 MoCA-B「六、词语流畅性」的格式：患者端只保留 1 分钟计时器与语音录入（不填空、不分时段），
  // 评分端只核定人工总分 vft.total_score；四时段词表字段仍保留在字段定义中（统一接口回读与复核页使用）。
  var PATIENT_REQUIRED_FIELDS = [];
  var SCORED_REQUIRED_FIELDS = [TOTAL_FIELD];

  // 字段定义（与 resources/scales/vft-v1.json 对齐）
  var FIELDS = PERIODS.map(function (per) {
    return {
      id: per.fieldId, type: 'TEXTS', period: per.n, allowEmpty: true, allowUnable: true,
      requiresAssess: true, label: per.range + '·动物词语'
    };
  }).concat([{
    id: TOTAL_FIELD, type: 'INTEGER', min: TOTAL_MIN, max: TOTAL_MAX, allowUnable: true,
    requiresAssess: true, label: 'VFT 人工总分'
  }]);

  function fieldDef(id) {
    for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i].id === id) return FIELDS[i];
    return null;
  }
  function fieldType(id) { return id === TOTAL_FIELD ? 'INTEGER' : 'TEXTS'; }
  function fieldLabel(id) { var def = fieldDef(id); return def ? def.label : id; }
  function periodByN(n) {
    for (var i = 0; i < PERIODS.length; i++) if (PERIODS[i].n === n) return PERIODS[i];
    return null;
  }
  function periodByFieldId(id) {
    for (var i = 0; i < PERIODS.length; i++) if (PERIODS[i].fieldId === id) return PERIODS[i];
    return null;
  }
  function periodRange(n) { var per = periodByN(n); return per ? per.range : String(n); }
  // 计时器：已用毫秒数 → 所在 15 秒时段（1–4）
  function periodForElapsed(elapsedMs) {
    var p = Math.floor(elapsedMs / (SCALE.periodSeconds * 1000)) + 1;
    return Math.max(1, Math.min(4, p));
  }

  // 语音转文字（STT）接口预留：后续拟接 faster-whisper。
  // 当前未接入后端，返回示例转写文本，仅用于辅助键盘填写（可用键盘继续修改）。
  // 患者端整段录音用 key='full'（60 秒连续说出）；评分端逐时段语音输入用 key=1..4。
  var DEMO_PERIOD_WORDS = {
    1: ['狗', '猫', '牛', '羊', '猪', '鸡', '鸭', '鱼', '马', '老虎', '兔子', '老鼠'],
    2: ['大象', '狮子', '猴子', '熊猫', '长颈鹿'],
    3: ['企鹅', '海豚', '鲸鱼', '鲨鱼', '乌龟', '狗'],
    4: ['蜜蜂', '蝴蝶', '蚂蚁']
  };
  var DEMO_TRANSCRIPTS = {
    full: DEMO_PERIOD_WORDS[1].concat(DEMO_PERIOD_WORDS[2], DEMO_PERIOD_WORDS[3], DEMO_PERIOD_WORDS[4]).join('、'),
    1: DEMO_PERIOD_WORDS[1].join('、'),
    2: DEMO_PERIOD_WORDS[2].join('、'),
    3: DEMO_PERIOD_WORDS[3].join('、'),
    4: DEMO_PERIOD_WORDS[4].join('、')
  };

  // 示例转写（full）按展示词表的四时段顺序回溯归属，供患者端演示“按时段写入字段”；未命中返回 null
  function periodsForTranscript(words) {
    var flat = [];
    [1, 2, 3, 4].forEach(function (n) {
      DEMO_PERIOD_WORDS[n].forEach(function (w) { flat.push({ word: w, period: n }); });
    });
    var out = [], cursor = 0;
    (words || []).forEach(function (w) {
      var hit = -1;
      for (var i = cursor; i < flat.length; i++) {
        if (flat[i].word === w) { hit = i; break; }
      }
      if (hit >= 0) { out.push(flat[hit].period); cursor = hit + 1; }
      else out.push(null);
    });
    return out;
  }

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
    // 当前实现：忽略音频内容，回调返回示例转写文本，辅助键盘填写。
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
    }
  };

  // 有序文本列表解析：允许顿号、逗号、分号或换行分隔，保留说出顺序
  function parseWords(text) {
    return String(text == null ? '' : text)
      .split(/[\r\n,，、;；]+/)
      .map(function (w) { return w.trim(); })
      .filter(Boolean);
  }
  function wordsText(words) { return (words || []).join('、'); }

  // 从字段集合取出四时段词语（{1:[...],...}）；无法完成或不适用记为空
  function periodWordsFromFields(fields) {
    var map = {};
    PERIODS.forEach(function (per) {
      var f = fields ? fields[per.fieldId] : null;
      map[per.n] = f && !f.unable ? parseWords(f.value) : [];
    });
    return map;
  }
  // 跨时段重复词（MAT-T010-02：同词跨时段出现时，两段原话和人工分均能回读；计数口径由评定者核定）
  function duplicateWords(periodWords) {
    var seen = {}, dups = [];
    PERIODS.forEach(function (per) {
      var words = (periodWords && periodWords[per.n]) || [];
      words.forEach(function (w) {
        if (!seen[w]) seen[w] = [];
        if (seen[w].indexOf(per.n) < 0) seen[w].push(per.n);
      });
    });
    Object.keys(seen).forEach(function (w) {
      if (seen[w].length > 1) dups.push({ word: w, periods: seen[w] });
    });
    return dups;
  }
  // 四时段词数统计：总词数、去重数、跨时段重复词，以及各时段词数
  function wordStats(fields) {
    var map = periodWordsFromFields(fields);
    var total = 0, uniqueSet = {}, perCounts = {};
    PERIODS.forEach(function (per) {
      perCounts[per.n] = map[per.n].length;
      total += map[per.n].length;
      map[per.n].forEach(function (w) { uniqueSet[w] = true; });
    });
    return {
      total: total,
      unique: Object.keys(uniqueSet).length,
      perCounts: perCounts,
      duplicates: duplicateWords(map)
    };
  }

  // 浏览器本地演示与三页共享用的存储键
  var KEYS = {
    patientDraft: 'vft-patient-final-record-v1',
    scoredDraft: 'vft-t005-scored-record-v1',
    shared: 'vft-t005-shared-record-v1',
    voice: 'vft-t005-patient-voice-v1'
  };

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  window.VFT = {
    SCALE: SCALE,
    INSTRUCTION: INSTRUCTION,
    PERIODS: PERIODS,
    TOTAL_FIELD: TOTAL_FIELD,
    TOTAL_MIN: TOTAL_MIN,
    TOTAL_MAX: TOTAL_MAX,
    NODES: NODES,
    PERIOD_FIELDS: PERIOD_FIELDS,
    ALL_FIELDS: ALL_FIELDS,
    FIELDS: FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DEMO_PERIOD_WORDS: DEMO_PERIOD_WORDS,
    DEMO_TRANSCRIPTS: DEMO_TRANSCRIPTS,
    SPEECH: SPEECH,
    KEYS: KEYS,
    fieldDef: fieldDef,
    fieldType: fieldType,
    fieldLabel: fieldLabel,
    periodByN: periodByN,
    periodByFieldId: periodByFieldId,
    periodRange: periodRange,
    periodForElapsed: periodForElapsed,
    periodsForTranscript: periodsForTranscript,
    parseWords: parseWords,
    wordsText: wordsText,
    periodWordsFromFields: periodWordsFromFields,
    duplicateWords: duplicateWords,
    wordStats: wordStats,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone
  };
})();
