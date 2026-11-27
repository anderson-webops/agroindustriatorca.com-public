import type { z } from "zod";
import { appConfig } from "../config/env.js";

interface FetchJsonOptions {
	headers?: HeadersInit;
	method?: "GET" | "POST";
	body?: BodyInit;
	timeoutMs?: number;
	maxBytes?: number;
}

function contentLength(response: Response): number | undefined {
	const header = response.headers.get("content-length");
	if (!header) return undefined;
	const parsed = Number(header);
	return Number.isFinite(parsed) ? parsed : undefined;
}

async function readBoundedBody(
	response: Response,
	maxBytes: number
): Promise<Uint8Array> {
	if (!response.body) return new Uint8Array();

	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let totalBytes = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			totalBytes += value.byteLength;
			if (totalBytes > maxBytes) {
				await reader.cancel().catch(() => undefined);
				throw new Error("Upstream response exceeded the configured size limit");
			}
			chunks.push(value);
		}
	}
	finally {
		reader.releaseLock();
	}

	const bytes = new Uint8Array(totalBytes);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return bytes;
}

export async function fetchJson<T>(
	url: string,
	schema: z.ZodType<T>,
	options: FetchJsonOptions = {}
): Promise<T> {
	const timeoutMs = options.timeoutMs ?? appConfig.outboundHttp.timeoutMs;
	const maxBytes = options.maxBytes ?? appConfig.outboundHttp.maxBytes;
	const response = await fetch(url, {
		body: options.body,
		headers: options.headers,
		method: options.method || "GET",
		redirect: "error",
		signal: AbortSignal.timeout(timeoutMs)
	});

	if (!response.ok) {
		throw new Error(`Upstream request failed with status ${response.status}`);
	}

	const declaredLength = contentLength(response);
	if (declaredLength !== undefined && declaredLength > maxBytes) {
		await response.body?.cancel().catch(() => undefined);
		throw new Error("Upstream response exceeded the configured size limit");
	}

	const bytes = await readBoundedBody(response, maxBytes);

	let payload: unknown;
	try {
		payload = JSON.parse(new TextDecoder().decode(bytes));
	}
	catch {
		throw new Error("Upstream response was not valid JSON");
	}

	return schema.parse(payload);
}
