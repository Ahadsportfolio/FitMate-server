import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { verifyToken } from './middlewares/auth.js';
import { ApiError, errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import servicesRouter from './routes/services.js';
import bookingsRouter from './routes/bookings.js';
import usersRouter from './routes/users.js';
import statsRouter from './routes/stats.js';
import adminRouter from './routes/admin.js';
import paymentsRouter from './routes/payments.js';
import webhooksRouter from './routes/webhooks.js';

const app = express();

function parseAllowedOrigins() {
  const candidates = [
    ...(process.env.CORS_ORIGINS?.split(',') ?? []),
    process.env.CLIENT_URL,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://[::1]:3000',
    'https://fixmate-client-mu-dusky.vercel.app',
  ];
  return Array.from(
    new Set(
      candidates
        .map((origin) => origin?.trim().replace(/\/+$/, ''))
        .filter(Boolean)
    )
  );
}

app.use(helmet());
app.use(morgan('dev'));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      const allowed = parseAllowedOrigins();
      if (allowed.includes(origin)) {
        return callback(null, true);
      }
      return callback(new ApiError(403, `Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use('/api/webhooks', webhooksRouter);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      service: 'fixmate-server',
      timestamp: new Date().toISOString(),
    },
  });
});

app.get('/api/auth/me', verifyToken, (req, res) => {
  res.status(200).json({
    success: true,
    data: req.user,
  });
});

app.use('/api/services', servicesRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/users', usersRouter);
app.use('/api/stats', statsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/payments', paymentsRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
