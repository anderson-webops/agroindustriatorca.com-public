#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import net from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import process from "node:process";
import { validateArtifactMongoUri } from "./artifact-fixtures.mjs";

const artifact = resolve(process.argv[2] || process.cwd());
const caseName = process.argv[3] || "complete";
const node = process.execPath;
const identity = JSON.parse(
	readFileSync(resolve(artifact, ".torca-release-prepared.json"), "utf8")
);
const sourceMongoUri = process.env.TORCA_ARTIFACT_MONGODB_URI || "";
const children = new Set();
const databases = new Set();
const proxies = new Set();

function delay(milliseconds) {
	return new Promise(resolvePromise =>
		setTimeout(resolvePromise, milliseconds)
	);
}

async function freePort() {
	const server = net.createServer();
	await new Promise((resolvePromise, rejectPromise) => {
		server.once("error", rejectPromise);
		server.listen(0, "127.0.0.1", resolvePromise);
	});
	const address = server.address();
	assert.equal(typeof address, "object");
	const port = address.port;
	await new Promise((resolvePromise, rejectPromise) => {
		server.close(error =>
			error ? rejectPromise(error) : resolvePromise()
		);
	});
	return port;
}

async function createMongoProxy(sourceUri) {
	const sockets = new Set();
	const server = net.createServer(client => {
		const upstream = net.connect({
			host: sourceUri.hostname.replace(/^\[|\]$/g, ""),
			port: Number(sourceUri.port || 27017)
		});
		sockets.add(client);
		sockets.add(upstream);
		const forget = socket => sockets.delete(socket);
		client.once("close", () => forget(client));
		upstream.once("close", () => forget(upstream));
		client.once("error", () => upstream.destroy());
		upstream.once("error", () => client.destroy());
		client.pipe(upstream);
		upstream.pipe(client);
	});
	await new Promise((resolvePromise, rejectPromise) => {
		server.once("error", rejectPromise);
		server.listen(0, "127.0.0.1", resolvePromise);
	});
	const address = server.address();
	assert.equal(typeof address, "object");
	const proxiedUri = new URL(sourceUri.toString());
	proxiedUri.hostname = "127.0.0.1";
	proxiedUri.port = String(address.port);

	return {
		uri: proxiedUri.toString(),
		async close() {
			for (const socket of sockets) socket.destroy();
			if (!server.listening) return;
			await new Promise((resolvePromise, rejectPromise) => {
				server.close(error =>
					error ? rejectPromise(error) : resolvePromise()
				);
			});
		},
		async reopen() {
			await new Promise((resolvePromise, rejectPromise) => {
				server.once("error", rejectPromise);
				server.listen(address.port, "127.0.0.1", resolvePromise);
			});
		}
	};
}

function syntheticEnvironment(mongoUri, port) {
	return {
		PATH: process.env.PATH || "/usr/bin:/bin",
		ACCOUNT_EMAIL_VERIFICATION_ENFORCED: "true",
		API_ALLOWED_ORIGINS: "https://artifact.agroindustriatorca.test",
		BACKEND_PUBLIC_URL: "https://artifact.agroindustriatorca.test",
		CROSS_SITE: "false",
		FRONTEND_PUBLIC_URL: "https://artifact.agroindustriatorca.test",
		HOST: "127.0.0.1",
		MONGODB_ALLOW_INSECURE_LOCALHOST: "false",
		MONGODB_MAX_CONNECTING: "1",
		MONGODB_MAX_POOL_SIZE: "2",
		MONGODB_SERVER_SELECTION_TIMEOUT_MS: "2000",
		MONGODB_SOCKET_TIMEOUT_MS: "2000",
		MONGODB_URI: mongoUri,
		MONGODB_WAIT_QUEUE_TIMEOUT_MS: "1000",
		NODE_ENV: "production",
		NODE_OPTIONS: "--max-old-space-size=160",
		ONLINE_ORDERING_ENABLED: "false",
		PORT: String(port),
		SEED_DEFAULT_PRODUCTS: "false",
		SERVE_FRONTEND: "true",
		SESSION_SECRETS:
			"torca-artifact-session-secret-at-least-thirty-two-characters",
		TRUST_PROXY_HOPS: "0",
		UV_THREADPOOL_SIZE: "2"
	};
}

function spawnRuntime(env) {
	const child = spawn(node, [resolve(artifact, "back-end/dist/server.js")], {
		cwd: artifact,
		env,
		stdio: ["ignore", "pipe", "pipe"]
	});
	child.stdout.setEncoding("utf8");
	child.stderr.setEncoding("utf8");
	child.output = "";
	const append = chunk => {
		child.output = `${child.output}${chunk}`.slice(-12000);
	};
	child.stdout.on("data", append);
	child.stderr.on("data", append);
	children.add(child);
	child.once("exit", () => children.delete(child));
	return child;
}

async function waitForExit(child, timeoutMs = 15000) {
	if (child.exitCode !== null) {
		return { code: child.exitCode, signal: child.signalCode };
	}
	return new Promise((resolvePromise, rejectPromise) => {
		const timeout = setTimeout(() => {
			rejectPromise(
				new Error(`Runtime did not exit: ${child.output.slice(-1000)}`)
			);
		}, timeoutMs);
		child.once("error", error => {
			clearTimeout(timeout);
			rejectPromise(error);
		});
		child.once("exit", (code, signal) => {
			clearTimeout(timeout);
			resolvePromise({ code, signal });
		});
	});
}

