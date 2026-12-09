# ChinMate（同行中国）Vercel 免费上线指南（5 分钟拿永久公网网址）

> 本仓库已完成 **Vercel + 云端 PostgreSQL** 全部适配：首次部署时会自动建表并灌入 **上海 / 北京 / 长沙 3 城、9 位向导、6 篇攻略、4 笔多阶段演示订单与 3 个一键演示账号**；后续再次推送代码时**不会清空已有数据**。

## 第 1 步：把代码推送到你的 GitHub 仓库

1. 打开 [github.com/new](https://github.com/new) 新建一个仓库（例如 `chinmate`，公开或私有都可以，**不要勾选**初始化 README）。
2. 在本目录 `d:\Projects\my\vibecodig` 的终端执行（把下面链接换成你新建仓库的地址）：

```bash
git remote add origin https://github.com/你的用户名/chinmate.git
git push -u origin main
```

## 第 2 步：在 Vercel 导入项目

1. 用 GitHub 登录 [vercel.com](https://vercel.com) → 点击 **Add New → Project** → 选择刚才的 `chinmate` 仓库 → 点击 **Import**。
2. **先别急着点 Deploy**，或者先点一次（若因缺 `DATABASE_URL` 失败也没关系，按第 3 步绑定数据库后点 **Redeploy** 即可）。

## 第 3 步：一键绑定免费云数据库（Neon Postgres，零信用卡）

1. 在 Vercel 该项目页顶部点 **Storage** → **Create Database** → 选择 **Neon (Serverless Postgres)**（免费版足够课程演示和朋友体验）→ 点击 **Create & Connect**。
   - Vercel 会自动往项目环境变量里注入 `DATABASE_URL`！
   - *(如果你自己已有 Supabase 或 Neon 账号，也可以直接去 Project **Settings → Environment Variables** 手动填入 `DATABASE_URL`。)*
2. 在 **Settings → Environment Variables** 中再补加 1 个变量：
   - `SESSION_SECRET`：随便填一串 32 位以上随机字母数字（例如 `chinmate_prod_secret_2026_xupt_9f8a7b6c`）。
   - *(可选)* 如果想让 AI 规划器用真实大模型润色，可额外加 `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL`；**不填也能 100% 稳定运行内置智能匹配引擎，零费用**！

## 第 4 步：重新部署并分享公网网址

1. 回到 **Deployments** 点右上角 **Redeploy**，等待约 1–2 分钟看到 **Ready** 即可！
2. 把生成的 `https://chinmate-xxxx.vercel.app` 发给同学、朋友或老师：
   - 手机、电脑全球都能直接打开；
   - 点右上角 **「登录 / 切换身份」** 即可免密码一键体验 **游客 / 向导 / 管理员** 全部 3 个视角！
