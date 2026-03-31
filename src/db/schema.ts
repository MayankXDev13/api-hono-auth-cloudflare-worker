import { int, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const userTable = sqliteTable('user_table', {
	id: int().primaryKey({ autoIncrement: true }),

	username: text('username').notNull().unique(),
	email: text('email').notNull().unique(),
	password: text('password').notNull(),

	profilePicture: text('profile_picture'),

	refreshToken: text('refresh_token'),

	forgotPasswordToken: text('forgot_password_token'),
	forgotPasswordTokenExpiry: int('forgot_password_token_expiry', { mode: 'timestamp' }),

	emailVerificationToken: text('email_verification_token'),
	emailVerificationExpiry: int('email_verification_expiry', { mode: 'timestamp' }),

	isVerified: int('is_verified', { mode: 'boolean' }).default(false),

	createdAt: text('created_at')
		.default(sql`CURRENT_TIMESTAMP`)
		.notNull(),

	updatedAt: text('updated_at')
		.default(sql`CURRENT_TIMESTAMP`)
		.notNull(),
});
