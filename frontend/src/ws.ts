import { Client } from '@stomp/stompjs';
import { API_BASE } from './api';
import type { VisitorEventEnvelope } from './types';

export type WsConnectionStatus = 'connecting' | 'connected' | 'reconnecting';

export function buildWsUrl(apiBaseUrl: string): string {
  const trimmed = apiBaseUrl.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error('API base URL must start with http:// or https://');
  }
  const wsBase = trimmed.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  return `${wsBase}/ws`;
}

export interface StompSubscription {
  destination: string;
  onMessage: (body: string) => void;
}

export interface StompStreamOptions {
  token: string;
  subscriptions: StompSubscription[];
  onStatusChange?: (status: WsConnectionStatus) => void;
  onReconnect?: () => void;
  onAuthError?: () => void;
}

export function connectStompDestinations(options: StompStreamOptions): () => void {
  const { token, subscriptions, onStatusChange, onReconnect, onAuthError } = options;
  if (!token || subscriptions.length === 0) {
    return () => {};
  }

  let hasConnectedOnce = false;
  let disposed = false;

  onStatusChange?.('connecting');

  const client = new Client({
    brokerURL: buildWsUrl(API_BASE),
    connectHeaders: {
      Authorization: `Bearer ${token}`,
    },
    reconnectDelay: 4000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    onConnect: () => {
      if (disposed) return;
      onStatusChange?.('connected');
      if (hasConnectedOnce) {
        onReconnect?.();
      }
      hasConnectedOnce = true;

      for (const sub of subscriptions) {
        client.subscribe(sub.destination, (frame) => {
          sub.onMessage(frame.body);
        });
      }
    },
    onWebSocketClose: () => {
      if (disposed) return;
      onStatusChange?.('reconnecting');
    },
    onStompError: (frame) => {
      if (disposed) return;
      const msg = (frame.headers['message'] ?? '').toLowerCase();
      if (
        msg.includes('token') ||
        msg.includes('auth') ||
        msg.includes('expired') ||
        msg.includes('active')
      ) {
        disposed = true;
        void client.deactivate();
        onAuthError?.();
        return;
      }
      onStatusChange?.('reconnecting');
    },
  });

  client.activate();

  return () => {
    disposed = true;
    void client.deactivate();
  };
}

export interface VisitorStreamOptions {
  token: string;
  destinations: string[];
  onEvent: (event: VisitorEventEnvelope) => void;
  onStatusChange?: (status: WsConnectionStatus) => void;
  onReconnect?: () => void;
  onAuthError?: () => void;
}

export function connectVisitorStream(options: VisitorStreamOptions): () => void {
  const { token, destinations, onEvent, onStatusChange, onReconnect, onAuthError } = options;
  return connectStompDestinations({
    token,
    onStatusChange,
    onReconnect,
    onAuthError,
    subscriptions: destinations.map((destination) => ({
      destination,
      onMessage: (body) => {
        try {
          const parsed = JSON.parse(body) as VisitorEventEnvelope;
          if (parsed && parsed.payload && typeof parsed.payload.id === 'number') {
            onEvent(parsed);
          }
        } catch {
          // ignore malformed frames; REST remains source of truth
        }
      },
    })),
  });
}
