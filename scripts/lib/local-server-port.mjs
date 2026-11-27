import process from "node:process";

const defaultHost = "127.0.0.1";

export function localUrl(port, host = defaultHost) {
	return `http://${host}:${port}`;
}

export function readPortOption(envName, defaultPort) {
	const rawValue = process.env[envName];
	if (!rawValue) {
		return {
			envName,
			explicit: false,
			port: defaultPort
		};
	}

	const port = Number(rawValue);
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`${envName} must be an integer port between 1 and 65535.`);
	}

	return {
		envName,
		explicit: true,
		port
	};
}

function listenOnce(server, port, host) {
	return new Promise((resolveListen, rejectListen) => {
		function cleanup() {
			server.off("error", onError);
			server.off("listening", onListening);
		}

		function onError(error) {
			cleanup();
			rejectListen(error);
		}

		function onListening() {
			cleanup();
			const address = server.address();
			resolveListen(
				typeof address === "object" && address !== null ? address.port : port
			);
		}

		server.once("error", onError);
		server.once("listening", onListening);
		server.listen(port, host);
	});
}

export async function listenWithDefaultPortFallback(server, portOption, label) {
	try {
		const port = await listenOnce(server, portOption.port, defaultHost);
		return {
			baseUrl: localUrl(port),
			port,
			usedFallback: false
		};
	}
	catch (error) {
		if (error.code !== "EADDRINUSE" || portOption.explicit) {
			throw error;
		}

		const port = await listenOnce(server, 0, defaultHost);
		console.warn(
			`${label} default port ${portOption.port} is in use; using ${port}. Set ${portOption.envName} to force a specific port.`
		);

		return {
			baseUrl: localUrl(port),
			port,
			usedFallback: true
		};
	}
}
