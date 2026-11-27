import { z } from "zod";
import { appConfig } from "./config/env.js";
import { fetchJson } from "./services/outboundHttp.js";

const vaultLoginSchema = z.object({
	auth: z.object({
		client_token: z.string().min(1)
	})
});

const mongoSecretSchema = z.object({
	data: z.object({
		data: z.object({
			uri: z.string().min(1)
		})
	})
});

async function vaultLogin(): Promise<string> {
	if (
		!appConfig.vault.enabled
		|| !appConfig.vault.roleId
		|| !appConfig.vault.secretId
	) {
		throw new Error("Vault is not configured");
	}

	const payload = await fetchJson(
		`${appConfig.vault.addr}/v1/auth/approle/login`,
		vaultLoginSchema,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				role_id: appConfig.vault.roleId,
				secret_id: appConfig.vault.secretId
			})
		}
	);
	return payload.auth.client_token;
}

export async function readMongoSecret(): Promise<{ uri: string }> {
	const token = await vaultLogin();
	const payload = await fetchJson(
		`${appConfig.vault.addr}/v1/secret/data/torca/mongodb`,
		mongoSecretSchema,
		{
			headers: { "X-Vault-Token": token }
		}
	);
	return payload.data.data;
}
