import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, screen, waitFor } from '@testing-library/react';
import { queryClient, type SdkServer } from '@pterodactyl/sdk';
import { Main, Navigation, NavigationLink, type AppLayoutModel, type NavItem, type ServerLayoutModel, type ViewProps } from '@pterodactyl/sdk/theme';
import { createTestServer, renderView, type RenderedView } from '@pterodactyl/sdk/testing';
import manifest from '../../../extension.json';
import { replacesSchedules, setConfig } from '../config';
import extension from '../index';
import { replaceSchedulesNav } from '../lib/nav';
import AppLayout from './AppLayout';
import SchedulesPage from './SchedulesPage';
import ServerLayout from './ServerLayout';

const { navigate, state } = vi.hoisted(() => ({
    navigate: vi.fn(),
    state: { server: undefined as SdkServer | undefined, canRead: false },
}));

vi.mock('@pterodactyl/sdk', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@pterodactyl/sdk')>()),
    usePanelNavigate: () => navigate,
    useCurrentServer: () => state.server,
    useServerPermission: (permission: string | string[]) => {
        const list = Array.isArray(permission) ? permission : [permission];

        return state.canRead && list.includes('ext.automations.read');
    },
}));

const SERVER_ID = 'a1b2c3d4';

const navItem = (id: string, label: string, order: number, extensionId?: string): NavItem => ({
    id,
    label,
    destination: { to: (id === 'index' ? '/server/$id' : `/server/$id/${id}`) as '/server/$id', params: { id: SERVER_ID } },
    icon: extensionId ? 'workflow' : 'calendar-clock',
    group: null,
    order,
    exact: id === 'index',
    ...(extensionId ? { extensionId } : {}),
});

const baseNav = (includeAutomations = true): NavItem[] => [
    navItem('index', 'Console', 0),
    navItem('files', 'Files', 1),
    navItem('databases', 'Databases', 2),
    navItem('schedules', 'Schedules', 3),
    navItem('users', 'Users', 4),
    navItem('backups', 'Backups', 5),
    ...(includeAutomations ? [navItem('automations', 'Automations', 6, 'automations')] : []),
];

const serverModel = (items: readonly NavItem[]): ServerLayoutModel => {
    const server = createTestServer({ identifier: SERVER_ID, name: 'Survival' });

    return {
        name: server.attributes.name,
        identifier: SERVER_ID,
        uuid: server.attributes.uuid,
        internalId: server.attributes.internal_id,
        state: 'running',
        conflict: null,
        adminLink: null,
        nav: { items },
        server,
    };
};

const appModel = (area: AppLayoutModel['area']): AppLayoutModel => ({
    brand: { name: 'Pterodactyl', logoUrl: null },
    links: [
        { id: 'dashboard', label: 'Dashboard', destination: { to: '/' }, exact: true, icon: 'layers' },
        { id: 'account', label: 'Account Settings', destination: { to: '/account' }, exact: false, icon: 'user-round' },
    ],
    area,
    user: { uuid: '11111111-1111-4111-8111-111111111111', username: 'alex', email: 'alex@example.test', avatar: null, rootAdmin: false },
    scheme: 'dark',
    preference: 'dark',
    schemes: ['dark'],
    setScheme: null,
    signOut: () => {},
    signingOut: false,
});

const navKeys = () => [...document.querySelectorAll('[data-nav-item]')].map((link) => link.getAttribute('data-nav-item'));

let rendered: RenderedView | undefined;

afterEach(() => {
    rendered?.unmount();
    rendered = undefined;
    cleanup();
    queryClient.clear();
    setConfig({});
    state.server = undefined;
    state.canRead = false;
    vi.clearAllMocks();
});

test('replaceSchedulesNav puts Automations in the built-in Schedules slot and leaves unrelated items alone', () => {
    const items = baseNav(true);
    const replaced = replaceSchedulesNav(items);

    expect(replaced.map((item) => `${item.extensionId ?? ''}:${item.id}`)).toEqual([':index', ':files', ':databases', 'automations:automations', ':users', ':backups']);
    expect(replaced[3].order).toBe(3);

    const withoutAutomations = baseNav(false);
    expect(replaceSchedulesNav(withoutAutomations)).toBe(withoutAutomations);

    const withoutSchedules = items.filter((item) => item.id !== 'schedules');
    expect(replaceSchedulesNav(withoutSchedules)).toBe(withoutSchedules);

    const otherSchedules = [...withoutSchedules, navItem('schedules', 'Other Schedules', 7, 'other')];
    expect(replaceSchedulesNav(otherSchedules)).toBe(otherSchedules);
});

