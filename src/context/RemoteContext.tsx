import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  createRoomCredentials,
  generateToken,
  openRemoteChannel,
  type RemoteCommandType,
  type RemoteConnectionStatus,
  type RemoteMessage,
  type RemoteRoomCredentials,
  type RemoteSessionSnapshot,
  type RemoteTransport,
} from '../services/remoteControl';

export type RemoteCommandHandler = (
  command: RemoteCommandType
) => { ok: boolean; message?: string };

interface RemoteContextValue {
  isHostActive: boolean;
  credentials: RemoteRoomCredentials | null;
  status: RemoteConnectionStatus;
  connectedDeviceName: string | null;
  failedAttempts: number;
  startHostRoom: () => RemoteRoomCredentials;
  regenerateHostCredentials: () => RemoteRoomCredentials;
  endHostRoom: () => void;
  publishState: (snapshot: RemoteSessionSnapshot) => void;
  publishPreviewFrame: (frameDataUrl: string) => void;
  registerCommandHandler: (handler: RemoteCommandHandler | null) => void;
}

const RemoteContext = createContext<RemoteContextValue | null>(null);

const MAX_PIN_ATTEMPTS = 5;

export const RemoteProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [credentials, setCredentials] = useState<RemoteRoomCredentials | null>(null);
  const [status, setStatus] = useState<RemoteConnectionStatus>('disconnected');
  const [connectedDeviceName, setConnectedDeviceName] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);

  const transportRef = useRef<RemoteTransport | null>(null);
  const authorizedTokenRef = useRef<string | null>(null);
  const seenCommandIdsRef = useRef<Set<string>>(new Set());
  const latestSnapshotRef = useRef<RemoteSessionSnapshot | null>(null);
  const commandHandlerRef = useRef<RemoteCommandHandler | null>(null);
  const credentialsRef = useRef<RemoteRoomCredentials | null>(null);
  const failedAttemptsRef = useRef(0);

  credentialsRef.current = credentials;
  failedAttemptsRef.current = failedAttempts;

  const closeCurrentTransport = useCallback(() => {
    if (transportRef.current) {
      transportRef.current.close();
      transportRef.current = null;
    }
    authorizedTokenRef.current = null;
    seenCommandIdsRef.current.clear();
  }, []);

  const setupHostTransport = useCallback(
    (creds: RemoteRoomCredentials) => {
      closeCurrentTransport();
      setStatus('waiting');
      setConnectedDeviceName(null);
      setFailedAttempts(0);

      const handleMessage = (msg: RemoteMessage) => {
        const activeCreds = credentialsRef.current;
        if (!activeCreds || !transportRef.current) return;

        if (msg.type === 'join_request') {
          if (Date.now() > activeCreds.expiresAt) {
            void transportRef.current.send({
              type: 'join_ack',
              requestId: msg.requestId,
              ok: false,
              error: 'This room has expired. Ask the host to regenerate credentials.',
            });
            return;
          }

          if (failedAttemptsRef.current >= MAX_PIN_ATTEMPTS) {
            void transportRef.current.send({
              type: 'join_ack',
              requestId: msg.requestId,
              ok: false,
              error: 'Too many invalid PIN attempts. Host must regenerate room PIN.',
            });
            return;
          }

          if (msg.roomNumber !== activeCreds.roomNumber || msg.pin !== activeCreds.roomPin) {
            const nextFails = failedAttemptsRef.current + 1;
            setFailedAttempts(nextFails);
            void transportRef.current.send({
              type: 'join_ack',
              requestId: msg.requestId,
              ok: false,
              error: `Invalid Room PIN (${MAX_PIN_ATTEMPTS - nextFails} attempts left).`,
            });
            return;
          }

          const token = generateToken();
          authorizedTokenRef.current = token;
          setConnectedDeviceName(msg.deviceName || 'Smartphone Controller');
          setStatus('connected');

          void transportRef.current.send({
            type: 'join_ack',
            requestId: msg.requestId,
            ok: true,
            sessionToken: token,
            state: latestSnapshotRef.current || undefined,
          });
          return;
        }

        if (msg.type === 'command') {
          if (!authorizedTokenRef.current || msg.sessionToken !== authorizedTokenRef.current) {
            void transportRef.current.send({
              type: 'command_ack',
              commandId: msg.commandId,
              ok: false,
              message: 'Unauthorized controller.',
            });
            return;
          }

          if (seenCommandIdsRef.current.has(msg.commandId)) {
            void transportRef.current.send({
              type: 'command_ack',
              commandId: msg.commandId,
              ok: true,
              message: 'Command already processed.',
            });
            return;
          }
          seenCommandIdsRef.current.add(msg.commandId);
          setStatus('active');

          const handler = commandHandlerRef.current;
          if (!handler) {
            void transportRef.current.send({
              type: 'command_ack',
              commandId: msg.commandId,
              ok: false,
              message: 'Laptop is not on the Capture screen yet.',
            });
            return;
          }

          const result = handler(msg.command);
          void transportRef.current.send({
            type: 'command_ack',
            commandId: msg.commandId,
            ok: result.ok,
            message: result.message,
          });
        }
      };

      transportRef.current = openRemoteChannel(creds.roomNumber, handleMessage);
    },
    [closeCurrentTransport]
  );

  const startHostRoom = useCallback(() => {
    setStatus('creating');
    const creds = createRoomCredentials(credentialsRef.current?.roomNumber);
    setCredentials(creds);
    setupHostTransport(creds);
    return creds;
  }, [setupHostTransport]);

  const regenerateHostCredentials = useCallback(() => {
    if (transportRef.current) {
      void transportRef.current.send({
        type: 'room_ended',
        reason: 'Host regenerated room credentials.',
      });
    }
    return startHostRoom();
  }, [startHostRoom]);

  const endHostRoom = useCallback(() => {
    if (transportRef.current) {
      void transportRef.current.send({
        type: 'room_ended',
        reason: 'Host ended the room.',
      });
    }
    closeCurrentTransport();
    setCredentials(null);
    setConnectedDeviceName(null);
    setStatus('disconnected');
    setFailedAttempts(0);
  }, [closeCurrentTransport]);

  const publishState = useCallback((snapshot: RemoteSessionSnapshot) => {
    latestSnapshotRef.current = snapshot;
    if (transportRef.current) {
      void transportRef.current.send({
        type: 'state_update',
        state: snapshot,
      });
    }
  }, []);

  const publishPreviewFrame = useCallback((frameDataUrl: string) => {
    const token = authorizedTokenRef.current;
    if (!token || !transportRef.current) return;
    void transportRef.current.send({
      type: 'preview_frame',
      sessionToken: token,
      frame: frameDataUrl,
      ts: Date.now(),
    });
  }, []);

  const registerCommandHandler = useCallback(
    (handler: RemoteCommandHandler | null) => {
      commandHandlerRef.current = handler;
    },
    []
  );

  useEffect(() => {
    return () => {
      closeCurrentTransport();
    };
  }, [closeCurrentTransport]);

  return (
    <RemoteContext.Provider
      value={{
        isHostActive: Boolean(credentials),
        credentials,
        status,
        connectedDeviceName,
        failedAttempts,
        startHostRoom,
        regenerateHostCredentials,
        endHostRoom,
        publishState,
        publishPreviewFrame,
        registerCommandHandler,
      }}
    >
      {children}
    </RemoteContext.Provider>
  );
};

export function useRemote(): RemoteContextValue {
  const ctx = useContext(RemoteContext);
  if (!ctx) {
    throw new Error('useRemote must be used inside RemoteProvider');
  }
  return ctx;
}
