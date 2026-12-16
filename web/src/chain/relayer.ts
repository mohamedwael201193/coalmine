const env = import.meta.env as Record<string, string | undefined>;

/** Relayer base URL (it only hands out test GNOT for the practice run), or undefined when none is configured. */
export const RELAYER_URL: string | undefined = env.VITE_RELAYER_URL?.trim() || undefined;
