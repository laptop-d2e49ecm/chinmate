# ChinMate 数据库迁移门禁、连接核验、备份恢复与切换方案（Batch 3）

> **核心原则**：普通应用构建（Netlify / Vercel / Render）只执行 `prisma generate && next build`，**绝不自动执行 `prisma db push`、`prisma migrate deploy` 或 `prisma/seed.ts`**。所有正式迁移入口（`db:migrate:status`、`db:migrate:deploy`、`db:migrate:resolve`）均内嵌数据库身份核验，未通过身份门禁时在调用 Prisma 之前直接以退出码 `1` 中止。

---

## 一、统一迁移编号规划

| 迁移目录 | 归属批次 | 状态 | 内容说明 |
| :--- | :---: | :---: | :--- |
| `prisma/migrations/0001_init` | Batch 3 | **已生成（含显式 `BEGIN/COMMIT`，待审批后 Baseline 标记）** | 原始 `HEAD` 全量 8 张表基线 DDL（不含 Batch 3 字段与索引） |
| `prisma/migrations/0002_booking_idempotency_and_indexes` | Batch 3 | **已生成（含显式 `BEGIN/COMMIT`，待审批后发布）** | 三步无损新增 `BookingRequest.idempotencyKey`、回填旧行、加 `(travelerId, idempotencyKey)` 复合唯一键与 `(hostId, date, status)` 索引 |
| `prisma/migrations/0003_booking_dispute_and_cancel_request` | Batch 2 | **已生成（含显式 `BEGIN/COMMIT`，26 条 CHECK + 不可变触发器，待审批后发布）** | 履约/争议/模拟资金三维度解耦、`paidAmountCny`（累计模拟实付）、Host 取消申请审批、不可变操作幂等表与审计表 |
| `prisma/migrations/0004_host_vetting_and_notification_jobs` | Batch 4 | 预留（尚未生成） | `HostProfile` 默认值与独立身份核验字段、`NotificationJob` 持久化通知任务表 |

---

## 二、迁移连接身份检查（已内嵌至正式迁移入口）

### 1. 连接类型要求（Supabase / PostgreSQL）
- **允许用于迁移**：PostgreSQL Direct 连接（端口 `5432`）或 Supabase **Session Pooler（端口 `5432`）**。
- **禁止用于迁移**：Supabase **Transaction Pooler（端口 `6543`）**（不支持 Prisma Advisory Lock 与长事务 DDL）。

### 2. 内嵌式程序化门禁（Fail-Closed，并与 Prisma Datasource 强一致）
所有正式迁移脚本均通过 `scripts/run-guarded-migration.ts` 包装：
- 启动 Prisma CLI 前自动解析 `prisma/schema.prisma` 的 `datasource` 块（与 Prisma Migrate 规则一致：`directUrl` 优先于 `url`），确保校验的环境变量名就是 Prisma CLI 实际使用的连接变量；
- 自动检查并拦截冲突的 `prisma/.env` 文件（避免 Prisma CLI 静默读取与根 `.env`/`process.env` 不同的连接）；
- 调用 `verifyMigrationTargetIdentity()` 校验 `host`、`port`（拒绝 `6543`）、`databaseName`、`isSupabase` 与 `supabaseProjectRef`，**不打印任何密码或完整连接串**；任意一项缺失或不精确匹配均直接退出 `1`，不会触碰数据库；校验通过后显式传入 `--schema` 与锁定后的已校验环境变量调用本地 Prisma CLI。

```powershell
# 执行任何正式迁移命令前，先显式声明预期目标库身份：
$env:MIGRATION_TARGET_ENV="test"                                      # test | production
$env:MIGRATION_EXPECTED_DB_HOST="aws-1-ap-southeast-1.pooler.supabase.com"
$env:MIGRATION_EXPECTED_DB_NAME="postgres"
$env:MIGRATION_EXPECTED_SUPABASE_PROJECT_REF="huvpultacttmsvqtgxyq"   # Supabase 必填

# 可选：只做连接身份预检（不连接 Prisma）
pnpm run db:migrate:check

# 正式受保护迁移入口（均内置上述身份校验，未配置或失配直接失败）：
pnpm run db:migrate:status
pnpm run db:migrate:resolve -- --applied 0001_init
pnpm run db:migrate:deploy
```

---

## 三、备份、差异核验与审批发布门禁

