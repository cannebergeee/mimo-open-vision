import type { AgentConfig } from '@opencode-ai/sdk/v2';
export type ObserverModel = string | Array<string | {
    id: string;
    variant?: string;
}>;
export interface ObserverOverride {
    model?: ObserverModel;
    variant?: string;
    temperature?: number;
    prompt?: string;
    append_prompt?: string;
    options?: Record<string, unknown>;
    permission?: AgentConfig['permission'];
}
export interface ObserverPluginConfig {
    agents?: {
        observer?: ObserverOverride;
    };
    image_routing?: 'auto' | 'direct';
}
/**
 * Create a safe starter config on first plugin load.
 * Existing JSONC/JSON configuration in any search directory is never changed.
 */
export declare function ensureUserObserverConfig(): string | undefined;
/** Load user config first, then overlay project-local Observer settings. */
export declare function loadObserverConfig(directory: string): ObserverPluginConfig;
