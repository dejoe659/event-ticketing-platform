/**
 * Every business-rule violation is a DomainError with a stable machine-readable code.
 * Later builds map these codes to HTTP status codes (for example SOLD_OUT -> 409).
 */
export const ErrorCodes = Object.freeze({
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  INVALID_STATE: 'INVALID_STATE',
  EVENT_NOT_PUBLISHED: 'EVENT_NOT_PUBLISHED',
  SOLD_OUT: 'SOLD_OUT',
  ALREADY_CANCELLED: 'ALREADY_CANCELLED',
  ALREADY_ON_WAITLIST: 'ALREADY_ON_WAITLIST',
  DUPLICATE: 'DUPLICATE',
  PAYMENT_EXPIRED: 'PAYMENT_EXPIRED',
  PAYMENT_DECLINED: 'PAYMENT_DECLINED',
});

export class DomainError extends Error {
  /**
   * @param {string} code one of ErrorCodes
   * @param {string} message human-readable explanation
   * @param {object} [details] extra data, e.g. { available: 0 }
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}

export function validationError(message, details) {
  return new DomainError(ErrorCodes.VALIDATION_ERROR, message, details);
}
