import { Hono } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '../db/schema';
import { eq } from 'drizzle-orm';
import { Resend } from 'resend';
import { hash, compare } from 'bcryptjs';
import { randomBytes } from 'crypto';
import { createAccessToken, createRefreshToken, verifyRefreshToken } from '../utils/jwt';
import { authMiddleware, AuthVariables } from '../middleware/auth';

export interface Env {
	auth_hono: D1Database;
	RESEND_API_KEY?: string;
	JWT_ACCESS_SECRET?: string;
	JWT_REFRESH_SECRET?: string;
	FRONTEND_URL?: string;
}

const app = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

function getDb(c: any) {
	return drizzle(c.env.auth_hono, { schema: schema });
}

function getResend(c: any) {
	return new Resend(c.env.RESEND_API_KEY);
}

function parseCookie(cookieHeader: string | null | undefined, name: string): string | null {
	if (!cookieHeader) return null;
	const cookies = cookieHeader.split(';').map((c) => c.trim());
	for (const cookie of cookies) {
		const [key, value] = cookie.split('=');
		if (key === name) return value;
	}
	return null;
}

async function sendEmail(resend: Resend, to: string, subject: string, html: string) {
	try {
		const data = await resend.emails.send({
			from: 'noreply@mayankxdev.shop',
			to,
			subject,
			html,
		});
		return data;
	} catch (error) {
		console.error('Email send error:', error);
		return null;
	}
}

app.post('/register', async (c) => {
	const db = getDb(c);
	const resend = getResend(c);

	const { username, email, password } = await c.req.json().catch(() => ({}));

	if (!username || !email || !password) {
		return c.json({ error: 'Missing required fields' }, 400);
	}

	const existingUser = await db.select().from(schema.userTable).where(eq(schema.userTable.email, email)).limit(1);

	if (existingUser.length > 0) {
		return c.json({ error: 'Email already registered' }, 400);
	}

	const hashedPassword = await hash(password, 10);
	const emailVerificationToken = randomBytes(32).toString('hex');
	const emailVerificationExpiry = Math.floor(Date.now() / 1000) + 3600;

	const [newUser] = await db
		.insert(schema.userTable)
		.values({
			username,
			email,
			password: hashedPassword,
			emailVerificationToken,
			emailVerificationExpiry: emailVerificationExpiry as any,
			isVerified: false,
		})
		.returning();

	const verifyUrl = `${c.env.FRONTEND_URL || 'http://localhost:5173'}/verify?token=${emailVerificationToken}&email=${email}`;

	await sendEmail(resend, email, 'Verify your email', `<p>Click <a href="${verifyUrl}">here</a> to verify your email.</p>`);

	return c.json({ message: 'Registration successful. Please check your email to verify.', userId: newUser.id }, 201);
});

app.post('/verify', async (c) => {
	const db = getDb(c);

	const { token, email } = await c.req.json().catch(() => ({}));

	if (!token || !email) {
		return c.json({ error: 'Missing token or email' }, 400);
	}

	const [user] = await db.select().from(schema.userTable).where(eq(schema.userTable.email, email)).limit(1);

	if (!user) {
		return c.json({ error: 'User not found' }, 404);
	}

	if (user.emailVerificationToken !== token) {
		return c.json({ error: 'Invalid token' }, 400);
	}

	const currentTime = Math.floor(Date.now() / 1000);
	if (user.emailVerificationExpiry && user.emailVerificationExpiry < currentTime) {
		return c.json({ error: 'Token expired' }, 400);
	}

	await db
		.update(schema.userTable)
		.set({
			isVerified: true,
			emailVerificationToken: null,
			emailVerificationExpiry: null,
		})
		.where(eq(schema.userTable.id, user.id));

	return c.json({ message: 'Email verified successfully' });
});

app.post('/login', async (c) => {
	const db = getDb(c);

	const { email, password } = await c.req.json().catch(() => ({}));

	if (!email || !password) {
		return c.json({ error: 'Missing email or password' }, 400);
	}

	const [user] = await db.select().from(schema.userTable).where(eq(schema.userTable.email, email)).limit(1);

	if (!user) {
		return c.json({ error: 'Invalid credentials' }, 401);
	}

	const isValidPassword = await compare(password, user.password);
	if (!isValidPassword) {
		return c.json({ error: 'Invalid credentials' }, 401);
	}

	const tokenPayload = {
		userId: user.id,
		email: user.email,
		username: user.username,
	};

	const accessToken = await createAccessToken(tokenPayload);
	const refreshToken = await createRefreshToken(tokenPayload);

	await db.update(schema.userTable).set({ refreshToken }).where(eq(schema.userTable.id, user.id));

	c.header('Set-Cookie', `refresh_token=${refreshToken}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`);

	return c.json({
		message: 'Login successful',
		accessToken,
		user: {
			id: user.id,
			username: user.username,
			email: user.email,
			isVerified: user.isVerified,
		},
	});
});

