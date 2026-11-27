#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import argon2 from "argon2";

const password
	= `torca-runtime-smoke-${Date.now()}-${randomBytes(16).toString("hex")}`;
const hash = await argon2.hash(password);
const validPasswordMatches = await argon2.verify(hash, password);
const invalidPasswordMatches = await argon2.verify(hash, `${password}-wrong`);

if (!hash.startsWith("$argon2")) {
	throw new Error("argon2 returned an unexpected password hash format.");
}

if (!validPasswordMatches || invalidPasswordMatches) {
	throw new Error("argon2 hash/verify runtime smoke failed.");
}

console.log("Runtime dependency smoke passed: argon2 hash/verify");
