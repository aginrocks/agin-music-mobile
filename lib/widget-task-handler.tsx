import React from 'react';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { Pinned } from './widgets/Pinned';
import * as SQLite from 'expo-sqlite';
import { Pin } from './providers/PinsProvider';
import { Appearance } from 'react-native';
import { describeRequestError, generateSubsonicToken, hasHeaders, HttpHeaders } from './util';
import { loadStoredServer, Server } from './providers/serverStorage';
import qs from 'qs';
import config from './constants/config';

const nameToWidget = {
    // Hello will be the **name** with which we will reference our widget.
    Pinned: Pinned,
};

async function getServer() {
    const server = await loadStoredServer();
    const { salt, hash } = await generateSubsonicToken(server.auth.password ?? '');
    return { server, salt, hash };
}

function blobToDataUri(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') resolve(reader.result);
            else reject(new Error('Unexpected FileReader result'));
        };
        reader.onerror = () => reject(reader.error ?? new Error('Failed to read image'));
        reader.readAsDataURL(blob);
    });
}

/**
 * The widget renderer loads remote images natively without custom headers, so when the server
 * requires them the image is fetched here and inlined as a data URI.
 */
async function resolveCoverImage(url: string, customHeaders: HttpHeaders): Promise<string> {
    if (!hasHeaders(customHeaders)) return url;
    try {
        const res = await fetch(url, { headers: customHeaders });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const dataUri = await blobToDataUri(await res.blob());
        return dataUri.startsWith('data:image') ? dataUri : url;
    } catch (error) {
        console.error('Failed to load widget cover art:', describeRequestError(error));
        return url;
    }
}

type BuildUrlOptions = {
    server: Server;
    salt: string;
    hash: string;
    size?: number;
}

function buildUrl(id: string, { server, salt, hash, size }: BuildUrlOptions) {
    return `${server.url}/rest/getCoverArt?${qs.stringify({
        c: `${config.clientName}/${config.clientVersion}`,
        f: 'json',
        v: config.protocolVersion,
        u: server.auth.username ?? '',
        t: hash ?? '',
        s: salt ?? '',
        id,
        ...(size ? { size: size } : {}),
    })}`;
}

export async function renderPinned(pins?: Pin[]) {
    const colorScheme = Appearance.getColorScheme();

    if (!pins) {
        const db = await SQLite.openDatabaseAsync('cache.db');
        pins = await db.getAllAsync<Pin>('SELECT * FROM pins ORDER BY pinOrder ASC');
    }
    const { server, salt, hash } = await getServer();

    const preparedPins = await Promise.all(pins.map(async pin => ({
        ...pin,
        coverArt: await resolveCoverImage(buildUrl(pin.id, { server, salt, hash, size: 256 }), server.customHeaders),
    })));

    return (
        <Pinned pins={preparedPins} colorScheme={colorScheme} />
    )
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
    const widgetInfo = props.widgetInfo;
    const Widget =
        nameToWidget[widgetInfo.widgetName as keyof typeof nameToWidget];

    if (widgetInfo.widgetName === 'Pinned') {

        switch (props.widgetAction) {
            case 'WIDGET_ADDED':
            case 'WIDGET_UPDATE':
                const widget = await renderPinned();
                props.renderWidget(widget);
                // Not needed for now
                break;

            case 'WIDGET_RESIZED':
                // Not needed for now
                break;

            case 'WIDGET_DELETED':
                // Not needed for now
                break;

            case 'WIDGET_CLICK':
                // Not needed for now
                break;

            default:
                break;
        }
    }
}