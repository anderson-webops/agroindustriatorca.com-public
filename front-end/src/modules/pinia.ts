import type { Pinia } from "pinia";
import type { App } from "vue-demi";
import type { UserModule } from "~/types";
import { createPinia } from "pinia";

// Setup Pinia
// https://pinia.vuejs.org/
export const install: UserModule = ({
	isClient,
	initialState,
	app
}: {
	isClient: boolean;
	initialState: Record<string, any>;
	app: App<Element>;
}): void => {
	const pinia: Pinia = createPinia();
	app.use(pinia);
	// Refer to
	// https://github.com/antfu/vite-ssg/blob/main/README.md#state-serialization
	// for other serialization strategies.
	if (isClient) pinia.state.value = initialState.pinia || {};
	else initialState.pinia = pinia.state.value;
};
