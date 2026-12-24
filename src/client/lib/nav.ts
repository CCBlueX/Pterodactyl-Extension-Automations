import type { NavItem } from '@pterodactyl/sdk/theme';

const isCoreSchedules = (item: NavItem): boolean => item.extensionId === undefined && item.id === 'schedules';
const isAutomations = (item: NavItem): boolean => item.extensionId === 'automations' && item.id === 'automations';

/**
 * Replaces the built-in Schedules tab with Automations in its slot. Leaves both untouched when
 * Automations is absent so subusers with only core schedules permission keep the Schedules tab.
 */
export function replaceSchedulesNav(items: readonly NavItem[]): readonly NavItem[] {
    const schedulesIndex = items.findIndex(isCoreSchedules);
    const automationsIndex = items.findIndex(isAutomations);

    if (schedulesIndex === -1 || automationsIndex === -1) {
        return items;
    }

    const replacement: NavItem = { ...items[automationsIndex], order: items[schedulesIndex].order };

    return items.flatMap((item, index) => {
        if (index === automationsIndex) {
            return [];
        }

        return [index === schedulesIndex ? replacement : item];
    });
}