test('layout.server passes through unchanged when replace_schedules is off', () => {
    rendered = renderView('layout.server', {
        themes: [{ views: { 'layout.server': ServerLayout } }],
        prefix: 'auto',
        model: serverModel(baseNav(true)),
        slots: {
            'server.navigation.before': () => <span>Before nav</span>,
            'server.navigation.after': () => <span>After nav</span>,
        },
    });

    expect(navKeys()).toEqual([':index', ':files', ':databases', ':schedules', ':users', ':backups', 'automations:automations']);
    expect(screen.getByText('Before nav')).toBeTruthy();
    expect(screen.getByText('After nav')).toBeTruthy();
});

test('layout.server hides Schedules and moves Automations into its slot when replace_schedules is on', () => {
    setConfig({ replace_schedules: true });
    rendered = renderView('layout.server', {
        themes: [{ views: { 'layout.server': ServerLayout } }],
        prefix: 'auto',
        model: serverModel(baseNav(true)),
        slots: {
            'server.navigation.before': () => <span>Before nav</span>,
            'server.navigation.after': () => <span>After nav</span>,
        },
    });

    expect(navKeys()).toEqual([':index', ':files', ':databases', 'automations:automations', ':users', ':backups']);
    expect(screen.queryByRole('link', { name: 'Schedules' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Automations' })).toBeTruthy();
    expect(screen.getByText('Before nav')).toBeTruthy();
    expect(screen.getByText('After nav')).toBeTruthy();
});

test('layout.server keeps Schedules when the user does not have the Automations tab', () => {
    setConfig({ replace_schedules: true });
    rendered = renderView('layout.server', {
        themes: [{ views: { 'layout.server': ServerLayout } }],
        prefix: 'auto',
        model: serverModel(baseNav(false)),
    });

    expect(navKeys()).toEqual([':index', ':files', ':databases', ':schedules', ':users', ':backups']);
});

test('layout.server composes cleanly with another layout.server override in either order', () => {
    const seen: string[][] = [];

    function OtherLayout({ model, Default }: ViewProps<'layout.server'>) {
        seen.push(model.nav.items.map((item) => `${item.extensionId ?? ''}:${item.id}`));

        return <Default model={{ ...model, nav: { items: model.nav.items.filter((item) => item.id !== 'backups') } }} />;
    }

    setConfig({ replace_schedules: true });

    // OtherLayout below Automations (Automations runs first, passes modified model to Default).
    rendered = renderView('layout.server', {
        themes: [{ views: { 'layout.server': OtherLayout } }, { views: { 'layout.server': ServerLayout } }],
        prefix: 'auto',
        model: serverModel(baseNav(true)),
    });
    expect(seen.at(-1)).toEqual([':index', ':files', ':databases', 'automations:automations', ':users', ':backups']);
    expect(navKeys()).toEqual([':index', ':files', ':databases', 'automations:automations', ':users']);
    rendered.unmount();

    // Automations below OtherLayout (OtherLayout runs first, passes modified model to Automations).
    rendered = renderView('layout.server', {
        themes: [{ views: { 'layout.server': ServerLayout } }, { views: { 'layout.server': OtherLayout } }],
        prefix: 'auto',
        model: serverModel(baseNav(true)),
    });
    expect(navKeys()).toEqual([':index', ':files', ':databases', 'automations:automations', ':users']);
});

test('layout.app rewrites server area navigation for themes that render area.nav when replace_schedules is on', () => {
    function SidebarShell({ model, Default, children }: ViewProps<'layout.app'>) {
        return (
            <Default>
                {'nav' in model.area && (
                    <nav aria-label='Sidebar'>
                        <Navigation items={model.area.nav.items}>
                            {(item) => (
                                <NavigationLink item={item} data-nav-item={`${item.extensionId ?? ''}:${item.id}`}>
                                    {item.label}
                                </NavigationLink>
                            )}
                        </Navigation>
                    </nav>
                )}
                <Main>{children}</Main>
            </Default>
        );
    }

    const model = appModel({ kind: 'server', ...serverModel(baseNav(true)) });

    // Off: both tabs remain in place.
    rendered = renderView('layout.app', {
        themes: [{ views: { 'layout.app': SidebarShell } }, { views: { 'layout.app': AppLayout } }],
        prefix: 'auto',
        model,
    });
    expect(navKeys()).toEqual([':index', ':files', ':databases', ':schedules', ':users', ':backups', 'automations:automations']);
    rendered.unmount();

    // On with Automations: Schedules is replaced.
    setConfig({ replace_schedules: true });
    rendered = renderView('layout.app', {
        themes: [{ views: { 'layout.app': SidebarShell } }, { views: { 'layout.app': AppLayout } }],
        prefix: 'auto',
        model,
    });
    expect(navKeys()).toEqual([':index', ':files', ':databases', 'automations:automations', ':users', ':backups']);
    rendered.unmount();

    // On without Automations: Schedules stays.
    rendered = renderView('layout.app', {
        themes: [{ views: { 'layout.app': SidebarShell } }, { views: { 'layout.app': AppLayout } }],
        prefix: 'auto',
        model: appModel({ kind: 'server', ...serverModel(baseNav(false)) }),
    });
    expect(navKeys()).toEqual([':index', ':files', ':databases', ':schedules', ':users', ':backups']);
    rendered.unmount();

    // Non-server areas pass through unchanged.
    rendered = renderView('layout.app', {
        themes: [{ views: { 'layout.app': AppLayout } }],
        prefix: 'auto',
        fixture: 'accountArea',
    });
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeTruthy();
});

test('page.server.schedules and page.server.schedules.detail pass through when replace_schedules is off', () => {
    state.server = createTestServer({ identifier: SERVER_ID });
    state.canRead = true;

    rendered = renderView('page.server.schedules', {
        themes: [{ views: { 'page.server.schedules': SchedulesPage } }],
        prefix: 'auto',
    });
    expect(screen.getByText('Nightly restart')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
    rendered.unmount();

    rendered = renderView('page.server.schedules.detail', {
        themes: [{ views: { 'page.server.schedules.detail': SchedulesPage } }],
        prefix: 'auto',
    });
    expect(screen.getByRole('button', { name: 'Run Now' })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
});

test('page.server.schedules and page.server.schedules.detail open Automations when replace_schedules is on and user can read', async () => {
    setConfig({ replace_schedules: true });
    state.server = createTestServer({ identifier: SERVER_ID });
    state.canRead = true;

    rendered = renderView('page.server.schedules', {
        themes: [{ views: { 'page.server.schedules': SchedulesPage } }],
        prefix: 'auto',
    });
    await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith({ extension: 'automations', screen: 'automations', params: { id: SERVER_ID }, replace: true })
    );
    expect(screen.queryByText('Nightly restart')).toBeNull();
    rendered.unmount();
    vi.clearAllMocks();

    rendered = renderView('page.server.schedules.detail', {
        themes: [{ views: { 'page.server.schedules.detail': SchedulesPage } }],
        prefix: 'auto',
    });
    await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith({ extension: 'automations', screen: 'automations', params: { id: SERVER_ID }, replace: true })
    );
    expect(screen.queryByRole('button', { name: 'Run Now' })).toBeNull();
});

test('page.server.schedules and page.server.schedules.detail stay on Schedules for users without ext.automations.read', () => {
    setConfig({ replace_schedules: true });
    state.server = createTestServer({ identifier: SERVER_ID });
    state.canRead = false;

    rendered = renderView('page.server.schedules', {
        themes: [{ views: { 'page.server.schedules': SchedulesPage } }],
        prefix: 'auto',
    });
    expect(screen.getByText('Nightly restart')).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
    rendered.unmount();

    rendered = renderView('page.server.schedules.detail', {
        themes: [{ views: { 'page.server.schedules.detail': SchedulesPage } }],
        prefix: 'auto',
    });
    expect(screen.getByRole('button', { name: 'Run Now' })).toBeTruthy();
    expect(navigate).not.toHaveBeenCalled();
});

test('extension setup registers every view declared in extension.json and reads replace_schedules from config', () => {
    const views: string[] = [];
    const screens: string[] = [];
    const slots: string[] = [];

    extension.setup({
        meta: { id: 'automations' },
        config: { replace_schedules: true },
        views: { override: (name) => views.push(name) },
        screens: { register: (id) => screens.push(id) },
        slots: { register: (name) => slots.push(name) },
        columns: { register: () => {} },
        forms: { extend: () => {} },
    });

    expect(replacesSchedules()).toBe(true);
    expect(views).toEqual(manifest.ui.views);
    expect(screens).toEqual(['automations', 'editor']);
    expect(slots).toEqual(['server.schedules.before']);
});
