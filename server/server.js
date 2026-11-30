import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { initializeAdminAccount } from './repositories/userRepository.js';
import AppError from './errors/AppError.js';
import { errorHandler } from './middleware/errorMiddleware.js';
import authRoutes from './routes/authRoutes.js';
import { AUTH_TOKEN_SECRET, CLIENT_ORIGINS, PORT, requireAuthTokenSecret } from './config/serverConfig.js';
import Order from './models/Order.js';
import orderRoutes from './routes/orderRoutes.js';
import Product from './models/Product.js';
import payoutRoutes from './routes/payoutRoutes.js';
import productRoutes from './routes/productRoutes.js';
import uploadRoutes, { imageRoutes } from './routes/uploadRoutes.js';

const app = express();
let httpServer;
let shutdownStarted = false;

function safeErrorSummary(error) {
  const errorType = error instanceof Error && /^[A-Za-z][A-Za-z0-9]*$/.test(error.name)
    ? error.name
    : 'Error';
  const code = Number.isInteger(error?.code) ? ` code=${error.code}` : '';
  const codeName = typeof error?.codeName === 'string' &&
    /^[A-Za-z][A-Za-z0-9_]*$/.test(error.codeName)
    ? ` codeName=${error.codeName}`
    : '';
  return `${errorType}${code}${codeName}`;
}

requireAuthTokenSecret();
if (!AUTH_TOKEN_SECRET) {
  throw new Error('Authentication secret is not configured.');
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || CLIENT_ORIGINS.includes(origin)) {
        return callback(null, true);
      }

      return callback(new AppError(403, 'Origin is not allowed.'));
    },
  }),
);
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: 'MarketHub backend is running',
  });
});

app.use('/api/products', productRoutes);
app.use('/uploads', imageRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payouts', payoutRoutes);
app.use('/api/auth', authRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found',
  });
});

app.use(errorHandler);

async function startServer() {
  await connectDB();
  await Promise.all([Product.init(), Order.init()]);
  await initializeAdminAccount();
  httpServer = await new Promise((resolve, reject) => {
    const server = app.listen(PORT, () => resolve(server));
    server.once('error', reject);
  });
  httpServer.on('error', (error) => {
    console.error(`HTTP server error (${safeErrorSummary(error)}).`);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      void shutdown(signal);
    });
  }
  console.log(`MarketHub backend listening on http://localhost:${PORT}`);
}

async function shutdown(signal) {
  if (shutdownStarted) {
    return;
  }
  shutdownStarted = true;
  console.log(`MarketHub backend shutting down (${signal}).`);

  let shutdownError;
  if (httpServer) {
    try {
      await new Promise((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    } catch (error) {
      shutdownError = error;
    }
  }

  try {
    await mongoose.disconnect();
  } catch (error) {
    shutdownError ||= error;
  }

  if (shutdownError) {
    console.error(`MarketHub backend shutdown failed (${safeErrorSummary(shutdownError)}).`);
    process.exitCode = 1;
  }
}

startServer().catch(async (error) => {
  console.error(`MarketHub backend failed to start (${safeErrorSummary(error)}).`);
  try {
    await mongoose.disconnect();
  } catch (disconnectError) {
    console.error(
      `MongoDB cleanup after startup failure failed (${safeErrorSummary(disconnectError)}).`,
    );
  }
  process.exitCode = 1;
});
