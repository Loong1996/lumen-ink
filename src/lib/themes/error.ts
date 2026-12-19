export class ThemeError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}
export function invalid(message: string): never {
  throw new ThemeError(message);
}
