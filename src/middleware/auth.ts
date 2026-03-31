import { createMiddleware } from 'hono/factory';
import { verifyAccessToken, TokenPayload } from '../utils/jwt';

export interface AuthVariables {
	user: TokenPayload;
}

export const authMiddleware = createMiddleware<{
	Variables: AuthVariables;
}>(async (c, next) => {
	const authHeader = c.req.header('Authorization');

	if (!authHeader || !authHeader.startsWith('Bearer ')) {
		return c.json({ error: 'Unauthorized: No token provided' }, 401);
	}

	const token = authHeader.split(' ')[1];
	const payload = await verifyAccessToken(token);

	if (!payload) {
		return c.json({ error: 'Unauthorized: Invalid token' }, 401);
	}

	c.set('user', payload);
	await next();
});
