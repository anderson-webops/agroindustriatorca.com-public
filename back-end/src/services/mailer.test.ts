import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appConfig } from "../config/env.js";
import {
	sendAccountVerificationEmail,
	sendContactAutoReply,
	sendContactNotification,
	sendOrderNotification,
	sendPasswordResetEmail
} from "./mailer.js";

const mailerMocks = vi.hoisted(() => {
	const transport = {
		sendMail: vi.fn()
	};
	return {
		createTransport: vi.fn(() => transport),
		transport
	};
});

vi.mock("nodemailer", () => ({
	default: {
		createTransport: mailerMocks.createTransport
	}
}));

const originalSmtp = { ...appConfig.smtp };
const originalAutoReplyEnabled = appConfig.contactAutoReplyEnabled;

function resetSmtpConfig() {
	appConfig.smtp.host = originalSmtp.host;
	appConfig.smtp.port = originalSmtp.port;
	appConfig.smtp.secure = originalSmtp.secure;
	appConfig.smtp.user = originalSmtp.user;
	appConfig.smtp.pass = originalSmtp.pass;
	appConfig.smtp.from = originalSmtp.from;
	appConfig.smtp.notificationEmail = originalSmtp.notificationEmail;
	appConfig.contactAutoReplyEnabled = originalAutoReplyEnabled;
}

function configureSmtp(overrides: Partial<typeof appConfig.smtp> = {}): void {
	appConfig.smtp.host = "smtp.torca.test";
	appConfig.smtp.port = 587;
	appConfig.smtp.secure = false;
	appConfig.smtp.user = "smtp-user";
	appConfig.smtp.pass = "smtp-pass";
	appConfig.smtp.from = "Torca <noreply@torca.test>";
	appConfig.smtp.notificationEmail = "ops@torca.test";

	Object.assign(appConfig.smtp, overrides);
}

beforeEach(() => {
	mailerMocks.createTransport.mockClear();
	mailerMocks.transport.sendMail.mockReset().mockResolvedValue({ messageId: "ok" });
	resetSmtpConfig();
});

afterEach(() => {
	resetSmtpConfig();
});

describe("mailer", () => {
	it("returns false without creating a transport when SMTP is incomplete", async () => {
		configureSmtp({ host: undefined });

		const sent = await sendContactNotification({
			reference: "TORCONTACT-1",
			name: "Cliente Torca",
			email: "cliente@example.com",
			subject: "Wholesale",
			message: "Please send details."
		});

		expect(sent).toBe(false);
		expect(mailerMocks.createTransport).not.toHaveBeenCalled();
		expect(mailerMocks.transport.sendMail).not.toHaveBeenCalled();
	});

	it("sends contact notifications to the operator inbox with customer reply-to", async () => {
		configureSmtp();

		const sent = await sendContactNotification({
			reference: "TORCONTACT-2",
			name: "Cliente Torca",
			email: "cliente@example.com",
			subject: "Wholesale",
			message: "Please send details."
		});

		expect(sent).toBe(true);
		expect(mailerMocks.createTransport).toHaveBeenCalledWith({
			auth: {
				pass: "smtp-pass",
				user: "smtp-user"
			},
			connectionTimeout: appConfig.outboundHttp.timeoutMs,
			greetingTimeout: appConfig.outboundHttp.timeoutMs,
			host: "smtp.torca.test",
			port: 587,
			secure: false,
			socketTimeout: Math.min(
				appConfig.outboundHttp.timeoutMs * 2,
				60_000
			)
		});
		expect(mailerMocks.transport.sendMail).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "Torca <noreply@torca.test>",
				replyTo: "cliente@example.com",
				subject: "[Torca] New contact message TORCONTACT-2",
				to: "ops@torca.test"
			})
		);
		expect(mailerMocks.transport.sendMail.mock.calls[0]?.[0].text).toContain("Please send details.");
	});

	it("does not send contact autoreplies until enabled", async () => {
		configureSmtp();
		appConfig.contactAutoReplyEnabled = false;

		const sent = await sendContactAutoReply({
			reference: "TORCONTACT-3",
			name: "Cliente Torca",
			email: "cliente@example.com"
		});

		expect(sent).toBe(false);
		expect(mailerMocks.transport.sendMail).not.toHaveBeenCalled();
	});

	it("sends contact autoreplies directly to the customer when enabled", async () => {
		configureSmtp();
		appConfig.contactAutoReplyEnabled = true;

		const sent = await sendContactAutoReply({
			reference: "TORCONTACT-4",
			name: "Cliente Torca",
			email: "cliente@example.com"
		});

		expect(sent).toBe(true);
		expect(mailerMocks.transport.sendMail).toHaveBeenCalledWith(
			expect.objectContaining({
				subject: "We received your Torca message (TORCONTACT-4)",
				to: "cliente@example.com"
			})
		);
	});

	it("includes order line items, fulfillment, and notes in order notifications", async () => {
		configureSmtp();

		const sent = await sendOrderNotification({
			reference: "TORORDER-1",
			customer: {
				name: "Cliente Torca",
				email: "cliente@example.com",
				phone: "+593995564101",
				city: "Quevedo",
				address: "Ruta del cacao",
				deliveryMethod: "delivery"
			},
			items: [
				{
					name: "Barra 70%",
					quantity: 2,
					unitPrice: 5.5,
					lineTotal: 11
				}
			],
			subtotal: 11,
			note: "Gift wrap"
		});

		const message = mailerMocks.transport.sendMail.mock.calls[0]?.[0];

		expect(sent).toBe(true);
		expect(message).toEqual(
			expect.objectContaining({
				replyTo: "cliente@example.com",
				subject: "[Torca] New order request TORORDER-1",
				to: "ops@torca.test"
			})
		);
		expect(message.text).toContain("Fulfillment: delivery");
		expect(message.text).toContain("- Barra 70%: 2 x $5.50 = $11.00");
		expect(message.text).toContain("Note: Gift wrap");
	});

	it("sends account verification and password reset emails directly to customers", async () => {
		configureSmtp();

		await sendAccountVerificationEmail({
			name: "Cliente Torca",
			email: "cliente@example.com",
			verificationUrl: "https://agroindustriatorca.com/account/verify-email?token=abc"
		});
		await sendPasswordResetEmail({
			name: "Cliente Torca",
			email: "cliente@example.com",
			resetUrl: "https://agroindustriatorca.com/account/reset-password?token=def"
		});

		expect(mailerMocks.transport.sendMail).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				subject: "Verify your Torca account email",
				to: "cliente@example.com"
			})
		);
		expect(mailerMocks.transport.sendMail.mock.calls[0]?.[0].text).toContain("/account/verify-email?token=abc");
		expect(mailerMocks.transport.sendMail).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				subject: "Reset your Torca account password",
				to: "cliente@example.com"
			})
		);
		expect(mailerMocks.transport.sendMail.mock.calls[1]?.[0].text).toContain("/account/reset-password?token=def");
	});
});
