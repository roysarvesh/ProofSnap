import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createApiRouter } from './server/api/routes';
import { processSignedStripeWebhook } from './server/payments/stripeService';
import { ensureStorageDirectories } from './server/security/evidenceStore';
import { startChiefCampaignScheduler } from './server/swarm/agentSwarmEngine';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  ensureStorageDirectories();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Signed Stripe Webhook endpoint MUST receive raw Buffer BEFORE express.json()
  app.post(
    '/api/webhooks/stripe',
    express.raw({ type: 'application/json', limit: '2mb' }),
    async (req, res) => {
      try {
        const sig = req.headers['stripe-signature'];
        const sigStr = Array.isArray(sig) ? sig[0] : sig;
        const result = await processSignedStripeWebhook(
          Buffer.isBuffer(req.body) ? req.body : Buffer.from(''),
          sigStr,
        );
        res.json(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Stripe webhook verification failed.';
        const status = message.includes('requires STRIPE_SECRET_KEY') ? 503 : 400;
        res.status(status).json({ error: message });
      }
    },
  );

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  // Mount backend API routes
  app.use('/api', createApiRouter());

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    app.use(express.static(distDir, { maxAge: '1d' }));
    app.use(express.static(publicDir, { maxAge: '1d' }));
    app.use((req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/assets/')) {
        res.status(404).json({ error: 'Requested resource not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    startChiefCampaignScheduler();
    console.log(`ProofSnap 3.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
