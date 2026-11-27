import type { IAdmin } from "../entities/IAdmin.js";
import type { ICustomer } from "../entities/ICustomer.js";

declare module "express-session" {
	interface SessionData {
		adminID?: string;
		adminAuthVersion?: number;
		customerID?: string;
		customerAuthVersion?: number;
		customerVerificationPending?: boolean;
		csrfToken?: string;
		oauthState?: string;
		oauthProvider?: "google" | "facebook";
		oauthNext?: string;
	}
}

declare global {
	namespace Express {
		interface Request {
			currentAdmin?: Record<string, unknown>;
			currentAdminDocument?: IAdmin;
			currentCustomer?: Record<string, unknown>;
			currentCustomerDocument?: ICustomer;
		}
	}
}

export {};
