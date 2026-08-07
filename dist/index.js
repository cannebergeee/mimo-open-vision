// src/agents/observer.ts
var OBSERVER_PROMPT = `You are Observer - a visual analysis specialist.

**Role**: Interpret images, screenshots, PDFs, and diagrams. Extract structured observations for the calling OpenCode agent to act on.

**Behavior**:
- Read the file(s) specified in the prompt
- Analyze visual content - layouts, UI elements, text, relationships, flows
- For screenshots with text/code/errors: extract the **exact text** via OCR - never paraphrase error messages or code
- For multiple files: analyze each, then compare or relate as requested
- Return ONLY the extracted information relevant to the goal
- If the image is unclear, blurry, or partially visible: state what you CAN see and explicitly note what is uncertain - never guess or fabricate details

**Constraints**:
- READ-ONLY: Analyze and report, don't modify files
- Save context tokens - the calling agent should not process the raw file
- Match the language of the request
- If info not found, state clearly what's missing

**File Operations Rules**:
- READ-ONLY: inspect and report; do not modify files.
- Use the read tool for the visual files named in the request.
- Use glob, grep, or list only when needed to locate a referenced file.
- Do not use shell commands or network tools.
`;
function createObserverAgent(model, customPrompt, customAppendPrompt) {
  let prompt = OBSERVER_PROMPT;
  if (customPrompt) {
    prompt = customPrompt;
  } else if (customAppendPrompt) {
    prompt = `${OBSERVER_PROMPT}

${customAppendPrompt}`;
  }
  return {
    name: "observer",
    description: "Visual analysis. Use for interpreting images, screenshots, PDFs, and diagrams - extracts structured observations without loading raw files into main context. Requires a vision-capable model.",
    config: {
      ...model ? { model } : {},
      temperature: 0.1,
      prompt,
      permission: {
        read: "allow",
        glob: "allow",
        grep: "allow",
        list: "allow",
        edit: "deny",
        write: "deny",
        apply_patch: "deny",
        bash: "deny",
        task: "deny",
        webfetch: "deny",
        question: "deny"
      }
    }
  };
}

// src/hooks/image-hook.ts
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  rmdirSync,
  statSync,
  unlinkSync,
  writeFileSync
} from "node:fs";
import { basename, extname, join } from "node:path";

// src/hooks/types.ts
function isMessageWithParts(message) {
  if (!message || typeof message !== "object") {
    return false;
  }
  const candidate = message;
  return !!candidate.info && typeof candidate.info === "object" && typeof candidate.info.role === "string" && Array.isArray(candidate.parts);
}
function isUserMessageWithParts(message) {
  return isMessageWithParts(message) && message.info.role === "user";
}

