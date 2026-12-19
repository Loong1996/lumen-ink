import type { ThemeManifest } from '../src/lib/themes/types';

export const MAX_THEME_BYTES: number;
export const MAX_ENTRIES: number;
export const MAX_IMAGES: number;
export const MAX_EXPANDED: number;
export const MAX_MANIFEST: number;
export const MAX_IMAGE: number;
export class ThemePackageError extends Error {}
export function ensure(condition: unknown, message: string): asserts condition;
export function checkFile(name: string, size: number): void;
export function validateManifest(input: unknown): ThemeManifest;
export function validateSourceManifest(input: unknown, directory: string): ThemeManifest;
export function isSourceId(id: unknown): boolean;
export function readManifestJson(bytes: Uint8Array): unknown;
export function parseManifest(bytes: Uint8Array): ThemeManifest;
