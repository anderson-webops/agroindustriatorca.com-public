import type { ServerResponse } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";

const trailingSlashPattern = /\/$/;
const staticAssetExtensionPattern = /\.[a-z0-9]+$/i;
const immutableAssetPathPattern = /[/\\]assets[/\\]/;

function hasPathPrefix(requestPath: string, prefix: string): boolean {
	return requestPath === prefix || requestPath.startsWith(`${prefix}/`);
}

export function isStaticAssetRequestPath(requestPath: string): boolean {
	return staticAssetExtensionPattern.test(requestPath);
}

export function isReservedServerPath(requestPath: string): boolean {
	return (
		hasPathPrefix(requestPath, "/api")
		|| hasPathPrefix(requestPath, "/accounts")
		|| hasPathPrefix(requestPath, "/healthz")
		|| hasPathPrefix(requestPath, "/readyz")
		|| hasPathPrefix(requestPath, "/_dbinfo")
	);
}

export function resolveStaticHtmlRoute(
	staticDir: string,
	requestPath: string
): string | null {
	if (isStaticAssetRequestPath(requestPath)) return null;
	if (requestPath.split("/").includes("..")) return null;

	const normalizedPath = path.posix.normalize(`/${requestPath}`);
	const routePath
		= normalizedPath === "/"
			? "/index"
			: normalizedPath.replace(trailingSlashPattern, "");
	const candidatePaths = [
		path.join(staticDir, routePath.slice(1), "index.html"),
		path.join(staticDir, `${routePath.slice(1)}.html`)
	];

	for (const htmlPath of candidatePaths) {
		const relativePath = path.relative(staticDir, htmlPath);

		if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
			continue;
		}

		if (existsSync(htmlPath)) return htmlPath;
	}

	return null;
}

export function setStaticCacheHeaders(
	res: ServerResponse,
	filePath: string
): void {
	const normalizedPath = filePath.split(path.sep).join("/");
	const fileName = path.basename(filePath);

	if (immutableAssetPathPattern.test(filePath)) {
		res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
		return;
	}

	if (fileName === "deployment.json" || fileName === "index.html") {
		res.setHeader("Cache-Control", "no-store");
		return;
	}

	if (
		fileName === "robots.txt"
		|| fileName === "sitemap.xml"
		|| normalizedPath.endsWith("/security.txt")
	) {
		res.setHeader("Cache-Control", "public, max-age=3600");
	}
}

export function sanitizeNextPath(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
		return undefined;
	}
	if (trimmed.includes("\\")) return undefined;
	return trimmed;
}
