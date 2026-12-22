export type HttpHeaders = Record<string, string>;

/** RFC 9110 token characters allowed in a header field name. */
const HEADER_NAME_PATTERN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

/**
 * Visible ASCII, space and horizontal tab. Rejects CR/LF and other control characters, and non-ASCII
 * (OkHttp on Android throws on non-ASCII header values, which would break every request).
 */
const HEADER_VALUE_PATTERN = /^[\t\x20-\x7e]*$/;

/** Headers the app manages itself and must not be overridden. */
const RESERVED_HEADER_NAMES = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'range']);

export type HeaderValidationError = 'emptyName' | 'invalidName' | 'reservedName' | 'invalidValue' | 'duplicateName';

export function validateHeader(name: string, value: string): HeaderValidationError | null {
    const trimmedName = name.trim();
    if (trimmedName === '') return 'emptyName';
    if (!HEADER_NAME_PATTERN.test(trimmedName)) return 'invalidName';
    if (RESERVED_HEADER_NAMES.has(trimmedName.toLowerCase())) return 'reservedName';
    if (!HEADER_VALUE_PATTERN.test(value)) return 'invalidValue';
    return null;
}

export const headerValidationMessages: Record<HeaderValidationError, string> = {
    emptyName: 'Header name is required',
    invalidName: 'Header name contains invalid characters',
    reservedName: 'This header cannot be overridden',
    invalidValue: 'Header value contains invalid characters',
    duplicateName: 'Duplicate header name',
};

/**
 * Returns a copy containing only valid headers with trimmed names and values.
 * Invalid entries are dropped so malformed storage can never break requests.
 */
export function sanitizeHeaders(input: unknown): HttpHeaders {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) return {};

    const result: HttpHeaders = {};
    const seen = new Set<string>();
    for (const [rawName, rawValue] of Object.entries(input as Record<string, unknown>)) {
        if (typeof rawValue !== 'string') continue;
        const name = rawName.trim();
        const value = rawValue.trim();
        if (validateHeader(name, value) !== null) continue;
        const lower = name.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        result[name] = value;
    }
    return result;
}

export function hasHeaders(headers: HttpHeaders | undefined): headers is HttpHeaders {
    return headers !== undefined && Object.keys(headers).length > 0;
}

export function headersEqual(a: HttpHeaders, b: HttpHeaders): boolean {
    const aKeys = Object.keys(a);
    if (aKeys.length !== Object.keys(b).length) return false;
    return aKeys.every(key => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]);
}

/**
 * `scheme://host[:port]` of an http(s) URL, or null. Native code uses it to scope headers to the
 * server so they are never sent to other hosts.
 */
export function originOf(url: string): string | null {
    const match = /^(https?:\/\/[^/?#\s]+)/i.exec(url.trim());
    return match ? match[1] : null;
}

/**
 * Whether `url` points at `serverUrl` (same origin and path prefix).
 * Used to make sure custom headers are only ever sent to the configured server.
 */
export function isServerUrl(url: string | undefined, serverUrl: string): boolean {
    if (!url || !serverUrl) return false;
    return url === serverUrl || url.startsWith(`${serverUrl}/`) || url.startsWith(`${serverUrl}?`);
}
