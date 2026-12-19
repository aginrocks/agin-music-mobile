import { useMemo } from 'react';
import { useServer } from './useServer';
import { useSubsonicParams } from './useSubsonicParams';
import { createServerHttpClient } from '@lib/util';

export function useApi() {
    const { server } = useServer();
    const params = useSubsonicParams();

    const api = useMemo(() => {
        return params != null ? createServerHttpClient(server.customHeaders, {
            baseURL: `${server.url}/rest/`,
            params,
        }) : null
    }, [server, params]);

    return api;
}
