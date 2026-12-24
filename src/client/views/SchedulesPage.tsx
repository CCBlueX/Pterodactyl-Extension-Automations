import { useEffect } from 'react';
import { ServerContentBlock, Spinner, useCurrentServer, usePanelNavigate, useServerPermission } from '@pterodactyl/sdk';
import type { ViewProps } from '@pterodactyl/sdk/theme';
import { replacesSchedules } from '../config';

/** Sends direct visits to the built-in Schedules routes over to Automations when replacement is enabled. */
export default function SchedulesPage<N extends 'page.server.schedules' | 'page.server.schedules.detail'>({ Default, className }: ViewProps<N>) {
    const identifier = useCurrentServer()?.attributes.identifier;
    const canRead = useServerPermission('ext.automations.read');
    const navigate = usePanelNavigate();
    const active = replacesSchedules() && canRead && identifier !== undefined;

    useEffect(() => {
        if (active && identifier !== undefined) {
            void navigate({ extension: 'automations', screen: 'automations', params: { id: identifier }, replace: true });
        }
    }, [active, identifier, navigate]);

    if (active) {
        return (
            <ServerContentBlock title='Automations' className={className}>
                <Spinner size={Spinner.Size.LARGE} centered />
            </ServerContentBlock>
        );
    }

    return <Default />;
}
