import { describe, expect, it } from "vitest";
import { isTurnstileValidationAccepted } from "./turnstile.js";

describe("turnstile validation", () => {
	it("accepts a successful response for the exact action and hostname", () => {
		expect(
			isTurnstileValidationAccepted(
				{
					action: "contact",
					hostname: "agroindustriatorca.com",
					success: true
				},
				{
					action: "contact",
					hostname: "agroindustriatorca.com"
				}
			)
		).toBe(true);
	});

	it("rejects failed, wrong-action, and wrong-hostname responses", () => {
		const expected = {
			action: "contact",
			hostname: "agroindustriatorca.com"
		};

		expect(
			isTurnstileValidationAccepted(
				{ action: "contact", hostname: expected.hostname, success: false },
				expected
			)
		).toBe(false);
		expect(
			isTurnstileValidationAccepted(
				{ action: "login", hostname: expected.hostname, success: true },
				expected
			)
		).toBe(false);
		expect(
			isTurnstileValidationAccepted(
				{ action: "contact", hostname: "evil.example", success: true },
				expected
			)
		).toBe(false);
	});
});
