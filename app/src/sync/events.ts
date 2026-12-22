import { ApiError, type ApiClient } from '../api/client';
import type { SQLiteDatabase } from 'expo-sqlite';
import {
  beginLocalEventSync,
  listDeletedLocalEvents,
  listPendingLocalEvents,
  markLocalEventSyncFailure,
  markLocalEventSynced,
  removeLocalEvent,
  replaceSyncedEventsFromServer,
  type LocalEvent,
  type RemoteEvent,
} from '../db/events';

export interface SyncResult {
  synced: number;
  failed: number;
  retryable: boolean;
  message: string | null;
}

function isRetryable(error: unknown): boolean {
  if (error instanceof ApiError) {
    return error.status === 429 || error.status >= 500;
  }
  return error instanceof TypeError;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) return 'No se pudo conectar con el servidor.';
  return 'No se pudo sincronizar el evento.';
}

function eventPayload(event: LocalEvent) {
  return {
    title: event.title,
    description: event.description,
    address: event.address,
    latitude: event.latitude,
    longitude: event.longitude,
    placeId: event.placeId,
    createdAt: event.createdAt,
  };
}

export async function syncLocalEvents(
  database: SQLiteDatabase,
  api: ApiClient,
  userId: string,
): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let retryable = false;
  let stopBeforeDownload = false;
  let message: string | null = null;

  const deletedEvents = await listDeletedLocalEvents(database, userId);
  for (const event of deletedEvents) {
    try {
      await api.request<void>(`/events/${encodeURIComponent(event.id)}`, {
        method: 'DELETE',
        auth: true,
      });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        retryable = isRetryable(error);
        failed += 1;
        message = errorMessage(error);
        if (error instanceof ApiError && error.status === 401) {
          stopBeforeDownload = true;
          break;
        }
        if (retryable) break;
        continue;
      }
    }
    await removeLocalEvent(database, userId, event.id, 'deleted');
  }

  const pendingEvents = retryable || stopBeforeDownload
    ? []
    : await listPendingLocalEvents(database, userId);
  const attemptedIds = new Set(pendingEvents.map(({ id }) => id));
  for (const event of pendingEvents) {
    if (!(await beginLocalEventSync(database, userId, event))) {
      retryable = true;
      message = 'Un evento cambió antes del envío; se volverá a sincronizar.';
      break;
    }
    try {
      const remote = await api.request<RemoteEvent>(
        `/events/${encodeURIComponent(event.id)}`,
        { method: 'PUT', auth: true, body: eventPayload(event) },
      );
      if (remote.id !== event.id) {
        throw new ApiError(502, 'INVALID_RESPONSE', 'La API devolvió un evento distinto al solicitado.');
      }
      if (await markLocalEventSynced(database, userId, event, remote)) {
        synced += 1;
      } else {
        retryable = true;
        message = 'Un evento cambió durante el envío; se volverá a sincronizar.';
        break;
      }
    } catch (error) {
      const canRetry = isRetryable(error);
      const permanent =
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 401 &&
        error.status !== 429;
      await markLocalEventSyncFailure(
        database,
        userId,
        event,
        permanent ? 'error' : 'pending',
        errorMessage(error),
      );
      if (canRetry) {
        retryable = true;
        message = 'La sincronización se reintentará automáticamente.';
        break;
      }
      failed += 1;
      message = permanent
        ? 'Algunos eventos requieren corrección antes de sincronizarse.'
        : errorMessage(error);
      if (error instanceof ApiError && error.status === 401) {
        stopBeforeDownload = true;
        break;
      }
    }
  }

  if (!retryable && !stopBeforeDownload) {
    try {
      const remoteEvents = await api.request<RemoteEvent[]>('/events', { auth: true });
      if (!Array.isArray(remoteEvents)) {
        throw new ApiError(502, 'INVALID_RESPONSE', 'La API devolvió una lista inválida.');
      }
      await replaceSyncedEventsFromServer(database, userId, remoteEvents);
    } catch (error) {
      retryable = isRetryable(error);
      message = retryable
        ? 'La sincronización se reintentará automáticamente.'
        : errorMessage(error);
    }
  }

  if (!retryable) {
    const pendingAfterSync = await listPendingLocalEvents(database, userId);
    if (pendingAfterSync.some(({ id }) => !attemptedIds.has(id))) {
      retryable = true;
      message = 'Hay eventos nuevos pendientes; se reintentará automáticamente.';
    }
  }

  return { synced, failed, retryable, message };
}
