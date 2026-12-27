import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Laptop, Smartphone, Wifi } from 'lucide-react';
import { PastelBackdrop } from '../../components/ui/PastelBackdrop';
import { Navbar } from '../../components/layout/Navbar';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { useBooth } from '../../context/BoothContext';

export const RemoteRoleSelectPage: React.FC = () => {
  const navigate = useNavigate();
  const { settings } = useBooth();

  return (
    <PastelBackdrop>
      <Navbar brandName={settings.brandName} />

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-8 text-center">
        <Badge variant="lavender" className="mb-3">
          <Wifi className="h-3.5 w-3.5" /> Remote Mode · Select Role
        </Badge>
        <h1 className="text-2xl sm:text-4xl font-extrabold text-[#25243A]">
          Choose This Device&apos;s Role
        </h1>
        <p className="mt-2 max-w-lg text-sm text-[#77768A]">
          Select <strong>Host / Transmitter</strong> on the laptop connected to the camera, and{' '}
          <strong>Remote Receiver / Controller</strong> on your smartphone.
        </p>

        <div className="mt-8 grid w-full grid-cols-1 gap-5 sm:grid-cols-2 text-left">
          <Card
            padding="lg"
            onClick={() => navigate('/remote/host')}
            className="flex flex-col justify-between gap-5 cursor-pointer transition-all hover:border-[#8B5CF6] hover:-translate-y-0.5"
          >
            <div className="space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EDE9FE] text-[#8B5CF6]">
                <Laptop className="h-6 w-6" />
              </div>
              <div>
                <Badge variant="lavender" className="mb-2">Laptop · Main Station</Badge>
                <h2 className="text-xl font-extrabold text-[#25243A]">
                  Host / Transmitter
                </h2>
                <p className="mt-1.5 text-xs text-[#77768A] leading-relaxed">
                  Create a new remote room, display the 6-digit Room Number, 6-digit PIN, and QR code. Keeps camera, live preview, autofocus, and storage on this laptop.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              className="w-full"
              iconRight={<ArrowRight className="h-4 w-4" />}
            >
              Start as Host
            </Button>
          </Card>

          <Card
            padding="lg"
            onClick={() => navigate('/remote/controller')}
            className="flex flex-col justify-between gap-5 cursor-pointer transition-all hover:border-[#FB7185] hover:-translate-y-0.5"
          >
            <div className="space-y-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFE4E6] text-[#FB7185]">
                <Smartphone className="h-6 w-6" />
              </div>
              <div>
                <Badge variant="coral" className="mb-2">Smartphone · Remote</Badge>
                <h2 className="text-xl font-extrabold text-[#25243A]">
                  Remote Receiver / Controller
                </h2>
                <p className="mt-1.5 text-xs text-[#77768A] leading-relaxed">
                  Join an existing laptop room using the 6-digit Room Number and 6-digit PIN, or scan the QR code displayed on the laptop.
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full"
              iconRight={<ArrowRight className="h-4 w-4" />}
            >
              Join as Controller
            </Button>
          </Card>
        </div>

        <Button
          variant="ghost"
          size="sm"
          className="mt-6"
          onClick={() => navigate('/')}
          iconLeft={<ArrowLeft className="h-4 w-4" />}
        >
          Back to Home
        </Button>
      </main>
    </PastelBackdrop>
  );
};
