import type { ViteSSGContext } from "vite-ssg";
import type { Component } from "vue";
import type { UserModule } from "~/types.ts";
import { library } from "@fortawesome/fontawesome-svg-core";
import {
	faFacebook,
	faGithub,
	faInstagram,
	faYoutube
} from "@fortawesome/free-brands-svg-icons";
import {
	faBars,
	faCaretDown,
	faCaretUp,
	faCheck,
	faEnvelope,
	faHandshake,
	faLeaf,
	faMedal,
	faPhone,
	faShoppingBag,
	faXmark
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/vue-fontawesome";
import { setupLayouts } from "virtual:generated-layouts";
import { routes } from "vue-router/auto-routes";
import { createTorcaSsgApp } from "~/utils/createTorcaSsgApp";

import App from "./App.vue";
import "@unocss/reset/tailwind.css";
import "./styles/main.css";
import "uno.css";

const fontAwesomeIcon = FontAwesomeIcon as unknown as Component;

library.add(
	faFacebook,
	faGithub,
	faInstagram,
	faYoutube,
	faCheck,
	faCaretDown,
	faCaretUp,
	faPhone,
	faEnvelope,
	faShoppingBag,
	faBars,
	faXmark,
	faLeaf,
	faMedal,
	faHandshake
);

export const createApp = createTorcaSsgApp(
	App,
	{
		routes: setupLayouts([...routes]),
		base: import.meta.env.BASE_URL
	},
	(ctx: ViteSSGContext<true>): void => {
		ctx.app.component("font-awesome-icon", fontAwesomeIcon);

		Object.values(
			import.meta.glob<{
				install: UserModule;
			}>("./modules/*.ts", { eager: true })
		).forEach(i => i.install?.(ctx));
	}
);