async function waitForResponse(url, expectedStatus = 200, timeoutMs = 15000) {
	const deadline = Date.now() + timeoutMs;
	let lastError;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(url, {
				redirect: "manual",
				signal: AbortSignal.timeout(1000)
			});
			if (response.status === expectedStatus) return response;
			lastError = new Error(`${url} returned ${response.status}`);
		} catch (error) {
			lastError = error;
		}
		await delay(100);
	}
	throw lastError || new Error(`Timed out waiting for ${url}`);
}

async function assertMinimalProbe(baseUrl, path, expectedStatus, expectedBody) {
	const response = await waitForResponse(`${baseUrl}${path}`, expectedStatus);
	assert.deepEqual(await response.json(), expectedBody);
	assert.equal(response.headers.get("cache-control"), "no-store");
	assert.equal(response.headers.get("set-cookie"), null);
	assert.equal(response.headers.get("location"), null);
	assert.equal(response.headers.get("www-authenticate"), null);
	const head = await fetch(`${baseUrl}${path}`, {
		method: "HEAD",
		redirect: "manual"
	});
	assert.equal(head.status, expectedStatus);
	assert.equal(await head.text(), "");
	assert.equal(head.headers.get("cache-control"), "no-store");
}

async function stopRuntime(child) {
	if (child.exitCode !== null) return;
	child.kill("SIGTERM");
	const result = await waitForExit(child, 30000);
	assert.equal(
		result.code,
		0,
		`Runtime did not shut down cleanly: ${child.output.slice(-1000)}`
	);
}

async function testCompleteArtifact() {
	const sourceUri = validateArtifactMongoUri(sourceMongoUri);
	const mongoose = createRequire(resolve(artifact, "package.json"))(
		"mongoose"
	);
	const database = mongoose.createConnection(sourceUri.toString(), {
		maxPoolSize: 2,
		maxConnecting: 1,
		serverSelectionTimeoutMS: 4000
	});
	databases.add(database);
	await database.asPromise();
	const information = await database.db.admin().command({ buildInfo: 1 });
	const compatibility = await database.db
		.admin()
		.command({ getParameter: 1, featureCompatibilityVersion: 1 });
	assert.equal(information.version, "9.0.4");
	assert.equal(compatibility.featureCompatibilityVersion.version, "8.0");
	const collection = database.collection(
		`artifact_acceptance_${process.pid}`
	);
	await collection.createIndex({ identity: 1 }, { unique: true });
	await collection.insertOne({ identity: "retained", value: 1 });
	await assert.rejects(
		collection.insertOne({ identity: "retained", value: 2 }),
		error => error.code === 11000
	);
	const session = await database.startSession();
	await session.withTransaction(() =>
		collection.updateOne(
			{ identity: "retained" },
			{ $inc: { value: 1 } },
			{ session }
		)
	);
	session.startTransaction();
	await collection.insertOne({ identity: "aborted", value: 2 }, { session });
	await session.abortTransaction();
	await session.endSession();
	assert.equal(await collection.countDocuments({ identity: "aborted" }), 0);
	const before = JSON.stringify(
		await collection.find({}).sort({ identity: 1 }).toArray()
	);
	const proxy = await createMongoProxy(sourceUri);
	proxies.add(proxy);
	const port = await freePort();
	const baseUrl = `http://127.0.0.1:${port}`;
	const child = spawnRuntime(syntheticEnvironment(proxy.uri, port));

	await assertMinimalProbe(baseUrl, "/healthz", 200, { ok: true });
	await assertMinimalProbe(baseUrl, "/readyz", 200, { ok: true });
	const deployment = await waitForResponse(`${baseUrl}/deployment.json`);
	const deployedIdentity = await deployment.json();
	assert.equal(deployedIdentity.commit, identity.commitSha);
	assert.equal(deployedIdentity.tag, identity.release);
	const root = await waitForResponse(`${baseUrl}/`);
	assert.match(root.headers.get("content-type") || "", /text\/html/);
	assert.ok((await root.text()).length > 100);

	await proxy.close();
	await assertMinimalProbe(baseUrl, "/readyz", 503, { ok: false });
	await assertMinimalProbe(baseUrl, "/healthz", 200, { ok: true });
	await proxy.reopen();
	await assertMinimalProbe(baseUrl, "/readyz", 200, { ok: true });
	await stopRuntime(child);
	const restarted = spawnRuntime(syntheticEnvironment(proxy.uri, port));
	await assertMinimalProbe(baseUrl, "/readyz", 200, { ok: true });
	assert.equal(
		JSON.stringify(
			await collection.find({}).sort({ identity: 1 }).toArray()
		),
		before
	);
	await stopRuntime(restarted);
	await collection.drop();
}

async function testMissingModuleFailure() {
	const port = await freePort();
	const child = spawnRuntime(
		syntheticEnvironment(
			"mongodb://127.0.0.1:9/torca_artifact_missing_module",
			port
		)
	);
	const result = await waitForExit(child, 5000);
	assert.notEqual(result.code, 0);
	assert.match(child.output, /ERR_MODULE_NOT_FOUND|Cannot find module/);
}

try {
	if (caseName === "complete") await testCompleteArtifact();
	else if (caseName === "missing-module") await testMissingModuleFailure();
	else throw new Error(`Unknown acceptance case: ${caseName}`);
	console.log(`Torca artifact acceptance passed: ${caseName}`);
} finally {
	for (const child of children) child.kill("SIGKILL");
	await Promise.allSettled(
		[...databases].map(database => database.close(true))
	);
	await Promise.allSettled([...proxies].map(proxy => proxy.close()));
}
