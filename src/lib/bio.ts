/** Bio limits shared by the browser (live counter) and the server (validation). */
export const BIO_MAX = 5000;

/** Browsers submit textarea newlines as CRLF; store and count LF. */
export const normalizeBio = (s: string) => s.replace(/\r\n?/g, "\n");

/** Length in characters (code points), matching Postgres char_length. */
export const bioLength = (s: string) => [...normalizeBio(s)].length;

export function validateBio(s: string): string | null {
  return bioLength(s) > BIO_MAX ? `Bio must be ${BIO_MAX} characters or fewer (currently ${bioLength(s)}).` : null;
}
