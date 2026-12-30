# 系统验证工作区

QA 牵头，开发者负责本人模块自测和修复。T-021 的 UC-17／18／19 随 T-022 后续阶段复验。按[后端说明](../backend/README.md#t-021-跨院交换与升级)打包后，从根目录运行 `python -B tests/tools/check_t017_mysql.py --exchange`。脚本以[虚构 P3](fixtures/exchange/04-hospital-B-scd-q9.json)建档，实际导入 HTTP 导出的原始字节。见[开发自测证据和 QA 核对项](../docs/testing/t021-exchange.md)。

T-024 扩展的录音/转写接口通过 `python -B tests/tools/check_t017_mysql.py --speech` 与其他后端回归一起执行。该检查使用本地 TTS 和 STT 桩，覆盖 PR #57 的同源播报、清单、健康检查、即时转写、缓存和离线策略，以及会话、CSRF、记录权限、录音附件上传/列表/回读/删除/未引用释放、配额、STT 停服、附件文件损坏/缺失和公共结果隔离；同时验证迁移保留旧表和其他约束，以及 MMSE 临摹题拒绝音频。可按 [T-024 语音扩展验证记录](../docs/testing/t024-speech.md) 设置 `AD_SCALE_TEST_SPEECH_SAMPLE`，在同一轮中验证本机离线 `large-v2` 经 Java 代理转写。

- `cases/`：可复现的正常、异常、权限和导入用例。
- `fixtures/`：虚构医院、患者、评估及导入数据样例，不包含真实个人数据。
- `api/`：跨模块接口请求集合或测试脚本。
- `e2e/`：完整流程测试；先有实际流程再建立自动化，不用空测试代替覆盖。

前端组件测试放 `frontend/tests/`，Java 模块与接口测试放 `backend/src/test/java/`；此处侧重跨模块联调。测试报告放 [测试报告目录](../docs/testing/README.md)，不复制多份测试脚本或结果。

优先验证：暂存后退出重进与重启回读、不同评估不覆盖、缺失与 0 分区分、条件追问切换、越权访问、退回修改、附件权限、重复导入和冲突报告。

用例关联需求与任务 ID，写清前置条件、输入、操作、预期；执行后补实际结果和版本。修复由原开发负责人承担，QA 回归关闭，未执行项如实保留。

开工任务见 [任务表](../docs/week1/next-steps.md)。

第一周产物：`cases/week1-acceptance-cases.csv`（35 条验收用例）与 `fixtures/two-hospital-dataset.md`（两院虚构数据方案）。第二周：[T-022 首轮 MMSE 验收清单](cases/T-022-MMSE-首轮验收清单.md)（准备中，待 T-017～T-020 就绪后执行）。第四周：[T-031 权限、异常与数据质量清单](cases/T-031-权限异常与数据质量清单.md) 与 [T-031 两院同名与多次评估数据](fixtures/T-031-两院同名与多次评估数据.md)（接口层已执行：40／41 通过，T031-B12 页面层未运行；记录见 `docs/testing/t031-safety-quality.md`）。
