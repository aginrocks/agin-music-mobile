import { createContext, useCallback, useEffect, useState } from 'react';
import { createServerHttpClient, describeRequestError, fixUrl, generateSubsonicToken, HttpHeaders, originOf, sanitizeHeaders } from '@lib/util';
import { BaseResponse, DiscoverServerResult, OpenSubsonicExtensions } from '@lib/types';
import config from '../constants/config';
import { TrackPlayer } from 'react-native-nitro-player';
import { clearStoredServer, initialServer, loadStoredServer, persistServer, Server, ServerAuth } from './serverStorage';

export type { Server, ServerAuth } from './serverStorage';
export { initialServer, loadStoredServer } from './serverStorage';

export type ServerContextType = {
    server: Server;
    serverAuth: ServerAuth;
    discoverServer: (url: string, customHeaders?: HttpHeaders) => Promise<DiscoverServerResult> | void;
    saveAndTestPasswordCredentials: (username: string, password: string, serverOverride?: string, authMethodOverride?: Server['authMethod'], customHeadersOverride?: HttpHeaders) => Promise<boolean>;
    /** Replaces the custom headers of the current server. */
    setCustomHeaders: (customHeaders: HttpHeaders) => void;
    isLoading: boolean;
    logOut: () => Promise<void>;
}

const initialServerContext: ServerContextType = {
    server: initialServer,
    serverAuth: {},
    discoverServer: () => { },
    saveAndTestPasswordCredentials: async () => { return false; },
    setCustomHeaders: () => { },
    isLoading: true,
    logOut: async () => { },
}

export const ServerContext = createContext<ServerContextType>(initialServerContext);

/**
 * Pushes headers to the native player. Called synchronously wherever headers change (instead of in an
 * effect) so they are in place before any child effect starts streaming or downloading.
 */
function applyPlayerHeaders(serverUrl: string, headers: HttpHeaders): void {
    try {
        // Native code only attaches the headers to requests for this origin.
        TrackPlayer.setRequestHeaders(originOf(serverUrl) ?? '', headers);
    } catch (error) {
        console.error('Failed to apply custom headers to the player:', describeRequestError(error));
    }
}

