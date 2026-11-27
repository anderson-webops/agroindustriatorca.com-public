import type { Document, Model, Schema as MongooseSchema } from "mongoose";
import argon2 from "argon2";
import mongoose, { Schema } from "mongoose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { passwordPlugin } from "./password.js";

vi.mock("argon2", () => ({
	default: {
		hash: vi.fn(),
		verify: vi.fn()
	}
}));

interface PasswordDocument extends Document {
	password: string;
	comparePassword: (password: string) => Promise<boolean>;
}

type SchemaWithHooks = MongooseSchema<PasswordDocument> & {
	s: {
		hooks: {
			execPre: (
				name: string,
				context: unknown,
				args: unknown[]
			) => Promise<unknown[]>;
		};
	};
};

const modelName = "PasswordPluginTestUser";
const argon2Hash = vi.mocked(argon2.hash);
const argon2Verify = vi.mocked(argon2.verify);

function buildPasswordModel(): {
	Model: Model<PasswordDocument>;
	schema: MongooseSchema<PasswordDocument>;
} {
	const schema = new Schema<PasswordDocument>({
		password: { type: String, required: true }
	});
	passwordPlugin(schema);

	return {
		Model: mongoose.model<PasswordDocument>(modelName, schema),
		schema
	};
}

async function runSavePreHooks(
	schema: MongooseSchema<PasswordDocument>,
	document: PasswordDocument
): Promise<void> {
	await (schema as SchemaWithHooks).s.hooks.execPre("save", document, [{}]);
}

beforeEach(() => {
	argon2Hash.mockReset();
	argon2Verify.mockReset();
	mongoose.deleteModel(/PasswordPluginTestUser/);
});

afterEach(() => {
	vi.restoreAllMocks();
	mongoose.deleteModel(/PasswordPluginTestUser/);
});

describe("passwordPlugin", () => {
	it("hashes modified passwords before save", async () => {
		const { Model, schema } = buildPasswordModel();
		argon2Hash.mockResolvedValue("argon2id$hashed-password");

		const user = new Model({ password: "plain-password" });

		await runSavePreHooks(schema, user);

		expect(argon2Hash).toHaveBeenCalledOnce();
		expect(argon2Hash).toHaveBeenCalledWith("plain-password");
		expect(user.password).toBe("argon2id$hashed-password");
	});

	it("does not rehash unchanged passwords", async () => {
		const { Model, schema } = buildPasswordModel();
		const user = new Model({ password: "argon2id$existing-hash" });
		vi.spyOn(user, "isModified").mockReturnValue(false);

		await runSavePreHooks(schema, user);

		expect(argon2Hash).not.toHaveBeenCalled();
		expect(user.password).toBe("argon2id$existing-hash");
	});

	it("compares candidate passwords against the stored hash", async () => {
		const { Model } = buildPasswordModel();
		argon2Verify.mockResolvedValue(true);

		const user = new Model({ password: "argon2id$stored-hash" });

		await expect(user.comparePassword("candidate-password")).resolves.toBe(true);
		expect(argon2Verify).toHaveBeenCalledOnce();
		expect(argon2Verify).toHaveBeenCalledWith(
			"argon2id$stored-hash",
			"candidate-password"
		);
	});

	it("removes the password hash from JSON output", () => {
		const { Model } = buildPasswordModel();
		const user = new Model({ password: "argon2id$stored-hash" });

		const json = user.toJSON() as unknown as Record<string, unknown>;

		expect(json.password).toBeUndefined();
		expect(json._id).toBeDefined();
	});

	it("surfaces hashing failures instead of saving a plain password", async () => {
		const { Model, schema } = buildPasswordModel();
		argon2Hash.mockRejectedValue(new Error("argon2 unavailable"));

		const user = new Model({ password: "plain-password" });

		await expect(runSavePreHooks(schema, user)).rejects.toThrow(
			"argon2 unavailable"
		);
		expect(user.password).toBe("plain-password");
	});
});
