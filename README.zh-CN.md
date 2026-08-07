# open-vision

一个只保留 Observer 的 OpenCode 视觉路由插件。

## 安装打包产物

安装本地 `.tgz` 时，请使用自动全局安装器并运行 Doctor。仅凭
`npm ls -g open-vision` 看到包目录，**不能**证明 OpenCode 已加载插件。

```powershell
npm install -g "C:\path\to\open-vision-0.0.1.tgz"
open-vision doctor
```

安装后重启 OpenCode。完整的 Agent 安装约定、验收项目和手动恢复步骤请见
[INSTALL.md](INSTALL.md)。

插件不会替换 OpenCode 自带的主 Agent，只会注册一个只读子 Agent：
`observer`。当任务需要查看图片、截图、PDF 或图表时，主 Agent 会优先通过
`task(subagent_type="observer")` 调用 Observer。聊天中直接上传的图片会先保存到
项目的 `.opencode/images/`，Observer 读取绝对路径后返回结构化文本，原始图片不会
占用主模型的上下文。

## 配置

插件首次加载时，如果用户配置目录中不存在 `open-vision.jsonc` 或
`open-vision.json`，会自动创建 `~/.config/opencode/open-vision.jsonc`（设置了
`OPENCODE_CONFIG_DIR` 时使用该目录）。已有文件绝不会被覆盖。编辑自动生成的文件，
配置视觉模型：

```jsonc
{
  "agents": {
    "observer": {
      "model": "你的供应商/你的视觉模型"
    }
  }
}
```

项目配置会覆盖用户配置。`model` 也可以写成优先级数组，当前使用第一个模型。
如果不设置模型，Observer 会继承 OpenCode 的默认模型，此时该模型必须支持视觉。

默认 `image_routing` 为 `"auto"`。如确实希望把图片直接交给主模型，可设置：

```json
{ "image_routing": "direct" }
```

如需项目级配置，可另外创建 `项目目录/.opencode/open-vision.jsonc`，它会覆盖用户
配置。

## 侧栏状态

OpenCode 侧栏会保留原版的 Agents 状态面板，但精简为只显示 `observer` 和当前为它
配置的视觉模型。插件首次加载时，如果 `tui.json` 和 `tui.jsonc` 都不存在，还会自动
创建包含当前包名（本地开发时为仓库路径）的 `tui.jsonc`。首次加载后重启一次
OpenCode，侧栏即可发现该入口。

已有且有效的 TUI 配置会自动合并：其他字段和插件都会保留，并先备份为
`tui.json.bak` 或 `tui.jsonc.bak`。无效配置不会被修改；修复后请手动把
`"open-vision"`（或主插件使用的同一本地仓库路径）加入它的 `plugin` 数组：

```jsonc
{
  "plugin": ["open-vision"]
}
```

## 本地安装

```bash
bun install
bun run build
```

然后把本项目路径（或发布后的包名）加入 OpenCode 配置的 `plugin` 数组。插件不会
修改 `default_agent`，也不会注册额外工具、MCP、命令或其他编排 Agent；独立的 TUI
入口只负责显示 Observer 模型状态。

## 开发检查

```bash
bun run check:ci
bun run typecheck
bun test
```

许可证：MIT
