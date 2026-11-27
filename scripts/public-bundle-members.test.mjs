import assert from "node:assert/strict";
import test from "node:test";
import { assertPublicBundleMembers } from "./public-bundle-members.mjs";

test("public bundle permits maintained runtime and source-contract paths", () => {
	assert.doesNotThrow(() => assertPublicBundleMembers([
		"front-end/dist/index.html",
		"deploy/nginx-agroindustriatorca.conf.example",
		"deployment-manifest.json",
		""
	].join("\n")));
});

for (const member of [
	".ai-work/server-instructions/handoff.md",
	"front-end/dist/.ai-work/recovery/reference.md",
	"server-instructions/activation.md",
	"docs/production-operations-runbook.md",
	"DOCS/PRODUCTION-OPERATIONS-RUNBOOK.MD",
	"front-end/dist/escaped\\nname.html"
]) {
	test(`public bundle rejects ${member}`, () => {
		assert.throws(() => assertPublicBundleMembers(member), /local operator material or an unsafe path/);
	});
}
