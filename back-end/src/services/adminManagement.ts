import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { Admin } from "../models/schemas/Admin.js";
import { AdminAuditEvent } from "../models/schemas/AdminAuditEvent.js";

const managementLockId = "admin-management";
const managementLockLeaseMs = 2 * 60 * 1000;

interface CreateAdminInput {
	name: string;
	email: string;
	password: string;
}

interface OperatorLock {
	_id: string;
	owner: string;
	expiresAt: Date;
}

function isMongoDuplicateKeyError(error: unknown): boolean {
	return Boolean(
		error
		&& typeof error === "object"
		&& "code" in error
		&& (error as { code?: unknown }).code === 11000
	);
}

async function withAdminManagementLock<T>(
	operation: () => Promise<T>
): Promise<T> {
	const owner = randomUUID();
	const now = new Date();
	const expiresAt = new Date(now.getTime() + managementLockLeaseMs);
	const locks = mongoose.connection.collection<OperatorLock>("operator_locks");
	let acquired = false;

	try {
		const lock = await locks.findOneAndUpdate(
			{
				_id: managementLockId,
				$or: [
					{ expiresAt: { $lte: now } },
					{ owner }
				]
			},
			{
				$set: {
					expiresAt,
					owner
				}
			},
			{
				returnDocument: "after",
				upsert: true
			}
		);
		if (!lock || lock.owner !== owner) {
			throw new Error("Another admin-management operation is in progress");
		}
		acquired = true;
		return await operation();
	}
	catch (error) {
		if (isMongoDuplicateKeyError(error)) {
			throw new Error("Another admin-management operation is in progress");
		}
		throw error;
	}
	finally {
		if (acquired) {
			await locks.deleteOne({
				_id: managementLockId,
				owner
			});
		}
	}
}

async function recordAction(action: string, targetId: string): Promise<void> {
	await AdminAuditEvent.create({
		action: `operator.${action}`,
		targetType: "admin",
		targetId,
		metadata: { channel: "local-cli" }
	});
}

export async function createAdmin(input: CreateAdminInput) {
	return withAdminManagementLock(async () => {
		const email = input.email.trim().toLowerCase();
		const existingAdmin = await Admin.findOne({ email });
		if (existingAdmin) {
			throw new Error("An admin already exists for that email");
		}

		const admin = await Admin.create({
			name: input.name.trim(),
			email,
			password: input.password,
			role: "admin",
			active: true,
			authVersion: 0
		});
		await recordAction("create", admin._id.toString());
		return admin;
	});
}

export async function resetAdminPassword(
	emailInput: string,
	password: string
) {
	return withAdminManagementLock(async () => {
		const email = emailInput.trim().toLowerCase();
		const admin = await Admin.findOne({ email });
		if (!admin) {
			throw new Error("Admin not found");
		}

		admin.password = password;
		admin.authVersion = (admin.authVersion || 0) + 1;
		await admin.save();
		await recordAction("reset-password", admin._id.toString());
		return admin;
	});
}

export async function setAdminActive(
	emailInput: string,
	active: boolean
) {
	return withAdminManagementLock(async () => {
		const email = emailInput.trim().toLowerCase();
		const admin = await Admin.findOne({ email });
		if (!admin) {
			throw new Error("Admin not found");
		}

		if (
			!active
			&& admin.active
			&& await Admin.countDocuments({ active: true }) <= 1
		) {
			throw new Error("Refusing to disable the final active admin");
		}

		admin.active = active;
		admin.authVersion = (admin.authVersion || 0) + 1;
		await admin.save();
		await recordAction(active ? "enable" : "disable", admin._id.toString());
		return admin;
	});
}
