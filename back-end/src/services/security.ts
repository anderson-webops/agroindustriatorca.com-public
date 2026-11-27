import type { NextFunction, Request, Response } from "express";
import { Buffer } from "node:buffer";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const csrfHeaderName = "x-csrf-token";
const statelessCsrfVersion = "v1";
const statelessCsrfLifetimeSeconds = 10 * 60;
const statelessCsrfClockSkewSeconds = 60;

function constantTimeEqual(left: string, right: string): boolean {
	const leftBuffer = Buffer.from(left);
	const rightBuffer = Buffer.from(right);
	if (leftBuffer.length !== rightBuffer.length) return false;
	return timingSafeEqual(leftBuffer, rightBuffer);
}

function normalizedOrigin(value: string | undefined): string | undefined {
	if (!value) return undefined;
	try {
		const url = new URL(value);
		if (
			url.username
			|| url.password
			|| url.pathname !== "/"
			|| url.search
			|| url.hash
		) {
			return undefined;
		}
		return url.origin;
	}
	catch {
		return undefined;
	}
}

export function createCorsMiddleware(allowedOrigins: string[]) {
	const allowed = new Set(allowedOrigins);

	return (req: Request, res: Response, next: NextFunction): void => {
		const originHeader = req.get("origin");
		if (!originHeader) {
			next();
			return;
		}

		const origin = normalizedOrigin(originHeader);
		if (!origin || !allowed.has(origin)) {
			res.status(403).set("Cache-Control", "no-store").json({
				error: "Origin is not allowed",
				code: "ORIGIN_NOT_ALLOWED"
			});
			return;
		}

		res.setHeader("Access-Control-Allow-Origin", origin);
		res.append("Vary", "Origin");
		res.setHeader("Access-Control-Allow-Credentials", "true");
		res.setHeader(
			"Access-Control-Allow-Headers",
			`Content-Type, ${csrfHeaderName}`
		);
		res.setHeader(
			"Access-Control-Allow-Methods",
			"GET,POST,PUT,PATCH,DELETE,OPTIONS"
		);

		if (req.method === "OPTIONS") {
			res.sendStatus(204);
			return;
		}

		next();
	};
}

export function getOrCreateCsrfToken(req: Request): string {
	if (!req.session.csrfToken) {
		req.session.csrfToken = randomBytes(32).toString("base64url");
	}
	return req.session.csrfToken;
}

export function setCsrfResponseHeader(req: Request, res: Response): string {
	const token = getOrCreateCsrfToken(req);
	res.setHeader("X-CSRF-Token", token);
	res.append("Access-Control-Expose-Headers", "X-CSRF-Token");
	return token;
}

export function createStatelessCsrfToken(
	secret: string,
	nowMs = Date.now()
): string {
	const issuedAt = Math.floor(nowMs / 1000).toString(36);
	const nonce = randomBytes(24).toString("base64url");
	const payload = `${statelessCsrfVersion}.${issuedAt}.${nonce}`;
	const signature = createHmac("sha256", secret)
		.update(payload)
		.digest("base64url");
	return `${payload}.${signature}`;
}

export function isValidStatelessCsrfToken(
	secrets: string[],
	token: string | undefined,
	nowMs = Date.now()
): boolean {
	if (!token) return false;
	const parts = token.split(".");
	if (parts.length !== 4 || parts[0] !== statelessCsrfVersion) return false;
	const issuedAt = Number.parseInt(parts[1] || "", 36);
	if (!Number.isSafeInteger(issuedAt)) return false;
	const now = Math.floor(nowMs / 1000);
	if (
		issuedAt > now + statelessCsrfClockSkewSeconds
		|| now - issuedAt > statelessCsrfLifetimeSeconds
	) {
		return false;
	}

	const payload = parts.slice(0, 3).join(".");
	const suppliedSignature = parts[3];
	return secrets.some((secret) => {
		const expectedSignature = createHmac("sha256", secret)
			.update(payload)
			.digest("base64url");
		return constantTimeEqual(expectedSignature, suppliedSignature || "");
	});
}

export function createCsrfMiddleware(
	allowedOrigins: string[],
	sessionSecrets: string[]
) {
	const allowed = new Set(allowedOrigins);

	return (req: Request, res: Response, next: NextFunction): void => {
		if (safeMethods.has(req.method) || !/^\/api\//i.test(req.path)) {
			next();
			return;
		}

		const origin = normalizedOrigin(req.get("origin"));
		const expectedToken = req.session.csrfToken;
		const suppliedToken = req.get(csrfHeaderName);

		if (!origin || !allowed.has(origin)) {
			res.status(403).set("Cache-Control", "no-store").json({
				error: "A trusted request origin is required",
				code: "CSRF_ORIGIN_INVALID"
			});
			return;
		}

		const validSessionToken = Boolean(
			expectedToken
			&& suppliedToken
			&& constantTimeEqual(expectedToken, suppliedToken)
		);
		const validAnonymousToken = Boolean(
			!expectedToken
			&& isValidStatelessCsrfToken(sessionSecrets, suppliedToken)
		);
		if (!validSessionToken && !validAnonymousToken) {
			res.status(403).set("Cache-Control", "no-store").json({
				error: "The request security token is invalid or expired",
				code: "CSRF_TOKEN_INVALID"
			});
			return;
		}

		next();
	};
}

export function saveSession(req: Request): Promise<void> {
	return new Promise((resolve, reject) => {
		req.session.save((error) => {
			if (error) reject(error);
			else resolve();
		});
	});
}

export function regenerateSession(req: Request): Promise<void> {
	return new Promise((resolve, reject) => {
		req.session.regenerate((error) => {
			if (error) reject(error);
			else resolve();
		});
	});
}

export function destroySession(req: Request): Promise<void> {
	return new Promise((resolve, reject) => {
		req.session.destroy((error) => {
			if (error) reject(error);
			else resolve();
		});
	});
}

export function clearCustomerSession(req: Request): void {
	delete req.session.customerID;
	delete req.session.customerAuthVersion;
	delete req.session.customerVerificationPending;
}

export function clearAdminSession(req: Request): void {
	delete req.session.adminID;
	delete req.session.adminAuthVersion;
}

export async function establishCustomerSession(
	req: Request,
	customer: { id: string; authVersion?: number },
	verificationPending = false
): Promise<void> {
	await regenerateSession(req);
	req.session.customerID = customer.id;
	req.session.customerAuthVersion = customer.authVersion || 0;
	if (verificationPending) {
		req.session.customerVerificationPending = true;
	}
	else {
		delete req.session.customerVerificationPending;
	}
	getOrCreateCsrfToken(req);
	await saveSession(req);
}

export async function establishAdminSession(
	req: Request,
	admin: { id: string; authVersion?: number }
): Promise<void> {
	await regenerateSession(req);
	req.session.adminID = admin.id;
	req.session.adminAuthVersion = admin.authVersion || 0;
	getOrCreateCsrfToken(req);
	await saveSession(req);
}

export function rateLimitAccountKey(
	ipKey: string,
	email: unknown
): string {
	const normalizedEmail
		= typeof email === "string" ? email.trim().toLowerCase() : "";
	const emailHash = createHash("sha256")
		.update(normalizedEmail || "missing-email")
		.digest("base64url")
		.slice(0, 24);
	return `${ipKey}:${emailHash}`;
}

export function constantTimeTokenMatch(
	expected: string | undefined,
	supplied: string | undefined
): boolean {
	return Boolean(
		expected
		&& supplied
		&& constantTimeEqual(expected, supplied)
	);
}
