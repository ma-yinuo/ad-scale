/* STT（H6 形状连线测试，shape trailing test）公共数据与小工具，供患者端、评分端与复核页共用。
   指导语、提示口径与年龄分层节点取自 SRC-04 p4–5 H6；四张题图按 SRC-01 p17–20 H6 原图位置还原为 SVG 图板；
   字段 ID、类型、合法值与规则版本取自 resources/scales/stt-v1.json（STT v1 / ad-course-stt-v1，10 字段）与
   docs/week1/field-dictionary-t010.csv：
   - stt.a/b.practice/test.elapsed_seconds：INTEGER 0–86400（duration，allowUnable／requiresAssess），评定者计时；
   - stt.a/b.practice/test.observation：TEXT（allowUnable／requiresAssess），评定者原样记录；
   - stt.b.practice/test.prompt_count：INTEGER 0–999（allowUnable／requiresAssess），STT-B 提示次数（无提示 0 次与未施测分开）。
   STT 不计分；异常值指耗时大于等于年龄分层 -1.0SD 节点（仅比较相应 A／B 正式耗时，MAT-017）。 */
(function () {
  'use strict';

  var SCALE = {
    code: 'STT',
    name: '形状连线测试',
    en: 'shape trailing test',
    heading: 'H6 形状连线测试（shape trailing test, STT）',
    version: '1',
    ruleVersion: 'ad-course-stt-v1',
    publicScale: 'stt',
    recordId: 'rec-stt-01',
    source: 'SRC-01 p17–20 H6 · SRC-04 p4–5 H6',
    patientAgeLabel: '72 岁',
    patientAgeGroup: '70–79 岁'
  };

  // 年龄分层 -1.0SD 节点（SRC-04 p4–5 H6.1／H6.2，评分口径：中学及以上）。异常值是指大于等于节点。
  var NODE_GROUPS = [
    { age: '50–59 岁', a: 70, b: 180 },
    { age: '60–69 岁', a: 80, b: 200 },
    { age: '70–79 岁', a: 100, b: 240 }
  ];
  var NODE_NOTE = '年龄分层 -1.0SD 节点（SRC-04 p4–5 H6，中学及以上；异常值是指大于等于节点）：STT-A 50–59 岁 70 秒 · 60–69 岁 80 秒 · 70–79 岁 100 秒；STT-B 50–59 岁 180 秒 · 60–69 岁 200 秒 · 70–79 岁 240 秒。';

  function nodeForAge(ageLabel) {
    for (var i = 0; i < NODE_GROUPS.length; i++) if (NODE_GROUPS[i].age === ageLabel) return NODE_GROUPS[i];
    return NODE_GROUPS[NODE_GROUPS.length - 1];
  }
  function compareNode(kind, seconds, group) {
    var g = group || NODE_GROUPS[NODE_GROUPS.length - 1];
    var node = kind === 'b' ? g.b : g.a;
    var part = kind === 'b' ? 'STT-B' : 'STT-A';
    if (seconds === '' || seconds == null || isNaN(Number(seconds))) {
      return { part: part, node: node, value: null, abnormal: null, text: '未记录（节点 ' + node + ' 秒）' };
    }
    var n = Number(seconds);
    var abnormal = n >= node;
    return {
      part: part, node: node, value: n, abnormal: abnormal,
      text: abnormal ? '达到节点（≥ ' + node + ' 秒，异常）' : '未达节点（< ' + node + ' 秒）'
    };
  }

  var DURATION_MIN = 0, DURATION_MAX = 86400;
  var PROMPT_MIN = 0, PROMPT_MAX = 999;

  // 指导语原文（SRC-04 p4–5 H6.1／H6.2）
  var INSTRUCTIONS = {
    a_practice: '这里有些数字，当我说数字“开始”时，请你把他们按顺序连起来。从 1（指着 1），到 2（指着 2），再到 3（指着 3）……如此类推，直至完成为止。注意：笔尖切勿离开纸张。如果你做错了，我会指出，那么你退回来，从前一个正确的数字再开始。你所画的线必须穿过这个图形。现在请你把笔放到这里（指着起点），当我说“开始”时，你尽快把数字按顺序连起来，直到这个终点为止（指着终点）。准备好了吗？开始。（计时）',
    a_test: '这里有更多数字，跟刚才一样，请你按顺序把他们连起来。要尽快做，笔尖切勿离开纸张，所画线条亦必须穿过图形。从这里开始（指着起点），直到这里为止（指着终点）。准备好了吗？开始。（计时）',
    b_practice: '这里的数字包含在两种图形里，现在要你按照顺序把数字连起来，而两种图形要梅花间竹的排列。例如正方形 1（指向正方形 1）到圆形 2（指向圆形 2），再到正方形 3（指向正方形 3）……如此类推，直到终点。注意：形状梅花间竹的交替排列。如果你做错，我会指出，那你便要从前面那个正确的图形开始，你所画的图形必须穿过这个图形。现在你把笔放在这儿，当我说开始时，你尽快把数字按顺序连起来，直到这个终点。准备好了吗？开始。（计时）',
    b_test: '这里有更多数字，跟刚才一样，请你按照顺序把它们连起来，而图形要梅花间竹的排列。要尽快做，笔尖切勿离开纸张，所画线条亦必须穿过图形。从这里开始（指向起点）到这里结束（指向终点）。准备好了吗？开始。（计时）'
  };
  var PROMPT_NOTE = '受试者连接错误应立即指出；如果受试者手遮住答案、下一个数字找不到，可等约 10 秒后告诉受试者数字在哪里——这个指点记为提示（不作为错误分），需记录提示次数（SRC-04 p5 H6.2）。';

  // 四个阶段：STT-A 练习／正式测验 + STT-B 练习／正式测验（原表计时表 SRC-01 p18 四列）
  var PHASES = [
    {
      id: 'a_practice', key: 'a', part: 'STT-A', kind: '练习', step: 1,
      short: 'STT-A 练习题', title: 'STT-A 练习题（Trails 1 Form A）', board: 'a_practice',
      secondsField: 'stt.a.practice.elapsed_seconds', observationField: 'stt.a.practice.observation', promptField: null,
      sourceRef: '图 SRC-01 p17 H6.1 · 计时 SRC-01 p18 H6 计时表', rule: 'number', nodeKind: 'a', isTest: false
    },
    {
      id: 'a_test', key: 'a', part: 'STT-A', kind: '正式测验', step: 2,
      short: 'STT-A 测验题', title: 'STT-A 测验题（Trails 1）', board: 'a_test',
      secondsField: 'stt.a.test.elapsed_seconds', observationField: 'stt.a.test.observation', promptField: null,
      sourceRef: 'SRC-01 p18 H6.1', rule: 'number', nodeKind: 'a', isTest: true
    },
    {
      id: 'b_practice', key: 'b', part: 'STT-B', kind: '练习', step: 3,
      short: 'STT-B 练习题', title: 'STT-B 练习题（Trails 2 Form A，不计分）', board: 'b_practice',
      secondsField: 'stt.b.practice.elapsed_seconds', observationField: 'stt.b.practice.observation', promptField: 'stt.b.practice.prompt_count',
      sourceRef: 'SRC-01 p19 H6.2', rule: 'shape-alternate', nodeKind: 'b', isTest: false
    },
    {
      id: 'b_test', key: 'b', part: 'STT-B', kind: '正式测验', step: 4,
      short: 'STT-B 测验题', title: 'STT-B 测验题（Trails 2）', board: 'b_test',
      secondsField: 'stt.b.test.elapsed_seconds', observationField: 'stt.b.test.observation', promptField: 'stt.b.test.prompt_count',
      sourceRef: 'SRC-01 p20 H6.2', rule: 'shape-alternate', nodeKind: 'b', isTest: true
    }
  ];

  // 字段定义（与 resources/scales/stt-v1.json 的 10 个字段及顺序对齐；全部 requiresAssess、不计分）
  var FIELDS = [
    { id: 'stt.a.practice.elapsed_seconds', type: 'INTEGER', min: DURATION_MIN, max: DURATION_MAX, unit: '秒', role: 'seconds', phase: 'a_practice', allowUnable: true, requiresAssess: true, label: 'STT-A 练习耗时', publicCode: 'a_practice_elapsed' },
    { id: 'stt.a.practice.observation', type: 'TEXT', role: 'observation', phase: 'a_practice', allowUnable: true, requiresAssess: true, label: 'STT-A 练习施测观察' },
    { id: 'stt.a.test.elapsed_seconds', type: 'INTEGER', min: DURATION_MIN, max: DURATION_MAX, unit: '秒', role: 'seconds', phase: 'a_test', allowUnable: true, requiresAssess: true, label: 'STT-A 正式测验耗时', publicCode: 'a_test_elapsed' },
    { id: 'stt.a.test.observation', type: 'TEXT', role: 'observation', phase: 'a_test', allowUnable: true, requiresAssess: true, label: 'STT-A 正式测验施测观察' },
    { id: 'stt.b.practice.elapsed_seconds', type: 'INTEGER', min: DURATION_MIN, max: DURATION_MAX, unit: '秒', role: 'seconds', phase: 'b_practice', allowUnable: true, requiresAssess: true, label: 'STT-B 练习耗时', publicCode: 'b_practice_elapsed' },
    { id: 'stt.b.practice.prompt_count', type: 'INTEGER', min: PROMPT_MIN, max: PROMPT_MAX, unit: '次', role: 'prompt', phase: 'b_practice', allowUnable: true, requiresAssess: true, label: 'STT-B 练习提示次数' },
    { id: 'stt.b.practice.observation', type: 'TEXT', role: 'observation', phase: 'b_practice', allowUnable: true, requiresAssess: true, label: 'STT-B 练习施测观察' },
    { id: 'stt.b.test.elapsed_seconds', type: 'INTEGER', min: DURATION_MIN, max: DURATION_MAX, unit: '秒', role: 'seconds', phase: 'b_test', allowUnable: true, requiresAssess: true, label: 'STT-B 正式测验耗时', publicCode: 'b_test_elapsed' },
    { id: 'stt.b.test.prompt_count', type: 'INTEGER', min: PROMPT_MIN, max: PROMPT_MAX, unit: '次', role: 'prompt', phase: 'b_test', allowUnable: true, requiresAssess: true, label: 'STT-B 正式测验提示次数' },
    { id: 'stt.b.test.observation', type: 'TEXT', role: 'observation', phase: 'b_test', allowUnable: true, requiresAssess: true, label: 'STT-B 正式测验施测观察' }
  ];
  var ALL_FIELDS = FIELDS.map(function (f) { return f.id; });

  // T-028 显示条件控制项（resources/scales/stt-v1.json 追加的布尔字段，非源字段、无公共结果）：
  // 每阶段 administered → 该阶段耗时/提示次数/施测观察（when = true）
  PHASES.forEach(function (ph) { ph.administeredField = 'stt.' + ph.id.replace('_', '.') + '.administered'; });
  var CONTROLS = PHASES.map(function (ph) {
    return { id: ph.administeredField, type: 'BOOLEAN', label: ph.part + ' ' + ph.kind + '·是否施测', phase: ph.id, requiresAssess: true };
  });
  var CONTROL_IDS = CONTROLS.map(function (c) { return c.id; });
  var WHEN_BY_ID = {};
  var CONTROLLED_BY = {};
  PHASES.forEach(function (ph) {
    phaseFields(ph).forEach(function (fid) {
      WHEN_BY_ID[fid] = { fieldId: ph.administeredField, value: true };
      (CONTROLLED_BY[ph.administeredField] = CONTROLLED_BY[ph.administeredField] || []).push(fid);
    });
  });
  function whenOf(id) { return WHEN_BY_ID[id] || null; }
  function controlledBy(controlId) { return (CONTROLLED_BY[controlId] || []).slice(); }

  function fieldDef(id) {
    for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i].id === id) return FIELDS[i];
    for (var j = 0; j < CONTROLS.length; j++) if (CONTROLS[j].id === id) return CONTROLS[j];
    return null;
  }
  function fieldType(id) { var d = fieldDef(id); return d ? d.type : 'TEXT'; }
  function fieldLabel(id) { var d = fieldDef(id); return d ? d.label : id; }
  function fieldUnit(id) { var d = fieldDef(id); return d && d.unit ? d.unit : ''; }
  function phaseById(id) {
    for (var i = 0; i < PHASES.length; i++) if (PHASES[i].id === id) return PHASES[i];
    return null;
  }
  function phaseByField(id) {
    for (var i = 0; i < FIELDS.length; i++) if (FIELDS[i].id === id) return phaseById(FIELDS[i].phase);
    return null;
  }
  function phaseFields(phase) {
    var out = [phase.secondsField];
    if (phase.promptField) out.push(phase.promptField);
    out.push(phase.observationField);
    return out;
  }

  function blankFields() {
    var fields = {};
    ALL_FIELDS.concat(CONTROL_IDS).forEach(function (id) { fields[id] = { value: '', unable: false }; });
    return fields;
  }
  // 复核页默认提交快照（示例患者甲 72 岁 · 70–79 岁：STT-A 节点 100 秒、STT-B 节点 240 秒；B 正式 252 秒 ≥ 240 秒）
  function defaultSnapshotFields() {
    var f = blankFields();
    f['stt.a.practice.elapsed_seconds'].value = '24';
    f['stt.a.practice.observation'].value = '练习一遍通过；1→8 连线顺序正确，未提示。';
    f['stt.a.test.elapsed_seconds'].value = '92';
    f['stt.a.test.observation'].value = '在 3→4 处连线偏离图形，经指出后从 3 重新连线；全程笔尖未离开纸张。';
    f['stt.b.practice.elapsed_seconds'].value = '41';
    f['stt.b.practice.prompt_count'].value = '1';
    f['stt.b.practice.observation'].value = '5→6 处一度找不到下一个图形，约 10 秒后指点位置（提示 1 次，不计错误）。';
    f['stt.b.test.elapsed_seconds'].value = '252';
    f['stt.b.test.prompt_count'].value = '2';
    f['stt.b.test.observation'].value = '13 与 21 处各指点 1 次（提示）；图形按方形／圆形交替顺序连接正确。';
    return f;
  }

  // ---------- 四张题图（按 SRC-01 p17–20 原图位置还原为 SVG） ----------
  // 节点：id（正确序列 n1..nN；干扰图形 dN）、no（图内数字）、shape（sq 正方形／circ 圆形）、x/y（viewBox 坐标）、correct。
  // STT-A：所有数字均为目标，按数字顺序连线（忽略图形）；STT-B：correct 节点按数字 1..N 且图形交替（奇数方形、偶数圆形），
  // 其余同数字干扰图形为 dN（选中即判错）。
  function n(no, shape, x, y) { return { id: 'n' + no, no: no, shape: shape, x: x, y: y, correct: true }; }
  function d(no, shape, x, y) { return { id: 'd' + no, no: no, shape: shape, x: x, y: y, correct: false }; }

  var BOARDS = {
    a_practice: {
      key: 'a_practice', title: 'STT-A 练习题（Trails 1 Form A）', sourceRef: '按 SRC-01 p17 H6 原图位置还原',
      width: 1010, height: 620, rule: 'number', total: 8,
      summary: '数字 1–8 共 8 个图形；按数字顺序连线（不必区分图形）。',
      startMarker: { x: 196, y: 152 }, endMarker: { x: 165, y: 306 },
      nodes: [
        n(1, 'sq', 253, 146), n(2, 'circ', 889, 118), n(3, 'sq', 889, 401), n(4, 'circ', 561, 223),
        n(5, 'sq', 339, 303), n(6, 'circ', 911, 521), n(7, 'sq', 381, 521), n(8, 'circ', 165, 244)
      ]
    },
    a_test: {
      key: 'a_test', title: 'STT-A 测验题（Trails 1）', sourceRef: '按 SRC-01 p18 H6.1 原图位置还原',
      width: 1200, height: 1480, rule: 'number', total: 25,
      summary: '数字 1–25 共 25 个图形；按数字顺序连线（不必区分图形）。',
      startMarker: { x: 64, y: 142 }, endMarker: { x: 592, y: 364 },
      nodes: [
        n(1, 'sq', 145, 136), n(2, 'circ', 441, 134), n(3, 'sq', 112, 281), n(4, 'circ', 196, 579),
        n(5, 'sq', 134, 1217), n(6, 'circ', 344, 325), n(7, 'sq', 390, 790), n(8, 'circ', 253, 1064),
        n(9, 'sq', 189, 1412), n(10, 'circ', 806, 1384), n(11, 'sq', 1064, 1283), n(12, 'circ', 444, 1321),
        n(13, 'sq', 884, 1086), n(14, 'circ', 977, 748), n(15, 'sq', 1036, 1172), n(16, 'circ', 1083, 143),
        n(17, 'sq', 943, 424), n(18, 'circ', 885, 710), n(19, 'sq', 741, 528), n(20, 'circ', 817, 964),
        n(21, 'sq', 561, 1089), n(22, 'circ', 459, 297), n(23, 'sq', 913, 73), n(24, 'circ', 984, 219),
        n(25, 'sq', 656, 360)
      ]
    },
    b_practice: {
      key: 'b_practice', title: 'STT-B 练习题（Trails 2 Form A）', sourceRef: '按 SRC-01 p19 H6.2 原图位置还原',
      width: 1000, height: 560, rule: 'shape-alternate', total: 8,
      summary: '数字 1–8 共 15 个图形（含 7 个干扰图形）；按数字顺序连线且图形交替：正方形 1 → 圆形 2 → 正方形 3 → … → 圆形 8。',
      startMarker: { x: 74, y: 336 }, endMarker: { x: 838, y: 440 },
      nodes: [
        n(1, 'sq', 133, 330), n(2, 'circ', 529, 333), n(3, 'sq', 243, 185), n(4, 'circ', 667, 52),
        n(5, 'sq', 627, 235), n(6, 'circ', 832, 231), n(7, 'sq', 553, 438), n(8, 'circ', 766, 435),
        d(2, 'sq', 129, 439), d(3, 'circ', 329, 430), d(4, 'sq', 154, 57), d(5, 'circ', 357, 59),
        d(6, 'sq', 419, 199), d(7, 'circ', 820, 59), d(8, 'sq', 827, 338)
      ]
    },
    b_test: {
      key: 'b_test', title: 'STT-B 测验题（Trails 2）', sourceRef: '按 SRC-01 p20 H6.2 原图位置还原',
      width: 1245, height: 1660, minX: -45, rule: 'shape-alternate', total: 25,
      summary: '数字 1–25 共 49 个图形（含 24 个干扰图形）；按数字顺序连线且图形交替：正方形 1 → 圆形 2 → 正方形 3 → … → 正方形 25。',
      startMarker: { x: 0, y: 1117 }, endMarker: { x: 14, y: 1508 },
      nodes: [
        n(1, 'sq', 62, 1113), n(2, 'circ', 435, 1110), n(3, 'sq', 284, 594), n(4, 'circ', 270, 969),
        n(5, 'sq', 46, 729), n(6, 'circ', 151, 181), n(7, 'sq', 466, 53), n(8, 'circ', 1047, 60),
        n(9, 'sq', 1122, 833), n(10, 'circ', 946, 297), n(11, 'sq', 479, 291), n(12, 'circ', 730, 463),
        n(13, 'sq', 390, 474), n(14, 'circ', 808, 1314), n(15, 'sq', 848, 906), n(16, 'circ', 595, 565),
        n(17, 'sq', 988, 874), n(18, 'circ', 933, 1270), n(19, 'sq', 1100, 1276), n(20, 'circ', 1093, 1576),
        n(21, 'sq', 296, 1373), n(22, 'circ', 651, 1214), n(23, 'sq', 77, 1266), n(24, 'circ', 410, 1576),
        n(25, 'sq', 96, 1496),
        d(2, 'sq', 56, 874), d(3, 'circ', 401, 687), d(4, 'sq', 271, 382), d(5, 'circ', 167, 442),
        d(6, 'sq', 60, 74), d(7, 'circ', 271, 250), d(8, 'sq', 669, 213), d(9, 'circ', 929, 171),
        d(10, 'sq', 1134, 164), d(11, 'circ', 751, 132), d(12, 'sq', 868, 400), d(13, 'circ', 940, 691),
        d(14, 'sq', 879, 546), d(15, 'circ', 1052, 1080), d(16, 'sq', 750, 1025), d(17, 'circ', 652, 763),
        d(18, 'sq', 889, 1099), d(19, 'circ', 906, 1436), d(20, 'sq', 858, 1576), d(21, 'circ', 519, 1353),
        d(22, 'sq', 442, 816), d(23, 'circ', 243, 1179), d(24, 'sq', 520, 1488), d(25, 'circ', 132, 1591)
      ]
    }
  };

  var SHAPE_NAME = { sq: '正方形', circ: '圆形' };
  function shapeName(shape) { return SHAPE_NAME[shape] || shape; }

  function boardByKey(key) { return BOARDS[key] || null; }
  function findNode(boardKey, nodeId) {
    var board = BOARDS[boardKey];
    if (!board) return null;
    for (var i = 0; i < board.nodes.length; i++) if (board.nodes[i].id === nodeId) return board.nodes[i];
    return null;
  }
  // 正确连线序列（correct 节点按数字 1..N 升序）
  var PATH_CACHE = {};
  function boardPath(boardKey) {
    if (PATH_CACHE[boardKey]) return PATH_CACHE[boardKey];
    var board = BOARDS[boardKey];
    if (!board) return [];
    var arr = board.nodes.filter(function (node) { return node.correct; })
      .sort(function (a, b) { return a.no - b.no; })
      .map(function (node) { return node.id; });
    PATH_CACHE[boardKey] = arr;
    return arr;
  }

  var NODE_HALF = 35, NODE_RADIUS = 37, NODE_STROKE = 2.8;
  function personMarkup(kind, m, board) {
    if (!m) return '';
    var x = m.x, y = m.y;
    var label = kind === 'start' ? '起点' : '终点';
    var labelY = (y + 36 > board.height - 4) ? (y - 30) : (y + 36);
    return '<g class="stt-board-person is-' + kind + '" aria-hidden="true">' +
      '<circle cx="' + x + '" cy="' + (y - 16) + '" r="6"/>' +
      '<path d="M' + x + ' ' + (y - 9) + ' v16 M' + x + ' ' + (y - 4) + ' l-8 6 M' + x + ' ' + (y - 4) + ' l8 6 M' + x + ' ' + (y + 7) + ' l-6 11 M' + x + ' ' + (y + 7) + ' l6 11"/>' +
      '<text class="stt-board-label" x="' + x + '" y="' + labelY + '" text-anchor="middle">' + label + '</text>' +
      '</g>';
  }
  function boardSvg(boardKey, opts) {
    opts = opts || {};
    var board = BOARDS[boardKey];
    if (!board) return '';
    var interactive = !!opts.interactive;
    var path = opts.path || [];
    var out = [];
    out.push('<svg class="stt-board-svg' + (interactive ? ' is-interactive' : '') + '" viewBox="' + (board.minX || 0) + ' 0 ' + board.width + ' ' + board.height + '" role="img" aria-label="' +
      escapeHtml(board.title + '：' + board.nodes.length + ' 个图形，按数字顺序连线' + (board.rule === 'shape-alternate' ? '且图形交替' : '')) + '">');
    out.push('<rect class="stt-board-bg" x="' + (board.minX || 0) + '" y="0" width="' + board.width + '" height="' + board.height + '" fill="#ffffff"/>');
    out.push('<g class="stt-board-edges">');
    for (var i = 1; i < path.length; i++) {
      var a = findNode(boardKey, path[i - 1]);
      var b = findNode(boardKey, path[i]);
      if (!a || !b) continue;
      out.push('<line class="stt-board-edge" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>');
    }
    out.push('</g>');
    out.push(personMarkup('start', board.startMarker, board));
    out.push(personMarkup('end', board.endMarker, board));
    var doneMap = {};
    path.forEach(function (id) { doneMap[id] = true; });
    out.push('<g class="stt-board-nodes">');
    board.nodes.forEach(function (node) {
      var cls = 'stt-board-node ' + (node.shape === 'sq' ? 'is-sq' : 'is-circ') + (doneMap[node.id] ? ' is-done' : '');
      var attrs = ' class="' + cls + '"';
      if (interactive) {
        attrs += ' data-stt-node="' + node.id + '" data-stt-board="' + boardKey + '" role="button" tabindex="0" aria-label="' +
          shapeName(node.shape) + ' ' + node.no + '"';
      } else {
        attrs += ' aria-label="' + shapeName(node.shape) + ' ' + node.no + '"';
      }
      out.push('<g' + attrs + '>');
      if (node.shape === 'sq') {
        out.push('<rect x="' + (node.x - NODE_HALF) + '" y="' + (node.y - NODE_HALF) + '" width="' + (NODE_HALF * 2) + '" height="' + (NODE_HALF * 2) + '" rx="3" fill="#ffffff" stroke="#142139" stroke-width="' + NODE_STROKE + '"/>');
      } else {
        out.push('<circle cx="' + node.x + '" cy="' + node.y + '" r="' + NODE_RADIUS + '" fill="#ffffff" stroke="#142139" stroke-width="' + NODE_STROKE + '"/>');
      }
      out.push('<text class="stt-board-num" x="' + node.x + '" y="' + node.y + '" text-anchor="middle" dominant-baseline="central" font-size="' + (node.no >= 10 ? 26 : 28) + '" font-weight="700" fill="#142139">' + node.no + '</text>');
      out.push('</g>');
    });
    out.push('</g>');
    out.push('</svg>');
    return out.join('');
  }

  // ---------- 耗时与计时工具 ----------
  function formatSeconds(sec) {
    if (sec === '' || sec == null || isNaN(Number(sec))) return '—';
    return Number(sec) + ' 秒';
  }
  // 毫秒 → “分:秒.十分位”（患者端秒表展示）
  function formatClock(ms) {
    var tenths = Math.max(0, Math.floor((ms || 0) / 100));
    var m = Math.floor(tenths / 600);
    var s = Math.floor((tenths % 600) / 10);
    var t = tenths % 10;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + t;
  }
  function elapsedSeconds(ms) { return Math.round((ms || 0) / 1000); }
  function formatElapsed(ms) { return ((ms || 0) / 1000).toFixed(1) + ' 秒'; }

  // ---------- 语音接口预留：文字转语音（TTS）朗读指导语（后续可替换为服务端 TTS） ----------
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
    }
  };

  // 浏览器本地演示与三页共享用的存储键
  var KEYS = {
    patientDraft: 'stt-patient-final-record-v1',
    patientTrace: 'stt-t005-patient-trace-v1',
    scoredDraft: 'stt-t005-scored-record-v1',
    shared: 'stt-t005-shared-record-v1'
  };

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  window.STT = {
    SCALE: SCALE,
    NODE_GROUPS: NODE_GROUPS,
    NODE_NOTE: NODE_NOTE,
    nodeForAge: nodeForAge,
    compareNode: compareNode,
    DURATION_MIN: DURATION_MIN,
    DURATION_MAX: DURATION_MAX,
    PROMPT_MIN: PROMPT_MIN,
    PROMPT_MAX: PROMPT_MAX,
    INSTRUCTIONS: INSTRUCTIONS,
    PROMPT_NOTE: PROMPT_NOTE,
    PHASES: PHASES,
    FIELDS: FIELDS,
    ALL_FIELDS: ALL_FIELDS,
    CONTROLS: CONTROLS,
    whenOf: whenOf,
    controlledBy: controlledBy,
    BOARDS: BOARDS,
    SHAPE_NAME: SHAPE_NAME,
    shapeName: shapeName,
    boardByKey: boardByKey,
    findNode: findNode,
    boardPath: boardPath,
    boardSvg: boardSvg,
    fieldDef: fieldDef,
    fieldType: fieldType,
    fieldLabel: fieldLabel,
    fieldUnit: fieldUnit,
    phaseById: phaseById,
    phaseByField: phaseByField,
    phaseFields: phaseFields,
    blankFields: blankFields,
    defaultSnapshotFields: defaultSnapshotFields,
    formatSeconds: formatSeconds,
    formatClock: formatClock,
    elapsedSeconds: elapsedSeconds,
    formatElapsed: formatElapsed,
    SPEECH: SPEECH,
    KEYS: KEYS,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone
  };
})();
