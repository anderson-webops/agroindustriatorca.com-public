import type { RouteLocationNormalized, Router } from "vue-router";
import type { UserModule } from "~/types";
import NProgress from "nprogress";

export const install: UserModule = ({
	isClient,
	router
}: {
	isClient: boolean;
	router: Router;
}): void => {
	if (isClient) {
		router.beforeEach(
			(
				to: RouteLocationNormalized,
				from: RouteLocationNormalized
			): void => {
				if (to.path !== from.path) NProgress.start();
			}
		);
		router.afterEach((): void => {
			NProgress.done();
		});
	}
};
