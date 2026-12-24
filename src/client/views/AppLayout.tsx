import { useMemo } from 'react';
import type { ViewProps } from '@pterodactyl/sdk/theme';
import { replacesSchedules } from '../config';
import { replaceSchedulesNav } from '../lib/nav';

export default function AppLayout({ model, Default }: ViewProps<'layout.app'>) {
    const enabled = replacesSchedules();
    const { area } = model;
    const serverItems = area.kind === 'server' ? area.nav.items : null;
    const items = useMemo(() => (enabled && serverItems ? replaceSchedulesNav(serverItems) : serverItems), [enabled, serverItems]);

    if (area.kind !== 'server' || !items || items === area.nav.items) {
        return <Default />;
    }

    return <Default model={{ ...model, area: { ...area, nav: { items } } }} />;
}
