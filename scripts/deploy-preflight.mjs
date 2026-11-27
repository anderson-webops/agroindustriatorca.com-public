#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import {
	appShellRoutes,
	publicProductRoutes,
	publicStaticRoutes
} from "../front-end/sitemap-routes.mjs";

const projectRoot = resolve(import.meta.dirname, "..");
const rootPackage = JSON.parse(
	readFileSync(resolve(projectRoot, "package.json"), "utf8")
);
const expectedReleaseTag = `v${rootPackage.version}`;
const defaultDistDir = resolve(projectRoot, "front-end/dist");
const defaultBaseUrl = "https://agroindustriatorca.com";
const defaultTimeoutMs = 10000;
const staticEdgeDropIn = "deploy/nginx-torca-static-edge.locations.conf";
const nestedRouteTryFiles = "try_files $uri $uri/index.html $uri.html =404";
const notFoundErrorPage = "error_page 404 /404/index.html";
const requiredSecurityHeaderDirectives = [
	"add_header X-Content-Type-Options nosniff always",
	"add_header X-Frame-Options DENY always",
	"add_header Referrer-Policy strict-origin-when-cross-origin always",
	"add_header Strict-Transport-Security",
	"add_header Permissions-Policy",
	"add_header Content-Security-Policy"
];
const requiredCacheHeaderDirectives = [
	"add_header Cache-Control \"no-store\" always",
	"add_header Cache-Control \"public, max-age=3600\" always",
	"add_header Cache-Control \"public, max-age=31536000, immutable\" always"
];

function usage() {
	return [
		"Usage: npm run deploy:preflight -- [options]",
		"",
		"Checks the built storefront artifact and, unless skipped, the live origin.",
		"",
		"Options:",
		"  --base-url <url>          Public site origin, default https://agroindustriatorca.com",
		"  --expect-commit <sha>     Commit expected in deployment.json, default git HEAD",
		"  --dist-dir <path>         Built frontend directory, default front-end/dist",
		"  --nginx-config <path>     Optional deployed Nginx config to inspect",
		"  --timeout-ms <ms>         Per-request timeout for live smoke, default 10000",
		"  --skip-live              Only inspect local artifacts/config",
		"  --skip-api               Pass through to smoke:production",
		"  --check-root-health      Pass through to smoke:production",
		"  --help                   Show this help"
	].join("\n");
}

