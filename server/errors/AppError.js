class AppError extends Error {
  constructor(statusCode, message) {
    if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
      throw new TypeError('Application error status code must be an HTTP error status.');
    }
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

export default AppError;