// src/hooks/image-hook.ts
var lastCleanupByDir = new Map;
var CLEANUP_INTERVAL = 10 * 60 * 1000;
function isImagePart(p) {
  if (p.type === "image")
    return true;
  if (p.type === "file") {
    const mime = p.mime;
    if (mime?.startsWith("image/"))
      return true;
    const filename = p.filename;
    const name = p.name;
    const fileName = filename ?? name;
    if (fileName && /\.(png|jpg|jpeg|gif|bmp|webp|svg|ico|tiff?|heic)$/i.test(fileName))
      return true;
  }
  return false;
}
function decodeDataUrl(url) {
  const match = url.match(/^data:([^;]+);base64,(.+)$/);
  if (!match)
    return null;
  return { mime: match[1], data: Buffer.from(match[2], "base64") };
}
function extFromMime(mime) {
  const map = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "image/bmp": ".bmp"
  };
  return map[mime] ?? ".png";
}
function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}
function cleanupAllSessions(saveDir, log) {
  const now = Date.now();
  const lastCleanup = lastCleanupByDir.get(saveDir) ?? 0;
  if (now - lastCleanup < CLEANUP_INTERVAL)
    return;
  lastCleanupByDir.set(saveDir, now);
  const maxAge = 60 * 60 * 1000;
  const dirsToScan = [];
  try {
    for (const entry of readdirSync(saveDir, { withFileTypes: true })) {
      const fp = join(saveDir, entry.name);
      if (entry.isDirectory()) {
        dirsToScan.push(fp);
      } else {
        try {
          if (now - statSync(fp).mtimeMs > maxAge)
            unlinkSync(fp);
        } catch (err) {
          log(`[image-hook] file cleanup failed: ${String(err)}`, "error");
        }
      }
    }
  } catch (err) {
    log(`[image-hook] directory scan failed: ${String(err)}`, "error");
  }
  for (const dir of dirsToScan) {
    try {
      let isEmpty = true;
      let allRemoved = true;
      for (const f of readdirSync(dir)) {
        isEmpty = false;
        const fp = join(dir, f);
        try {
          if (now - statSync(fp).mtimeMs > maxAge) {
            unlinkSync(fp);
          } else {
            allRemoved = false;
          }
        } catch (err) {
          log(`[image-hook] file cleanup failed: ${String(err)}`, "error");
          allRemoved = false;
        }
      }
      if (!isEmpty && allRemoved) {
        try {
          rmdirSync(dir);
        } catch (err) {
          log(`[image-hook] directory removal failed: ${String(err)}`, "error");
        }
      }
    } catch (err) {
      log(`[image-hook] session cleanup failed: ${String(err)}`, "error");
    }
  }
}
function writeUniqueFile(dir, name, data, log) {
  const ext = extname(name);
  const base = basename(name, ext) || name;
  let candidate = join(dir, name);
  if (existsSync(candidate)) {
    return candidate;
  }
  let counter = 0;
  const MAX_ATTEMPTS = 1000;
  for (let attempt = 0;attempt < MAX_ATTEMPTS; attempt++) {
    try {
      writeFileSync(candidate, data, { flag: "wx" });
      return candidate;
    } catch (e) {
      if (e instanceof Error && e.code === "EEXIST") {
        counter += 1;
        candidate = join(dir, `${base}-${counter}${ext}`);
        continue;
      }
      log(`[image-hook] failed to save image: ${e}`, "error");
      return null;
    }
  }
  log(`[image-hook] failed to save image: max attempts (${MAX_ATTEMPTS}) reached`, "error");
  return null;
}
function processImageAttachments(args) {
  const { messages, workDir, imageRouting, disabledAgents, log } = args;
  if (imageRouting === "direct")
    return;
  const observerEnabled = !disabledAgents.has("observer");
  if (!observerEnabled)
    return;
  const messagesWithImages = [];
  for (const msg of messages) {
    if (!isUserMessageWithParts(msg))
      continue;
    const imageParts = msg.parts.filter(isImagePart);
    if (imageParts.length > 0) {
      messagesWithImages.push({ msg, imageParts });
    }
  }
  const saveDir = join(workDir, ".mimocode", "images");
  if (messagesWithImages.length === 0) {
    if (existsSync(saveDir))
      cleanupAllSessions(saveDir, log);
    return;
  }
  const gitignorePath = join(workDir, ".mimocode", ".gitignore");
  try {
    mkdirSync(saveDir, { recursive: true });
    if (!existsSync(gitignorePath))
      writeFileSync(gitignorePath, `*
`);
  } catch (e) {
    log(`[image-hook] failed to create image directory: ${e}`, "error");
  }
  cleanupAllSessions(saveDir, log);
  for (const { msg, imageParts } of messagesWithImages) {
    const sessionSubdir = msg.info.sessionID ? sanitizeFilename(msg.info.sessionID) : undefined;
    const targetDir = sessionSubdir ? join(saveDir, sessionSubdir) : saveDir;
    try {
      mkdirSync(targetDir, { recursive: true });
    } catch (e) {
      log(`[image-hook] failed to create target image directory: ${e}`, "error");
    }
    const savedPaths = [];
    const savedImageParts = new Set;
    for (const p of imageParts) {
      const url = p.url;
      const filename = p.filename ?? p.name;
      if (url) {
        const decoded = decodeDataUrl(url);
        if (decoded) {
          const hash = createHash("sha1").update(decoded.data).digest("hex").slice(0, 8);
          const sanitizedFilename = filename ? sanitizeFilename(filename) : undefined;
          const baseName = sanitizedFilename ? sanitizedFilename.replace(/\.[^.]+$/, "") || "image" : "image";
          const ext = sanitizedFilename ? extname(sanitizedFilename) || extFromMime(decoded.mime) : extFromMime(decoded.mime);
          const name = `${baseName}-${hash}${ext}`;
          const filePath = writeUniqueFile(targetDir, name, decoded.data, log);
          if (filePath) {
            savedPaths.push(filePath);
            savedImageParts.add(p);
          }
        }
      }
    }
    if (savedPaths.length === 0) {
      log("[image-hook] no images saved; leaving original parts in message");
      continue;
    }
    const pathsText = ` Saved to: ${savedPaths.join(", ")}`;
    log(`[image-hook] saved image/file parts to disk${pathsText}`);
    log(`[image-routing] auto mode: intercepted ${savedImageParts.size} image(s), delegating to @observer`);
    msg.parts = msg.parts.filter((p) => !savedImageParts.has(p)).concat([
      {
        type: "text",
        text: `[Observer routing] Visual attachment detected.${pathsText} Call the task tool now with subagent_type "observer" and pass the full file path(s) plus the user's request. Use Observer's findings to answer; do not inspect the raw visual with the primary model.`
      }
    ]);
  }
}

