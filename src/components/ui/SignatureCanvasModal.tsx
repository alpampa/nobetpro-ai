import React, { useRef, useState, useEffect } from 'react';
import { Eraser, Check, Upload, Trash2, Edit3 } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';
import { cleanSignatureBackground } from '../../lib/utils';

interface SignatureCanvasModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  initialSignature?: string; // base64
  onSave: (base64Signature: string) => void;
}

export const SignatureCanvasModal: React.FC<SignatureCanvasModalProps> = ({
  isOpen,
  onClose,
  title,
  initialSignature,
  onSave,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(initialSignature || null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        initCanvas();
      }, 100);
    }
  }, [isOpen]);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas dimensions
    canvas.width = canvas.parentElement?.clientWidth || 450;
    canvas.height = 180;

    // Transparent canvas background & stroke settings
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#0f172a'; // slate-900
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    setHasDrawn(false);
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    setIsDrawing(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.beginPath();
    ctx.moveTo(clientX - rect.left, clientY - rect.top);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;

    ctx.lineTo(clientX - rect.left, clientY - rect.top);
    ctx.stroke();
    setHasDrawn(true);
    setImagePreview(null);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const handleClear = () => {
    initCanvas();
    setImagePreview(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (evt) => {
      const base64 = evt.target?.result as string;
      const cleaned = await cleanSignatureBackground(base64);
      setImagePreview(cleaned);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSignature = async () => {
    if (imagePreview) {
      const cleaned = await cleanSignatureBackground(imagePreview);
      onSave(cleaned);
      onClose();
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) {
      alert('Lütfen tuvale imzanızı çizin veya görsel yükleyin.');
      return;
    }

    const base64 = canvas.toDataURL('image/png');
    const cleaned = await cleanSignatureBackground(base64);
    onSave(cleaned);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description="Fare veya dokunmatik ekranınız ile imzanızı çizin ya da imza görseli yükleyin."
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Canvas & Image Container */}
        <div className="relative border-2 border-dashed border-slate-300 rounded-2xl bg-white p-2 overflow-hidden shadow-inner">
          {imagePreview ? (
            <div className="relative h-44 flex flex-col items-center justify-center bg-slate-50 rounded-xl">
              <img src={imagePreview} alt="Yüklenen İmza" className="max-h-[154px] object-contain" />
              <button
                onClick={() => setImagePreview(null)}
                className="absolute top-2 right-2 text-xs text-rose-600 bg-rose-50 hover:bg-rose-100 p-1.5 rounded-lg flex items-center gap-1 font-bold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Görseli Sil
              </button>
            </div>
          ) : (
            <div className="relative">
              <canvas
                ref={canvasRef}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="w-full h-44 cursor-crosshair rounded-xl touch-none bg-white"
              />
              <span className="absolute bottom-2 right-3 text-[10px] font-bold text-slate-400 select-none pointer-events-none flex items-center gap-1">
                <Edit3 className="w-3 h-3" /> Dijital İmza Alanı
              </span>
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <Button
              onClick={handleClear}
              variant="outline"
              size="sm"
              icon={<Eraser className="w-4 h-4 text-slate-500" />}
            >
              Temizle
            </Button>

            <label className="cursor-pointer">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition-colors">
                <Upload className="w-3.5 h-3.5 text-indigo-600" /> Görsel Yükle
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={onClose} variant="outline" size="sm">
              Vazgeç
            </Button>
            <Button
              onClick={handleSaveSignature}
              variant="primary"
              size="sm"
              icon={<Check className="w-4 h-4" />}
            >
              İmzamı Kaydet
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
