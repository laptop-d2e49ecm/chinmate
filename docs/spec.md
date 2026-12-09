# ChinMate（同行中国）— 精简工程规格说明书（Spec v1.0）

> **文档定位**：本文档同时承担两个职责：
> 1. **AI 原生开发上下文锚点（对应《智能软件工程》第 3 章）**：作为后续编码的唯一事实来源（Single Source of Truth），约束领域模型、路由、API 与 UI 边界，防止多轮 Vibe Coding 架构漂移。
> 2. **课程工程文档骨架（对应第 5–8 章）**：内含需求编号（`FR`/`NFR`）、领域模型、状态机、反例集与分层架构，后续可直接扩展为标准课程实践报告。

---

## 1. 项目定位与工程边界（对应第 5 章：可行性与立项）

### 1.1 项目愿景与差异化
- **项目名称**：**ChinMate（同行中国）** *(暂定名，后续可按需替换)*
- **核心定位**：面向来华海外游客的**中国本地向导（Local Host）预约撮合 + AI 智能行程与向导匹配平台**。
- **对标基准**：`loddychina.com`（Loddy）
- **核心差异化亮点**：
  1. **AI 智能向导匹配与行程规划器（AI Trip & Host Matcher）**：游客输入城市、天数、预算、语言、同行人与兴趣偏好，系统自动输出 **Top 3 推荐向导（附可解释匹配理由）+ 逐日轻量行程草案 + 入境实用贴士**；内置**本地确定性打分算法**（零外部依赖即可演示）并预留 **LLM API 增强接口**。
  2. **修复对标站点真实缺陷**：统一城市与攻略信息架构、强制双语字段完整（杜绝英文页混入未翻译中文/日文）、消除 UI 布局缺陷、完善预约状态追踪与轻后台闭环。

### 1.2 商业与合规边界
- **合规定位**：明确为**信息撮合与行程协调平台**，而非持牌旅行社（非所有 Host 均持有导游证），在关键页面显式声明平台责任边界。
- **轻履约交易模式**：早期不接入重度跨境直付，采用**“提交预约请求（免即时扣款）→ 平台/Host 确认档期 → 锁定订单”**的状态机流转，兼顾冷启动可行性与工程状态机复杂度。
- **结算与展示解耦**：前端支持多币种实时展示（CNY / USD / EUR / GBP / JPY / KRW / AUD / SGD），**数据库与账务逻辑统一以 CNY（分/整数元）为基准记账**，避免汇率浮点误差。

---

## 2. 领域模型与核心状态机（对应第 6 章：需求建模）

### 2.1 系统角色
1. **Traveler（海外游客）**：浏览城市与攻略、多维筛选向导、使用 AI 行程匹配、提交预约请求、查看订单状态与退款试算、发起客服咨询、完成后评价。
2. **Host（本地向导）**：经平台实名人工审核后上架，展示双语个人简介、擅长标签、接待上限、可约时段与时薪（MVP 阶段通过种子数据与管理后台维护）。
3. **Admin / Concierge（平台运营）**：在轻量后台推进预约请求状态流转、处理游客咨询、管理向导上下架状态。

### 2.2 核心实体关系（ER Diagram）

