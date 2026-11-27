import type { IBaseUser } from "../abstractions/BaseUser.js";

export interface ICustomerSocialAccount {
	provider: string;
	providerUserId: string;
	email?: string;
	connectedAt?: Date;
}

export interface ICustomer extends IBaseUser {
	role: "customer";
	phone?: string;
	city?: string;
	country: string;
	province?: string;
	postalCode?: string;
	address?: string;
	preferredLocale: string;
	emailVerifiedAt?: Date;
	emailVerificationTokenHash?: string;
	emailVerificationExpiresAt?: Date;
	emailVerificationSentAt?: Date;
	passwordResetTokenHash?: string;
	passwordResetExpiresAt?: Date;
	passwordResetSentAt?: Date;
	socialAccounts?: ICustomerSocialAccount[];
	lastLoginAt?: Date;
}
