# ChinMate（同行中国）

> 入境游本地向导撮合 + AI 智能向导匹配与行程规划平台（Next.js + TypeScript + Tailwind CSS + Prisma + SQLite）

## 快速启动（本地零配置）

```bash
pnpm install
pnpm exec prisma db push
pnpm run db:seed
pnpm run dev
```

启动后访问：`http://localhost:3000`（自动跳转至 `/zh-CN`，顶部可一键切换 `EN / 中文` 与 8 种展示币种）。

## 内置一键演示账号（登录页支持直接点击）

| 角色 | 邮箱 | 密码 | 可体验功能 |
| :--- | :--- | :--- | :--- |
| **海外游客** | `traveler@chinmate.demo` | `demo1234` | 浏览向导、提交预约请求、档期冲突校验、我的预约状态追踪与阶梯退款试算 |
| **平台运营** | `admin@chinmate.demo` | `demo1234` | 运营后台推进预约状态机（`SUBMITTED → REVIEWING → CONFIRMED → PAID → COMPLETED`）、向导上下架、查看人工顾问咨询 |

## 核心页面导航

- `/zh-CN` · `/en` — 双语首页（胶囊搜索栏、精选向导、使用场景、3 步流程、6 大城市一站式入口）
- `/zh-CN/hosts` — 向导目录（城市 / 语言 / 专长 / 性别 / 人数 / 排序多维组合筛选）
- `/zh-CN/hosts/[id]` — 向导详情与吸顶预约请求表单
- `/zh-CN/planner` — **AI 智能向导匹配与行程规划器**（内置可解释多维打分引擎 + 逐日行程草案，配置 `.env` 的 `OPENAI_API_KEY` 可自动升级为 LLM 增强）
- `/zh-CN/cities/[slug]` — 统一城市落地页（城市概览 + 当地向导 + 城市实用攻略）
- `/zh-CN/guides` — 通用入境攻略（支付宝/微信绑外卡、240h 过境免签、eSIM 与高铁）
- `/zh-CN/bookings` — 我的预约与阶梯退款试算
- `/zh-CN/admin` — 轻量运营后台

## 工程规范与测试（对应《智能软件工程》第 3–8 章）

- 精简工程规格说明书：[docs/spec.md](./docs/spec.md)
- 运行领域逻辑单元测试（状态机、阶梯退款、档期冲突、汇率换算、AI 匹配）：

```bash
pnpm test
```
