# ChinMate（同行中国）· 需求分析 —— 领域模型（AN-02）

> 文档编号：AN-02 ｜ 编写日期：2026-12-09 ｜ 文档状态：待审核 ｜ 上游文档：BRS v1.1、URS-01、AN-01
>
> **建模规范（严格遵循课件 5.5《领域模型》）**：
> 1. 领域模型是对真实世界业务对象及关系的抽象，仅包含**概念类名、逻辑属性与命名关联（含重数）**，**不包含方法/操作**；
> 2. **任何属性都不表示外键**（不出现 `cityId`、`hostId`、`userId` 等数据库实现字段，实体间关系全部通过 UML 关联表达）；
> 3. 显式区分**描述性概念类**（如 `HostProfile` 描述向导长期服务规格，`BookingRequest` 表示具体某日的单次预约事件；`City` 与 `TravelGuide` 分离）。

---

## 一、概念领域模型类图（标准 UML 类图，PlantUML）

![ChinMate 概念领域模型 UML 类图](./diagrams/05_an02_domain_model.svg)

<details>
<summary>查看 / 编辑 PlantUML 源码</summary>

```plantuml
@startuml
title ChinMate 概念领域模型（Domain Model）
hide circle
hide methods
skinparam classAttributeIconSize 0
skinparam shadowing false

class Traveler {
  email
  preferredName
  preferredLocale
  preferredCurrency
}

class Operator {
  email
  name
  roleType
}

class City {
  slug
  region
  nameEn
  nameZh
  summaryEn
  summaryZh
}

class TravelGuide {
  slug
  category
  titleEn
  titleZh
  summaryEn
  summaryZh
  contentEn
  contentZh
  readingMinutes
}

class HostProfile {
  displayName
  hostTier
  licenseVerified
  taglineEn
  taglineZh
  bioEn
  bioZh
  gender
  languages
  specialties
  hourlyRateCny
  minHours
  maxHours
  maxGuests
  availabilitySlots
  approvalStatus
  responseHours
}

class BookingRequest {
  bookingCode
  serviceDate
  startTime
  durationHours
  guestCount
  hourlyRateSnapshotCny
  totalCny
  depositRatioSnapshot
  depositCny
  balanceCny
  displayCurrency
  notes
  status
  freeRescheduleUsed
}

class PaymentRecord {
  paymentStage
  amountCny
  paymentStatus
  channelRef
  paidAt
}

class TaxiCard {
  meetingPointEn
  meetingPointZh
  driverNoteZh
  emergencyContact
}

class Review {
  rating
  commentEn
  commentZh
  createdAt
}

class ConciergeInquiry {
  contactEmail
  topic
  message
  inquiryStatus
  replyNote
}

class PolicyConfig {
  depositRatio
  freeCancelHours
  balanceDueHours
  currencyRates
}

City "1" --> "*" HostProfile : 拥有常驻向导 >
City "0..1" --> "*" TravelGuide : 关联城市攻略 >
Traveler "1" --> "*" BookingRequest : 发起预约 >
HostProfile "1" --> "*" BookingRequest : 承接预约 >
BookingRequest "1" --> "0..2" PaymentRecord : 包含定金与尾款记录 >
BookingRequest "1" --> "0..1" TaxiCard : 锁档后生成打车卡 >
BookingRequest "1" --> "0..1" Review : 完单后产生评价 >
Traveler "1" --> "*" Review : 撰写评价 >
HostProfile "1" --> "*" Review : 收获评价 >
Operator "1" --> "*" HostProfile : 审核准入 >
Operator "1" --> "*" BookingRequest : 协调确认状态 >
Operator "1" --> "*" ConciergeInquiry : 跟进回复 >
Traveler "0..1" --> "*" ConciergeInquiry : 发起咨询 >
Operator "1" --> "1" PolicyConfig : 维护业务参数 >
@enduml
```

</details>

---

## 二、核心概念类说明（11 个概念类）

| 概念类 | 类别 | 核心职责与业务含义 | 关键属性说明（均为原子/逻辑属性，无外键） |
| :--- | :--- | :--- | :--- |
| `Traveler` | 角色对象 | 来华海外游客 | 邮箱、称呼、默认语言与参考货币偏好 |
| `Operator` | 角色对象 | 平台运营顾问与管理员 | 邮箱、姓名、角色类别（`OPERATOR` / `ADMIN`） |
| `City` | 地点对象 | 中国入境服务城市 | 唯一短标识、区域、中英名称与简介 |
| `TravelGuide` | 描述性概念类 | 入境通用与城市实用攻略 | 分类（支付/免签/交通/城市）、双语标题摘要正文（可独立于城市作为全国通用攻略） |
| `HostProfile` | 描述性概念类 | 本地向导长期服务规格与资质 | `hostTier`（`LICENSED_GUIDE` 持证导游 / `LOCAL_COMPANION` 本地陪伴者）、导游证核验标识、双语简介、CNY 时薪、时长/人数上下限、审核状态 |
| `BookingRequest` | 事件/交易对象 | 单次预约请求与履约主单 | 预约单号、服务日期时段、人数、**价格与定金比例快照**（保证调价不回溯）、当前状态、免费改期是否已用 |
| `PaymentRecord` | 凭证/交易对象 | 分阶段资金流水（定金/尾款/退款） | 支付阶段（`DEPOSIT_30` / `BALANCE_70` / `FULL_100` / `REFUND`）、CNY 金额、支付状态 |
| `TaxiCard` | 交付物对象 | 锁档后解锁的中英双语打车卡 | 双语会合点、给中国出租车司机的中文地址卡、平台紧急联络提示 |
| `Review` | 反馈对象 | 绑定已完成订单的真实双语评价 | 1–5 整数评分、中英评语、创建时间 |
| `ConciergeInquiry` | 沟通事件对象 | 免登录人工顾问行前咨询工单 | 联系邮箱、咨询主题、问题正文、处理状态与回复备注 |
| `PolicyConfig` | 规则配置对象 | 平台可配置核心履约参数 | 定金比例（30%）、免费退改时限（72h）、尾款截止时限（24h）、参考汇率表 |

---

## 三、核心领域不变式（Domain Invariants）

1. **描述性与实例分离**：`HostProfile` 变更时薪或 `PolicyConfig` 调整定金比例时，不得改变已有 `BookingRequest` 上的 `hourlyRateSnapshotCny`、`depositRatioSnapshot`、`depositCny`、`balanceCny`（承接 `BR-06`）。
2. **档期互斥不变式**：关联至同一 `HostProfile` 且 `serviceDate` 相同、处于活跃态（`SUBMITTED` / `REVIEWING` / `CONFIRMED` / `DEPOSIT_PAID` / `BALANCE_PAID`）的 `BookingRequest`，其 `[startTime, startTime + durationHours)` 区间两两不得重叠（承接 `BR-02`）。
3. **打车卡生成前提**：仅当 `BookingRequest.status` 达到 `DEPOSIT_PAID` 或以上时，才存在关联的 `TaxiCard`（承接 `BR-07`）。
4. **单订单唯一评价**：每笔 `BookingRequest` 仅在 `status == COMPLETED` 后最多关联 `1` 条 `Review`（承接 `BR-08`）。
