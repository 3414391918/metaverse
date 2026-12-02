# 元宇宙

## 本地开发

项目使用 Node.js 24 或更高版本和 pnpm 11。在仓库根目录运行以下命令即可启动开发版。

```sh
pnpm deps:install
pnpm dev
```

依赖工作区和锁文件都在 `src/`。也可以进入 `src/` 后运行 `pnpm install --frozen-lockfile`。在仓库根目录运行 `pnpm test`、`pnpm typecheck` 或 `pnpm build` 可分别测试、检查类型或构建应用。

## 目录

| 目录 | 内容 |
| --- | --- |
| `src/main/`、`src/preload/`、`src/renderer/` | Electron 主进程、连接界面与主进程的桥接代码、用户界面 |
| `src/utilities/` | 后台进程和工作区文件读写 |
| `src/packages/` | 各进程共享的数据结构、校验规则和函数 |
| `src/harness/` | 万能助手的启动入口、插件、依赖补丁和默认配置 |
| `src/scripts/`、`src/build/` | 开发、检查、打包脚本及应用图标 |
| `src/node_modules/` | 开发和构建时共用的依赖 |
| `metadata/`、`configs/` | 默认用户工作区、应用设置和用户安装的助手插件 |
| `src/out/`、`outputs/build/`、`outputs/release/` | 编译后的应用、打包用的运行时、安装包 |