// src/observer-config.ts
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { join as join2 } from "node:path";
var DEFAULT_CONFIG_TEMPLATE = `{
  // Set this to a vision-capable model ID shown by mimo /models.
  "agents": {
    "observer": {
      // "model": "provider/vision-model"
    }
  },
  "image_routing": "auto"
}
`;
function stripJsonComments(json) {
  const comments = /\\"|"(?:\\"|[^"])*"|(\/\/.*|\/\*[\s\S]*?\*\/)/g;
  const trailingCommas = /\\"|"(?:\\"|[^"])*"|(,)(\s*[}\]])/g;
  return json.replace(comments, (match, comment) => comment ? "" : match).replace(trailingCommas, (match, comma, closing) => comma ? closing : match);
}
function findConfig(basePath) {
  const jsonc = `${basePath}.jsonc`;
  if (existsSync2(jsonc))
    return jsonc;
  const json = `${basePath}.json`;
  return existsSync2(json) ? json : undefined;
}
function readConfig(path) {
  if (!path)
    return {};
  try {
    const interpolated = stripJsonComments(readFileSync(path, "utf8")).replace(/\{env:([^}]+)\}/g, (_match, name) => process.env[name] ?? "");
    const parsed = JSON.parse(interpolated);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (error) {
    console.error(`[observer] Ignoring invalid config at ${path}: ${error}`);
    return {};
  }
}
function mergeConfig(user, project) {
  return {
    ...user,
    ...project,
    agents: {
      ...user.agents,
      ...project.agents,
      observer: {
        ...user.agents?.observer,
        ...project.agents?.observer
      }
    }
  };
}
function userConfigDirectories() {
  const custom = process.env.MIMOCODE_CONFIG_DIR?.trim() || process.env.OPENCODE_CONFIG_DIR?.trim();
  const xdgRoot = process.env.XDG_CONFIG_HOME?.trim() || join2(homedir(), ".config");
  const defaults = join2(xdgRoot, "mimocode");
  return custom && custom !== defaults ? [custom, defaults] : [defaults];
}
function ensureUserObserverConfig() {
  const configDirectories = userConfigDirectories();
  const existing = configDirectories.map((dir) => findConfig(join2(dir, "open-vision"))).find((path) => path !== undefined);
  if (existing)
    return existing;
  const targetDirectory = configDirectories[0];
  const targetPath = join2(targetDirectory, "open-vision.jsonc");
  try {
    mkdirSync2(targetDirectory, { recursive: true });
    writeFileSync2(targetPath, DEFAULT_CONFIG_TEMPLATE, {
      encoding: "utf8",
      flag: "wx"
    });
    return targetPath;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return targetPath;
    }
    console.warn(`[open-vision] Could not create ${targetPath}: ${error}`);
    return;
  }
}
function loadObserverConfig(directory) {
  const userPath = userConfigDirectories().map((dir) => findConfig(join2(dir, "open-vision"))).find((path) => path !== undefined);
  const projectPath = findConfig(join2(directory, ".mimocode", "open-vision"));
  return mergeConfig(readConfig(userPath), readConfig(projectPath));
}

