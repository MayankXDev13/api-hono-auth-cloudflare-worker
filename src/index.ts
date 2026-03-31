import { Hono } from 'hono';
import auth from './routes/auth';

const app = new Hono();

app.get('/api/auth/health', (c) => {
	return c.json({ message: 'OK' });
});

app.route('/api/auth', auth);

export default app;
