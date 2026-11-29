import React, { useState } from 'react';
import { RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { Modal } from './Modal';

interface ImageViewerModalProps {
  src: string;
  alt: string;
  onClose: () => void;
}

export const ImageViewerModal: React.FC<ImageViewerModalProps> = ({ src, alt, onClose }) => {
  const [scale, setScale] = useState(1);
  const [rotate, setRotate] = useState(0);

  return (
    <Modal title={alt} onClose={onClose} maxWidth="max-w-2xl">
      <div className="space-y-4">
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--sf-surface-subtle)] whitespace-nowrap shrink-0"
          >
            <ZoomOut className="w-4 h-4" /> Thu nhỏ
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, s + 0.25))}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--sf-surface-subtle)] whitespace-nowrap shrink-0"
          >
            <ZoomIn className="w-4 h-4" /> Phóng to
          </button>
          <button
            type="button"
            onClick={() => setRotate((r) => (r + 90) % 360)}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--sf-surface-subtle)] whitespace-nowrap shrink-0"
          >
            <RotateCw className="w-4 h-4" /> Xoay 90°
          </button>
        </div>

        <div className="h-[55vh] overflow-auto rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] flex items-center justify-center p-4">
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            style={{
              transform: `scale(${scale}) rotate(${rotate}deg)`,
              transition: 'transform 160ms ease',
            }}
            className="max-w-full max-h-full object-contain rounded-lg"
          />
        </div>
      </div>
    </Modal>
  );
};
