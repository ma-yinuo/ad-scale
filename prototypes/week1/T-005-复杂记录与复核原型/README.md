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

> 三个 MMSE 页面共用 `assets/mmse-form.css`（含 FE1 PR #24 分支 `t004.css` 登录页／工作台设计系统）、`assets/mmse-data.js`（H2 题项与字段 ID 公共数据、语音接口预留）以及 `assets/mmse-form.js`（表单两版本）／`assets/mmse-review.js`（复核页），可独立双击打开、不依赖其他原型文件；量表题项文字与题图取自 SRC-01 p14–15 H2，字段 ID、合法值与规则版本取自正式字段总表（`ad-course-mmse-v1`）。
>
> **按《复杂表说明》（2026-12-16）补充的交互**：① 每道题保留原文字并加“朗读题目”按钮（文字转语音：优先调用语音播报服务 `prototypes/speech-broadcast`（`speech-client.js` / `window.ADSpeech`，edge-tts 在线优先 + Piper 本地兜底），服务不可用时自动回退浏览器 `speechSynthesis`；`MMSE.SPEECH.tts` 返回 `mode: 'speech-broadcast'` 或 `browser-speechSynthesis`）；② 每题加“语音输入”按钮：录音上传到本地 faster-whisper 服务（`services/speech-stt`，`POST /speech/transcribe`），识别结果经 `MMSE.SPEECH.stt` 填入输入框辅助键盘填写；未录到音频（无麦克风／未授权，标为“模拟录音”）时退回各题示例转写并明确标注；**医生评分版**每题（含题组）的「患者录音」可播放示例患者语音（`assets/patient-voice/item-XX.webm`，虚构演示音频，T-018 暂无患者语音存储字段），点击旁边「转文字」把该录音上传 faster-whisper，识别结果显示在相邻的「录音转文字」区（支持重新转文字与失败重试）；**医生复核页**的患者语音块同样可播放示例录音并点击「转文字」；`MMSE.SPEECH.simplify` 预留 Agents 文字简化接口；③ 动作题 2.25–2.28 需上传执行视频，可“本地上传视频”或“申请摄像权限录制”；④ 临摹题 2.30 需上传图片，可“本地上传图片”或“申请拍照权限”；提交校验会检查评分／原答以及视频与图片是否已上传。
>
> 语音播报服务：`python prototypes/speech-broadcast/server.py`（默认 `http://127.0.0.1:8787`，Vite 在 `/speech-broadcast/` 提供客户端并注入到原型页；模型与配置见 [speech-broadcast/README.md](../../../speech-broadcast/README.md)）。患者语音识别服务：`python services/speech-stt/server.py`（默认 `http://127.0.0.1:8090`，Vite 将同源 `/speech` 代理到该地址；见 [services/speech-stt/README.md](../../../services/speech-stt/README.md)）。播报服务未启动时自动回退浏览器语音；识别服务未启动时患者版提示“语音识别服务不可用”（录音与手动键盘填写不受影响），医生版在「录音转文字」区显示识别失败并可重试。
>
> **患者版「语音输入」在演示模式和真实接口模式都显示**：真实接口模式按字段授权决定是否可点（有 `editableFieldIds` 中的 answer 授权时可录音识别），faster-whisper 识别文本回填原答并随草稿/提交写入记录；T-018 后端暂不保存语音文件本身，界面会提示“语音文件用于本次识别回填原答”。无麦克风/未授权麦克风时退回模拟录音示例转写并明确标注。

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
| 患者语音转文字（STT） | **接真实**：本地 faster-whisper 服务（`services/speech-stt`，默认 `large-v2`）。医生评分版/复核页的「患者录音」为随仓库的虚构示例音频（`assets/patient-voice/*.webm`），点击「转文字」真实调用该服务；患者版无麦克风/未录到音频时退回示例转写并标注“模拟录音示例转写” | 语音与转写不落 T-018／公共结果；正式后端接入待定 |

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

> CDR（两路访谈 + 整体/CDR-SB）与 ADAS-Cog（12 项多轮矩阵）在 `软件工程表单` 已有独立字段字典，但其整理归 **T-011（QA/BE1）**。FE2 原型可借其作示例，**字段归属以 T-011 为准，不重复造字段**。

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
