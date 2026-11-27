import { describe, expect, it } from "vitest";
import {
	PasswordWorkCapacityError,
	PasswordWorkGate
} from "./passwordHashing.js";

describe("passwordWorkGate", () => {
	it("bounds active and queued native password work", async () => {
		const gate = new PasswordWorkGate(2, 2);
		const releases: Array<() => void> = [];
		const operation = () => new Promise<number>((resolve) => {
			releases.push(() => resolve(releases.length));
		});

		const first = gate.run(operation);
		const second = gate.run(operation);
		const third = gate.run(operation);
		const fourth = gate.run(operation);
		const rejected = gate.run(operation);

		expect(gate.activeCount).toBe(2);
		expect(gate.queuedCount).toBe(2);
		await expect(rejected).rejects.toBeInstanceOf(PasswordWorkCapacityError);

		releases.shift()?.();
		await first;
		await new Promise(resolve => setTimeout(resolve, 0));
		expect(gate.activeCount).toBe(2);
		expect(gate.queuedCount).toBe(1);

		releases.shift()?.();
		await second;
		await new Promise(resolve => setTimeout(resolve, 0));
		releases.shift()?.();
		await third;
		await new Promise(resolve => setTimeout(resolve, 0));
		releases.shift()?.();
		await fourth;
		await new Promise(resolve => setTimeout(resolve, 0));
		expect(gate.activeCount).toBe(0);
	});

	it("validates configured limits", () => {
		expect(() => new PasswordWorkGate(0, 1)).toThrow(RangeError);
		expect(() => new PasswordWorkGate(1, -1)).toThrow(RangeError);
	});
});
