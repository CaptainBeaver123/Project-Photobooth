import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Laptop,
  Power,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useBooth } from '../../context/BoothContext';
import { useRemote } from '../../context/RemoteContext';
import { buildRemoteJoinUrl } from '../../services/remoteControl';
import { isSupabaseConfigured } from '../../lib/supabase';

const STATUS_LABEL: Record<string, string> = {
  creating: 'Creating Room',
  waiting: 'Waiting for Receiver',
  connected: 'Receiver Connected',
  active: 'Remote Controller Active',
  lost: 'Connection Lost',
  disconnected: 'Disconnected',
};

export const RemoteHostPage: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useBooth();
  const {
    credentials,
    status,
    connectedDeviceName,
    startHostRoom,
    regenerateHostCredentials,
    endHostRoom,
  } = useRemote();

  useEffect(() => {
    if (!credentials) {
      startHostRoom();
    }
  }, [credentials, startHostRoom]);

  const joinUrl = credentials ? buildRemoteJoinUrl(credentials.roomNumber) : '';
  const isPaired = status === 'connected' || status === 'active';

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-6 sm:px-8">
        <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge variant={isPaired ? 'mint' : 'lavender'} className="mb-2">
              <Laptop className="h-3.5 w-3.5" /> Host / Transmitter · {STATUS_LABEL[status] || status}
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#25243A]">
              Pair Your Smartphone Remote
            </h1>
            <p className="text-sm text-[#77768A]">
              Scan the QR code or enter the 6-digit Room Number and PIN on your phone.
            </p>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/remote')}
            iconLeft={<ArrowLeft className="h-4 w-4" />}
          >
            Roles
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-12 items-stretch">
          {/* Credentials Card */}
          <Card className="md:col-span-7 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#FAFAFC] p-4 border border-[#25243A]/10 text-center">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#77768A]">
                    Room Number
                  </span>
                  <span className="mt-1 block font-mono text-3xl sm:text-4xl font-black tracking-[0.18em] text-[#25243A]">
                    {credentials?.roomNumber || '------'}
                  </span>
                </div>

                <div className="rounded-2xl bg-[#EDE9FE]/55 p-4 border border-[#8B5CF6]/25 text-center">
                  <span className="block text-[11px] font-bold uppercase tracking-wider text-[#6D28D9]">
                    Room PIN
                  </span>
                  <span className="mt-1 block font-mono text-3xl sm:text-4xl font-black tracking-[0.18em] text-[#6D28D9]">
                    {credentials?.roomPin || '------'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-2xl bg-[#FAFAFC] p-3.5 text-xs text-[#77768A] border border-[#25243A]/8">
                <ShieldCheck className="h-4 w-4 text-[#8B5CF6] shrink-0 mt-0.5" />
                <span>
                  The QR code contains only the Room Number — your 6-digit PIN is never placed in the URL.
                  {!isSupabaseConfigured && (
                    <strong className="block mt-1 text-amber-700">
                      Local multi-tab mode active (configure Supabase env vars for cross-device phone pairing over the internet).
                    </strong>
                  )}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 border border-[#25243A]/10">
                <div className="flex items-center gap-2.5">
                  <Smartphone
                    className={`h-5 w-5 ${isPaired ? 'text-emerald-500' : 'text-[#77768A]'}`}
                  />
                  <div>
                    <div className="text-xs font-bold text-[#25243A]">
                      {isPaired
                        ? connectedDeviceName || 'Smartphone Connected'
                        : 'Waiting for Receiver...'}
                    </div>
                    <div className="text-[11px] text-[#77768A]">
                      {STATUS_LABEL[status] || status}
                    </div>
                  </div>
                </div>
                {isPaired && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => regenerateHostCredentials()}
                iconLeft={<RefreshCw className="h-3.5 w-3.5" />}
              >
                Regenerate
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  endHostRoom();
                  navigate('/');
                }}
                iconLeft={<Power className="h-3.5 w-3.5 text-rose-500" />}
                className="text-rose-600 border-rose-200 hover:bg-rose-50"
              >
                End Room
              </Button>
              <Button
                variant="primary"
                size="lg"
                onClick={() => navigate('/booth')}
                iconRight={<ArrowRight className="h-4 w-4" />}
                className="flex-1 min-w-[200px]"
              >
                Continue to Camera Setup
              </Button>
            </div>
          </Card>

          {/* QR Code Card */}
          <Card className="md:col-span-5 flex flex-col items-center justify-center gap-4 text-center">
            <div className="rounded-3xl bg-white p-5 shadow-md border border-[#25243A]/10">
              {joinUrl && (
                <QRCodeSVG value={joinUrl} size={200} level="M" includeMargin={false} />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#25243A]">
                Scan with Smartphone
              </h2>
              <p className="mt-1 text-xs text-[#77768A]">
                Opens the Remote Controller page with Room Number pre-filled. Enter the PIN to connect.
              </p>
            </div>
          </Card>
        </div>
      </main>
    </PastelBackdrop>
  );
};
