import { describe, expect, it } from "vitest";
import { getCountryOptions } from "../src/utils/countries";

describe("country options", () => {
	it("falls back to a safe locale for empty or invalid language tags", () => {
		for (const locale of ["", "not a valid language tag"]) {
			expect(() => getCountryOptions(locale, ["EC", "US"])).not.toThrow();

			const options = getCountryOptions(locale, ["EC", "US"]);
			expect(options[0]).toMatchObject({ code: "EC" });
			expect(options[1]).toMatchObject({ code: "US" });
			expect(options.every(option => option.label.length > 0)).toBe(true);
		}
	});
});
