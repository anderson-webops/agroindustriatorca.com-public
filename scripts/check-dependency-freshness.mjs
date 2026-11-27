#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";

const projectRoot = resolve(import.meta.dirname, "..");
const rootPackage = JSON.parse(readFileSync(resolve(projectRoot, "package.json"), "utf8"));
const documentedMajorHolds = [
	{
		currentMajor: 6,
		dependent: rootPackage.name,
		name: "typescript",
		reason: "typescript-eslint@8.x peers with TypeScript >=4.8.4 <6.1.0"
	}
];

function major(version) {
	const match = String(version || "").match(/^(\d+)\./);
	return match ? Number(match[1]) : NaN;
}

function formatEntry(entry) {
	return `${entry.name} (${entry.dependent || "root"}) current ${entry.current}, wanted ${entry.wanted}, latest ${entry.latest}`;
}

function flattenOutdated(outdated) {
	return Object.entries(outdated).flatMap(([name, value]) => {
		const entries = Array.isArray(value) ? value : [value];
		return entries.map(entry => ({
			...entry,
			name
		}));
	});
}

function findDocumentedHold(entry) {
	return documentedMajorHolds.find(
		hold => hold.name === entry.name && hold.dependent === entry.dependent
	);
}

const result = spawnSync(
	"npm",
	["outdated", "--workspaces", "--include-workspace-root", "--long", "--json"],
	{
		cwd: projectRoot,
		encoding: "utf8"
	}
);

if (result.error) throw result.error;
if (result.status !== 0 && result.status !== 1) {
	console.error(result.stderr.trim() || "npm outdated failed.");
	process.exit(result.status ?? 1);
}

const stdout = result.stdout.trim();
if (!stdout) {
	if (result.status === 0) {
		console.log("Dependency freshness check passed: no outdated packages.");
		process.exit(0);
	}
	console.error(result.stderr.trim() || "npm outdated failed without JSON output.");
	process.exit(result.status || 1);
}

let outdated;
try {
	outdated = JSON.parse(stdout);
	if (!outdated || Array.isArray(outdated) || typeof outdated !== "object" || outdated.error?.code) {
		throw new Error("Expected a complete dependency report.");
	}
}
catch (error) {
	console.error(`Unable to parse npm outdated JSON: ${error.message}`);
	console.error(stdout);
	process.exit(1);
}

const failures = [];
const allowed = [];

for (const entry of flattenOutdated(outdated)) {
	const currentMajor = major(entry.current);
	const wantedMajor = major(entry.wanted);
	const latestMajor = major(entry.latest);
	const hold = findDocumentedHold(entry);

	if (entry.current !== entry.wanted) {
		failures.push(
			`${formatEntry(entry)} has an update within the allowed range. Update the package and lockfile.`
		);
		continue;
	}

	const heldByLine = Boolean(
		hold?.currentLine
		&& String(entry.current).startsWith(`${hold.currentLine}.`)
		&& String(entry.wanted).startsWith(`${hold.currentLine}.`)
		&& !String(entry.latest).startsWith(`${hold.currentLine}.`)
	);
	const heldByMajor = Boolean(
		hold?.currentMajor !== undefined
		&& currentMajor === hold.currentMajor
		&& wantedMajor === hold.currentMajor
		&& latestMajor > hold.currentMajor
	);

	if (hold && (heldByLine || heldByMajor)) {
		allowed.push(`${formatEntry(entry)} held: ${hold.reason}`);
		continue;
	}

	failures.push(
		`${formatEntry(entry)} is not a documented major-version hold in docs/dependency-maintenance.md.`
	);
}

if (failures.length > 0) {
	console.error("Dependency freshness check failed:");
	for (const failure of failures) console.error(`- ${failure}`);
	process.exit(1);
}

console.log("Dependency freshness check passed with documented holds:");
for (const line of allowed) console.log(`- ${line}`);
