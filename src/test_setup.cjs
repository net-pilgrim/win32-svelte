// Polyfill Svelte 5 runes for Node.js tsx CLI execution
globalThis.$state = (init) => init;
globalThis.$derived = (fn) => (typeof fn === "function" ? fn() : fn);
globalThis.$effect = () => {};
globalThis.$props = () => ({});
if (typeof globalThis.window === "undefined") {
  globalThis.window = globalThis;
}
if (!globalThis.window.innerWidth) globalThis.window.innerWidth = 1024;
if (!globalThis.window.innerHeight) globalThis.window.innerHeight = 768;
