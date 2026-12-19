// Vite substitutes the same boolean in the browser and SSR bundles.
declare const __LUMEN_PAPER_ONLY__: boolean;
export const PAPER_ONLY = __LUMEN_PAPER_ONLY__;
