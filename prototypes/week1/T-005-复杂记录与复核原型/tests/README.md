# BNT 三端原型自测脚本

依赖：Node.js 与 `jsdom`。在原型目录（本 README 的上一级目录，即 `prototypes/week1/T-005-复杂记录与复核原型/`）执行：

```powershell
npm i --no-save jsdom                          # 仅本地安装依赖，node_modules 不入库
python -m http.server 8765 --bind 127.0.0.1    # 在原型目录启动静态服务
node tests/test-bnt2.mjs    # 本地演示交互链路（97 项）
node tests/test-cards.mjs   # 30 张命名图卡（16 项）
node tests/test-api.mjs     # 真实接口契约（假后端按 docs/week1/api.md 响应结构，22 项）
```

- `test-bnt2.mjs`：患者端/评分端/复核端的外壳格式、需要/不需要选择、两层提示逐层推进、语音输入、只读分工、退回/重提/通过全链路、403/404。
- `test-cards.mjs`：`assets/cards/bnt.card_NN.jpg` 文件、三端 `<img>` 绑定、患者端不泄露名称。
- `test-api.mjs`：`?recordId=` 真实接口模式下的端点、请求体、CSRF 头、`returnReview`、`latestSubmissionId` 解析、422/409 语义等与 `docs/week1/api.md` 的一致性。

验证记录整理在 `docs/testing/t028-bnt-templates.md`。