app.get('/me', authMiddleware, async (c) => {
	const db = getDb(c);
	const user = c.get('user');

	const [existingUser] = await db.select().from(schema.userTable).where(eq(schema.userTable.id, user.userId)).limit(1);

	if (!existingUser) {
		return c.json({ error: 'User not found' }, 404);
	}

	return c.json({
		user: {
			id: existingUser.id,
			username: existingUser.username,
			email: existingUser.email,
			isVerified: existingUser.isVerified,
			profilePicture: existingUser.profilePicture,
			createdAt: existingUser.createdAt,
		},
	});
});

app.post('/refresh-token', async (c) => {
	const db = getDb(c);

	const refreshToken = parseCookie(c.req.header('Cookie'), 'refresh_token') || null;

	if (!refreshToken) {
		return c.json({ error: 'No refresh token provided' }, 401);
	}

	const payload = await verifyRefreshToken(refreshToken);
	if (!payload) {
		return c.json({ error: 'Invalid refresh token' }, 401);
	}

	const [user] = await db.select().from(schema.userTable).where(eq(schema.userTable.id, payload.userId)).limit(1);

	if (!user || user.refreshToken !== refreshToken) {
		return c.json({ error: 'Invalid refresh token' }, 401);
	}

	const tokenPayload = {
		userId: user.id,
		email: user.email,
		username: user.username,
	};

	const newAccessToken = await createAccessToken(tokenPayload);
	const newRefreshToken = await createRefreshToken(tokenPayload);

	await db.update(schema.userTable).set({ refreshToken: newRefreshToken }).where(eq(schema.userTable.id, user.id));

	c.header('Set-Cookie', `refresh_token=${newRefreshToken}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=604800`);

	return c.json({ accessToken: newAccessToken });
});

app.post('/logout', async (c) => {
	const db = getDb(c);
	const refreshToken = parseCookie(c.req.header('Cookie'), 'refresh_token');

	if (refreshToken) {
		const payload = await verifyRefreshToken(refreshToken);
		if (payload) {
			await db.update(schema.userTable).set({ refreshToken: null }).where(eq(schema.userTable.id, payload.userId));
		}
	}

	c.header('Set-Cookie', 'refresh_token=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');

	return c.json({ message: 'Logged out successfully' });
});

app.post('/forgot-password', async (c) => {
	const db = getDb(c);
	const resend = getResend(c);

	const { email } = await c.req.json().catch(() => ({}));

	if (!email) {
		return c.json({ error: 'Email is required' }, 400);
	}

	const [user] = await db.select().from(schema.userTable).where(eq(schema.userTable.email, email)).limit(1);

	if (!user) {
		return c.json({ message: 'If the email exists, a reset link will be sent' });
	}

	const forgotPasswordToken = randomBytes(32).toString('hex');
	const forgotPasswordTokenExpiry = Math.floor(Date.now() / 1000) + 3600;

	await db
		.update(schema.userTable)
		.set({
			forgotPasswordToken,
			forgotPasswordTokenExpiry: forgotPasswordTokenExpiry as any,
		})
		.where(eq(schema.userTable.id, user.id));

	const resetUrl = `${c.env.FRONTEND_URL || 'http://localhost:5173'}/reset-password?token=${forgotPasswordToken}&email=${email}`;

	await sendEmail(resend, email, 'Reset your password', `<p>Click <a href="${resetUrl}">here</a> to reset your password.</p>`);

	return c.json({ message: 'If the email exists, a reset link will be sent' });
});

app.post('/reset-password', async (c) => {
	const db = getDb(c);

	const { token, email, newPassword } = await c.req.json().catch(() => ({}));

	if (!token || !email || !newPassword) {
		return c.json({ error: 'Missing required fields' }, 400);
	}

	const [user] = await db.select().from(schema.userTable).where(eq(schema.userTable.email, email)).limit(1);

	if (!user) {
		return c.json({ error: 'User not found' }, 404);
	}

	if (user.forgotPasswordToken !== token) {
		return c.json({ error: 'Invalid token' }, 400);
	}

	const currentTime = Math.floor(Date.now() / 1000);
	if (user.forgotPasswordTokenExpiry && user.forgotPasswordTokenExpiry < currentTime) {
		return c.json({ error: 'Token expired' }, 400);
	}

	const hashedPassword = await hash(newPassword, 10);

	await db
		.update(schema.userTable)
		.set({
			password: hashedPassword,
			forgotPasswordToken: null,
			forgotPasswordTokenExpiry: null,
			refreshToken: null,
		})
		.where(eq(schema.userTable.id, user.id));

	return c.json({ message: 'Password reset successfully' });
});

export default app;