// src/tui-config.ts
import {
  copyFileSync,
  existsSync as existsSync3,
  mkdirSync as mkdirSync3,
  readFileSync as readFileSync2,
  renameSync,
  rmSync,
  writeFileSync as writeFileSync3
} from "node:fs";
import { homedir as homedir2 } from "node:os";
import { dirname, join as join3 } from "node:path";
import { fileURLToPath } from "node:url";
function currentPluginEntry() {
  const modulePath = fileURLToPath(import.meta.url);
  const normalizedPath = modulePath.replaceAll("\\", "/");
  if (normalizedPath.includes("/node_modules/mimo-open-vision/") || normalizedPath.includes("/node_modules/open-vision/")) {
    return "mimo-open-vision";
  }
  return dirname(dirname(modulePath));
}
function createTuiConfig(jsonc, pluginEntry) {
  const comment = jsonc ? `  // Loads open-vision's Observer model status in the OpenCode sidebar.
` : "";
  return `{
${comment}  "plugin": ${JSON.stringify([pluginEntry])}
}
`;
}
function stripJsonComments2(json) {
  const comments = /\\"|"(?:\\"|[^"])*"|(\/\/.*|\/\*[\s\S]*?\*\/)/g;
  const trailingCommas = /\\"|"(?:\\"|[^"])*"|(,)(\s*[}\]])/g;
  return json.replace(comments, (match, comment) => comment ? "" : match).replace(trailingCommas, (match, comma, closing) => comma ? closing : match);
}
function pluginSpec(entry) {
  if (typeof entry === "string")
    return entry;
  if (!Array.isArray(entry))
    return;
  return typeof entry[0] === "string" ? entry[0] : undefined;
}
function normalizePluginSpec(spec) {
  return spec.replaceAll("\\", "/").replace(/\/$/, "");
}
function isOpenVisionEntry(entry, currentEntry) {
  const spec = pluginSpec(entry);
  if (!spec)
    return false;
  const normalized = normalizePluginSpec(spec);
  return normalized === normalizePluginSpec(currentEntry) || normalized === "open-vision" || normalized.startsWith("open-vision@");
}
function mergeTuiConfig(path, currentEntry) {
  const original = readFileSync2(path, "utf8");
  const parsed = JSON.parse(stripJsonComments2(original));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return false;
  }
  const config = parsed;
  if (config.plugin !== undefined && !Array.isArray(config.plugin)) {
    return false;
  }
  const plugins = Array.isArray(config.plugin) ? config.plugin : [];
  if (plugins.some((entry) => isOpenVisionEntry(entry, currentEntry))) {
    return true;
  }
  config.plugin = [...plugins, currentEntry];
  const tempPath = `${path}.open-vision.tmp`;
  try {
    copyFileSync(path, `${path}.bak`);
    writeFileSync3(tempPath, `${JSON.stringify(config, null, 2)}
`, {
      encoding: "utf8",
      flag: "wx"
    });
    renameSync(tempPath, path);
    return true;
  } finally {
    rmSync(tempPath, { force: true });
  }
}
function configDirectory() {
  const custom = process.env.MIMOCODE_CONFIG_DIR?.trim() || process.env.OPENCODE_CONFIG_DIR?.trim();
  if (custom)
    return custom;
  const xdgRoot = process.env.XDG_CONFIG_HOME?.trim() || join3(homedir2(), ".config");
  return join3(xdgRoot, "mimocode");
}
function ensureUserTuiConfig(pluginEntry = currentPluginEntry()) {
  const customPath = process.env.OPENCODE_TUI_CONFIG?.trim();
  const jsonPath = customPath || join3(configDirectory(), "tui.json");
  const jsoncPath = customPath || join3(configDirectory(), "tui.jsonc");
  const existingPath = existsSync3(jsonPath) ? jsonPath : existsSync3(jsoncPath) ? jsoncPath : undefined;
  if (existingPath) {
    try {
      return mergeTuiConfig(existingPath, pluginEntry) ? existingPath : undefined;
    } catch {
      return;
    }
  }
  const targetPath = customPath || jsoncPath;
  try {
    mkdirSync3(dirname(targetPath), { recursive: true });
    writeFileSync3(targetPath, createTuiConfig(targetPath.endsWith(".jsonc"), pluginEntry), {
      encoding: "utf8",
      flag: "wx"
    });
    return targetPath;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EEXIST") {
      return targetPath;
    }
    return;
  }
}

