/**
 * Security utilities for secret redaction, path sanitization, and safe URL construction.
 */

const SECRET_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/\bAIza[0-9A-Za-z\-_]{20,}\b/g, '[REDACTED_GOOGLE_API_KEY]'],
  [/\bsk-[A-Za-z0-9\-_]{20,}\b/g, '[REDACTED_API_KEY]'],
  [/\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GITHUB_TOKEN]'],
  [/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1[REDACTED_TOKEN]'],
  [
    /^([A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY)[A-Z0-9_]*\s*=\s*)(.+)$/gim,
    '$1[REDACTED]',
  ],
];

const SENSITIVE_FILE_PATTERNS: ReadonlyArray<RegExp> = [
  /(^|\/)\.env(\.|$)/i,
  /\.(pem|key|p12|pfx|keystore)$/i,
  /(^|\/)(id_rsa|id_ed25519|credentials\.json)$/i,
];

/**
 * Redacts common secret, token, and credential patterns from text before display or AI transmission.
 */
export function redactSecrets(input: string): string {
  return SECRET_PATTERNS.reduce(
    (acc, [pattern, replacement]) => acc.replace(pattern, replacement),
    input
  );
}

/**
 * Normalizes a relative file path and strips path-traversal segments.
 */
export function sanitizeRelativePath(rawPath: string): string {
  return rawPath
    .replace(/\\/g, '/')
    .split('/')
    .filter((segment) => segment.length > 0 && segment !== '.' && segment !== '..')
    .join('/');
}

/**
 * Returns true if the filename corresponds to a sensitive credential or key file that must be skipped.
 */
export function isSensitiveFilename(path: string): boolean {
  const normalized = path.replace(/\\/g, '/');
  return SENSITIVE_FILE_PATTERNS.some((pattern) => pattern.test(normalized));
}
