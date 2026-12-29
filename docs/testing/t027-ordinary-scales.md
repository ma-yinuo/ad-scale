# T-027 普通表回归与复杂表分工草案

基线为 `main` 的 `fd611e9`（PR #51）。使用现有 T-023 版本化配置和通用录入页。测试环境为 Chrome、Vite 同源代理、Spring Boot 和隔离 MySQL 8.4.13，使用虚构数据，普通表入口设为 `VITE_ENABLE_ORDINARY_SCALES=true`。

## 本轮改动

- 新建评估最多同时选五张表。选满后禁用其他普通表选项并提示上限，取消一张即可继续选择。选择 MMSE 仍可切换为单表。
- 本机演示只列出模拟接口支持的 MMSE、SCD-Q9、基本资料、既往史和 FAQ，恢复默认选中 SCD-Q9。正式后端仍使用主线的完整普通表目录。

## 重点验证

| 用例 | 实际结果 |
| --- | --- |
| 基本资料、既往史 | 正常入口创建两张 v2 表，原有两张 v1 表也能回读。既往史 41 个追问逐组展开和隐藏。关闭高血压分支并保存后，已保存的收缩压和舒张压均退出有效答案。 |
| GDS | 填完 15 道单选题并保存。重新打开后题项正确，派生总分显示真实的 0。 |
| HAMA、HAMD | 有 `ASSESS` 的医务账号录入 0 分，评分保存到 `scores`，重开后显示原选项。无 `ASSESS` 的工作人员可查看 HAMA 评分，但不能编辑。 |
| SCD 受访者访谈 | 同一月数字段分别保存并回读数字 0 和主动选择的 NA。关闭控制题后字段隐藏，答案变为 `NOT_APPLICABLE`。 |
| PSQI | 入睡时刻 23:00、睡眠时长 6.8、两层追问及说明保存后回读，派生总分为 2。 |
| 新建评估与演示模式 | 正式入口验证了五表上限和取消后的恢复。演示入口只列支持的五张表，默认 SCD-Q9 能创建并打开草稿。 |

## 其余 16 张普通表的页面回读

每张表从患者档案真实创建，至少保存一个代表字段，重新打开后同时核对接口答案和页面显示。加上上方七张重点表，共覆盖 23 张普通表的页面草稿回读。

| 量表 | 回读通过的字段 |
| --- | --- |
| ESS | `ess.item_01.answer` |
| ECOG | `ecog.informant_present` |
| RBDSQ | `rbdsq.respondent_source` |
| SCENARIO | `scenario.cog_01.answer` |
| HANDEDNESS | `handedness.item_01.left_score` |
| NPI | `npi.informant_relation` |
| LIFESTYLE | `lifestyle.c1` |
| MAIN-COVER | `cover.study_no` |
| SCD-INTERVIEW-INF | `scd_informant.status` |
| CURRENT-HISTORY | `current_history.chief_complaint` |
| LABS | `labs.g1` |
| BIOMARKERS | `biomarkers.i1` |
| DIAGNOSIS | `diagnosis.j` |
| FOLLOWUP | `followup.k_date` |
| SCD-Q9 | `scdq9.item_01.answer` |
| FAQ | `faq.respondent_source` |

前端 `npm run build`（含类型检查）通过。后端 Maven 构建成功，33 项通过、2 项按运行条件跳过。真实 MySQL 回归通过，含 T-023 多批次的配置、规则、权限和发布断言，以及后端重启后的读回检查。

## 复杂表公共字段分工草案

以下字段经配置核对，能由现有的整数或文本控件承接，待 FE2 确认由哪个页面集成。

| 量表 | 公共字段候选 | 控件和权限 |
| --- | --- | --- |
| AVLT | `avlt.reported_score` | 整数，需 `ASSESS` |
| VFT | `vft.total_score` | 整数，需 `ASSESS` |
| ADAS-Cog | `adas.naming`、`adas.commands` | 整数，需 `ASSESS` |
| CDR | `cdr.inf.memory_record`、`cdr.inf.orientation_record` | 文本，按后端编辑授权 |

这些候选字段尚未接入复杂表页面。T-028 已分派的 105 个条件字段以及专用轮次、图卡、附件和复核走原任务分工。
