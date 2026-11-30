import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentFilePath = fileURLToPath(import.meta.url);
const currentDirectory = path.dirname(currentFilePath);
const projectRoot = path.resolve(currentDirectory, '..');
const envFilePath = path.join(projectRoot, '.env');

function loadDotEnvFile() {
  if (typeof process.loadEnvFile !== 'function') {
    return;
  }

  try {
    process.loadEnvFile(envFilePath);
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      throw new Error('Unable to load server environment configuration.');
    }
  }
}

loadDotEnvFile();

export const PORT = process.env.PORT || 5000;
const configuredPublicBaseUrl = process.env.PUBLIC_BASE_URL || `http://localhost:${PORT}`;
let parsedPublicBaseUrl;
try {
  parsedPublicBaseUrl = new URL(configuredPublicBaseUrl);
} catch {
  throw new Error('PUBLIC_BASE_URL must be a valid HTTP or HTTPS URL.');
}
if (!['http:', 'https:'].includes(parsedPublicBaseUrl.protocol)) {
  throw new Error('PUBLIC_BASE_URL must be a valid HTTP or HTTPS URL.');
}
export const PUBLIC_BASE_URL = parsedPublicBaseUrl.origin;
export const CLIENT_ORIGINS = (
  process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://localhost:5174'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export function requireAuthTokenSecret() {
  const secret = process.env.AUTH_TOKEN_SECRET || '';

  if (!secret || secret.length < 32 || secret === 'markethub-ce1-change-this-secret') {
    throw new Error(
      'Missing or weak AUTH_TOKEN_SECRET. Set a strong value in server/.env or your environment before starting MarketHub.',
    );
  }

  return secret;
}

export const AUTH_TOKEN_SECRET = requireAuthTokenSecret();