function parseArgs(argv) {
	const options = {
		baseUrl: process.env.TORCA_SMOKE_BASE_URL || defaultBaseUrl,
		distDir: defaultDistDir,
		expectCommit: process.env.TORCA_EXPECT_COMMIT || "",
		nginxConfig: "",
		timeoutMs: Number(process.env.TORCA_SMOKE_TIMEOUT_MS || defaultTimeoutMs),
		skipApi: false,
		skipLive: false,
		checkRootHealth: false
	};

	function readValue(index, flag) {
		const value = argv[index + 1];
		if (!value || value.startsWith("--")) {
			throw new Error(`Missing value for ${flag}\n\n${usage()}`);
		}
		return value;
	}

	for (let index = 0; index < argv.length; index += 1) {
		const arg = argv[index];
		if (arg === "--help") {
			console.log(usage());
			process.exit(0);
		}
		if (arg === "--base-url") {
			options.baseUrl = readValue(index, arg);
			index += 1;
			continue;
		}
		if (arg === "--expect-commit") {
			options.expectCommit = readValue(index, arg);
			index += 1;
			continue;
		}
		if (arg === "--dist-dir") {
			options.distDir = resolve(readValue(index, arg));
			index += 1;
			continue;
		}
		if (arg === "--nginx-config") {
			options.nginxConfig = resolve(readValue(index, arg));
			index += 1;
			continue;
		}
		if (arg === "--timeout-ms") {
			options.timeoutMs = Number(readValue(index, arg));
			index += 1;
			continue;
		}
		if (arg === "--skip-live") {
			options.skipLive = true;
			continue;
		}
		if (arg === "--skip-api") {
			options.skipApi = true;
			continue;
		}
		if (arg === "--check-root-health") {
			options.checkRootHealth = true;
			continue;
		}

		throw new Error(`Unknown argument: ${arg}\n\n${usage()}`);
	}

	if (!options.baseUrl) throw new Error("Missing --base-url value");
	if (!Number.isFinite(options.timeoutMs) || options.timeoutMs <= 0) {
		throw new Error("--timeout-ms must be a positive number");
	}

	if (!options.expectCommit) {
		options.expectCommit = execFileSync("git", ["rev-parse", "HEAD"], {
			cwd: projectRoot,
			encoding: "utf8"
		}).trim();
	}

	return options;
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

function routeHtmlPath(distDir, route) {
	if (route === "/") return resolve(distDir, "index.html");
	return resolve(distDir, route.slice(1), "index.html");
}

function readJson(path) {
	return JSON.parse(readFileSync(path, "utf8"));
}

function checkLocalSecretPermissions() {
	if (process.platform === "win32") return;

	const localEnvironmentPath = resolve(projectRoot, "back-end/.env");
	if (!existsSync(localEnvironmentPath)) return;

	const permissions = statSync(localEnvironmentPath).mode & 0o777;
	assert(
		(permissions & 0o077) === 0,
		"back-end/.env must not be readable or writable by group/other users; run `chmod 600 back-end/.env`"
	);
	console.log("ok local secret permissions: back-end/.env");
}

function checkDist(options) {
	const deploymentPath = resolve(options.distDir, "deployment.json");
	const requiredRootFiles = [
		"index.html",
		"deployment.json",
		"404/index.html",
		"robots.txt",
		"sitemap.xml",
		"security.txt",
		".well-known/security.txt"
	];

	for (const fileName of requiredRootFiles) {
		const filePath = resolve(options.distDir, fileName);
		assert(existsSync(filePath), `Missing built artifact: ${filePath}`);
	}

	const deployment = readJson(deploymentPath);
	assert(deployment.ok === true, "deployment.json must report ok=true");
	assert(
		typeof deployment.commit === "string" && deployment.commit.length >= 7,
		"deployment.json must include a commit id"
	);
	assert(
		deployment.commit.startsWith(options.expectCommit),
		`deployment.json commit ${deployment.commit} does not match ${options.expectCommit}`
	);
	assert(
		deployment.tag === expectedReleaseTag,
		`deployment.json tag ${deployment.tag || "missing"} does not match ${expectedReleaseTag}`
	);

	const requiredRoutes = [
		...publicStaticRoutes,
		...publicProductRoutes,
		...appShellRoutes
	];

	for (const route of requiredRoutes) {
		const htmlPath = routeHtmlPath(options.distDir, route);
		assert(existsSync(htmlPath), `Missing nested route HTML: ${htmlPath}`);
	}

	console.log(`ok dist artifacts: ${options.distDir}`);
}

function checkNginxConfig(options) {
	if (!options.nginxConfig) return;

	assert(
		existsSync(options.nginxConfig),
		`Missing Nginx config: ${options.nginxConfig}`
	);

	const config = readFileSync(options.nginxConfig, "utf8");
	assert(
		config.includes("location = /deployment.json"),
		"Nginx config must expose /deployment.json"
	);
	const releaseAlias = config.split("location = /release.json {")[1]?.split("}")[0];
	assert(
		releaseAlias?.includes("return 307 /deployment.json;")
			&& releaseAlias.includes('add_header Cache-Control "no-store" always;')
			&& requiredSecurityHeaderDirectives.every((directive) => releaseAlias.includes(directive)),
		"Nginx config must redirect /release.json without caching or dropping security headers"
	);
	assert(
		config.includes("location = /sitemap.xml"),
		"Nginx config must expose /sitemap.xml"
	);
	assert(
		config.includes("location = /robots.txt"),
		"Nginx config must expose /robots.txt"
	);
	assert(
		config.includes("location = /.well-known/security.txt"),
		"Nginx config must expose /.well-known/security.txt"
	);
	assert(
		config.includes("location = /security.txt"),
		"Nginx config must expose /security.txt"
	);
	assert(
		config.includes("location = /_dbinfo")
			&& config.includes("location = /accounts/me"),
		"Nginx config must block removed diagnostic endpoints"
	);
	assert(
		config.includes(nestedRouteTryFiles),
		`Nginx config must include nested route fallback: ${nestedRouteTryFiles}`
	);
	assert(
		config.includes(notFoundErrorPage),
		`Nginx config must preserve missing-route 404 status with: ${notFoundErrorPage}`
	);
	for (const directive of requiredSecurityHeaderDirectives) {
		assert(
			config.includes(directive),
			`Nginx config must include security header directive: ${directive}`
		);
	}
	for (const directive of requiredCacheHeaderDirectives) {
		assert(
			config.includes(directive),
			`Nginx config must include cache header directive: ${directive}`
		);
	}
	assert(
		!config.includes("try_files $uri $uri/ =404"),
		"Nginx config still contains the flat directory-index failure mode"
	);
	assert(
		!config.includes("try_files $uri $uri/index.html $uri.html /index.html"),
		"Nginx config must not return 200 for unknown clean URLs"
	);

	console.log(`ok nginx config: ${options.nginxConfig}`);
}

function runLiveSmoke(options) {
	if (options.skipLive) {
		console.log("skipped live smoke");
		return;
	}

	const smokeArgs = [
		resolve(projectRoot, "scripts/production-smoke.mjs"),
		"--base-url",
		options.baseUrl,
		"--expect-commit",
		options.expectCommit,
		"--timeout-ms",
		String(options.timeoutMs)
	];

	if (options.skipApi) smokeArgs.push("--skip-api");
	if (options.checkRootHealth) smokeArgs.push("--check-root-health");

	const result = spawnSync(process.execPath, smokeArgs, {
		cwd: projectRoot,
		stdio: "inherit"
	});

	if (result.status !== 0) {
		throw new Error(
			[
				"Live smoke failed. Do not mark deployment complete.",
				`If /deployment.json already reports ${options.expectCommit}, include ${staticEdgeDropIn} inside the HTTPS server block after root/index and before any broader location /.`,
				"Verify the deployed edge serves the current front-end/dist and uses:",
				`  ${nestedRouteTryFiles}`,
				`  ${notFoundErrorPage}`,
				"Then run nginx -t, reload Nginx, and rerun this preflight."
			].join("\n")
		);
	}
}

try {
	const options = parseArgs(process.argv.slice(2));
	checkLocalSecretPermissions();
	checkDist(options);
	checkNginxConfig(options);
	runLiveSmoke(options);
	console.log("Deploy preflight passed.");
}
catch (error) {
	console.error(error.message);
	process.exit(1);
}
