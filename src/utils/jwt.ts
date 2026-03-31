import { SignJWT, jwtVerify } from 'jose';

const ACCESS_TOKEN_SECRET = new TextEncoder().encode(
	process.env.JWT_ACCESS_SECRET || 'your-access-secret-key'
);
const REFRESH_TOKEN_SECRET = new TextEncoder().encode(
	process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-key'
);

export interface TokenPayload {
	userId: number;
	email: string;
	username: string;
}

const ACCESS_TOKEN_EXPIRY = '15m';
const REFRESH_TOKEN_EXPIRY = '7d';

export async function createAccessToken(payload: TokenPayload): Promise<string> {
	return new SignJWT({ ...payload })
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime(ACCESS_TOKEN_EXPIRY)
		.sign(ACCESS_TOKEN_SECRET);
}

export async function createRefreshToken(payload: TokenPayload): Promise<string> {
	return new SignJWT({ ...payload })
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime(REFRESH_TOKEN_EXPIRY)
		.sign(REFRESH_TOKEN_SECRET);
}

export async function verifyAccessToken(token: string): Promise<TokenPayload | null> {
	try {
		const { payload } = await jwtVerify(token, ACCESS_TOKEN_SECRET);
		return payload as unknown as TokenPayload;
	} catch {
		return null;
	}
}

export async function verifyRefreshToken(token: string | null): Promise<TokenPayload | null> {
	if (!token) return null;
	try {
		const { payload } = await jwtVerify(token, REFRESH_TOKEN_SECRET);
		return payload as unknown as TokenPayload;
	} catch {
		return null;
	}
}
