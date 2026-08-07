export interface TuiSnapshot {
    version: 1;
    updatedAt: number;
    observerModel?: string;
    observerVariant?: string;
}
export declare function getTuiStatePath(projectDir: string): string;
export declare function readTuiSnapshot(projectDir: string): TuiSnapshot;
export declare function readTuiSnapshotAsync(projectDir: string): Promise<TuiSnapshot>;
export declare function recordTuiObserverModel(input: {
    model: string;
    variant?: string | null;
}, projectDir: string): void;
