export type DiagnosticCode = 'PERMISSION_DENIED' | 'UNAUTHENTICATED' | 'DEADLINE_EXCEEDED' | 'UNAVAILABLE' |
  'NOT_FOUND' | 'CONFIG_INVALID' | 'ADC_UNAVAILABLE' | 'NETWORK_ERROR' | 'API_DISABLED' | 'UNKNOWN';

export class DiagnosticFailure extends Error {
  constructor(readonly code: DiagnosticCode, readonly deadline?: 'stage' | 'overall') { super(code); }
}

const grpcCodes = new Map<unknown, DiagnosticCode>([
  [7, 'PERMISSION_DENIED'], [16, 'UNAUTHENTICATED'], [4, 'DEADLINE_EXCEEDED'],
  [14, 'UNAVAILABLE'], [5, 'NOT_FOUND'],
]);
const httpCodes = new Map<unknown, DiagnosticCode>([
  [403, 'PERMISSION_DENIED'], [401, 'UNAUTHENTICATED'], [408, 'DEADLINE_EXCEEDED'],
  [504, 'DEADLINE_EXCEEDED'], [502, 'UNAVAILABLE'], [503, 'UNAVAILABLE'], [404, 'NOT_FOUND'],
]);
const networkCodes = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'EHOSTUNREACH',
  'EPIPE', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET', 'CERT_HAS_EXPIRED',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID']);
const namedCodes = new Set<DiagnosticCode>(['PERMISSION_DENIED', 'UNAUTHENTICATED', 'DEADLINE_EXCEEDED',
  'UNAVAILABLE', 'NOT_FOUND', 'CONFIG_INVALID', 'ADC_UNAVAILABLE', 'NETWORK_ERROR', 'API_DISABLED', 'UNKNOWN']);
const disabledReasons = new Set(['SERVICE_DISABLED', 'API_DISABLED', 'ACCESS_NOT_CONFIGURED']);

const object = (value: unknown) => value && typeof value === 'object' ? value as Record<string, unknown> : {};
const label = (value: unknown) => typeof value === 'string' ? value.replaceAll('-', '_').toUpperCase() : '';

export function safeDiagnosticError(value: unknown, adc = false): DiagnosticCode {
  if (value instanceof DiagnosticFailure) return value.code;
  const error = object(value);
  const cause = object(error.cause);
  const response = object(error.response);
  const apiError = object(error.error ?? object(response.data).error);
  const details = Array.isArray(apiError.details) ? apiError.details : Array.isArray(error.statusDetails) ? error.statusDetails : [];
  const reason = [error.reason, apiError.reason, object(error.errorInfo).reason, ...details.map((entry) => object(entry).reason)];
  const message = [error.message, error.details, apiError.message, cause.message].filter((entry) => typeof entry === 'string').join(' ');
  if (reason.some((entry) => disabledReasons.has(label(entry))) ||
      /api .{0,160}(?:has not been used|is disabled)|service_disabled|accessnotconfigured/i.test(message)) return 'API_DISABLED';
  const candidates = [error.code, cause.code, apiError.status, error.status, response.status, apiError.code];
  if (adc && /could not load (?:the )?default credentials|no attached service account|metadata server.*not available|adc-unavailable/i.test(message)) return 'ADC_UNAVAILABLE';
  // gRPC can wrap a concrete DNS or socket failure in status 14.
  if (/\b(?:ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ENETUNREACH)\b|fetch failed|dns resolution failed/i.test(message)) return 'NETWORK_ERROR';
  for (const raw of candidates) {
    const code = label(raw) as DiagnosticCode;
    if (namedCodes.has(code)) return code;
    if (networkCodes.has(code)) return 'NETWORK_ERROR';
    const mapped = grpcCodes.get(raw) ?? httpCodes.get(raw);
    if (mapped) return mapped;
  }
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'DEADLINE_EXCEEDED';
  return 'UNKNOWN';
}
