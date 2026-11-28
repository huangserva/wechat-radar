# WeChat Radar · 微信群聊情报驾驶舱

> **Local-first WeChat Group Intelligence Cockpit** — 把本机微信群聊与私聊记录转化为高信号情报看板、话题雷达、链接情报库、承诺追踪与多模式 AI 对话实验室。

[![Next.js 16](https://img.shields.io/badge/Next.js-16.2-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![SQLite FTS5](https://img.shields.io/badge/SQLite-FTS5-003b57?logo=sqlite)](https://www.sqlite.org/fts5.html)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

所有数据与索引均在**本机磁盘**运行（默认存储于 `~/.wechat-radar/radar.db`），不依赖云端托管服务；面向 70 万+ 消息量级的真实本地数据设计，内置 FTS5 全文检索、独立来源中继 API 与可选的 OpenAI-compatible 大模型分析管线。

---

## 界面预览

### 驾驶舱 · 情报看板（浅色主题）
![WeChat Radar Dashboard Light](docs/assets/dashboard-light.png)

### 驾驶舱 · 情报看板（深色主题）
![WeChat Radar Dashboard Dark](docs/assets/dashboard-dark.png)

### 消息走势与智能活跃群
![Message Trends and Active Groups](docs/assets/dashboard-trends.png)

### 对话实验室（5 种关系模式 AI 沟通分析）
![Conversation Lab](docs/assets/conversation-lab.png)

---

## 核心能力

### 1. 情报驾驶舱与高信号视图
- **`/` 情报看板**：活跃群 / 总消息 / `@我的` / 静默群核心指标、「今日先看这些」高优队列、关键话题与消息、高信号人物、消息走势图、智能活跃群排行与分类构成。
- **`/topics` 话题雷达**：跨群热门话题聚合、话题升温/降温趋势、跨周走势 sparkline，支持独立日期筛选与流式构建。
- **`/hotspots` 热点信号**：高权重热点排行与来源群标签。
- **`/links` 链接情报**：自动去重的文章 / 工具 / 开源资源视图，保留原始标题、URL、消息版本与安全外链校验。
- **`/commitments` 承诺追踪**：待办与日程聚合，支持按紧急 / 未完成 / 过期及联系人筛选。
- **`/people` & `/profile` 人物驾驶舱与我的画像**：跨群活跃度变化、知识贡献、六维定性画像与历史快照。
- **`/knowledge` 知识库**：按分类与标签筛选的群聊干货沉淀、标签共现关系与版本化引用溯源。
- **`/insights` & `/reviews` 洞察与复盘**：周期性事件、热点排行、话题演进脉络与阶段复盘。
- **`/silence`、`/steward`、`/feedback`、`/mentions`、`/groups`、`/signals`、`/classify`**：沉默成员监测、管家队列、处理反馈、提及追踪、群组分类管理。

### 2. 对话实验室（`/lab`）
- 内置 **5 种沟通分析模式**：职场沟通、情侣/暧昧、家庭/父母、社交/朋友、亲子关系。
- 支持自定义检测维度、可选个人画像背景注入、历史分析缓存回放、证据片段跳转原文。
- 发送消息给 LLM 前需要显式确认，兼容 OpenAI-compatible 接口（如 Qwen / GLM / MiMo / vLLM / llama.cpp）及本地 Codex CLI 兜底。

### 3. 独立来源服务与工作台桥接
- **`/analysis` 后台分析与出处**：实时查看任务队列、推理阶段、已处理/待处理覆盖范围、隔离重试与引用位置。
- **`/clues` 线索中心 & `/sources` 数据接入**：通过本机回环只读 API（`http://127.0.0.1:18766` / `http://127.0.0.1:8766`）对接独立微信来源服务与内容工作台，不重复跑模型、不复制密钥、不自动写入或外部推送。
- **私聊与群聊统一增量同步**：支持通过 `scripts/radar-sync-cron.mjs` 与 LaunchAgent 定时增量重扫（含私聊与群聊）。

---

## 本地数据架构

```text
本机微信解密库 (collector.db / decrypted/*.db)
  ├─► scripts/sync-collector.ts ──► ~/.wechat-radar/radar.db (SQLite + FTS5)
  │                                       └─► Next.js 16 App Router 驾驶舱页面 & API
  └─► 独立微信来源服务 (127.0.0.1:18766)
        └─► /api/source/* 中继 API ──► /analysis · /clues · /sources
```

---

## 快速开始

### 环境要求
- Node.js 20+
- pnpm 9+

### 安装与启动

```bash
git clone https://github.com/huangserva/wechat-radar.git
cd wechat-radar
pnpm install
pnpm rebuild better-sqlite3
cp .env.example .env.local
```

先用**演示数据**体验完整界面（不会触碰真实微信目录）：

```bash
WECHAT_RADAR_DATA_DIR=/tmp/wechat-radar-demo pnpm run demo:seed
WECHAT_RADAR_DEMO=1 WECHAT_RADAR_DATA_DIR=/tmp/wechat-radar-demo pnpm dev
```

打开浏览器访问 `http://localhost:3000`；首次接入本地真实数据时可访问 `/setup` 完成向导配置。

---

## 常用配置与脚本

私有配置统一放在 `.env.local`（已加入 `.gitignore`，切勿提交真实密钥或本地路径），完整变量说明见 [`.env.example`](.env.example)：

- **本地数据路径**：`WECHAT_RADAR_DATA_DIR`、`WECHAT_RADAR_WECHAT_ASSISTANT_DIR`、`WECHAT_RADAR_COLLECTOR_DB`、`WECHAT_RADAR_DECRYPTED_DIR`
- **数据源与身份**：`WECHAT_RADAR_DATA_SOURCE=db`、`WECHAT_RADAR_SELF_WXID`、`WECHAT_RADAR_MY_NAMES`
- **大模型配置**：`WECHAT_RADAR_LAB_PROVIDER`、`WECHAT_RADAR_LAB_BASE_URL`、`WECHAT_RADAR_LAB_API_KEY`、`WECHAT_RADAR_LAB_MODEL`、`WECHAT_RADAR_LLM_MODELS`
- **独立来源与工作台桥接**：`WECHAT_RADAR_SOURCE_URL`、`WECHAT_RADAR_WORKBENCH_URL`、`WECHAT_RADAR_ANALYSIS_DIR`

### 常用命令

```bash
pnpm dev            # 本地开发启动
pnpm build          # 生产构建
pnpm start          # 启动生产服务
pnpm test           # 运行单测套件
pnpm db:backup      # 备份本地 radar.db
pnpm demo:seed      # 生成演示数据
```

维护与管线脚本：

```bash
pnpm exec tsx scripts/sync-collector.ts      # 同步 collector.db 到 ~/.wechat-radar/radar.db
pnpm exec tsx scripts/run-topics-links.ts    # 提取与丰富近期话题和链接
pnpm exec tsx scripts/migrate-fts5.ts        # 创建或修复 FTS5 全文索引
pnpm exec tsx scripts/classify-knowledge.ts  # 知识条目分类
```

---

## 目录结构

```text
app/          Next.js 16 App Router 页面与 API 路由
components/   共享驾驶舱 UI 与图表组件
lib/          SQLite / FTS5 适配层、来源中继、话题/链接/沉默/画像分析与单测
scripts/      本地同步、解密编排、迁移、定时任务与演示数据脚本
docs/assets/  README 展示截图与文档资源
```

---

## 隐私与安全边界

- 真实微信数据库、解密产物、密钥与 `.env.local` 均保存在仓库外部并受 `.gitignore` 保护。
- 外部链接统一经过安全 URL 校验。
- 大模型分析为显式可选能力；请在确认隐私边界后再配置外部 API。
- 请勿将包含真实聊天记录的数据库、截图或导出文件提交到公开仓库。详情见 [`PRIVACY.md`](PRIVACY.md) 与 [`SECURITY.md`](SECURITY.md)。

---

## License

[MIT](LICENSE) © [huangserva](https://github.com/huangserva)
