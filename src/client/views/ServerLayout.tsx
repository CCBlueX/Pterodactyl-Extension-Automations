import { useMemo } from 'react';
import type { ViewProps } from '@pterodactyl/sdk/theme';
import { replacesSchedules } from '../config';
import { replaceSchedulesNav } from '../lib/nav';

export default function ServerLayout({ model, Default }: ViewProps<'layout.server'>) {
    const enabled = replacesSchedules();
    const items = useMemo(() => (enabled ? replaceSchedulesNav(model.nav.items) : model.nav.items), [enabled, model.nav.items]);

    if (items === model.nav.items) {
        return <Default />;
    }

    return <Default model={{ ...model, nav: { items } }} />;
}
