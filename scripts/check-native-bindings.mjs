#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const lockfile = JSON.parse(
	readFileSync(resolve(projectRoot, "package-lock.json"), "utf8")
);
const packages = lockfile.packages || {};
const fixedBindings = [
	{
		path: "node_modules/@oxc-parser/binding-linux-arm64-gnu",
		libc: "glibc"
	},
	{
		path: "node_modules/@oxc-parser/binding-linux-arm64-musl",
		libc: "musl"
	},
	{
		path: "node_modules/@oxfmt/binding-linux-arm64-gnu",
		libc: "glibc"
	},
	{
		path: "node_modules/@oxfmt/binding-linux-arm64-musl",
		libc: "musl"
	},
	{
		path: "node_modules/lightningcss-linux-arm64-gnu",
		libc: "glibc"
	},
	{
		path: "node_modules/lightningcss-linux-arm64-musl",
		libc: "musl"
	}
];

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

assert(lockfile.lockfileVersion === 3, "package-lock.json must use lockfile v3");

const rolldownBindings = Object.entries(packages)
	.filter(([packagePath]) => /(?:^|\/)node_modules\/rolldown$/.test(packagePath))
	.flatMap(([packagePath, packageMetadata]) => {
		const dependencyRoot = packagePath.slice(0, -"rolldown".length);
		return [
			{
				path: `${dependencyRoot}@rolldown/binding-linux-arm64-gnu`,
				libc: "glibc",
				version: packageMetadata.version
			},
			{
				path: `${dependencyRoot}@rolldown/binding-linux-arm64-musl`,
				libc: "musl",
				version: packageMetadata.version
			}
		];
	});
assert(rolldownBindings.length > 0, "The lockfile must contain a resolved Rolldown package");

const rollupBindings = Object.entries(packages)
	.filter(([packagePath]) => /(?:^|\/)node_modules\/rollup$/.test(packagePath))
	.flatMap(([packagePath, packageMetadata]) => {
		const dependencyRoot = packagePath.slice(0, -"rollup".length);
		return [
			{
				path: `${dependencyRoot}@rollup/rollup-linux-arm64-gnu`,
				libc: "glibc",
				version: packageMetadata.version
			},
			{
				path: `${dependencyRoot}@rollup/rollup-linux-arm64-musl`,
				libc: "musl",
				version: packageMetadata.version
			}
		];
	});
assert(rollupBindings.length > 0, "The lockfile must contain a resolved Rollup package");

const requiredBindings = [
	...fixedBindings,
	...rolldownBindings,
	...rollupBindings
];
for (const required of requiredBindings) {
	const binding = packages[required.path];
	assert(binding, `Missing deploy-native lock entry: ${required.path}`);
	if (required.version) {
		assert(
			binding.version === required.version,
			`${required.path} must match Rolldown ${required.version}`
		);
	}
	assert(binding.optional === true, `${required.path} must remain optional`);
	assert(binding.cpu?.includes("arm64"), `${required.path} must target arm64`);
	assert(binding.os?.includes("linux"), `${required.path} must target Linux`);
	assert(
		binding.libc?.includes(required.libc),
		`${required.path} must target ${required.libc}`
	);
	assert(
		typeof binding.integrity === "string"
			&& binding.integrity.startsWith("sha512-"),
		`${required.path} must include registry integrity metadata`
	);
	assert(
		typeof binding.resolved === "string"
			&& binding.resolved.startsWith("https://registry.npmjs.org/"),
		`${required.path} must resolve from the npm registry over HTTPS`
	);
}

console.log(
	`Native binding lockfile check passed for ${requiredBindings.length} `
	+ "Linux ARM64 glibc/musl packages."
);
