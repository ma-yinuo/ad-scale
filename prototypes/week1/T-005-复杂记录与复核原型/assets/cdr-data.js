/* CDR（临床痴呆评定量表，Clinical Dementia Rating）公共数据与小工具，供患者端、评分端与复核页共用。
   字段 ID、类型、选项、范围与规则版本取自 resources/scales/cdr-v1.json
   （CDR v1 / ad-course-cdr-v1，35 字段：TEXT 6 / CHOICE 27 / CHOICES 1（3 个遍次） / DERIVED 1）；
   访谈提纲、六域评分表、整体评分原则与 CDR-SB 口径取自 SRC-05《5.CDR.pdf》第 1–8 页与
   docs/week1/field-dictionary-cdr-adas-notes.md（MAT-T011-01–04）。 */
(function () {
  'use strict';

  var SCALE = {
    code: 'CDR',
    name: '临床痴呆评定量表',
    en: 'Clinical Dementia Rating',
    heading: '临床痴呆评定量表（CDR）',
    version: '1',
    ruleVersion: 'ad-course-cdr-v1',
    recordId: 'rec-cdr-01',
    source: 'SRC-05 p1–8 · 5.CDR.pdf',
    maxTextLength: 1000
  };

  // 由 resources/scales/cdr-v1.json 生成的字段定义（字段顺序与原配置一致）
  var RAW_FIELDS = [
    {"id": "cdr.inf.memory_record", "label": "知情者访谈·记忆", "source": {"materialId": "SRC-05", "page": "1", "item": "（1）第9题"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.inf.orientation_record", "label": "知情者访谈·定向", "source": {"materialId": "SRC-05", "page": "2", "item": "（2）第1–8题"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.inf.judgment_record", "label": "知情者访谈·判断与解决问题", "source": {"materialId": "SRC-05", "page": "2", "item": "（3）第1–6题"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.inf.social_record", "label": "知情者访谈·社会活动", "source": {"materialId": "SRC-05", "page": "3", "item": "（4）第1–12题"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.inf.home_hobby_record", "label": "知情者访谈·家务与爱好", "source": {"materialId": "SRC-05", "page": "3", "item": "（5）第1a–5题"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.inf.selfcare_record", "label": "知情者访谈·个人生活自理", "source": {"materialId": "SRC-05", "page": "4", "item": "（6）穿衣/清洁/吃饭/括约肌"}, "type": "TEXT", "maxLength": 1000, "required": true},
    {"id": "cdr.subj.orientation_date", "label": "定向·今天是几号", "source": {"materialId": "SRC-05", "page": "5", "item": "1"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.name_address_recall", "label": "姓名地址延迟回忆正确成分", "source": {"materialId": "SRC-05", "page": "5", "item": "10 延迟回忆"}, "type": "CHOICES", "allowEmpty": true, "strictOrder": true, "options": {"1": "张丹", "2": "北京市", "3": "王府井街", "4": "42号"}, "required": true},
    {"id": "cdr.subj.orientation_week", "label": "定向·今天是星期几", "source": {"materialId": "SRC-05", "page": "5", "item": "2"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.memory_week", "label": "受试者复述一周内事件的正确程度", "source": {"materialId": "SRC-05", "page": "5", "item": "2a（一周内）"}, "type": "CHOICE", "options": {"0": "大部分正确", "0.5": "部分正确", "1": "大部分不正确"}, "required": true},
    {"id": "cdr.subj.memory_month", "label": "受试者复述一月内事件的正确程度", "source": {"materialId": "SRC-05", "page": "5", "item": "2b（一月内）"}, "type": "CHOICE", "options": {"0": "大部分正确", "0.5": "部分正确", "1": "大部分不正确"}, "required": true},
    {"id": "cdr.subj.orientation_month", "label": "定向·现在是几月份", "source": {"materialId": "SRC-05", "page": "5", "item": "3"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.name_address_repeat", "label": "姓名地址即时复述正确成分", "source": {"materialId": "SRC-05", "page": "5", "item": "3 复述"}, "type": "CHOICES", "allowEmpty": true, "strictOrder": true, "options": {"1": "张丹", "2": "北京市", "3": "王府井街", "4": "42号"}, "occurrences": ["trial-1", "trial-2", "trial-3"]},
    {"id": "cdr.subj.sim_vegetable", "label": "相似性·萝卜……菜花", "source": {"materialId": "SRC-05", "page": "6", "item": "1"}, "type": "CHOICE", "options": {"0": "蔬菜", "1": "吃的东西、生长的东西、能做饭的东西等", "2": "回答不切题"}, "required": true},
    {"id": "cdr.subj.sim_furniture", "label": "相似性·书桌……书架", "source": {"materialId": "SRC-05", "page": "6", "item": "2"}, "type": "CHOICE", "options": {"0": "家具，办公家具，都是放书用的", "1": "木头的，有腿", "2": "回答不切题"}, "required": true},
    {"id": "cdr.subj.diff_lie", "label": "区别·谎言……错误", "source": {"materialId": "SRC-05", "page": "6", "item": "3"}, "type": "CHOICE", "options": {"0": "一个故意，一个无意", "1": "一个不好，一个好", "2": "其他答案，差不多"}, "required": true},
    {"id": "cdr.subj.diff_river", "label": "区别·河流……运河", "source": {"materialId": "SRC-05", "page": "6", "item": "4"}, "type": "CHOICE", "options": {"0": "一个天然，一个人工", "2": "其它答案"}, "required": true},
    {"id": "cdr.subj.orientation_year", "label": "定向·今年是哪一年", "source": {"materialId": "SRC-05", "page": "6", "item": "4"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.calc_1yuan", "label": "计算·1 元等于多少个 5 分", "source": {"materialId": "SRC-05", "page": "6", "item": "5"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.orientation_place", "label": "定向·这个地方的名称", "source": {"materialId": "SRC-05", "page": "6", "item": "5"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.calc_6yuan", "label": "计算·6 元 7 角 5 分等于多少个 2 角 5 分", "source": {"materialId": "SRC-05", "page": "6", "item": "6"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.orientation_city", "label": "定向·我们住在哪个城市或城镇", "source": {"materialId": "SRC-05", "page": "6", "item": "6"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.calc_20minus3", "label": "计算·从 20 连续减 3", "source": {"materialId": "SRC-05", "page": "6", "item": "7"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.orientation_time", "label": "定向·现在几点", "source": {"materialId": "SRC-05", "page": "6", "item": "7"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.judge_city", "label": "判断·陌生城市如何找到单位", "source": {"materialId": "SRC-05", "page": "6", "item": "8"}, "type": "CHOICE", "options": {"0": "问路边的行人或警察，查地图，打114查询", "1": "其他不佳的答案", "2": "没有明确的反应"}, "required": true},
    {"id": "cdr.subj.orientation_person", "label": "定向·陪他／她来的人是谁", "source": {"materialId": "SRC-05", "page": "6", "item": "8"}, "type": "CHOICE", "options": {"1": "正确", "2": "不正确"}, "required": true},
    {"id": "cdr.subj.judge_insight", "label": "判断·对自身能力减退与就诊原因的理解", "source": {"materialId": "SRC-05", "page": "6", "item": "9"}, "type": "CHOICE", "options": {"1": "自知力好", "2": "有部分自知力", "3": "无自知力"}, "required": true},
    {"id": "cdr.global", "label": "CDR 整体评分", "source": {"materialId": "SRC-05", "page": "7", "item": "CDR 整体评分"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.memory", "label": "记忆（M）", "source": {"materialId": "SRC-05", "page": "8", "item": "1 记忆力"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.orientation", "label": "定向力", "source": {"materialId": "SRC-05", "page": "8", "item": "2 定向力"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.judgment", "label": "判断与解决问题的能力", "source": {"materialId": "SRC-05", "page": "8", "item": "3 判断与解决问题的能力"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.social", "label": "社会事务", "source": {"materialId": "SRC-05", "page": "8", "item": "4 社会事务"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.home_hobby", "label": "家务与业余爱好", "source": {"materialId": "SRC-05", "page": "8", "item": "5 家务与业余爱好"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.domain.selfcare", "label": "个人自理能力", "source": {"materialId": "SRC-05", "page": "8", "item": "6 个人自理能力"}, "type": "CHOICE", "options": {"0": "健康", "0.5": "可疑痴呆", "1": "轻度痴呆", "2": "中度痴呆", "3": "重度痴呆"}, "required": true, "requiresAssess": true},
    {"id": "cdr.sb", "label": "CDR-SB 各域总分", "source": {"materialId": "SRC-05", "page": "8", "item": "CDR-SB"}, "type": "DERIVED"}
  ];

  var INTRO = '分别对知情者和受试者本人进行访谈，询问以下内容以及必要的附加问题，并进行记录，根据二者提供的信息对受试者的认知功能做出评价。注意只有当能力的减退是由于认知障碍引起时才记分，其他因素（躯体或抑郁等）不影响评分。请在相应的选项画圈，如①。';

  var FIELDS = RAW_FIELDS.map(function (raw) {
    return {
      id: raw.id,
      label: raw.label,
      type: raw.type,
      required: !!raw.required,
      requiresAssess: !!raw.requiresAssess,
      maxLength: raw.maxLength != null ? raw.maxLength : null,
      allowEmpty: !!raw.allowEmpty,
      strictOrder: !!raw.strictOrder,
      occurrences: raw.occurrences ? raw.occurrences.slice() : null,
      // 选项按键值数值升序排列（JS 对象会把整数键提前，如 0/0.5/1 的 Object.keys 会先给 0、1 再给 0.5）
      options: raw.options ? Object.keys(raw.options).sort(function (a, b) { return Number(a) - Number(b); }).map(function (code) {
        return { code: code, label: raw.options[code] };
      }) : null,
      source: raw.source || null
    };
  });
  var FIELD_BY_ID = {};
  FIELDS.forEach(function (f) { FIELD_BY_ID[f.id] = f; });

  // ---------- 多轮结构：姓名地址即时复述（第 3 题）按 trial-1 / trial-2 / trial-3 独立保存 ----------
  var REPEAT_FIELD = 'cdr.subj.name_address_repeat';
  var REPEAT_TRIALS = ['trial-1', 'trial-2', 'trial-3'];
  var TRIAL_LABELS = { 'trial-1': '第 1 遍', 'trial-2': '第 2 遍', 'trial-3': '第 3 遍' };
  var NAME_ADDRESS = ['张丹', '北京市', '王府井街', '42号'];

  function instanceId(fieldId, occurrenceKey) {
    return occurrenceKey && occurrenceKey !== 'default' ? fieldId + '@' + occurrenceKey : fieldId;
  }
  function parseInstance(id) {
    var at = String(id).indexOf('@');
    if (at < 0) return { fieldId: id, occurrenceKey: 'default' };
    return { fieldId: id.slice(0, at), occurrenceKey: id.slice(at + 1) };
  }
  function fieldDef(id) { return FIELD_BY_ID[parseInstance(id).fieldId] || null; }
  function fieldType(id) { var d = fieldDef(id); return d ? d.type : 'TEXT'; }
  function fieldLabel(id) {
    var p = parseInstance(id);
    var d = FIELD_BY_ID[p.fieldId];
    var label = d ? d.label : p.fieldId;
    if (p.occurrenceKey !== 'default') label += '·' + (TRIAL_LABELS[p.occurrenceKey] || p.occurrenceKey);
    return label;
  }
  function fieldOptions(id) { var d = fieldDef(id); return d && d.options ? d.options : []; }
  function fieldRequired(id) { var d = fieldDef(id); return !!(d && d.required); }
  function fieldRequiresAssess(id) { var d = fieldDef(id); return !!(d && d.requiresAssess); }
  function optionLabel(fieldId, code) {
    var opts = fieldOptions(fieldId);
    for (var i = 0; i < opts.length; i++) if (opts[i].code === String(code)) return opts[i].label;
    return '';
  }

  // ---------- 知情者访谈（原表第 1–4 页；患者端「知情者（家属／照护者）」部分逐题作答，
  // 按 6 个 TEXT 字段（≤1000 字）由 composeInformantRecord 自动汇总，可人工修改） ----------
  var INFORMANT_SECTIONS = [
    {
      fieldId: 'cdr.inf.memory_record', key: 'memory_record', no: '（1）', title: '知情者访谈·记忆', navLabel: '知情者·记忆', range: '第 1–15 题',
      instruction: '询问知情者有关受试者记忆的问题（第 1–15 题）。逐题选择知情者回答；下方「知情者访谈记录」会按所选答案自动汇总（≤1000 字），可继续修改。本段只记录访谈内容，不逐题计分，供功能域 1「记忆」评分参考。',
      placeholder: '知情者访谈·记忆记录（自动汇总，可修改）；无内容填「无」。',
      prompts: [
        { key: '1', no: '1', text: '他／她有记忆或思维的问题吗?', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '1a', no: '1a', text: '假如是，这个问题是经常的吗（而不是偶尔出现）?', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '2', no: '2', text: '他／她能回忆起最近发生的事情吗？', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少']] },
        { key: '3', no: '3', text: '他／她能记住短的购物清单吗?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少']] },
        { key: '4', no: '4', text: '在过去的一年中他／她记忆力有减退吗?', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '5', no: '5', text: '他／她的记忆状况是否几年前就严重到妨碍他／她的日常活动能力（或退休前的活动）了？（别人的看法）', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '6', no: '6', text: '他／她会完全忘记几周内的大事吗（如：来访、出行、聚会、婚礼等）?', type: 'choice', choices: [['1', '很少'], ['2', '有时'], ['3', '通常']] },
        { key: '7', no: '7', text: '他／她经常忘记重要事情的确切细节吗?', type: 'choice', choices: [['1', '很少'], ['2', '有时'], ['3', '通常']] },
        { key: '8', no: '8', text: '他／她经常完全忘记很早以前的重要事情吗（如：生日、结婚日期、就业单位）?', type: 'choice', choices: [['1', '很少'], ['2', '有时'], ['3', '通常']] },
        { key: '9', no: '9', text: '告诉我最近生活中他／她应该记得的一些事情，请详细描述事件发生的地点，开始、持续和结束时间，参加者以及他们（包括受试者）是如何到达现场的。请具体记录：一周以内的事件；一月以内的事件。', type: 'text', placeholder: '一周以内的事件：…\n一月以内的事件：…' },
        { key: '10', no: '10', text: '他／她是什么时候出生的?', type: 'text', placeholder: '年　月　日' },
        { key: '11', no: '11', text: '他／她在什么地方出生的?', type: 'text', placeholder: '省　市（县）' },
        { key: '12', no: '12', text: '他／她最后就读的学校是：名称／地点／年级', type: 'text', placeholder: '名称／地点／年级' },
        { key: '13', no: '13', text: '他／她主要的工作是什么？假如没有，配偶的主要工作是什么?', type: 'text', placeholder: '记录主要工作' },
        { key: '14', no: '14', text: '他／她最后的主要工作是什么？假如没有，配偶最后的主要工作是什么?', type: 'text', placeholder: '记录最后的主要工作' },
        { key: '15', no: '15', text: '他／她（或配偶）何时退休的？为什么?', type: 'text', placeholder: '记录退休时间与原因' }
      ]
    },
    {
      fieldId: 'cdr.inf.orientation_record', key: 'orientation_record', no: '（2）', title: '知情者访谈·定向', navLabel: '知情者·定向', range: '第 1–8 题',
      instruction: '询问知情者有关受试者定向的问题：“他／她是否经常准确知道：”逐题选择；“9.不详”按原选项选择。',
      placeholder: '知情者访谈·定向记录（自动汇总，可修改）；无内容填「无」。',
      prompts: [
        { key: '1', no: '1', text: '当月的日期?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '2', no: '2', text: '月份?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '3', no: '3', text: '年份?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '4', no: '4', text: '星期几?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '5', no: '5', text: '他／她判断时间关系有困难吗（如发生在过去互相关联的事情）？', type: 'choice', choices: [['1', '很少'], ['2', '有时'], ['3', '通常'], ['9', '不详']] },
        { key: '6', no: '6', text: '在熟悉的街区，他／她是否能找到自己想去的地方?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '7', no: '7', text: '在居住区以外的地方，他／她是否能从一个地方到另一个地方？', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '8', no: '8', text: '在室内，他／她是否能找到自己想去的地方?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] }
      ]
    },
    {
      fieldId: 'cdr.inf.judgment_record', key: 'judgment_record', no: '（3）', title: '知情者访谈·判断与解决问题', navLabel: '知情者·判断', range: '第 1–6 题',
      instruction: '询问知情者有关受试者判断和解决问题的能力（第 1–6 题）。第 4 题选“9.由于其它原因不如以前好”时请在具体原因中写明。',
      placeholder: '知情者访谈·判断与解决问题记录（自动汇总，可修改）；无内容填「无」。',
      prompts: [
        { key: '1', no: '1', text: '总的来说，假如您现在必须评定他／她解决问题的能力，请你考虑以下答案哪一种最适合', type: 'choice', choices: [['1', '和以前一样好'], ['2', '不如以前好'], ['3', '一般'], ['4', '差'], ['5', '根本没有能力']] },
        { key: '2', no: '2', text: '评定他／她处理少量钱财的能力（比如换零钱、找零钱）', type: 'choice', choices: [['1', '没有丧失'], ['2', '有些丧失'], ['3', '严重丧失']] },
        { key: '3', no: '3', text: '评定他／她处理复杂财务或生意交易的能力（比如收支平衡、付费）', type: 'choice', choices: [['1', '没有丧失'], ['2', '有些丧失'], ['3', '严重丧失']] },
        { key: '4', no: '4', text: '他／她是否能处理家庭中发生的紧急情况（如水管渗漏、着火）', type: 'choice', choices: [['1', '和以前一样好'], ['2', '因为思维障碍不如以前好'], ['3', '严重丧失'], ['9', '由于其它原因不如以前好']], extra: { label: '具体原因', placeholder: '选 9 时填写具体原因（选填）' } },
        { key: '5', no: '5', text: '他／她能理解所处境况或别人对某一问题的解释吗?', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] },
        { key: '6', no: '6', text: '在社交场合或与他人交往时，他／她的行为适当吗?（和他／她平常的风格一样吗?）*这个题目是评定行为，不是外表。', type: 'choice', choices: [['1', '通常'], ['2', '有时'], ['3', '很少'], ['9', '不详']] }
      ]
    },
    {
      fieldId: 'cdr.inf.social_record', key: 'social_record', no: '（4）', title: '知情者访谈·社会活动', navLabel: '知情者·社会活动', range: '第 1–12 题',
      instruction: '询问知情者有关受试者社会活动的问题（第 1–12 题）。第 1 题按原表跳转：仍在工作→跳至第 3 题；不工作→答第 2 题；不适用→跳至第 4 题。',
      placeholder: '知情者访谈·社会活动记录（自动汇总，可修改）；无内容填「无」。',
      prompts: [
        { key: '1', no: '1', text: '他／她仍在工作吗?', type: 'choice', choices: [['1', '是（跳至问题3）'], ['2', '否（接着回答问题2）'], ['9', '不适用（跳至问题4）']] },
        { key: '2', no: '2', text: '记忆或思维障碍是他／她决定退休的原因吗?', type: 'choice', choices: [['1', '否'], ['2', '是'], ['9', '不详']] },
        { key: '3', no: '3', text: '因为记忆或思维障碍，他／她在工作中有明显的困难吗？', type: 'choice', choices: [['1', '无或很少'], ['2', '有时'], ['3', '通常'], ['9', '不详']] },
        { key: '4', no: '4', text: '他／她过去骑自行车吗?', type: 'choice', choices: [['1', '是'], ['2', '否']] },
        { key: '5', no: '5', text: '他／她现在骑自行车吗?', type: 'choice', choices: [['1', '是'], ['2', '否']] },
        { key: '6', no: '6', text: '如果否，是否是因为记忆力或思维问题?', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '7', no: '7', text: '假如他／她仍坚持骑自行车，是否会因为思维能力不佳而出现问题或危险？', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '8', no: '8', text: '他／她能独立购买需要的东西吗？', type: 'choice', choices: [['1', '总是'], ['2', '有时（购买有限数量的物品，重复购买或忘记所需要的物品）'], ['3', '很少或从来不（每次购物均需别人陪同）'], ['9', '不详']] },
        { key: '9', no: '9', text: '他／她在家庭以外能独立地进行活动吗?', type: 'choice', choices: [['1', '总是（有意义的参加活动，如发表意见、选举）'], ['2', '有时（有限地或进行常规的活动，比如看上去能开会、能去理发）'], ['3', '很少或从来不（没有帮助一般不能进行活动）'], ['9', '不详']] },
        { key: '10', no: '10', text: '他／她是否经常被带去参加家庭以外的社会活动?', type: 'choice', choices: [['1', '是'], ['2', '否']], extra: { label: '假如否，为什么', placeholder: '选否时记录原因（选填）' } },
        { key: '11', no: '11', text: '不经意的观察会觉得他／她的行为异常吗？', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: '12', no: '12', text: '他／她能很好地参加社交活动吗?', type: 'choice', choices: [['1', '否'], ['2', '是']] },
        { key: 'info', no: '*', text: '以上是否能够得到足够的信息来评定受试者的社会活动缺损程度？（探亲访友、政治活动、行业组织等）', type: 'choice', choices: [['1', '是'], ['2', '否（进一步探讨以下问题）']], extra: { label: '注释', placeholder: '如信息不足，补充探亲访友、政治活动、行业组织等（选填）' } }
      ]
    },
    {
      fieldId: 'cdr.inf.home_hobby_record', key: 'home_hobby_record', no: '（5）', title: '知情者访谈·家务与爱好', navLabel: '知情者·家务爱好', range: '第 1a–5 题',
      instruction: '询问知情者有关受试者家务与爱好的问题（第 1a–5 题）。第 5 题由检查者根据以上信息判断，不需要直接询问知情者。第 4 题“没有丧失 0／部分丧失 0.5／严重丧失 1”原始编码为 1/2/3，与分数 0/0.5/1 不同。',
      placeholder: '知情者访谈·家务与爱好记录（自动汇总，可修改）；无内容填「无」。',
      note: '进一步探讨（如信息不足）：家务如做饭、洗衣、打扫卫生、购买食品杂货、倒垃圾、整理院子、家庭用具简单维护和基本维修；爱好如缝纫、绘画、手工艺、读书、娱乐、摄影、园艺、看电影或音乐会、作木活、参与体育运动。',
      prompts: [
        { key: '1a', no: '1a', text: '他／她做家务的能力出现了什么变化?', type: 'text', placeholder: '记录变化' },
        { key: '1b', no: '1b', text: '他／她还能把哪些事情做好?', type: 'text', placeholder: '记录仍能做好的事' },
        { key: '2a', no: '2a', text: '他／她从事业余爱好的能力有什么改变?', type: 'text', placeholder: '记录改变' },
        { key: '2b', no: '2b', text: '他／她还能把哪些爱好的事情做好?', type: 'text', placeholder: '记录仍能做好的爱好' },
        { key: '3', no: '3', text: '有哪些家务和爱好他／她再也无法做好了？', type: 'text', placeholder: '记录无法做好的家务和爱好' },
        { key: '4', no: '4', text: '患者做家务的能力（请选择并描述）', type: 'choice', choices: [['1', '没有丧失 0'], ['2', '部分丧失 0.5'], ['3', '严重丧失 1']], extra: { label: '请描述', placeholder: '请描述（选填）' } },
        { key: '5', no: '5', text: '他／她做家务的能力以下哪个答案最合适（检查者根据以上信息判断，不需要直接询问知情者）', type: 'choice', choices: [['1', '在日常活动中功能正常'], ['2', '能进行日常活动，但达不到既往水平'], ['3', '能独立完成某些活动（操作家庭用具，如吸尘器，做简单的饭）'], ['4', '仅能从事有限的活动（在一些指导下，洗盘子尚干净、能摆碗筷）'], ['5', '缺乏有意义的功能（只有简单的活动，如在严密的指导下可铺床）']] },
        { key: 'info', no: '*', text: '以上是否能够得到足够的信息来评定受试者的家务与爱好损害的程度?', type: 'choice', choices: [['1', '是'], ['2', '否（进一步探讨以下问题）']] }
      ]
    },
    {
      fieldId: 'cdr.inf.selfcare_record', key: 'selfcare_record', no: '（6）', title: '知情者访谈·个人生活自理', navLabel: '知情者·个人自理', range: '4 项 × 0–3',
      instruction: '询问知情者有关受试者个人生活自理能力的问题。请您评估他／她在以下各方面心智能力如何（假如受试者的自理能力比以前退步，即使达不到 1 的程度，也应考虑“1 分”）。逐项选择 0–3，下方记录会自动汇总；域 6 得分取值规则待确认（记录 4 项原始分，域分由评定者判定并加注依据）。',
      placeholder: '知情者访谈·个人生活自理记录（自动汇总，可修改）。',
      prompts: [],
      selfcareTable: {
        headers: ['项目', '0', '1', '2', '3'],
        rows: [
          ['穿衣', '独立完成', '有时系错扣子等', '顺序错误，常忘记某一件', '不能穿衣'],
          ['清洁与修饰', '无需帮助', '需要敦促', '有时需要帮助', '总是或几乎总是需要帮助'],
          ['吃饭', '干净，餐具适当', '零乱，只用汤勺', '只能吃简单的固体食物', '完全依赖他人喂食'],
          ['括约肌控制', '控制正常', '有时尿床', '经常尿床', '大小便失禁']
        ]
      }
    }
  ];

  // ---------- 受试者访谈（21 字段，第 4–6 页；按 3 个功能分组） ----------
  var SUBJECT_SECTIONS = [
    {
      key: 'memory', no: '一', navLabel: '记忆（受试者）', title: '受试者访谈·记忆',
      instruction: '询问受试者的记忆问题：第 2 题请受试者复述知情者刚才提到的最近经历；第 3 题请受试者跟读姓名和地址（最多三遍，每遍记录实际复述内容）；第 10 题请受试者回忆刚才记住的名称和地址。本部分只记录受试者原始回答，是否正确由医生在评分端判定。',
      items: [
        {
          type: 'choice', id: 'cdr.subj.memory_week', no: '2a', prompt: '一周以内的事件：受试者复述的正确程度',
          instruction: '刚才你的（配偶、子女等）告诉我一些你最近经历的事。你能告诉我有关这些事情的一些情况吗？敦促他／她描述事件的细节，如地点，发生、持续和结束时间，参加者以及他们（包括受试者）如何到达现场。',
          hint: '本页只记录受试者原话回答；正确程度（0 大部分正确／0.5 部分正确／1 大部分不正确）由医生在评分端判定。'
        },
        {
          type: 'choice', id: 'cdr.subj.memory_month', no: '2b', prompt: '一月以内的事件：受试者复述的正确程度',
          hint: '本页只记录受试者原话回答；正确程度（0 大部分正确／0.5 部分正确／1 大部分不正确）由医生在评分端判定。'
        },
        {
          type: 'repeat', id: 'cdr.subj.name_address_repeat', no: '3', prompt: '姓名地址即时复述正确成分（最多三遍）',
          instruction: '我现在说一个姓名和地址，请您记住。现在请跟我重复这个姓名和地址（重复到受试者能够正确重复但最多三遍，圈出每一遍重复正确的成份）。',
          hint: '姓名地址固定为「张丹　北京市　王府井街　42号」。本页记录每一遍受试者实际复述的内容（未施测的遍次留空）；每遍正确成分（1 张丹／2 北京市／3 王府井街／4 42号，升序保存；零项正确记为空数组 []）由医生在评分端判定。'
        },
        {
          type: 'recall', id: 'cdr.subj.name_address_recall', no: '10', prompt: '姓名地址延迟回忆正确成分',
          instruction: '请重复我刚才让您记住的名称和地址（圈出每一个重复正确的成份）。',
          hint: '本页记录受试者回忆出的姓名和地址；正确成分由医生在评分端判定（零项正确记 ANSWERED []，与未施测 UNANSWERED 区分）。'
        }
      ]
    },
    {
      key: 'orientation', no: '二', navLabel: '定向（受试者）', title: '受试者访谈·定向',
      instruction: '询问受试者的定向问题（详细记录受试者的答案）：逐题记录受试者实际回答，是否正确由医生在评分端判定。',
      items: [
        { type: 'choice', id: 'cdr.subj.orientation_date', no: '1', prompt: '今天是几号?' },
        { type: 'choice', id: 'cdr.subj.orientation_week', no: '2', prompt: '今天是星期几?' },
        { type: 'choice', id: 'cdr.subj.orientation_month', no: '3', prompt: '现在是几月份?' },
        { type: 'choice', id: 'cdr.subj.orientation_year', no: '4', prompt: '今年是哪一年?' },
        { type: 'choice', id: 'cdr.subj.orientation_place', no: '5', prompt: '这个地方的名称是什么?' },
        { type: 'choice', id: 'cdr.subj.orientation_city', no: '6', prompt: '我们住在哪个城市或城镇?' },
        { type: 'choice', id: 'cdr.subj.orientation_time', no: '7', prompt: '现在几点了?' },
        { type: 'choice', id: 'cdr.subj.orientation_person', no: '8', prompt: '受试者知道陪他／她来的人是谁吗?' }
      ]
    },
    {
      key: 'judgment', no: '三', navLabel: '判断与解决问题（受试者）', title: '受试者访谈·判断和解决问题',
      instruction: '主试提问并如实记录受试者原话回答；假如受试者对该问题的最初反应不是“0”分，需要进一步询问以确定其对该题的最佳理解；最接近的答案（编码）由医生在评分端判定。',
      items: [
        { type: 'choice', id: 'cdr.subj.sim_vegetable', no: '1', prompt: '相似性：萝卜……菜花', example: '例子：“铅笔和钢笔有什么相似之处?”（书写工具）　这些东西有什么相似之处?', hint: '受试者原话回答由本页记录；评分端按编码 0/1/2 判定（0 蔬菜／1 吃的东西、生长的东西、能做饭的东西等／2 回答不切题、不一样、买来的）。' },
        { type: 'choice', id: 'cdr.subj.sim_furniture', no: '2', prompt: '相似性：书桌……书架', hint: '受试者原话回答由本页记录；评分端按编码 0/1/2 判定（0 家具，办公家具，都是放书用的／1 木头的，有腿／2 回答不切题、不一样）。' },
        { type: 'choice', id: 'cdr.subj.diff_lie', no: '3', prompt: '区别：谎言……错误', example: '例子：“糖和醋有什么区别?”（一个甜，一个酸）　这些东西有什么不同之处?', hint: '受试者原话回答由本页记录；评分端按编码 0/1/2 判定（0 一个故意，一个无意／1 一个不好，一个好；或只解释一个／2 其他答案，差不多）。' },
        { type: 'choice', id: 'cdr.subj.diff_river', no: '4', prompt: '区别：河流……运河', hint: '评分端按原表只有 0 与 2 两档判定（0 一个天然，一个人工／2 其它答案），无 1 分档（MAT-T011-04 疑点 2：保留原样，不补造选项 1）。' },
        { type: 'choice', id: 'cdr.subj.calc_1yuan', no: '5', prompt: '计算：1 元等于多少个 5 分?' },
        { type: 'choice', id: 'cdr.subj.calc_6yuan', no: '6', prompt: '计算：六元七角五分等于多少个二角五分?' },
        { type: 'choice', id: 'cdr.subj.calc_20minus3', no: '7', prompt: '计算：从 20 减去 3，再从每一个得数连续减 3，一直减下去' },
        { type: 'choice', id: 'cdr.subj.judge_city', no: '8', prompt: '判断：当你到达一个陌生的城市，你如何找到你想到达的一个单位?', hint: '受试者原话回答由本页记录；评分端按编码 0/1/2 判定（0 问路边的行人或警察，查地图，打 114 查询／1 其他不佳的答案／2 没有明确的反应）。' },
        { type: 'choice', id: 'cdr.subj.judge_insight', no: '9', prompt: '判断：受试者对自身生活能力减退和处境以及对他／她为什么到这儿来做检查的理解程度', hint: '受试者原话回答由本页记录；评分端按编码 1/2/3 判定（1 自知力好／2 有部分自知力／3 无自知力），与相似性题 0/1/2 编码不同（MAT-T011-04）。' }
      ]
    }
  ];

  // 受试者访谈的全部字段实例（含第 3 题 3 个遍次，共 23 个实例；原字段 21 个）
  var SUBJECT_INSTANCES = [];
  function collectSubjectInstances() {
    SUBJECT_SECTIONS.forEach(function (sec) {
      sec.items.forEach(function (item) {
        if (item.type === 'repeat') REPEAT_TRIALS.forEach(function (t) { SUBJECT_INSTANCES.push(instanceId(item.id, t)); });
        else SUBJECT_INSTANCES.push(item.id);
      });
    });
  }
  collectSubjectInstances();

  var INFORMANT_FIELDS = INFORMANT_SECTIONS.map(function (s) { return s.fieldId; });
  var SUBJECT_REQUIRED_FIELDS = SUBJECT_INSTANCES.filter(function (id) { return fieldRequired(id); });
  // 患者端经统一接口写入的字段：知情者访谈 6 段 TEXT（受试者问题在患者端只记录原始回答，是否正确的判定字段由评分端写入）
  var PATIENT_FIELDS = INFORMANT_FIELDS.slice();
  // 患者端本地进度/必填：知情者 6 段记录 + 受试者 20 项必填的原始回答（共 26 项）
  var PATIENT_REQUIRED_FIELDS = INFORMANT_FIELDS.concat(SUBJECT_REQUIRED_FIELDS);

  // ---------- 六域评分（第 8 页记分表） ----------
  var DOMAIN_LEVEL_LABELS = { '0': '健康', '0.5': '可疑痴呆', '1': '轻度痴呆', '2': '中度痴呆', '3': '重度痴呆' };
  var DOMAIN_SHORT_LABELS = { '0': '健康', '0.5': '可疑', '1': '轻度', '2': '中度', '3': '重度' };
  var DOMAIN_CODES = ['0', '0.5', '1', '2', '3'];

  var DOMAINS = [
    {
      key: 'memory', no: '1', fieldId: 'cdr.domain.memory', label: '记忆（M）', shortLabel: '记忆',
      desc: [
        '无记忆缺损或只有轻微的、偶尔的健忘',
        '经常性的轻微健忘；对事情能部分回忆；“良性健忘”',
        '中度记忆缺损，对近事遗忘突出，记忆缺损妨碍日常活动',
        '严重记忆缺损；能记住过去非常熟悉的事情，新发生的事件很快遗忘',
        '严重记忆丧失；仅存片段的记忆'
      ],
      hint: '主要项目（M）：其他 5 项为次要项目，整体评分以记忆分为主要依据。'
    },
    {
      key: 'orientation', no: '2', fieldId: 'cdr.domain.orientation', label: '定向力', shortLabel: '定向力',
      desc: [
        '能完全正确定向',
        '对时间关联性有轻微的困难，其余能完全正确定向',
        '对时间关联性有中度困难；检查时对地点仍有定向能力；但在某些场合可能有地理定向能力障碍',
        '对时间关联性有严重困难；通常对时间不能定向，常有地点失定向',
        '仅对病人自己有定向力'
      ]
    },
    {
      key: 'judgment', no: '3', fieldId: 'cdr.domain.judgment', label: '判断与解决问题的能力', shortLabel: '判断与解决问题',
      desc: [
        '能很好地解决日常问题，处理事务和财务，判断力良好',
        '在解决问题、辨别事物间的异同点方面有轻微缺损',
        '在解决问题、辨别事物间的异同点方面有中度困难；通常还能维持社交事务判断力',
        '在解决问题、辨别事物间的异同点方面有严重损害；社会判断力通常受损',
        '不能做判断，或不能解决问题'
      ]
    },
    {
      key: 'social', no: '4', fieldId: 'cdr.domain.social', label: '社会事务', shortLabel: '社会事务',
      desc: [
        '和平常一样能独立处理工作、购物、义务劳动及社会群体活动',
        '在这些活动方面仅有轻微损害',
        '已不能独立进行这些活动；可以从事其中部分活动，不经意的观察似乎正常',
        '不能独立进行室外活动；但可被带到家庭以外的场所参加活动',
        '不能独立进行室外活动；病重得不能被带到家庭以外的场所参加活动'
      ]
    },
    {
      key: 'home_hobby', no: '5', fieldId: 'cdr.domain.home_hobby', label: '家务与业余爱好', shortLabel: '家务与爱好',
      desc: [
        '家庭生活、业余爱好和需用智力的兴趣均很好保持。',
        '家庭生活、业余爱好和需用智力的兴趣有轻微损害',
        '家庭活动有肯定的轻度障碍，放弃难度大的家务，放弃复杂的爱好和兴趣',
        '仅能做简单的家务，兴趣明显受限，而且维持的差',
        '丧失有意义的家庭活动'
      ]
    },
    {
      key: 'selfcare', no: '6', fieldId: 'cdr.domain.selfcare', label: '个人自理能力', shortLabel: '个人自理',
      desc: [
        '完全自理',
        '完全自理',
        '须旁人督促或提醒',
        '穿衣、个人卫生及个人事务料理都需要帮助',
        '个人自理方面依赖别人给予很大帮助；经常大小便失禁'
      ],
      hint: '个人生活自理 4 项原始分（穿衣/清洁/修饰/吃饭/括约肌控制）为 0–3 整数，域分由评定者综合判断，不是求和。'
    }
  ];
  var DOMAIN_FIELDS = DOMAINS.map(function (d) { return d.fieldId; });
  var GLOBAL_FIELD = 'cdr.global';
  var SB_FIELD = 'cdr.sb';

  // 各功能域在提交快照中的原始记录（复核端点击域分时展示）
  var DOMAIN_EVIDENCE = {
    memory: { inf: ['cdr.inf.memory_record'], subj: ['cdr.subj.memory_week', 'cdr.subj.memory_month', 'cdr.subj.name_address_repeat@trial-1', 'cdr.subj.name_address_repeat@trial-2', 'cdr.subj.name_address_repeat@trial-3', 'cdr.subj.name_address_recall'] },
    orientation: { inf: ['cdr.inf.orientation_record'], subj: ['cdr.subj.orientation_date', 'cdr.subj.orientation_week', 'cdr.subj.orientation_month', 'cdr.subj.orientation_year', 'cdr.subj.orientation_place', 'cdr.subj.orientation_city', 'cdr.subj.orientation_time', 'cdr.subj.orientation_person'] },
    judgment: { inf: ['cdr.inf.judgment_record'], subj: ['cdr.subj.sim_vegetable', 'cdr.subj.sim_furniture', 'cdr.subj.diff_lie', 'cdr.subj.diff_river', 'cdr.subj.calc_1yuan', 'cdr.subj.calc_6yuan', 'cdr.subj.calc_20minus3', 'cdr.subj.judge_city', 'cdr.subj.judge_insight'] },
    social: { inf: ['cdr.inf.social_record'], subj: [] },
    home_hobby: { inf: ['cdr.inf.home_hobby_record'], subj: [] },
    selfcare: { inf: ['cdr.inf.selfcare_record'], subj: [] }
  };

  // ---------- 整体评分（global CDR）与 CDR-SB（第 7 页） ----------
  var GLOBAL_RULES_INTRO = '利用获得的所有信息，做出最恰当的判断。对 6 个功能域分别进行评定，在相应位置填写分数，注意只有当能力的减退是由认知障碍引起时才记分。如果功能障碍的严重程度介于两级之间，原则上按严重的一级进行评定。最后，综合 6 个功能域的得分，根据以下原则总结出 CDR 整体评分（global CDR）：';
  var GLOBAL_RULES = [
    '1. 记忆（M）为主要项目，其他 5 项为次要项目；',
    '2. 当 M=0.5，CDR≠0，只能=0.5 或 1；',
    '3. CDR=M（记忆分）：',
    '　1）当至少 3 个次要项目与记忆分数相同时；',
    '　2）当只有 1 个或 2 个次要项目分数=M，不多于 2 个次要项目分数在 M 的任一侧时；',
    '　3）当 3 个次要项目分数在记忆分的一侧，另 2 个次要项目分数在记忆分的另一侧时；',
    '　4）至少 3 个次要项目均为 0 时，如 M=0.5，则 CDR=0.5；',
    '　5）只有 1 个次要项目≥0.5 时，如 M=0，则 CDR=0。',
    '4. CDR≠M（记忆分）：',
    '　1）当 3 个或多个次要项目分数大于或小于 M 时，CDR=大多数次要项目分数；',
    '　2）当 M=0.5，至少 3 个次要项目分≥1 时，CDR=1；',
    '　3）当 M=0，2 个或多个次要项目≥0.5 时，CDR=0.5；',
    '　4）当 M≥1 时，CDR≠0，此时如果其他大多数次要项目=0，CDR=0.5。',
    '5. 就近联合原则：当不符合以上原则时，CDR = M 最接近的次要项目的分数（例：M 和一个次要项目的分数=3，2 个次要项目的分数=2，2 个次要项目的分数=1，CDR=2）。'
  ];
  var GLOBAL_NOTE = '整体评分保留评定者人工判定（MAT-T011-02）：系统不提供“取六域众数”或“六域平均”的自动算法；CDR-SB 为六域得分算术和（0–18，步长 0.5），与整体评分互不换算。';
  var SUPPLEMENT_NOTE = 'CDR 补充部分：根据受试情况予以评定，不计入总分（原表第 7 页末），本原型不建字段。';
  var NORM_NOTE = '分级：0 健康／0.5 可疑痴呆／1 轻度痴呆／2 中度痴呆／3 重度痴呆；CDR-SB 为六域得分算术和（0–18，步长 0.5）。';

  // 全部可写字段实例（6 段知情者记录 + 受试者 23 个实例 + 六域 6 项 + 整体评分 1 项 = 36 个实例）
  var ALL_INSTANCES = INFORMANT_FIELDS.concat(SUBJECT_INSTANCES, DOMAIN_FIELDS, [GLOBAL_FIELD]);

  // 评分端本地演示提交前的必填项：知情者 6 项 + 受试者 20 项必填 + 六域 6 项 + 整体 1 项 = 33 项
  // （第 3 题 name_address_repeat 三个遍次为“已施测遍次须记录”，非必填；cdr.sb 为派生分，不写入）
  var SCORED_REQUIRED_FIELDS = INFORMANT_FIELDS.concat(SUBJECT_REQUIRED_FIELDS, DOMAIN_FIELDS, [GLOBAL_FIELD]);

  // ---------- 派生：CDR-SB（六域得分之和；服务端由 ScaleRules.deriveCdr 生成） ----------
  function scoreCountText(n) {
    var rounded = Math.round(Number(n) * 2) / 2;
    return String(rounded);
  }
  function computeSb(fields) {
    var sum = 0, filled = 0;
    for (var i = 0; i < DOMAIN_FIELDS.length; i++) {
      var f = fields ? fields[DOMAIN_FIELDS[i]] : null;
      var code = f ? String(f.value == null ? '' : f.value).trim() : '';
      if (DOMAIN_CODES.indexOf(code) < 0) return { complete: false, filled: filled, value: null, text: '未齐' };
      filled += 1;
      sum += Number(code);
    }
    var value = Math.round(sum * 2) / 2;
    return { complete: true, filled: filled, value: value, text: scoreCountText(value) + ' / 18' };
  }

  // 浏览器本地演示与三页共享用的存储键
  var KEYS = {
    patientDraft: 'cdr-patient-final-record-v1',
    scoredDraft: 'cdr-t005-scored-record-v1',
    shared: 'cdr-t005-shared-record-v1',
    subjectRaw: 'cdr-t005-subject-raw-v1'
  };

  // ---------- 知情者访谈记录自动汇总（患者端逐题作答 → 6 段 TEXT；≤1000 字，可人工修改） ----------
  function selfcareChoices(row) {
    return [
      { code: '0', label: row[1] },
      { code: '1', label: row[2] },
      { code: '2', label: row[3] },
      { code: '3', label: row[4] }
    ];
  }
  function composeInformantRecord(section, answers) {
    var ans = answers || {};
    var parts = [];
    if (section.selfcareTable) {
      section.selfcareTable.rows.forEach(function (row) {
        var code = ans.selfcare ? ans.selfcare[row[0]] : '';
        if (code === undefined || code === null || code === '') return;
        var label = row[Number(code) + 1] || '';
        parts.push(row[0] + '：' + code + (label ? '.' + label : ''));
      });
    } else {
      (section.prompts || []).forEach(function (pr) {
        var a = ans[pr.key] || {};
        if (pr.type === 'choice') {
          if (!a.choice) return;
          var label = '';
          (pr.choices || []).forEach(function (c) { if (String(c[0]) === String(a.choice)) label = c[1]; });
          var seg = pr.no + '.' + (label || a.choice);
          if (pr.extra && a.extra && String(a.extra).trim()) seg += '（' + pr.extra.label + '：' + String(a.extra).trim() + '）';
          parts.push(seg);
        } else {
          var txt = String(a.text == null ? '' : a.text).trim();
          if (!txt) return;
          parts.push(pr.no + '.' + txt);
        }
      });
    }
    return parts.join('；').slice(0, 1000);
  }

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  window.CDR = {
    SCALE: SCALE,
    INTRO: INTRO,
    FIELDS: FIELDS,
    REPEAT_FIELD: REPEAT_FIELD,
    REPEAT_TRIALS: REPEAT_TRIALS,
    TRIAL_LABELS: TRIAL_LABELS,
    NAME_ADDRESS: NAME_ADDRESS,
    INFORMANT_SECTIONS: INFORMANT_SECTIONS,
    INFORMANT_FIELDS: INFORMANT_FIELDS,
    SUBJECT_SECTIONS: SUBJECT_SECTIONS,
    SUBJECT_INSTANCES: SUBJECT_INSTANCES,
    DOMAINS: DOMAINS,
    DOMAIN_FIELDS: DOMAIN_FIELDS,
    DOMAIN_LEVEL_LABELS: DOMAIN_LEVEL_LABELS,
    DOMAIN_SHORT_LABELS: DOMAIN_SHORT_LABELS,
    DOMAIN_CODES: DOMAIN_CODES,
    DOMAIN_EVIDENCE: DOMAIN_EVIDENCE,
    GLOBAL_FIELD: GLOBAL_FIELD,
    SB_FIELD: SB_FIELD,
    GLOBAL_RULES_INTRO: GLOBAL_RULES_INTRO,
    GLOBAL_RULES: GLOBAL_RULES,
    GLOBAL_NOTE: GLOBAL_NOTE,
    SUPPLEMENT_NOTE: SUPPLEMENT_NOTE,
    NORM_NOTE: NORM_NOTE,
    ALL_INSTANCES: ALL_INSTANCES,
    SUBJECT_REQUIRED_FIELDS: SUBJECT_REQUIRED_FIELDS,
    PATIENT_FIELDS: PATIENT_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    KEYS: KEYS,
    fieldDef: fieldDef,
    fieldType: fieldType,
    fieldLabel: fieldLabel,
    fieldOptions: fieldOptions,
    fieldRequired: fieldRequired,
    fieldRequiresAssess: fieldRequiresAssess,
    optionLabel: optionLabel,
    instanceId: instanceId,
    parseInstance: parseInstance,
    computeSb: computeSb,
    selfcareChoices: selfcareChoices,
    composeInformantRecord: composeInformantRecord,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone
  };
})();
