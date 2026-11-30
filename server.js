import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

// Empty API router: add routes here later (e.g. router.post('/transcribe', ...)).
export const apiRouter = express.Router();
apiRouter.use((req, res) => res.status(404).json({ error: 'Not found' }));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', apiRouter);
  app.use(express.static(PUBLIC_DIR, { index: 'index.html' }));
  app.use((req, res) => res.status(404).type('text/plain').send('Not found'));
  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const PORT = Number(process.env.PORT) || 3000;
  createApp().listen(PORT, '0.0.0.0', () => {
    console.log(`Thambi Enna Solludhu? running on http://localhost:${PORT}`);
  });
}
