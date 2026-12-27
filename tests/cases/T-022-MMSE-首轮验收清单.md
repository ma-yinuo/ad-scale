# T-022 首轮 MMSE 验收清单

- 关联任务：T-022 真实业务闭环验收（QA 主责，验收人 BE1）
- 关联需求：REQ-001、REQ-002、REQ-003、REQ-004、REQ-006、REQ-007、REQ-009、REQ-010、REQ-012、REQ-015
- 依据：[T-022 首轮 MMSE 验收](../../docs/week1/next-steps.md#t-022-首轮-mmse-验收)、
  [T-012 §6 统一结果库接入约定](../../docs/week1/T-012-统一约定评审.md#6-统一结果库接入约定)、
  [接口约定](../../docs/week1/api.md)、
  [现有验收用例](week1-acceptance-cases.csv)、
  [两院虚构数据](../fixtures/two-hospital-dataset.md)
- 版本：草稿 v0.2（2026-12-27，待执行）；维护 QA；复核 BE1
- 状态：前置已就绪，可执行。T-017 #34、T-018 #33/#37/#38、T-019 #36、T-020 #40/#43/#45 已合入 main `2ee8c87`（2026-12-26）

## 1. 范围

只验 MMSE 一条真实业务闭环，加公共结果表：登录 → 建档 → 选表 → 填写与评分 → 草稿回读 → 提交 → 退回 → 修订 → 再提交 → 通过 → 历史回读，以及写库与 `verify-mysql.sql`。代表性普通表和 T-021 两院交换不在首轮，首轮通过后补验。

## 2. 环境与提交（执行时填）

| 项 | 记录 |
|---|---|
| 执行日期 / 执行人 | |
| 前端提交 / 后端提交 | |
| main 或已合入提交 | |
| MySQL 版本 / 测试库 | 独立测试库，如 `adscale_test` |
| JDK / Maven / Node / 浏览器 | |
| 虚构账号 | `zhang`（甲院医生）、`staff_no_assess`（甲院 STAFF）、`li`（甲院家属）；患者 **P6**（本轮新建，避免与方案已预置的 P1～P5 及其 rec-01 冲突） |
| 启动与代理 | 后端 :____、前端 :____；前端经 Vite 代理访问 `/api` |

同一份 MMSE 答卷（P6 的本次评估，MMSE 一份）贯穿首轮；每轮执行前按两院虚构数据重建测试库；公共表用统一 v1.0.0 `mysql.sql`（本组迁移 `backend/db/migrations/013_public_results_v1_0_0.sql`，T-017）建立，另用同版 `verify-mysql.sql` 核查。用例中的 `rec-01`、`rec-mmse-01` 指本轮新建记录，编号以执行时为准。P6 的授权按 UC-03 场景设置：`zhang` 医生可评定/提交/复核；`staff_no_assess` 对 P6 的 MMSE 记录有 READ+EDIT、无 ASSESS；`li` 可读 P6 档案、无该 MMSE 记录的 READ。

### 2.1 启动准备（2026-12-27 复核，供执行参考）

- 测试库：MySQL 8.4 建独立空库，如 `adscale_t022`（utf8mb4 / utf8mb4_0900_ai_ci）；按 `docs/week2/T-017.md` 依次 `SOURCE` 迁移：`001_assessment_mmse.sql`、`010_accounts_patients.sql`、`011_account_session_version.sql`、`012_patient_public_id.sql`、`013_public_results_v1_0_0.sql`。应用账号需 SELECT 业务表、INSERT 审计与公共表、INSERT/UPDATE 账号与患者等，不用应用账号执行 DDL。
- 后端：`backend` 目录 `.\mvnw.cmd -B -ntp clean package`，用 JDK 21、Maven 3.9.x；启动 `java -jar target/ad-scale-0.1.0-SNAPSHOT.jar`，环境变量按 `backend/README.md`（`AD_SCALE_DB_PASSWORD` 必填，`SERVER_PORT` 可改）。启动日志出现 `Database check passed` 即库配置通过。
- 前端：`frontend` 目录 `npm ci`、`npm run dev`（Node 24 LTS），默认 `http://localhost:5173/`；`/api` 由 Vite 代理到 `http://127.0.0.1:8080`（见 `.env.example`）。MMSE 记录在 `ScalePage` 会整页跳到 T-020 接入的原型页，新建与历史入口统一为 `/patients/:patientId/scales/:recordId`（见 `frontend/README.md`「T-019 首轮 MMSE」）。
- 初始化：仓库不含种子 SQL。按 `docs/week2/T-017.md` §1，由初始化人员在测试库创建首家医院、带 `{bcrypt}` 前缀的 BCrypt 账号（`password_hash`）及该账号的 `SYS_ADMIN` 授权（actions `["GRANT"]`），再用管理员接口创建 `zhang`、`staff_no_assess`、`li` 等虚构账号并设置授权；密码只记本地笔记，不写进仓库。两院虚构数据见 `tests/fixtures/two-hospital-dataset.md`。
- 已有证据可引用、不必重跑：`docs/testing/t019-fe1-verification.md`、`docs/testing/t020-csrf-verification.md`、`docs/week2/T-017.md` §4（T-017 与 T-018 的构建/请求/公共表记录）。T-022 首轮只记录本轮同提交、同库的真实页面结果。
- 本次复核已跑：在 main `2ee8c87` 快照上 `mvn package` 成功（JDK 21.0.13.1、Maven 3.9.16、MySQL 8.4.11），`python -B tests/tools/check_t017_mysql.py --mmse` 通过（含应用重启、MMSE 流程与公共表校验，使用脚本自建临时库）；未传 `--results-zip`，故 `verify-mysql.sql` 侧未验证。
- 本次复核限制：该环境未建立供页面走的持久测试库与虚构账号，未执行 T-022 的页面步骤（T022-01～16 均待执行）。

## 3. 步骤与断言

| 编号 | 前置 | 操作 | 期望 | 复用 |
|---|---|---|---|---|
| T022-01 启动 | 前后端同提交 | 启动后端与前端，前端经代理访问 `/api/auth/me` 或 `/api/auth/csrf` | 应用启动成功、代理通；记录提交与库版本 | T-015/T-016 已有记录沿用 |
| T022-02 登录 | 虚构账号可用 | `zhang` 登录，取得 CSRF 令牌（登录前取一次、登录后刷新） | 会话建立；角色为医生 | —（api.md §1） |
| T022-03 建档 | | 以 `zhang` 新建虚构患者 **P6**，再回读档案 | 建档成功；档案可见、可回读 | —（api.md §2） |
| T022-04 选表 | P6 已建 | 为 P6 新建评估并选 MMSE | 绑定量表与规则版本；配置字段来自正式字典 | UC-06（建评估） |
| T022-05 填写与评分（0 分/明确缺失） | MMSE 草稿 revision 已知 | 年份题原答 `"2049"`（ANSWERED）、评分 0；另选一题原答与评分均为 UNABLE_TO_COMPLETE/null | 200；原答留在 `answers`、评分只在 `scores`；回读 0 与 null；revision +1；评分留痕 | UC-33 |
| T022-06 草稿回读 | 已保存草稿 | 刷新、退出重进、重新打开 | 草稿、未填、0 分可区分；revision 不丢失 | UC-05b、UC-07、UC-08 |
| T022-07 无评分权限 | rec 基线已记录 | `staff_no_assess` 写评分；`li` 读并写该记录 | A：403 FORBIDDEN；B：GET/PATCH 均 404 NOT_FOUND；原分值、revision、变更日志不变；不回显患者信息 | UC-03 |
| T022-08 提交 | 草稿填写完整 | 提交待复核 | 201；返回 `submissionId`；状态 PENDING_REVIEW；revision +1 | UC-12 |
| T022-09 通过前公共表 | 已提交、未通过 | 查 `scale_response`、`scale_result` | 两表均无该答卷记录 | T-012 §6 |
| T022-10 退回与修订 | 待复核 | RETURN 带原因（空原因应 422）；修改后重新提交 | 退回原因可见；状态 RETURNED → PENDING_REVIEW；快照保留 | UC-13（空原因 422）、UC-21 |
| T022-11 复核通过 | 待复核 | APPROVE | 状态 APPROVED；`scale_response` 一条主记录，`(hospital_id, response_id)` 对应本地 recordId，revision=1 | T-012 §6 |
| T022-12 明细一致 | 已通过 | 查 `scale_result` 与通过快照逐字段比对 | `purpose`/`value_type`/`occurrence_key`/`answer_state`/`value`/`option_code` 与快照一致；0 分=answered/0；UNABLE_TO_COMPLETE=unable/NULL；有原码保留 `option_code`；未采集字段不出明细 | T-012 §6 |
| T022-13 重复请求 | 已有公共记录 | 重复提交、重复复核 | 公共表不增行；同 revision 同内容不重写；内容不同报冲突 | T-012 §6 |
| T022-14 写入失败回滚 | 可制造写入失败 | 使公共写入失败后查状态与两表 | 复核状态、主记录、明细、审计同事务回滚 | T-012 §6 |
| T022-15 历史回读 | 已通过 | 从患者档案历史入口打开该记录 | 状态与评分可见 | UC-21 |
| T022-16 verify-mysql | 有测试数据 | 另开 MySQL 连接运行同版 `verify-mysql.sql` | 确认有测试数据；所有问题查询零行 | T-012 §6 |

## 4. 记录（执行时填）

| 编号 | 结果（通过/失败/未运行） | 证据（接口输出/页面截图/数据库查询） | 缺陷 ID | 负责人 |
|---|---|---|---|---|
| T022-01 | | | | |
| T022-02 | | | | |
| T022-03 | | | | |
| T022-04 | | | | |
| T022-05 | | | | |
| T022-06 | | | | |
| T022-07 | | | | |
| T022-08 | | | | |
| T022-09 | | | | |
| T022-10 | | | | |
| T022-11 | | | | |
| T022-12 | | | | |
| T022-13 | | | | |
| T022-14 | | | | |
| T022-15 | | | | |
| T022-16 | | | | |

失败项记复现步骤、期望、实际、提交、环境与负责人；修复后复测失败项和受影响环节；公共接口、状态流转或迁移变更时补跑 MMSE 主流程。结果按 [测试报告目录](../../docs/testing/README.md) 记录，不在多处复制。

## 5. 当前依赖与阻断

- 依赖已解除（2026-12-27）：T-017 #34、T-018 #33/#37/#38、T-019 #36、T-020 #40/#43/#45 已合入 main `2ee8c87`，首轮 MMSE 路径可执行。T-021 两院交换仍在 PR #46，按任务表“两院验证需 T-021”，不阻塞首轮，首轮通过后补验。
- 待确认：`verify-mysql.sql` 仍不在 main，只在文档被引用；执行前按统一 v1.0.0 材料（原包）取得并记录版本，若取不到，T022-16 记“未运行”并在缺陷/缺口写负责人。
- 公共表口径以 `docs/week1/T-012-统一约定评审.md` §6、统一 v1.0.0 `mysql.sql` / `verify-mysql.sql` 为准；公共字段映射见 `docs/week2/T-020-公共字段映射.md`。
- 初始化与执行步骤见 §2.1；不具备条件时如实写「未运行」、原因与可执行的复验方法，不写成通过。
