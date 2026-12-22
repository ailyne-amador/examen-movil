import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { NetworkStatusProvider } from '../../src/network/NetworkStatusProvider';
import { EventSyncProvider } from '../../src/sync/EventSyncProvider';
import { initializeEventDatabase } from '../../src/db/events';
import { colors } from '../../src/theme/tokens';

export default function AppLayout() {
  return (
    <SQLiteProvider databaseName="events.db" onInit={initializeEventDatabase}>
      <NetworkStatusProvider>
        <EventSyncProvider>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.paper },
            }}
          />
        </EventSyncProvider>
      </NetworkStatusProvider>
    </SQLiteProvider>
  );
}
