import Button from '@lib/components/Button';
import { CustomHeadersEditor, HeaderRow, headersFromRows } from '@lib/components/CustomHeadersEditor';
import { Input } from '@lib/components/Input';
import { SetupPage } from '@lib/components/SetupPage';
import Title from '@lib/components/Title';
import { useColors, useServer } from '@lib/hooks';
import { HeaderValidationError, HttpHeaders } from '@lib/util';
import { IconChevronDown, IconChevronRight, IconMusic } from '@tabler/icons-react-native';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SheetManager } from 'react-native-actions-sheet';

const DEMO_SERVER_URL = 'https://demo.navidrome.org';

export default function Login() {
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [showAdvanced, setShowAdvanced] = useState(false);
    const [headerRows, setHeaderRows] = useState<HeaderRow[]>([]);
    const [headerErrors, setHeaderErrors] = useState<Record<string, HeaderValidationError>>({});

    const { discoverServer, saveAndTestPasswordCredentials } = useServer();
    const colors = useColors();

    const onHeaderRowsChange = useCallback((rows: HeaderRow[]) => {
        setHeaderRows(rows);
        setHeaderErrors({});
    }, []);

    const demoConfirm = useCallback(async () => {
        const confirmed = await SheetManager.show('confirm', {
            payload: {
                title: 'Use Navidrome demo server',
                message: 'The demo server is provided by Navidrome at https://demo.navidrome.org. Do you want to continue?',
                confirmText: 'Continue',
                cancelText: 'Cancel',
            }
        });
        return confirmed;
    }, []);

    const goNext = useCallback(async (useDemo?: boolean) => {
        if (url === '' && !useDemo) return;

        // Custom headers are never sent to the demo server.
        let customHeaders: HttpHeaders = {};
        if (!useDemo) {
            const parsed = headersFromRows(headerRows);
            if (!parsed.valid) {
                setHeaderErrors(parsed.errors);
                setShowAdvanced(true);
                return;
            }
            customHeaders = parsed.headers;
        }

        const confirmed = useDemo ? await demoConfirm() : true;
        if (!confirmed) return;
        setLoading(true);

        try {
            const result = await discoverServer(useDemo ? DEMO_SERVER_URL : url, customHeaders);
            if (result && !result.success) {
                setLoading(false);
                await SheetManager.show('confirm', {
                    payload: {
                        title: 'Error',
                        message: 'Could not connect to server. Please check the URL and try again. If the server is behind an access proxy (e.g. Cloudflare Access), add the required headers under Advanced.',
                        confirmText: 'OK',
                        withCancel: false
                    }
                });
                return;
            }

            if (useDemo) {
                await saveAndTestPasswordCredentials('demo', 'demo', DEMO_SERVER_URL, undefined, {});
                return router.push('/');
            }

            setLoading(false);
            router.push('/login-password');
        } catch (e) {
            console.error(e);
            setLoading(false);
            await SheetManager.show('confirm', {
                payload: {
                    title: 'Error',
                    message: 'Could not connect to server. Please check the URL and try again.',
                    confirmText: 'OK',
                    withCancel: false
                }
            });
        }
    }, [url, headerRows, discoverServer, saveAndTestPasswordCredentials, demoConfirm]);

    const styles = useMemo(() => StyleSheet.create({
        scrollContent: {
            gap: 15,
            paddingBottom: 140,
        },
        advanced: {
            gap: 8,
        },
        advancedToggle: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 6,
        },
    }), []);

    const ChevronIcon = showAdvanced ? IconChevronDown : IconChevronRight;

    return (
        <SetupPage
            icon={IconMusic}
            title='Welcome to Agin Music'
            description='Agin Music is an open source OpenSubsonic client. Enter your server URL to get started.'
            actions={<View style={{ gap: 10 }}>
                <Button onPress={() => goNext(false)} disabled={url === '' || loading}>Next</Button>
                <Button onPress={() => goNext(true)} variant='subtle'>Use Navidrome demo server</Button>
            </View>}
        >
            <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps='handled'>
                <Input
                    placeholder='Server URL...'
                    autoCapitalize='none'
                    autoCorrect={false}
                    autoFocus
                    value={url}
                    onChangeText={setUrl}
                    returnKeyType='next'
                    onSubmitEditing={() => goNext(false)}
                    submitBehavior='submit'
                    enablesReturnKeyAutomatically
                />
                <Pressable onPress={() => setShowAdvanced(v => !v)} style={styles.advancedToggle} hitSlop={8}>
                    <ChevronIcon size={16} color={colors.text[1]} />
                    <Title size={14} color={colors.text[1]}>Advanced</Title>
                </Pressable>
                {showAdvanced && <View style={styles.advanced}>
                    <Title size={14} fontFamily='Poppins-SemiBold'>Custom headers</Title>
                    <CustomHeadersEditor rows={headerRows} onChange={onHeaderRowsChange} errors={headerErrors} />
                </View>}
            </ScrollView>
        </SetupPage>
    )
}