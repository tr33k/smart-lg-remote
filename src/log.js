// stderr only, so stdout stays free for CLI output.
export const log = (...a) => console.error('[tv]', ...a);
