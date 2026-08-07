import { type MessageWithParts } from './types';
export type ImageHookLogLevel = 'info' | 'error';
type ImageHookLogger = (message: string, level?: ImageHookLogLevel) => void;
export declare function processImageAttachments(args: {
    messages: MessageWithParts[];
    workDir: string;
    imageRouting: 'auto' | 'direct';
    disabledAgents: Set<string>;
    log: ImageHookLogger;
}): void;
export {};
