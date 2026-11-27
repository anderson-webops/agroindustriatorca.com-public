import assert from "node:assert/strict";

export function validateArtifactMongoUri(value) {
	assert.ok(value, "A dedicated authenticated artifact database is required");
	const uri = new URL(value);
	assert.equal(uri.protocol, "mongodb:");
	assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(uri.hostname));
	assert.match(uri.pathname, /^\/torca_artifact_[a-zA-Z0-9_-]+$/);
	assert.equal(uri.username, "fixture-root");
	assert.equal(uri.password, "fixture-root-only");
	assert.equal(uri.searchParams.get("authSource"), "admin");
	assert.equal(uri.searchParams.get("replicaSet"), "fixture");
	assert.equal(uri.searchParams.get("directConnection"), "true");
	assert.deepEqual([...uri.searchParams.keys()].sort(), [
		"authSource",
		"directConnection",
		"replicaSet"
	]);
	assert.equal(uri.hash, "");
	return uri;
}
