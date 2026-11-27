import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { appConfig } from "../config/env.js";

const releaseIdentitySchema = z.object({
	commit: z.string().trim().min(7),
	tag: z.string().trim().min(1),
	builtAt: z.string().datetime()
});

export type ReleaseIdentity = z.infer<typeof releaseIdentitySchema>;

const serviceDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultReleasePath = path.resolve(serviceDirectory, "../release.json");

export function loadReleaseIdentity(
	releasePath = defaultReleasePath
): ReleaseIdentity {
	if (!existsSync(releasePath)) {
		if (appConfig.isProduction) {
			throw new Error(`Missing production release identity: ${releasePath}`);
		}
		return {
			commit: "development",
			tag: "development",
			builtAt: new Date(0).toISOString()
		};
	}

	let payload: unknown;
	try {
		payload = JSON.parse(readFileSync(releasePath, "utf8"));
	}
	catch {
		throw new Error(`Invalid release identity JSON: ${releasePath}`);
	}

	return releaseIdentitySchema.parse(payload);
}