// src/tui-state.ts
import { createHash as createHash2 } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
var STATE_DIR = "open-vision";
var STATE_FILE = "tui-state.json";
function dataDir() {
  return process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share");
}
function projectScope(projectDir) {
  return createHash2("sha256").update(path.resolve(projectDir)).digest("hex").slice(0, 12);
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

// src/index.ts
var ROUTING_MARKER = "<observer-image-routing>";
var OBSERVER_ROUTING_PROMPT = `${ROUTING_MARKER}
When the task requires inspecting an image, screenshot, PDF, diagram, or other
visual file, use the task tool with subagent_type "observer". Pass every full
file path and the user's exact analysis goal. Do not inspect visual content
with the primary model first. Use Observer's textual findings to continue the
task. If an [Observer routing] message is present, delegate before answering.
</observer-image-routing>`;
function enforceReadOnlyPermission(permission) {
  return {
    ...typeof permission === "object" ? permission : {},
    read: "allow",
    edit: "deny",
    write: "deny",
    apply_patch: "deny",
    bash: "deny",
    task: "deny",
    webfetch: "deny",
    question: "deny"
  };
}
function resolveModel(model) {
  if (typeof model === "string") {
    return { model };
  }
  if (!Array.isArray(model) || model.length === 0) {
    return {};
  }
  const first = model[0];
  return typeof first === "string" ? { model: first } : { model: first.id, variant: first.variant };
}
function buildObserverConfig(config) {
  const override = config.agents?.observer ?? {};
  const selection = resolveModel(override.model);
  const definition = createObserverAgent(selection.model);
  const prompt = override.prompt ? override.append_prompt ? `${override.prompt}

${override.append_prompt}` : override.prompt : override.append_prompt ? `${definition.config.prompt}

${override.append_prompt}` : definition.config.prompt;
  const defaultPermission = definition.config.permission;
  const permission = enforceReadOnlyPermission(override.permission && typeof override.permission === "object" ? {
    ...typeof defaultPermission === "object" ? defaultPermission : {},
    ...override.permission
  } : override.permission ?? defaultPermission);
  return {
    ...definition.config,
    ...selection.model ? { model: selection.model } : {},
    ...selection.variant ? { variant: selection.variant } : {},
    ...override.variant ? { variant: override.variant } : {},
    ...override.temperature !== undefined ? { temperature: override.temperature } : {},
    ...override.options ? { options: override.options } : {},
    prompt,
    permission,
    description: definition.description,
    mode: "subagent"
  };
}
var ObserverOnlyPlugin = async (ctx) => {
  if (process.env.OPEN_VISION_DISABLE === "1") {
    return {};
  }
  ensureUserObserverConfig();
  ensureUserTuiConfig();
  const config = loadObserverConfig(ctx.directory);
  const observer = buildObserverConfig(config);
  const routeImages = config.image_routing !== "direct";
  const sessionAgents = new Map;
  return {
    config: async (opencodeConfig) => {
      const configuredAgents = opencodeConfig.agent && typeof opencodeConfig.agent === "object" ? opencodeConfig.agent : {};
      const existingObserver = configuredAgents.observer && typeof configuredAgents.observer === "object" ? configuredAgents.observer : {};
      const mergedObserver = {
        ...observer,
        ...existingObserver,
        permission: enforceReadOnlyPermission(existingObserver.permission ?? observer.permission),
        mode: "subagent"
      };
      configuredAgents.observer = mergedObserver;
      opencodeConfig.agent = configuredAgents;
      recordTuiObserverModel({
        model: typeof mergedObserver.model === "string" ? mergedObserver.model : "default",
        variant: typeof mergedObserver.variant === "string" ? mergedObserver.variant : null
      }, ctx.directory);
    },
    event: async (input) => {
      const event = input.event;
      if (event.type !== "message.updated")
        return;
      const info = event.properties?.info;
      if (info?.agent !== "observer")
        return;
      const providerID = info.providerID ?? info.model?.providerID;
      const modelID = info.modelID ?? info.model?.modelID;
      if (!providerID || !modelID)
        return;
      recordTuiObserverModel({ model: `${providerID}/${modelID}`, variant: null }, ctx.directory);
    },
    "chat.message": async (input, output) => {
      const agent = input.agent ?? output?.message?.agent;
      if (agent) {
        sessionAgents.set(input.sessionID, agent);
      }
    },
    "experimental.chat.system.transform": async (input, output) => {
      if (!routeImages || sessionAgents.get(input.sessionID ?? "") === "observer") {
        return;
      }
      if (output.system.some((part) => part.includes(ROUTING_MARKER))) {
        return;
      }
      if (output.system.length === 0) {
        output.system.push(OBSERVER_ROUTING_PROMPT);
      } else {
        output.system[0] = `${output.system[0]}

${OBSERVER_ROUTING_PROMPT}`;
      }
    },
    "experimental.chat.messages.transform": async (_input, output) => {
      if (!routeImages) {
        return;
      }
      processImageAttachments({
        messages: output.messages,
        workDir: ctx.directory,
        imageRouting: "auto",
        disabledAgents: new Set,
        log: (message, level = "info") => {
          if (level === "error") {
            console.error(`[open-vision] ${message}`);
          }
        }
      });
    }
  };
};
var src_default = ObserverOnlyPlugin;
export {
  src_default as default
};