```mermaid
erDiagram
    User ||--o| HostProfile : "has (when role=HOST)"
    User ||--o{ BookingRequest : "creates as traveler"
    User ||--o{ Review : "writes"
    City ||--o{ HostProfile : "hosts in"
    City ||--o{ TravelGuide : "has guides"
    HostProfile ||--o{ BookingRequest : "receives"
    HostProfile ||--o{ Review : "receives"
    BookingRequest ||--o| Review : "unlocks when COMPLETED"

    User {
        string id PK
        string email UK
        string passwordHash
        string preferredName
        string role "TRAVELER | HOST | ADMIN"
        datetime createdAt
    }

    City {
        string id PK
        string slug UK
        string region
        string nameEn
        string nameZh
        string summaryEn
        string summaryZh
        string heroImage
        boolean featured
    }

    HostProfile {
        string id PK
        string userId FK
        string cityId FK
        string displayName
        string taglineEn
        string taglineZh
        string bioEn
        string bioZh
        string gender "MAN | WOMAN | NON_BINARY"
        string languagesJson "JSON array e.g. ['English','Mandarin']"
        string specialtiesJson "JSON array e.g. ['food','history','business']"
        int hourlyRateCny
        int minHours
        int maxHours
        int maxGuests
        string availabilitySlotsJson "JSON array e.g. ['09:00','13:00','17:00']"
        string avatarUrl
        string galleryJson
        string status "PENDING | APPROVED | SUSPENDED"
        boolean verifiedIdentity
    }

    BookingRequest {
        string id PK
        string bookingCode UK
        string travelerId FK
        string hostId FK
        string date "YYYY-MM-DD"
        string startTime "HH:mm"
        int durationHours
        int guests
        int totalCny
        string displayCurrency
        string notes
        string status "SUBMITTED | REVIEWING | CONFIRMED | PAID | COMPLETED | CANCELLED | REFUNDED"
        datetime createdAt
        datetime updatedAt
    }

    Review {
        string id PK
        string bookingId FK
        string hostId FK
        string travelerId FK
        int rating "1-5"
        string commentEn
        string commentZh
        datetime createdAt
    }

    TravelGuide {
        string id PK
        string slug UK
        string cityId FK "nullable for China-wide guides"
        string category "CITY | PAYMENT | VISA | TRANSPORT | CONNECTIVITY"
        string titleEn
        string titleZh
        string summaryEn
        string summaryZh
        string contentEn
        string contentZh
    }

    ConciergeInquiry {
        string id PK
        string email
        string topic
        string message
        string status "OPEN | REPLIED"
        datetime createdAt
    }
```

### 2.3 预约请求状态机（State Machine）

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED : Traveler submits booking request
    SUBMITTED --> REVIEWING : Admin/Concierge picks up
    REVIEWING --> CONFIRMED : Host accepts date & slot
    REVIEWING --> CANCELLED : Host unavailable / Traveler cancels
    SUBMITTED --> CANCELLED : Traveler cancels
    CONFIRMED --> PAID : Payment confirmed & slot locked
    CONFIRMED --> CANCELLED : Timeout or cancellation
    PAID --> COMPLETED : Experience finished
    PAID --> REFUNDED : Cancelled per refund policy
    COMPLETED --> [*]
    CANCELLED --> [*]
    REFUNDED --> [*]
