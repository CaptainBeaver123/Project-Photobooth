import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Calendar, Clock, Download, Sparkles } from 'lucide-react';
import { PastelBackdrop } from '../components/ui/PastelBackdrop';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { LoadingSpinner } from '../components/ui/LoadingSpinner';
import { getPhotoByToken } from '../services/storage';
import type { PhotoSessionRecord } from '../types/photobooth';

export const SharePage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [record, setRecord] = useState<PhotoSessionRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    getPhotoByToken(token)
      .then((res) => setRecord(res))
      .finally(() => setLoading(false));
  }, [token]);

  const handleDownload = () => {
    if (!record) return;
    const ext = record.fileType === 'image/jpeg' ? 'jpg' : 'png';
    const link = document.createElement('a');
    link.href = record.imageDataUrl;
    link.download = `photobooth-andra-${record.sharingToken.slice(0, 8)}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <PastelBackdrop>
      <header className="w-full border-b border-[#25243A]/6 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
          <Link to="/">
            <BrandLogo size="sm" />
          </Link>
          <Badge variant="lavender">
            <Sparkles className="h-3 w-3" /> Photo Keepsake
          </Badge>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-8">
        {loading ? (
          <LoadingSpinner label="Loading your photo..." />
        ) : !record ? (
          <Card className="w-full text-center">
            <h1 className="text-xl font-bold text-[#25243A]">Photo Not Found</h1>
            <p className="mt-2 text-sm text-[#77768A]">
              This sharing link may have expired or is invalid.
            </p>
            <Link to="/" className="mt-5 inline-block">
              <Button variant="primary">Open Photobooth</Button>
            </Link>
          </Card>
        ) : (
          <Card className="w-full flex flex-col items-center text-center gap-4">
            {record.eventName && (
              <Badge variant="coral">{record.eventName}</Badge>
            )}
            <h1 className="text-xl font-extrabold text-[#25243A]">
              {record.caption || record.templateName}
            </h1>

            <div className="w-full flex justify-center rounded-2xl bg-[#FAFAFC] p-3 border border-[#25243A]/8">
              <img
                src={record.imageDataUrl}
                alt="Shared photobooth keepsake"
                className="max-h-[60vh] w-auto rounded-xl shadow-md"
              />
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[#77768A]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(record.createdAt).toLocaleDateString()}
              </span>
              {record.expiresAt && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" />
                  Expires {new Date(record.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>

            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={handleDownload}
              iconLeft={<Download className="h-4 w-4" />}
            >
              Download Photo
            </Button>
          </Card>
        )}
      </main>
    </PastelBackdrop>
  );
};
