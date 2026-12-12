# Degenerates Frontend

[degenerates.site](https://degenerates.site) 的 Web 前端 Monorepo，聚合门户主页、含 12 款自研小游戏与 Steam 游戏库的 Game Gallery、基金持仓面板及网络工具专区。

> **技术栈**：React 19 · TypeScript 5.9 · Vite 7 · SCSS Modules · Framer Motion · Matter.js · Godot 4.3 (Web/WASM) · npm Workspaces（Node.js 22）
>
> **关联仓库**：[`echo-valley/degenerates-backend`](https://github.com/echo-valley/degenerates-backend)（Rust 后端与 Nginx 网关）· [`echo-valley/releases`](https://github.com/echo-valley/releases)（公开二进制分发中心）

## 核心特性

### 1. 多应用与共享底座

| 模块                  | 生产路径                | 说明                                                                                       |
| --------------------- | ----------------------- | ------------------------------------------------------------------------------------------ |
| `apps/home`           | `/`、`/network-tools`   | 站点门户主页与网络工具专区（展示 NRouter 梅林插件版本与公开直链下载）                      |
| `apps/game-gallery`   | `/game-gallery/`        | Steam 游戏收藏管理、游戏服务器管理面板与 12 款自研小游戏中心                               |
| `apps/fund`           | `/fund/`                | 基金自选、盘中估值、净值走势与持仓收益面板                                                 |
| `games/tower-defense` | `/godot-tower-defense/` | Godot 4.3（GL Compatibility）Web/WASM 塔防游戏源码工程                                     |
| `packages/auth`       | `@degenerates/auth`     | 统一登录态管理（`localStorage` + `Authorization: Bearer`），同源下跨应用与多标签页实时同步 |
| `packages/ui`         | `@degenerates/ui`       | 跨应用共用设计令牌（`tokens.css`）与导航栏等基础 UI 组件                                   |

### 2. Game Gallery 12 款自研小游戏

小游戏中心（`apps/game-gallery/src/components/MiniGames/`）基于统一底座 **`GameModal`**（桌面影院模式展开与键盘提示）、**`useHiDpiCanvas`**（HiDPI 响应式缩放与指针坐标映射）及 **`miniGameMeta`**（分类筛选与 `localStorage` 最高分持久化）构建，包含 11 款 React/Canvas 小游戏与 1 款 Godot 4.3 WebAssembly 独立路由游戏：

| 序号 | 游戏名称            | ID / 路由        | 分类 | 简介                                                                                            |
| ---- | ------------------- | ---------------- | ---- | ----------------------------------------------------------------------------------------------- |
| 1    | 贪吃蛇              | `snake`          | 街机 | 经典贪吃蛇，控制移动进食并躲避障碍                                                              |
| 2    | 2048                | `2048`           | 益智 | 滑动合并同值数字方块，挑战合成 2048                                                             |
| 3    | 记忆翻牌            | `memory`         | 益智 | 翻转卡牌完成主题图案配对                                                                        |
| 4    | 塔防                | `tower`          | 策略 | Canvas 三关卡塔防，建造与升级防御塔抵御波次                                                     |
| 5    | 打砖块              | `breakout`       | 街机 | 经典挡板弹球击碎砖块街机玩法                                                                    |
| 6    | Flappy Bird         | `flappy`         | 街机 | 点击控制飞行节奏，穿越连续管道障碍                                                              |
| 7    | 连连看              | `match3`         | 益智 | 宝石图案配对连线消除                                                                            |
| 8    | 跳一跳              | `jump`           | 敏捷 | 长按蓄力跳跃，精准落点触发连击加分                                                              |
| 9    | 接水果              | `fruit`          | 敏捷 | 操控篮子接住水果得分并躲避炸弹                                                                  |
| 10   | 推箱子              | `sokoban`        | 策略 | 经典网格推箱解谜，规划路径推入目标位                                                            |
| 11   | 深渊尖塔            | `spire`          | 策略 | 肉鸽爬塔卡牌（CyberSpire）：超频连击、黑曜铁壁、暗网病毒三大流派，34 张质变升级卡牌与 18 件遗物 |
| 12   | 塔防 · Godot 引擎版 | `/tower-defense` | 策略 | Godot 4.3 Web/WASM 引擎驱动：3 类防御塔三阶升级、10 波攻防与倍速战术推演                        |

### 3. 游戏服务器管理与辅助脚本

- `apps/game-gallery` 内置 `ServerManager` 页面用于管理游戏服务端配置。
- `tools/windows/steamcmd-manager.ps1` 提供 Windows 侧 SteamCMD 服务端安装与运维辅助脚本。

## 目录结构

```text
degenerates-frontend/
├── apps/
│   ├── home/                  # 门户主页与网络工具专区（端口 5175）
│   ├── game-gallery/          # Steam 游戏库、服务器管理与 12 款小游戏（端口 5173）
│   └── fund/                  # 基金自选与持仓面板（端口 5174）
├── games/
│   └── tower-defense/         # Godot 4.3 塔防源码工程（导出至 /godot-tower-defense/）
├── packages/
│   ├── auth/                  # @degenerates/auth 统一会话鉴权库
│   └── ui/                    # @degenerates/ui 共用样式令牌与组件库
├── tools/
│   └── windows/               # Windows SteamCMD 管理脚本与测试
├── .github/workflows/         # CI 校验、Linux 增量部署与 NRouter 版本同步工作流
├── package.json               # npm Workspaces 根配置与脚本入口
└── .nvmrc                     # Node.js 版本（22）
```

## 本地开发与构建

### 前置要求

- Node.js `22`（与 `.nvmrc` 一致）与 npm
- 如需修改 Godot 塔防工程：Godot `4.3`（GL Compatibility + Web 导出模板）

### 安装依赖与启动开发服务

```bash
npm install

# 启动全部三个前端应用
npm run dev

# 按应用单独启动
npm run dev:home    # http://localhost:5175
npm run dev:game    # http://localhost:5173
npm run dev:fund    # http://localhost:5174
```

> **同源登录态说明**：生产环境（`https://degenerates.site`）或本地 Nginx 同源反代下，`/`、`/game-gallery/`、`/fund/` 共享同一 Origin 登录态；使用 `npm run dev` 多端口独立启动时，浏览器按 Origin 隔离 `localStorage`，各端口登录态相互独立属预期行为。

### 代码校验、测试与构建

```bash
# ESLint 全量检查
npm run lint

# TypeScript 类型检查
npm run typecheck

# Node 内置测试运行器单测（涵盖工具、鉴权、UI、网络工具、基金与多款小游戏引擎）
npm test

# Prettier 格式检查
npx prettier --check README.md

# 构建全部前端应用（或单独构建 build:home / build:game / build:fund）
npm run build
```

## 部署与发布

- **PR 持续集成（`.github/workflows/ci.yml`）**：对合入 `main` 的 Pull Request 自动执行 `npm ci`、`npm run lint`、`npm run typecheck`、`npm run build` 与 UTC 时区下的 `npm test`。
- **自动化增量部署（`.github/workflows/deploy-linux.yml`）**：推送到 `main` 后通过路径变更过滤，按需构建并增量发布 `apps/home`、`apps/game-gallery`、`apps/fund` 及 Godot Web 产物至线上静态托管目录。
- **跨仓版本同步（`.github/workflows/sync-nrouter-release.yml`）**：接收 `nrouter-released` 仓库派发事件后，自动更新 `apps/home/src/data/nrouterRelease.json`、通过校验后触发门户增量部署。

## 备案信息

- ICP 备案号：桂ICP备2026002060号
- 公安备案号：桂公网安备45010502001153号
