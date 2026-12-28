/** An answer the API gives on purpose: a status, a stable `code` the editor can switch on, and a sentence for a person. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (code: string, message: string, extra?: Record<string, unknown>) => new ApiError(400, code, message, extra);
export const unauthorized = (message = 'Sign in to do that.') => new ApiError(401, 'unauthorized', message);
export const forbidden = (code: string, message: string, extra?: Record<string, unknown>) => new ApiError(403, code, message, extra);
export const notFound = (code: string, message: string) => new ApiError(404, code, message);
export const conflict = (code: string, message: string, extra?: Record<string, unknown>) => new ApiError(409, code, message, extra);
export const tooLarge = (message: string) => new ApiError(413, 'too-large', message);
export const unprocessable = (code: string, message: string, extra?: Record<string, unknown>) => new ApiError(422, code, message, extra);
export const unavailable = (code: string, message: string) => new ApiError(503, code, message);

/** The JSON body of an error answer. */
export function errorBody(err: ApiError): Record<string, unknown> {
  return { error: err.code, message: err.message, ...err.extra };
}
