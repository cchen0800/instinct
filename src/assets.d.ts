// Vite turns "file?url" imports into a URL string (a data URL in the one-file build).
declare module "*?url" {
  const url: string;
  export default url;
}

declare module '*.webp' {
  const url: string;
  export default url;
}

/** Vite fills these in when it builds: every file that matches, keyed by its path. */
interface ImportMeta {
  glob<T>(pattern: string, options: { eager: true; import: 'default' }): Record<string, T>;
}
