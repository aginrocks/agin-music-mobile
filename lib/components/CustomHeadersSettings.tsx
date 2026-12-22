import { useServer, useSubsonicParams } from '@lib/hooks';
import showToast from '@lib/showToast';
import { BaseResponse } from '@lib/types';
import { createServerHttpClient, describeRequestError, HeaderValidationError, headersEqual, HttpHeaders } from '@lib/util';
import { IconCircleCheck } from '@tabler/icons-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SheetManager } from 'react-native-actions-sheet';
import Button from './Button';
import { CustomHeadersEditor, HeaderRow, headersFromRows, rowsFromHeaders } from './CustomHeadersEditor';
import Title from './Title';

/** Settings block for editing the current server's custom HTTP headers. */
export function CustomHeadersSettings() {
    const { server, setCustomHeaders } = useServer();
    const params = useSubsonicParams();

    const [rows, setRows] = useState<HeaderRow[]>(() => rowsFromHeaders(server.customHeaders));
    const [errors, setErrors] = useState<Record<string, HeaderValidationError>>({});
    const [saving, setSaving] = useState(false);
    const dirty = useRef(false);

    // Keep the editor in sync with stored headers until the user starts editing.
    useEffect(() => {
        if (!dirty.current) setRows(rowsFromHeaders(server.customHeaders));
    }, [server.customHeaders]);

    const onChange = useCallback((updated: HeaderRow[]) => {
        dirty.current = true;
        setRows(updated);
        setErrors({});
    }, []);

    const testConnection = useCallback(async (headers: HttpHeaders): Promise<boolean> => {
        if (!server.url || params == null) return false;
        try {
            const res = await createServerHttpClient(headers).get(`${server.url}/rest/ping`, { params });
            const body = res.data?.['subsonic-response'] as BaseResponse | undefined;
            return body?.status === 'ok';
        } catch (error) {
            console.error('Connection test with custom headers failed:', describeRequestError(error));
            return false;
        }
    }, [server.url, params]);

    const save = useCallback(async () => {
        const parsed = headersFromRows(rows);
        if (!parsed.valid) {
            setErrors(parsed.errors);
            return;
        }

        if (headersEqual(parsed.headers, server.customHeaders)) {
            dirty.current = false;
            setRows(rowsFromHeaders(server.customHeaders));
            return;
        }

        setSaving(true);
        const reachable = await testConnection(parsed.headers);
        setSaving(false);

        if (!reachable) {
            const confirmed = await SheetManager.show('confirm', {
                payload: {
                    title: 'Server not reachable',
                    message: 'The server could not be reached with these headers. Save them anyway?',
                    confirmText: 'Save',
                    cancelText: 'Cancel',
                }
            });
            if (!confirmed) return;
        }

        setCustomHeaders(parsed.headers);
        dirty.current = false;
        await showToast({
            title: 'Headers Saved',
            subtitle: 'Custom headers have been updated.',
            icon: IconCircleCheck,
        });
    }, [rows, server.customHeaders, testConnection, setCustomHeaders]);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            paddingHorizontal: 20,
            paddingVertical: 10,
            gap: 8,
        },
    }), []);

    return (
        <View style={styles.container}>
            <Title size={14}>Custom Headers</Title>
            <CustomHeadersEditor rows={rows} onChange={onChange} errors={errors} />
            <Button onPress={save} disabled={saving}>{saving ? 'Testing connection...' : 'Save headers'}</Button>
        </View>
    );
}
