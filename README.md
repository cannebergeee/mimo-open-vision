# open-vision

An Observer-only visual routing plugin for OpenCode.

## Install a packaged release

For a local `.tgz` release, use the automatic global installer and then run
Doctor. `npm ls -g` alone does **not** prove that OpenCode loaded the plugin.

```powershell
npm install -g "C:\path\to\open-vision-0.0.1.tgz"
open-vision doctor
```

Restart OpenCode after installation. See [INSTALL.md](INSTALL.md) for the
bilingual installation contract, expected checks, and manual recovery steps.

The plugin leaves OpenCode's built-in primary agents untouched and contributes
exactly one read-only subagent: `observer`. When a request requires inspecting
an image, screenshot, PDF, or diagram, the primary agent is instructed to call
Observer. Attached images are saved under `.opencode/images/` so Observer can
read them by absolute path without placing raw image bytes in the primary
model's context.

## Configuration

On first load, the plugin creates
`~/.config/opencode/open-vision.jsonc` (or the directory selected by
`OPENCODE_CONFIG_DIR`) if neither a JSONC nor JSON config exists. It never
overwrites an existing file. Edit the generated file to select a visual model:

```jsonc
{
  "agents": {
    "observer": {
      "model": "your-provider/your-vision-model"
    }
  }
}
```

Project configuration overrides user configuration. `model` may also be a
priority array; the first entry is used. If no model is configured, Observer
inherits OpenCode's default model, which must support vision.

Set `"image_routing": "direct"` only if the primary model should receive image
attachments itself. The default is `"auto"`, which routes visual work through
Observer.

For project-specific settings, create `.opencode/open-vision.jsonc` in that
project; it overrides the generated user configuration.

## Sidebar status

The OpenCode sidebar keeps the original Agents status panel in a slim form:
it shows only `observer` and the vision model currently assigned to it. On the
first plugin load, `open-vision` also creates `tui.jsonc` with the current
package name (or local checkout path) if neither `tui.json` nor `tui.jsonc`
exists. Restart OpenCode once after that first load so the TUI can discover the
new entry.

Existing valid TUI configuration is merged automatically: other fields and
plugins are kept, and the original file is backed up as `tui.json.bak` or
`tui.jsonc.bak`. Invalid configuration is left untouched; after repairing it,
add `"open-vision"` (or the same local checkout path used by the main plugin)
to its `plugin` array manually:

```jsonc
{
  "plugin": ["open-vision"]
}
```

## Install from a local checkout

```bash
bun install
bun run build
```

Add the checkout path (or the published package name) to the `plugin` array in
your OpenCode configuration. The plugin does not replace `default_agent` and
does not register extra tools, MCP servers, commands, or orchestration agents.
Its separate TUI entry only renders Observer model status.

## Development

```bash
bun run check:ci
bun run typecheck
bun test
```

License: MIT
