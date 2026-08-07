# mimo-open-vision 安装说明 / Installation Guide

`mimo-open-vision` 是 open-vision（OpenCode 视觉路由插件）的 MiMoCode 移植版，
只注册一个只读子 Agent：`observer`。当任务需要查看图片、截图、PDF 或图表时，
主 Agent 优先调用 Observer（使用你配置的视觉模型）分析，原始图片不会占用主模型上下文。

This is the MiMoCode port of the open-vision (OpenCode) visual routing plugin.
It registers a single read-only subagent `observer`. When a task needs to inspect
images/screenshots/PDFs/diagrams, the main agent delegates to Observer with your
configured vision model, keeping raw images out of the main model context.

## 两种打包产物 / Two packages

| 文件 | 说明 |
|------|------|
| `mimo-open-vision-0.0.1-full.tgz` | 完整版：**已内置** `@opentui/solid` 依赖（含 Windows 平台二进制），解压即用，无需网络 |
| `mimo-open-vision-0.0.1.tgz` | 标准版：不含依赖，跨平台通用；需在插件目录安装依赖（见下文） |

## 安装 / Install

### 方式一：`mimo plugin` 命令（推荐，自动写配置）

```powershell
# 解压任一 tgz 到目标目录，例如：
# tar -xzf mimo-open-vision-0.0.1-full.tgz   （解压出 package/ 目录）
# 若用标准版，先装依赖：
# cd package && npm install

mimo plugin "C:\path\to\package"
```

该命令会自动：
1. 把 server 入口加入 `~/.config/mimocode/mimocode.jsonc` 的 `plugin` 数组
2. 把 tui 入口加入 `~/.config/mimocode/tui.jsonc` 的 `plugin` 数组

### 方式二：手动配置

把插件目录加入 `~/.config/mimocode/mimocode.jsonc`（server 入口，tui 入口可同数组或 `tui.jsonc`）：

```jsonc
{
  "$schema": "https://mimo.xiaomi.com/mimocode/config.json",
  "plugin": ["C:/path/to/package"]
}
```

## 配置视觉模型 / Configure the vision model

首次加载插件会**自动创建** `~/.config/mimocode/open-vision.jsonc`（不会覆盖已有文件）。
编辑它，把 `agents.observer.model` 填成你 `mimo models` 里任意视觉模型，例如：

```jsonc
{
  "agents": {
    "observer": {
      "model": "opencode-go/mimo-v2.5"
    }
  },
  "image_routing": "auto"
}
```

- `model` 可写字符串或优先级数组（取第一个可用）
- 不配置则继承默认模型（默认模型必须支持视觉）
- `image_routing`: `"auto"`（默认，图片路由给 observer）/ `"direct"`（图片直接给主模型）
- 项目级覆盖：`项目目录/.mimocode/open-vision.jsonc`

## 验证 / Verify

安装并配置模型后，重启 mimo，然后运行：

```powershell
mimo agent list   # 应能看到 observer (subagent)
mimo run "查看这张图片并描述内容" -f image.png
```

Observer 会用你配置的视觉模型处理图片，图片会暂存到项目 `.mimocode/images/`。

## 卸载 / Uninstall

- 删除 `mimocode.jsonc` / `tui.jsonc` 中对应的 `plugin` 条目
- 删除 `~/.config/mimocode/open-vision.jsonc`（可选）
- 删除插件目录

## 临时禁用 / Disable

设环境变量 `OPEN_VISION_DISABLE=1` 后重启 mimo。

## 许可证 / License

MIT（上游：https://github.com/cannebergeee/open-vision）
