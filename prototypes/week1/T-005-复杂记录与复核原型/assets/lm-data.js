/* LOGICAL-MEMORY（逻辑记忆测试）公共数据与小工具，供患者端、评分端与复核页共用。
   字段、类型、范围与规则版本取自 resources/scales/logical-memory-v1.json
   （LOGICAL-MEMORY v1，ad-course-logical-memory-v1，73 字段）；
   故事正文、25 个故事单元与 8 个主题单元的评分原则取自 SRC-01 p21–22；
   正式得分口径与受教育年限节点取自 SRC-01 p22 页脚。 */
(function () {
  'use strict';

  // 由 resources/scales/logical-memory-v1.json 生成的字段定义（fieldId、label、type、min/max 等）
  var FIELDS = [{"id":"logical_memory.immediate.administered","label":"即时回忆·是否施测","type":"BOOLEAN","requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.spoken","label":"即时回忆·实际复述","type":"TEXT","allowUnable":true,"when":{"fieldId":"logical_memory.immediate.administered","value":true},"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_01.score","label":"即时回忆·故事单元 1 6点钟","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_02.score","label":"即时回忆·故事单元 2 星期一","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_03.score","label":"即时回忆·故事单元 3 晚上","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_04.score","label":"即时回忆·故事单元 4 王","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_05.score","label":"即时回忆·故事单元 5 建国","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_06.score","label":"即时回忆·故事单元 6 深圳","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_07.score","label":"即时回忆·故事单元 7 看电视（起始）","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_08.score","label":"即时回忆·故事单元 8 穿外套","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_09.score","label":"即时回忆·故事单元 9 出门","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_10.score","label":"即时回忆·故事单元 10 天气预报","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_11.score","label":"即时回忆·故事单元 11 改变出行计划","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_12.score","label":"即时回忆·故事单元 12 提醒暴风雨","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_13.score","label":"即时回忆·故事单元 13 深圳周边地区","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_14.score","label":"即时回忆·故事单元 14 在未来2–3小时","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_15.score","label":"即时回忆·故事单元 15 持续到早上","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_16.score","label":"即时回忆·故事单元 16 预报员说","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_17.score","label":"即时回忆·故事单元 17 暴风雨会带来冰雹","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_18.score","label":"即时回忆·故事单元 18 和多达1米","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_19.score","label":"即时回忆·故事单元 19 雨","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_20.score","label":"即时回忆·故事单元 20 造成气温下降","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_21.score","label":"即时回忆·故事单元 21 15摄氏度","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_22.score","label":"即时回忆·故事单元 22 建国决定待在家里","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_23.score","label":"即时回忆·故事单元 23 他脱掉了外套","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_24.score","label":"即时回忆·故事单元 24 坐下","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_25.score","label":"即时回忆·故事单元 25 看电视（结尾）","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.story_total","label":"即时回忆·故事单元得分","type":"INTEGER","min":0,"max":25,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_01.mark","label":"即时回忆·主题单元 1 主人公是男性","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_02.mark","label":"即时回忆·主题单元 2 主人公准备好要走","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_03.mark","label":"即时回忆·主题单元 3 有天气预报","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_04.mark","label":"即时回忆·主题单元 4 该地区将迎来暴风雨","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_05.mark","label":"即时回忆·主题单元 5 暴风雨持续时间","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_06.mark","label":"即时回忆·主题单元 6 暴风雨的情况","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_07.mark","label":"即时回忆·主题单元 7 主人公决定待在屋内","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_08.mark","label":"即时回忆·主题单元 8 主人公决定看老电影","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.immediate.theme_total","label":"即时回忆·主题单元得分","type":"INTEGER","min":0,"max":25,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"21","item":"即时回忆"}},{"id":"logical_memory.delayed.administered","label":"延时回忆（30分钟后）·是否施测","type":"BOOLEAN","requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.spoken","label":"延时回忆（30分钟后）·实际复述","type":"TEXT","allowUnable":true,"when":{"fieldId":"logical_memory.delayed.administered","value":true},"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_01.score","label":"延时回忆（30分钟后）·故事单元 1 6点钟","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_02.score","label":"延时回忆（30分钟后）·故事单元 2 星期一","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_03.score","label":"延时回忆（30分钟后）·故事单元 3 晚上","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_04.score","label":"延时回忆（30分钟后）·故事单元 4 王","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_05.score","label":"延时回忆（30分钟后）·故事单元 5 建国","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_06.score","label":"延时回忆（30分钟后）·故事单元 6 深圳","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_07.score","label":"延时回忆（30分钟后）·故事单元 7 看电视（起始）","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_08.score","label":"延时回忆（30分钟后）·故事单元 8 穿外套","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_09.score","label":"延时回忆（30分钟后）·故事单元 9 出门","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_10.score","label":"延时回忆（30分钟后）·故事单元 10 天气预报","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_11.score","label":"延时回忆（30分钟后）·故事单元 11 改变出行计划","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_12.score","label":"延时回忆（30分钟后）·故事单元 12 提醒暴风雨","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_13.score","label":"延时回忆（30分钟后）·故事单元 13 深圳周边地区","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_14.score","label":"延时回忆（30分钟后）·故事单元 14 在未来2–3小时","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_15.score","label":"延时回忆（30分钟后）·故事单元 15 持续到早上","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_16.score","label":"延时回忆（30分钟后）·故事单元 16 预报员说","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_17.score","label":"延时回忆（30分钟后）·故事单元 17 暴风雨会带来冰雹","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_18.score","label":"延时回忆（30分钟后）·故事单元 18 和多达1米","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_19.score","label":"延时回忆（30分钟后）·故事单元 19 雨","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_20.score","label":"延时回忆（30分钟后）·故事单元 20 造成气温下降","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_21.score","label":"延时回忆（30分钟后）·故事单元 21 15摄氏度","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_22.score","label":"延时回忆（30分钟后）·故事单元 22 建国决定待在家里","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_23.score","label":"延时回忆（30分钟后）·故事单元 23 他脱掉了外套","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_24.score","label":"延时回忆（30分钟后）·故事单元 24 坐下","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_25.score","label":"延时回忆（30分钟后）·故事单元 25 看电视（结尾）","type":"INTEGER","min":0,"max":1,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.story_total","label":"延时回忆（30分钟后）·故事单元得分","type":"INTEGER","min":0,"max":25,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_01.mark","label":"延时回忆（30分钟后）·主题单元 1 主人公是男性","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_02.mark","label":"延时回忆（30分钟后）·主题单元 2 主人公准备好要走","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_03.mark","label":"延时回忆（30分钟后）·主题单元 3 有天气预报","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_04.mark","label":"延时回忆（30分钟后）·主题单元 4 该地区将迎来暴风雨","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_05.mark","label":"延时回忆（30分钟后）·主题单元 5 暴风雨持续时间","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_06.mark","label":"延时回忆（30分钟后）·主题单元 6 暴风雨的情况","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_07.mark","label":"延时回忆（30分钟后）·主题单元 7 主人公决定待在屋内","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_08.mark","label":"延时回忆（30分钟后）·主题单元 8 主人公决定看老电影","type":"TEXT","allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.delayed.theme_total","label":"延时回忆（30分钟后）·主题单元得分","type":"INTEGER","min":0,"max":25,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"延时回忆（30分钟后）"}},{"id":"logical_memory.reported_score","label":"逻辑记忆正式得分","type":"INTEGER","min":0,"max":25,"allowUnable":true,"requiresAssess":true,"source":{"materialId":"SRC-01","page":"22","item":"得分"}}];
  var FIELD_BY_ID = {};
  FIELDS.forEach(function (f) { FIELD_BY_ID[f.id] = f; });
  // T-028 显示条件（when）：实际复述由配置追加的 administered 布尔字段控制
  var WHEN_BY_ID = {};
  var CONTROLLED_BY = {};
  FIELDS.forEach(function (f) {
    if (f.when && f.when.fieldId) {
      WHEN_BY_ID[f.id] = f.when;
      (CONTROLLED_BY[f.when.fieldId] = CONTROLLED_BY[f.when.fieldId] || []).push(f.id);
    }
  });
  function whenOf(id) { return WHEN_BY_ID[id] || null; }
  function controlledBy(controlId) { return (CONTROLLED_BY[controlId] || []).slice(); }

  var STORY_TEXT = '星期一晚上6点，深圳市民王建国正在看电视并打算穿外套出门，一则天气预报打断了他的出行计划，天气预报员提醒市民未来2-3小时深圳及周边地区将会有暴风雨来袭，并持续到明天早上。这次暴风雨将会为深圳市带来冰雹和多达1米的降雨量，气温会下降15摄氏度。王建国决定待在家里。他脱掉了外套，并坐下来看电视。';

  // 25 个故事单元：关键词 + 原表评分原则（SRC-01 p21 / p22）
  var STORY_UNITS = [
    { no: '01', key: '6 点钟', principle: '需要提到 6 点钟' },
    { no: '02', key: '星期一', principle: '需要提到周一' },
    { no: '03', key: '晚上', principle: '需要提到晚上' },
    { no: '04', key: '王', principle: '需要提到王' },
    { no: '05', key: '建国', principle: '需要提到建国' },
    { no: '06', key: '深圳', principle: '需要提到深圳' },
    { no: '07', key: '看电视（起始）', principle: '表明他正在看电视' },
    { no: '08', key: '穿外套', principle: '表明他正在换衣服' },
    { no: '09', key: '出门', principle: '表明他正要出门' },
    { no: '10', key: '天气预报', principle: '表明有关于天气的报导' },
    { no: '11', key: '改变出行计划', principle: '表明出行计划的中断' },
    { no: '12', key: '提醒暴风雨', principle: '表明有暴风雨的提醒' },
    { no: '13', key: '深圳周边地区', principle: '表明暴风雨将来临' },
    { no: '14', key: '在未来 2–3 小时', principle: '意指两到三小时的短句' },
    { no: '15', key: '持续到早上', principle: '表明暴风雨将持续到明天早上' },
    { no: '16', key: '预报员说', principle: '表明有人在报告暴风雨' },
    { no: '17', key: '暴风雨会带来冰雹', principle: '表明可能有冰雹' },
    { no: '18', key: '和多达 1 米', principle: '需要提到一米' },
    { no: '19', key: '雨', principle: '需要提到雨' },
    { no: '20', key: '造成气温下降', principle: '表明气温将会下降' },
    { no: '21', key: '15 摄氏度', principle: '需要提到下降 15 摄氏度' },
    { no: '22', key: '建国决定待在家里', principle: '表明他决定呆在家' },
    { no: '23', key: '他脱掉了外套', principle: '表明他脱掉了外面一层衣服' },
    { no: '24', key: '坐下', principle: '表明他坐下' },
    { no: '25', key: '看电视（结尾）', principle: '需要表明看老电影（故事正文写“看电视”，计分栏写“看老电影”；争议项由评定者判定，暂缓自动判定）' }
  ];

  // 8 个主题单元（原表“主题单元”栏）：字段类型为 TEXT，保留人工记录
  var THEME_UNITS = [
    { no: '01', label: '主题单元 1 主人公是男性', principle: '表明主人公是个男的' },
    { no: '02', label: '主题单元 2 主人公准备好要走', principle: '表明主人公准备好要走了' },
    { no: '03', label: '主题单元 3 有天气预报', principle: '表明有个天气预报' },
    { no: '04', label: '主题单元 4 该地区将迎来暴风雨', principle: '表明该地区将迎来暴风雨' },
    { no: '05', label: '主题单元 5 暴风雨持续时间', principle: '表明暴风雨的持续时间' },
    { no: '06', label: '主题单元 6 暴风雨的情况', principle: '表明暴风雨的情况' },
    { no: '07', label: '主题单元 7 主人公决定待在屋内', principle: '表明主人公决定呆在屋内' },
    { no: '08', label: '主题单元 8 主人公决定看老电影', principle: '表明主人公决定看老电影（与故事正文“看电视”措辞冲突，保留原话及人工分）' }
  ];

  var PHASES = [
    {
      key: 'immediate', code: '即时回忆', navLabel: '即时回忆',
      title: '即时回忆',
      instruction: '主试朗读故事后，请受试者立即尽可能完整地复述刚才听到的故事内容；按故事单元逐项人工评分（每答对一个故事单元得 1 分）。故事只朗读一遍。',
      patientInstruction: '请听医生朗读一段故事（只朗读一遍），听完后请尽可能完整地说出/写下您记得的故事内容。',
      patientTitle: '即时回忆'
    },
    {
      key: 'delayed', code: '延时回忆（30 分钟后）', navLabel: '延时回忆',
      title: '延时回忆（30 分钟后）',
      instruction: '30 分钟后请受试者再次回忆同一段故事；只记录 30 分钟后能正确回忆的故事单元个数，记对一个故事单元给 1 分，满分 25 分。',
      patientInstruction: '请在 30 分钟后再次尽可能完整地说出/写下刚才听过的故事内容。',
      patientTitle: '延时回忆（30 分钟后）'
    }
  ];

  // 受教育年限节点：≥16 年 ≤8 分为异常；8–15 年 ≤4 分为异常；≤7 年 ≤2 分为异常（SRC-01 p22 页脚）
  var EDUCATION_NORMS = [
    { label: '受教育 ≥16 年', node: 8 },
    { label: '受教育 8–15 年', node: 4 },
    { label: '受教育 ≤7 年', node: 2 }
  ];
  var DEFAULT_EDUCATION_YEARS = 12; // 原型示例患者：受教育 12 年（8–15 年档，异常 ≤4 分）

  var REPORTED_FIELD = 'logical_memory.reported_score';

  function storyScore(phase, no) { return 'logical_memory.' + phase + '.story_' + no + '.score'; }
  function themeMark(phase, no) { return 'logical_memory.' + phase + '.theme_' + no + '.mark'; }
  function spokenField(phase) { return 'logical_memory.' + phase + '.spoken'; }
  function storyTotal(phase) { return 'logical_memory.' + phase + '.story_total'; }
  function themeTotal(phase) { return 'logical_memory.' + phase + '.theme_total'; }

  var PATIENT_FIELDS = [spokenField('immediate'), spokenField('delayed')];
  var PATIENT_REQUIRED_FIELDS = PATIENT_FIELDS.slice();

  var SCORED_REQUIRED_FIELDS = [];
  function addReq(ids) { ids.forEach(function (id) { if (SCORED_REQUIRED_FIELDS.indexOf(id) < 0) SCORED_REQUIRED_FIELDS.push(id); }); }
  addReq([spokenField('immediate'), spokenField('delayed')]);
  PHASES.forEach(function (phase) {
    STORY_UNITS.forEach(function (unit) { addReq([storyScore(phase.key, unit.no)]); });
    addReq([storyTotal(phase.key)]);
  });
  addReq([REPORTED_FIELD]);

  var DEMO_TRANSCRIPTS = {
    'logical_memory.immediate.spoken': '星期一晚上六点，王建国在深圳看电视，穿外套准备出门，天气预报说深圳周边地区未来两三个小时有暴风雨，会下冰雹和一米深的雨，气温下降十五度。他决定待在家里，脱下外套坐下看电视。',
    'logical_memory.delayed.spoken': '星期一晚上六点，深圳的王建国看电视准备出门，天气预报说有暴风雨持续到明天早上，后来他决定留在家里看电视。'
  };

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function fieldDef(id) { return FIELD_BY_ID[id] || null; }
  function fieldLabel(id) { var d = FIELD_BY_ID[id]; return d ? d.label : id; }
  function fieldType(id) { var d = FIELD_BY_ID[id]; return d ? d.type : 'TEXT'; }
  function voiceLabel(id) { return fieldLabel(id); }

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
        } catch (e) { /* ignore */ }
      }
      if (onEnd) setTimeout(onEnd, 0);
      return { ok: false, mode: 'reserved', reserved: 'TTS 接口预留：当前环境不支持语音播报' };
    },
    cancel: function () {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try { window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
      }
    },
    stt: function (audioBlob, fieldId, callback) {
      var text = DEMO_TRANSCRIPTS[fieldId] || '';
      setTimeout(function () { callback(null, text); }, 0);
    }
  };

  window.LM = {
    FIELDS: FIELDS,
    STORY_TEXT: STORY_TEXT,
    STORY_UNITS: STORY_UNITS,
    THEME_UNITS: THEME_UNITS,
    PHASES: PHASES,
    EDUCATION_NORMS: EDUCATION_NORMS,
    DEFAULT_EDUCATION_YEARS: DEFAULT_EDUCATION_YEARS,
    REPORTED_FIELD: REPORTED_FIELD,
    PATIENT_FIELDS: PATIENT_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DEMO_TRANSCRIPTS: DEMO_TRANSCRIPTS,
    storyScore: storyScore,
    themeMark: themeMark,
    spokenField: spokenField,
    whenOf: whenOf,
    controlledBy: controlledBy,
    storyTotal: storyTotal,
    themeTotal: themeTotal,
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone,
    fieldDef: fieldDef,
    fieldLabel: fieldLabel,
    fieldType: fieldType,
    voiceLabel: voiceLabel,
    SPEECH: SPEECH
  };
})();
