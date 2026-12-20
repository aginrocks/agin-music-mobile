import { useCallback } from 'react';
import type { ImageSource } from 'expo-image';
import { useServer } from './useServer';
import { useSubsonicParams } from './useSubsonicParams';
import { hasHeaders, isServerUrl } from '@lib/util';
import qs from 'qs';

export type CoverOptions = {
    size?: number;
}

/** Image source for expo-image, carrying the server's custom headers when configured. */
export type CoverSource = ImageSource & { uri: string };

export function useCoverBuilder() {
    const { server } = useServer();
    const params = useSubsonicParams();
    const customHeaders = server.customHeaders;

    const generateUrl = useCallback((id: string, options?: CoverOptions) => `${server.url}/rest/getCoverArt?${qs.stringify({ id, ...params, ...(options?.size ? { size: options?.size } : {}) })}`, [server.url, params]);

    /** Same as `generateUrl`, but returns an expo-image source including the custom headers. */
    const generateSource = useCallback((id: string, options?: CoverOptions): CoverSource => {
        const uri = generateUrl(id, options);
        return hasHeaders(customHeaders) ? { uri, headers: customHeaders } : { uri };
    }, [generateUrl, customHeaders]);

    /**
     * Attaches the custom headers to an existing image source, but only when it points at the
     * configured server, so headers are never sent to third-party hosts.
     */
    const withHeaders = useCallback(<T extends ImageSource>(source: T): T => {
        if (!hasHeaders(customHeaders) || !isServerUrl(source.uri, server.url)) return source;
        return { ...source, headers: source.headers ? { ...source.headers, ...customHeaders } : customHeaders };
    }, [customHeaders, server.url]);

    return { generateUrl, generateSource, withHeaders, params };
}
