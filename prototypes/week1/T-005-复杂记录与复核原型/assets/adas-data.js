/* ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表）公共数据与小工具，供患者端、评分端与复核页共用。
   量表名称、12 项项目表、词表、评分标准取自 SRC-06「6.ADAS-cog.pdf」第 1–5 页（原量表第 13–17 页）；
   字段 ID、类型、范围、选项、occurrence 与规则版本取自 resources/scales/adas-cog-v1.json
   （ADAS-Cog v1 / ad-course-adascog12-v1，20 个定义字段，按 occurrence 展开为 88 项）；口径见
   docs/week1/field-dictionary-cdr-adas-notes.md 与 docs/week1/api.md 3.8（MAT-011 / MAT-020）。 */
(function () {
  'use strict';

  var SCALE = {
    code: 'ADAS-Cog',
    name: '阿尔茨海默病评价量表－认知分表',
    alias: '阿尔茨海默病评估量表认知分量表',
    shortName: 'ADAS-Cog',
    en: 'Alzheimer\'s Disease Assessment Scale – Cognitive Subscale',
    heading: '阿尔茨海默病评价量表－认知分表（ADAS-Cog）（第 1 套）',
    version: '1',
    ruleVersion: 'ad-course-adascog12-v1',
    recordId: 'rec-adas-01',
    source: 'SRC-06 · 6.ADAS-cog.pdf 第 1–5 页（原量表第 13–17 页，共 76 页）',
    maxTotal: 75
  };

  // 原表表头（第 1–5 页印刷栏）：方案编号、访视、研究中心编号（示例 011）
  var HEADER = {
    protocolNo: 'IC4-05023-096-CHN',
    visit: 'W000（入选）',
    centerNo: '011',
    guidance: '指导语：1-7 项请研究者向患者提问，8-12 项请研究者根据对患者之前的表现作评定。',
    footer: '量表 第 13–17 页 共 76 页'
  };

  var NORM_NOTE = '原表未标注总分界值／参考范围；12 项上限合计 0–75（含第 12 项注意力），分值越高提示认知损害越重。';

  // ---------- 第 1 项：单词回忆（3 试 × 10 词，三试使用同一组词、顺序不同） ----------
  var RECALL_WORDS = [
    { key: 'family', word: '家庭' },
    { key: 'coin', word: '硬币' },
    { key: 'railway', word: '铁路' },
    { key: 'child', word: '儿童' },
    { key: 'army', word: '军队' },
    { key: 'flag', word: '旗子' },
    { key: 'skin', word: '皮肤' },
    { key: 'library', word: '图书馆' },
    { key: 'wheat', word: '麦子' },
    { key: 'ocean', word: '海洋' }
  ];
  var RECALL_WORD_BY_KEY = {};
  RECALL_WORDS.forEach(function (w) { RECALL_WORD_BY_KEY[w.key] = w; });

  var RECALL_TRIALS = [
    {
      key: 'trial-1', index: 1, code: '测试 1', short: '第 1 试',
      order: ['family', 'coin', 'railway', 'child', 'army', 'flag', 'skin', 'library', 'wheat', 'ocean']
    },
    {
      key: 'trial-2', index: 2, code: '测试 2', short: '第 2 试',
      order: ['skin', 'child', 'family', 'army', 'coin', 'railway', 'wheat', 'flag', 'library', 'ocean']
    },
    {
      key: 'trial-3', index: 3, code: '测试 3', short: '第 3 试',
      order: ['railway', 'child', 'coin', 'flag', 'skin', 'library', 'ocean', 'wheat', 'family', 'army']
    }
  ];
  RECALL_TRIALS.forEach(function (t) {
    t.words = t.order.map(function (k) { return RECALL_WORD_BY_KEY[k]; });
  });

  // ---------- 第 7 项：单词辨认（3 试 × 24 词：12 目标词 + 12 干扰词） ----------
  var RECOGNITION_TARGETS = [
    { key: 'silence', word: '寂静' }, { key: 'daughter', word: '女儿' },
    { key: 'forehead', word: '前额' }, { key: 'tiger', word: '老虎' },
    { key: 'dawn', word: '黎明' }, { key: 'beggar', word: '乞丐' },
    { key: 'echo', word: '回声' }, { key: 'village', word: '村庄' },
    { key: 'corner', word: '角落' }, { key: 'courage', word: '勇气' },
    { key: 'container', word: '容器' }, { key: 'object', word: '物体' }
  ];

  // 每试 24 词按原表第 4 页自上而下顺序（target=true 即原表加粗阴影的目标单词）
  var RECOGNITION_TRIALS = [
    {
      key: 'trial-1', index: 1, code: '测试 1', short: '第 1 试',
      items: [
        ['寂静', true], ['肘', false], ['女儿', true], ['粉末', false], ['运河', false], ['前额', true],
        ['老虎', true], ['黎明', true], ['龙', false], ['卧室', false], ['姐姐', false], ['乞丐', true],
        ['回声', true], ['侄子', false], ['义务', false], ['村庄', true], ['角落', true], ['橄榄树', false],
        ['音乐', false], ['勇气', true], ['容器', true], ['丝带', false], ['物体', true], ['项链', false]
      ]
    },
    {
      key: 'trial-2', index: 2, code: '测试 2', short: '第 2 试',
      items: [
        ['气泡', false], ['角落', true], ['珠宝', false], ['淋浴器', false], ['村庄', true], ['前额', true],
        ['寂静', true], ['老虎', true], ['会议', false], ['容器', true], ['汽车', false], ['洋葱', false],
        ['乞丐', true], ['警报', false], ['回声', true], ['勇气', true], ['女儿', true], ['物体', true],
        ['器官', false], ['饮料', false], ['水盆', false], ['夹克', false], ['黎明', true], ['市长', false]
      ]
    },
    {
      key: 'trial-3', index: 3, code: '测试 3', short: '第 3 试',
      items: [
        ['猴子', false], ['寂静', true], ['岛屿', false], ['季节', false], ['黎明', true], ['针', false],
        ['回声', true], ['牛', false], ['角落', true], ['王国', false], ['老虎', true], ['物体', true],
        ['乞丐', true], ['喷泉', false], ['村庄', true], ['人民', false], ['猎人', false], ['前额', true],
        ['投手', false], ['容器', true], ['女儿', true], ['勇气', true], ['贝壳', false], ['百合', false]
      ]
    }
  ];
  RECOGNITION_TRIALS.forEach(function (trial) {
    var targetNo = 0;
    trial.items = trial.items.map(function (pair, idx) {
      var item = { word: pair[0], target: !!pair[1], sourceNo: pad2(idx + 1), order: idx + 1 };
      if (item.target) {
        targetNo += 1;
        item.itemNo = pad2(targetNo);          // occurrence 键：trial-N-item-XX（目标词按本试源表出现顺序编号）
      }
      return item;
    });
  });

  // ---------- 第 2 项：命名物体或手指（17 项：12 物体 + 5 手指；错误数区间映射 0–5 分） ----------
  var NAMING_ITEMS = [
    { key: 'flower', word: '花', prompt: '生长在花园里的' },
    { key: 'chair', word: '椅子', prompt: '用来坐的' },
    { key: 'whistle', word: '哨子', prompt: '吹气时能发出声音的' },
    { key: 'pencil', word: '铅笔', prompt: '用来写字的' },
    { key: 'rattle', word: '拨浪鼓', prompt: '婴儿玩的' },
    { key: 'mask', word: '假面具', prompt: '隐藏你的脸的东西' },
    { key: 'scissors', word: '剪刀', prompt: '裁纸用的' },
    { key: 'comb', word: '梳子', prompt: '用来整理头发的' },
    { key: 'wallet', word: '钱包', prompt: '放钞票用的' },
    { key: 'harmonica', word: '口琴', prompt: '一种乐器' },
    { key: 'stethoscope', word: '听诊器', prompt: '医生用来查你的心脏的' },
    { key: 'clip', word: '夹子', prompt: '夹食物用的' },
    { key: 'finger_thumb', word: '拇指', prompt: '手指命名' },
    { key: 'finger_index', word: '食指', prompt: '手指命名' },
    { key: 'finger_middle', word: '中指', prompt: '手指命名' },
    { key: 'finger_ring', word: '无名指', prompt: '手指命名' },
    { key: 'finger_little', word: '小指', prompt: '手指命名' }
  ];

  // ---------- 患者端第 2 项命名：12 个物品示意图 + 5 个手指高亮图（离线 SVG，不依赖外部图片） ----------
  // 说明：患者端题卡不得出现目标名称；SVG 的 aria-label 统一为“物品图片/手指示意图”，不泄露答案。
  var NAMING_SVGS = {
    flower: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f7faf5"/>' +
      '<path d="M100 150 C100 122 100 102 100 82" stroke="#3c8a4a" stroke-width="5" fill="none" stroke-linecap="round"/>' +
      '<path d="M100 122 C80 114 68 120 60 132 C76 136 92 132 100 122Z" fill="#57a95f"/>' +
      '<path d="M100 110 C120 102 132 108 140 120 C124 124 108 120 100 110Z" fill="#57a95f"/>' +
      '<g fill="#e9557a"><ellipse cx="100" cy="46" rx="15" ry="22"/>' +
      '<ellipse cx="72" cy="64" rx="15" ry="22" transform="rotate(-52 72 64)"/>' +
      '<ellipse cx="82" cy="92" rx="15" ry="22" transform="rotate(-16 82 92)"/>' +
      '<ellipse cx="118" cy="92" rx="15" ry="22" transform="rotate(16 118 92)"/>' +
      '<ellipse cx="128" cy="64" rx="15" ry="22" transform="rotate(52 128 64)"/></g>' +
      '<circle cx="100" cy="74" r="15" fill="#ffd45a"/><circle cx="100" cy="74" r="7" fill="#e8962e"/></svg>',
    chair: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f8f7f2"/>' +
      '<rect x="58" y="20" width="16" height="72" rx="5" fill="#a9703f"/>' +
      '<rect x="126" y="20" width="16" height="72" rx="5" fill="#a9703f"/>' +
      '<rect x="58" y="40" width="84" height="12" rx="4" fill="#c58a52"/>' +
      '<rect x="48" y="86" width="104" height="18" rx="6" fill="#b87c47"/>' +
      '<rect x="48" y="104" width="12" height="42" rx="4" fill="#8f5c33"/>' +
      '<rect x="140" y="104" width="12" height="42" rx="4" fill="#8f5c33"/>' +
      '<rect x="68" y="104" width="10" height="34" rx="3" fill="#a9703f"/>' +
      '<rect x="122" y="104" width="10" height="34" rx="3" fill="#a9703f"/></svg>',
    whistle: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f5f8fc"/>' +
      '<path d="M26 70 H118 Q154 70 154 92 Q154 114 118 114 H70 Q26 114 26 92 Z" fill="#b9c6d8" stroke="#58687d" stroke-width="3"/>' +
      '<rect x="150" y="56" width="36" height="14" rx="4" fill="#c7d2e0" stroke="#58687d" stroke-width="2.5"/>' +
      '<circle cx="112" cy="92" r="14" fill="#8f9fb4" stroke="#58687d" stroke-width="3"/>' +
      '<circle cx="112" cy="92" r="6" fill="#e9eff7"/>' +
      '<circle cx="58" cy="82" r="4" fill="#58687d"/>' +
      '<path d="M66 50 q24 -20 48 0" stroke="#58687d" stroke-width="3" fill="none" stroke-linecap="round"/></svg>',
    pencil: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#fbfaf4"/>' +
      '<g transform="rotate(-28 100 80)">' +
      '<rect x="44" y="64" width="112" height="30" fill="#f4b323"/>' +
      '<rect x="44" y="64" width="112" height="7" fill="#ffe58a"/>' +
      '<rect x="44" y="86" width="112" height="8" fill="#d99a17"/>' +
      '<polygon points="44,64 44,94 18,79" fill="#f3d9a8"/>' +
      '<polygon points="18,79 28,73 28,85" fill="#2b2b2f"/>' +
      '<rect x="156" y="64" width="16" height="30" fill="#c9ced6"/>' +
      '<path d="M172 64 h8 a6 6 0 0 1 6 6 v18 a6 6 0 0 1 -6 6 h-8 z" fill="#f08a8a"/></g></svg>',
    rattle: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#fdf7f4"/>' +
      '<rect x="94" y="88" width="12" height="60" rx="6" fill="#a9703f"/>' +
      '<circle cx="100" cy="64" r="42" fill="#e35b4f" stroke="#b23a31" stroke-width="3"/>' +
      '<circle cx="100" cy="64" r="30" fill="#f6d7a8" stroke="#c99a5b" stroke-width="2"/>' +
      '<circle cx="100" cy="64" r="6" fill="#b23a31"/>' +
      '<circle cx="100" cy="64" r="30" fill="none" stroke="#d7b07a" stroke-width="1.5" stroke-dasharray="4 5"/>' +
      '<line x1="62" y1="30" x2="38" y2="18" stroke="#7a5a3a" stroke-width="2.5"/>' +
      '<circle cx="34" cy="16" r="8" fill="#e8c35a" stroke="#a8862e" stroke-width="2"/>' +
      '<line x1="138" y1="30" x2="162" y2="18" stroke="#7a5a3a" stroke-width="2.5"/>' +
      '<circle cx="166" cy="16" r="8" fill="#e8c35a" stroke="#a8862e" stroke-width="2"/></svg>',
    mask: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f8f8f2"/>' +
      '<path d="M46 42 Q100 18 154 42 Q162 90 100 130 Q38 90 46 42 Z" fill="#f2f2ea" stroke="#8a8f7a" stroke-width="3"/>' +
      '<ellipse cx="76" cy="70" rx="17" ry="12" fill="#2b2f3a"/>' +
      '<ellipse cx="124" cy="70" rx="17" ry="12" fill="#2b2f3a"/>' +
      '<path d="M84 100 Q100 110 116 100" stroke="#8a8f7a" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M46 46 L24 34 M154 46 L176 34" stroke="#c0894a" stroke-width="4" stroke-linecap="round"/>' +
      '<ellipse cx="100" cy="54" rx="6" ry="3" fill="#d9cfae"/></svg>',
    scissors: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f5f7fb"/>' +
      '<line x1="100" y1="78" x2="136" y2="24" stroke="#9aa7b8" stroke-width="7" stroke-linecap="round"/>' +
      '<line x1="100" y1="78" x2="64" y2="24" stroke="#b6c2d2" stroke-width="7" stroke-linecap="round"/>' +
      '<circle cx="100" cy="78" r="5" fill="#4d5b6e"/>' +
      '<path d="M100 78 L68 118" stroke="#4d5b6e" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path d="M100 78 L132 118" stroke="#4d5b6e" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="58" cy="128" rx="16" ry="12" fill="none" stroke="#4d5b6e" stroke-width="5" transform="rotate(-30 58 128)"/>' +
      '<ellipse cx="142" cy="128" rx="16" ry="12" fill="none" stroke="#4d5b6e" stroke-width="5" transform="rotate(30 142 128)"/></svg>',
    comb: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#fbf6f2"/>' +
      '<rect x="40" y="44" width="120" height="24" rx="8" fill="#d9773f"/>' +
      '<rect x="40" y="44" width="120" height="8" rx="4" fill="#e89360"/>' +
      '<g stroke="#b35a2a" stroke-width="5" stroke-linecap="round">' +
      '<line x1="52" y1="68" x2="52" y2="124"/><line x1="62" y1="68" x2="62" y2="124"/>' +
      '<line x1="72" y1="68" x2="72" y2="124"/><line x1="82" y1="68" x2="82" y2="124"/>' +
      '<line x1="92" y1="68" x2="92" y2="124"/><line x1="102" y1="68" x2="102" y2="124"/>' +
      '<line x1="112" y1="68" x2="112" y2="124"/><line x1="122" y1="68" x2="122" y2="124"/>' +
      '<line x1="132" y1="68" x2="132" y2="124"/><line x1="142" y1="68" x2="142" y2="124"/></g></svg>',
    wallet: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#faf6f1"/>' +
      '<rect x="38" y="52" width="124" height="72" rx="12" fill="#7b4a2d"/>' +
      '<rect x="38" y="52" width="124" height="26" rx="12" fill="#935b38"/>' +
      '<rect x="46" y="86" width="108" height="30" rx="8" fill="#6a3f26"/>' +
      '<circle cx="140" cy="100" r="7" fill="#e8c35a"/>' +
      '<rect x="52" y="96" width="52" height="5" rx="2.5" fill="#a56a44"/></svg>',
    harmonica: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f5f7fb"/>' +
      '<rect x="28" y="56" width="144" height="48" rx="9" fill="#c9d2df" stroke="#58687d" stroke-width="3"/>' +
      '<rect x="28" y="56" width="144" height="11" rx="5.5" fill="#e9eff7"/>' +
      '<g fill="#58687d">' +
      '<rect x="40" y="76" width="12" height="15" rx="3"/><rect x="56" y="76" width="12" height="15" rx="3"/>' +
      '<rect x="72" y="76" width="12" height="15" rx="3"/><rect x="88" y="76" width="12" height="15" rx="3"/>' +
      '<rect x="104" y="76" width="12" height="15" rx="3"/><rect x="120" y="76" width="12" height="15" rx="3"/>' +
      '<rect x="136" y="76" width="12" height="15" rx="3"/><rect x="152" y="76" width="12" height="15" rx="3"/></g>' +
      '<rect x="42" y="61" width="116" height="4" rx="2" fill="#9aa7b8"/></svg>',
    stethoscope: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f5f8fc"/>' +
      '<path d="M74 38 C74 66 92 76 100 86" stroke="#3f4d63" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path d="M126 38 C126 66 108 76 100 86" stroke="#3f4d63" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<circle cx="74" cy="34" r="8" fill="#6b7a90"/><circle cx="126" cy="34" r="8" fill="#6b7a90"/>' +
      '<path d="M100 86 L100 112" stroke="#3f4d63" stroke-width="6" stroke-linecap="round"/>' +
      '<circle cx="100" cy="124" r="20" fill="#c9d2df" stroke="#3f4d63" stroke-width="4"/>' +
      '<circle cx="100" cy="124" r="11" fill="#eef2f8" stroke="#7a879b" stroke-width="2"/></svg>',
    clip: '<svg viewBox="0 0 200 160" role="img" aria-label="物品图片">' +
      '<rect width="200" height="160" fill="#f7f8fb"/>' +
      '<path d="M100 26 L60 122" stroke="#9aa7b8" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M100 26 L140 122" stroke="#b6c2d2" stroke-width="9" stroke-linecap="round"/>' +
      '<circle cx="100" cy="26" r="8" fill="#58687d"/>' +
      '<path d="M60 122 Q70 138 84 126" stroke="#58687d" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path d="M140 122 Q130 138 116 126" stroke="#58687d" stroke-width="6" fill="none" stroke-linecap="round"/></svg>'
  };
  var FINGER_INDEX = { finger_thumb: 0, finger_index: 1, finger_middle: 2, finger_ring: 3, finger_little: 4 };
  var FINGER_CLUES = {
    finger_thumb: '请说出图中高亮手指（从左到右第 1 根）的名称',
    finger_index: '请说出图中高亮手指（从左到右第 2 根）的名称',
    finger_middle: '请说出图中高亮手指（从左到右第 3 根）的名称',
    finger_ring: '请说出图中高亮手指（从左到右第 4 根）的名称',
    finger_little: '请说出图中高亮手指（从左到右第 5 根）的名称'
  };
  function fingerSvg(index) {
    var fingers = [
      { x: 32, y: 66, w: 26, h: 50, rx: 13 },
      { x: 64, y: 44, w: 24, h: 72, rx: 12 },
      { x: 94, y: 32, w: 24, h: 84, rx: 12 },
      { x: 124, y: 40, w: 24, h: 76, rx: 12 },
      { x: 154, y: 54, w: 22, h: 62, rx: 11 }
    ];
    var svg = '<svg viewBox="0 0 204 160" role="img" aria-label="手指示意图">' +
      '<rect width="204" height="160" fill="#f7f9fc"/>' +
      '<rect x="28" y="104" width="148" height="50" rx="20" fill="#e7d6c6" stroke="#b9a18c" stroke-width="2"/>' +
      '<text x="102" y="17" text-anchor="middle" font-size="14" font-weight="700" fill="#254985">高亮：第 ' + (index + 1) + ' 根</text>';
    fingers.forEach(function (f, i) {
      var on = i === index;
      var cx = f.x + f.w / 2;
      svg += '<rect x="' + f.x + '" y="' + f.y + '" width="' + f.w + '" height="' + f.h + '" rx="' + f.rx + '" fill="' + (on ? '#4b86e8' : '#e7d6c6') + '" stroke="' + (on ? '#1f57b8' : '#b9a18c') + '" stroke-width="' + (on ? 3 : 2) + '"/>';
      if (on) {
        svg += '<polygon points="' + (cx - 7) + ',' + (f.y - 12) + ' ' + (cx + 7) + ',' + (f.y - 12) + ' ' + cx + ',' + (f.y - 2) + '" fill="#1f57b8"/>';
      }
    });
    svg += '</svg>';
    return svg;
  }
  // 手指题使用实拍照片（Wikimedia Commons “Right Hand Palm.png”，作者 Eyefive45，CC BY-SA 4.0，
  // 已水平翻转并高亮对应手指；见 assets/adas-fingers/README.md）
  var FINGER_PHOTOS = {
    finger_thumb: 'assets/adas-fingers/finger_thumb.jpg',
    finger_index: 'assets/adas-fingers/finger_index.jpg',
    finger_middle: 'assets/adas-fingers/finger_middle.jpg',
    finger_ring: 'assets/adas-fingers/finger_ring.jpg',
    finger_little: 'assets/adas-fingers/finger_little.jpg'
  };
  function namingSvg(key) {
    if (NAMING_SVGS[key]) return NAMING_SVGS[key];
    if (Object.prototype.hasOwnProperty.call(FINGER_PHOTOS, key)) {
      return '<img class="adas-naming-img" src="' + FINGER_PHOTOS[key] + '" alt="手指图片">';
    }
    return '';
  }

  // ---------- 第 3 项：指令（5 步；不正确步骤数 0–5 分） ----------
  var COMMAND_STEPS = [
    { key: 'step1', text: '握拳' },
    { key: 'step2', text: '指指屋顶，然后指指地板' },
    { key: 'step3', text: '将铅笔放在卡片上面，然后再拿回来' },
    { key: 'step4', text: '将手表放在铅笔的另一边并且将卡片翻过来' },
    { key: 'step5', text: '用一只手的两个手指拍每个肩膀两次，并且眨眨眼睛' }
  ];

  // ---------- 第 4 项：结构性练习（4 幅图；错误幅数 0–4 分，未作图等记 5 分） ----------
  var STRUCT_FIGURES = [
    { key: 'fig1', no: '（1）', name: '圆', shape: 'circle', rule: '必须是闭合曲线且有圆的概念才给分' },
    { key: 'fig2', no: '（2）', name: '十字框', shape: 'cross', rule: '必须有十字框的交叉才给分（十字交叉的两个长方形）' },
    { key: 'fig3', no: '（3）', name: '菱形', shape: 'diamond', rule: '临摹菱形' },
    { key: 'fig4', no: '（4）', name: '立方体', shape: 'cube', rule: '必须有立体感才给分' }
  ];
  var STRUCT_SVGS = {
    circle: '<svg viewBox="0 0 160 120" role="img" aria-label="闭合的圆"><circle cx="80" cy="60" r="36" fill="none" stroke="currentColor" stroke-width="3"/></svg>',
    cross: '<svg viewBox="0 0 160 120" role="img" aria-label="十字交叉的两个长方形"><rect x="61" y="12" width="38" height="96" fill="none" stroke="currentColor" stroke-width="3"/><rect x="29" y="41" width="102" height="38" fill="none" stroke="currentColor" stroke-width="3"/></svg>',
    diamond: '<svg viewBox="0 0 160 120" role="img" aria-label="菱形"><polygon points="80,12 132,60 80,108 28,60" fill="none" stroke="currentColor" stroke-width="3"/></svg>',
    cube: '<svg viewBox="0 0 160 120" role="img" aria-label="立方体"><rect x="34" y="40" width="62" height="62" fill="none" stroke="currentColor" stroke-width="3"/><rect x="58" y="16" width="62" height="62" fill="none" stroke="currentColor" stroke-width="3"/><path d="M34 40 L58 16 M96 40 L120 16 M34 102 L58 78 M96 102 L120 78" fill="none" stroke="currentColor" stroke-width="3"/></svg>'
  };

  // ---------- 第 5 项：意向性练习（5 步；不正确步骤数 0–5 分） ----------
  var PRAXIS_STEPS = [
    { key: 'step1', text: '叠信纸' },
    { key: 'step2', text: '将信纸装进信封' },
    { key: 'step3', text: '封好信封' },
    { key: 'step4', text: '写好信封的地址' },
    { key: 'step5', text: '说出贴邮票的地方' }
  ];

  // ---------- 第 6 项：定向（8 问；记录错误项目总数 0–8 分，原表第 3 页） ----------
  var ORIENT_QUESTIONS = [
    { key: 'q1', q: '你叫什么名字？', std: '全名' },
    { key: 'q2', q: '现在是几月？', std: '月' },
    { key: 'q3', q: '今天是几号？', std: '天 ± 1 天' },
    { key: 'q4', q: '现在是哪年？', std: '年' },
    { key: 'q5', q: '今天是星期几？', std: '星期' },
    { key: 'q6', q: '现在是什么季节？', std: '季节（季节变换前 1 周／后 2 周）' },
    { key: 'q7', q: '这个地方叫什么名字？', std: '地点（部分命名也可以接受）' },
    { key: 'q8', q: '现在几点了？（要求行量表评估的房间无钟表，患者不允许看钟表）', std: '今天的时间（误差在 1 小时以内）' }
  ];

  // ---------- 第 8–12 项：评定者 0–5 分总体评分（原文照录，疑点见 ADAS_疑点清单） ----------
  var RATING_ITEMS = {
    recall_instructions: {
      title: '回忆测验指令',
      instruction: '评定受试者能记住辨认任务中的要求的能力。根据“第 7 项-单词辨认测试”中受试者忘记指令的次数进行测评。',
      options: [
        [0, '无'],
        [1, '很轻，忘记 1 次'],
        [2, '轻度，必须提醒 2 次'],
        [3, '中度，必须提醒 3 或 4 次'],
        [4, '中重度，必须提醒 5 或 6 次'],
        [5, '重度，必须提醒 7 次或 7 次以上']
      ]
    },
    spoken_language: {
      title: '口头语言表达能力（项目表称“口语能力”）',
      instruction: '针对测试过程受试者语言表现，总体评价语言理解能力，即：言语清晰性以及言语是否存在可理解性困难和表达受限。',
      options: [
        [0, '无'],
        [1, '很轻'],
        [2, '轻度'],
        [3, '中度，被试在 25%-50% 的时间内存在言语可理解性困难'],
        [4, '中重度，被试在 50% 以上的时间内存在言语可理解性困难'],
        [5, '重度，说一两个词即中断；或说话虽流利，但内容空洞；或缄默']
      ]
    },
    word_finding: {
      title: '找词困难',
      instruction: '针对测试过程受试者语言表现，评定受试者是否有找词困难；不包括手指和物体命名的评定。',
      options: [
        [0, '无'],
        [1, '很轻，出现一、两次，不具临床意义'],
        [2, '轻度，明显的赘述或用同义词替代'],
        [3, '中度，偶尔缺词，且无替代词'],
        [4, '中重度，频繁缺词，且无替代词'],
        [5, '重度，几乎完全缺乏有内容的单词；或言语听起来空洞；或说 1-2 个单词即中断']
      ]
    },
    comprehension: {
      title: '语言理解能力',
      instruction: '针对测试过程受试者语言表现，评定受试者言语理解能力。',
      options: [
        [0, '无，理解正常'],
        [1, '很轻，有 1 次理解错误的情况'],
        [2, '轻度，有 3~5 次理解错误的情况'],
        [3, '中度，需要多次重复和改述'],
        [4, '中重度，仅偶尔正确回答，只回答是或否'],
        [5, '重度，患者极少对问题做出恰当反应，而且并非由语言贫乏所致']
      ]
    },
    attention: {
      title: '注意力',
      instruction: '针对测试过程受试者表现，评定有无注意力分散，如“被无关刺激分散注意力；由于思绪不畅或受试者沉溺于自己的思维中而需要再次告知正在进行的任务的情况等”。',
      options: [
        [0, '无，理解正常'],
        [1, '很轻，有 1 次注意力不集中'],
        [2, '轻度，有 2~3 次有 1 次注意力不集中'],
        [3, '中度，有 4~5 次注意力不集中'],
        [4, '中重度，访谈过程中很多时候注意力不集中和/或经常注意力涣散'],
        [5, '重度，极其难以集中注意力和注意力极其容易转移；无法完成任务']
      ]
    }
  };

  // ---------- 12 项项目表（原表第 1 页「项目表」顺序与内容） ----------
  var ITEMS = [
    { key: 'word_recall', code: '1', title: '单词回忆', field: 'adas.word_recall', max: 10, decimal: true, unit: '分', content: '回忆常用的单词', group: 'word_recall' },
    { key: 'naming', code: '2', title: '命名', field: 'adas.naming', max: 5, decimal: false, unit: '分', content: '给提交的 12 个物体和一只手上的手指命名', group: 'naming' },
    { key: 'commands', code: '3', title: '指令', field: 'adas.commands', max: 5, decimal: false, unit: '分', content: '理解和完成 1~5 步命令', group: 'commands' },
    { key: 'construction', code: '4', title: '结构性练习', field: 'adas.construction', max: 5, decimal: false, unit: '分', content: '临摹 4 个几何图形', group: 'construction' },
    { key: 'ideational', code: '5', title: '意向性练习', field: 'adas.ideational', max: 5, decimal: false, unit: '分', content: '完成熟悉但复杂的次序活动的能力', group: 'ideational' },
    { key: 'orientation', code: '6', title: '定向', field: 'adas.orientation', max: 8, decimal: false, unit: '分', content: '时间和地点定向力的评价', group: 'orientation' },
    { key: 'word_recognition', code: '7', title: '单词辨认', field: 'adas.word_recognition', max: 12, decimal: true, unit: '分', content: '从前面已经给出的字词中辨别出新的字词', group: 'word_recognition' },
    { key: 'recall_instructions', code: '8', title: '回忆测验指令', field: 'adas.recall_instructions', max: 5, decimal: false, unit: '分', content: '记忆认知任务中的指令', group: 'recall_instructions' },
    { key: 'spoken_language', code: '9', title: '口头语言表达能力', field: 'adas.spoken_language', max: 5, decimal: false, unit: '分', content: '患者说话交流能力的评价', group: 'spoken_language' },
    { key: 'word_finding', code: '10', title: '找词困难', field: 'adas.word_finding', max: 5, decimal: false, unit: '分', content: '患者语言表达能力的评价', group: 'word_finding' },
    { key: 'comprehension', code: '11', title: '语言理解能力', field: 'adas.comprehension', max: 5, decimal: false, unit: '分', content: '患者口头语言理解的能力', group: 'comprehension' },
    { key: 'attention', code: '12', title: '注意力', field: 'adas.attention', max: 5, decimal: false, unit: '分', content: '患者测查过程中注意力', group: 'attention' }
  ];
  var ITEM_BY_KEY = {};
  ITEMS.forEach(function (it) { ITEM_BY_KEY[it.key] = it; });

  var TOTAL_FIELD = 'adas.total';
  var REFERENCE_TOTAL_FIELD = 'adas.reference_total';
  var RECALL_MEAN_FIELD = 'adas.word_recall.reference_mean';
  var RECOGNITION_MEAN_FIELD = 'adas.word_recognition.reference_mean';

  // ---------- UI 字段键：字段 ID 与 occurrence 以 # 连接 ----------
  function uiKey(fieldId, occurrenceKey) {
    return occurrenceKey && occurrenceKey !== 'default' ? fieldId + '#' + occurrenceKey : fieldId;
  }
  function parseKey(key) {
    var idx = String(key).indexOf('#');
    if (idx < 0) return { fieldId: String(key), occurrenceKey: 'default' };
    return { fieldId: String(key).slice(0, idx), occurrenceKey: String(key).slice(idx + 1) };
  }
  function recallResponseKey(trialKey, itemNo) { return uiKey('adas.word_recall.word_response', trialKey + '-item-' + itemNo); }
  function recognitionResponseKey(trialKey, itemNo) { return uiKey('adas.word_recognition.word_response', trialKey + '-item-' + itemNo); }
  function recognitionDistractorKey(trialKey, sourceNo) { return uiKey('adas.word_recognition.distractor', trialKey + '-item-' + sourceNo); }
  function recallTrialErrorKey(trialKey) { return uiKey('adas.word_recall.trial_errors', trialKey); }
  function recognitionTrialErrorKey(trialKey) { return uiKey('adas.word_recognition.trial_errors', trialKey); }

  // ---------- 患者端作答字段键（本地辅助记录，不进入统一接口；供患者端语音/填空/视频/画图作答） ----------
  function patientRecallKey(trialKey) { return 'adas.patient.recall.' + trialKey; }
  function patientNamingKey(itemKey) { return 'adas.patient.naming.' + itemKey; }
  function patientCommandKey(stepKey) { return 'adas.patient.cmd.' + stepKey; }
  function patientConstructionKey(figKey) { return 'adas.patient.construction.' + figKey; }
  var PATIENT_IDEATIONAL_KEY = 'adas.patient.ideational';
  function patientOrientationKey(qKey) { return 'adas.patient.orient.' + qKey; }

  // ---------- 字段定义（官方 20 字段按 occurrence 展开 + 原表中间记录本地辅助字段） ----------
  var UI_DEFS = [];
  function pushDef(def) {
    def.fieldId = def.fieldId || def.id;
    def.occurrenceKey = def.occurrenceKey || 'default';
    def.baseId = def.baseId || def.fieldId;
    UI_DEFS.push(def);
  }

  // 无 occurrence 的官方字段
  pushDef({ id: 'adas.word_recall', label: '1. 单词回忆得分', type: 'NUMBER', min: 0, max: 10, maxDecimals: 4, required: true, requiresAssess: true, scored: true, group: 'word_recall' });
  pushDef({ id: 'adas.word_recall.reference_mean', label: '单词回忆三轮错误对照均值', type: 'DERIVED', group: 'word_recall', derived: true });
  pushDef({ id: 'adas.naming', label: '2. 命名得分', type: 'INTEGER', min: 0, max: 5, required: true, requiresAssess: true, scored: true, group: 'naming' });
  pushDef({ id: 'adas.commands', label: '3. 指令得分', type: 'INTEGER', min: 0, max: 5, required: true, requiresAssess: true, scored: true, group: 'commands' });
  pushDef({ id: 'adas.construction', label: '4. 结构性练习得分', type: 'INTEGER', min: 0, max: 5, required: true, requiresAssess: true, scored: true, group: 'construction' });
  pushDef({ id: 'adas.ideational', label: '5. 意向性练习得分', type: 'INTEGER', min: 0, max: 5, required: true, requiresAssess: true, scored: true, group: 'ideational' });
  pushDef({ id: 'adas.orientation', label: '6. 定向得分', type: 'INTEGER', min: 0, max: 8, required: true, requiresAssess: true, scored: true, group: 'orientation' });
  pushDef({ id: 'adas.word_recognition', label: '7. 单词辨认得分', type: 'NUMBER', min: 0, max: 12, maxDecimals: 4, required: true, requiresAssess: true, scored: true, group: 'word_recognition' });
  pushDef({ id: 'adas.word_recognition.reference_mean', label: '单词辨认三轮错误对照均值', type: 'DERIVED', group: 'word_recognition', derived: true });
  ITEMS.slice(7).forEach(function (it) {
    pushDef({ id: it.field, label: it.code + '. ' + it.title + '得分', type: 'INTEGER', min: 0, max: it.max, required: true, requiresAssess: true, scored: true, group: it.group });
  });
  // 说明：adas.word_recall.word_response / adas.word_recall.trial_errors /
  // adas.word_recognition.word_response / adas.word_recognition.trial_errors 四个字段仅以 occurrence 展开项存在（见下）。
  pushDef({ id: TOTAL_FIELD, label: 'ADAS-Cog 总分', type: 'DERIVED', group: 'total', derived: true });
  pushDef({ id: REFERENCE_TOTAL_FIELD, label: 'ADAS-Cog 对照总分', type: 'DERIVED', group: 'total', derived: true });

  // 第 1 项逐词作答 occurrence（30 项）与每轮错误数（3 项）
  RECALL_TRIALS.forEach(function (trial) {
    trial.words.forEach(function (w, idx) {
      var itemNo = pad2(idx + 1);
      var occ = trial.key + '-item-' + itemNo;
      pushDef({
        id: recallResponseKey(trial.key, itemNo), fieldId: 'adas.word_recall.word_response', occurrenceKey: occ,
        label: trial.code + '·' + w.word, patientLabel: trial.code + '·' + w.word, shortLabel: w.word, type: 'CHOICE', options: ['1', '0'],
        requiresAssess: true, group: 'word_recall', trialKey: trial.key, trialIndex: trial.index, itemNo: itemNo,
        sourceNo: idx + 1, word: w.word, wordKey: w.key
      });
    });
    pushDef({
      id: recallTrialErrorKey(trial.key), fieldId: 'adas.word_recall.trial_errors', occurrenceKey: trial.key,
      label: trial.code + ' 未能回忆单词数', shortLabel: trial.short + ' 未能回忆单词数', type: 'INTEGER', min: 0, max: 10,
      requiresAssess: true, group: 'word_recall', trialKey: trial.key, trialIndex: trial.index
    });
  });

  // 第 7 项逐词作答 occurrence（目标词 36 项，官方）与干扰词（36 项，本地辅助记录，不进入统一接口）
  RECOGNITION_TRIALS.forEach(function (trial) {
    trial.items.forEach(function (item) {
      if (item.target) {
        var occ = trial.key + '-item-' + item.itemNo;
        pushDef({
          id: recognitionResponseKey(trial.key, item.itemNo), fieldId: 'adas.word_recognition.word_response', occurrenceKey: occ,
          label: trial.code + '·' + item.word + '〔目标词〕', patientLabel: trial.code + '·' + item.word,
          shortLabel: item.word, type: 'CHOICE', options: ['1', '0'],
          requiresAssess: true, group: 'word_recognition', trialKey: trial.key, trialIndex: trial.index, itemNo: item.itemNo,
          sourceNo: item.sourceNo, word: item.word, target: true
        });
      } else {
        var docc = trial.key + '-item-' + item.sourceNo;
        pushDef({
          id: recognitionDistractorKey(trial.key, item.sourceNo), fieldId: 'adas.word_recognition.distractor', occurrenceKey: docc,
          label: trial.code + '·' + item.word + '〔干扰词·仅本地记录〕', shortLabel: item.word, type: 'CHOICE', options: ['1', '0'],
          group: 'word_recognition', trialKey: trial.key, trialIndex: trial.index, sourceNo: item.sourceNo, word: item.word,
          target: false, localOnly: true
        });
      }
    });
    pushDef({
      id: recognitionTrialErrorKey(trial.key), fieldId: 'adas.word_recognition.trial_errors', occurrenceKey: trial.key,
      label: trial.code + ' 回答错误的目标单词数', shortLabel: trial.short + ' 错误目标词数', type: 'INTEGER', min: 0, max: 12,
      requiresAssess: true, group: 'word_recognition', trialKey: trial.key, trialIndex: trial.index
    });
  });

  // 第 2 项 17 项命名对/错（原表中间记录，本地辅助）
  NAMING_ITEMS.forEach(function (it) {
    pushDef({
      id: 'adas.naming.' + it.key, fieldId: 'adas.naming.' + it.key, label: '命名·' + it.word,
      type: 'CHOICE', options: ['对', '错'], group: 'naming', localOnly: true,
      itemKey: it.key, word: it.word, prompt: it.prompt
    });
  });
  // 第 3 项 5 步指令对/错（本地辅助）
  COMMAND_STEPS.forEach(function (st, i) {
    pushDef({
      id: 'adas.cmd.' + st.key, fieldId: 'adas.cmd.' + st.key, label: '指令 ' + (i + 1) + ' · ' + st.text,
      type: 'CHOICE', options: ['对', '错'], group: 'commands', localOnly: true, stepKey: st.key, stepNo: i + 1, text: st.text
    });
  });
  // 第 4 项 4 幅图正确/错误与「未作图等」5 分说明（本地辅助）
  STRUCT_FIGURES.forEach(function (fig, i) {
    pushDef({
      id: 'adas.struct.' + fig.key, fieldId: 'adas.struct.' + fig.key, label: '结构图' + fig.no + fig.name,
      type: 'CHOICE', options: ['正确', '错误'], group: 'construction', localOnly: true,
      figKey: fig.key, figNo: fig.no, name: fig.name, shape: fig.shape, rule: fig.rule, figIndex: i + 1
    });
  });
  pushDef({
    id: 'adas.struct.unable_draw', fieldId: 'adas.struct.unable_draw', label: '未作图／描图／部分图形／文字代替（记 5 分）',
    type: 'CHOICE', options: ['1', '0'], group: 'construction', localOnly: true, special: 'unable_draw'
  });
  // 第 5 项 5 步意向性练习对/错（本地辅助）
  PRAXIS_STEPS.forEach(function (st, i) {
    pushDef({
      id: 'adas.praxis.' + st.key, fieldId: 'adas.praxis.' + st.key, label: '意向性 ' + (i + 1) + ' · ' + st.text,
      type: 'CHOICE', options: ['对', '错'], group: 'ideational', localOnly: true, stepKey: st.key, stepNo: i + 1, text: st.text
    });
  });
  // 第 6 项 8 问定向对/错（本地辅助）
  ORIENT_QUESTIONS.forEach(function (q, i) {
    pushDef({
      id: 'adas.orient.' + q.key, fieldId: 'adas.orient.' + q.key, label: '定向 ' + (i + 1) + ' · ' + q.q,
      type: 'CHOICE', options: ['对', '错'], group: 'orientation', localOnly: true, qKey: q.key, qNo: i + 1, question: q.q, standard: q.std
    });
  });

  // ---------- 患者端作答本地字段（TEXT 回答 / MEDIA 视频 / DRAWING 画图；不进入统一接口 changes） ----------
  RECALL_TRIALS.forEach(function (trial) {
    pushDef({
      id: patientRecallKey(trial.key), fieldId: patientRecallKey(trial.key),
      label: trial.code + ' 回忆单词（患者作答）', patientLabel: '第 ' + trial.index + ' 试：回忆单词',
      type: 'TEXT', group: 'word_recall', localOnly: true, patientOnly: true,
      trialKey: trial.key, trialIndex: trial.index
    });
  });
  NAMING_ITEMS.forEach(function (it, i) {
    pushDef({
      id: patientNamingKey(it.key), fieldId: patientNamingKey(it.key),
      label: '命名第 ' + (i + 1) + ' 题（' + it.word + '·患者作答）', patientLabel: '命名第 ' + (i + 1) + ' 题',
      type: 'TEXT', group: 'naming', localOnly: true, patientOnly: true,
      itemKey: it.key, word: it.word, prompt: it.prompt, itemIndex: i
    });
  });
  COMMAND_STEPS.forEach(function (st, i) {
    pushDef({
      id: patientCommandKey(st.key), fieldId: patientCommandKey(st.key),
      label: '指令第 ' + (i + 1) + ' 步视频（患者提交）', patientLabel: '指令第 ' + (i + 1) + ' 步视频',
      type: 'MEDIA', group: 'commands', localOnly: true, patientOnly: true,
      stepKey: st.key, stepNo: i + 1, text: st.text
    });
  });
  STRUCT_FIGURES.forEach(function (fig, i) {
    pushDef({
      id: patientConstructionKey(fig.key), fieldId: patientConstructionKey(fig.key),
      label: '结构性练习第 ' + (i + 1) + ' 幅画图（患者作答）', patientLabel: '结构性练习第 ' + (i + 1) + ' 幅画图',
      type: 'DRAWING', group: 'construction', localOnly: true, patientOnly: true,
      figKey: fig.key, figNo: fig.no, name: fig.name, shape: fig.shape, rule: fig.rule, figIndex: i + 1
    });
  });
  pushDef({
    id: PATIENT_IDEATIONAL_KEY, fieldId: PATIENT_IDEATIONAL_KEY,
    label: '意向性练习视频（患者提交）', patientLabel: '意向性练习视频',
    type: 'MEDIA', group: 'ideational', localOnly: true, patientOnly: true
  });
  ORIENT_QUESTIONS.forEach(function (q, i) {
    pushDef({
      id: patientOrientationKey(q.key), fieldId: patientOrientationKey(q.key),
      label: '定向第 ' + (i + 1) + ' 题：' + q.q, patientLabel: '定向第 ' + (i + 1) + ' 题：' + q.q,
      type: 'TEXT', group: 'orientation', localOnly: true, patientOnly: true,
      qKey: q.key, qNo: i + 1, question: q.q, standard: q.std
    });
  });

  var DEF_BY_ID = {};
  UI_DEFS.forEach(function (d) { DEF_BY_ID[d.id] = d; });

  function fieldDef(id) { return DEF_BY_ID[id] || null; }
  function fieldType(id) { var d = DEF_BY_ID[id]; return d ? d.type : 'TEXT'; }
  function fieldLabel(id) { var d = DEF_BY_ID[id]; return d ? d.label : id; }
  function isLocalOnly(id) { var d = DEF_BY_ID[id]; return !!(d && d.localOnly); }
  function isDerived(id) { var d = DEF_BY_ID[id]; return !!(d && (d.derived || d.type === 'DERIVED')); }

  var ALL_FIELDS = UI_DEFS.map(function (d) { return d.id; });
  var LOCAL_HELPER_FIELDS = UI_DEFS.filter(function (d) { return d.localOnly; }).map(function (d) { return d.id; });

  // 按组收集字段（供页面分组与本地辅助记录使用；ADAS 配置无 allowUnable，不提供无法完成态）
  var GROUPS = {};
  UI_DEFS.forEach(function (d) {
    if (!d.group || d.derived || d.type === 'DERIVED') return;
    (GROUPS[d.group] = GROUPS[d.group] || []).push(d.id);
  });

  // 患者端必填作答字段（第 1–7 项）：单词回忆 3 试（语音/填空）、命名 17 项、指令 5 条视频、
  // 结构性练习 4 幅画图、意向性练习 1 条视频、定向 8 问、单词辨认目标词 36 项（第 7 项保留逐词「是／否」）。
  var PATIENT_REQUIRED_FIELDS = [];
  RECALL_TRIALS.forEach(function (trial) { PATIENT_REQUIRED_FIELDS.push(patientRecallKey(trial.key)); });
  NAMING_ITEMS.forEach(function (it) { PATIENT_REQUIRED_FIELDS.push(patientNamingKey(it.key)); });
  COMMAND_STEPS.forEach(function (st) { PATIENT_REQUIRED_FIELDS.push(patientCommandKey(st.key)); });
  STRUCT_FIGURES.forEach(function (fig) { PATIENT_REQUIRED_FIELDS.push(patientConstructionKey(fig.key)); });
  PATIENT_REQUIRED_FIELDS.push(PATIENT_IDEATIONAL_KEY);
  ORIENT_QUESTIONS.forEach(function (q) { PATIENT_REQUIRED_FIELDS.push(patientOrientationKey(q.key)); });
  RECOGNITION_TRIALS.forEach(function (trial) {
    trial.items.forEach(function (item) {
      if (item.target) PATIENT_REQUIRED_FIELDS.push(recognitionResponseKey(trial.key, item.itemNo));
    });
  });
  // 患者端可选记录：第 7 项干扰词（仅本地记录、不计分）
  var PATIENT_OPTIONAL_FIELDS = [];
  RECOGNITION_TRIALS.forEach(function (trial) {
    trial.items.forEach(function (item) {
      if (!item.target) PATIENT_OPTIONAL_FIELDS.push(recognitionDistractorKey(trial.key, item.sourceNo));
    });
  });
  var PATIENT_FIELDS = PATIENT_REQUIRED_FIELDS.concat(PATIENT_OPTIONAL_FIELDS);

  // 评分端：12 项人工评分字段为必填核心（其余逐词与轮次错误数为参考辅助，可留空）
  var SCORED_REQUIRED_FIELDS = ITEMS.map(function (it) { return it.field; });

  // 派生字段（只读展示，不在 changes 中提交）
  var DERIVED_FIELDS = [RECALL_MEAN_FIELD, RECOGNITION_MEAN_FIELD, TOTAL_FIELD, REFERENCE_TOTAL_FIELD];

  // ---------- 小工具 ----------
  function pad2(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  // 后端 ScaleRules.deriveAdas 使用 BigDecimal HALF_UP 保留两位；前端展示同口径。
  function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
  function format2(n) {
    if (n === null || n === undefined || n === '' || isNaN(Number(n))) return '—';
    return round2(Number(n)).toFixed(2);
  }
  // NUMBER 字段（第 1、7 项）人工分允许原始精度；界面输入最多 6 位小数（如 4/3 → 1.333333）。
  var NUMBER_MAX_DECIMALS = 6;
  // 展示分项得分：小数项按四舍五入两位，整数项原样
  function formatScore(raw) {
    if (raw === null || raw === undefined || raw === '') return '';
    var v = Number(raw);
    if (isNaN(v)) return String(raw);
    if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
    return format2(v);
  }
  function parseNumber(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s === '' || !/^\d+(\.\d+)?$/.test(s)) return null;
    return Number(s);
  }
  function parseInteger(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s === '' || !/^\d+$/.test(s)) return null;
    return Number(s);
  }
  function mean3(a, b, c) { return (a + b + c) / 3; }

  // 第 2 项错误数区间映射（原表第 2 页）
  function namingScore(errors) {
    if (errors == null || isNaN(errors)) return null;
    if (errors <= 2) return 0;
    if (errors <= 5) return 1;
    if (errors <= 8) return 2;
    if (errors <= 11) return 3;
    if (errors <= 14) return 4;
    if (errors <= 17) return 5;
    return 5;
  }
  var NAMING_MAP_TEXT = '0–2 项→0 分；3–5 项→1 分；6–8 项→2 分；9–11 项→3 分；12–14 项→4 分；15–17 项→5 分';

  function trialByKey(key) {
    for (var i = 0; i < RECALL_TRIALS.length; i++) if (RECALL_TRIALS[i].key === key) return RECALL_TRIALS[i];
    return null;
  }
  function recognitionTrialByKey(key) {
    for (var i = 0; i < RECOGNITION_TRIALS.length; i++) if (RECOGNITION_TRIALS[i].key === key) return RECOGNITION_TRIALS[i];
    return null;
  }
  function itemByKey(key) { return ITEM_BY_KEY[key] || null; }

  // 朗读文本（TTS 接口预留）
  function recallReadText(trialKey) {
    var t = trialByKey(trialKey);
    return t ? t.words.map(function (w) { return w.word; }).join('，') + '。' : '';
  }
  function recognitionReadText(trialKey) {
    var t = recognitionTrialByKey(trialKey);
    return t ? t.items.map(function (it) { return it.word; }).join('，') + '。' : '';
  }

  // ---------- 语音接口预留（与 MMSE / AVLT / MES / BNT 模板一致） ----------
  // 患者端语音转文字示例转写（后续接 faster-whisper；当前仅用于辅助填空，患者可继续修改）
  var PATIENT_DEMO_TRANSCRIPTS = {};
  PATIENT_DEMO_TRANSCRIPTS[patientRecallKey('trial-1')] = '家庭，硬币，铁路，儿童，军队，旗子，皮肤，图书馆，麦子，海洋';
  PATIENT_DEMO_TRANSCRIPTS[patientRecallKey('trial-2')] = '家庭，硬币，铁路，儿童，军队，旗子，皮肤';
  PATIENT_DEMO_TRANSCRIPTS[patientRecallKey('trial-3')] = '家庭，硬币，铁路，儿童，军队，旗子，皮肤，图书馆';
  NAMING_ITEMS.forEach(function (it) { PATIENT_DEMO_TRANSCRIPTS[patientNamingKey(it.key)] = it.word; });
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q1')] = '示例患者甲';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q2')] = '12 月';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q3')] = '30 号';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q4')] = '2026 年';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q5')] = '星期三';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q6')] = '冬季';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q7')] = '示例一院';
  PATIENT_DEMO_TRANSCRIPTS[patientOrientationKey('q8')] = '上午 10 点';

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
    // 单词回忆闪现：逐个词朗读（不 cancel 已排队的词，保持每秒 1 词的节奏）
    speakWord: function (word) {
      if (typeof window !== 'undefined' && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          var utterance = new SpeechSynthesisUtterance(String(word || ''));
          utterance.lang = 'zh-CN';
          utterance.rate = 0.85;
          window.speechSynthesis.speak(utterance);
          return true;
        } catch (e) { /* 降级为静音展示 */ }
      }
      return false;
    },
    // 语音转文字（STT）接口预留：后续接 faster-whisper；当前返回示例转写辅助填空。
    stt: function (audioBlob, fieldId, callback) {
      var text = PATIENT_DEMO_TRANSCRIPTS[fieldId] || '';
      setTimeout(function () { callback(null, text); }, 0);
    },
    demoTranscript: function (fieldId) { return PATIENT_DEMO_TRANSCRIPTS[fieldId] || ''; }
  };

  // 浏览器本地演示与三页共享用的存储键
  var KEYS = {
    patientDraft: 'adas-patient-final-record-v1',
    scoredDraft: 'adas-t005-scored-record-v1',
    shared: 'adas-t005-shared-record-v1'
  };

  window.ADAS = {
    SCALE: SCALE,
    HEADER: HEADER,
    NORM_NOTE: NORM_NOTE,
    RECALL_WORDS: RECALL_WORDS,
    RECALL_TRIALS: RECALL_TRIALS,
    RECOGNITION_TARGETS: RECOGNITION_TARGETS,
    RECOGNITION_TRIALS: RECOGNITION_TRIALS,
    NAMING_ITEMS: NAMING_ITEMS,
    NAMING_MAP_TEXT: NAMING_MAP_TEXT,
    NAMING_SVGS: NAMING_SVGS,
    FINGER_INDEX: FINGER_INDEX,
    FINGER_CLUES: FINGER_CLUES,
    namingSvg: namingSvg,
    fingerSvg: fingerSvg,
    COMMAND_STEPS: COMMAND_STEPS,
    STRUCT_FIGURES: STRUCT_FIGURES,
    STRUCT_SVGS: STRUCT_SVGS,
    PRAXIS_STEPS: PRAXIS_STEPS,
    ORIENT_QUESTIONS: ORIENT_QUESTIONS,
    RATING_ITEMS: RATING_ITEMS,
    ITEMS: ITEMS,
    TOTAL_FIELD: TOTAL_FIELD,
    REFERENCE_TOTAL_FIELD: REFERENCE_TOTAL_FIELD,
    RECALL_MEAN_FIELD: RECALL_MEAN_FIELD,
    RECOGNITION_MEAN_FIELD: RECOGNITION_MEAN_FIELD,
    UI_DEFS: UI_DEFS,
    ALL_FIELDS: ALL_FIELDS,
    LOCAL_HELPER_FIELDS: LOCAL_HELPER_FIELDS,
    GROUPS: GROUPS,
    PATIENT_FIELDS: PATIENT_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    PATIENT_OPTIONAL_FIELDS: PATIENT_OPTIONAL_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DERIVED_FIELDS: DERIVED_FIELDS,
    SPEECH: SPEECH,
    KEYS: KEYS,
    uiKey: uiKey,
    parseKey: parseKey,
    recallResponseKey: recallResponseKey,
    recognitionResponseKey: recognitionResponseKey,
    recognitionDistractorKey: recognitionDistractorKey,
    recallTrialErrorKey: recallTrialErrorKey,
    recognitionTrialErrorKey: recognitionTrialErrorKey,
    patientRecallKey: patientRecallKey,
    patientNamingKey: patientNamingKey,
    patientCommandKey: patientCommandKey,
    patientConstructionKey: patientConstructionKey,
    PATIENT_IDEATIONAL_KEY: PATIENT_IDEATIONAL_KEY,
    patientOrientationKey: patientOrientationKey,
    fieldDef: fieldDef,
    fieldType: fieldType,
    fieldLabel: fieldLabel,
    isLocalOnly: isLocalOnly,
    isDerived: isDerived,
    trialByKey: trialByKey,
    recognitionTrialByKey: recognitionTrialByKey,
    itemByKey: itemByKey,
    recallReadText: recallReadText,
    recognitionReadText: recognitionReadText,
    namingScore: namingScore,
    pad: pad2,
    escapeHtml: escapeHtml,
    clone: clone,
    round2: round2,
    format2: format2,
    NUMBER_MAX_DECIMALS: NUMBER_MAX_DECIMALS,
    formatScore: formatScore,
    parseNumber: parseNumber,
    parseInteger: parseInteger,
    mean3: mean3
  };
})();
