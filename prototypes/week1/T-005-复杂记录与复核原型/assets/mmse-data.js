/* MMSE（H2 简明精神状态检查）公共数据与小工具，供表单页与复核页共用。
   题项文字与题图取自 SRC-01 p14–15 H2；字段 ID、合法值与规则版本取自
   docs/week1/field-dictionary.csv（MMSE，ad-course-mmse-v1）。 */
(function () {
  'use strict';

  var PENTAGON_SVG = '<svg class="mmse-pentagons" viewBox="0 0 240 140" role="img" aria-label="临摹题图：两个交叉的五边形">' +
    '<polygon points="95,16 141,49 123,101 67,101 49,49" fill="none" stroke="#142139" stroke-width="2.5"/>' +
    '<polygon points="155,25 196,63 172,110 118,110 104,63" fill="none" stroke="#142139" stroke-width="2.5"/>' +
    '</svg>';

  // 语言与命名（2.22 手表 / 2.23 铅笔）：患者版实物图（离线 SVG，不依赖外部图片）
  var WATCH_SVG = '<svg class="mmse-object-svg" viewBox="0 0 200 220" role="img" aria-label="手表实物图">' +
    '<defs>' +
    '<linearGradient id="mmse-watch-strap" x1="0" y1="0" x2="1" y2="0">' +
    '<stop offset="0" stop-color="#5b3a24"/><stop offset=".5" stop-color="#8a5a3a"/><stop offset="1" stop-color="#5b3a24"/></linearGradient>' +
    '<linearGradient id="mmse-watch-case" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#f4f6f9"/><stop offset=".5" stop-color="#b9c2cf"/><stop offset="1" stop-color="#7f8a9a"/></linearGradient>' +
    '</defs>' +
    '<rect x="78" y="6" width="44" height="86" rx="10" fill="url(#mmse-watch-strap)"/>' +
    '<rect x="78" y="128" width="44" height="86" rx="10" fill="url(#mmse-watch-strap)"/>' +
    '<path d="M86 14v70M114 14v70M86 136v70M114 136v70" stroke="#d9b28a" stroke-width="1.4" stroke-dasharray="4 5" fill="none" opacity=".7"/>' +
    '<circle cx="100" cy="150" r="2.6" fill="#3d2515"/><circle cx="100" cy="164" r="2.6" fill="#3d2515"/><circle cx="100" cy="178" r="2.6" fill="#3d2515"/>' +
    '<rect x="160" y="102" width="13" height="16" rx="3" fill="#aeb7c4" stroke="#6b7585" stroke-width="1.5"/>' +
    '<circle cx="100" cy="110" r="60" fill="url(#mmse-watch-case)" stroke="#6b7585" stroke-width="2"/>' +
    '<circle cx="100" cy="110" r="52" fill="#fbfcfe" stroke="#cbd3de" stroke-width="1.5"/>' +
    '<g stroke="#2a3648" stroke-width="2.2" stroke-linecap="round">' +
    '<line x1="100" y1="66" x2="100" y2="61"/><line x1="122" y1="72" x2="124.5" y2="68"/>' +
    '<line x1="138" y1="88" x2="142.4" y2="85.5"/><line x1="144" y1="110" x2="149" y2="110"/>' +
    '<line x1="138" y1="132" x2="142.4" y2="134.5"/><line x1="122" y1="148.1" x2="124.5" y2="152.4"/>' +
    '<line x1="100" y1="154" x2="100" y2="159"/><line x1="78" y1="148.1" x2="75.5" y2="152.4"/>' +
    '<line x1="62" y1="132" x2="57.6" y2="134.5"/><line x1="56" y1="110" x2="51" y2="110"/>' +
    '<line x1="62" y1="88" x2="57.6" y2="85.5"/><line x1="78" y1="72" x2="75.5" y2="68"/>' +
    '</g>' +
    '<g stroke-linecap="round" fill="none">' +
    '<line x1="100" y1="110" x2="79" y2="98" stroke="#142139" stroke-width="5"/>' +
    '<line x1="100" y1="110" x2="131" y2="92" stroke="#142139" stroke-width="3.6"/>' +
    '<line x1="100" y1="110" x2="121" y2="143" stroke="#c23a3a" stroke-width="1.8"/>' +
    '</g>' +
    '<circle cx="100" cy="110" r="4.5" fill="#142139"/>' +
    '<path d="M66 92a44 44 0 0 1 30-30" stroke="#ffffff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".55"/>' +
    '</svg>';

  var PENCIL_SVG = '<svg class="mmse-object-svg" viewBox="0 0 260 120" role="img" aria-label="铅笔实物图">' +
    '<defs>' +
    '<linearGradient id="mmse-pencil-body" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#ffd95a"/><stop offset=".45" stop-color="#f4b323"/><stop offset="1" stop-color="#c98a12"/></linearGradient>' +
    '<linearGradient id="mmse-pencil-wood" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#f3d9a8"/><stop offset="1" stop-color="#d8b077"/></linearGradient>' +
    '</defs>' +
    '<ellipse cx="130" cy="98" rx="98" ry="7" fill="#00000012"/>' +
    '<rect x="70" y="40" width="140" height="40" fill="url(#mmse-pencil-body)"/>' +
    '<rect x="70" y="40" width="140" height="8" fill="#ffe58a"/>' +
    '<rect x="70" y="66" width="140" height="8" fill="#d99a17"/>' +
    '<polygon points="70,40 70,56 26,60" fill="#f7e3ba"/>' +
    '<polygon points="70,64 70,80 26,60" fill="#cfa76c"/>' +
    '<polygon points="70,56 70,64 26,60" fill="url(#mmse-pencil-wood)"/>' +
    '<polygon points="26,60 36,54.5 36,65.5" fill="#2b2b2f"/>' +
    '<rect x="208" y="40" width="18" height="40" fill="#c9ced6"/>' +
    '<path d="M210 46h14M210 54h14M210 62h14M210 70h14" stroke="#aab2bc" stroke-width="1.6"/>' +
    '<path d="M226 40h14a8 8 0 0 1 8 8v24a8 8 0 0 1-8 8h-14z" fill="#f08a8a"/>' +
    '<path d="M226 40h14a8 8 0 0 1 8 8v4h-22z" fill="#f6a9a4" opacity=".8"/>' +
    '<path d="M120 44h52" stroke="#fff3c4" stroke-width="2" stroke-linecap="round" opacity=".8"/>' +
    '</svg>';

  var SECTIONS = [
    {
      id: 'section-1', navLabel: '定向力', title: '一、定向力 · 现在的时间与地点', range: '2.1–2.10',
      instruction: '询问患者“现在是……”，按原表顺序逐项记录受试者原答；禁止用系统日期或档案信息代填。',
      finalInstruction: '',
      items: [
        { n: 1, text: '现在是哪一年？' },
        { n: 2, text: '现在是什么季节？' },
        { n: 3, text: '现在是几月份？' },
        { n: 4, text: '现在是几号？', hint: '日期或星期差一天即错。' },
        { n: 5, text: '现在是星期几？', hint: '日期或星期差一天即错。' },
        { n: 6, text: '现在是什么城市？', hint: '地点为测试时所在地，而不是平时所熟悉的地方。' },
        { n: 7, text: '现在是哪个城区？', hint: '地点为测试时所在地，而不是平时所熟悉的地方。' },
        { n: 8, text: '现在是哪条街道？', hint: '地点为测试时所在地，而不是平时所熟悉的地方。' },
        { n: 9, text: '现在是第几层楼？', hint: '地点为测试时所在地，而不是平时所熟悉的地方。' },
        { n: 10, text: '现在是什么地方？', hint: '地点为测试时所在地，而不是平时所熟悉的地方。' }
      ]
    },
    {
      id: 'section-2', navLabel: '即刻记忆', title: '二、即刻记忆 · 复述三样东西', range: '2.11–2.13',
      instruction: '现在我说三样东西，我说完后请您重复一遍并记住，过一会儿我还要问您。“皮球”、“国旗”、“树木”。请您重复（仔细说清楚，每样东西用一秒钟，如果受试者不能完全说出，可以重复，最多 6 遍，但以第一遍为得分依据）。',
      patientInstruction: '现在医生说三样东西，请您听完医生录音后重复一遍并记住，过一会儿还要问您（仔细说清楚，每样东西用一秒钟，如果没能完全说出，可以重复听，最多 6 遍，以第一遍为得分依据）。',
      finalInstruction: '请点击「朗读题目」听三个词，听完后重复一遍并记住，过一会儿还要问您。每样东西用一秒钟仔细说清楚，如果没能完全说出，可以再听一遍。',
      finalSpeech: '皮球、国旗、树木',
      finalTitle: '二、即刻记忆',
      finalPrompt: '现在我说三样东西，我说完后请您重复一遍并记住，过一会儿我还要问您。',
      voiceGroup: true, hasDoctorAudio: true, speakInstruction: true,
      items: [
        { n: 11, text: '皮球', kind: 'retry', voiceOnly: true, doctorAudio: '皮球、国旗、树木', hint: '每样东西仔细说清楚、用一秒钟；不能完全说出可重复，最多 6 遍，以第一遍为得分依据；不要解释词语。' },
        { n: 12, text: '国旗', kind: 'retry', voiceOnly: true, doctorAudio: '皮球、国旗、树木', hint: '每样东西仔细说清楚、用一秒钟；不能完全说出可重复，最多 6 遍，以第一遍为得分依据；不要解释词语。' },
        { n: 13, text: '树木', kind: 'retry', voiceOnly: true, doctorAudio: '皮球、国旗、树木', hint: '每样东西仔细说清楚、用一秒钟；不能完全说出可重复，最多 6 遍，以第一遍为得分依据；不要解释词语。' }
      ]
    },
    {
      id: 'section-3', navLabel: '注意与计算', title: '三、注意与计算 · 连续减 7', range: '2.14–2.18',
      serialGroup: true,
      instruction: '现在请您算一算，100 减去 7，所得的数再减 7，一直算下去，将每次的得数都告诉我，直到我说“停”为止（每一个正确答案 1 分，如果上一个错了，如 100-7=90，下一个对，如 90-7=83，第二个仍给分）。',
      patientInstruction: '现在请您算一算：从 100 开始连续减 7，所得的数再减 7，一直算下去，每次都把算出的得数告诉医生，直到算完（医生会说“停”）。',
      finalInstruction: '现在请您算一算：从 100 开始连续减 7，所得的数再减 7，一直算下去，每次都把算出的得数说出来，直到全部算完（医生会说“停”）。',
      items: [
        { n: 14, text: '第 1 次得数', patientText: '第 1 次得数', attemptLabel: '第 1 次得数', hint: '逐项 1 分：第 1 次以 100−7=93 判定；之后按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83 得 1 分）。' },
        { n: 15, text: '第 2 次得数', patientText: '第 2 次得数', attemptLabel: '第 2 次得数', hint: '逐项 1 分：按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83 得 1 分）。' },
        { n: 16, text: '第 3 次得数', patientText: '第 3 次得数', attemptLabel: '第 3 次得数', hint: '逐项 1 分：按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83 得 1 分）。' },
        { n: 17, text: '第 4 次得数', patientText: '第 4 次得数', attemptLabel: '第 4 次得数', hint: '逐项 1 分：按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83 得 1 分）。' },
        { n: 18, text: '第 5 次得数', patientText: '第 5 次得数', attemptLabel: '第 5 次得数', hint: '逐项 1 分：按受试者上一次实际报出的数再减 7 判定（如前一次报 90，本次报 83 得 1 分）。' }
      ]
    },
    {
      id: 'section-4', navLabel: '延迟回忆', title: '四、延迟回忆', range: '2.19–2.21',
      instruction: '刚才我让您记了三种东西，现在请您回忆一下是哪三种东西？',
      finalPrompt: '刚才我让您记了三种东西，现在请您回忆一下是哪三种东西？',
      voiceGroup: true,
      items: [
        { n: 19, text: '皮球', voiceOnly: true, hint: '回忆正确的每样 1 分。' },
        { n: 20, text: '国旗', voiceOnly: true, hint: '回忆正确的每样 1 分。' },
        { n: 21, text: '树木', voiceOnly: true, hint: '回忆正确的每样 1 分。' }
      ]
    },
    {
      id: 'section-5', navLabel: '语言与命名', title: '五、语言与命名', range: '2.22–2.25',
      items: [
        { n: 22, text: '（检查者出示手表）这叫什么？', patientText: '请看上图，这是什么？', photo: 'watch', hint: '答对得 1 分。' },
        { n: 23, text: '（检查者出示铅笔）这叫什么？', patientText: '请看上图，这是什么？', photo: 'pencil', hint: '答对得 1 分。' },
        { n: 24, text: '我说一句话，我说完以后您重复一遍，好吗？', patientText: '请听下面这句话，然后重复一遍：', doctorAudio: '大家齐心协力拉紧绳', stimulus: '“大家齐心协力拉紧绳”', hint: '复述正确得 1 分。' },
        {
          n: 25, kind: 'observe',
          text: '请您念一念这句话，并按这句话的意思去做（念对并有闭眼睛的动作才给分）。',
          patientText: '请您念一念下面这句话，并照着它的意思去做。',
          textcard: '请闭上您的眼睛', textcardSource: 'SRC-01 p15',
          hint: '念对并有闭眼睛的动作才给 1 分。',
          video: true
        }
      ]
    },
    {
      id: 'section-6', navLabel: '三步指令', title: '六、三步指令', range: '2.26–2.28',
      instruction: '我给您一张纸，请您按我说的去做：“用右手拿着这张纸，双手把它对折起来，放在您的左腿上”。现在开始。',
      finalInstruction: '请按下面的要求做：“用右手拿着这张纸，双手把它对折起来，放在您的左腿上”。',
      finalTitle: '六、指令题', finalNavLabel: '指令题',
      finalPrompt: '我给您一张纸，请您按我说的去做：“用右手拿着这张纸，双手把它对折起来，放在您的左腿上”。现在开始',
      finalVoiceGroup: true, finalStepsText: '右手拿纸、双手对折、放到左腿上',
      items: [
        { n: 26, kind: 'observe', text: '右手拿纸', doctorVideoOnly: true, hint: '口令没有间断，不理会打岔；用 20cm×30cm 白纸；受试者说“没有听清楚”时，可以说“只要做你听到的部分”；主试者不要做递纸和要纸的动作。', video: true },
        { n: 27, kind: 'observe', text: '双手对折', doctorVideoOnly: true, hint: '折纸超过 1 次，对折部分给 0 分。', video: true },
        { n: 28, kind: 'observe', text: '放到左腿上', doctorVideoOnly: true, hint: '三步指令按实际完成的步骤逐项给分，每步 1 分。', video: true }
      ]
    },
    {
      id: 'section-7', navLabel: '书写与临摹', title: '七、书写与临摹', range: '2.29–2.30',
      items: [
        {
          n: 29, kind: 'sentence', text: '书写句子',
          patientText: '写一个完整的句子，要表达一定意义',
          instruction: '（指着下面空白处）请您写一个完整的句子，要表达一定意义（由受试者自己写，正确语法和标点并非必须）。',
          patientInstruction: '请您在下面写一个完整的句子，要表达一定意思（正确语法和标点不作要求）。',
          hint: '句子应有主语和谓语，必须有意义、能被人理解；遇文盲老人不会写字的不给分（不要求正确语法或标点）。'
        },
        {
          n: 30, kind: 'draw', text: '临摹交叉五边形',
          instruction: '（指着下图）请您照着这个样子把它画下来（必须画出 10 个角，2 个五边形交叉，交叉图形呈四边形方能得分，线条不平滑可以忽略）。',
          patientInstruction: '请照着上图的样子把它画下来（要有 10 个角、2 个五边形交叉，交叉部分呈四边形；线条不平滑没关系）。',
          hint: '两图形必须交叉，必须有 10 个角，交叉后的图需成四边形；角不锐和边不直可忽略不计。',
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

  // 患者语音转文字（STT）调用本地 faster-whisper 服务（services/speech-stt）。
  // 各题示例转写只在没有麦克风/未录到音频（模拟录音）或直接双击本文件离线演示时使用。
  var STT_ENDPOINT = '/speech/transcribe';
  var STT_TIMEOUT_MS = 120000;
  var DEMO_TRANSCRIPTS = {
    1: '2049', 2: '冬季', 3: '12 月', 4: '16 号', 5: '星期三',
    6: '青岛市', 7: '市南区', 8: '医院附近', 9: '二楼', 10: '诊室',
    11: '皮球', 12: '国旗', 13: '树木',
    14: '93、86、79、72、65', 15: '86', 16: '79', 17: '72', 18: '65',
    19: '皮球', 20: '国旗', 21: '树木',
    22: '手表', 23: '铅笔', 24: '大家齐心协力拉紧绳',
    25: '朗读正确，并做出闭眼动作', 26: '右手拿起纸', 27: '双手对折', 28: '放到左腿上',
    29: '今天天气很好。', 30: '画出两个交叉五边形，交集是四边形'
  };

  // 医生评分版「患者录音」示例音频（虚构演示：Windows 中文语音合成；T-018 暂无患者语音存储字段）。
  // 键为有患者录音的单题或题组代表题号（11 = 2.11–2.13，14 = 2.14–2.18，19 = 2.19–2.21）。
  var PATIENT_VOICE = {
    1: { src: 'assets/patient-voice/item-01.webm', seconds: 1.8 },
    2: { src: 'assets/patient-voice/item-02.webm', seconds: 2.1 },
    3: { src: 'assets/patient-voice/item-03.webm', seconds: 1.5 },
    4: { src: 'assets/patient-voice/item-04.webm', seconds: 1.6 },
    5: { src: 'assets/patient-voice/item-05.webm', seconds: 1.6 },
    6: { src: 'assets/patient-voice/item-06.webm', seconds: 1.6 },
    7: { src: 'assets/patient-voice/item-07.webm', seconds: 1.6 },
    8: { src: 'assets/patient-voice/item-08.webm', seconds: 1.7 },
    9: { src: 'assets/patient-voice/item-09.webm', seconds: 1.4 },
    10: { src: 'assets/patient-voice/item-10.webm', seconds: 2.3 },
    11: { src: 'assets/patient-voice/item-11.webm', seconds: 3.2 },
    14: { src: 'assets/patient-voice/item-14.webm', seconds: 5.9 },
    19: { src: 'assets/patient-voice/item-19.webm', seconds: 3.2 },
    22: { src: 'assets/patient-voice/item-22.webm', seconds: 1.4 },
    23: { src: 'assets/patient-voice/item-23.webm', seconds: 1.4 },
    24: { src: 'assets/patient-voice/item-24.webm', seconds: 3.0 },
    25: { src: 'assets/patient-voice/item-25.webm', seconds: 2.4 },
    29: { src: 'assets/patient-voice/item-29.webm', seconds: 2.4 }
  };

  var SPEECH = {
    // 文字转语音（TTS）：优先用语音播报服务（speech-client：edge-tts 在线优先 / Piper 本地兜底），
    // 服务不可用时由 speech-client 回退浏览器 speechSynthesis；未加载客户端时直接走浏览器语音。
    tts: function (text, onEnd) {
      if (typeof window !== 'undefined' && window.ADSpeech && typeof window.ADSpeech.speak === 'function') {
        try {
          var pending = window.ADSpeech.speak(text, {
            onEnd: function () { if (onEnd) onEnd(); }
          });
          if (pending && typeof pending.catch === 'function') {
            pending.catch(function () { if (onEnd) onEnd(); });
          }
          return { ok: true, mode: 'speech-broadcast', reserved: '语音播报服务（edge-tts / Piper 本地兜底），失败自动回退浏览器语音' };
        } catch (e) { /* 降级为浏览器 speechSynthesis */ }
      }
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          window.speechSynthesis.cancel();
          var utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = 'zh-CN';
          if (onEnd) utterance.onend = onEnd;
          window.speechSynthesis.speak(utterance);
          return { ok: true, mode: 'browser-speechSynthesis', reserved: '语音播报客户端未加载，使用浏览器语音' };
        } catch (e) { /* 降级为未接入 */ }
      }
      if (onEnd) onEnd();
      return { ok: false, mode: 'reserved', reserved: 'TTS 接口预留：当前环境不支持语音播报' };
    },
    // 患者语音转文字（STT）：向本地 faster-whisper 服务上传录音，回调 (err, text, meta)。
    // meta.source 为 'faster-whisper'（真实识别）或 'demo'（模拟录音的示例转写）。
    stt: function (audioBlob, itemN, callback) {
      if (!audioBlob || !audioBlob.size || typeof fetch !== 'function') {
        var demoText = DEMO_TRANSCRIPTS[itemN] || '';
        setTimeout(function () { callback(null, demoText, { source: 'demo' }); }, 0);
        return;
      }
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = controller ? setTimeout(function () { controller.abort(); }, STT_TIMEOUT_MS) : null;
      fetch(STT_ENDPOINT + '?item=' + encodeURIComponent(itemN), {
        method: 'POST',
        headers: { 'Content-Type': audioBlob.type || 'application/octet-stream', Accept: 'application/json' },
        body: audioBlob,
        signal: controller ? controller.signal : undefined
      }).then(function (response) {
        return response.text().then(function (raw) {
          var data = null;
          try { data = raw ? JSON.parse(raw) : null; } catch (e) { /* ignore */ }
          if (response.ok) return data || {};
          var error = new Error(
            (data && data.message) ||
              (response.status >= 500
                ? '语音识别服务不可用（HTTP ' + response.status + '），请确认本地 faster-whisper 服务已在 services/speech-stt 启动'
                : '语音识别请求失败（HTTP ' + response.status + '）')
          );
          error.status = response.status;
          error.code = data && data.code;
          throw error;
        });
      }).then(function (data) {
        if (timer) clearTimeout(timer);
        callback(null, data.text || '', {
          source: 'faster-whisper',
          model: data.model || '',
          durationSeconds: data.durationSeconds
        });
      }).catch(function (error) {
        if (timer) clearTimeout(timer);
        var message;
        if (error && error.name === 'AbortError') {
          message = '语音识别超时，请重试或直接用键盘填写';
        } else if (error && error.status) {
          message = error.message;
        } else {
          message = '无法连接语音识别服务，请确认本地 faster-whisper 服务已在 services/speech-stt 启动（' +
            ((error && error.message) || '网络错误') + '）';
        }
        callback(new Error(message), '', { source: 'faster-whisper' });
      });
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
    WATCH_SVG: WATCH_SVG,
    PENCIL_SVG: PENCIL_SVG,
    SECTIONS: SECTIONS,
    SCORE_OPTIONS: SCORE_OPTIONS,
    SPEECH: SPEECH,
    PATIENT_VOICE: PATIENT_VOICE,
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