```

### 2.4 阶梯退款业务规则（可验证决策表）

| 取消距服务开始时间 | 退款比例 | 规则编号 |
| :--- | :--- | :--- |
| `≥ 7 天`（≥ 168 小时） | `100%` 全额退款 | `BR-REFUND-01` |
| `3 ~ 6 天`（72 ~ 167 小时） | `50%` 半额退款 | `BR-REFUND-02` |
| `< 3 天`（< 72 小时） | `0%` 不予退款（特殊不可抗力由客服人工介入） | `BR-REFUND-03` |

---

## 3. 信息架构、功能需求与反例集（对应第 7 章：产品设计）

### 3.1 统一路由与信息架构（IA）
所有用户端页面统一挂载于 `/{locale}`（`en` | `zh-CN`，默认根据路径切换），彻底解决对标站点城市页与攻略页路由分裂问题：

| 路由路径 | 页面名称 | 核心职责与需求编号 |
| :--- | :--- | :--- |
| `/{locale}` | 首页 | Hero 胶囊搜索栏、AI 匹配快捷入口、精选向导、使用场景、3 步流程、热门城市卡、信任保障（`FR-01`） |
| `/{locale}/hosts` | 向导目录 | 按城市、语言、专长、性别、人数、排序（推荐/价格升序/价格降序/评分）多维组合筛选（`FR-02`） |
| `/{locale}/hosts/[id]` | 向导详情 | 双语简介、相册、语言/专长/审核徽章、评价区、右侧吸顶预约表单与档期校验（`FR-03`） |
| `/{locale}/planner` | **AI 行程与向导匹配** | 结构化偏好表单 + 自然语言需求输入 → 输出 Top 3 推荐向导（匹配度 + 理由）+ 逐日行程草案 + 入境贴士（`FR-04`） |
| `/{locale}/cities/[slug]` | 统一城市落地页 | 整合**城市简介 + 该城可约向导 + 该城旅游攻略**（支付/交通/热门景点），单一权威入口（`FR-05`） |
| `/{locale}/guides` | 入境通用攻略 | 覆盖 240h 过境免签、支付宝/微信绑定外卡、eSIM、高铁购票等高频 SEO 指南（`FR-06`） |
| `/{locale}/bookings` | 我的预约与退款试算 | 查看已提交预约单、实时状态流转、模拟取消并按阶梯规则试算退款金额（`FR-07`） |
| `/{locale}/admin` | 轻运营后台 | 演示用管理台：推进预约单状态机、查看/回复客服咨询、审核/上下架向导（`FR-08`） |
| `/{locale}/login` | 登录与注册 | 邮箱+密码登录/注册（含一键体验测试账号提示，方便本地演示与评审）（`FR-09`） |
| `/{locale}/how-it-works` / `/safety` / `/refund-policy` | 流程与信任合规页 | 6 步服务流程、向导人工实名审核说明、非旅行社免责声明、阶梯退款表（`FR-10`） |

### 3.2 核心非功能性要求（NFR）
- **`NFR-01` 双语完整性**：所有静态文案与种子数据字段（`En`/`Zh`）成对提供，杜绝跨语言混显。
- **`NFR-02` 多币种精度**：底层价格统一以 CNY 整数存储，展示层按汇率表换算并明确标注 `Settled in CNY`。
- **`NFR-03` 响应式与零溢出**：桌面端（1440px）展示完整顶栏导航，移动端优雅折叠；全断点严格保证 `overflow-x` 零异常滚动条。
- **`NFR-04` SEO 友好**：基于 Next.js Server Components 渲染核心列表、详情与攻略页，输出动态 `metadata`（Title/Description/OpenGraph）。
- **`NFR-05` 隐私与防私单**：成交锁定前不向游客暴露 Host 私人手机号/微信号，沟通通过平台咨询与预约单流转。

### 3.3 对标反例集（Anti-Patterns from `loddychina.com` 实测）

| 编号 | Loddy 线上实测反例 | 本项目硬性规避措施 |
| :--- | :--- | :--- |
| `AP-01` | 搜索框 `<select>` 出现**双下拉箭头**（原生箭头 + 自定义图标重叠） | 严格使用 `appearance-none` + 单一 Lucide 图标或自定义无障碍 Select |
| `AP-02` | 部分桌面视口出现**横向滚动条**且导航提前折叠为汉堡菜单 | 规范断点（`lg` 展示完整导航）并对轮播容器独立约束溢出 |
| `AP-03` | 英文页 `/en` 中 Host 签名混杂未翻译的中文/日文 | 数据模型强制分离 `taglineEn/taglineZh` 与 `bioEn/bioZh` 双字段 |
| `AP-04` | 城市卡片指南链接不统一（部分跳 `/cities/*`，部分跳 `/china-travel-guide/*`，部分缺失） | 统一归口为 `/{locale}/cities/[slug]`，并在页内集成该城攻略与向导 |
| `AP-05` | 部分向导卡片缺失时薪，且全站零评价导致冷启动信任薄弱 | Schema 强制 `hourlyRateCny > 0`；增加实名审核徽章、响应时效与真实感种子评价 |
| `AP-06` | 仅靠人工筛选和静态表单，缺少智能规划能力 | 新增 `/{locale}/planner` AI 智能匹配与行程规划器，形成核心差异化 |

---

## 4. 软件系统架构与 API 契约（对应第 8 章：软件系统设计）

### 4.1 技术栈与分层架构
- **运行环境**：Node.js v24 + pnpm + Next.js (App Router) + TypeScript + Tailwind CSS + Lucide Icons
- **数据层**：Prisma ORM + SQLite（`prisma/dev.db`，本地零配置一键启动与重置）
- **校验与测试**：Zod（接口入参校验）+ Vitest（核心领域逻辑单元测试）

```mermaid
flowchart TD
    UI["UI & Presentation Layer<br/>Next.js App Router (RSC + Client Components) / Tailwind"]
    API["Interface Layer<br/>Route Handlers (/api/*) + Zod Validation + Session Cookie"]
    DOMAIN["Business Logic / Domain Layer (src/domain/*)<br/>Booking State Machine · Slot Conflict Check · Refund Calculator · Currency Converter · AI Matcher Engine"]
    DATA["Data Access Layer<br/>Prisma Client (SQLite)"]
    LLM["Optional External LLM Provider<br/>OpenAI-compatible API (graceful fallback to local rule engine)"]

    UI --> API
    UI --> DOMAIN
    API --> DOMAIN
    DOMAIN --> DATA
    DOMAIN -. optional .-> LLM
```

### 4.2 核心 API 契约清单

| Endpoint | Method | 用途 | 核心入参 / 校验 | 返回结构要点 |
| :--- | :--- | :--- | :--- | :--- |
| `/api/hosts` | `GET` | 多维筛选向导 | `city`, `lang`, `specialty`, `gender`, `guests`, `sort` | `{ hosts: HostSummary[], total: number }` |
| `/api/hosts/[id]` | `GET` | 获取向导详情与评价 | path `id` | `{ host, reviews, bookedSlots }` |
| `/api/bookings` | `GET` / `POST` | 查询当前用户预约 / 创建预约请求 | `hostId`, `date`, `startTime`, `durationHours`, `guests`, `displayCurrency`, `notes`（校验档期不冲突、时长/人数合法） | `201 { booking }` 或 `409 SLOT_CONFLICT` |
| `/api/bookings/[id]/status` | `PATCH` | 推进状态机或取消/试算退款 | `nextStatus`（校验状态机合法转换） | `{ booking, refundEstimate? }` |
| `/api/planner/match` | `POST` | **AI 智能向导匹配与行程规划** | `citySlug`, `days`, `guests`, `budgetPerHourCny`, `languages[]`, `interests[]`, `freeText`, `locale` | `{ recommendations: RankedHost[], itinerary: DayPlan[], travelTips: string[], engine: 'rule' \| 'llm' }` |
| `/api/concierge` | `GET` / `POST` | 提交/查看客服咨询 | `email`, `topic`, `message`（无需登录即可提交） | `201 { inquiry }` |
| `/api/auth/register` & `/login` & `/logout` & `/me` | `POST` / `GET` | 轻量会话认证 | `email`, `password`, `preferredName`（HttpOnly Cookie） | `{ user }` |

---

## 5. 视觉设计系统（Design Tokens）
延续并优化 Loddy 的温暖、可信、轻杂志感风格：
- **背景主色**：暖米白 `#FAF7F2` / 卡片纯白 `#FFFFFF` / 浅冰蓝区块 `#EEF4FF`
- **文字与主色**：深海军蓝 `#13224A`（主标题）/ 灰蓝 `#4B587C`（正文）/ 亮宝蓝 `#2563EB`（主按钮与高亮）/ 琥珀金 `#D97706`（评分与精选徽章）
- **形态规范**：胶囊搜索栏与主按钮（`rounded-full`）、卡片大圆角（`rounded-2xl`）+ 柔和暖灰边框（`border-[#E8E2D9]`）。

---

## 6. 迭代交付计划（对应第 4 章：AI 原生敏捷迭代）

- **MVP 阶段 1（核心全栈闭环 + AI 规划器）**：
  1. 初始化 Next.js + Tailwind + Prisma + SQLite 项目结构与分层目录（`src/domain/`, `src/lib/`, `src/components/`, `src/app/`）。
  2. 完成 Prisma Schema 与丰富种子数据（6 大热门城市：上海、西安、北京、成都、杭州、广州；12 位双语向导；各城与通用入境攻略；样例评价与演示账号）。
  3. 落地首页、向导筛选页、向导详情与预约请求、**AI 智能匹配与行程规划器**、统一城市攻略页、我的预约与退款试算、轻量运营后台、双语与多币种切换、悬浮客服咨询窗。
  4. 为核心业务逻辑（预约状态机、阶梯退款计算、AI 匹配打分、档期冲突校验）编写单元测试并通过构建与端到端冒烟验证。
- **阶段 2（按需扩展课程规范资产）**：
  - 基于本规格与真实代码，补齐《智能软件工程》第 5–8 章标准实验文档、完整需求追溯矩阵、架构/时序图以及第 7.9 节人机协作复盘报告。
