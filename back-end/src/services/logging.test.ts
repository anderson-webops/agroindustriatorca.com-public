import { describe, expect, it } from "vitest";
import { sanitizeErrorMessage } from "./logging.js";

describe("operational error logging", () => {
	it("redacts MongoDB credentials and bearer tokens", () => {
		const sanitized = sanitizeErrorMessage(
			new Error(
				"mongodb+srv://admin:secret@cluster.example.com/torca "
				+ "Authorization: Bearer abc.def-123"
			)
		);

		expect(sanitized).toContain(
			"mongodb+srv://[credentials-redacted]@cluster.example.com/torca"
		);
		expect(sanitized).toContain("Bearer [token-redacted]");
		expect(sanitized).not.toContain("admin:secret");
		expect(sanitized).not.toContain("abc.def-123");
	});

	it("does not serialize arbitrary error objects", () => {
		expect(sanitizeErrorMessage({ password: "secret" })).toBe(
			"Unknown operational error"
		);
	});
});