### 门禁 1：全量备份与完整性校验
1. **Supabase 备份**：进入 Supabase Dashboard → **Database → Backups** 确认最新备份/手动快照已落盘并记录 UTC 时间戳。
2. **逻辑导出快照（推荐每次迁移前执行，切勿提交到 Git）**：
   ```bash
   pg_dump "$DATABASE_URL" --format=plain --no-owner --no-acl -f "backup_pre_0002_$(date +%Y%m%d_%H%M%S).sql"
   ```
3. **备份校验**：确认备份文件非空且包含全部 8 张核心表定义与数据；记录迁移前核心表行数快照（至少含 `User`、`HostProfile`、`BookingRequest`、`BookingMessage`、`Review`）。

### 门禁 2：只读 Schema 差异检查（Baseline 前必须确认零意外漂移）
```powershell
pnpm exec prisma migrate diff --from-url "$env:DATABASE_URL" --to-schema-datamodel prisma/schema.prisma --script
```
- 预期输出**仅包含** `BookingRequest.idempotencyKey` 列及 2 个新索引；若出现任何其他漂移，立即中止并先定位原因。

### 门禁 3：逐行审阅迁移 SQL
- 确认 `0001_init/migration.sql` 与 `0002_booking_idempotency_and_indexes/migration.sql` 均包裹在显式 `BEGIN; ... COMMIT;` 中，无任何非预期破坏性 DDL。

---

## 四、应用与数据库切换方案（避免新旧版本不兼容）

### 为什么必须按序切换
- `0002` 将 `BookingRequest.idempotencyKey` 设为 `NOT NULL` 且无数据库默认生成值：
  - **若先发 Batch 3 应用、后跑 `0002`**：Batch 3 代码读写 `idempotencyKey` 会报列不存在（`42703`）。
  - **若先跑 `0002`、仍长期运行 Batch 1 应用**：Batch 1 的 `POST /api/bookings` 不传 `idempotencyKey`，会触发 `NOT NULL` 约束报错（`23502`）。

### 受控维护窗口切换步骤（推荐用于当前测试站 / 低流量准生产）
1. **进入短暂维护窗口（约 2–5 分钟）**：暂停预约写入入口或公告测试维护，确认无在途并发写入。
2. **声明预期目标环境变量并核验连接身份**：配置 `MIGRATION_TARGET_ENV` 与 `MIGRATION_EXPECTED_*`，先执行 `pnpm run db:migrate:check` 确认通过。
3. **留存并校验备份**（见门禁 1）。
4. **只读核验漂移**（见门禁 2）。
5. **通过受保护入口建立 Baseline 并执行 `0002`**：
   ```powershell
   # 仅首次在已有库建立基线时执行一次（内置连接身份门禁）：
   pnpm run db:migrate:resolve -- --applied 0001_init
   pnpm run db:migrate:status

   # 确认待执行列表仅有 0002_booking_idempotency_and_indexes 后执行：
   pnpm run db:migrate:deploy
   pnpm run db:migrate:status
   ```
6. **对账**：核对迁移后 `BookingRequest` 总行数与迁移前一致、零 `NULL` 幂等键、历史行均为 `legacy-<id>`。
7. **发布 Batch 3 应用**：推送/触发 Netlify 部署 Batch 3（构建仅执行 `prisma generate && next build`），上线后立即执行烟雾测试（缺 `Idempotency-Key` 返 `400`、正常预约 `201`、同键重试 `200`、同键异参 `409`）。

> **零停机替代说明（未来高流量正式生产）**：未来面对无法短停写入的场景，严格采用 **Expand-and-Contract 两阶段发布**——阶段 1 先只加可空列并上线兼容读写的新代码；阶段 2 再回填旧行并加 `NOT NULL` 与唯一约束，消除切换窗口报错。

---

## 五、失败恢复与回滚说明

> **红线原则**：`_prisma_migrations` 是不可变迁移审计账本。**严禁手工 `DELETE` 或篡改 `_prisma_migrations` 中已成功提交的迁移历史记录**（删除成功记录会导致 Git 迁移目录与数据库状态漂移，并在后续发布中触发重复执行或校验和冲突）。

