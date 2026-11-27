import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const unit = readFileSync(
	resolve(process.cwd(), "../deploy/systemd/torca-app.service"),
	"utf8"
);
const promoter = readFileSync(
	resolve(process.cwd(), "../deploy/systemd/promote-release.sh"),
	"utf8"
);
const installer = readFileSync(
	resolve(process.cwd(), "../deploy/systemd/install-app-unit.sh"),
	"utf8"
);

function mebibytes(value: string): number {
	const match = value.match(/^(\d+)M$/);
	if (!match) throw new Error(`Expected a mebibyte value, received ${value}`);
	return Number(match[1]);
}

function unitValue(name: string): string {
	const match = unit.match(new RegExp(`^${name}=(.+)$`, "m"));
	if (!match?.[1]) throw new Error(`Missing ${name} from Torca systemd unit`);
	return match[1];
}

describe("direct runtime resource policy", () => {
	it("keeps the V8 heap below the cgroup soft and hard memory limits", () => {
		const nodeOptions = unitValue("Environment");
		const heapMatch = unit.match(
			/^Environment=NODE_OPTIONS=--max-old-space-size=(\d+)$/m
		);
		const heapMiB = Number(heapMatch?.[1]);
		const memoryHighMiB = mebibytes(unitValue("MemoryHigh"));
		const memoryMaxMiB = mebibytes(unitValue("MemoryMax"));

		expect(nodeOptions).toBe("NODE_ENV=production");
		expect(heapMiB).toBeGreaterThan(0);
		expect(heapMiB).toBeLessThan(memoryHighMiB);
		expect(memoryHighMiB).toBeLessThan(memoryMaxMiB);
		expect(unitValue("MemorySwapMax")).toBe("0");
	});

	it("bounds native password work and process task growth", () => {
		expect(unitValue("TasksMax")).toBe("64");
		expect(unitValue("LimitNOFILE")).toBe("1024");
		expect(unit).toContain("Environment=UV_THREADPOOL_SIZE=2");
		expect(unit).toContain("ExecStart=/usr/bin/node back-end/dist/server.js");
		expect(unit).not.toContain("docker");
	});

	it("starts only an identity-bearing immutable runtime artifact", () => {
		expect(unit).toContain("runtime-manifest.json");
		expect(unit).toContain(".torca-release-prepared.json");
		expect(installer).toContain("/usr/local/libexec/torca");
		expect(installer).toContain("EXPECTED_CONTROL_SHA256");
		expect(installer).toContain("control_digest_for");
		expect(installer).toContain("runtime-artifact.py");
		expect(installer).toContain("runtime-artifact.json");
	});

	it("binds promotion and rollback to protected archives", () => {
		expect(promoter).toContain("assert_protected_path");
		expect(promoter).toContain("flock -n");
		expect(promoter).toContain("ROLLBACK_ARCHIVE");
		expect(promoter).toContain("--archive \"$archive\"");
		expect(promoter).toContain("--sha256 \"$archive_sha\"");
		expect(promoter).toContain("--commit \"$commit\"");
		expect(promoter).toContain("identity_matches");
		expect(promoter).toContain("for parent in path.parents");
		expect(promoter).toContain("rollback_failed");
	});
});
