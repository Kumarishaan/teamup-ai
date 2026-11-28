import mongoose from 'mongoose';
import { ApiError } from '../utils/ApiError.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, _res, next) {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/** Convert known library errors into ApiError instances. */
function normalizeError(err) {
  if (err instanceof ApiError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return ApiError.validation('Validation failed', details);
  }
  if (err instanceof mongoose.Error.CastError) {
    return ApiError.badRequest(`Invalid value for ${err.path}`);
  }
  if (err?.code === 11000) {
    return ApiError.conflict('A record with the same unique value already exists', {
      fields: Object.keys(err.keyValue || {}),
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return ApiError.badRequest('Malformed JSON request body');
  }
  if (err?.type === 'entity.too.large') {
    return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }
  if (err?.message?.startsWith('CORS:')) {
    return ApiError.forbidden(err.message);
  }

  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
}

// Express identifies error middleware by its four-argument signature.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const apiError = normalizeError(err);

  if (apiError.statusCode >= 500 && !env.isTest) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  }

  const body = {
    success: false,
    error: { code: apiError.code, message: apiError.message },
  };
  if (apiError.details !== undefined) body.error.details = apiError.details;
  if (!env.isProduction && apiError.statusCode >= 500 && err?.stack) body.error.stack = err.stack;

  res.status(apiError.statusCode).json(body);
}
