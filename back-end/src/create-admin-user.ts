import { argv, exit } from "node:process";
import mongoose from "mongoose";
import * as readlineSync from "readline-sync";
import { z } from "zod";
import { appConfig, assertSafeMongoUri } from "./config/env.js";
import {
	createAdmin,
	resetAdminPassword,
	setAdminActive
} from "./services/adminManagement.js";
import { logOperationalError } from "./services/logging.js";
import { readMongoSecret } from "./vaultClient.js";
import "dotenv/config";

const actionSchema = z.enum(["create", "reset-password", "disable", "enable"]);
const emailSchema = z.string().trim().email().max(160);
const nameSchema = z.string().trim().min(2).max(120);
const passwordSchema = z.string().min(12).max(160);

function usage(): string {
	return [
		"Usage: npm run -w back-end admin:manage -- <action>",
		"",
		"Actions:",
		"  create          Create an active admin",
		"  reset-password  Reset an admin password and revoke existing sessions",
		"  disable         Disable an admin and revoke existing sessions",
		"  enable          Re-enable a disabled admin and revoke existing sessions"
	].join("\n");
}

function promptEmail(): string {
	return emailSchema.parse(readlineSync.question("Email: ")).toLowerCase();
}

function promptPassword(): string {
	const password = readlineSync.question("Password: ", { hideEchoBack: true });
	const confirmation = readlineSync.question("Confirm password: ", {
		hideEchoBack: true
	});
	if (password !== confirmation) {
		throw new Error("Password confirmation does not match");
	}
	return passwordSchema.parse(password);
}

async function resolveMongoUri(): Promise<string> {
	const mongoUri = appConfig.vault.enabled
		? (await readMongoSecret()).uri
		: appConfig.mongoUri;
	if (!mongoUri) {
		throw new Error("No MongoDB URI available");
	}
	assertSafeMongoUri(mongoUri);
	return mongoUri;
}

async function run(): Promise<void> {
	const actionResult = actionSchema.safeParse(argv[2]);
	if (!actionResult.success) {
		throw new Error(usage());
	}
	const action = actionResult.data;

	let name: string | undefined;
	if (action === "create") {
		name = nameSchema.parse(readlineSync.question("Name: "));
	}
	const email = promptEmail();
	const password
		= action === "create" || action === "reset-password"
			? promptPassword()
			: undefined;

	await mongoose.connect(await resolveMongoUri(), {
		serverSelectionTimeoutMS: 10000
	});

	if (action === "create") {
		await createAdmin({
			name: name!,
			email,
			password: password!
		});
		return;
	}

	if (action === "disable") {
		await setAdminActive(email, false);
	}
	else if (action === "enable") {
		await setAdminActive(email, true);
	}
	else if (action === "reset-password" && password) {
		await resetAdminPassword(email, password);
	}
}

run()
	.then(async () => {
		await mongoose.disconnect();
		exit(0);
	})
	.catch(async (error) => {
		logOperationalError("Admin operation failed", error);
		if (mongoose.connection.readyState !== 0) {
			await mongoose.disconnect();
		}
		exit(1);
	});
