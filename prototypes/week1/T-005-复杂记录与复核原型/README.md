# FE2 · T-005 复杂记录与复核原型（低保真）

> 归属：`docs/week1/prototype/`（第一周低保真稿，**非正式系统**）
> 任务：T-005「复杂记录与复核原型」——FE2 主责，FE1/BE1 协作，QA 验收，中等 / 3.5 人时
> 需求依据：REQ-005、REQ-007、REQ-008、REQ-009
> 对应团队七个关键页面的第 **5**（复杂量表记录示例）与第 **6**（提交/复核/退回修改）页

---

## 1. 文件说明

| 文件 | 作用 | 对应验收点 |
|---|---|---|
| `index.html` | 原型导航、图例、T-012 / PR #23 对齐点、复杂量表来源索引 | — |
| `complex-record.html` | MMSE 三区分离 + AVLT 多轮矩阵 + 条件追问 + 缺失态 + 错误态；按 `effectiveActions`／`editableFieldIds` 驱动权限（staff_mmse／zhang／li 三种账号） | 作答/评分可区分、多轮/矩阵、题图、MMSE 评分权限 |
| `review.html` | 状态机（退回修订保持 `RETURNED`、重新提交生成新快照）+ 缺项/越界定位 + 复核意见 + 带原因退回（空白 422）+ 审计轨迹 + REVIEW/SUBMIT 权限驱动 + 重复复核 409 | 带原因退回、审计、权限 |
| `attachment.html` | 按记录归属授权：上传中/成功/失败/格式拒/可见无权 403/不可见 404/一期家属无权限 | 附件失败、无权访问 |
| `mmse-form-scored.html` | 与登录页／医生工作台（`docs/week1/prototype/` FE1 设计系统）同风格的高保真 MMSE 表单：**已完成／评分版**，H2 原表 2.1–2.30 完整题项，评分控件（未填／正确 1／错误 0／无法完成）直接内联在每题原答旁、不使用独立评分模块；含专业观察、补练记录（2.11–2.13）、文字卡与交叉五边形题图（2.25／2.30）、临摹附件、预估总分（0–30，缺项不生成）、暂存草稿、提交待复核、ASSESS／SUBMIT 权限与 403／404 演示 | MMSE 全表录入、评分与提交、权限与错误态 |
| `mmse-form-unscored.html` | **未完成／未评分版**：同一设计语言，不显示评分模块与总分；只记录原始回答、专业观察、补练记录与临摹附件；进度按原答／观察记录数统计，接口载荷仅含 `changes`（无 `scoreChanges`）；暂存草稿与提交待复核按原答／观察完整性校验 | MMSE 原始记录录入与提交 |
| `mmse-review.html` | 同一设计语言的 **MMSE 复核表单**：只读展示提交快照 30 项原答／观察与内联评分徽标、总分（26/30）与正确／错误统计；获 REVIEW 的医生对当前待复核快照通过或带原因退回（原因去空白后必填，空白 422），退回后修订保持 `RETURNED`、重新提交生成新快照 `sub-02`，旧快照与退回原因可回读；重复复核 409，无 REVIEW 403，家属未授权统一 404；含提交快照历史、审计轨迹与模拟请求响应 | REQ-009 提交／复核／退回 |

| `avlt-form-patient.html` | 与 MMSE 患者版同设计语言的 **AVLT 患者端**：N1–N5 多轮回忆（朗读 12 个目标词、实际复述文字／语音输入）、N6 分类线索回忆、N7 24 词再认（是／否）；只采集受试者回答，不显示评分与词标记；含进度、暂存与提交 | REQ-005／REQ-008 |
| `avlt-form-scored.html` | 同设计语言的 **AVLT 评分端（scored）**：N1–N5 每轮 12 词标记矩阵（回忆正确／未正确回忆）、N6 三分类各 4 词、N7 再认 24 词（是／否，目标词标 R）与 H3 表头得分；各轮正确数为人工评分（给出按标记统计的参考值但不自动回填），含进度、节点提示、接口预览、暂存草稿与提交复核 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `avlt-review.html` | 同设计语言的 **AVLT 复核端（review）**：只读展示提交快照——各轮评分汇总（不生成单一“AVLT 分”，附手册 -1.0SD 节点）、12 词多轮标记、分类线索、24 词再认判准与正确／错误徽标、提交历史与审计；获 REVIEW 的医生通过或带原因退回（空白 422），重复复核 409，无 REVIEW 403，家属 404 | REQ-009／REQ-002 |

| `bnt-form-patient.html` | 与 MMSE 患者版同设计语言的 **BNT 患者端**：30 题命名图卡（`assets/cards/bnt.card_02–60.jpg`，取自 SRC-02 第 1–30 页裁剪；患者端不显示目标名称与卡号说明）、首次命名、提示逐层推进（是否需要提示 1 → 第 1 层原表提示词 → 是否需要提示 2 → 第 2 层 AI 深入提示词；患者端不可添加/删除提示记录）、选择辨认（是否需要 → 原顺序三选项含原标）、填空旁 MMSE 同款语音输入（STT 预留）；不含人工判定与总分；保存时写入患者作答供评分端只读读取 | REQ-005／REQ-007／REQ-008 |
| `bnt-form-scored.html` | 同设计语言的 **BNT 评分端（scored）**：从患者端读取首次命名 / 提示作答 / 选择辨认（只读，评分端不可再次填写）；医生仅填写按阶段人工判定（√ 答对 / X 答错，阶段随实际施测的首次、各层提示、选择辨认生成）与 BNT 人工总分；含进度、接口预览、暂存草稿与提交复核 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `bnt-review.html` | 同设计语言的 **BNT 复核端（review）**：按 `mmse-review.html` 七节复核报告（患者基本信息、量表评分结果 30 行表且选择辨认显示所选答案、评分复核情况、复核明细与条目分析、综合复核意见、后续建议、复核人员签字）+ 提交历史与退回原因 + 复核结论；含提交快照用途说明；通过前完成清单，退回弹窗去空白后必填（空白 422），重复复核 409，无 REVIEW 403，家属 404 | REQ-009／REQ-002 |

| `moca-form-patient.html` | **MoCA-B 患者端**：执行连线说明、即刻回忆两遍、动物命名（图卡示意）、定向、抽象、水果流畅性、计算、延迟回忆三阶段（自由／分类提示／多选提示）、视知觉（重叠物品卡示意）、注意朗读说明；只采集受试者作答，文字／语音录音（麦克风录音 + 示例转写） | REQ-005／REQ-008 |
| `moca-form-scored.html` | **MoCA-B 评分端（scored）**：按 H15 原表逐项记录——计时、执行连线观察与得分、即刻回忆两遍（不计分）、水果流畅性（4 时段记录、计数 N、得分）、定向 6 项、计算（①②③④ 付款方式 + 得分）、抽象（练习 + 三组类别）、延迟回忆三阶段（仅自由回忆计分）、视知觉（10 件重叠物品 + N + 得分）、命名（4 种动物）、注意（白底圆形、黑底圆形和正方形）；原答字段显示「患者原录音」与转写，人工评分可参考标记填入，总分 /30 置于界面最后 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `moca-review.html` | **MoCA-B 复核端（review）**：仿 `mmse-review.html` 复核报告——患者基本信息、量表评分结果（11 个项目得分、是否同意与问题是什么，点击项目查看提交快照）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |

| `vft-form-patient.html` | **VFT 患者端（完整对齐 `moca-form-patient.html` 六、词语流畅性的格式：1 分钟计时器 + 语音录入，不填空、不分时段）**：区块头「词语流畅性（动物）」+ 指导语原文 + 居中大号 1 分钟计时器（进度条 `--portion` + 状态提示）+ 虚线语音录入块（「语音输入」/「停止录音」/「重新录音」）；点击「语音输入」开始录音并自动计时 1 分钟，停止录音则计时暂停，重新录音重置为 01:00，时间到自动停止录音；语音转文字为 STT 接口预留（当前示例转写），患者原录音与转写同步给医生端；不显示评分，暂存与提交给医生（提交前需完成语音录入） | REQ-005／REQ-008 |
| `vft-form-scored.html` | **VFT 评分端（scored，完整对齐 `moca-form-scored.html` 词语流畅性的格式，不填空、不分时段）**：区块头「词语流畅性（动物）」+ 患者原录音 + 语音转写 + 指导语“……” + 说明（“患者端已使用 1 分钟计时器与语音录入作答，本项只保留患者的一段录音及语音转写……”）+ `vft.total_score` 人工总分（INTEGER 0–500，按原表记录、不自动合计，重复词与类别边缘项由评定者核定 MAT-T010-02）；显示录音转写参考词数（去重）、教育分层参考节点（初中 12／高中 13／大学 14，-1.0SD）、接口预览、暂存草稿、提交复核，staff_mmse 只读 403、li 404 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `vft-review.html` | **VFT 复核端（review）**：仿 `mmse-review.html`／`avlt-review.html` 复核报告——患者基本信息、量表评分结果（「词语流畅性（动物）· 人工总分」一项，是否同意与问题是什么，点击项目查看提交快照：**只显示患者一整段录音（1 分钟）与整段录音转文字**、人工总分 24 分与参考节点；不按词拆分、不分时段）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |

