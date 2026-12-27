import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Play,
  RotateCcw,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useBooth } from '../../context/BoothContext';
import {
  generateToken,
  openRemoteChannel,
  type RemoteCommandType,
  type RemoteMessage,
  type RemoteSessionSnapshot,
  type RemoteTransport,
} from '../../services/remoteControl';

export const RemoteControllerPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { settings } = useBooth();

  const initialRoom = (searchParams.get('room') || '').replace(/\D/g, '').slice(0, 6);
  const [roomNumber, setRoomNumber] = useState(initialRoom);
  const [pin, setPin] = useState('');
  const [connState, setConnState] = useState<
    'idle' | 'connecting' | 'connected' | 'disconnected' | 'ended'
  >('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [feedback, setFeedback] = useState('');
  const [sending, setSending] = useState(false);
  const [sessionState, setSessionState] = useState<RemoteSessionSnapshot | null>(null);
  const [livePreviewFrame, setLivePreviewFrame] = useState<string | null>(null);
  const [lastFrameAt, setLastFrameAt] = useState<number>(0);

  const transportRef = useRef<RemoteTransport | null>(null);
  const sessionTokenRef = useRef<string | null>(null);
  const pendingReqIdRef = useRef<string | null>(null);
  const pendingCmdIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      transportRef.current?.close();
    };
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoom = roomNumber.replace(/\D/g, '').slice(0, 6);
    const cleanPin = pin.replace(/\D/g, '').slice(0, 6);
    if (cleanRoom.length !== 6 || cleanPin.length !== 6) {
      setErrorMsg('Enter both a 6-digit Room Number and a 6-digit PIN.');
      return;
    }

    setErrorMsg('');
    setFeedback('');
    setConnState('connecting');
    transportRef.current?.close();

    const reqId = generateToken();
    pendingReqIdRef.current = reqId;

    const transport = openRemoteChannel(cleanRoom, (msg: RemoteMessage) => {
      if (msg.type === 'join_ack' && msg.requestId === pendingReqIdRef.current) {
        pendingReqIdRef.current = null;
        if (msg.ok && msg.sessionToken) {
          sessionTokenRef.current = msg.sessionToken;
          if (msg.state) setSessionState(msg.state);
          setConnState('connected');
          setErrorMsg('');
        } else {
          setConnState('idle');
          setErrorMsg(msg.error || 'Could not join room. Check your Room Number and PIN.');
        }
        return;
      }

      if (msg.type === 'state_update') {
        setSessionState(msg.state);
        return;
      }

      if (msg.type === 'preview_frame') {
        if (sessionTokenRef.current && msg.sessionToken === sessionTokenRef.current) {
          setLivePreviewFrame(msg.frame);
          setLastFrameAt(Date.now());
        }
        return;
      }

      if (msg.type === 'command_ack' && msg.commandId === pendingCmdIdRef.current) {
        pendingCmdIdRef.current = null;
        setSending(false);
        setFeedback(msg.ok ? msg.message || 'Command confirmed.' : msg.message || 'Command rejected.');
        return;
      }

      if (msg.type === 'room_ended') {
        sessionTokenRef.current = null;
        setLivePreviewFrame(null);
        setConnState('ended');
        setErrorMsg(msg.reason || 'Host ended this remote session.');
      }
    });

    transportRef.current = transport;

    void transport.send({
      type: 'join_request',
      requestId: reqId,
      roomNumber: cleanRoom,
      pin: cleanPin,
      deviceName: /iPhone|iPad|Android/i.test(navigator.userAgent)
        ? 'Smartphone Controller'
        : 'Remote Web Controller',
    });

    // Timeout if no host responds
    window.setTimeout(() => {
      if (pendingReqIdRef.current === reqId) {
        pendingReqIdRef.current = null;
        setConnState('idle');
        setErrorMsg('No host responded. Verify the Room Number and that the laptop room is open.');
      }
    }, 8000);
  };

  const sendCommand = async (command: RemoteCommandType) => {
    if (sending || !transportRef.current || !sessionTokenRef.current) return;
    setSending(true);
    setFeedback('Sending...');
    const commandId = generateToken();
    pendingCmdIdRef.current = commandId;

    await transportRef.current.send({
      type: 'command',
      commandId,
      sessionToken: sessionTokenRef.current,
      command,
    });

    window.setTimeout(() => {
      if (pendingCmdIdRef.current === commandId) {
        pendingCmdIdRef.current = null;
        setSending(false);
        setFeedback('No response from laptop. Check connection.');
      }
    }, 4500);
  };

  const phase = sessionState?.phase || 'STANDBY';
  const isBusy = phase === 'COUNTDOWN' || phase === 'CAPTURING';

  return (
    <PastelBackdrop>
      <Navbar brandName={sessionState?.brandName || settings.brandName} />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-6">
        {connState !== 'connected' ? (
          <Card padding="lg" className="space-y-5">
            <div className="text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFE4E6] text-[#FB7185]">
                <Smartphone className="h-6 w-6" />
              </div>
              <Badge variant="coral" className="mb-2">
                Remote Receiver / Controller
              </Badge>
              <h1 className="text-2xl font-extrabold text-[#25243A]">
                Connect to Laptop
              </h1>
              <p className="mt-1 text-xs text-[#77768A]">
                Enter the 6-digit Room Number and 6-digit PIN shown on the laptop screen.
              </p>
            </div>

            <form onSubmit={handleConnect} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#25243A] mb-1.5">
                  Room Number (6 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={roomNumber}
                  onChange={(e) =>
                    setRoomNumber(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="000000"
                  className="w-full rounded-2xl border border-[#25243A]/15 bg-[#FAFAFC] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.25em] text-[#25243A] focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#25243A] mb-1.5">
                  Room PIN (6 digits)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pin}
                  onChange={(e) =>
                    setPin(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="••••••"
                  className="w-full rounded-2xl border border-[#25243A]/15 bg-[#FAFAFC] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.25em] text-[#6D28D9] focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 text-center">
                  {errorMsg}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="xl"
                disabled={connState === 'connecting'}
                className="w-full"
              >
                {connState === 'connecting' ? 'Connecting...' : 'Connect'}
              </Button>
            </form>

            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => navigate('/remote')}
              iconLeft={<ArrowLeft className="h-4 w-4" />}
            >
              Back to Role Selection
            </Button>
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Live Camera Preview from Laptop */}
            <Card padding="sm" className="overflow-hidden bg-[#181726] border-[#25243A]/20">
              <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-xl bg-black">
                {livePreviewFrame ? (
                  <img
                    src={livePreviewFrame}
                    alt="Live camera preview"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-white/70 px-4 text-center">
                    <Camera className="h-7 w-7 opacity-60" />
                    <span className="text-xs font-medium">
                      Waiting for live camera preview from laptop...
                    </span>
                  </div>
                )}

                <span
                  className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md ${
                    livePreviewFrame && Date.now() - lastFrameAt < 4000
                      ? 'bg-emerald-500/90 text-white'
                      : 'bg-black/55 text-white/85'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      livePreviewFrame && Date.now() - lastFrameAt < 4000
                        ? 'bg-white animate-pulse'
                        : 'bg-amber-300'
                    }`}
                  />
                  {livePreviewFrame && Date.now() - lastFrameAt < 4000
                    ? 'Live'
                    : 'Connecting'}
                </span>
              </div>
            </Card>

            <Card padding="md" className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="mint">
                  <Wifi className="h-3.5 w-3.5" /> Connected
                </Badge>
                <span className="font-mono text-xs font-bold text-[#77768A]">
                  Room {roomNumber}
                </span>
              </div>

              <div>
                <h1 className="text-lg font-extrabold text-[#25243A]">
                  {sessionState?.templateName || 'Waiting for Capture Screen'}
                </h1>
                <p className="text-xs text-[#77768A]">
                  {sessionState?.eventName || 'Photobooth by Encang'} ·{' '}
                  {sessionState?.captureProcedure === 'auto' ? 'Automatic' : 'Manual'}
                </p>
              </div>

              {sessionState && (
                <div className="flex items-center justify-between rounded-2xl bg-[#FAFAFC] px-4 py-2.5 border border-[#25243A]/8 text-xs font-bold text-[#25243A]">
                  <span>Progress</span>
                  <span>
                    Photo {Math.min(sessionState.activeSlotNumber, sessionState.requiredCount)} of{' '}
                    {sessionState.requiredCount}
                  </span>
                </div>
              )}
            </Card>

            {/* Touch-Friendly Mobile Controls */}
            <Card padding="lg" className="space-y-3">
              {isBusy ? (
                <div className="py-8 text-center space-y-2">
                  <div className="text-6xl font-black text-[#8B5CF6]">
                    {sessionState?.countdownValue ?? '•'}
                  </div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#77768A]">
                    {phase === 'COUNTDOWN' ? 'Countdown Active on Laptop' : 'Capturing Photo...'}
                  </p>
                </div>
              ) : phase === 'PHOTO_HOLD' ? (
                <div className="flex flex-col gap-3">
                  <Button
                    variant="primary"
                    size="xl"
                    disabled={sending}
                    onClick={() => void sendCommand('next_photo')}
                    iconRight={<ArrowRight className="h-5 w-5" />}
                    className="w-full"
                  >
                    Next Photo
                  </Button>
                  <Button
                    variant="outline"
                    size="xl"
                    disabled={sending}
                    onClick={() => void sendCommand('retake')}
                    iconLeft={<RotateCcw className="h-5 w-5" />}
                    className="w-full"
                  >
                    Retake Current Photo
                  </Button>
                </div>
              ) : phase === 'COMPLETED' ? (
                <Button
                  variant="primary"
                  size="xl"
                  disabled={sending}
                  onClick={() => void sendCommand('finish_session')}
                  iconLeft={<CheckCircle2 className="h-5 w-5" />}
                  className="w-full"
                >
                  Finish Session
                </Button>
              ) : phase === 'WAITING_FOR_NEXT' ? (
                <Button
                  variant="primary"
                  size="xl"
                  disabled={sending}
                  onClick={() => void sendCommand('capture')}
                  iconLeft={<Camera className="h-5 w-5" />}
                  className="w-full"
                >
                  Capture Next Photo
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="xl"
                  disabled={sending}
                  onClick={() => void sendCommand('start_session')}
                  iconLeft={<Play className="h-5 w-5 fill-current" />}
                  className="w-full"
                >
                  Start Session
                </Button>
              )}

              {feedback && (
                <p className="text-center text-xs font-medium text-[#77768A]">
                  {feedback}
                </p>
              )}
            </Card>

            <Button
              variant="ghost"
              size="sm"
              className="w-full text-[#77768A]"
              onClick={() => {
                transportRef.current?.close();
                sessionTokenRef.current = null;
                setConnState('disconnected');
              }}
              iconLeft={<WifiOff className="h-4 w-4" />}
            >
              Disconnect
            </Button>
          </div>
        )}
      </main>
    </PastelBackdrop>
  );
};
