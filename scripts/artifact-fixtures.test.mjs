import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validateArtifactMongoUri } from "./artifact-fixtures.mjs";

const fixture
	= "mongodb://fixture-root:fixture-root-only@127.0.0.1:27017/torca_artifact_runtime?authSource=admin&replicaSet=fixture&directConnection=true";

for (const workflow of ["ci.yml", "runtime-release.yml"]) {
	test(`${workflow} supplies the guarded authenticated disposable database`, () => {
		const source = readFileSync(
			new URL(`../.github/workflows/${workflow}`, import.meta.url),
			"utf8"
		);
		const match = source.match(/TORCA_ARTIFACT_MONGODB_URI: (\S+)/);
		assert.ok(match);
		assert.equal(validateArtifactMongoUri(match[1]).port, "27018");
		assert.match(source, /bash scripts\/start-ci-mongodb\.sh/);
		assert.match(source, /docker container rm --force "\$TORCA_FIXTURE_CONTAINER"/);
	});
}

test("artifact database requires the authenticated disposable loopback replica set", () => {
	assert.equal(validateArtifactMongoUri(fixture).hostname, "127.0.0.1");
	assert.equal(
		validateArtifactMongoUri(fixture.replace("127.0.0.1", "[::1]"))
			.hostname,
		"[::1]"
	);
});

for (const [name, value] of [
	["missing URI", ""],
	["remote host", fixture.replace("127.0.0.1", "database.example.test")],
	[
		"production database",
		fixture.replace("torca_artifact_runtime", "production")
	],
	[
		"absent authentication",
		fixture.replace("fixture-root:fixture-root-only@", "")
	],
	[
		"unreviewed identity",
		fixture.replace("fixture-root-only", "different-password")
	],
	["SRV discovery", fixture.replace("mongodb:", "mongodb+srv:")],
	[
		"different auth database",
		fixture.replace("authSource=admin", "authSource=production")
	],
	[
		"different replica set",
		fixture.replace("replicaSet=fixture", "replicaSet=production")
	],
	[
		"topology discovery",
		fixture.replace("directConnection=true", "directConnection=false")
	],
	["extra query option", `${fixture}&tlsAllowInvalidCertificates=true`],
	["fragment", `${fixture}#unexpected`]
]) {
	test(`artifact database rejects ${name}`, () => {
		assert.throws(() => validateArtifactMongoUri(value));
	});
}
