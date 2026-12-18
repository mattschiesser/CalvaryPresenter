import { writable } from "svelte/store"
export const sermonStatus = writable("Sermons")
export const sermonControls = { open: () => {}, shutdown: async (): Promise<void> => {} }
