# 前端工作区

T-016 建立了 FE1 和 FE2 共用的正式前端。当前提供首页、登录占位页和未匹配路径的提示页。

采用 Vue 3＋TypeScript＋Vite＋Element Plus，构建环境 Node.js 24 LTS＋npm。技术细节见 [环境约定](../docs/技术栈与环境约定.md)。

## 分工

- FE1 主责登录、患者、评估入口、普通表单、公共输入组件、查询统计与导入导出页面。
- FE2 主责复杂量表、图卡与附件交互、提交复核；与 FE1 分担可复用字段接入。
- `src/api/`、`src/types/` 和公共组件按任务指定一个负责人，另一人评审。两人共同维护一套工程。

## 本地运行

在仓库根目录执行以下命令。使用 Node.js 24 LTS，首次安装按锁文件执行 `npm ci`。初始化验证使用 Node.js 24.21.0、npm 11.19.0、Vue 3.5.47、Vue Router 4.6.5、Vite 8.4.4、TypeScript 5.9.3 和 Element Plus 2.14.9。

```powershell
cd frontend
npm ci
npm run typecheck
npm run format:check
npm run build
npm run dev
```

保持开发服务运行，在同一台电脑的浏览器打开 Vite 输出的本地地址，默认是 `http://localhost:5173/`。点击「登录」，然后直接刷新 `/login`，应仍显示登录占位页。构建产物位于 `dist/`。修改源码后可运行 `npm run format`。

## 开发代理

Vite 将 `/api` 请求按原路径转发到本地 Spring Boot，默认目标为 `http://127.0.0.1:8080`。端口不同时，将 `.env.example` 复制为 `.env.development.local`，修改 `AD_SCALE_API_TARGET` 后重启 Vite。请求代码集中放在 `src/api/`，页面使用相对地址。Session 和 CSRF 按[统一接口约定](../docs/week1/api.md)接入。

部署时由同源服务提供 API，浏览器直接访问页面路由时需回退到 `index.html`。

## T-016 验收

| 验收项           | 预期                                                                                        | 当前结果                                    |
| ---------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 安装、检查和构建 | 在干净检出中执行上述安装、类型检查、格式检查和构建命令                                      | FE1 自测通过，待 FE2 独立复验               |
| 启动和路由       | 打开首页，点击「登录」，直接访问及刷新 `/login`，并打开一个未知路径                         | FE1 已在 Chromium 自测通过，待 FE2 独立复验 |
| `/api` 代理      | 分别直连 Spring Boot 和经 Vite 请求 `GET /api/auth/csrf`，核对状态码、令牌字段和会话 Cookie | 已与 T-015 真实后端联调通过                 |

本地代理自测覆盖路径、查询参数、状态码、Cookie、CSRF 请求头和写请求正文。

2026-12-16 在 Windows 使用前端 `0d48566` 和后端 `c10ec9c` 联调。T-015 通过 Maven Wrapper 的构建及后端启动测试，并成功连接隔离的 MySQL 8.4.13。后端使用 Java 21.0.13.1 和 Spring Boot 4.0.5，本次 `AD_SCALE_API_TARGET` 为 `http://127.0.0.1:52116`。

- 直连与经 Vite 请求 `GET /api/auth/csrf` 均返回 `200`、`headerName: X-XSRF-TOKEN`、非空令牌和带 `HttpOnly`、`SameSite=Lax` 的会话 Cookie。
- 两条路径的匿名 `GET /api/auth/me` 均返回 `401 AUTH_REQUIRED`。同一会话不带令牌请求 `POST /api/patients` 返回 `403 CSRF_INVALID`，带有效令牌则返回 `401 AUTH_REQUIRED`。

FE2 独立验收时记录前后端提交、Node/npm 版本、实际代理目标、接口路径和结果。

`tests/` 由开发者维护组件／模块测试；跨模块流程验证由 QA 在根目录 `tests/` 组织。生成的依赖与构建输出不提交。
