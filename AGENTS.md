# Agent 开发指南

这个文件用于给进入本仓库的编码 Agent 提供项目背景、工程约定和前端开发注意事项。

## 项目背景

`ai-interview-front` 是 AI 模拟面试产品的前端应用。当前阶段主要提供邮箱登录注册、资料准备、简历/题库上传入口、模拟面试会话和 AI 回答建议的 MVP 界面。

配套后端仓库通常位于同级目录：

- `../ai-interview-server`

开发涉及接口联调时，优先查看后端的控制器、DTO 和 `AGENTS.md`，保持前后端字段和错误处理一致。

## 技术栈

- Vue 3
- TypeScript
- Vite
- vue-tsc
- 原生 CSS
- qrcode（充值页微信支付二维码本地生成）

## 目录结构

- `package.json`：脚本和依赖配置。
- `vite.config.ts`：Vite 配置。
- `index.html`：应用入口 HTML。
- `src/main.ts`：Vue 挂载入口。
- `src/App.vue`：当前主要业务界面和交互逻辑。
- `src/style.css`：全局样式。
- `dist`：构建输出目录，不要手工编辑。

## 常用命令

在仓库根目录执行：

```bash
npm run dev
```

生产构建和类型检查：

```bash
npm run build
```

本地预览构建产物：

```bash
npm run preview
```

## 开发约定

- 保持改动小而聚焦，优先沿用当前 Vue 组合式 API 写法。
- 当前项目还没有路由、状态管理或组件库；只有在功能复杂度确实需要时再引入。
- 新增交互逻辑优先放在清晰的函数和 `computed` 中，避免模板里堆复杂表达式。
- 用户可见文案保持中文，错误提示要具体、可操作。
- 不要把真实 token、邮箱授权码、服务端密钥或私有环境配置提交到仓库。
- 修改接口调用时，同步确认后端路径、请求体字段、响应结构和业务错误码。
- 修改样式时注意移动端布局，确保文本不溢出、按钮和输入框不会互相遮挡。
- 已有未提交改动可能来自用户，处理任务时不要回滚无关文件。

## API 约定

当前认证接口集中在 `src/App.vue` 的 `authEndpoints`：

- `POST /api/auth/login`
- `POST /api/auth/email-code/send`
- `POST /api/auth/register`

充值与 ASR 相关接口（同样在 `src/App.vue`）：

- `GET /api/asr/quota/me`：查询当前用户 ASR 时长余额
- `POST /api/payments/asr-orders`：创建 ASR 充值订单，请求体 `{ packageId }`，响应含 `codeUrl`、`amountFen`、`quotaSeconds`、`status`
- `GET /api/payments/asr-orders/{orderId}`：轮询订单支付状态

请求默认使用 JSON。响应兼容 `success`、`code`、`message`、`msg` 和 `error` 等字段。新增接口时优先复用现有 `requestJson` 和错误解析方式，除非后端约定发生变化。

## 测试要求

- 修改用户登录注册、接口请求、状态切换或会话生成逻辑时，交付前至少运行 `npm run build`。
- 修改复杂交互或响应式布局时，尽量启动 `npm run dev` 并在浏览器里做一次人工验证。
- 若后续引入单元测试或端到端测试，优先覆盖认证表单、文件校验、问题识别和会话状态流转。

## MVP 重点

MVP 阶段优先级：

1. 邮箱注册和登录。
2. 简历上传入口和文件校验。
3. 用户题库上传入口和文件校验。
4. 创建模拟面试会话。
5. 从粘贴的聊天文本中识别最后一个面试问题。
6. 基于题库、简历和通用面试知识展示回答建议。

实现功能时优先满足 MVP 闭环；ASR 时长充值页已落地最小支付闭环，其余会员/复杂后台能力仍不在当前范围。

## 项目进度更新

最后更新：2026-06-02

### 已完成

#### 1. ASR 时长充值页（`/recharge`）

- 充值页已接入，支持查询 ASR 余额与创建支付订单。
- 后端订单字段已在前端适配：`codeUrl` → 本地生成二维码、`amountFen` → `amountCents`、`quotaSeconds` → `grantSeconds`、`status: pending/paid` → `PENDING/PAID`。
- 引入 `qrcode` 依赖，用 `QRCode.toDataURL(codeUrl)` 生成可展示的支付二维码。
- 套餐卡片支持 3D 翻转：点击「扫码购买」后展示二维码背面；点击二维码返回套餐正面。
- 套餐正反面固定高度（桌面 352px / 移动 336px），翻转时避免布局跳动。
- 按 `packageId` 内存缓存未终态订单与二维码；有缓存时按钮文案为「查看二维码」，复用缓存不再重复下单。
- 离开充值页、登出或路由返回时清空订单缓存，避免跨会话误用。

#### 2. 充值套餐配置（前端写死）

当前不从 `/api/asr/packages` 拉取套餐，使用 `defaultRechargePackages`：

| 套餐 | packageId | 时长 |
|------|-----------|------|
| 1 小时套餐 | `pkg_60m` | 3600 秒 |
| 3 小时套餐 | `pkg_180m` | 10800 秒 |

下单请求体示例：`{ "packageId": "pkg_60m" }`。修改 `packageId` 时只改上述默认值，勿随意调整 `normalizeRechargePackage` 等解析逻辑，除非后端字段约定变更。

#### 3. 充值页 UI 文案清理

- 已移除「套餐接口待后端接入，当前展示默认套餐」。
- 已移除充值页顶部「ASR 实时听写时长」。
- 已移除二维码卡片顶部绿色状态条，以及套餐标题下重复的「1 小时 / 3 小时」时长文案。

#### 4. 近期 Git 提交

| Commit | 说明 |
|--------|------|
| `d3e91b3` | fix: 对齐充值套餐 packageId 与后端约定（`pkg_60m` / `pkg_180m`） |
| `43fb4a7` | feat: 优化充值套餐翻转支付与卡片高度一致性（qrcode、订单缓存、翻转样式） |
| `14f84cc` | 增加充值页 |

### 已知说明（非本项目问题）

- DevTools 中出现的 `https://mcs.zijieapi.com/list` 为字节跳动埋点上报，**不是本仓库代码发起**。源码、构建产物、`package.json` 依赖均无该域名；常见来源是浏览器扩展或宿主环境。排查方式：无痕模式、查看 Initiator 是否为 `chrome-extension://`。

### 联调与验证要点

- 修改充值/支付逻辑后运行 `npm run build`，并在浏览器验证：首次下单、缓存复用、翻转交互、支付轮询与成功后余额刷新。
- 支付相关后端 DTO 以 `../ai-interview-server` 的 `PaymentController`、`PaymentDtos` 为准，不要猜测字段名。

### 待跟进（可选）

- 本地 `main` 若领先 `origin/main`，推送前确认远程是否需要同步。
- `App.vue` 体量较大，后续可按模块拆分组件；当前仍保持单文件 MVP 结构。
- 尚无单元/E2E 测试，充值与支付流程依赖人工验证。

## 后端服务对应

后端服务对应 `../ai-interview-server`，和当前前端项目在同一级目录。
