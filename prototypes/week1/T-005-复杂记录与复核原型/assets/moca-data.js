/* MoCA-B（H15 蒙特利尔认知评估基础量表中文版）公共数据与小工具，供患者端、评分端与复核页共用。
   字段、选项与规则版本取自 resources/scales/moca-b-v1.json（MOCA-B v1，ad-course-moca-b-v1）；
   指导语与评分口径取自 SRC-04 p10–12「H15」；题面与图卡取自 SRC-01 p29–30 与 MoCA 模板 p1。 */
(function () {
  'use strict';

  // 由 resources/scales/moca-b-v1.json 生成的字段定义（fieldId、label、type、options、min/max 等）
  var FIELDS = [{"id":"moca_b.recall.immediate_1.administered","label":"即刻第一遍·是否施测本轮","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.spoken","label":"即刻第一遍·实际回答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.word_01.mark","label":"即刻第一遍·桃花","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.word_02.mark","label":"即刻第一遍·萝卜","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.word_03.mark","label":"即刻第一遍·沙发","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.word_04.mark","label":"即刻第一遍·蓝色","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_1.word_05.mark","label":"即刻第一遍·筷子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_1.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第一遍"}},{"id":"moca_b.recall.immediate_2.administered","label":"即刻第二遍·是否施测本轮","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.spoken","label":"即刻第二遍·实际回答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.word_01.mark","label":"即刻第二遍·桃花","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.word_02.mark","label":"即刻第二遍·萝卜","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.word_03.mark","label":"即刻第二遍·沙发","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.word_04.mark","label":"即刻第二遍·蓝色","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.immediate_2.word_05.mark","label":"即刻第二遍·筷子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.immediate_2.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"即刻第二遍"}},{"id":"moca_b.recall.free.administered","label":"延迟自由回忆·是否施测本轮","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.spoken","label":"延迟自由回忆·实际回答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.word_01.mark","label":"延迟自由回忆·桃花","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.word_02.mark","label":"延迟自由回忆·萝卜","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.word_03.mark","label":"延迟自由回忆·沙发","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.word_04.mark","label":"延迟自由回忆·蓝色","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.free.word_05.mark","label":"延迟自由回忆·筷子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.free.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟自由回忆"}},{"id":"moca_b.recall.category.administered","label":"延迟分类提示·是否施测本阶段","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.spoken","label":"延迟分类提示·实际回答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.category.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_01.prompted","label":"延迟分类提示·桃花·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_01.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_01.mark","label":"延迟分类提示·桃花","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"when":{"fieldId":"moca_b.recall.category.word_01.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_02.prompted","label":"延迟分类提示·萝卜·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_02.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_02.mark","label":"延迟分类提示·萝卜","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"when":{"fieldId":"moca_b.recall.category.word_02.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_03.prompted","label":"延迟分类提示·沙发·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_03.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_03.mark","label":"延迟分类提示·沙发","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"when":{"fieldId":"moca_b.recall.category.word_03.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_04.prompted","label":"延迟分类提示·蓝色·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_04.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_04.mark","label":"延迟分类提示·蓝色","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"when":{"fieldId":"moca_b.recall.category.word_04.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_05.prompted","label":"延迟分类提示·筷子·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_05.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.category.word_05.mark","label":"延迟分类提示·筷子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"when":{"fieldId":"moca_b.recall.category.word_05.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟分类提示"}},{"id":"moca_b.recall.choice.administered","label":"延迟多选提示·是否施测本阶段","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.spoken","label":"延迟多选提示·实际回答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"when":{"fieldId":"moca_b.recall.choice.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_01.prompted","label":"延迟多选提示·桃花·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_01.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_01.mark","label":"延迟多选提示·桃花","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.choice.word_01.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_02.prompted","label":"延迟多选提示·萝卜·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_02.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_02.mark","label":"延迟多选提示·萝卜","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.choice.word_02.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_03.prompted","label":"延迟多选提示·沙发·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_03.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_03.mark","label":"延迟多选提示·沙发","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.choice.word_03.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_04.prompted","label":"延迟多选提示·蓝色·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_04.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_04.mark","label":"延迟多选提示·蓝色","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.choice.word_04.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_05.prompted","label":"延迟多选提示·筷子·是否实际给予该词提示","type":"BOOLEAN","when":{"fieldId":"moca_b.recall.free.word_05.mark","value":"错误"},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.recall.choice.word_05.mark","label":"延迟多选提示·筷子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.recall.choice.word_05.prompted","value":true},"source":{"materialId":"SRC-01","page":"30","item":"延迟多选提示"}},{"id":"moca_b.naming.animal_1.answer","label":"命名·第 1 幅原答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_1.mark","label":"命名·斑马判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_2.answer","label":"命名·第 2 幅原答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_2.mark","label":"命名·孔雀判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_3.answer","label":"命名·第 3 幅原答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_3.mark","label":"命名·老虎判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_4.answer","label":"命名·第 4 幅原答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.animal_4.mark","label":"命名·蝴蝶判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.naming.score","label":"动物命名得分","type":"INTEGER","min":0,"max":4,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"命名"}},{"id":"moca_b.orientation.city.answer","label":"定向·城市作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.city.mark","label":"定向·城市判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.month.answer","label":"定向·月份作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.month.mark","label":"定向·月份判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.place.answer","label":"定向·地点作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.place.mark","label":"定向·地点判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.score","label":"定向得分","type":"INTEGER","min":0,"max":6,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.time.answer","label":"定向·时间作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.time.mark","label":"定向·时间判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.weekday.answer","label":"定向·星期作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.weekday.mark","label":"定向·星期判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.year.answer","label":"定向·年份作答","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.orientation.year.mark","label":"定向·年份判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"定向"}},{"id":"moca_b.recall.score","label":"延迟自由回忆得分","type":"INTEGER","min":0,"max":5,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"延迟回忆"}},{"id":"moca_b.started_at","label":"开始时间","type":"TIME","allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"开始时间"}},{"id":"moca_b.total_score","label":"MoCA-B 总分","type":"INTEGER","min":0,"max":30,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"总分"}},{"id":"moca_b.elapsed_seconds","label":"总时间","type":"INTEGER","min":0,"max":1000,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"总时间"}},{"id":"moca_b.executive.score","label":"执行连线得分","type":"INTEGER","min":0,"max":1,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"执行功能"}},{"id":"moca_b.executive.trace","label":"执行连线作答观察","type":"TEXT","allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"执行功能"}},{"id":"moca_b.abstraction.pair_1.answer","label":"抽象·火车—轮船作答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.pair_1.mark","label":"抽象·火车—轮船判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.pair_2.answer","label":"抽象·锣鼓—笛子作答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.pair_2.mark","label":"抽象·锣鼓—笛子判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.pair_3.answer","label":"抽象·北方—南方作答","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.pair_3.mark","label":"抽象·北方—南方判定","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.practice","label":"抽象练习及提示后原话","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.abstraction.score","label":"抽象得分","type":"INTEGER","min":0,"max":3,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"抽象"}},{"id":"moca_b.attention.black.row_1.presented","label":"注意黑底圆形和正方形·上行是否实际呈现","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.black.row_2.presented","label":"注意黑底圆形和正方形·下行是否实际呈现","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.black.errors","label":"黑底圆形和正方形·错误数","type":"INTEGER","min":0,"max":1000,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.black.row_1.read_digits","label":"黑底圆形和正方形上行·朗读记录","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.attention.black.row_1.presented","value":true},"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.black.row_2.read_digits","label":"黑底圆形和正方形下行·朗读记录","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.attention.black.row_2.presented","value":true},"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.black.score","label":"黑底圆形和正方形得分","type":"INTEGER","min":0,"max":2,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.white.administered","label":"注意白底圆形·是否施测本项","type":"BOOLEAN","source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.white.errors","label":"白底圆形·错误数","type":"INTEGER","min":0,"max":1000,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.white.read_digits","label":"白底圆形·朗读记录","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"when":{"fieldId":"moca_b.attention.white.administered","value":true},"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.attention.white.score","label":"白底圆形得分","type":"INTEGER","min":0,"max":1,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"注意"}},{"id":"moca_b.fluency.count","label":"水果计数 N","type":"INTEGER","min":0,"max":1000,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.fluency.period_1.words","label":"1–15秒·水果词语","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.fluency.period_2.words","label":"16–30秒·水果词语","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.fluency.period_3.words","label":"31–45秒·水果词语","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.fluency.period_4.words","label":"46–60秒·水果词语","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.fluency.score","label":"水果流畅性得分","type":"INTEGER","min":0,"max":2,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"流畅性"}},{"id":"moca_b.ended_at","label":"结束时间","type":"TIME","allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"结束时间"}},{"id":"moca_b.perception.count","label":"视知觉正确个数 N","type":"INTEGER","min":0,"max":10,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_01.mark","label":"视知觉·剪刀","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_02.mark","label":"视知觉·T恤","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_03.mark","label":"视知觉·香蕉","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_04.mark","label":"视知觉·台灯","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_05.mark","label":"视知觉·蜡烛","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_06.mark","label":"视知觉·手表","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_07.mark","label":"视知觉·杯子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_08.mark","label":"视知觉·叶子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_09.mark","label":"视知觉·钥匙","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.object_10.mark","label":"视知觉·勺子","type":"CHOICE","options":{"正确":"正确","错误":"错误"},"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.responses","label":"重叠物体·实际指出的名称或功能","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.perception.score","label":"视知觉得分","type":"INTEGER","min":0,"max":3,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"视知觉"}},{"id":"moca_b.calculation.correct_slots","label":"计算·正确方式原编号","type":"CHOICES","options":{"①":"①","②":"②","③":"③","④":"④"},"allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"计算"}},{"id":"moca_b.calculation.incorrect_responses","label":"计算·错误方式原记","type":"TEXTS","allowEmpty":true,"allowUnable":true,"source":{"materialId":"SRC-01","page":"30","item":"计算"}},{"id":"moca_b.calculation.responses","label":"13 元付款·实际方案","type":"TEXTS","allowEmpty":true,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"计算"}},{"id":"moca_b.calculation.score","label":"计算得分","type":"INTEGER","min":0,"max":3,"allowUnable":true,"required":true,"source":{"materialId":"SRC-01","page":"30","item":"计算"}}];
  var FIELD_BY_ID = {};
  FIELDS.forEach(function (f) { FIELD_BY_ID[f.id] = f; });
  // T-028 显示条件（when）：条件字段 → 控制字段；控制字段 → 被其控制的字段列表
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

  var WORDS = ['桃花', '萝卜', '沙发', '蓝色', '筷子'];
  var WORD_NOS = ['01', '02', '03', '04', '05'];

  var NAMING = [
    { key: 'animal_1', label: '第 1 幅', answer: '斑马', hint: '斑马（回答「马」或「驴」不得分）' },
    { key: 'animal_2', label: '第 2 幅', answer: '孔雀', hint: '孔雀（回答「鸟」不得分）' },
    { key: 'animal_3', label: '第 3 幅', answer: '老虎', hint: '老虎（回答「猎豹」「美洲豹」「黑虎」不得分）' },
    { key: 'animal_4', label: '第 4 幅', answer: '蝴蝶', hint: '蝴蝶（回答「昆虫」不得分）' }
  ];

  var ORIENTATION = [
    { key: 'time', label: '时间', hint: '时间误差在 ±2 小时内正确；不看手表或钟。' },
    { key: 'weekday', label: '星期几', hint: '必须回答精确的星期。' },
    { key: 'month', label: '月份' },
    { key: 'year', label: '年份' },
    { key: 'place', label: '地点', hint: '必须精确（医院、诊所、办公室的名称）。' },
    { key: 'city', label: '城市' }
  ];

  var RECALL_PHASES = [
    {
      key: 'free', code: '延迟自由回忆', title: '延迟自由回忆（计分）', scored: true,
      instruction: '刚才我念了几个词让您记住，请您再尽量回忆说出这些词，如果您不记得所有词语和它们的顺序，也不需要紧张。',
      hint: '未经提示自由回忆正确的词，每词计 1 分；线索提示不计分。',
      cues: null, options: null
    },
    {
      key: 'category', code: '延迟分类提示', title: '延迟分类提示（不计分）', scored: false,
      instruction: '先进行线索分类提示：一种花、一种蔬菜、一种家具、一种颜色、一种厨房用具。',
      hint: '仅对仍未回忆出的词且实际给予该阶段提示时记录；不计分。',
      cues: ['一种花', '一种蔬菜', '一种家具', '一种颜色', '一种厨房用具'], options: null
    },
    {
      key: 'choice', code: '延迟多选提示', title: '延迟多选提示（不计分）', scored: false,
      instruction: '后进行线索多选提示：“桃花、菊花、梅花”“南瓜、洋葱、萝卜”“桌子、沙发、椅子”“蓝色、绿色、红色”“刀子、勺子、筷子”。',
      hint: '仅对仍未回忆出的词且实际给予该阶段提示时记录；不计分。',
      cues: null,
      options: [
        ['桃花', '菊花', '梅花'],
        ['南瓜', '洋葱', '萝卜'],
        ['桌子', '沙发', '椅子'],
        ['蓝色', '绿色', '红色'],
        ['刀子', '勺子', '筷子']
      ]
    }
  ];

  var ABSTRACTION = [
    { key: 'pair_1', a: '火车', b: '轮船', hint: '正确：交通工具、旅行用的、运输工具、客运工具；不正确：都是钢铁做的、都有发动机、都耗汽油。' },
    { key: 'pair_2', a: '锣鼓', b: '笛子', hint: '正确：乐器、娱乐工具；不正确：都是木头和其他材料做的、都可以发声音。' },
    { key: 'pair_3', a: '北方', b: '南方', hint: '正确：方向、地点、地方、地理位置；不正确：地理。' }
  ];

  var PERCEPTION_OBJECTS = ['剪刀', 'T恤', '香蕉', '台灯', '蜡烛', '手表', '杯子', '叶子', '钥匙', '勺子'];
  var PERCEPTION_EMOJI = ['✂️', '👕', '🍌', '💡', '🕯️', '⌚', '🥤', '🍃', '🔑', '🥄'];
  var NAMING_EMOJI = ['🦓', '🦚', '🐯', '🦋'];
  var ATTENTION_WHITE_DIGITS = [1, 5, 8, 3, 9, 2, 0, 3, 9, 4, 6, 2, 1, 6, 8, 7, 4, 6, 7, 5];
  var ATTENTION_BLACK_ROWS = 2;

  // 患者端字段（只采集受试者作答，不显示评定者标记、评分与专业观察）
  // 即刻回忆改为「说明 + 医生录音（每遍仅播放一次）」；流畅性改为「60 秒计时器 + 语音录入」；
  // 延迟回忆多选提示改为 5 道选择题（选择结果写入 recall.choice.word_0X.mark 正确／错误）。
  var PATIENT_FIELDS = [];
  ['immediate_1', 'immediate_2'].forEach(function (trial) {
    PATIENT_FIELDS.push('moca_b.recall.' + trial + '.spoken');
  });
  NAMING.forEach(function (item) { PATIENT_FIELDS.push('moca_b.naming.' + item.key + '.answer'); });
  ORIENTATION.forEach(function (item) { PATIENT_FIELDS.push('moca_b.orientation.' + item.key + '.answer'); });
  PATIENT_FIELDS.push('moca_b.recall.free.spoken');
  PATIENT_FIELDS.push('moca_b.recall.category.spoken');
  WORD_NOS.forEach(function (no) { PATIENT_FIELDS.push('moca_b.recall.choice.word_' + no + '.mark'); });
  ABSTRACTION.forEach(function (item) { PATIENT_FIELDS.push('moca_b.abstraction.' + item.key + '.answer'); });
  PATIENT_FIELDS.push('moca_b.abstraction.practice');
  PATIENT_FIELDS.push('moca_b.perception.responses');
  PATIENT_FIELDS.push('moca_b.calculation.responses');
  PATIENT_FIELDS.push('moca_b.attention.white.read_digits');
  PATIENT_FIELDS.push('moca_b.attention.black.row_1.read_digits');
  PATIENT_FIELDS.push('moca_b.attention.black.row_2.read_digits');

  var PATIENT_REQUIRED_FIELDS = PATIENT_FIELDS.filter(function (id) { return id !== 'moca_b.abstraction.practice'; });

  // 评分端提交前检查的核心字段（统一接口模式由服务端校验，本地仅作完整度进度）
  var SCORED_REQUIRED_FIELDS = [];
  function addRequired() {
    for (var i = 0; i < arguments.length; i++) {
      if (SCORED_REQUIRED_FIELDS.indexOf(arguments[i]) < 0) SCORED_REQUIRED_FIELDS.push(arguments[i]);
    }
  }
  function recMarks(prefix) {
    WORD_NOS.forEach(function (no) { addRequired('moca_b.recall.' + prefix + '.word_' + no + '.mark'); });
  }
  addRequired('moca_b.executive.trace', 'moca_b.executive.score');
  recMarks('immediate_1'); recMarks('immediate_2');
  NAMING.forEach(function (item) { addRequired('moca_b.naming.' + item.key + '.mark'); });
  addRequired('moca_b.naming.score');
  ORIENTATION.forEach(function (item) { addRequired('moca_b.orientation.' + item.key + '.mark'); });
  addRequired('moca_b.orientation.score');
  recMarks('free');
  addRequired('moca_b.recall.score');
  ABSTRACTION.forEach(function (item) { addRequired('moca_b.abstraction.' + item.key + '.mark'); });
  addRequired('moca_b.abstraction.score');
  addRequired('moca_b.fluency.count', 'moca_b.fluency.score');
  addRequired('moca_b.attention.white.errors', 'moca_b.attention.white.score');
  addRequired('moca_b.attention.black.errors', 'moca_b.attention.black.score');
  PERCEPTION_OBJECTS.forEach(function (_, i) {
    var n = String(i + 1).padStart(2, '0');
    addRequired('moca_b.perception.object_' + n + '.mark');
  });
  addRequired('moca_b.perception.count', 'moca_b.perception.score');
  addRequired('moca_b.calculation.score');

  // 患者端分节录音（命名 / 定向 / 流畅性）：非字段级录音，保存于同一语音同步存储
  var SECTION_VOICES = {
    'moca-section-naming': { label: '命名作答录音', transcript: '斑马、孔雀、老虎、蝴蝶' },
    'moca-section-orientation': { label: '定向作答录音', transcript: '上午十点，星期三，十二月，2026 年，示例一院，青岛市' },
    'moca-section-fluency': { label: '水果流畅性录音（1 分钟）', transcript: '苹果、香蕉、橘子、梨、西瓜、葡萄、桃子、草莓……' }
  };

  // 患者语音转文字示例（STT 接口预留，与 MMSE / AVLT 模板一致）
  var DEMO_TRANSCRIPTS = {
    'moca-section-naming': '斑马、孔雀、老虎、蝴蝶',
    'moca-section-orientation': '上午十点，星期三，十二月，2026 年，示例一院，青岛市',
    'moca-section-fluency': '苹果、香蕉、橘子、梨、西瓜、葡萄、桃子、草莓……',
    'moca_b.attention.white.read_digits': '1、5、8、3、9、2、0、3、9、4、6、2、1、6、8、7、4、6、7、5',
    'moca_b.attention.black.row_1.read_digits': '8、3、5、3、2、9、2、0、4、4、9、7、8、6、1、5、7、6、4',
    'moca_b.attention.black.row_2.read_digits': '3、5、8、3、9、2、0、3、9、4、0、2、1、6、8、7、4、6、7、5',
    'moca_b.recall.immediate_1.spoken': '桃花、萝卜、沙发',
    'moca_b.recall.immediate_2.spoken': '桃花、萝卜、沙发、蓝色',
    'moca_b.recall.free.spoken': '桃花、沙发、筷子',
    'moca_b.recall.category.spoken': '桃花、萝卜',
    'moca_b.recall.choice.spoken': '筷子、蓝色',
    'moca_b.naming.animal_1.answer': '斑马',
    'moca_b.naming.animal_2.answer': '孔雀',
    'moca_b.naming.animal_3.answer': '老虎',
    'moca_b.naming.animal_4.answer': '蝴蝶',
    'moca_b.orientation.time.answer': '上午十点',
    'moca_b.orientation.weekday.answer': '星期三',
    'moca_b.orientation.month.answer': '十二月',
    'moca_b.orientation.year.answer': '2026 年',
    'moca_b.orientation.place.answer': '示例一院',
    'moca_b.orientation.city.answer': '青岛市',
    'moca_b.abstraction.pair_1.answer': '交通工具',
    'moca_b.abstraction.pair_2.answer': '乐器',
    'moca_b.abstraction.pair_3.answer': '方向',
    'moca_b.abstraction.practice': '水果',
    'moca_b.fluency.period_1.words': '苹果、香蕉、橘子、梨',
    'moca_b.fluency.period_2.words': '西瓜、葡萄、桃子、芒果',
    'moca_b.fluency.period_3.words': '草莓、樱桃、柚子',
    'moca_b.fluency.period_4.words': '荔枝、菠萝',
    'moca_b.perception.responses': '剪刀、手表、钥匙、杯子',
    'moca_b.calculation.responses': '10 元 + 1 元 + 1 元 + 1 元；5 元 + 5 元 + 1 元 + 1 元 + 1 元；1 元 × 13'
  };

  // 节点（异常值 ≤ 节点）：文盲、小学 19 分；中学 22 分；大学 24 分
  var TOTALS_NORMS = [
    { education: '文盲 / 小学', node: 19 },
    { education: '中学', node: 22 },
    { education: '大学', node: 24 }
  ];

  function pad(n) { return String(n).padStart(2, '0'); }
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function fieldDef(id) { return FIELD_BY_ID[id] || null; }
  function fieldLabel(id) {
    var def = FIELD_BY_ID[id];
    return def ? def.label : id;
  }
  function fieldType(id) {
    var def = FIELD_BY_ID[id];
    return def ? def.type : 'TEXT';
  }
  function voiceLabel(id) {
    if (SECTION_VOICES[id]) return SECTION_VOICES[id].label;
    return fieldLabel(id);
  }

  // 语音接口预留（与 MMSE / AVLT 一致）：浏览器 speechSynthesis + 示例转写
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
    stt: function (audioBlob, fieldId, callback) {
      var text = DEMO_TRANSCRIPTS[fieldId] || '';
      setTimeout(function () { callback(null, text); }, 0);
    }
  };

  // ---------- 执行功能（连线）交互：数字与点阵相间连接 ----------
  // 节点布局按 SRC-01 p30 H15「执行功能」连线图（原表倒置，此处按正立方向还原）：
  // 连线顺序 1 → 1 个点 → 2 → 2 个点 → … → 6 → 6 个点（按数字到点并逐渐升高）
  var TRAIL_NODES = [
    { id: 'd1', kind: 'digit', value: 1, x: 500, y: 86 },
    { id: 'p1', kind: 'dot', value: 1, x: 640, y: 46 },
    { id: 'd2', kind: 'digit', value: 2, x: 760, y: 82 },
    { id: 'p2', kind: 'dot', value: 2, x: 676, y: 156 },
    { id: 'd3', kind: 'digit', value: 3, x: 770, y: 272 },
    { id: 'p3', kind: 'dot', value: 3, x: 540, y: 320 },
    { id: 'd4', kind: 'digit', value: 4, x: 620, y: 226 },
    { id: 'p4', kind: 'dot', value: 4, x: 460, y: 222 },
    { id: 'd5', kind: 'digit', value: 5, x: 310, y: 320 },
    { id: 'p5', kind: 'dot', value: 5, x: 360, y: 222 },
    { id: 'd6', kind: 'digit', value: 6, x: 390, y: 76 },
    { id: 'p6', kind: 'dot', value: 6, x: 290, y: 122 }
  ];
  var TRAIL_SIDES = ['top', 'right', 'bottom', 'left'];
  var TRAIL_KEY = 'moca-t005-trail-edges-v1';
  var TRAIL_BOX = 46, TRAIL_HANDLE = 28;
  var DOT_PATTERN = {
    1: [[0, 0]],
    2: [[-8, -8], [8, 8]],
    3: [[-10, -10], [0, 0], [10, 10]],
    4: [[-8, -8], [8, -8], [-8, 8], [8, 8]],
    5: [[-10, -10], [10, -10], [0, 0], [-10, 10], [10, 10]],
    6: [[-9, -12], [9, -12], [-9, 0], [9, 0], [-9, 12], [9, 12]]
  };
  function trailNode(id) {
    for (var i = 0; i < TRAIL_NODES.length; i++) if (TRAIL_NODES[i].id === id) return TRAIL_NODES[i];
    return null;
  }
  function trailHandlePoint(nodeId, side) {
    var n = trailNode(nodeId);
    if (!n) return { x: 0, y: 0 };
    if (side === 'top') return { x: n.x, y: n.y - TRAIL_HANDLE };
    if (side === 'right') return { x: n.x + TRAIL_HANDLE, y: n.y };
    if (side === 'bottom') return { x: n.x, y: n.y + TRAIL_HANDLE };
    return { x: n.x - TRAIL_HANDLE, y: n.y };
  }
  function readTrailEdges() {
    try {
      var raw = localStorage.getItem(TRAIL_KEY);
      var data = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(data)) return [];
      return data.filter(function (e) {
        return e && trailNode(e.fromNode) && trailNode(e.toNode) &&
          TRAIL_SIDES.indexOf(e.fromSide) >= 0 && TRAIL_SIDES.indexOf(e.toSide) >= 0;
      });
    } catch (e) { return []; }
  }
  function writeTrailEdges(edges) {
    try { localStorage.setItem(TRAIL_KEY, JSON.stringify(edges || [])); return true; } catch (e) { return false; }
  }
  function trailBoardSvg(edges, opts) {
    opts = opts || {};
    var interactive = !!opts.interactive;
    var pending = opts.pending || null;
    var out = [];
    out.push('<svg class="moca-trail-svg" viewBox="0 0 900 400" role="img" aria-label="执行功能连线图：数字与点阵相间连接">');
    out.push('<rect x="0" y="0" width="900" height="400" fill="#ffffff"/>');
    (edges || []).forEach(function (e, i) {
      var a = trailHandlePoint(e.fromNode, e.fromSide);
      var b = trailHandlePoint(e.toNode, e.toSide);
      out.push('<line class="moca-trail-edge' + (interactive ? ' is-interactive' : '') + '" data-edge-index="' + i +
        '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"/>');
    });
    TRAIL_NODES.forEach(function (n) {
      out.push('<g class="moca-trail-node" data-node="' + n.id + '">');
      out.push('<rect class="moca-trail-box" x="' + (n.x - TRAIL_BOX / 2) + '" y="' + (n.y - TRAIL_BOX / 2) +
        '" width="' + TRAIL_BOX + '" height="' + TRAIL_BOX + '" rx="3" fill="#ffffff" stroke="#142139" stroke-width="2.5"/>');
      if (n.kind === 'digit') {
        out.push('<text x="' + n.x + '" y="' + (n.y + 1) + '" text-anchor="middle" dominant-baseline="middle" font-size="26" font-weight="700" fill="#142139">' + n.value + '</text>');
      } else {
        DOT_PATTERN[n.value].forEach(function (pt) {
          out.push('<circle cx="' + (n.x + pt[0]) + '" cy="' + (n.y + pt[1]) + '" r="3.6" fill="#142139"/>');
        });
      }
      out.push('</g>');
      TRAIL_SIDES.forEach(function (side) {
        var hp = trailHandlePoint(n.id, side);
        var selected = pending && pending.node === n.id && pending.side === side;
        out.push('<circle class="moca-trail-handle' + (selected ? ' is-selected' : '') + '" data-trail-handle="1" data-node="' +
          n.id + '" data-side="' + side + '" cx="' + hp.x + '" cy="' + hp.y + '" r="6.5" fill="' +
          (selected ? '#2559ce' : '#ffffff') + '" stroke="#2559ce" stroke-width="2"/>');
      });
      if (n.id === 'd1') out.push('<text x="' + n.x + '" y="' + (n.y + 36) + '" text-anchor="middle" font-size="11" fill="#52647e">start</text>');
      if (n.id === 'p6') out.push('<text x="' + n.x + '" y="' + (n.y + 36) + '" text-anchor="middle" font-size="11" fill="#52647e">end</text>');
    });
    if (interactive) {
      out.push('<line id="moca-trail-preview" class="moca-trail-preview" x1="0" y1="0" x2="0" y2="0" visibility="hidden"/>');
    }
    out.push('</svg>');
    return out.join('');
  }

  window.MOCA = {
    FIELDS: FIELDS,
    WORDS: WORDS,
    WORD_NOS: WORD_NOS,
    NAMING: NAMING,
    ORIENTATION: ORIENTATION,
    RECALL_PHASES: RECALL_PHASES,
    ABSTRACTION: ABSTRACTION,
    PERCEPTION_OBJECTS: PERCEPTION_OBJECTS,
    PERCEPTION_EMOJI: PERCEPTION_EMOJI,
    NAMING_EMOJI: NAMING_EMOJI,
    ATTENTION_WHITE_DIGITS: ATTENTION_WHITE_DIGITS,
    ATTENTION_BLACK_ROWS: ATTENTION_BLACK_ROWS,
    PATIENT_FIELDS: PATIENT_FIELDS,
    PATIENT_REQUIRED_FIELDS: PATIENT_REQUIRED_FIELDS,
    SECTION_VOICES: SECTION_VOICES,
    CHOICE_TARGET_OPTIONS: null,
    SCORED_REQUIRED_FIELDS: SCORED_REQUIRED_FIELDS,
    DEMO_TRANSCRIPTS: DEMO_TRANSCRIPTS,
    TOTALS_NORMS: TOTALS_NORMS,
    MARK_OPTIONS: ['正确', '错误'],
    CALCULATION_OPTIONS: ['①', '②', '③', '④'],
    pad: pad,
    escapeHtml: escapeHtml,
    clone: clone,
    fieldDef: fieldDef,
    fieldLabel: fieldLabel,
    fieldType: fieldType,
    whenOf: whenOf,
    controlledBy: controlledBy,
    voiceLabel: voiceLabel,
    SPEECH: SPEECH,
    TRAIL_NODES: TRAIL_NODES,
    TRAIL_SIDES: TRAIL_SIDES,
    TRAIL_KEY: TRAIL_KEY,
    DOTS: DOT_PATTERN,
    trailNode: trailNode,
    trailHandlePoint: trailHandlePoint,
    readTrailEdges: readTrailEdges,
    writeTrailEdges: writeTrailEdges,
    trailBoardSvg: trailBoardSvg
  };
})();
