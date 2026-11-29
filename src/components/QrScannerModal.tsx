import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, ImageUp, RefreshCw } from 'lucide-react';
import type { Locale } from '../shared/types';
import { Modal } from './Modal';

export function extractInviteToken(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const joinParam = parsed.searchParams.get('join');
    if (joinParam) return joinParam.trim();
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) return segments[segments.length - 1].trim();
  } catch {
    // Not an absolute URL; check query param or path-like string
    const match = trimmed.match(/[?&]join=([^&#]+)/);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  }
  const parts = trimmed.split('/').filter(Boolean);
  return (parts[parts.length - 1] ?? trimmed).trim();
}

interface QrScannerModalProps {
  locale: Locale;
  onDetected: (token: string) => void;
  onClose: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  locale,
  onDetected,
  onClose,
}) => {
  const isEn = locale === 'en';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'error'>('starting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleDecodedRaw = useCallback(
    (raw: string) => {
      const token = extractInviteToken(raw);
      if (!token) {
        setScanError(
          isEn ? 'QR code does not contain a valid invite token.' : 'Mã QR không chứa mã mời hợp lệ.'
        );
        return;
      }
      stopCamera();
      onDetected(token);
    },
    [isEn, onDetected, stopCamera]
  );

  useEffect(() => {
    let cancelled = false;
    let timerId: number | null = null;

    const startCamera = async () => {
      stopCamera();
      setCameraState('starting');
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          isEn
            ? 'This browser does not support live camera access. Upload a QR photo or enter the code below.'
            : 'Trình duyệt không hỗ trợ mở camera trực tiếp. Bạn có thể chọn ảnh QR hoặc nhập mã bên dưới.'
        );
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode } },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCameraState('active');

        timerId = window.setInterval(() => {
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (!v || !canvas || v.readyState < 2 || v.videoWidth === 0 || v.videoHeight === 0) {
            return;
          }
          const maxDim = 640;
          const scale = Math.min(1, maxDim / Math.max(v.videoWidth, v.videoHeight));
          const w = Math.max(1, Math.round(v.videoWidth * scale));
          const h = Math.max(1, Math.round(v.videoHeight * scale));
          if (canvas.width !== w) canvas.width = w;
          if (canvas.height !== h) canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const code = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
          if (code?.data) {
            if (timerId !== null) window.clearInterval(timerId);
            handleDecodedRaw(code.data);
          }
        }, 160);
      } catch (err) {
        if (cancelled) return;
        setCameraState('error');
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError(
            isEn
              ? 'Camera permission was denied. Allow camera access or upload a QR photo / paste the invite link below.'
              : 'Chưa cấp quyền dùng camera. Hãy cho phép camera hoặc chọn ảnh QR / dán mã mời bên dưới.'
          );
        } else {
          setCameraError(
            isEn
              ? 'Could not open camera on this device. You can upload a QR image or paste the invite code below.'
              : 'Không thể mở camera trên thiết bị này. Bạn có thể tải ảnh QR hoặc nhập mã mời bên dưới.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
      stopCamera();
    };
  }, [facingMode, handleDecodedRaw, isEn, stopCamera]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const code = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
        if (code?.data) {
          handleDecodedRaw(code.data);
        } else {
          setScanError(
            isEn
              ? 'No QR code found in the selected image. Try a clearer photo.'
              : 'Không tìm thấy mã QR trong ảnh vừa chọn. Hãy thử ảnh rõ nét hơn.'
          );
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setScanError(isEn ? 'Could not read image file.' : 'Không đọc được tệp ảnh.');
    };
    img.src = url;
  };

  return (
    <Modal
      title={isEn ? 'Scan Project Invite QR' : 'Quét mã QR tham gia dự án'}
      onClose={() => {
        stopCamera();
        onClose();
      }}
    >
      <div className="space-y-4">
        <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] flex items-center justify-center border border-[var(--sf-border)]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraState === 'active' ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === 'active' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <div className="w-48 h-48 sm:w-56 sm:h-56 rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          )}

          {cameraState === 'starting' && (
            <div className="text-center text-white/90 px-4 space-y-2">
              <Camera className="w-8 h-8 mx-auto opacity-80" />
              <p className="text-sm">
                {isEn ? 'Starting camera...' : 'Đang khởi động camera...'}
              </p>
            </div>
          )}

          {cameraState === 'error' && (
            <div className="text-center text-white/90 px-5 py-4 space-y-2">
              <Camera className="w-8 h-8 mx-auto opacity-75" />
              <p className="text-xs sm:text-sm leading-relaxed">{cameraError}</p>
            </div>
          )}

          {cameraState === 'active' && (
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              aria-label={isEn ? 'Switch camera' : 'Đổi camera'}
              className="absolute bottom-3 right-3 min-h-[40px] px-3 rounded-xl bg-black/60 text-white text-xs font-semibold hover:bg-black/75 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {isEn ? 'Flip' : 'Đổi cam'}
            </button>
          )}
        </div>

        <p className="text-xs text-[var(--sf-muted)] text-center">
          {isEn
            ? 'Point your phone camera at the project invite QR code to join automatically.'
            : 'Đưa camera điện thoại vào mã QR mời tham gia dự án để hệ thống tự động nhận diện.'}
        </p>

        {scanError && (
          <p role="alert" className="text-xs text-[var(--sf-neg)] text-center font-medium">
            {scanError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] text-sm font-semibold text-[var(--sf-ink)] hover:brightness-95 inline-flex items-center justify-center gap-2"
          >
            <ImageUp className="w-4 h-4" />
            {isEn ? 'Upload or Capture QR Photo' : 'Chọn ảnh QR từ máy / Chụp ảnh'}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleDecodedRaw(manualInput);
          }}
          className="pt-3 border-t border-[var(--sf-border)] flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder={
              isEn
                ? 'Or paste invite code/link (sample: phuquoc-2027-invite)'
                : 'Hoặc nhập mã / dán link mời (thử: phuquoc-2027-invite)'
            }
            className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] text-sm"
          />
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold whitespace-nowrap shrink-0"
          >
            {isEn ? 'Check' : 'Kiểm tra'}
          </button>
        </form>
      </div>
    </Modal>
  );
};
