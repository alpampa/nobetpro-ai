import React, { useState } from 'react';
import { Scale, ShieldCheck, Sliders, CheckCircle2, RotateCcw } from 'lucide-react';
import { DutyRuleConfig } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { DEFAULT_RULES } from '../../lib/constants';

interface RulesViewProps {
  rules: DutyRuleConfig;
  onUpdateRules: (rules: DutyRuleConfig) => void;
}

export const RulesView: React.FC<RulesViewProps> = ({ rules, onUpdateRules }) => {
  const [currentRules, setCurrentRules] = useState<DutyRuleConfig>({ ...rules });
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleSave = () => {
    onUpdateRules(currentRules);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleResetDefaults = () => {
    if (confirm('Tüm kural ve kısıt ayarları varsayılan optimum değerlere sıfırlansın mı?')) {
      setCurrentRules(DEFAULT_RULES);
      onUpdateRules(DEFAULT_RULES);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Scale className="w-7 h-7 text-indigo-600" />
            <span>Kural & Kısıt Yapılandırması</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Kısıt tabanlı optimizasyon motorunun öncelik ve sınır parametreleri.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button onClick={handleResetDefaults} variant="outline" size="sm" icon={<RotateCcw className="w-3.5 h-3.5" />}>
            Varsayılana Dön
          </Button>
          <Button onClick={handleSave} variant="primary" size="sm" icon={<CheckCircle2 className="w-4 h-4" />}>
            {savedSuccess ? 'Kaydedildi!' : 'Kuralları Kaydet'}
          </Button>
        </div>
      </div>

      {/* Hard Constraints Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-rose-600" />
            <div>
              <CardTitle>Kesin Kısıtlar (Hard Constraints)</CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Bu kurallar asla ihlal edilmez; ihlal eden öğretmenler göreve uygun kabul edilmez.
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.hard.preventOnLeave}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  hard: { ...currentRules.hard, preventOnLeave: e.target.checked },
                })
              }
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">İzinli ve Raporlu Öğretmen Engeli</p>
              <p className="text-[11px] text-slate-500">
                Resmî izin veya sağlık raporu tanımlanmış günlerde öğretmene asla nöbet yazılmaz.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.hard.preventOnExempt}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  hard: { ...currentRules.hard, preventOnExempt: e.target.checked },
                })
              }
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">Muafiyet Koruması</p>
              <p className="text-[11px] text-slate-500">
                Süt izni, rehberlik, sağlık raporu vb. aktif muafiyeti bulunan öğretmenler nöbetten muaf tutulur.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.hard.preventOnUnavailableDays}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  hard: { ...currentRules.hard, preventOnUnavailableDays: e.target.checked },
                })
              }
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">Kapalı Günlere Nöbet Yazılmaması</p>
              <p className="text-[11px] text-slate-500">
                Öğretmenin haftalık uygunluk matrisinde "Uygun Değil" seçilmiş günlerine görev atanmaz.
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.hard.preventConsecutiveDays}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  hard: { ...currentRules.hard, preventConsecutiveDays: e.target.checked },
                })
              }
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">Ardışık Gün Nöbet Yasağı</p>
              <p className="text-[11px] text-slate-500">
                Bir öğretmen üst üste iki gün nöbet tutamaz (Minimum dinlenme aralığı uygulanır).
              </p>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.hard.enforceFixedBlockOnly}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  hard: { ...currentRules.hard, enforceFixedBlockOnly: e.target.checked },
                })
              }
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">Sabit Blok Uyum Zorunluluğu</p>
              <p className="text-[11px] text-slate-500">
                Sabit bloğu olan öğretmen (örn: Okul Öncesi, Özel Eğitim) sadece kendi bloğundaki alanlara atanabilir.
              </p>
            </div>
          </label>
        </CardContent>
      </Card>

      {/* Soft Constraints Card */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sliders className="w-5 h-5 text-indigo-600" />
            <div>
              <CardTitle>Optimizasyon Ağırlıkları (Soft Constraints)</CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Dağıtım motorunun adalet skoru hesaplamasında kullandığı katsayılar (1: Düşük, 10: En Yüksek).
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Toplam Nöbet Sayısı Dengesi</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceTotalDutiesWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceTotalDutiesWeight}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  soft: { ...currentRules.soft, balanceTotalDutiesWeight: parseInt(e.target.value) },
                })
              }
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Zorluk Puanı Dengesi (Ağırlıklı Yük)</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceDifficultyWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceDifficultyWeight}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  soft: { ...currentRules.soft, balanceDifficultyWeight: parseInt(e.target.value) },
                })
              }
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Alan Rotasyonu (Farklı Alanlarda Görevlendirme)</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceAreaRotationWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceAreaRotationWeight}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  soft: { ...currentRules.soft, balanceAreaRotationWeight: parseInt(e.target.value) },
                })
              }
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Cuma Nöbeti Adaleti</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceFridayFairnessWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceFridayFairnessWeight}
              onChange={(e) =>
                setCurrentRules({
                  ...currentRules,
                  soft: { ...currentRules.soft, balanceFridayFairnessWeight: parseInt(e.target.value) },
                })
              }
              className="w-full accent-indigo-600"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
