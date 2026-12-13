import express from 'express';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import authRoutes from './routes/auth.route.js';
import prodectRoutes from './routes/product.route.js';
import cartRoutes from './routes/cart.route.js';
import couponRoutes from './routes/coupon.route.js';
import paymentsRoutes from './routes/payments.route.js';
import analyticsRoutes from './routes/analytics.route.js';
import { connectDB, isDbConnected } from './lib/db.js';
import { isRedisAvailable } from './lib/redis.js';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// render runs behind a proxy (needed for secure cookies)
app.set('trust proxy', 1);

const allowedOrigins = [process.env.CLIENT_URL].filter(Boolean);
app.use(cors({
    origin: allowedOrigins.length ? allowedOrigins : true,
    credentials: true,
}));

app.use(express.json({ limit: "10mb" })); // for parsing application/json
app.use(cookieParser());
app.use('/locales', express.static(path.join(__dirname, 'locales')));

// used by render health check
app.get('/api/health', (req, res) => {
    const dbUp = isDbConnected();
    res.status(dbUp ? 200 : 503).json({
        status: dbUp ? 'ok' : 'degraded',
        database: dbUp ? 'connected' : 'disconnected',
        cache: isRedisAvailable() ? 'connected' : 'unavailable',
        uptime: Math.round(process.uptime()),
    });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', prodectRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/coupons', couponRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/analytics', analyticsRoutes);

app.use('/api', (req, res) => {
    res.status(404).json({ message: `Not found: ${req.method} ${req.originalUrl}` });
});

if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(rootDir, 'frontend', 'dist')));
    app.get('*', (req, res) => {
        res.sendFile(path.join(rootDir, 'frontend', 'dist', 'index.html'));
    });
}

app.use((error, req, res, next) => {
    console.error('Error:', error);
    if (res.headersSent) return next(error);
    res.status(error.status || 500).json({
        message: process.env.NODE_ENV === 'production' ? 'Server error' : error.message,
    });
});

process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection:', reason);
});

process.on('uncaughtException', (error) => {
    console.error('Uncaught exception:', error);
});

// start listening first so the server stays up even if the db is slow
const server = app.listen(PORT, () => {
    console.log('Server is running on http://localhost:' + PORT);
});

connectDB();

const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
