import { useColors } from '@lib/hooks';
import { HeaderValidationError, headerValidationMessages, HttpHeaders, validateHeader } from '@lib/util';
import { IconEye, IconEyeOff, IconTrash } from '@tabler/icons-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import ActionIcon from './ActionIcon';
import Button from './Button';
import { Input } from './Input';
import Title from './Title';

export type HeaderRow = {
    key: string;
    name: string;
    value: string;
};

export type HeaderRowsResult =
    | { valid: true; headers: HttpHeaders }
    | { valid: false; errors: Record<string, HeaderValidationError> };

let nextRowId = 0;
function createRowKey(): string {
    nextRowId += 1;
    return `header-row-${nextRowId}`;
}

export function rowsFromHeaders(headers: HttpHeaders): HeaderRow[] {
    return Object.entries(headers).map(([name, value]) => ({ key: createRowKey(), name, value }));
}

/** Converts editor rows to headers. Rows with both fields empty are ignored. */
export function headersFromRows(rows: HeaderRow[]): HeaderRowsResult {
    const headers: HttpHeaders = {};
    const errors: Record<string, HeaderValidationError> = {};
    const seen = new Set<string>();

    for (const row of rows) {
        const name = row.name.trim();
        const value = row.value.trim();
        if (name === '' && value === '') continue;

        const error = validateHeader(name, value);
        if (error) {
            errors[row.key] = error;
            continue;
        }

        const lower = name.toLowerCase();
        if (seen.has(lower)) {
            errors[row.key] = 'duplicateName';
            continue;
        }
        seen.add(lower);
        headers[name] = value;
    }

    return Object.keys(errors).length > 0 ? { valid: false, errors } : { valid: true, headers };
}

type HeaderRowEditorProps = {
    row: HeaderRow;
    error?: HeaderValidationError;
    onChange: (row: HeaderRow) => void;
    onRemove: (key: string) => void;
};

function HeaderRowEditor({ row, error, onChange, onRemove }: HeaderRowEditorProps) {
    const colors = useColors();
    const [revealed, setRevealed] = useState(false);

    const styles = useMemo(() => StyleSheet.create({
        row: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
        },
        inputs: {
            flex: 1,
            gap: 6,
        },
        error: {
            marginLeft: 12,
            marginTop: 4,
        },
    }), []);

    return (
        <View>
            <View style={styles.row}>
                <View style={styles.inputs}>
                    <Input
                        compact
                        placeholder='Header name (e.g. CF-Access-Client-Id)'
                        autoCapitalize='none'
                        autoCorrect={false}
                        value={row.name}
                        onChangeText={name => onChange({ ...row, name })}
                    />
                    <Input
                        compact
                        placeholder='Value'
                        autoCapitalize='none'
                        autoCorrect={false}
                        secureTextEntry={!revealed}
                        textContentType='none'
                        autoComplete='off'
                        value={row.value}
                        onChangeText={value => onChange({ ...row, value })}
                    />
                </View>
                <View>
                    <ActionIcon icon={revealed ? IconEyeOff : IconEye} size={18} extraSize={18} onPress={() => setRevealed(r => !r)} />
                    <ActionIcon icon={IconTrash} size={18} extraSize={18} iconColor={colors.danger} onPress={() => onRemove(row.key)} />
                </View>
            </View>
            {error && <Title size={12} color={colors.danger} fontFamily='Poppins-Regular' style={styles.error}>{headerValidationMessages[error]}</Title>}
        </View>
    );
}

export type CustomHeadersEditorProps = {
    rows: HeaderRow[];
    onChange: (rows: HeaderRow[]) => void;
    errors?: Record<string, HeaderValidationError>;
};

/**
 * Key/value editor for HTTP headers sent with every request to the server,
 * e.g. Cloudflare Access service token headers.
 */
export function CustomHeadersEditor({ rows, onChange, errors }: CustomHeadersEditorProps) {
    const colors = useColors();

    const updateRow = useCallback((updated: HeaderRow) => {
        onChange(rows.map(r => r.key === updated.key ? updated : r));
    }, [rows, onChange]);

    const removeRow = useCallback((key: string) => {
        onChange(rows.filter(r => r.key !== key));
    }, [rows, onChange]);

    const addRow = useCallback(() => {
        onChange([...rows, { key: createRowKey(), name: '', value: '' }]);
    }, [rows, onChange]);

    const styles = useMemo(() => StyleSheet.create({
        container: {
            gap: 12,
        },
    }), []);

    return (
        <View style={styles.container}>
            <Title size={12} color={colors.text[1]} fontFamily='Poppins-Regular'>
                Sent with every request to the server, including streaming, downloads and artwork. Values are stored securely on this device.
            </Title>
            {rows.map(row => (
                <HeaderRowEditor key={row.key} row={row} error={errors?.[row.key]} onChange={updateRow} onRemove={removeRow} />
            ))}
            <Button variant='subtle' onPress={addRow}>Add header</Button>
        </View>
    );
}