export default function ServerProvider({ children }: { children?: React.ReactNode }) {
    const [server, setServer] = useState<Server>(initialServer);
    const [serverAuth, setServerAuth] = useState<ServerAuth>({});
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (server.url == '') return;
        (async () => {
            try {
                await persistServer(server);
            } catch (error) {
                console.error('Error saving server data:', describeRequestError(error));
            }
        })();
    }, [server]);

    useEffect(() => {
        (async () => {
            try {
                const stored = await loadStoredServer();
                applyPlayerHeaders(stored.url, stored.customHeaders);
                setServer(stored);
                setIsLoading(false);
            } catch (error) {
                console.error('Error loading server data:', describeRequestError(error));
                // Don't block providers waiting on the stored server; fall back to the logged-out state.
                setIsLoading(false);
            }
        })();
    }, []);

    useEffect(() => {
        (async () => {
            if (!server.auth.password) return;
            if (server.authMethod === 'password') return;
            const { salt, hash } = await generateSubsonicToken(server.auth.password);
            setServerAuth({ salt, hash });
        })();
    }, [server.auth.password, server.authMethod]);

    const discoverServer = useCallback(async (url: string, customHeaders?: HttpHeaders): Promise<DiscoverServerResult> => {
        let correctUrl = '';
        let authMethod: Server['authMethod'] = '';
        const headers = sanitizeHeaders(customHeaders ?? {});
        try {
            correctUrl = fixUrl(url);

            const rawRes = await createServerHttpClient(headers).get(`${correctUrl}/rest/getOpenSubsonicExtensions`, {
                params: {
                    c: `${config.clientName}/${config.clientVersion}`,
                    f: 'json',
                    v: config.protocolVersion,
                }
            });

            const res = rawRes.data['subsonic-response'] as (BaseResponse & { openSubsonicExtensions: OpenSubsonicExtensions[] });

            if (res.status != 'ok' && res.status != 'failed') {
                if (res.status == 'failed') {
                    // Server rejects /getOpenSubsonicExtensions but still returns a valid response
                    authMethod = 'saltedPassword';
                }
                return {
                    success: false,
                    error: 0,
                    url: correctUrl,
                }
            }

            // let authMethod = 'saltedPassword';
            // let serverData:Server = initialServer;
            // if (res.openSubsonicExtensions.find(e => e.name == 'apiKeyAuthentication')) {
            //     // TODO: Implement API Key auth
            //     // authMethod = 'apiKey';
            // } else {
            //     // Assume support for salted passwords
            // }
            // serverData = {
            //     auth: {

            //     }
            // }

            authMethod = res.openSubsonicExtensions?.find(e => e.name == 'apiKeyAuthentication') ? 'apiKey' : 'saltedPassword';

            const serverData: Server = {
                url: correctUrl,
                extensions: res.openSubsonicExtensions,
                version: res.serverVersion,
                authMethod,
                auth: {

                },
                customHeaders: headers,
            }

            applyPlayerHeaders(correctUrl, headers);
            setServer(serverData);

            return {
                success: true,
                server: serverData,
                url: correctUrl,
            }
        } catch (error) {
            console.error('Server discovery failed:', describeRequestError(error));
            return {
                success: false,
                error: 'ERR_SERVER_UNREACHABLE',
                url: correctUrl,
            }
        }
    }, []);

    const saveAndTestPasswordCredentials = useCallback(async (username: string, password: string, serverOverride?: string, authMethodOverride?: Server['authMethod'], customHeadersOverride?: HttpHeaders) => {
        // TODO: Add error handling
        const url = serverOverride ? serverOverride : server.url;
        const authMethod = authMethodOverride ?? server.authMethod;
        const client = createServerHttpClient(customHeadersOverride ? sanitizeHeaders(customHeadersOverride) : server.customHeaders);

        if (authMethod === 'password') {
            try {
                const rawRes = await client.get(`${url}/rest/ping`, {
                    params: {
                        c: `${config.clientName}/${config.clientVersion}`,
                        f: 'json',
                        v: config.protocolVersion,
                        u: username,
                        p: password,
                    }
                });
                const res = rawRes.data['subsonic-response'] as BaseResponse;
                if (res.status != 'ok') return false;

                setServer(s => ({ ...s, auth: { ...s.auth, username, password }, authMethod: 'password' }));
            } catch (error) {
                return false;
            }
            return true;
        }

        const { salt, hash } = await generateSubsonicToken(password);

        try {
            const rawRes = await client.get(`${url}/rest/ping`, {
                params: {
                    c: `${config.clientName}/${config.clientVersion}`,
                    f: 'json',
                    v: config.protocolVersion,
                    u: username,
                    t: hash,
                    s: salt,
                }
            });
            const res = rawRes.data['subsonic-response'] as BaseResponse;
            if (res.status != 'ok') return false;

            setServer(s => ({ ...s, auth: { ...s.auth, username, password } }));
        } catch (error) {
            return false;
        }
        return true;
    }, [server.url, server.authMethod, server.customHeaders]);

    const setCustomHeaders = useCallback((customHeaders: HttpHeaders) => {
        const headers = sanitizeHeaders(customHeaders);
        applyPlayerHeaders(server.url, headers);
        setServer(s => ({ ...s, customHeaders: headers }));
    }, [server.url]);

    const logOut = useCallback(async () => {
        applyPlayerHeaders('', {});
        setServer(initialServer);
        setServerAuth({});
        await clearStoredServer();
    }, []);

    return (
        <ServerContext.Provider value={{ server, serverAuth, discoverServer, saveAndTestPasswordCredentials, setCustomHeaders, isLoading, logOut }}>
            {children}
        </ServerContext.Provider>
    )
}