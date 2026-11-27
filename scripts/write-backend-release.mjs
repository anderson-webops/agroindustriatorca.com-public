#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const projectRoot = resolve(import.meta.dirname, "..");
const outputPath = resolve(projectRoot, "back-end/dist/release.json");
const rootPackage = JSON.parse(
	readFileSync(resolve(projectRoot, "package.json"), "utf8")
);
const releaseTag = `v${rootPackage.version}`;

function readGit(args) {
	try {
		return execFileSync("git", args, {
			cwd: projectRoot,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"]
		}).trim();
	} catch {
		return "";
	}
}

const commit
	= process.env.SOURCE_COMMIT?.trim()
		|| process.env.GITHUB_SHA?.trim()
		|| readGit(["rev-parse", "HEAD"]);
if (!commit || commit.length < 7) {
	throw new Error(
		"Unable to determine backend source commit; pass SOURCE_COMMIT to the build"
	);
}

const tag
	= process.env.SOURCE_TAG?.trim()
		|| readGit(["describe", "--tags", "--exact-match"])
		|| releaseTag;
if (tag !== releaseTag) {
	throw new Error(`Release tag ${tag} does not match package version ${releaseTag}`);
}
const builtAt = process.env.SOURCE_BUILT_AT?.trim() || new Date().toISOString();
if (Number.isNaN(Date.parse(builtAt))) {
	throw new Error("SOURCE_BUILT_AT must be an ISO timestamp");
}

mkdirSync(resolve(projectRoot, "back-end/dist"), { recursive: true });
writeFileSync(
	outputPath,
	`${JSON.stringify({ commit, tag, builtAt }, null, 2)}\n`
);
console.log(`Wrote backend release identity: ${outputPath}`);
