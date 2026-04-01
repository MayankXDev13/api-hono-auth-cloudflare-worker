import { Hono } from 'hono';

const app = new Hono();

app.get('/', (c) => {
	return c.json({ message: 'OK' });
});

export default app;
