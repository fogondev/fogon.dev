/**
 * Single source of truth for the API origin: the form's fetch target and the CSP connect-src both
 * read this value, so they cannot drift. It is inlined at build time (PUBLIC_API_URL build arg).
 */
export const API_URL: string = (import.meta.env.PUBLIC_API_URL || 'http://localhost:8080').replace(
  /\/+$/,
  '',
);
