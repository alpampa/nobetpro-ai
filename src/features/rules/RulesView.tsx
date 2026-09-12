import React, { useState } from 'react';
import { Scale, ShieldCheck, Sliders, CheckCircle2, RotateCcw, Wand2 } from 'lucide-react';
import { DutyRuleConfig, SoftConstraints } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { DEFAULT_RULES, FAIRNESS_PRESETS, matchFairnessPresetId } from '../../lib/constants';
import { cn } from '../../lib/utils';

interface RulesViewProps {
  rules: DutyRuleConfig;
  onUpdateRules: (rules: DutyRuleConfig) => void;
}

export const RulesView: React.FC<RulesViewProps> = ({ rules, onUpdateRules }) => {
  const [currentRules, setCurrentRules] = useState<DutyRuleConfig>({ ...rules });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    matchFairnessPresetId(rules.soft) ?? 'custom'
  );

  const handleSave = () => {
    onUpdateRules(currentRules);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleResetDefaults = () => {
    if (confirm('Tüm kural ve kısıt ayarları varsayılan optimum değerlere sıfırlansın mı?')) {
      setCurrentRules(DEFAULT_RULES);
      setSelectedPresetId(matchFairnessPresetId(DEFAULT_RULES.soft) ?? 'custom');
      onUpdateRules(DEFAULT_RULES);
    }
  };

  /** Soft ağırlıkları günceller; sonuç bir preset ile eşleşiyorsa o preset, aksi halde "Özel" gösterilir. */
  const updateSoft = (patch: Partial<SoftConstraints>) => {
    const nextSoft = { ...currentRules.soft, ...patch };
    setCurrentRules({ ...currentRules, soft: nextSoft });
    setSelectedPresetId(matchFairnessPresetId(nextSoft) ?? 'custom');
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = FAIRNESS_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setCurrentRules({ ...currentRules, soft: { ...preset.soft } });
    setSelectedPresetId(preset.id);
  };

  const activePreset = FAIRNESS_PRESETS.find((p) => p.id === selectedPresetId);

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
          {/* Adalet Modu Preset Seçici */}
          <div className="p-3.5 rounded-2xl border border-indigo-100 bg-indigo-50/40 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-indigo-600" />
                <span className="text-xs font-bold text-slate-800">Hızlı Adalet Modu Seçiniz</span>
              </div>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide',
                  selectedPresetId === 'custom'
                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                    : 'bg-indigo-600 text-white'
                )}
              >
                {selectedPresetId === 'custom' ? 'Özel Ayarlar' : activePreset?.label}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {FAIRNESS_PRESETS.map((preset) => {
                const isActive = preset.id === selectedPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleApplyPreset(preset.id)}
                    className={cn(
                      'text-left p-2.5 rounded-xl border transition-all',
                      isActive
                        ? 'border-indigo-600 bg-white ring-1 ring-indigo-200'
                        : 'border-slate-200 bg-white/70 hover:bg-white hover:border-indigo-200'
                    )}
                  >
                    <p className={cn('text-xs font-bold', isActive ? 'text-indigo-700' : 'text-slate-800')}>
                      {preset.label}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{preset.description}</p>
                  </button>
                );
              })}
            </div>

            <p className="text-[10px] text-slate-500">
              Preset seçimi aşağıdaki ağırlıkları tek tıkla doldurur; kaydetmek için üstteki
              <b> "Kuralları Kaydet" </b> düğmesini kullanınız. Ağırlıkları elle değiştirirseniz durum
              <b> "Özel Ayarlar" </b> olarak işaretlenir.
            </p>
          </div>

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
              onChange={(e) => updateSoft({ balanceTotalDutiesWeight: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Çift Nöbet Sıra Dengesi (FIFO Queue)</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceDifficultyWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceDifficultyWeight}
              onChange={(e) => updateSoft({ balanceDifficultyWeight: parseInt(e.target.value) })}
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
              onChange={(e) => updateSoft({ balanceAreaRotationWeight: parseInt(e.target.value) })}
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
              onChange={(e) => updateSoft({ balanceFridayFairnessWeight: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Haftalık Gün Dağılımı Dengesi</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceDayDistributionWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceDayDistributionWeight}
              onChange={(e) => updateSoft({ balanceDayDistributionWeight: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-bold mb-1">
              <span className="text-slate-800">Pazartesi Nöbeti Adaleti</span>
              <span className="text-indigo-600 font-extrabold">{currentRules.soft.balanceMondayFairnessWeight} / 10</span>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={currentRules.soft.balanceMondayFairnessWeight}
              onChange={(e) => updateSoft({ balanceMondayFairnessWeight: parseInt(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/50 cursor-pointer">
            <input
              type="checkbox"
              checked={currentRules.soft.prioritizeLongestRest}
              onChange={(e) => updateSoft({ prioritizeLongestRest: e.target.checked })}
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-slate-900">En Uzun Dinlenme Süresini Önceliklendir</p>
              <p className="text-[11px] text-slate-500">
                Nöbetler arasında mümkün olan en uzun boşluk bırakılır; öğretmenin dinlenme kalitesi artırılır.
              </p>
            </div>
          </label>
        </CardContent>
      </Card>
    </div>
  );
};
