// src/models/plugins/password.ts
import type { Document, HydratedDocument, Schema } from "mongoose";
import {
	hashPassword,
	verifyPassword
} from "../../services/passwordHashing.js";

export function passwordPlugin<T extends Document & { password: string }>(schema: Schema<T>) {
	schema.pre("save", async function (this: HydratedDocument<T>) {
		if (!this.isModified("password")) return;

		this.password = await hashPassword(this.password);
	});

	schema.methods.comparePassword = function (pw: string) {
		if (!this.password) return Promise.resolve(false);
		return verifyPassword(this.password, pw);
	};

	schema.methods.toJSON = function () {
		const obj: any = this.toObject();
		delete obj.password;
		delete obj.authVersion;
		delete obj.emailVerificationTokenHash;
		delete obj.emailVerificationExpiresAt;
		delete obj.passwordResetTokenHash;
		delete obj.passwordResetExpiresAt;
		return obj;
	};
}
