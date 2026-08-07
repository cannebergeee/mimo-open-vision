import type { Plugin } from '@opencode-ai/plugin';
import type { AgentConfig } from '@opencode-ai/sdk/v2';
import { type ObserverPluginConfig } from './observer-config';
/** Build the only agent contributed by this plugin. */
export declare function buildObserverConfig(config: ObserverPluginConfig): AgentConfig;
declare const ObserverOnlyPlugin: Plugin;
export default ObserverOnlyPlugin;
export type { ObserverPluginConfig } from './observer-config';
