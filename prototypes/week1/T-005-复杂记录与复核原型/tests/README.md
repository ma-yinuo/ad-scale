# 复杂表三端原型自测脚本

依赖：Node.js 与 `jsdom`。在原型目录（本 README 的上一级目录，即 `prototypes/week1/T-005-复杂记录与复核原型/`）执行：

```powershell
npm i --no-save jsdom                          # 仅本地安装依赖，node_modules 不入库
python -m http.server 8765 --bind 127.0.0.1    # 在原型目录启动静态服务
node tests/test-bnt2.mjs         # BNT 本地演示交互链路（97 项）
node tests/test-cards.mjs        # BNT 30 张命名图卡（16 项）
node tests/test-api.mjs          # BNT 真实接口契约（假后端按 docs/week1/api.md 响应结构，28 项）
node tests/test-conditions.mjs   # T-028 when 显示条件控制项 + T-024 附件接口（MoCA-B／STT／LOGICAL-MEMORY／BNT，28 项）
```

- `test-bnt2.mjs`：患者端/评分端/复核端的外壳格式、需要/不需要选择、两层提示逐层推进、语音输入、只读分工、退回/重提/通过全链路、403/404。
- `test-cards.mjs`：`assets/cards/bnt.card_NN.jpg` 文件、三端 `<img>` 绑定、患者端不泄露名称。
- `test-api.mjs`：`?recordId=` 真实接口模式下的端点、请求体、CSRF 头、`returnReview`、`latestSubmissionId` 解析、422/409 语义等与 `docs/week1/api.md` 的一致性；以及 BNT 控制项 `cue_needed` / `recognition_needed`（`displayCondition` 复用、`NOT_APPLICABLE` 旧值退出、布尔 `ANSWERED` 载荷、复核端「不需要」映射）。
- `test-conditions.mjs`：MoCA-B 33、STT 10、LOGICAL-MEMORY 2 条 `when` 条件在真实接口模式下按配置显隐（阶段控制项 `administered`，含 `NOT_APPLICABLE` 旧值退出），以及 `assets/complex-attachment.js` 对 T-024 `/api/attachments` 的 multipart 上传、CSRF 头与 413/422/403/404/409/503 失败提示。

验证记录整理在 `docs/testing/t028-bnt-templates.md` 与 `docs/testing/t028-conditions-attachments.md`。
