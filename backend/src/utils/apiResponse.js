/**
 * Standard success envelope used by every endpoint:
 *   { success: true, message, data, meta? }
 * Errors use { success: false, error: { code, message, details? } }
 * (see middleware/errorHandler.js).
 */
export function sendSuccess(res, { data = null, message = 'OK', meta, statusCode = 200 } = {}) {
  const body = { success: true, message, data };
  if (meta !== undefined) body.meta = meta;
  return res.status(statusCode).json(body);
}

export function sendCreated(res, options = {}) {
  return sendSuccess(res, { message: 'Created', ...options, statusCode: 201 });
}
