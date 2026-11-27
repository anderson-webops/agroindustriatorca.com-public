import type { NextFunction, Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import {
	constantTimeTokenMatch,
	createCorsMiddleware,
	createCsrfMiddleware,
	createStatelessCsrfToken,
	isValidStatelessCsrfToken,
	rateLimitAccountKey
} from "./security.js";

const sessionSecrets = ["test-session-secret-at-least-thirty-two-characters"];

function createRequest(
	method: string,
	origin: string | undefined,
	token?: string,
	path = "/api/account/me"
): Request {
	return {
		get(name: string) {
			if (name.toLowerCase() === "origin") return origin;
			if (name.toLowerCase() === "x-csrf-token") return token;
			return undefined;
		},
		method,
		path,
		session: {
			csrfToken: "expected-token"
		}
	} as unknown as Request;
}

function createResponse() {
	const response = {
		append: vi.fn(),
		json: vi.fn(),
		sendStatus: vi.fn(),
		set: vi.fn().mockReturnThis(),
		setHeader: vi.fn(),
		status: vi.fn().mockReturnThis()
	} as unknown as Response;
	return response;
}

describe("security middleware", () => {
	it("rejects state-changing requests without an exact trusted origin", () => {
		const middleware = createCsrfMiddleware(["https://example.com"], sessionSecrets);
		const next = vi.fn() as NextFunction;
		const response = createResponse();

		middleware(
			createRequest("POST", "https://attacker.example", "expected-token"),
			response,
			next
		);

		expect(response.status).toHaveBeenCalledWith(403);
		expect(next).not.toHaveBeenCalled();
	});

	it("requires a session-bound CSRF token on state-changing requests", () => {
		const middleware = createCsrfMiddleware(["https://example.com"], sessionSecrets);
		const next = vi.fn() as NextFunction;
		const response = createResponse();

		middleware(
			createRequest("PATCH", "https://example.com", "wrong-token"),
			response,
			next
		);

		expect(response.status).toHaveBeenCalledWith(403);
		expect(next).not.toHaveBeenCalled();
	});

	it.each(["/API/account/me", "/Api/account/me"])(
		"requires a CSRF token for mixed-case API route %s",
		(path) => {
			const middleware = createCsrfMiddleware(["https://example.com"], sessionSecrets);
			const next = vi.fn() as NextFunction;
			const response = createResponse();

			middleware(createRequest("PATCH", "https://example.com", undefined, path), response, next);
			expect(response.status).toHaveBeenCalledWith(403);
			expect(next).not.toHaveBeenCalled();

			middleware(createRequest("PATCH", "https://example.com", "expected-token", path), createResponse(), next);
			expect(next).toHaveBeenCalledOnce();
		}
	);

	it("allows an exact origin with the correct token", () => {
		const middleware = createCsrfMiddleware(["https://example.com"], sessionSecrets);
		const next = vi.fn() as NextFunction;

		middleware(
			createRequest("DELETE", "https://example.com", "expected-token"),
			createResponse(),
			next
		);

		expect(next).toHaveBeenCalledOnce();
	});

	it("allows short-lived signed tokens without persisting anonymous sessions", () => {
		const now = Date.UTC(2026, 8, 20, 12, 0, 0);
		const token = createStatelessCsrfToken(sessionSecrets[0]!, now);
		expect(isValidStatelessCsrfToken(sessionSecrets, token, now)).toBe(true);
		expect(
			isValidStatelessCsrfToken(sessionSecrets, token, now + 11 * 60 * 1000)
		).toBe(false);
		expect(
			isValidStatelessCsrfToken(["different-secret"], token, now)
		).toBe(false);

		const request = createRequest(
			"POST",
			"https://example.com",
			createStatelessCsrfToken(sessionSecrets[0]!)
		);
		delete request.session.csrfToken;
		const next = vi.fn() as NextFunction;
		createCsrfMiddleware(["https://example.com"], sessionSecrets)(
			request,
			createResponse(),
			next
		);
		expect(next).toHaveBeenCalledOnce();
	});

	it("blocks disallowed CORS origins before a mutation can run", () => {
		const middleware = createCorsMiddleware(["https://example.com"]);
		const next = vi.fn() as NextFunction;
		const response = createResponse();

		middleware(
			createRequest("POST", "https://attacker.example"),
			response,
			next
		);

		expect(response.status).toHaveBeenCalledWith(403);
		expect(next).not.toHaveBeenCalled();
	});

	it("uses constant-time comparisons and hashes account limiter keys", () => {
		expect(constantTimeTokenMatch("same", "same")).toBe(true);
		expect(constantTimeTokenMatch("same", "different")).toBe(false);
		expect(rateLimitAccountKey("ip-key", "USER@example.com")).toBe(
			rateLimitAccountKey("ip-key", " user@example.com ")
		);
		expect(rateLimitAccountKey("ip-key", "user@example.com")).not.toContain(
			"user@example.com"
		);
	});
});