| `lm-form-patient.html` | **LOGICAL-MEMORY 患者端**：即时回忆与延时回忆（30 分钟后）两节；不显示故事正文，提供「播放医生朗读故事（仅朗读一遍）」医生录音按钮；两节均以填空 + 患者语音录音（麦克风录音、音频回放、语音转文字示例转写）采集实际复述；只采集受试者作答，不显示评分 | REQ-005／REQ-008 |
| `lm-form-scored.html` | **LOGICAL-MEMORY 评分端（scored）**：故事正文与施测说明（主试朗读，显示患者端故事朗读状态与争议项提示）；即时/延时各含实际复述（患者原录音与转写）、25 个故事单元 0/1 人工评分（附原表评分原则，可一键合计）、8 个主题单元人工记录（TEXT，不计入正式得分）、故事/主题小计；页末为逻辑记忆正式得分（0–25，取延时故事单元）与受教育年限节点 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `lm-review.html` | **LOGICAL-MEMORY 复核端（review）**：仿 `mmse-review.html` 复核报告——患者基本信息（含受教育年限节点）、故事与施测说明、量表评分结果（即时/延时故事单元、即时/延时主题单元、正式得分五项，是否同意与问题是什么，点击项目查看 25 项故事单元评分、8 项主题单元记录、实际复述与患者原录音）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |

| `stt-form-patient.html` | **STT 患者端（四阶段交互连线 + 自动计时）**：H6 形状连线测试（shape trailing test，STT，资源 `stt-v1.json`）依次完成 STT-A 练习（8 题）→ STT-A 正式测验（25 题）→ STT-B 练习（15 图形，含 7 个干扰图形）→ STT-B 正式测验（49 图形，含 24 个干扰图形）共 4 个阶段；连线交互仿 `moca-form-patient.html` 执行连线——不设「开始」按钮，直接在图板上点击数字连线，**首次点击（开始连接）即自动开始计时**（STT-A 按数字顺序；STT-B 按数字顺序且正方形／圆形交替，同数字图形不对也判错），点错即时提示并计错误提示次数，可勾选「我无法完成本阶段」；只记录施测过程（状态、用时、错误提示、连线路径），不显示评分；提交给医生后同步到评分端（患者端提交不改写记录状态，10 个评定者字段仍由医生在评分端记录） | REQ-005／REQ-008 |
| `stt-form-scored.html` | **STT 评分端（scored）**：10 个评定者字段（全部 requiresAssess、allowUnable、不计分）——四阶段耗时 `stt.a/b.practice/test.elapsed_seconds`（INTEGER 0–86400，秒）、STT-B 练习与正式测验提示次数 `stt.b.practice/test.prompt_count`（INTEGER 0–999，无提示的 0 次与未施测分开）、四阶段施测观察 `stt.a/b.practice/test.observation`（TEXT，去空白非空 ≤2000 字符）；每个阶段直接显示「患者端施测结果」（大号患者端计时 + 错误提示次数 + 已连接数）与连线后的题图（患者连线叠加在题图上），耗时／提示次数／施测观察字段留给医生对照评定记录（不自动填入）；另有患者端施测记录总览与年龄分层 -1.0SD 节点对照（STT-A 50–59 岁 70 秒／60–69 岁 80 秒／70–79 岁 100 秒；STT-B 180／200／240 秒；异常值 ≥ 节点）、接口预览、暂存草稿、提交复核，staff_mmse 只读 403、li 404 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `stt-review.html` | **STT 复核端（review）**：仿 `mmse-review.html`／`vft-review.html` 复核报告——患者基本信息、量表评分结果（STT-A／STT-B 正式耗时与年龄分层节点对照、10 个字段记录，是否同意与问题是什么，点击项目查看提交快照的对应阶段题图与患者端施测记录）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |

