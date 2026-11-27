#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { assertPublicBundleMembers } from "./public-bundle-members.mjs";

const projectRoot = resolve(import.meta.dirname, "..");
const rootPackage = JSON.parse(
	readFileSync(resolve(projectRoot, "package.json"), "utf8")
);
const expectedReleaseTag = `v${rootPackage.version}`;
const outputDir = resolve(
	process.env.TORCA_DEPLOY_BUNDLE_DIR || "deploy/artifacts"
);
const distDir = resolve(projectRoot, "front-end/dist");
const deploymentPath = resolve(distDir, "deployment.json");
const nginxExamplePath = resolve(
	projectRoot,
	"deploy/nginx-agroindustriatorca.conf.example"
);
const nginxStaticEdgeIncludePath = resolve(
	projectRoot,
	"deploy/nginx-torca-static-edge.locations.conf"
);

function fail(message) {
	console.error(message);
	process.exit(1);
}

function run(command, args) {
	const result = spawnSync(command, args, {
		cwd: projectRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"]
	});

	if (result.status !== 0) {
		if (result.stdout) process.stdout.write(result.stdout);
		if (result.stderr) process.stderr.write(result.stderr);
		fail(`${command} ${args.join(" ")} failed`);
	}

	return result.stdout;
}

function git(args) {
	return execFileSync("git", args, {
		cwd: projectRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"]
	}).trim();
}

function exactGitTag() {
	const result = spawnSync("git", ["describe", "--tags", "--exact-match"], {
		cwd: projectRoot,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "ignore"]
	});

	const exactTag = result.status === 0 ? result.stdout.trim() : "";
	return exactTag === expectedReleaseTag ? exactTag : expectedReleaseTag;
}

function readJson(path) {
	return JSON.parse(readFileSync(path, "utf8"));
}

function assertFreshDist(commit) {
	if (!existsSync(deploymentPath)) {
		fail("Missing front-end/dist/deployment.json. Run `npm run build` first.");
	}

	const deployment = readJson(deploymentPath);
	if (!deployment.commit?.startsWith(commit)) {
		fail(
			[
				`front-end/dist was built for ${deployment.commit || "unknown"}, not ${commit}.`,
				"Run `npm run build` before creating the deploy bundle."
			].join("\n")
		);
	}
	if (deployment.tag !== expectedReleaseTag) {
		fail(
			`front-end/dist release tag ${deployment.tag || "missing"} does not match ${expectedReleaseTag}.`
		);
	}
}

function assertTarAvailable() {
	const result = spawnSync("tar", ["--version"], {
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"]
	});

	if (result.error || result.status !== 0) {
		fail("The `tar` command is required to create a deploy bundle.");
	}
}

const commit = git(["rev-parse", "HEAD"]);
const shortCommit = git(["rev-parse", "--short", "HEAD"]);
const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
const tag = exactGitTag();
const createdAt = new Date().toISOString();
const bundleName = `torca-deploy-${shortCommit}.tar.gz`;
const manifestName = `torca-deploy-${shortCommit}.manifest.json`;
const bundlePath = resolve(outputDir, bundleName);
const manifestPath = resolve(outputDir, manifestName);

assertFreshDist(commit);
assertTarAvailable();
mkdirSync(outputDir, { recursive: true });
run(process.execPath, [resolve(projectRoot, "scripts/verify-production-artifacts.mjs")]);
run(process.execPath, [
	resolve(projectRoot, "scripts/deploy-preflight.mjs"),
	"--dist-dir",
	distDir,
	"--nginx-config",
	nginxExamplePath,
	"--skip-live"
]);
run(process.execPath, [
	resolve(projectRoot, "scripts/deploy-preflight.mjs"),
	"--dist-dir",
	distDir,
	"--nginx-config",
	nginxStaticEdgeIncludePath,
	"--skip-live"
]);

const manifest = {
	createdAt,
	commit,
	shortCommit,
	branch,
	tag,
	site: "https://agroindustriatorca.com",
	bundle: bundleName,
	contents: [
		"front-end/dist/",
		"deploy/nginx-agroindustriatorca.conf.example",
		"deploy/nginx-torca-static-edge.locations.conf",
		"HEALTHCHECKS.md",
		"STORE_SETUP_README.md",
		"ACCOUNT_AUTH_SETUP_README.md"
	],
	requiredPublicFiles: [
		"/deployment.json",
		"/404/index.html",
		"/robots.txt",
		"/sitemap.xml",
		"/.well-known/security.txt",
		"/security.txt"
	],
	requiredRouteFallback: "try_files $uri $uri/index.html $uri.html =404",
	requiredNotFoundFallback: "error_page 404 /404/index.html",
	verifyAfterDeploy:
		`npm run deploy:preflight -- --expect-commit ${commit} --nginx-config /path/to/deployed/nginx/site.conf`
};

writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

run("tar", [
	"-czf",
	bundlePath,
	"-C",
	projectRoot,
	"front-end/dist",
	"deploy/nginx-agroindustriatorca.conf.example",
	"deploy/nginx-torca-static-edge.locations.conf",
	"HEALTHCHECKS.md",
	"STORE_SETUP_README.md",
	"ACCOUNT_AUTH_SETUP_README.md",
	"-C",
	outputDir,
	manifestName
]);

const listing = run("tar", ["-tzf", bundlePath]);
assertPublicBundleMembers(listing);
for (const requiredEntry of [
	"front-end/dist/deployment.json",
	"front-end/dist/404/index.html",
	"front-end/dist/products/index.html",
	"front-end/dist/account/login/index.html",
	"front-end/dist/cart/index.html",
	"front-end/dist/admin/index.html",
	"front-end/dist/.well-known/security.txt",
	"deploy/nginx-agroindustriatorca.conf.example",
	"deploy/nginx-torca-static-edge.locations.conf",
	manifestName
]) {
	if (!listing.includes(requiredEntry)) {
		fail(`Deploy bundle is missing ${requiredEntry}`);
	}
}

console.log(`Deploy bundle created: ${bundlePath}`);
console.log(`Deploy manifest created: ${manifestPath}`);
console.log(`Commit: ${commit}`);
console.log(`Verify after deploy: ${manifest.verifyAfterDeploy}`);
