import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { HttpHeaders, sanitizeHeaders } from '@lib/util';
import { OpenSubsonicExtensions } from '@lib/types';

export type Server = {
    url: string;
    authMethod: '' | 'openid' | 'apiKey' | 'saltedPassword' | 'password';
    auth: {
        username?: string;
        password?: string;
        apiKey?: string;
    };
    version: string;
    extensions: OpenSubsonicExtensions[];
    /** Extra HTTP headers sent with every request to the server (e.g. Cloudflare Access service token). Stored in SecureStore only. */
    customHeaders: HttpHeaders;
};

export type ServerAuth = {
    salt?: string;
    hash?: string;
}

export const initialServer: Server = {
    url: '',
    authMethod: '',
    auth: {

    },
    version: '',
    extensions: [],
    customHeaders: {},
}

const SECURE_STORE_PASSWORD_KEY = 'password';
const SECURE_STORE_CUSTOM_HEADERS_KEY = 'customHeaders';
const ASYNC_STORAGE_SERVER_KEY = 'server';

async function loadStoredCustomHeaders(): Promise<HttpHeaders> {
    const stored = await SecureStore.getItemAsync(SECURE_STORE_CUSTOM_HEADERS_KEY);
    if (!stored) return {};
    try {
        return sanitizeHeaders(JSON.parse(stored));
    } catch {
        console.error('Stored custom headers are corrupted; ignoring them');
        return {};
    }
}

/** Loads the persisted server, merging secrets from SecureStore. */
export async function loadStoredServer(): Promise<Server> {
    let server: Server = { ...initialServer };

    const serverStored = await AsyncStorage.getItem(ASYNC_STORAGE_SERVER_KEY);
    if (serverStored) {
        const serverInfo = JSON.parse(serverStored) as Partial<Server>;
        server = { ...server, ...serverInfo };
    }

    const storedPassword = await SecureStore.getItemAsync(SECURE_STORE_PASSWORD_KEY);
    if (storedPassword) {
        server.auth = { ...server.auth, password: storedPassword };
    }

    server.customHeaders = await loadStoredCustomHeaders();

    return server;
}

/**
 * All writes go through one promise chain so they never interleave. Otherwise a persist that is
 * still in flight could finish after a logout's clear and write the secrets back.
 */
let storageQueue: Promise<void> = Promise.resolve();

/** Incremented by every clear; persists scheduled before a clear are dropped. */
let clearGeneration = 0;

function enqueue(operation: () => Promise<void>): Promise<void> {
    const run = storageQueue.then(operation);
    // Keep the chain alive after a failure; the caller still receives the rejection.
    storageQueue = run.catch(() => undefined);
    return run;
}

/** Persists the server: secrets to SecureStore, everything else to AsyncStorage. */
export function persistServer(server: Server): Promise<void> {
    const generation = clearGeneration;
    return enqueue(async () => {
        if (generation !== clearGeneration) return;
        await writeServer(server);
    });
}

async function writeServer(server: Server): Promise<void> {
    if (server.auth.password) {
        await SecureStore.setItemAsync(SECURE_STORE_PASSWORD_KEY, server.auth.password);
    }

    if (Object.keys(server.customHeaders).length > 0) {
        await SecureStore.setItemAsync(SECURE_STORE_CUSTOM_HEADERS_KEY, JSON.stringify(server.customHeaders));
    } else {
        await SecureStore.deleteItemAsync(SECURE_STORE_CUSTOM_HEADERS_KEY);
    }

    const { auth, customHeaders: _customHeaders, ...rest } = server;
    const serverObject = { ...rest, auth: { ...auth, password: undefined, apiKey: undefined } };

    await AsyncStorage.setItem(ASYNC_STORAGE_SERVER_KEY, JSON.stringify(serverObject));
}

/**
 * Removes the persisted server, including all secrets. Runs after any write already in flight and
 * cancels writes that were scheduled but have not started.
 */
export function clearStoredServer(): Promise<void> {
    clearGeneration += 1;
    return enqueue(async () => {
        await SecureStore.deleteItemAsync(SECURE_STORE_PASSWORD_KEY);
        await SecureStore.deleteItemAsync(SECURE_STORE_CUSTOM_HEADERS_KEY);
        await AsyncStorage.removeItem(ASYNC_STORAGE_SERVER_KEY);
    });
}