| `mes-form-patient.html` | **MES（H8 记忆与执行功能量表）患者端**：一、学习与回忆（N1–N3 首次/第二次/第三次学习，「朗读句子」TTS 接口预留且不显示句面；N4 短延迟、N5 长延迟回忆，不再复述）；二、厨房物品流畅性（30 秒计时器：点击「语音输入」开始录音并自动计时，停止暂停、重新录音重置为 00:30，时间到自动停止录音；可填空或语音录入）；三、拍指（矛盾刺激、敲-不敲）与四、手指结构为医生施测只读说明（15 拍序列与 5 个动作）；只采集受试者口头作答（5 轮实际复述 + 厨房物品词语），患者原录音与语音转写（STT 接口预留，示例转写）同步评分端；不显示评分，暂存与提交给医生 | REQ-005／REQ-008 |
| `mes-form-scored.html` | **MES 评分端（scored）**：按 H8 原表逐项记录 148 字段——N1–N3 学习（句子 `[李][小明]有[2只][灰色]的[小狗]，住在[永安][县][河西][镇][58号]`，10 个方括号要点 0/1、回合得分 0–10、实际复述，句子朗读 TTS 预留）；厨房物品流畅性（`mes.fluency.words` 30 秒按序文本列表 TEXTS，含「确认无作答词（空列表 []）」勾选；得分 0–10，按词数填入参考分）；拍指（1）矛盾刺激（序列 `1-1-2-1-2-2-2-1-1-2-1-2-2-1-1`，应答取反）与（2）敲-不敲（序列 `1-2-1-2-1-1-2-2-1-1-2-1-2-1-2`，1→1、2→0）：主试敲击／应答参考／受试者敲击（明确未敲记 0）／是否错误（正确／错误人工标记），耗时秒数，按受试者应答填入参考判定、按错误数填入参考分（10−错误数，最低 0）；N4 短延迟回忆、N5 长延迟回忆；手指结构（5 动作×左右手各 2 次观察 RECORDS `{attempt, observation}` 与 2/1/0 评分；MAT-018：左右手、两次尝试与无法完成状态独立保存，按 10 项评分填入参考分）；MES 总分 0–100（按 9 部分得分填入参考总分；界值：所有教育程度 75 分，按原表记录，仅参考提示）；显示患者原录音与转写；参考值按钮仅界面辅助、人工可改、缺项留空不自动补 0；接口预览、暂存草稿、提交复核，staff_mmse 只读 403、li 404 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `mes-review.html` | **MES 复核端（review）**：仿 `mmse-review.html`／`moca-review.html` 复核报告——患者基本信息（MES 界值 75 分，参考提示）；量表评分结果（学习回忆 N1–N3、短延迟 N4、长延迟 N5、厨房物品流畅性、拍指两项、手指结构、MES 总分共 8 项，是否同意与问题是什么，点击项目查看提交快照：要点 0/1 与回合得分、实际复述与患者原录音、拍指 15 拍应答与判定、手指结构左右手观察与评分、各部分得分与总分）；评分复核情况；认知能力分析（记忆／执行／语言流畅性／手指结构）；综合复核意见；后续建议；复核人员签字；提交历史；审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |
| `cdr-form-patient.html` | **CDR（临床痴呆评定量表）患者端（访谈记录页：知情者 + 受试者问题都在本页）**：明确区分两类回答人——**第一部分 知情者访谈（知情者：家属／照护者）**：原表第 1–4 页 6 段（记忆第 1–15 题、定向第 1–8 题、判断与解决问题第 1–6 题、社会活动第 1–12 题、家务与爱好第 1a–5 题、个人生活自理 4 项 × 0–3）逐题作答（单选/开放文本/补充说明），自动汇总为 6 段知情者访谈记录 TEXT（`cdr.inf.*_record`，≤1000，可人工修改，也可「按所选答案重新生成记录」）；**第二部分 受试者访谈（受试者：本人）**：记忆（2a/2b 一周内／一月内事件复述、第 3 题姓名地址最多三遍即时复述、第 10 题延迟回忆）、定向 8 题、判断和解决问题 9 题——只记录受试者原始回答（原话，本地记录 `cdr-t005-subject-raw-v1` / 共享快照 `subjectRaw`），不显示编码与评分；提交后同步评分端（知情者记录经统一接口 `changes` 写入；患者端提交不改写记录状态） | REQ-005／REQ-008 |
| `cdr-form-scored.html` | **CDR 评分端（scored，只做判定）**：一、知情者访谈记录（6 段只读展示，作为六域评分/病情判断依据）；二、受试者访谈判定（逐题对照患者端「受试者回答」选择是否正确：2a/2b 0/0.5/1，定向 8 题与计算 3 题 1 正确／2 不正确，相似性/区别/判断按原表编码，自知力 1/2/3，“河流……运河”仅 0/2；第 3 题按 `trial-1/2/3` 勾选正确成分、零项正确 `ANSWERED []`、未施测留空；第 10 题延迟回忆同理；写入 `cdr.subj.*`，EDIT 级）；三、六域评分（根据知情者与受试者回答进行病情判断，0/0.5/1/2/3，附 p8 记分表各分值描述与对应知情者访谈记录参考，requiresAssess）；四、CDR 整体评分（附 p7 五条原则，人工判定，不自动计算）；五、CDR-SB（六域得分算术和 0–18 步长 0.5，DERIVED 只读）；演示账号 zhang／staff_mmse（无 ASSESS：受试者访谈判定可填，六域与整体只读，绕过写入 403）／li 404；暂存草稿、提交复核 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `cdr-review.html` | **CDR 复核端（review）**：仿 `mmse-review.html` 复核报告——患者基本信息、量表评分结果（六域评分、CDR 整体评分、CDR-SB 共 8 项，是否同意与问题是什么；点击项目查看提交快照的知情者访谈记录、受试者访谈判定与患者端原始回答、整体评分原则、六域得分）、评分复核情况、认知能力分析、综合复核意见、后续建议、复核人员签字、提交历史、审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |
| `adas-form-patient.html` | **ADAS-Cog（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表）患者端**：面向患者的互动式作答——① 第 1 项单词回忆 3 试：点击「朗读本试单词」触发类短视频逐词闪现（每秒 1 词，可同时逐词语音朗读），展示结束后画面变为空白且不显示任何词语，患者通过语音输入（STT 预留）或填空回忆；回忆文本自动回写逐词「是／否」与轮次错误数供医生参照（人工评分不变）；② 第 2 项命名 17 项（12 个物品图 + 线索、5 个手指高亮图 + 线索），语音/填空作答；③ 第 3 项指令 5 步：分步医生指令 + 「朗读题目」+ 相册上传视频或摄像头录制视频；④ 第 4 项结构性练习：4 幅图 + 每幅图后仿 MMSE 2.30 的备忘录画布（鼠标/手指绘画、撤销、清空）；⑤ 第 5 项意向性练习：完整指令 + 语音播报 + 相册上传/摄像头录制视频；⑥ 第 6 项定向：仿 MMSE 2.1 定向力格式 8 问（朗读 + 语音/填空）；⑦ 第 7 项单词辨认保留 3 试×24 词逐词「是／否」（目标词 36 项写入统一接口，干扰词仅本地记录）；第 8–12 项不在患者端显示（仅在医生端与复核端展示）；不显示评分与总分，暂存与提交给医生 | REQ-005／REQ-008 |
| `adas-form-scored.html` | **ADAS-Cog 评分端（scored）**：按原表第 1–5 页逐项记录 20 个定义字段（occurrence 展开 88 项）——第 1 项 3 试×10 词 是/否 + 每试未能回忆单词数 + 单词回忆得分（NUMBER 0–10）；第 2 项 17 项命名对/错（0–2→0、3–5→1…15–17→5）；第 3 项 5 步指令；第 4 项 4 幅结构图（圆／十字框／菱形／立方体，SVG；未作图/描图/部分图形/文字代替记 5 分）；第 5 项 5 步意向性练习；第 6 项 8 问定向（原表第 3 页）；第 7 项 3 试×24 词 是/否（12 目标词/试写入统一接口，干扰词仅本地记录）+ 每试回答错误目标单词数 + 单词辨认得分（NUMBER 0–12）；第 8–12 项 0–5 总体评分（0=无…5=重度）；同步展示患者端第 1–7 项提交内容（单词回忆文本、命名回答、指令 5 条视频、结构性练习 4 幅画图、意向性练习视频、定向 8 问回答；本地演示从共享快照回读）；派生三轮错误对照均值、ADAS-Cog 总分（0–75，含第 12 项，两位小数）与对照总分；参考值按钮仅界面辅助、人工可改、缺项留空；页末为原表第 17 页「研究者签名与评估日期」；接口预览、暂存草稿、提交复核，staff_mmse 只读 403、li 404 | REQ-005／REQ-007／REQ-008／REQ-009 |
| `adas-review.html` | **ADAS-Cog 复核端（review）**：仿 `mmse-review.html` 复核报告——患者基本信息（原表表头、0–75 总分说明）；量表评分结果（第 1–12 项分项得分与 ADAS-Cog 总分、对照总分，是否同意与问题是什么，点击项目查看提交快照：逐词是否、轮次错误数、第 2–6 项逐项对/错与参考图形、第 8–12 项所选评分选项、第 1–7 项患者端提交内容（回忆文本、命名回答、指令视频、画图、意向性视频、定向回答））；评分复核情况；认知能力分析（记忆／语言／执行与结构／定向／注意）；综合复核意见；后续建议；复核人员签字；提交历史；审计轨迹与复核结论（通过前完成清单；退回弹窗原因必填，空白 422；无 REVIEW 403；重复复核 409） | REQ-009／REQ-002 |
> AVLT 复核端按 `mmse-review.html` 的复核报告结构组织：一、患者基本信息；二、量表评分结果（逐维度得分、是否同意与“问题是什么”，点击维度可查看提交快照的词标记／实际复述／再认判断）；三、评分复核情况；四、认知能力分析；五、综合复核意见；六、后续建议；七、复核人员签字（手写签字板）；随后为提交历史、审计轨迹与复核结论（通过前需完成清单，退回需填写原因）。评分端「评分说明与表头得分（H3）」置于 N7 之后、量表总提交之前。
>
> **统一接口模式**：三个 AVLT 页面引入 `assets/avlt-api.js`，当 URL 带 `recordId`（复核页另带 `submissionId`，可选 `patientId`、`assessedAt`）时按 `docs/week1/api.md` 统一接口工作——`GET /api/scale-records/{recordId}`（含 `effectiveActions`、`editableFieldIds`）、`GET .../configuration`、`PATCH .../answers`（`expectedRevision` + `changes`，`TEXTS` 以字符串数组提交）、`POST .../submissions`、`GET .../submissions/{submissionId}`、`POST .../submissions/{submissionId}/review`（`APPROVE` 不携带 reason，`RETURN` 携带去除首尾空白后的 1–1000 字符 reason）；未带 `recordId` 时保持本地演示（`localStorage` 共享提交快照与患者录音）。
>
> AVLT 词表、指导语、字段 ID 与规则版本取自 `resources/scales/avlt-v1.json`（AVLT v1，`ad-course-avlt-v1`，110 字段）与 `docs/week1/field-dictionary-t010.csv`；题面与节点取自 SRC-01 p16 H3、SRC-04 p3「H3. A VLT-H」。三个页面共用 `assets/avlt-data.js`、`assets/avlt-form.js`（患者端／评分端）、`assets/avlt-review.js`、`assets/avlt-form.css`（外壳沿用 `mmse-form.css`），表单与复核页通过浏览器 `localStorage` 共享提交快照。

