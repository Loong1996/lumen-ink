export class PayloadTooLargeError extends Error {
  constructor(message = '请求体积超出安全上限') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

export async function readBoundedBytes(request: Request, maxBytes: number) {
  if (!request.body) {
    throw new SyntaxError('Empty body');
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore stream cancel error
        }
        throw new PayloadTooLargeError();
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return merged;
}

export async function readBoundedJson<T = Record<string, unknown>>(
  request: Request,
  maxBytes = 32 * 1024
): Promise<T> {
  const text = new TextDecoder('utf-8').decode(await readBoundedBytes(request, maxBytes));
  return JSON.parse(text) as T;
}

export function isRequestSecure(request: Request, url: URL): boolean {
  if (process.env.COOKIE_SECURE === 'true' || process.env.COOKIE_SECURE === '1') {
    return true;
  }
  if (url.protocol === 'https:') {
    return true;
  }
  const trustProxy = (process.env.TRUST_PROXY || '').trim().toLowerCase();
  if (
    ['1', 'true', 'cloudflare'].includes(trustProxy) &&
    request.headers.get('x-forwarded-proto') === 'https'
  ) {
    return true;
  }
  return false;
}
