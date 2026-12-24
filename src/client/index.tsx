import './styles.css';
import { definePterodactylExtension } from '@pterodactyl/sdk';
import SchedulesBanner from './components/SchedulesBanner';
import { setConfig } from './config';
import AppLayout from './views/AppLayout';
import SchedulesPage from './views/SchedulesPage';
import ServerLayout from './views/ServerLayout';

export default definePterodactylExtension({
    setup({ config, screens, slots, views }) {
        setConfig(config);
        screens.register('automations', () => import('./screens/AutomationsScreen'));
        screens.register('editor', () => import('./screens/EditorScreen'));
        slots.register('server.schedules.before', SchedulesBanner);
        views.override('layout.app', AppLayout);
        views.override('layout.server', ServerLayout);
        views.override('page.server.schedules', SchedulesPage);
        views.override('page.server.schedules.detail', SchedulesPage);
    },
});