>
> **BNT（波士顿命名测验）模板**：三端页面与 MMSE / AVLT 同外壳同格式，共用 `assets/mmse-form.css`；新增 `assets/bnt-data.js`（30 题、121 字段、原表提示词 `hint` + AI 深入提示词 `hint2`、辨认三选项及原标、题卡 `bnt.card_NN` 来源）、`assets/bnt-api.js`、`assets/bnt-form.js`、`assets/bnt-review.js`、`assets/bnt-form.css`（仅 BNT 补充样式）与 `assets/cards/bnt.card_02–60.jpg`（30 张命名图卡，取自 `2.量表模板.pdf`（SRC-02）第 1–30 页并经 OpenCV 裁剪线稿、去外侧页码；54/57 仍为索引「暂绑定、待 QA 复核」）。字段与题图来源为 `docs/week1/field-dictionary-t010.csv`（BNT 121 字段）、`docs/week1/resource-index-t010.csv`（30 张图卡），规则版本 `ad-course-bnt-v1`（`resources/scales/bnt-v1.json`）。
>
> BNT 交互摘要：① **提示逐层推进**——先选择「是否需要提示 1（原表提示词）」，选需要后才显示第 1 层提示词与作答；随后才出现「是否需要提示 2（深入提示词）」，选需要后才显示第 2 层 AI 深入提示词与作答；患者端不可添加/删除提示记录（固定两层只读提示词），第 1 层选不需要则两层收起、第 2 层选不需要仅保留第 1 层（旧值 `NOT_APPLICABLE`、退出 `changes`）；② **选择辨认**同样先选是否需要，再按原顺序三选项（含原标，仅溯源）选择；③ 患者端填空旁有 MMSE 同款「语音输入」（`.mmse-voice-btn.mmse-wx-voice-btn` + `.mmse-voice-info.mmse-wx-voice` + `.mmse-stt`，`BNT.SPEECH.stt` 预留，当前示例转写回填）；④ **评分端对患者内容只读**并从患者端读取（本地演示：患者端写入 `bnt-t028-patient-answers-v1`，评分端读取回显；API 模式读记录 `answers` 且 `changes` 仅提交本人可写字段），医生只填按阶段人工判定与 BNT 人工总分；⑤ **复核端显示选择辨认的所选答案**（评分结果表「所选答案：…」、明细折叠汇总「选择辨认：…」与展开「所选答案：「…」」），并说明**提交快照**用途（提交时冻结的只读答卷副本，用于复核核对、退回留痕、历史版本回读与审计）；⑥ 进度侧栏与底部操作栏不吸顶/吸底（`bnt-form.css` 覆盖 `.aside`/`.form-actions` 为 `static`，窄屏进度栏排在表单之后，接口预览默认收起），不遮挡题目与表格。
>
> BNT 统一接口模式：`assets/bnt-api.js` 在 URL 带 `recordId`（复核端另可带 `submissionId`、`patientId`、`assessedAt`）时按 `docs/week1/api.md` 工作——`GET .../configuration`、`GET /api/scale-records/{recordId}`、`PATCH .../answers`（`expectedRevision` + `changes`；BNT 全部字段含 `judgement` 与 `bnt.total_score` 按当前配置均非 SCORE 型，统一走 `changes`：`TEXT` 字符串、`RECORDS` 对象数组、`CHOICE` 选项文字、`INTEGER` 整数、无法完成 `UNABLE_TO_COMPLETE + null`）、`POST .../submissions`、`GET .../submissions/{submissionId}`、`POST .../submissions/{submissionId}/review`。**记录详情不含 `submissionId`**：提交后取 `POST /submissions` 响应，复核端缺省按 `GET /api/patients/{patientId}/assessments` 的 `items[].records[].latestSubmissionId` 定位当前快照；`RETURNED` 读取详情 `returnReview {reason, reviewedBy}`；复核 `APPROVE` 不带 reason/selectedOccurrenceKey，`RETURN` 去空白后 1–1000 字符（客户端预校验与服务端 `path:"reason"` 文案一致）；写请求取 `GET /api/auth/csrf` 并携带 `X-XSRF-TOKEN`。未带 `recordId` 时保持本地演示（`localStorage` 共享快照 `bnt-t028-shared-v1`、患者作答 `bnt-t028-patient-answers-v1`）。
>
> BNT 自测：`tests/`（`test-bnt2.mjs` 交互 97 项、`test-cards.mjs` 图卡 16 项、`test-api.mjs` 真实接口契约 28 项、`test-conditions.mjs` T-028 显示条件与 T-024 附件 28 项，运行方式见 `tests/README.md`）；验证记录见 `docs/testing/t028-bnt-templates.md` 与 `docs/testing/t028-conditions-attachments.md`。T-028 显示条件已落地（BE1 PR #59 并入 main）：`bnt-v1.json` 追加每题 `cue_needed`/`recognition_needed` 控制项（60 项）与 60 条 `when`，真实接口模式患者端按控制项提交布尔控制项（`cueNeed` 映射 `cue_needed`，`cueNeed2` 仍为第 2 层提示的界面细分），评分端/复核端只读回显并将 `NOT_APPLICABLE` 映射为「不需要」；患者录音经 `assets/complex-attachment.js` 接 T-024 附件接口并按失败类型提示。已知待确认：AI 深入提示词 `hint2` 待 QA／临床复核；`judgement`/`total_score` 当前按非 SCORE 型走 `changes`（若改 RATING/SCORE 再迁 `scoreChanges`）；RECORDS 对象结构与总分口径（D06–D09）待定稿；54/57 题图暂绑定待 QA；T-024 音频附件与复杂表关联字段待后端补齐。
>
> **MoCA-B 说明**：字段 ID、选项、规则版本取自 `resources/scales/moca-b-v1.json`（MOCA-B v1 / `ad-course-moca-b-v1`，97 字段）与 `docs/week1/field-dictionary-t010.csv`；指导语与评分口径取自 SRC-04 p10–12「H15」；题面与图卡取自 SRC-01 p29–30 与 MoCA 模板 p1（患者端即刻回忆保留说明与医生录音（按第一遍→第二遍顺序每遍仅可播放一次，不显示词语），两遍均提供填空＋患者语音录音作答；词语流畅性只保留 1 分钟计时器和语音录入（开始录音即自动计时，重新录音会重置计时）；命名与定向的录音按钮位于填空最上方；延迟回忆不显示目标词，多选提示改为 5 道三选一选择题（选择结果写入 `recall.choice.word_0X.mark` 并同步到评分端）；命名、定向、流畅性与注意（白底／黑底朗读）均提供患者语音录入并同步到评分端／复核端；动物图、重叠物品图卡、白底／黑底数字阵列直接取自 MoCA 模板 p1，已裁剪为 `assets/moca-animal-1..4.png`、`assets/moca-overlap.png`、`assets/moca-attention-white.png`、`assets/moca-attention-black-1/2.png`；执行功能连线按 SRC-01 p30 第一题还原为可交互 SVG：每个数字／点阵方框四边各有一个连接点，支持依次点击两个连接点或按住拖动连线，点击连线可删除，并可撤销／清空；连线结果同步到评分端与复核端直接显示）；评分端与复核端相应显示即刻回忆两遍的医生录音播放状态、填空回答与患者原录音，命名／定向／流畅性／注意的患者原录音，延迟回忆多选提示将患者端五道选择题原题与患者选择静态显示，后跟逐题「判断正误」（正确／错误）部分；词语流畅性在评分端与复核端只保留一段患者录音及语音转写，配合计数 N 与得分；复核端新增「即刻回忆（两遍，不计分）」面板，维度弹窗补充动物图与完整重叠物品图卡。三个页面共用 `assets/moca-data.js`、`assets/moca-api.js`、`assets/moca-form.js`（患者端／评分端）、`assets/moca-review.js`、`assets/moca-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时与 AVLT 一样启用 T-012 统一接口，否则为本地演示（`localStorage` 共享提交快照与患者录音）。

> **VFT 说明**：字段、类型与规则版本取自 `resources/scales/vft-v1.json`（VFT v1 / `ad-course-vft-v1`：`vft.period_1–4.words` 为 TEXTS，allowEmpty／allowUnable／requiresAssess，publicCode `animals[seconds_xx_xx].words`；`vft.total_score` 为 INTEGER 0–500，allowUnable／requiresAssess，publicCode `correct_count`）与 `docs/week1/field-dictionary.csv`（`field-dictionary-t010.csv`）；指导语与教育分层参考节点取自 SRC-04 p3 H4，四个 15 秒时段取自 SRC-01 p16 H4。三个页面完整对齐 MoCA-B「六、词语流畅性」的格式：患者端只保留 1 分钟计时器与语音录入（点击「语音输入」开始录音并自动计时 1 分钟；停止录音则计时暂停，重新录音重置为 01:00；不填空、不分时段、不显示评分）；评分端只保留患者原录音、整段录音转文字与人工总分 `vft.total_score`（INTEGER 0–500，按原表记录，不自动合计；重复词与类别边缘项由评定者核定 MAT-T010-02）；复核端只显示患者一整段录音、整段录音转文字与人工总分（维度仅「词语流畅性（动物）· 人工总分」一项）。三个页面共用 `assets/vft-data.js`、`assets/vft-api.js`、`assets/vft-form.js`（患者端／评分端）、`assets/vft-review.js`、`assets/vft-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时启用 T-012 统一接口，人工总分通过 `changes` 写入（`vft.total_score` 需 ASSESS），否则为本地演示（`localStorage` 共享提交快照与患者录音 `vft-t005-patient-voice-v1`）。接口对齐说明见 `docs/testing/t028-vft-interface-notes.md`。

