import { defineStore } from "pinia";

export const useMainStore = defineStore("main", {
	state: () => ({}),
	// Define actions for fetching or mutating the state
	actions: {
		// Used for APIs
	},

	// Define getters to compute derived state or access specific parts of the state
	getters: {
		// Example getter for getting all event names
		// eventNames: state => state.events.body.map(event => event.name),
	}
});
