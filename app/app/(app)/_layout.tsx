import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { NetworkStatusProvider } from '../../src/network/NetworkStatusProvider';
import { EventSyncProvider } from '../../src/sync/EventSyncProvider';
import { initializeEventDatabase } from '../../src/db/events';

export default function AppLayout() {
  return (
    <SQLiteProvider databaseName="events.db" onInit={initializeEventDatabase}>
      <NetworkStatusProvider>
        <EventSyncProvider>
          <Stack screenOptions={{ headerShown: false }} />
        </EventSyncProvider>
      </NetworkStatusProvider>
    </SQLiteProvider>
  );
}
