import type { TuiPluginModule } from '@opencode-ai/plugin/tui';
import { type TuiSnapshot } from './tui-state';
export declare function splitSidebarModelId(model: string): {
    provider?: string;
    model: string;
};
export declare function getObserverSidebarModel(snapshot: TuiSnapshot): string;
declare const plugin: TuiPluginModule & {
    id: string;
};
export default plugin;
