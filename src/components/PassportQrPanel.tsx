import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import { Check, Copy, Download, ExternalLink, QrCode, ShieldCheck } from 'lucide-react';
import { Button } from '@/src/components/ui/button';

interface PassportQrPanelProps {
  passportId: string;
  verificationUrl: string;
  onOpenPublicView?: (url: string) => void;
  compact?: boolean;
}

export const PassportQrPanel: React.FC<PassportQrPanelProps> = ({
  passportId,
  verificationUrl,
  onOpenPublicView,
  compact = false,
}) => {
  const [pngDataUrl, setPngDataUrl] = useState<string>('');
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const renderCodes = async () => {
      try {
        const [png, svg] = await Promise.all([
          QRCode.toDataURL(verificationUrl, {
            width: 320,
            margin: 2,
            color: { dark: '#172554', light: '#FFFFFF' },
          }),
          QRCode.toString(verificationUrl, {
            type: 'svg',
            width: 320,
            margin: 2,
            color: { dark: '#172554', light: '#FFFFFF' },
          }),
        ]);
        if (active) {
          setPngDataUrl(png);
          setSvgMarkup(svg);
        }
      } catch {
        // Ignore QR generation error
      }
    };
    if (verificationUrl) {
      void renderCodes();
    }
    return () => {
      active = false;
    };
  }, [verificationUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verificationUrl);
      setCopied(true);
      toast.success('Verification QR link copied to clipboard');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Clipboard permission unavailable');
    }
  };

  const handleDownloadPng = () => {
    if (!pngDataUrl) return;
    const link = document.createElement('a');
    link.href = pngDataUrl;
    link.download = `${passportId}-qr.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${passportId}-qr.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="rounded-2xl dark:rounded-xl border border-[#D9E4F5] bg-[#FFFFFF] dark:border-[var(--mt-border)] dark:bg-[var(--mt-surface)] p-4 flex flex-col sm:flex-row items-center gap-4">
      <div className="shrink-0 p-2.5 rounded-xl bg-white border border-[#DCE6F5] shadow-xs">
        {pngDataUrl ? (
          <img
            src={pngDataUrl}
            alt={`QR verification code for Digital Evidence Passport ${passportId}`}
            className={compact ? 'h-24 w-24' : 'h-32 w-32'}
          />
        ) : (
          <div className={`${compact ? 'h-24 w-24' : 'h-32 w-32'} flex items-center justify-center text-[var(--mt-text-subtle)]`}>
            <QrCode className="h-8 w-8 animate-pulse" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 space-y-2.5 w-full">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-[var(--mt-text)] flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#4169E1] dark:text-[var(--mt-accent)]" />
              Unique Passport QR Code
            </p>
            <p className="font-mono text-[11px] text-[var(--mt-accent-text)] mt-0.5">{passportId}</p>
          </div>
        </div>

        <p className="text-[11px] text-[var(--mt-text-muted)] leading-relaxed">
          Scanning opens a restricted <strong>Public-Safe Verification View</strong> (verification status, transit state,
          data completeness). Full product details, batch ID, evidence files, and audit trails require authenticated sign-in.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={handleDownloadPng} disabled={!pngDataUrl}>
            <Download className="h-3.5 w-3.5" />
            PNG
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={handleDownloadSvg} disabled={!svgMarkup}>
            <Download className="h-3.5 w-3.5" />
            SVG
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={handleCopy}>
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Link'}
          </Button>
          {onOpenPublicView && (
            <Button type="button" size="sm" variant="ghost" onClick={() => onOpenPublicView(verificationUrl)}>
              <ExternalLink className="h-3.5 w-3.5" />
              Public QR View
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
