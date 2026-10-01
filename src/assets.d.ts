// Vite turns "file?url" imports into a URL string (a data URL in the one-file build).
declare module "*?url" {
  const url: string;
  export default url;
}
