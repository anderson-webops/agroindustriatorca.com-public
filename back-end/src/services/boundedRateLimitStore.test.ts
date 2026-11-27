import type { Options } from "express-rate-limit";
import { describe, expect, it } from "vitest";
import { BoundedRateLimitStore } from "./boundedRateLimitStore.js";

function initialize(
	store: BoundedRateLimitStore,
	windowMs = 60_000
): BoundedRateLimitStore {
	store.init({ windowMs } as Options);
	return store;
}

describe("boundedRateLimitStore", () => {
	it("caps tracked identities and groups excess identities into one bucket", async () => {
		let now = 10_000;
		const store = initialize(new BoundedRateLimitStore(2, () => now));

		expect((await store.increment("first")).totalHits).toBe(1);
		expect((await store.increment("second")).totalHits).toBe(1);
		expect((await store.increment("first")).totalHits).toBe(2);
		expect((await store.increment("third")).totalHits).toBe(1);
		expect((await store.increment("fourth")).totalHits).toBe(2);
		expect(store.size).toBe(2);
		expect(store.overflowHits).toBe(2);

		now += 60_000;
		expect((await store.increment("new-window")).totalHits).toBe(1);
		expect(store.size).toBe(1);
		expect(store.overflowHits).toBe(0);
	});

	it("does not extend windows when the clock moves backwards", async () => {
		let now = 20_000;
		const store = initialize(new BoundedRateLimitStore(1, () => now), 1_000);
		const first = await store.increment("first");

		now = 10_000;
		const second = await store.increment("first");
		expect(second.totalHits).toBe(2);
		expect(second.resetTime).toEqual(first.resetTime);
	});

	it("supports reset operations without timers or retained overflow state", async () => {
		const store = initialize(new BoundedRateLimitStore(1));
		await store.increment("first");
		await store.increment("overflow");
		await store.resetKey("first");
		expect(await store.get("first")).toBeUndefined();
		await store.resetAll();
		expect(store.size).toBe(0);
		expect(store.overflowHits).toBe(0);
		expect(() => new BoundedRateLimitStore(0)).toThrow(RangeError);
	});
});
