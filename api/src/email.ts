// WHATWG HTML email rule, lowercase, with at least one dot in the domain.
const EMAIL_RE =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

const MAX_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Validates an already normalized address. Length checks run before the regex. */
export function isValidEmail(email: string): boolean {
  if (email.length === 0 || email.length > MAX_LENGTH) return false;
  const at = email.indexOf('@');
  if (at < 1 || at > MAX_LOCAL_LENGTH) return false;
  return EMAIL_RE.test(email);
}
