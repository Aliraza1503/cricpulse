require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Server } = require('socket.io');

const { PubSubBroker } = require('./redisPubSub');
const { DatabaseStore } = require('./db');
const { MatchEngine, OVER_PRESETS } = require('./matchEngine');
const { checkMlHealth } = require('./mlClient');

const PORT = Number(process.env.PORT || 4000);
const RAW_CORS = (process.env.CORS_ORIGIN || '*').trim();
const ALLOWED_ORIGINS =
  RAW_CORS === '*'
    ? '*'
    : RAW_CORS.split(',')
        .map((o) => o.trim())
        .filter(Boolean);

const corsOriginHandler =
  ALLOWED_ORIGINS === '*'
    ? '*'
    : (origin, callback) => {
        if (!origin || ALLOWED_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      };

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: false }));
  app.use(cors({ origin: corsOriginHandler, credentials: true }));
  app.use(express.json({ limit: '256kb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });
  const strictLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: corsOriginHandler,
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingInterval: 10000,
    pingTimeout: 5000,
  });

  const broker = new PubSubBroker(process.env.REDIS_URL);
  await broker.init();

  const db = new DatabaseStore();
  await db.init();

  const engine = new MatchEngine(broker, db, io);
  await engine.init();

  app.get('/', (_req, res) => {
    res.json({
      service: 'CricPulse Gateway',
      status: 'ok',
      health: '/api/health',
    });
  });

  // REST API endpoints
  app.get('/api/health', async (_req, res) => {
    const ml = await checkMlHealth();
    res.json({
      status: 'ok',
      env: process.env.NODE_ENV || 'development',
      pubsub: broker.getStatus(),
      mlService: ml,
      activeMatchId: engine.activeMatchId,
      currentBallIndex: engine.currentBallIndex,
    });
  });

  app.get('/api/matches', async (req, res) => {
    const force = req.query.refresh === '1';
    const catalog = await engine.getAllMatchesCatalog(force);
    res.json({
      matches: catalog.simulated,
      liveMatches: catalog.live,
      liveConfig: catalog.liveConfig,
      liveError: catalog.liveError,
      presets: catalog.presets,
    });
  });

  app.get('/api/live/config', (_req, res) => {
    res.json(engine.liveApi.getConfigStatus());
  });

  app.post('/api/live/config', strictLimiter, async (req, res) => {
    const adminToken = process.env.ADMIN_API_TOKEN;
    if (adminToken && req.headers['x-admin-token'] !== adminToken) {
      return res.status(401).json({ error: 'Unauthorized: invalid admin token' });
    }
    try {
      const { apiKey } = req.body || {};
      engine.liveApi.setApiKey(apiKey);
      const catalog = await engine.getAllMatchesCatalog(true);
      res.json({
        ok: true,
        liveConfig: catalog.liveConfig,
        liveMatches: catalog.live,
        liveError: catalog.liveError,
      });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/live/refresh', strictLimiter, async (_req, res) => {
    try {
      const snapshot = await engine.refreshActiveLiveMatch();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/state', async (_req, res) => {
    try {
      const snapshot = await engine.getSnapshot();
      res.json(snapshot);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/playback/play', async (_req, res) => {
    await engine.play();
    res.json({ ok: true, isPlaying: true });
  });

  app.post('/api/playback/pause', async (_req, res) => {
    await engine.pause();
    res.json({ ok: true, isPlaying: false });
  });

  app.post('/api/playback/speed', async (req, res) => {
    await engine.setSpeed(req.body.speed);
    res.json({ ok: true, speed: engine.speed });
  });

  app.post('/api/playback/seek', async (req, res) => {
    const snapshot = await engine.seekToBall(req.body.ballIndex);
    res.json(snapshot);
  });

  app.post('/api/playback/next-over', async (_req, res) => {
    const snapshot = await engine.jumpToNextOver();
    res.json(snapshot);
  });

  app.post('/api/match/select', async (req, res) => {
    try {
      const snapshot = await engine.switchMatch(req.body.matchId, req.body.source);
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/simulate', strictLimiter, async (req, res) => {
    try {
      const simulation = await engine.simulateWhatIf(req.body || {});
      res.json(simulation);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/simulations/:matchId', (req, res) => {
    res.json({ simulations: db.getSimulations(req.params.matchId) });
  });

  // Socket.IO connection lifecycle
  io.on('connection', async (socket) => {
    console.log(`[Socket.IO] Client connected: ${socket.id}`);
    try {
      const snapshot = await engine.getSnapshot();
      socket.emit('match_state', snapshot);
    } catch (err) {
      socket.emit('engine_error', { message: err.message });
    }

    socket.on('playback:play', () => engine.play());
    socket.on('playback:pause', () => engine.pause());
    socket.on('playback:speed', (speed) => engine.setSpeed(speed));
    socket.on('playback:seek', (ballIndex) => engine.seekToBall(ballIndex));
    socket.on('playback:next_over', () => engine.jumpToNextOver());
    socket.on('match:select', (matchId) => engine.switchMatch(matchId).catch(() => {}));

    socket.on('disconnect', (reason) => {
      console.log(`[Socket.IO] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Gateway] CricPulse server running on http://localhost:${PORT}`);
  });

  const shutdown = (signal) => {
    console.log(`[Gateway] Received ${signal}, shutting down gracefully...`);
    engine._clearTimer();
    engine._clearLivePoll();
    db._persist();
    io.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('[Gateway] Fatal startup error:', err);
  process.exit(1);
});
