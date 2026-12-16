/* MMSE（H2 简明精神状态检查）公共数据与小工具，供表单页与复核页共用。
   题项文字与题图取自 SRC-01 p14–15 H2；字段 ID、合法值与规则版本取自
   docs/week1/field-dictionary.csv（MMSE，ad-course-mmse-v1）。 */
(function () {
  'use strict';

  var PENTAGON_SVG = '<svg class="mmse-pentagons" viewBox="0 0 240 140" role="img" aria-label="临摹题图：两个交叉的五边形">' +
    '<polygon points="95,16 141,49 123,101 67,101 49,49" fill="none" stroke="#142139" stroke-width="2.5"/>' +
    '<polygon points="155,25 196,63 172,110 118,110 104,63" fill="none" stroke="#142139" stroke-width="2.5"/>' +
    '</svg>';

  var SECTIONS = [
    {
      id: 'section-1', navLabel: '定向力', title: '一、定向力 · 现在的时间与地点', range: '2.1–2.10',
      instruction: '询问患者“现在是……”，按原表顺序逐项记录受试者原答；禁止用系统日期或档案信息代填。',
      items: [
        { n: 1, text: '哪一年？' },
        { n: 2, text: '什么季节？' },
        { n: 3, text: '几月份？' },
        { n: 4, text: '几号？', hint: '日期或星期差一天即错。' },
        { n: 5, text: '星期几？', hint: '日期或星期差一天即错。' },
        { n: 6, text: '什么城市？' },
        { n: 7, text: '城区？' },
        { n: 8, text: '街道？', hint: '单位附近的街道均算正确。' },
        { n: 9, text: '第几层楼？' },
        { n: 10, text: '什么地方？' }
      ]
    },
    {
      id: 'section-2', navLabel: '即刻记忆', title: '二、即刻记忆 · 复述三样东西', range: '2.11–2.13',
      instruction: '现在我说三样东西，我说完后请您重复一遍并记住，过一会儿我还要问您。“皮球”、“国旗”、“树木”。请您重复（仔细说清楚，每样东西用一秒钟，如果受试者不能完全说出，可以重复，最多 6 遍，但以第一遍为得分依据）。',
      items: [
        { n: 11, text: '皮球', kind: 'retry' },
        { n: 12, text: '国旗', kind: 'retry' },
        { n: 13, text: '树木', kind: 'retry' }
      ]
    },
    {
      id: 'section-3', navLabel: '注意与计算', title: '三、注意与计算 · 连续减 7', range: '2.14–2.18',
      instruction: '现在请您算一算，100 减去 7，所得的数再减 7，一直算下去，将每次的得数都告诉我，直到我说“停”为止（每一个正确答案 1 分，如果上一个错了，如 100-7=90，下一个对，如 90-7=83，第二个仍给分）。',
      items: [
        { n: 14, text: '100－7=93', hint: '按每一步相对于受试者上一步实际得数减 7 判分；前一步错不自动使本步错。' },
        { n: 15, text: '93－7=86', hint: '按每一步相对于受试者上一步实际得数减 7 判分；前一步错不自动使本步错。' },
        { n: 16, text: '86－7=79', hint: '按每一步相对于受试者上一步实际得数减 7 判分；前一步错不自动使本步错。' },
        { n: 17, text: '79－7=72', hint: '按每一步相对于受试者上一步实际得数减 7 判分；前一步错不自动使本步错。' },
        { n: 18, text: '72－7=65', hint: '按每一步相对于受试者上一步实际得数减 7 判分；前一步错不自动使本步错。' }
      ]
    },
    {
      id: 'section-4', navLabel: '延迟回忆', title: '四、延迟回忆', range: '2.19–2.21',
      instruction: '刚才我让您记了三种东西，现在请您回忆一下是哪三种东西？',
      items: [
        { n: 19, text: '皮球' },
        { n: 20, text: '国旗' },
        { n: 21, text: '树木' }
      ]
    },
    {
      id: 'section-5', navLabel: '语言与命名', title: '五、语言与命名', range: '2.22–2.25',
      items: [
        { n: 22, text: '（检查者出示手表）这叫什么？' },
        { n: 23, text: '（检查者出示铅笔）这叫什么？' },
        { n: 24, text: '我说一句话，我说完以后您重复一遍，好吗？', stimulus: '“大家齐心协力拉紧绳”' },
        {
          n: 25, kind: 'observe',
          text: '请您念一念这句话，并按这句话的意思去做（念对并有闭眼睛的动作才给分）。',
          textcard: '请闭上您的眼睛', textcardSource: 'SRC-01 p15',
          hint: '正确朗读且完成闭眼动作才给 1 分。',
          video: true
        }
      ]
    },
    {
      id: 'section-6', navLabel: '三步指令', title: '六、三步指令', range: '2.26–2.28',
      instruction: '我给您一张纸，请您按我说的去做：“用右手拿着这张纸，双手把它对折起来，放在您的左腿上”。现在开始。',
      items: [
        { n: 26, kind: 'observe', text: '右手拿纸', video: true },
        { n: 27, kind: 'observe', text: '双手对折', hint: '对折超过 1 次，本步为 0 分。', video: true },
        { n: 28, kind: 'observe', text: '放到左腿上', video: true }
      ]
    },
    {
      id: 'section-7', navLabel: '书写与临摹', title: '七、书写与临摹', range: '2.29–2.30',
      items: [
        {
          n: 29, kind: 'sentence', text: '书写句子',
          instruction: '（指着下面空白处）请您写一个完整的句子，要表达一定意义（由受试者自己写，正确语法和标点并非必须）。',
          hint: '句子应包含主语和谓语并表达可理解的意义；原表不要求正确语法或标点。'
        },
        {
          n: 30, kind: 'draw', text: '临摹交叉五边形',
          instruction: '（指着下图）请您照着这个样子把它画下来（必须画出 10 个角，2 个五边形交叉，交叉图形呈四边形方能得分，线条不平滑可以忽略）。',
          hint: '两个五边形交叉、共 10 个角，交集为四边形方能得分；线条不平滑可忽略。',
          figure: true, evidence: true, mediaKind: 'image'
        }
      ]
    }
  ];

  // 评分版：评分直接写在原答旁边，选项保持简短
  var SCORE_OPTIONS = [
    ['UNANSWERED', '未填'],
    ['ANSWERED:1', '正确 1'],
    ['ANSWERED:0', '错误 0'],
    ['UNABLE_TO_COMPLETE', '无法完成']
  ];

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function icon(name) { return '<span class="icon icon-' + name + '" aria-hidden="true"></span>'; }
  function shortText(text) {
    var chars = Array.from(text);
    return chars.length > 22 ? chars.slice(0, 22).join('') + '…' : text;
  }

  // 题目文字转语音（TTS）的朗读文本：保留原文字，仅把题面、指导语与文字卡送给语音接口
  function ttsText(item) {
    if (!item) return '';
    var parts = ['第 ' + item.n + ' 题。' + item.text];
    if (item.stimulus) parts.push(item.stimulus);
    if (item.textcard) parts.push(item.textcard);
    if (item.instruction) parts.push(item.instruction);
    return parts.join(' ');
  }

  // 语音转文字（STT）接口预留：后续拟接 faster-whisper。
  // 当前未接入后端，返回各题示例转写文本，仅用于辅助键盘填写（患者可继续用键盘修改）。
  var DEMO_TRANSCRIPTS = {
    1: '2049', 2: '冬季', 3: '12 月', 4: '16 号', 5: '星期三',
    6: '青岛市', 7: '市南区', 8: '医院附近', 9: '二楼', 10: '诊室',
    11: '皮球', 12: '国旗', 13: '树木',
    14: '93', 15: '86', 16: '79', 17: '72', 18: '65',
    19: '皮球', 20: '国旗', 21: '树木',
    22: '手表', 23: '铅笔', 24: '大家齐心协力拉紧绳',
    25: '朗读正确，并做出闭眼动作', 26: '右手拿起纸', 27: '双手对折', 28: '放到左腿上',
    29: '今天天气很好。', 30: '画出两个交叉五边形，交集是四边形'
  };

  var SPEECH = {
    // 预留：文字转语音（TTS）接口。当前使用浏览器 speechSynthesis，后续可替换为服务端 TTS。
    tts: function (text, onEnd) {
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          window.speechSynthesis.cancel();
          var utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'zh-CN';
          if (onEnd) utterance.onend = onEnd;
          window.speechSynthesis.speak(utterance);
          return { ok: true, mode: 'browser-speechSynthesis', reserved: 'TTS 接口预留：后续可替换为服务端语音' };
        } catch (e) { /* 降级为未接入 */ }
      }
      if (onEnd) onEnd();
      return { ok: false, mode: 'reserved', reserved: 'TTS 接口预留：当前环境不支持语音播报' };
    },
    // 预留：语音转文字（STT）接口。后续接 faster-whisper，在医生界面保存患者语音后调用。
    // 当前实现：忽略音频内容，回调返回示例转写文本，辅助键盘填写。
    stt: function (audioBlob, itemN, callback) {
      var text = DEMO_TRANSCRIPTS[itemN] || '';
      setTimeout(function () { callback(null, text); }, 0);
    },
    // 预留：Agents 文字简化接口（后续接入），当前保留原始转写内容。
    simplify: function (rawText) {
      return {
        status: 'RESERVED', text: null, original: rawText || '',
        note: 'Agents 文字简化接口预留，未接入；当前保留原始转写。'
      };
    },
    demoTranscript: function (n) { return DEMO_TRANSCRIPTS[n] || ''; }
  };
  function answerLabel(kind) {
    if (kind === 'observe') return '专业观察（评定者记录）';
    if (kind === 'draw') return '专业观察（实际图形观察）';
    if (kind === 'sentence') return '受试者原始回答（书写的句子）';
    return '受试者原始回答';
  }
  function answerPlaceholder(kind) {
    if (kind === 'observe' || kind === 'draw') return '记录实际动作或图形观察';
    if (kind === 'sentence') return '按受试者原样记录书写的句子';
    return '受试者原话（原样记录，不预填）';
  }

  window.MMSE = {
    PENTAGON_SVG: PENTAGON_SVG,
    SECTIONS: SECTIONS,
    SCORE_OPTIONS: SCORE_OPTIONS,
    SPEECH: SPEECH,
    ttsText: ttsText,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone,
    icon: icon,
    shortText: shortText,
    answerLabel: answerLabel,
    answerPlaceholder: answerPlaceholder
  };
})();