### 场景 1：`0002` 迁移执行中途报错（尚未提交成功）
1. **原子回滚保证**：`0002/migration.sql` 已包裹在显式 `BEGIN; ... COMMIT;` 中，任一语句失败都会由 PostgreSQL 整事务回滚，不会留下“半成品列”或“只建了一半索引”的脏结构。
2. **清理未完成的失败状态记录**：`prisma migrate deploy` 中途失败后会在 `_prisma_migrations` 中留下 `finished_at IS NULL` 的未完成记录，阻止后续迁移执行。确认库结构已回滚且定位根因后，通过受保护入口标记该次失败执行已回滚：
   ```powershell
   pnpm run db:migrate:status
   pnpm run db:migrate:resolve -- --rolled-back 0002_booking_idempotency_and_indexes
   pnpm run db:migrate:status
   ```
   修复并经独立本地测试库重新验证后，再执行 `pnpm run db:migrate:deploy`（**严禁**使用 `prisma db push --force-reset` 强行跳过）。

### 场景 2：`0002` 迁移已提交成功，但 Batch 3 应用验证异常需回退
> **关键约束**：按优先级依次选择以下合规方案，**绝不手工删除已成功的 `_prisma_migrations` 历史记录**。

- **方案 A（推荐优先：向前修复 Roll-Forward）**：
  - 保留已成功提交的 `0002` 结构与迁移历史不动；若缺陷位于 Batch 3 应用代码，优先定位并向前发布修复版本，避免对已落库结构做破坏性逆向操作。
- **方案 B（维护窗口内无新增业务数据时：全量备份 / PITR 整体还原）**：
  1. 保持写入暂停；
  2. 通过 Supabase Dashboard → **Database → Backups / Point-in-Time Recovery** 整体还原至迁移前快照（或将迁移前 `pg_dump` 文件还原至新库并切换 `DATABASE_URL`）：
     ```bash
     psql "$RECOVERY_DATABASE_URL" -v ON_ERROR_STOP=1 -f backup_pre_0002_YYYYMMDD_HHMMSS.sql
     ```
     整体还原会使业务数据与 `_prisma_migrations` 一致回到迁移前状态，无需也不得手工删改迁移记录；
  3. 回滚 Netlify 部署至 Batch 1 版本，核对 `pnpm run db:migrate:status` 与表行数后恢复访问。
- **方案 C（已产生需保留的新数据且必须回退应用至 Batch 1：新增正向补偿迁移）**：
  - 不删列、不删除 `_prisma_migrations` 中 `0002` 的成功记录；
  - 编写并经评审后通过正式迁移通道顺序发布一条**新的正向兼容迁移**（例如在显式 `BEGIN; ... COMMIT;` 中仅放宽 `ALTER TABLE "BookingRequest" ALTER COLUMN "idempotencyKey" DROP NOT NULL;` 或调整约束以兼容 Batch 1 写入），由 `pnpm run db:migrate:deploy` 记入新的迁移历史记录；
  - 确认 Batch 1 可正常读写且新增数据完整保留后再恢复流量，后续重新升级 Batch 3 时再按新序号迁移补齐回填与 `NOT NULL` 约束。

---

## 六、Batch 2（`0003`）迁移前全量只读预检与历史核账 SOP

### 1. 执行 `0003` 前必跑的 6 项只读预检 SQL
在执行 `0003_booking_dispute_and_cancel_request` 前，必须在目标库运行以下全部 6 条只读查询（其中枚举白名单与最终 PostgreSQL `CHECK` 约束 100% 一致，且显式检查 `IS NULL` 与 `BIGINT` 防溢出）：