> **LOGICAL-MEMORY（逻辑记忆测试）说明**：字段 ID、类型、范围与规则版本取自 `resources/scales/logical-memory-v1.json`（LOGICAL-MEMORY v1 / `ad-course-logical-memory-v1`，73 字段：TEXT 18、INTEGER 55，全部 requiresAssess）；故事正文、25 个故事单元与 8 个主题单元的评分原则取自 SRC-01 p21–22 与 SRC-04 操作说明核对结果；正式得分只取延时故事单元（25 分），主题单元为专业观察记录、不计入正式得分，受教育年限节点（≥16 年 ≤8、8–15 年 ≤4、≤7 年 ≤2）取自 SRC-01 p22 页脚；“看电视/看老电影”措辞冲突保留原话与人工分（D13–D14）。三个页面共用 `assets/lm-data.js`、`assets/lm-api.js`、`assets/lm-form.js`（患者端／评分端）、`assets/lm-review.js`、`assets/lm-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时启用 T-012 统一接口（全部字段通过 `changes` 写入：TEXT 去空白非空 ≤2000、INTEGER 为配置范围内整数，`occurrenceKey` 取 `GET /configuration`），否则为本地演示（`localStorage` 共享提交快照与患者录音；故事单次播放状态存 `lm-t005-story-played-v1`）。

> **STT 说明**（文件名用 `stt-*`，对应 `resources/scales/stt-v1.json` 的 `stt.*` 字段；原表 H6「形状连线测试（shape trailing test, STT）」）：字段 ID、类型、合法值与规则版本取自 `resources/scales/stt-v1.json`（STT v1 / `ad-course-stt-v1`，10 字段：四阶段 `elapsed_seconds` 为 INTEGER 0–86400（duration，publicCode `a_practice_elapsed`／`a_test_elapsed`／`b_practice_elapsed`／`b_test_elapsed`）、STT-B 两阶段 `prompt_count` 为 INTEGER 0–999、四阶段 `observation` 为 TEXT；全部 allowUnable／requiresAssess，不计分，无 required）与 `docs/week1/field-dictionary-t010.csv`；指导语、提示口径与年龄分层 -1.0SD 节点取自 SRC-04 p4–5 H6（STT-A 50–59 岁 70 秒／60–69 岁 80 秒／70–79 岁 100 秒；STT-B 180／200／240 秒；异常值是指大于等于节点，仅比较相应 A／B 正式耗时，练习值用于留痕 MAT-017）；四张题图按 SRC-01 p17–20 H6 原图位置还原为 SVG 图板（`assets/stt-data.js` 中的 `BOARDS`，节点坐标取自原图，STT-B 练习与正式测验含同数字干扰图形）。患者端执行四个阶段（首次点击数字即自动计时 + 顺序点击连线 + 点错提示 + 无法完成），不显示评分；评分端直接显示患者端耗时与连线后的题图（连线叠加在题图上），留给医生评定记录 10 个字段；复核端参照 MMSE／VFT 复核报告，点击项目可查看题图与患者端施测结果。三个页面共用 `assets/stt-data.js`、`assets/stt-api.js`、`assets/stt-form.js`（患者端／评分端）、`assets/stt-review.js`、`assets/stt-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时评分端与复核端启用 T-012 统一接口（10 个字段全部经 `changes` 写入，无 `scoreChanges`；`TEXT` 观察去首尾空白、空白视为未填、≤2000 字符；`occurrenceKey` 取 `GET /configuration`），否则为本地演示（`localStorage` 共享提交快照；患者端施测过程存于 `stt-t005-patient-trace-v1`，供评分端与复核端读取）。接口核对见 `docs/testing/t028-stt-interface-notes.md`。

