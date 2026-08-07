/**
 * Create or merge the OpenCode TUI config. Existing valid object configs keep
 * their fields and plugin entries; a backup is written before reformatting.
 * Invalid configs and non-array plugin fields are left untouched.
 */
export declare function ensureUserTuiConfig(pluginEntry?: string): string | undefined;
