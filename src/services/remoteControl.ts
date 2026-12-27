import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type RemoteConnectionStatus =
  | 'creating'
  | 'waiting'
  | 'connected'
  | 'active'
  | 'lost'
  | 'disconnected';

export type RemoteCommandType =
  | 'start_session'
  | 'capture'
  | 'next_photo'
  | 'retake'
  | 'finish_session';

export interface RemoteSessionSnapshot {
  brandName: string;
  eventName: string;
  templateName: string;
  captureProcedure: 'auto' | 'manual';
  phase:
    | 'IDLE'
    | 'STANDBY'
    | 'COUNTDOWN'
    | 'CAPTURING'
    | 'PHOTO_HOLD'
    | 'WAITING_FOR_NEXT'
    | 'COMPLETED';
  countdownValue: number | null;
  completedSlots: number;
  requiredCount: number;
  activeSlotNumber: number;
  updatedAt: number;
}

export interface RemoteRoomCredentials {
  roomNumber: string; // exactly 6 digits
  roomPin: string; // exactly 6 digits
  createdAt: number;
  expiresAt: number;
}

export type RemoteMessage =
  | {
      type: 'join_request';
      requestId: string;
      roomNumber: string;
      pin: string;
      deviceName: string;
    }
  | {
      type: 'join_ack';
      requestId: string;
      ok: boolean;
      error?: string;
      sessionToken?: string;
      state?: RemoteSessionSnapshot;
    }
  | {
      type: 'state_update';
      state: RemoteSessionSnapshot;
    }
  | {
      type: 'command';
      commandId: string;
      sessionToken: string;
      command: RemoteCommandType;
    }
  | {
      type: 'command_ack';
      commandId: string;
      ok: boolean;
      message?: string;
    }
  | {
      type: 'preview_frame';
      sessionToken: string;
      frame: string;
      ts: number;
    }
  | {
      type: 'room_ended';
      reason?: string;
    };

const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function randomSixDigits(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(100000 + (arr[0] % 900000));
}

export function generateToken(): string {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createRoomCredentials(excludeRoomNumber?: string): RemoteRoomCredentials {
  let roomNumber = randomSixDigits();
  while (roomNumber === excludeRoomNumber) {
    roomNumber = randomSixDigits();
  }
  const now = Date.now();
  return {
    roomNumber,
    roomPin: randomSixDigits(),
    createdAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
}

export function buildRemoteJoinUrl(roomNumber: string): string {
  if (typeof window === 'undefined') return `/remote/controller?room=${roomNumber}`;
  if (window.location.protocol === 'file:') {
    return `${window.location.origin}${window.location.pathname}#/remote/controller?room=${roomNumber}`;
  }
  return `${window.location.origin}/remote/controller?room=${roomNumber}`;
}

export interface RemoteTransport {
  send: (msg: RemoteMessage) => Promise<void>;
  close: () => void;
}

/**
 * Opens a bidirectional realtime room channel.
 * Uses Supabase Realtime Broadcast when configured (cross-device Laptop <-> Phone),
 * and falls back to BroadcastChannel for local multi-tab testing when unconfigured.
 */
export function openRemoteChannel(
  roomNumber: string,
  onMessage: (msg: RemoteMessage) => void
): RemoteTransport {
  const channelName = `pb-remote-${roomNumber}`;

  if (isSupabaseConfigured && supabase) {
    const channel = supabase.channel(channelName, {
      config: { broadcast: { self: false } },
    });

    let isSubscribed = false;
    const queue: RemoteMessage[] = [];

    const sendNow = async (msg: RemoteMessage) => {
      await channel.send({
        type: 'broadcast',
        event: 'pb_msg',
        payload: msg,
      });
    };

    channel
      .on('broadcast', { event: 'pb_msg' }, ({ payload }) => {
        if (payload && typeof payload === 'object' && 'type' in payload) {
          onMessage(payload as RemoteMessage);
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          isSubscribed = true;
          while (queue.length > 0) {
            const next = queue.shift()!;
            void sendNow(next);
          }
        }
      });

    return {
      send: async (msg: RemoteMessage) => {
        if (!isSubscribed) {
          queue.push(msg);
          return;
        }
        await sendNow(msg);
      },
      close: () => {
        queue.length = 0;
        void supabase?.removeChannel(channel);
      },
    };
  }

  // Local fallback for same-browser/multi-tab testing when Supabase isn't configured
  const bc = new BroadcastChannel(channelName);
  bc.onmessage = (event) => {
    if (event.data && typeof event.data === 'object' && 'type' in event.data) {
      onMessage(event.data as RemoteMessage);
    }
  };

  return {
    send: async (msg: RemoteMessage) => {
      bc.postMessage(msg);
    },
    close: () => {
      bc.close();
    },
  };
}
