import { z } from "zod";
import { appConfig } from "../config/env.js";
import { fetchJson } from "./outboundHttp.js";

const turnstileSiteverifyUrl
	= "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const turnstileResponseSchema = z.object({
	"success": z.boolean(),
	"hostname": z.string().trim().optional(),
	"action": z.string().trim().optional(),
	"error-codes": z.array(z.string()).optional()
});

export type TurnstileResponse = z.infer<typeof turnstileResponseSchema>;

export function isTurnstileValidationAccepted(
	response: TurnstileResponse,
	expected: { action: string; hostname: string }
): boolean {
	return response.success
		&& response.action === expected.action
		&& response.hostname?.toLowerCase() === expected.hostname.toLowerCase();
}

export async function verifyTurnstileToken(
	token: string,
	remoteIp?: string
): Promise<boolean> {
	const { secretKey, expectedAction, expectedHostname } = appConfig.turnstile;
	if (!appConfig.turnstile.enabled || !secretKey) return false;

	const body = new URLSearchParams({
		secret: secretKey,
		response: token
	});
	if (remoteIp) body.set("remoteip", remoteIp);

	const response = await fetchJson(
		turnstileSiteverifyUrl,
		turnstileResponseSchema,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded"
			},
			body,
			maxBytes: 64 * 1024
		}
	);

	return isTurnstileValidationAccepted(response, {
		action: expectedAction,
		hostname: expectedHostname
	});
}
