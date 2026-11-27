import type { App } from "vue-demi";
import type { Locale } from "vue-i18n";
import type { UserModule } from "~/types";
import { createI18n } from "vue-i18n";
import { parse } from "yaml";

const i18n = createI18n({
	legacy: false,
	locale: "",
	messages: {}
});

const localeFilePattern = /([\w-]*)\.yml$/;

const localesMap = Object.fromEntries(
	Object.entries(
		import.meta.glob("../../locales/*.yml", {
			query: "?raw",
			import: "default"
		})
	).map(([path, loadLocale]) => [
		path.match(localeFilePattern)?.[1],
		loadLocale
	])
) as Record<Locale, () => Promise<string>>;

export const availableLocales: string[] = Object.keys(localesMap);

const loadedLanguages: string[] = [];

function setI18nLanguage(lang: Locale): string {
	i18n.global.locale.value = lang as any;
	if (typeof document !== "undefined")
		document.querySelector("html")?.setAttribute("lang", lang);
	return lang;
}

export async function loadLanguageAsync(lang: string): Promise<Locale> {
	if (i18n.global.locale.value === lang) return setI18nLanguage(lang);

	if (loadedLanguages.includes(lang)) return setI18nLanguage(lang);

	const messages = parse(await localesMap[lang]());
	i18n.global.setLocaleMessage(lang, messages);
	loadedLanguages.push(lang);
	return setI18nLanguage(lang);
}

export const install: UserModule = ({ app }: { app: App<Element> }): void => {
	app.use(i18n);
	loadLanguageAsync("es");
};