> **MES 说明（H8 记忆与执行功能量表）**：量表名称取自原表「H8. 记忆与执行功能量表（memory and execution scales，MES）」；字段 ID、类型、范围、选项与规则版本取自 `resources/scales/mes-v1.json`（MES v1 / `ad-course-mes-v1`，148 字段：INTEGER 102／TEXT 5／TEXTS 1／CHOICE 30／RECORDS 10；全部 requiresAssess）与 `docs/week1/field-dictionary-t010.csv`；句子要点、拍指序列、手指动作、评分口径与界值取自 SRC-01 p23–24 H8 与 SRC-04 p5–6 H8。三个页面共用 `assets/mes-data.js`、`assets/mes-api.js`、`assets/mes-form.js`（患者端／评分端）、`assets/mes-review.js`、`assets/mes-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时启用 T-012 统一接口，全部字段按当前配置均非 SCORE/RATING 型，统一经 `changes` 写入（`mes.total_score` 等 requiresAssess 字段需 ASSESS），否则为本地演示（`localStorage` 共享：草稿 `mes-patient-final-record-v1`／`mes-t005-scored-record-v1`、共享快照 `mes-t005-shared-record-v1`、患者录音 `mes-t005-patient-voice-v1`）。演示要点：① 句子 `[李][小明]有[2只][灰色]的[小狗]，住在[永安][县][河西][镇][58号]`（10 个要点完全正确 1 分、次序颠倒不扣分、非要点不计分；N1–N3 均学习，第三次结束时提醒稍后回忆）；② 厨房物品流畅性 30 秒全部记录，正确举例一个 1 分、封顶 10 分；③ 拍指矛盾刺激应答取反、敲-不敲 1→1 与 2→不敲（0），各 15 拍，满分 10 分每错扣 1 分扣完为止；④ 手指结构 5 动作×左右手各 2 次尝试（第二次仅实际实施时记录），2 分=首次正确／1 分=第二次正确／0 分=两次均错，单手无法施测保留另一侧、缺项时暂缓自动汇总（MAT-018）；⑤ 界值：所有教育程度 75 分（按原表记录，仅参考提示，异常判定由复核者核定）；⑥ 参考值按钮（按要点／词数／应答／错误数／左右手评分／各部分得分填入）仅为界面辅助，人工可改、缺项留空不自动补 0；⑦ 复核演示快照 N1=7、N2=9、N3=10、N4=8、N5=7、流畅性=8、矛盾刺激=9、敲-不敲=8、手指结构=16、MES 总分=82。接口对齐说明见 `docs/testing/t028-mes-interface-notes.md`。

> 三个 MMSE 页面共用 `assets/mmse-form.css`（含 FE1 PR #24 分支 `t004.css` 登录页／工作台设计系统）、`assets/mmse-data.js`（H2 题项与字段 ID 公共数据、语音接口预留）以及 `assets/mmse-form.js`（表单两版本）／`assets/mmse-review.js`（复核页），可独立双击打开、不依赖其他原型文件；量表题项文字与题图取自 SRC-01 p14–15 H2，字段 ID、合法值与规则版本取自正式字段总表（`ad-course-mmse-v1`）。
>
>
> **CDR 说明（临床痴呆评定量表，Clinical Dementia Rating）**：字段 ID、类型、选项、遍次与规则版本取自 `resources/scales/cdr-v1.json`（CDR v1 / `ad-course-cdr-v1`，35 字段：TEXT 6／CHOICE 27／CHOICES 1（3 个遍次）／DERIVED 1）；访谈提纲、六域评分表（p8 记分表）、整体评分原则（p7）与 CDR-SB 口径取自 SRC-05《5.CDR.pdf》第 1–8 页，并按 `docs/week1/field-dictionary-cdr-adas-notes.md`（MAT-T011-02／03／04）与后端 `ScaleRules.deriveCdr`／`check_t017_mysql.py` 的 CDR 场景核对。**三端分工**：① 患者端把**知情者与受试者两类问题都放在本页**并明确区分——知情者（家属／照护者）6 段逐题作答后自动汇总为 6 个 TEXT 记录（≤1000，经 `changes` 写入），受试者（本人）只记录原始回答（原话，本地/共享非字段数据，供评分端对照）；② 评分端只做判定——受试者访谈判定（`cdr.subj.*`，EDIT 级，经 `changes` 写入，26 项原答中的 20 项必填）＋ 六域评分与 `cdr.global`（requiresAssess，需 ASSESS，无 ASSESS 的 staff_mmse 写入 403）；③ `cdr.subj.name_address_repeat` 按 `trial-1/2/3` 独立保存（`strictOrder` 升序、零项正确 `ANSWERED []`、未施测 `UNANSWERED null`），`cdr.sb` 由服务端按六域得分求和（`scores` 回读，客户端不写）；CDR 整体评分保留人工判定，不写“取六域众数/平均”算法。三个页面共用 `assets/cdr-data.js`、`assets/cdr-api.js`、`assets/cdr-form.js`（患者端／评分端）、`assets/cdr-review.js`、`assets/cdr-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时启用 T-012 统一接口，否则为本地演示（`localStorage` 共享：草稿 `cdr-patient-final-record-v1`／`cdr-t005-scored-record-v1`、共享快照 `cdr-t005-shared-record-v1`、受试者原始回答 `cdr-t005-subject-raw-v1`）。演示要点：① 患者端含「知情者回答」「受试者回答」角色标签与两部分标题；知情者 6 段（55 道题，含个人自理 4×0–3）逐题作答自动汇总、可人工修改与重新生成；受试者 20 项必填原始回答；患者端必填 26 项（6 段记录 + 20 项原始回答）；② 评分端只读展示知情者记录；受试者访谈判定 20 项必填 + 第 3 题已施测遍次，逐题显示「受试者回答（患者端原始记录）」与「医生判定」；六域评分块可展开对应知情者访谈记录作参考；③ 复核演示快照：第 3 题 trial-1 零项正确 []、trial-2 [1,2]、trial-3 未施测，延迟回忆 []，六域 0.5/0/0.5/0/0.5/0 → CDR-SB 1.5，整体评分 0.5 可疑痴呆（对齐 MAT-T011-03 示例与后端测试场景），弹窗同时显示医生判定与患者端原始回答。
>
> **ADAS-Cog 说明（阿尔茨海默病评价量表－认知分表，第 1 套；又称阿尔茨海默病评估量表认知分量表）**：字段 ID、类型、范围、选项、occurrence 与规则版本取自 `resources/scales/adas-cog-v1.json`（ADAS-Cog v1 / `ad-course-adascog12-v1`，20 个定义字段，按 occurrence 展开 88 项；对齐 `docs/week1/api.md` §3.8 与后端 `ScaleRules.deriveAdas`）；题面、量表名称、表头／页脚、指导语「1-7 项请研究者向患者提问，8-12 项请研究者根据对患者之前的表现作评定」、词表、评分标准与第 3 页 4 幅结构图取自 SRC-06《6.ADAS-cog.pdf》第 1–5 页（原量表第 13–17 页，共 76 页）。三个页面共用 `assets/adas-data.js`、`assets/adas-api.js`、`assets/adas-form.js`（患者端／评分端）、`assets/adas-review.js`、`assets/adas-form.css`（外壳沿用 `mmse-form.css`）；URL 带 `recordId`（复核页另带 `submissionId`）时启用 T-012 统一接口，否则为本地演示（`localStorage` 共享：草稿 `adas-patient-final-record-v1`／`adas-t005-scored-record-v1`、共享快照 `adas-t005-shared-record-v1`）。页面按仓库前端挂载在 `/mmse-prototype/adas-form-patient.html`、`adas-form-scored.html`、`adas-review.html`（Vite `:5173` 静态挂载，接口走同源 `/api` 代理到后端 `:8080`，默认 `AD_SCALE_API_TARGET=http://127.0.0.1:8080`），URL 参数为 `recordId`／`submissionId`／`patientId`／`assessedAt`。
>
> 字段与口径要点：① 12 项人工评分：`adas.word_recall`（NUMBER 0–10）、`adas.naming`、`adas.commands`、`adas.construction`、`adas.ideational`、`adas.orientation`（0–8）、`adas.word_recognition`（NUMBER 0–12）、`adas.recall_instructions`、`adas.spoken_language`、`adas.word_finding`、`adas.comprehension`、`adas.attention`（均 INTEGER 0–5），全部 `requiresAssess`；② 第 1 项逐词作答 `adas.word_recall.word_response` 按 30 个 occurrence（`trial-1-item-01`…`trial-3-item-10`，CHOICE `1=是/0=否`）保存，每轮错误数 `adas.word_recall.trial_errors` 按 `trial-1/2/3`（INTEGER 0–10）；第 7 项 `adas.word_recognition.word_response` 按 36 个 occurrence（每试 12 个目标词，按本试源表出现顺序编号）保存，每轮错误数 `adas.word_recognition.trial_errors`（INTEGER 0–12，只统计目标词答“否”）；③ 派生 `adas.word_recall.reference_mean`、`adas.word_recognition.reference_mean`、`adas.total`（第 1–12 项之和，含第 12 项，按原始精度求和后四舍五入保留两位小数，0–75）与 `adas.reference_total`（其余 10 项 + 第 1、7 项三轮原始错误数均值）为 DERIVED，界面实时计算展示，不写入 `changes`；④ 第 2–6 项逐项对/错、第 7 项干扰词与第 4 项“未作图等”为原表中间记录，仅在本地演示保存（`localOnly`），不进入统一接口（配置只含上述 20 字段／88 项）；⑤ 原表第 1 页项目表仅列「定向 0–8 分」，第 3 页含 8 问与「记录错误项目总数」评分口径，已在评分端补齐（疑点 #1）；第 9、12 项原文措辞照录（疑点 #2–#4）。**接口对齐**：`adas-cog-v1.json` 未开放 `allowUnable`（后端 `MmseFields.Field.answerStates` 仅 `ANSWERED`／`UNANSWERED`），故本表不提供「无法完成」态、不发送 `UNABLE_TO_COMPLETE`；第 1、7 项 `NUMBER` 输入 `step=any`、最多 6 位小数（如 4/3 填入 `4.333333`），展示与派生总分按 HALF_UP 两位小数；`loadApiRecord()` 读取 `/configuration` 的 88 个展开项（`applyApiConfiguration`）核对 occurrence、`readOnly` 与 `applicable`，仅提交 `editableFieldIds` 基字段展开且未被配置标为只读／不适用的 occurrence；422 `fieldErrors` 在提示中带 `fieldId#occurrenceKey` 并回显字段错误。演示要点：评分端参考值按钮（按逐词作答填入每轮错误数、按三轮错误数填入参考分、按 17 项命名对/错映射、按 5 步指令／4 幅图／5 步意向性／8 问定向填入参考分）仅界面辅助，人工可改、缺项留空不自动补 0；复核演示快照第 1、7 项三轮错误数均为 5、4、4（均值 13/3≈4.33，人工核定分项 4.33），其余 10 项合计 9 分 → 人工总分 17.66、对照总分 17.67（MAT-020）。
>
> ADAS-Cog（12 项多轮矩阵）在 `软件工程表单` 另有独立字段字典（`ADAS_字段字典.csv` / `ADAS_疑点清单.csv`）；原型字段以上述 `resources/scales/adas-cog-v1.json` 与 `docs/week1/api.md` §3.8 为准，不重复造字段。
>
> **ADAS-Cog 患者端改造（第 1–7 项）**：患者端作答与媒体（`adas.patient.recall.trial-1…3` 回忆文本、`adas.patient.naming.<key>` 命名填空、`adas.patient.cmd.step1…5` 指令视频、`adas.patient.construction.fig1…4` 画图 dataURL、`adas.patient.ideational` 意向性视频、`adas.patient.orient.q1…8` 定向回答）为本地辅助字段（`localOnly`，不写入统一接口 `changes`），会随草稿与本地共享快照保存；患者端必填 74 项（回忆 3 + 命名 17 + 指令 5 + 画图 4 + 意向性 1 + 定向 8 + 单词辨认目标词 36）。单词回忆通过 `syncRecallDerived()` 按回忆文本自动回写 `adas.word_recall.word_response` 30 项与 `adas.word_recall.trial_errors` 3 项（文本含该词记「是」、否则记「否」），仅作医生评分参考；第 7 项单词辨认交互与字段写入保持不变。语音输入沿用 `ADAS.SPEECH.stt` 示例转写（后续接 faster-whisper）；视频/画布沿用 `mmse-form.css` 的微信式相册/拍摄与 `mmse-draw` 样式；命名物品图为内联 SVG（不显示目标词），手指图为五指高亮示意图。**三端同步**：第 8–12 项已从患者端移除，仅在评分端与复核端展示（评分端 12 项完整评分、复核端 12 项维度表与明细弹窗）；评分端与复核端按第 1–7 项回显患者端提交内容（回忆文本、命名回答、指令视频、画图、意向性视频、定向回答；本地演示从 `adas-t005-shared-record-v1` 读取，视频以 `assets/sample-video-25…28.mp4` 示例回放；真实接口模式仅回读统一接口字段）。复核演示快照同步补充患者端第 1–7 项示例作答。
>
> **按《复杂表说明》（2026-12-16）补充的交互**：① 每道题保留原文字并加“朗读题目”按钮（文字转语音，当前用浏览器 `speechSynthesis`，接口 `MMSE.SPEECH.tts` 预留后续替换）；② 每题加“语音输入”按钮：录音后经预留的语音转文字接口 `MMSE.SPEECH.stt`（后续接 faster-whisper，当前返回示例转写）填入输入框辅助键盘填写；医生复核页展示已保存的患者语音与原始语音转文字内容，`MMSE.SPEECH.simplify` 预留 Agents 文字简化接口；③ 动作题 2.25–2.28 需上传执行视频，可“本地上传视频”或“申请摄像权限录制”；④ 临摹题 2.30 需上传图片，可“本地上传图片”或“申请拍照权限”；提交校验会检查评分／原答以及视频与图片是否已上传。

直接双击 `.html` 打开即可，无外部依赖、无需服务器。

---

## 2. 模拟 vs 接真实（必须明确标注）

| 行为 | 本原型状态 | 第二周 T-020 落点 |
|---|---|---|
| 题图/指导语展示 | 模拟（占位图） | 引用 `resources/scales/` 素材，按来源页码绑定 |
| 患者回答 / 评定者评分录入 | 模拟（浏览器本地） | 接 T-018 保存/读取接口，回答与评分**分表存** |
| 暂存草稿、刷新/重启回读 | 模拟 | 接后端草稿，刷新后回读 |
| 提交 / 通过 / 退回 | 模拟（点击切换） | 接 T-018 提交/复核/退回接口，落状态+审计 |
| 附件上传/回读 | 模拟 | 接附件接口 + 权限校验（BE2） |
| 缺失态、条件追问校验 | 模拟 | 后端同样校验（前端隐藏不能替代鉴权） |
| `effectiveActions`／`editableFieldIds` 与 `ASSESS`／`SUBMIT`／`REVIEW` 权限态 | 模拟（按约定构造响应） | 接 T-018 记录详情/保存/提交/复核真实响应，保存后重新读取刷新 |

