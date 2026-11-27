import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { fetchJson } from "./outboundHttp.js";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("fetchJson", () => {
	it("refuses redirects and validates bounded JSON responses", async () => {
		const fetchMock = vi.fn().mockResolvedValue(
			new Response(JSON.stringify({ ok: true }), {
				headers: { "content-type": "application/json" },
				status: 200
			})
		);
		vi.stubGlobal("fetch", fetchMock);

		await expect(
			fetchJson("https://example.com/data", z.object({ ok: z.literal(true) }))
		).resolves.toEqual({ ok: true });
		expect(fetchMock).toHaveBeenCalledWith(
			"https://example.com/data",
			expect.objectContaining({
				redirect: "error"
			})
		);
	});

	it("rejects oversized responses before parsing", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response("{}".padEnd(128, " "), {
					headers: { "content-length": "128" },
					status: 200
				})
			)
		);

		await expect(
			fetchJson(
				"https://example.com/data",
				z.object({}),
				{ maxBytes: 16 }
			)
		).rejects.toThrow("size limit");
	});

	it("cancels a chunked response as soon as the byte cap is crossed", async () => {
		let cancelled = false;
		const encoder = new TextEncoder();
		const stream = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(encoder.encode("{\"part\":"));
				controller.enqueue(encoder.encode(`\"${"x".repeat(64)}\"}`));
			},
			cancel() {
				cancelled = true;
			}
		});
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(new Response(stream, { status: 200 }))
		);

		await expect(
			fetchJson("https://example.com/chunked", z.object({}), { maxBytes: 16 })
		).rejects.toThrow("size limit");
		expect(cancelled).toBe(true);
	});

	it("does not include upstream response bodies in errors", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockResolvedValue(
				new Response("sensitive upstream detail", { status: 500 })
			)
		);

		await expect(
			fetchJson("https://example.com/data", z.object({}))
		).rejects.toThrow("status 500");
		await expect(
			fetchJson("https://example.com/data", z.object({}))
		).rejects.not.toThrow("sensitive upstream detail");
	});
});
