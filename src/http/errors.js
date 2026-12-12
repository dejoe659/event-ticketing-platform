import { DomainError, ErrorCodes } from '../domain/index.js';

/**
 * HTTP-level problems (bad JSON, unknown route, wrong method) that are not
 * business-rule violations. Domain rules keep throwing DomainError.
 */
export class HttpError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} code stable machine-readable code
   * @param {string} message human-readable explanation
   * @param {object} [details]
   * @param {object} [headers] extra response headers, e.g. { Allow: 'GET' }
   */
  constructor(status, code, message, details = {}, headers = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

/** How each domain error code is reported over HTTP. */
export const DOMAIN_STATUS = Object.freeze({
  [ErrorCodes.VALIDATION_ERROR]: 400,
  [ErrorCodes.NOT_FOUND]: 404,
  [ErrorCodes.INVALID_STATE]: 409,
  [ErrorCodes.EVENT_NOT_PUBLISHED]: 409,
  [ErrorCodes.SOLD_OUT]: 409,
  [ErrorCodes.ALREADY_CANCELLED]: 409,
  [ErrorCodes.ALREADY_ON_WAITLIST]: 409,
  [ErrorCodes.DUPLICATE]: 409,
  [ErrorCodes.PAYMENT_EXPIRED]: 409,
  [ErrorCodes.PAYMENT_DECLINED]: 402,
});

/**
 * Turn any thrown value into { status, body, headers }.
 * Unknown errors become a generic 500 so stack traces and internals never leak.
 */
export function toErrorResponse(err) {
  if (err instanceof HttpError) {
    return { status: err.status, headers: err.headers, body: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  if (err instanceof DomainError) {
    const status = DOMAIN_STATUS[err.code] ?? 400;
    return { status, headers: {}, body: { error: { code: err.code, message: err.message, details: err.details } } };
  }
  return {
    status: 500,
    headers: {},
    body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side', details: {} } },
  };
}