> 规则：**浏览器变量演示 ≠ 后端保存成功**；未接真实存储的项在 `verification.md` 中写明“未验证”。

---

## 3. 给 FE1 的可复用普通组件（T-005 验收点：明确可复用组件）

以下组件 `complex-record/review/attachment` 均用到，FE1 可直接复用于普通表单 / SCD-Q9 / 查询页：

1. **量表分组 + 进度条**（`complex-record` 记录头）
2. **暂存草稿栏**（保存失败保留输入提示）
3. **五种缺失状态选择器**（未填 / 未查 / 不适用 / 无法完成 / 有效 0 分）
4. **字段级错误提示**（缺项 / 越界，定位到字段）
5. **状态徽标**（草稿 / 待复核 / 已通过 / 已退回）
6. **附件上传 / 失败 / 越权态**
7. **复核意见框 + 审计轨迹表**

---

## 4. 复杂记录字段建模（供 field-dictionary.csv）

复杂量表**不能把所有答案压成一个文本字段**。建议列（对齐 `软件工程表单\认知测试_字段字典.csv` 的 29 列）：

```
字段ID, 模块, 原题号, 源文件, PDF页码, 原题文本, 页面显示文本, 字段角色,
展示素材, 输入类型, 单位, 选项文字, 原始选项编码, 重复结构, 显示条件, 必填条件,
合法值, 错误提示, 信息提供者, 允许录入者, 评分者, 允许引用历史, 缺失状态,
参与计分, 计分依据, 材料版本, 确认状态, 整理人, 复核人
```

关键规则：
- **字段角色**区分：`受试者回答 / 评定者评分 / 计算结果 / 过程记录`
- **重复结构**：矩阵用 `动作×左右手`、`词×轮次` 等行列表达（如 `hand.f11_*_left`、`adas.recall.t1.*`）
- **缺失状态**：未填/未查/不适用/无法完成/有效 0 分；计算字段缺失时结果为空，**不按 0 分**
- **答案/评分/计算三分**：`*_answer`、`*_score`、`*_total`
- **计分依据**写清（如“正确 1 分 / 错误 0 分”“本试 10 词中答否的个数”）
- 每字段带 `材料版本 / 确认状态 / 整理人 / 复核人`

---

## 5. 复杂量表来源索引（原型每处题图/题组须能回指）

| 量表 | 来源 / 物理页 | 题型 | 关联素材 | 疑点 |
|---|---|---|---|---|
| MMSE | SRC-01 p14–15 | 定向/回忆/动作/图形临摹 | 交叉五边形 p15、闭眼卡 p15、实物 | p15 含阅读指令与临摹图 |
| AVLT | SRC-01 p16 | 多轮回忆/分类线索/再认矩阵 | 词表（只读） | N7 再认说明；D04 |
| VFT | SRC-01 p16 | 按时段记录词语 | 无图 | 计数规则；D05 |
| BNT | SRC-01 p16–17 + 量表模板 p1–30 | 题图命名/提示/辨认 | 30 张图卡 | D06–D09 |
| STT | SRC-01 p17–20 | A/B 练习+正式图+计时 | 连线图 p18–20 | D11–D12 |
| 逻辑记忆 | SRC-01 p21–22 | 即时/延时单元记录 | 故事（只读） | D13–D14 |
| MES | SRC-01 p23–24 | 多轮回忆/动作/专业评分 | 句子、手指动作要领 | D15–D17 |
| MoCA-B | SRC-01 p29–30 + MoCA 模板 p1 | 多题型+人工评分 | 视知觉/命名/注意图卡 | D18–D20 |
<tr><td>CDR</td><td>SRC-05 p1–8（5.CDR.pdf）</td><td>知情者+受试者两路访谈 / 六域评分 / 整体评分 / CDR-SB</td><td>无图（原表题目与记分表文字）</td><td>MAT-T011-02～04；D 疑点 2/6/8</td></tr>
| ADAS-Cog | SRC-06 p1–5（原量表第 13–17 页） | 词表回忆/辨认、命名、指令、结构临摹、意向性练习、定向、评定者 0–5 评分、总分 | 第 1 页项目表与词表；第 3 页 4 幅结构图（SVG 还原） | MAT-T011-01、MAT-020；疑点 1–14（第 6 项按第 3 页补齐 8 问） |

> CDR 三端模板（`cdr-form-patient.html`／`cdr-form-scored.html`／`cdr-review.html`）已按 T-011 字段字典与 `resources/scales/cdr-v1.json` 建立（见上方 CDR 说明）；ADAS-Cog（12 项多轮矩阵）在 `软件工程表单` 另有独立字段字典，其原型尚未建，字段归属以 T-011 为准，不重复造字段；ADAS-Cog 三端模板（adas-form-patient／adas-form-scored／adas-review）见上文 ADAS-Cog 说明，字段以 resources/scales/adas-cog-v1.json 为准。

---

## 6. 状态流转（以 T-012 `design.md §2`、`api.md` 为准）

```
草稿 ──提交(SUBMIT)──▶ 待复核 ──通过(REVIEW)──▶ 已通过
                        └──退回(REVIEW，原因去空白后必填)──▶ 已退回
                                                              │
                          ┌──保存修订(EDIT，保持已退回)────────┘
                          ▼
                        已退回 ──重新提交(SUBMIT，生成新 submissionId 快照)──▶ 待复核
```

- 家属可保存授权范围内的草稿/修订，但**不能正式提交或重新提交**（直接调用返回 `403 FORBIDDEN`）。
- 每次提交最多一条复核结论；旧快照及退回原因按授权可回读；重复复核返回 `409 STATE_CONFLICT`，过期修订号返回 `409 REVISION_CONFLICT`。
- 审计字段：操作人、时间、状态变化、退回原因、关键修改轨迹；提交人与录入人分别留痕。

接口（T-012 定稿，详见 `docs/week1/api.md`）：
- `GET /api/scale-records/{recordId}`：详情，含 `effectiveActions`、`editableFieldIds`、状态与修订号
- `GET /api/scale-records/{recordId}/configuration`：绑定版本的可见字段定义、条件与遍次键
- `PATCH /api/scale-records/{recordId}/answers`：原答 `changes`、人工评分 `scoreChanges`，共用 `expectedRevision`
- `POST /api/scale-records/{recordId}/submissions`：提交/重新提交（需 `SUBMIT`）
- `GET /api/scale-records/{recordId}/submissions/{submissionId}`：读取提交快照及复核结论
- `POST /api/scale-records/{recordId}/submissions/{submissionId}/review`：通过或带原因退回（需 `REVIEW`）
- `POST /api/attachments`、`GET /api/attachments/{attachmentId}`、`GET /api/attachments/{attachmentId}/content`：附件上传与按记录归属授权回读

### 6.1 权限与交互约定（落实 PR #19 FE2 回执、PR #23 UC-03）

- **权限驱动页面。** 前端按 `effectiveActions` 控制 `SUBMIT`／`REVIEW` 等按钮，按 `editableFieldIds` 控制输入框；人工评分与专业证据需 `ASSESS` 和字段授权。保存、提交或复核后重新读取详情刷新状态与权限定界。
- **MMSE 人工评分（UC-03）。** 医务账号 `staff_mmse` 对 `rec-01` 有 `READ` 和普通 `EDIT`、无 `ASSESS`：读取返回 `200`；后端对 MMSE 记录使用 `ASSESS` 而非 `EDIT`（`MmseService`：`editableFieldIds` 为空时 `effectiveActions` 仅含 `READ`），提交 `scoreChanges` 把 `mmse.item_01.score` 从 `1` 改为 `0` 返回 `403 FORBIDDEN`（`message: 当前账号无操作权限`），分值仍为 `1`、修订号不变、无评分变更日志。
- **不可见记录（404）。** 家属 `li` 未获该 MMSE 记录授权：读取和写入统一返回 `404 NOT_FOUND`（`记录不存在或不可见`），页面提示“无权访问或不存在”，不显示任何字段值。
- **评分写入与回读（UC-33）。** 评分通过 `scoreChanges` 写入，回读以 `answers` 与 `scores` 分列；实得 0 分为 `ANSWERED`／`0`，无法完成为 `UNABLE_TO_COMPLETE`／`null`；派生总分 `mmse.total_score` 由服务端生成，客户端不可写。
- **附件与复核。** 附件按目标记录归属授权，一期家属无附件操作权限；复核限获 `REVIEW` 的医生处理当前待复核快照，退回原因去除首尾空白后必填（1–1000 字符，`path: "reason"`），通过时不得携带非空 `reason`；修订保存保持 `RETURNED`，重新提交生成新快照。

