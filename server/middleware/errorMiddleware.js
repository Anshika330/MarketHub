import mongoose from 'mongoose';
import AppError from '../errors/AppError.js';

function isConnectionError(error) {
  return [
    'MongoNetworkError',
    'MongoNotConnectedError',
    'MongoPoolClosedError',
    'MongoServerSelectionError',
    'MongooseServerSelectionError',
  ].includes(error?.name);
}

function normalizeApiError(error) {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      body: { success: false, message: error.message },
    };
  }

  if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
    return {
      statusCode: 400,
      body: { success: false, message: 'Request body contains invalid JSON.' },
    };
  }

  if (error?.name === 'MulterError') {
    const tooLarge = error.code === 'LIMIT_FILE_SIZE';
    return {
      statusCode: tooLarge ? 413 : 400,
      body: {
        success: false,
        message: tooLarge
          ? 'Image uploads must be 5 MB or smaller.'
          : 'The image upload request is invalid.',
      },
    };
  }

  if (error?.type === 'entity.too.large') {
    return {
      statusCode: 413,
      body: { success: false, message: 'Request payload is too large.' },
    };
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const errors = Object.fromEntries(
      Object.keys(error.errors).map((field) => [field, 'Invalid value.']),
    );
    return {
      statusCode: 400,
      body: { success: false, message: 'Validation failed.', errors },
    };
  }

  if (error instanceof mongoose.Error.CastError) {
    return {
      statusCode: 400,
      body: { success: false, message: 'A database field contains an invalid value.' },
    };
  }

  if (error?.code === 11000) {
    return {
      statusCode: 409,
      body: { success: false, message: 'A record with the provided unique value already exists.' },
    };
  }

  if (isConnectionError(error)) {
    return {
      statusCode: 503,
      body: { success: false, message: 'The database service is temporarily unavailable.' },
    };
  }

  return {
    statusCode: 500,
    body: { success: false, message: 'Internal server error.' },
  };
}

function safeErrorSummary(error) {
  const name = /^[A-Za-z][A-Za-z0-9]*$/.test(error?.name || '')
    ? error.name
    : 'Error';
  const code = Number.isInteger(error?.code) ? ` code=${error.code}` : '';
  return `${name}${code}`;
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const normalized = normalizeApiError(error);
  if (normalized.statusCode >= 500) {
    console.error(`Request failed (${safeErrorSummary(error)}).`);
  }
  return res.status(normalized.statusCode).json(normalized.body);
}

export { errorHandler, normalizeApiError };
