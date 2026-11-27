export function assertPublicBundleMembers(listing) {
	for (const member of listing.split(/\r?\n/)) {
		const unsafeCharacters = [...member].some(character => character.codePointAt(0) < 32 || character === "\\");
		if (unsafeCharacters
			|| /(?:^|\/)(?:\.ai-work|server-instructions)(?:\/|$)|(?:^|\/)production-operations-runbook\.md$/i.test(member)) {
			throw new Error(`Deploy bundle contains local operator material or an unsafe path: ${member}`);
		}
	}
}