### 6.2 与仓库前端对齐、摄像头镜像与返回入口

- **返回仓库前端界面。** 医生评分版／未评分版顶栏的返回／导航／退出指向仓库 `main` 的 `docs/week1/prototype/index.html?demo-signed-in=1&screen=<screen>`（医生工作台，`screen` 支持 `doctor-home`、`patients`、`evaluations`、`review-queue`、`care-plan`、`doctor-inbox`、`doctor-help`）与 `login.html`；`mmse-review.html` 返回 `screen=review-queue`（医生工作台「量表复核」审核者界面）；`mmse-form-patient.html` 返回 `docs/week1/prototype/patient.html#assessments`（患者端「我的评估」）。`docs/week1/prototype/` 已同步为仓库 `main` 的 T-004 多角色原型（与 GitHub 上同 SHA）；本地 `assets/app.js` 仅补了 `screen` 查询参数入口以直达对应页面，界面与仓库一致。
- **提交后跳转。** 医生评分版「审核后总提交」、复核页「通过复核／退回修改」、患者版底部「提交」成功后显示反馈与「返回…」按钮，并在约 1.2 秒后跳转到上述仓库前端界面（医生版 → 量表记录；复核 → 量表复核；患者版 → 我的评估）。
- **医生版合并题卡。** 医生评分版（`mmse-form-scored.html`）的即刻记忆 `2.11–2.13` 与延迟回忆 `2.19–2.21` 与患者版一致，分别合并为一张题卡：共用一个患者录音与录音转文字，三个评分项仍各自对应 `mmse.item_NN.score`（每项 1 分），校验、进度与接口载荷不变。
- **统一外壳（仅表单不同）。** `mmse-form-scored.html`、`mmse-form-unscored.html`、`mmse-form-patient.html` 与 `mmse-review.html` 共用同一外壳：左侧工作台导航栏、返回链接、页面标题与状态徽标、记录信息（患者/评估日期/记录编号/量表版本/状态/修订号/填报账号）、左侧主表单 + 右侧「填写进度 / 预估总分 / 章节链接 / 接口数据预览」侧边栏；各页仅主表单内容不同。复核页侧边栏显示提交快照的已评进度与 26/30 预估总分，章节链接定位到「二、量表评分结果」对应认知维度行。
- **患者版摄像头镜像。** `mmse-form-patient.html` 的摄像头预览按自拍视角镜像（`scaleX(-1)`），拍照输出与录制视频同步镜像，保证预览与保存结果一致。
- **后端接口核对（对照仓库 `main` 的 `MmseController`／`MmseService`／`MmseFields`）。**
  - 端点与状态码一致：`GET /api/scale-records/{recordId}`、`GET .../configuration`、`PATCH .../answers`（200）、`POST .../submissions`（新建 201／重放 200）、`POST .../submissions/{submissionId}/review`（新建 201／重放 200）、`POST /api/attachments`（201）、`GET /api/attachments/{attachmentId}[/content]`（200）。
  - 请求／响应字段已对齐：`expectedRevision`、`changes`、`scoreChanges`、`entry{fieldId, occurrenceKey, answerState, value}`；响应含 `recordId`、`scaleCode`、`scaleVersion`、`ruleVersion`、`status`、`revision`、`answers`、`scores`、`editableFieldIds`；提交返回 `recordId/submissionId/status/revision`，复核返回 `recordId/submissionId/reviewId/status/revision`；错误码与消息按 `MmseFailure`（403 `当前账号无操作权限`、404 `记录不存在或不可见`、409 `记录状态或提交对象不符`、422 `提交的数据未通过校验` 及 `fieldErrors[]`）。
  - 补练字段：`mmse.item_11–13.retries` 为 `TEXTS`（最多 5 行）且仅在 `mmse.item_NN.repeat_presented` 为 `ANSWERED(true)` 时适用；载荷已在首次填写 retries 时同时发送 `repeat_presented`。
  - **已知差异（原型演示保留，需 T-020/T-023/T-024 对齐）：** 后端 MMSE v1 无证据字段，v2（`MMSE_EVIDENCE`）只有 `mmse.item_30.evidence`（ATTACHMENT，PNG/JPEG，≤1 MiB，最多 8 份，需 `ASSESS_EVIDENCE`），**不支持动作题视频**；患者版提交在真实后端需要医务人员 `SUBMIT` 且 30 项评分必填，患者／家属账号直接提交会返回 `403`／`422`，正式接入需按角色与量表配置另行约定；复核报告的一至七节与签字为原型 UI，`review` 接口仅接收 `expectedRevision`、`decision`、`reason`。

### 6.3 T-020 调整（二处）

1. **MMSE 连续减 7（2.14–2.18）合并组。** 四个 MMSE 页面中 2.14–2.18 合并为「连续减 7」一组，组头只显示并朗读一次完整指导语（含“直到我说‘停’为止”），由医生口头说停；医生端（评分版与未评分版）保留「第 1 次得数」到「第 5 次得数」五个输入格，按顺序记录受试者实际报出的数并逐项评分（第 1 次按 100−7 判定，之后按受试者上一次实际报出的数再减 7 判定，例如先报 90、再报 83 则第一步 0 分、第二步 1 分）。医生提前结束时已记录的照常保存，剩余项留空暂存草稿；整份填完才提交复核。**患者版**（`mmse-form-patient.html`）将连续减 7 合并为一道题：患者从 100 开始连续减 7 直到算完，使用一个回答框，可点击「语音输入」录音（转写示例 `93、86、79、72、65` 自动填入）也可用键盘输入；同一回答同步到 2.14–2.18 五个字段。
2. **保存并继续 / 提交复核。** 各节「提交本节」改为「保存并继续」（保存当前进度并可继续填写下一节，不再锁定本节，也不强制本节填完）；整份量表的提交按钮为「提交复核」（有提交权限时；已退回记录为「重新提交」）。
3. **医生端三步指令仅保留视频。** `mmse-form-scored.html` 与 `mmse-form-unscored.html` 的 `2.26–2.28` 删除患者录音（音轨/转写）、文字输入与语音输入，只保留患者执行视频；评分版保留逐项评分，未评分版仅上传/查看执行视频（进度与校验改为按视频是否已上传计）；患者版 `mmse-form-patient.html` 不变。
4. **退回后修改链路。** 复核页医生在待复核时点「退回」，在弹窗填写退回原因并「确认退回」（空白或超 1000 字符按 422 拦截）；系统写入共享记录状态。录入方重新打开同一份 MMSE 记录可看到「已退回」、退回原因和「继续修改」；点击「继续修改」后按权限编辑，点「保存」状态仍为「已退回」（修订号递增）；有提交权限的医务人员点「重新提交」后才进入「待复核」并生成新的提交版本（如 `sub-02`）。上一版答卷与退回原因保留在「提交历史与退回原因」中（复核页可展开查看上一版答卷）；已通过（`APPROVED`）的记录保持只读，无保存/重新提交入口。复核页与表单页通过浏览器本地存储共享记录状态（`mmse-t005-shared-record-v1`）。

---

## 7. T-005 验收自查（交 QA 前逐条勾）

- [ ] 第5页：题图/指导语、患者回答、评定者评分**三区分离**，作答与人工评分两套字段
- [ ] 多轮/矩阵用**表格结构**，非文本 blob
- [ ] 缺失态五种齐全；条件追问有演示
- [ ] 第6页：草稿→提交→通过 / 退回(带原因)→修订（保持已退回）→再提交（新快照） 全链路
- [ ] 按 `effectiveActions`／`editableFieldIds` 驱动按钮与输入框；`staff_mmse` 无 `ASSESS` 写评分 403、`li` 不可见 404
- [ ] 人工评分 `scoreChanges` 写入与 `answers`／`scores` 分列回读；`ANSWERED`／`0` 与 `UNABLE_TO_COMPLETE`／`null` 可区分
- [ ] 审计轨迹（操作人/时间/状态/原因/修改）
- [ ] 附件：失败、格式拒、**可见无权 403**、**不可见 404**、一期家属无权限
- [ ] README 标明**哪些模拟、哪些接真实**
- [ ] 列出**可复用普通组件**给 FE1
- [ ] 未运行/未验证项在 `verification.md` 如实标注（不得写成已通过）

---

## 8. 迁移到仓库

1. 将本目录内容拷入 `docs/week1/prototype/`（保留 `assets/`）。
2. 同步补：`field-dictionary.csv`（复杂字段）、`design.md`（§5/§6）、`api.md`（§6）、`verification.md`（自测记录）。
3. 建分支 → PR → 交 QA 验收；组长统一 push。
4. 不提交原始 PDF、真实数据、密钥、运行产物。
