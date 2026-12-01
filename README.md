# Brightly PK

> 高中数学实时答题 PK 平台：自定义题库、限时抢答、积分天梯、错题沉淀、AI 题目录入。

![对战界面](docs/screenshots/02-battle.png)

Brightly PK 最初来自我和一位好友对高中学习方式的一点“幻想”：

**练习不一定非得像服刑，反馈也不该只能等到下一次月考。**

于是有了这个项目：把刷题做成 1v1 限时抢答，答错自动进错题本，题目可以直接用截图 + AI 录进自己的题库。首期题库聚焦高中数学（258 道，含解析与 LaTeX）。

[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](LICENSE)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522.5-339933.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-14-black.svg)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6.svg)](https://www.typescriptlang.org/)

---

## 功能

### 实时对战

- 天梯排位、2 人房间、单人练习三种模式
- 简单 / 中等 / 困难三档难度，限时抢答
- 按正确性与答题耗时动态计分，实时更新天梯
- 无人可匹配时自动接入陪练 AI，随时能开一局
- 答错题目自动进入个人错题本

### 题库与 AI 录入

- 内置 258 道高中数学题，覆盖选择、多选、填空，带完整解析
- 题库支持搜索、难度 / 题型筛选、收藏
- Studio 工作台：截屏 `Ctrl+V` 粘贴题目图片，调用任意 OpenAI 兼容多模态接口做 OCR，直接结构化为 LaTeX 题目
- 一键生成变式题、题型拔高、AI 错因诊断、LaTeX 规范化
- 左侧编辑、右侧 KaTeX 实时预览，确认后直接入库

### 错题本

- 自动记录对局与自测中的错题
- 展示你的作答、正确答案、完整解析与错因
- 一键导出 Markdown，可直接放进 Obsidian / Notion

### 社交

- 好友申请、好友列表、天梯积分与胜负展示
- 一对一实时私信，支持一键邀请好友开房间 PK
- 世界聊天大厅，全站实时广播
- Base64 敏感词库 + DFA 审查，自动掩码脱敏

---

## 截图

| 对战竞技场 | 题库中心 |
| --- | --- |
| ![对战](docs/screenshots/02-battle.png) | ![题库](docs/screenshots/03-qbank.png) |

| AI 题目录入 Studio | 错题本 |
| --- | --- |
| ![Studio](docs/screenshots/08-studio.png) | ![错题本](docs/screenshots/05-error-bank.png) |

| 天梯榜 | 好友私聊 |
| --- | --- |
| ![天梯](docs/screenshots/04-leaderboard.png) | ![私聊](docs/screenshots/06-social.png) |

| 世界聊天 | 竞技大厅 |
| --- | --- |
| ![世界聊天](docs/screenshots/07-world-chat.png) | ![大厅](docs/screenshots/01-lobby.png) |

---

## 技术栈

| 层 | 选型 |
| --- | --- |
| 前端 | Next.js 14 App Router、React 18、TypeScript、Tailwind CSS |
| 数学排版 | KaTeX（自建 LaTeX 混合文本渲染器） |
| 服务端 | Node.js 原生 HTTP + Next.js 自定义 server |
| 实时通信 | `ws`，与 HTTP 共用端口，统一房间 / 匹配 / 对局状态机 |
| 数据库 | Node.js 内置 `node:sqlite`（`DatabaseSync`），WAL 模式 |
| 数据层 | `IDatabaseAdapter` 仓储接口，可按同一契约替换为 PostgreSQL / MySQL |
| AI | 任意 OpenAI 兼容 Chat Completions 接口（支持多模态图片输入） |
| 安全 | scrypt 加盐密码哈希、HttpOnly Cookie、DFA 敏感词审查 |

---

## 快速开始

### 环境要求

- **Node.js >= 22.5**（项目依赖内置的 `node:sqlite`，推荐 Node 24）
- npm
- 现代浏览器（需要 WebSocket）

### 安装与启动

```bash
git clone https://github.com/connectedGraph/BrightlyPk.git
cd BrightlyPk

./install.sh          # 安装依赖并初始化 SQLite 数据库
cp .env.example .env.local
# 编辑 .env.local，按需填写 LLM 配置

npm run dev
```

打开 <http://localhost:3000>。

首次启动会自动建表，并从 `data/seed/questions.json` 灌入 258 道种子题。

### 演示账号

数据库初始化时会创建三个演示用户，密码均为 `123456`：

| 用户名 | 天梯积分 |
| --- | --- |
| 极速挑战者 | 1250 |
| 几何大师 | 1180 |
| 函数开拓者 | 1050 |

### 配置 AI 题目录入（可选）

Studio 的图片 OCR、变式题等功能需要一个 OpenAI 兼容的多模态接口：

```bash
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_API_KEY=sk-xxxx
OPENAI_MODEL=gpt-4o-mini
```

不配置也能正常使用对战、题库、错题本、社交等功能，只是 AI 录入不可用。

### 生产构建

```bash
npm run build
npm start
```

---

## 环境变量

| 变量 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `PORT` | 否 | `3000` | HTTP / WebSocket 监听端口 |
| `DB_TYPE` | 否 | `sqlite` | 数据库类型，目前实现 `sqlite` |
| `JWT_SECRET` | 生产环境建议 | 进程级随机值 | 登录 Cookie 签名密钥；不配置时重启会使旧登录态失效 |
| `OPENAI_BASE_URL` | 否 | `https://api.openai.com/v1` | OpenAI 兼容接口地址 |
| `OPENAI_API_KEY` | 否 | 空 | 接口密钥 |
| `OPENAI_MODEL` | 否 | `gpt-4o-mini` | 支持图片输入的模型名 |
| `HTTP_PROXY` / `HTTPS_PROXY` | 否 | 空 | 访问 LLM 时使用的代理，例如 `http://127.0.0.1:7890` |

---

## 项目结构

```text
BrightlyPk/
├── server.ts                    # 统一 HTTP + Next.js + WebSocket 服务入口
├── install.sh                   # 幂等安装与环境检测
├── data/
│   ├── seed/questions.json      # 258 道高中数学种子题库
│   └── brightly.db              # 本地 SQLite（首次启动自动生成，已 gitignore）
├── docs/screenshots/            # README 截图
├── src/
│   ├── app/                     # Next.js App Router 页面与 API
│   │   ├── page.tsx             # 竞技大厅 / 对战
│   │   ├── admin/               # Studio 题库管理与 AI 录入
│   │   ├── qbank/               # 题库中心
│   │   ├── error-bank/          # 错题本
│   │   ├── leaderboard/         # 天梯榜
│   │   ├── social/              # 好友与私聊
│   │   ├── world-chat/          # 世界聊天
│   │   └── api/                 # Auth / Questions / LLM / Chat / Audit ...
│   ├── components/              # MathView / QuestionForm / Navbar 等
│   ├── db/                      # 数据层
│   │   ├── adapter.interface.ts # IDatabaseAdapter 仓储接口
│   │   ├── schema.ts            # 实体定义
│   │   └── sqlite/              # SQLite 适配器、建表、种子灌入
│   ├── lib/
│   │   ├── auth.ts              # scrypt 密码哈希与登录态
│   │   ├── ws-server.ts         # 匹配、房间、对局状态机
│   │   ├── math-latex.ts        # LaTeX 混合文本渲染
│   │   ├── audit/               # 敏感词审查
│   │   └── llm/                 # OpenAI 兼容客户端与提示词
│   └── app/globals.css
├── scripts/                     # 陪练机器人、聊天测试、词库生成
└── legacy/Brightly pk/          # v1 原生 HTML / Node 原型存档
```

---

## 数据层说明

业务代码只依赖 `IDatabaseAdapter`，SQLite 是默认实现：

```ts
// src/db/adapter.interface.ts
interface IDatabaseAdapter {
  users: IUserRepository;
  questions: IQuestionRepository;
  battles: IBattleRepository;
  errorBank: IErrorBankRepository;
  favorites: IFavoriteRepository;
  friends: IFriendRepository;
  chat: IChatRepository;
}
```

要接 PostgreSQL / MySQL，实现同一组仓储接口即可，页面与 API 不需要改。

---

## 已知限制

- 目前是单机部署模型：WebSocket 房间状态在进程内存中，多实例需要额外的房间广播层。
- SQLite 适合单机 / 小规模使用；并发很高时建议替换为 PostgreSQL 适配器。
- 敏感词库是基础兜底，不应作为唯一的内容安全手段。
- AI 录入质量取决于所接入模型；LaTeX 结果建议人工复核后再入库。

---

## v1 存档

`legacy/Brightly pk/` 保留了最早的纯 HTML + Node 原型（Express + JSON 文件存储），仅作历史参考，不参与当前构建。

---

## License

[MIT](LICENSE) © connectedGraph
