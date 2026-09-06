import React, { useState } from 'react';
import {
  Mail,
  Send,
  Users,
  Copy,
  Check,
  Filter,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { Teacher, SchoolProfile } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

interface TeacherEmailAnnouncementModalProps {
  isOpen: boolean;
  onClose: () => void;
  school: SchoolProfile;
  teachers: Teacher[];
  onEmailsSent?: (count: number, recipientNames: string[]) => void;
}

export const TeacherEmailAnnouncementModal: React.FC<TeacherEmailAnnouncementModalProps> = ({
  isOpen,
  onClose,
  school,
  teachers,
  onEmailsSent,
}) => {
  const [targetFilter, setTargetFilter] = useState<'all' | 'teachers' | 'principals' | 'custom'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>(
    teachers.filter((t) => t.active && t.email?.includes('@')).map((t) => t.id)
  );
  const [subject, setSubject] = useState(`[${school.okulAdi}] Önemli Duyuru & Bilgilendirme`);
  const [message, setMessage] = useState(
    `Sayın Öğretmenlerimiz,\n\n` +
    `${school.okulAdi} idaresi tarafından yapılan genel bilgilendirme metni aşağıdadır:\n\n` +
    `[Duyuru metninizi buraya yazınız]\n\n` +
    `İyi çalışmalar dileriz.\n${school.okulAdi} Müdürlüğü`
  );
  const [copied, setCopied] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Filtre değişimi
  const handleFilterChange = (filter: 'all' | 'teachers' | 'principals' | 'custom') => {
    setTargetFilter(filter);
    const valid = teachers.filter((t) => t.active && t.email?.includes('@'));
    if (filter === 'all') {
      setSelectedIds(valid.map((t) => t.id));
    } else if (filter === 'teachers') {
      setSelectedIds(valid.filter((t) => t.role === 'Öğretmen').map((t) => t.id));
    } else if (filter === 'principals') {
      setSelectedIds(valid.filter((t) => t.role === 'Müdür Yardımcısı').map((t) => t.id));
    }
  };

  const handleToggle = (id: string) => {
    setTargetFilter('custom');
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleCopyEmails = () => {
    const list = teachers
      .filter((t) => selectedIds.includes(t.id) && t.email)
      .map((t) => t.email)
      .join('; ');

    if (!list) return;
    navigator.clipboard.writeText(list);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Toplu Mailto BCC
  const generateMailtoUrl = () => {
    const bccList = teachers
      .filter((t) => selectedIds.includes(t.id) && t.email)
      .map((t) => t.email)
      .join(',');

    return `mailto:?bcc=${encodeURIComponent(bccList)}&subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(message)}`;
  };

  const handleSend = () => {
    const names = teachers.filter((t) => selectedIds.includes(t.id)).map((t) => t.name);
    if (onEmailsSent) {
      onEmailsSent(selectedIds.length, names);
    }
    setCompleted(true);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Öğretmenlere Toplu E-Posta / Duyuru Gönder"
      description={`${school.okulAdi} • Kadrodaki öğretmenlere resmi duyuru veya bilgilendirme iletin.`}
      maxWidth="4xl"
    >
      <div className="space-y-5">
        {completed ? (
          <div className="text-center py-8 space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Toplu E-Posta İletimi Hazırlandı
              </h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                <b>{selectedIds.length} öğretmene</b> yönelik duyuru taslağı oluşturuldu ve işlem günlüğüne kaydedildi.
              </p>
            </div>
            <Button
              onClick={() => {
                setCompleted(false);
                onClose();
              }}
              variant="primary"
              size="md"
            >
              Tamam
            </Button>
          </div>
        ) : (
          <>
            {/* Hedef Kitle Filtre Butonları */}
            <div className="flex items-center gap-2 flex-wrap pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-500 mr-2 flex items-center gap-1">
                <Filter className="w-3.5 h-3.5" /> Hedef Kitle:
              </span>
              <button
                onClick={() => handleFilterChange('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  targetFilter === 'all'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Tüm Kadro ({teachers.filter((t) => t.email).length})
              </button>
              <button
                onClick={() => handleFilterChange('teachers')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  targetFilter === 'teachers'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Sadece Öğretmenler ({teachers.filter((t) => t.role === 'Öğretmen' && t.email).length})
              </button>
              <button
                onClick={() => handleFilterChange('principals')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  targetFilter === 'principals'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Müdür Yardımcıları ({teachers.filter((t) => t.role === 'Müdür Yardımcısı' && t.email).length})
              </button>
            </div>

            {/* Konu ve Mesaj Alanları */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  E-Posta Konusu
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Duyuru Metni
                </label>
                <textarea
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full p-3 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-sans leading-relaxed"
                />
              </div>
            </div>

            {/* Seçili Alıcı Listesi Mini Önizleme */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500">
                <span>Alıcı Listesi ({selectedIds.length} Seçili)</span>
                <button
                  onClick={handleCopyEmails}
                  className="text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  <span>{copied ? 'Kopyalandı' : 'E-Postaları Kopyala'}</span>
                </button>
              </div>

              <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-xl">
                {teachers.map((t) => {
                  const isSel = selectedIds.includes(t.id);
                  const hasEmail = !!t.email;
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-1.5 p-1.5 rounded-lg text-[11px] cursor-pointer truncate transition-all ${
                        !hasEmail
                          ? 'opacity-40 bg-slate-200'
                          : isSel
                          ? 'bg-white font-bold text-slate-900 shadow-xs border border-indigo-100'
                          : 'text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!hasEmail}
                        checked={isSel}
                        onChange={() => handleToggle(t.id)}
                        className="w-3 h-3 text-indigo-600 rounded"
                      />
                      <span className="truncate">{t.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Alt İşlem Butonları */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-100">
              <span className="text-xs text-slate-400">
                {selectedIds.length} öğretmen seçili
              </span>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={onClose}>
                  Vazgeç
                </Button>
                <a
                  href={generateMailtoUrl()}
                  onClick={handleSend}
                  className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-4 py-2 rounded-xl transition-all shadow-sm"
                >
                  <Send className="w-4 h-4" />
                  <span>Toplu E-Posta Gönder (BCC)</span>
                </a>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
