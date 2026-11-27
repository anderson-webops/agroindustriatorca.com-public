import argon2 from "argon2";

type PasswordOperation<T> = () => Promise<T>;

interface QueuedOperation<T> {
	operation: PasswordOperation<T>;
	reject: (error: unknown) => void;
	resolve: (value: T) => void;
}

export class PasswordWorkCapacityError extends Error {
	constructor() {
		super("Password verification capacity is temporarily unavailable");
		this.name = "PasswordWorkCapacityError";
	}
}

export class PasswordWorkGate {
	private active = 0;
	private readonly queue: Array<QueuedOperation<unknown>> = [];

	constructor(
		private readonly maximumConcurrent = 2,
		private readonly maximumQueued = 8
	) {
		if (
			!Number.isSafeInteger(maximumConcurrent)
			|| maximumConcurrent < 1
			|| !Number.isSafeInteger(maximumQueued)
			|| maximumQueued < 0
		) {
			throw new RangeError("Password work limits must be safe non-negative integers");
		}
	}

	private start<T>(queued: QueuedOperation<T>): void {
		this.active += 1;
		void queued.operation()
			.then(queued.resolve, queued.reject)
			.finally(() => {
				this.active -= 1;
				const next = this.queue.shift();
				if (next) this.start(next);
			});
	}

	run<T>(operation: PasswordOperation<T>): Promise<T> {
		return new Promise<T>((resolve, reject) => {
			const queued: QueuedOperation<T> = { operation, reject, resolve };
			if (this.active < this.maximumConcurrent) {
				this.start(queued);
				return;
			}
			if (this.queue.length >= this.maximumQueued) {
				reject(new PasswordWorkCapacityError());
				return;
			}
			this.queue.push(queued as QueuedOperation<unknown>);
		});
	}

	get activeCount(): number {
		return this.active;
	}

	get queuedCount(): number {
		return this.queue.length;
	}
}

const passwordWorkGate = new PasswordWorkGate(2, 8);

export function hashPassword(password: string): Promise<string> {
	return passwordWorkGate.run(() => argon2.hash(password));
}

export function verifyPassword(hash: string, password: string): Promise<boolean> {
	return passwordWorkGate.run(() => argon2.verify(hash, password));
}
