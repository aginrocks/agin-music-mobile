import axios, { AxiosInstance, CreateAxiosDefaults, isAxiosError } from 'axios';
import { HttpHeaders } from './httpHeaders';

const REDACTED = '[redacted]';

/**
 * Creates an axios instance that sends the server's custom headers with every request.
 * Custom header values are redacted from errors so they never end up in logs.
 */
export function createServerHttpClient(customHeaders: HttpHeaders, options?: CreateAxiosDefaults): AxiosInstance {
    const headerNames = Object.keys(customHeaders);
    const instance = axios.create({
        ...options,
        headers: { ...customHeaders },
    });

    if (headerNames.length > 0) {
        instance.interceptors.response.use(undefined, (error: unknown) => {
            if (isAxiosError(error) && error.config?.headers) {
                for (const name of headerNames) {
                    if (error.config.headers.has(name)) error.config.headers.set(name, REDACTED);
                }
            }
            return Promise.reject(error);
        });
    }

    return instance;
}

/** Error description that is safe to log: never includes request headers or parameters. */
export function describeRequestError(error: unknown): string {
    if (isAxiosError(error)) {
        return error.response ? `HTTP ${error.response.status}` : `${error.code ?? 'ERR_NETWORK'}: ${error.message}`;
    }
    return error instanceof Error ? error.message : String(error);
}
