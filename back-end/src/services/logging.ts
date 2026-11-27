const mongoCredentialsPattern
	= /(mongodb(?:\+srv)?:\/\/)[^@\s]+@/giu;
const bearerTokenPattern
	= /(bearer\s+)[\w.~+/-]+=*/giu;

export function sanitizeErrorMessage(error: unknown): string {
	const message
		= error instanceof Error
			? error.message
			: typeof error === "string"
				? error
				: "Unknown operational error";

	return message
		.replace(mongoCredentialsPattern, "$1[credentials-redacted]@")
		.replace(bearerTokenPattern, "$1[token-redacted]");
}

export function logOperationalError(
	context: string,
	error: unknown
): void {
	console.error(`${context}: ${sanitizeErrorMessage(error)}`);
}