```sql
-- 0) 核验目标库实际 NOT NULL 定义（预期全部 is_nullable = 'NO'）
SELECT column_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'BookingRequest'
  AND column_name IN ('status','escrowStatus','totalCny','depositCny','balanceCny','refundAmountCny')
ORDER BY column_name;

-- 1) 拆分金额不等或存在 NULL（BIGINT 防 INT4 加法溢出）
SELECT COUNT(*) AS split_mismatch_or_null_cnt
FROM "BookingRequest"
WHERE "totalCny" IS NULL
   OR "depositCny" IS NULL
   OR "balanceCny" IS NULL
   OR "totalCny"::BIGINT <> ("depositCny"::BIGINT + "balanceCny"::BIGINT);

-- 2) 负金额或 NULL
SELECT COUNT(*) AS negative_or_null_amount_cnt
FROM "BookingRequest"
WHERE "totalCny" IS NULL OR "totalCny" < 0
   OR "depositCny" IS NULL OR "depositCny" < 0
   OR "balanceCny" IS NULL OR "balanceCny" < 0
   OR "refundAmountCny" IS NULL OR "refundAmountCny" < 0;

-- 3) 退款超过订单总价或 NULL
SELECT COUNT(*) AS refund_gt_total_cnt
FROM "BookingRequest"
WHERE "refundAmountCny" IS NULL OR "totalCny" IS NULL OR "refundAmountCny" > "totalCny";

-- 4) 非法或 NULL status（与 chk_booking_status_valid 完全一致）
SELECT COUNT(*) AS invalid_or_null_status_cnt
FROM "BookingRequest"
WHERE "status" IS NULL
   OR "status" NOT IN (
     'SUBMITTED','CONFIRMED','DEPOSIT_PAID','BALANCE_PAID',
     'DISPUTED','DISPUTE_RESOLVED','COMPLETED','CANCELLED','REFUNDED'
   );

-- 5) 非法或 NULL escrowStatus（与 chk_booking_escrow_status_valid 完全一致）
SELECT COUNT(*) AS invalid_or_null_escrow_cnt
FROM "BookingRequest"
WHERE "escrowStatus" IS NULL
   OR "escrowStatus" NOT IN (
     'NONE','DEPOSIT_HELD','FULL_HELD','DISPUTED_FROZEN',
     'PENDING_SETTLEMENT','PARTIALLY_REFUNDED_PENDING_SETTLEMENT',
     'RELEASED_TO_HOST','REFUNDED'
   );
```

- **异常处理流程**：任一项计数 `> 0` 或列允许 `NULL` 时，**立即中止 `0003` 发布**；导出异常订单 `id`/`bookingCode` 清单由人工核查并提交独立审批修复工单，复跑全部 6 项预检确认归零后再部署。**严禁 `0003` 迁移脚本静默篡改历史 `totalCny`/`depositCny`/`balanceCny`/`refundAmountCny`**。
- **历史不确定订单核账 SOP**：`0003` 回填中除 5 组明确无歧义组合外，其余历史行均标记 `paidAmountBackfillUncertain = true`（`paidAmountCny` 仅暂填 `refundAmountCny` 作为满足 `CHECK` 的临时数学占位值，绝非已证明实付），系统阻断全部 12 个常规业务动作；仅可由管理员凭可信历史证据通过 `ADMIN_RECONCILE_HISTORICAL_PAYMENT` 核账并通过多维一致性检查后解除阻断。
- **测试库 Seed 重置运维说明**：`BookingOperationIdempotency` 与 `BookingAuditEvent` 受 `ON DELETE RESTRICT`（及 `ON UPDATE RESTRICT`）外键与 `BEFORE UPDATE OR DELETE` 不可变触发器保护。已产生不可变审计/幂等记录的测试数据库**不能**通过普通 `BookingRequest.deleteMany()`（即 `seed.ts --force`）清空重置，必须通过重建独立测试数据库完成重置；严禁为便于重置而削弱不可变触发器或外键 `RESTRICT` 策略。

---

## 七、独立集成测试数据库默认 Host 限制

真实 PostgreSQL 并发/幂等集成测试（`tests/booking-concurrency.integration.test.ts`）通过 `verifyIsolatedIntegrationTestDatabase(process.env)` 实施严格防护：
- **默认 Host 限制**：仅允许本地回环地址（`127.0.0.1`、`localhost`、`::1` / `[::1]`）；任何非本地 Host 默认以 `TEST_DB_NON_LOCAL_HOST_FORBIDDEN` 拒绝，防止误连远程云数据库（如 AWS RDS、Neon、Render 等）。
- **远程专用 CI 测试库显式放行**：仅当显式设置 `TEST_POSTGRES_ALLOW_REMOTE_HOST=true` 时才允许非本地专用测试 Host，但仍强制保留其余全部门禁：
  1. 硬性禁止任何 `.supabase.com` / `.supabase.co` 目标（即使开启 `ALLOW_REMOTE_HOST` 也永久禁止）；
  2. 硬性禁止端口 `6543`；
  3. 必须设置 `TEST_POSTGRES_ALLOW_ISOLATED_DB=true`；
  4. 精确匹配 `TEST_POSTGRES_EXPECTED_HOST` 与含 `test` 的 `TEST_POSTGRES_EXPECTED_DB_NAME`；
  5. 解析后的目标身份（`host + port + databaseName + projectRef`）不得与主 `DATABASE_URL` 相同。
