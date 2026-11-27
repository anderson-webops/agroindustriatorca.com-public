import type { ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	isReservedServerPath,
	isStaticAssetRequestPath,
	resolveStaticHtmlRoute,
	sanitizeNextPath,
	setStaticCacheHeaders
} from "./http.js";

let staticDir: string;

function writeStaticFile(relativePath: string): string {
	const filePath = path.join(staticDir, relativePath);
	mkdirSync(path.dirname(filePath), { recursive: true });
	writeFileSync(filePath, "<!doctype html>");
	return filePath;
}

function createHeaderRecorder() {
	const headers = new Map<string, string>();
	const response = {
		setHeader(name: string, value: string) {
			headers.set(name, value);
		}
	} as unknown as ServerResponse;

	return { headers, response };
}

beforeEach(() => {
	staticDir = mkdtempSync(path.join(tmpdir(), "torca-static-test-"));
});

afterEach(() => {
	rmSync(staticDir, { recursive: true, force: true });
});

describe("http helper utilities", () => {
	it("resolves statically rendered nested and flat HTML routes", () => {
		const indexPath = writeStaticFile("index.html");
		const aboutPath = writeStaticFile("about/index.html");
		const legacyPath = writeStaticFile("legacy.html");

		expect(resolveStaticHtmlRoute(staticDir, "/")).toBe(indexPath);
		expect(resolveStaticHtmlRoute(staticDir, "/about")).toBe(aboutPath);
		expect(resolveStaticHtmlRoute(staticDir, "/about/")).toBe(aboutPath);
		expect(resolveStaticHtmlRoute(staticDir, "/legacy")).toBe(legacyPath);
	});

	it("does not resolve asset-like or traversal paths as HTML routes", () => {
		writeStaticFile("assets/app.js");
		writeStaticFile("safe/index.html");

		expect(resolveStaticHtmlRoute(staticDir, "/assets/app.js")).toBeNull();
		expect(resolveStaticHtmlRoute(staticDir, "/../safe")).toBeNull();
		expect(resolveStaticHtmlRoute(staticDir, "/missing")).toBeNull();
	});

	it("sets production cache headers by artifact type", () => {
		const assetHeaders = createHeaderRecorder();
		setStaticCacheHeaders(
			assetHeaders.response,
			path.join(staticDir, "assets/app.123.js")
		);
		expect(assetHeaders.headers.get("Cache-Control")).toBe(
			"public, max-age=31536000, immutable"
		);

		const htmlHeaders = createHeaderRecorder();
		setStaticCacheHeaders(htmlHeaders.response, path.join(staticDir, "index.html"));
		expect(htmlHeaders.headers.get("Cache-Control")).toBe("no-store");

		const deploymentHeaders = createHeaderRecorder();
		setStaticCacheHeaders(
			deploymentHeaders.response,
			path.join(staticDir, "deployment.json")
		);
		expect(deploymentHeaders.headers.get("Cache-Control")).toBe("no-store");

		const discoveryHeaders = createHeaderRecorder();
		setStaticCacheHeaders(
			discoveryHeaders.response,
			path.join(staticDir, ".well-known/security.txt")
		);
		expect(discoveryHeaders.headers.get("Cache-Control")).toBe(
			"public, max-age=3600"
		);
	});

	it("matches only real reserved API and diagnostic path prefixes", () => {
		expect(isReservedServerPath("/api/products")).toBe(true);
		expect(isReservedServerPath("/accounts/me")).toBe(true);
		expect(isReservedServerPath("/healthz")).toBe(true);
		expect(isReservedServerPath("/readyz")).toBe(true);
		expect(isReservedServerPath("/_dbinfo")).toBe(true);

		expect(isReservedServerPath("/apiary")).toBe(false);
		expect(isReservedServerPath("/account")).toBe(false);
		expect(isReservedServerPath("/healthz-report")).toBe(false);
	});

	it("detects static asset request paths", () => {
		expect(isStaticAssetRequestPath("/assets/app.123.js")).toBe(true);
		expect(isStaticAssetRequestPath("/favicon.ico")).toBe(true);
		expect(isStaticAssetRequestPath("/products/barra-70")).toBe(false);
		expect(isStaticAssetRequestPath("/about/")).toBe(false);
	});

	it("keeps OAuth redirect next paths site-local", () => {
		expect(sanitizeNextPath("/account")).toBe("/account");
		expect(sanitizeNextPath(" /products?collection=bars ")).toBe(
			"/products?collection=bars"
		);

		expect(sanitizeNextPath("https://evil.example/account")).toBeUndefined();
		expect(sanitizeNextPath("//evil.example/account")).toBeUndefined();
		expect(sanitizeNextPath("\\\\evil.example\\account")).toBeUndefined();
		expect(sanitizeNextPath(undefined)).toBeUndefined();
	});
});
