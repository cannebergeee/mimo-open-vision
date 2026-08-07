// src/tui.ts
import { createElement, insert, setProp } from "@opentui/solid";

// src/tui-state.ts
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
var STATE_DIR = "open-vision";
var STATE_FILE = "tui-state.json";
function dataDir() {
  return process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share");
}
function projectScope(projectDir) {
  return createHash("sha256").update(path.resolve(projectDir)).digest("hex").slice(0, 12);
}
function getTuiStatePath(projectDir) {
  return path.join(dataDir(), "mimocode", "storage", STATE_DIR, projectScope(projectDir), STATE_FILE);
}
function emptySnapshot() {
  return { version: 1, updatedAt: Date.now() };
}
function parseSnapshot(value) {
  const parsed = JSON.parse(value);
  if (parsed?.version !== 1)
    return emptySnapshot();
  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    ...typeof parsed.observerModel === "string" ? { observerModel: parsed.observerModel } : {},
    ...typeof parsed.observerVariant === "string" ? { observerVariant: parsed.observerVariant } : {}
  };
}
function readTuiSnapshot(projectDir) {
  try {
    return parseSnapshot(fs.readFileSync(getTuiStatePath(projectDir), "utf8"));
  } catch {
    return emptySnapshot();
  }
}
async function readTuiSnapshotAsync(projectDir) {
  try {
    return parseSnapshot(await fs.promises.readFile(getTuiStatePath(projectDir), "utf8"));
  } catch {
    return emptySnapshot();
  }
}
function recordTuiObserverModel(input, projectDir) {
  try {
    const snapshot = readTuiSnapshot(projectDir);
    snapshot.observerModel = input.model;
    if (input.variant === null) {
      delete snapshot.observerVariant;
    } else if (input.variant !== undefined) {
      snapshot.observerVariant = input.variant;
    }
    snapshot.updatedAt = Date.now();
    const filePath = getTuiStatePath(projectDir);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(snapshot)}
`);
  } catch {}
}

// src/tui.ts
function element(tag, props, children = []) {
  const node = createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined)
      setProp(node, key, value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false)
      continue;
    insert(node, child);
  }
  return node;
}
function text(props, children) {
  return element("text", props, children);
}
function box(props, children = []) {
  return element("box", props, children);
}
function getTuiDirectory(api) {
  return api.state?.path?.directory ?? process.cwd();
}
function splitSidebarModelId(model) {
  const slashIndex = model.indexOf("/");
  if (slashIndex === -1)
    return { model };
  return {
    provider: model.slice(0, slashIndex),
    model: model.slice(slashIndex + 1)
  };
}
function getObserverSidebarModel(snapshot) {
  return splitSidebarModelId(snapshot.observerModel ?? "pending").model;
}
function renderSidebar(snapshot, theme) {
  return box({ width: "100%", flexDirection: "column", marginTop: 1 }, [
    text({ fg: theme.text }, ["Agents"]),
    box({
      width: "100%",
      flexDirection: "row",
      justifyContent: "space-between"
    }, [
      text({ fg: theme.textMuted, width: 14 }, ["observer"]),
      text({ fg: theme.textMuted }, [getObserverSidebarModel(snapshot)])
    ])
  ]);
}
var plugin = {
  id: "open-vision:tui",
  tui: async (api) => {
    if (process.env.OPEN_VISION_DISABLE === "1")
      return;
    let directory = getTuiDirectory(api);
    let snapshot = readTuiSnapshot(directory);
    const renderTimer = setInterval(async () => {
      try {
        const currentDirectory = getTuiDirectory(api);
        directory = currentDirectory;
        snapshot = await readTuiSnapshotAsync(currentDirectory);
        api.renderer.requestRender();
      } catch {}
    }, 1000);
    api.lifecycle.onDispose(() => clearInterval(renderTimer));
    api.slots.register({
      order: 900,
      slots: {
        sidebar_content() {
          return renderSidebar(snapshot, api.theme.current);
        }
      }
    });
  }
};
var tui_default = plugin;
export {
  splitSidebarModelId,
  getObserverSidebarModel,
  tui_default as default
};
