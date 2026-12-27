class AppError extends Error {
  constructor(status, message, code = 'ERROR', details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function notFoundHandler(req, res, _next) {
  res.status(404).json({
    error: `API route not found: ${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
}

function errorHandler(err, _req, res, _next) {
  if (err && err.code === 11000) {
    return res.status(409).json({
      error: 'Duplicate record violates a uniqueness constraint.',
      code: 'CONFLICT',
    });
  }

  if (err && err.name === 'ValidationError') {
    return res.status(400).json({
      error: err.message,
      code: 'VALIDATION_ERROR',
    });
  }

  if (err && err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Invalid request payload',
      code: 'VALIDATION_ERROR',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  const status = err && Number.isInteger(err.status) ? err.status : 500;
  if (status >= 500) {
    console.error('[API Error]', err);
  }

  res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
    code: err?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
    ...(err?.details ? { details: err.details } : {}),
  });
}

module.exports = { AppError, notFoundHandler, errorHandler };
