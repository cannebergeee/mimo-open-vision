import type { AgentConfig } from '@opencode-ai/sdk/v2';
export interface ObserverDefinition {
    name: 'observer';
    description: string;
    config: AgentConfig;
}
export declare function createObserverAgent(model?: string, customPrompt?: string, customAppendPrompt?: string): ObserverDefinition;
