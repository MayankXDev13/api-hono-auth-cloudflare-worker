import { Hono } from 'hono';
import auth from './routes/auth';
import health from './routes/health';

const app = new Hono();

app.route('/api/health', health);
app.route('/api/auth', auth);

export default app;
