/**
 * TATLI NÖBET BİLDİRİM SESİ (dosyasız)
 * ------------------------------------
 * Öğretmen, kendi nöbetinin olduğu sabah çizelgeyi açtığında kısa ve yumuşak bir
 * çan sesi çalar ("iyi nöbetler" bildirimi). Ses dosyası yoktur; Web Audio ile
 * iki tonlu bir çan üretilir → uygulama paketi büyümez ve internet gerekmez.
 *
 * DAVRANIŞ (rahatsız etmemesi için):
 *  - Günde BİR KEZ çalar (anahtar: öğretmen kimliği + tarih).
 *  - Kullanıcı "🔕" ile sesi kapatabilir (cihazda saklanır).
 *  - Tarayıcılar ilk dokunuştan önce sesi engelleyebilir; bu durumda ilk
 *    dokunuş/tuş basımında bir kez çalınır.
 */

const PLAYED_KEY = 'nobetpro_ai_chime_played_v1';
const MUTED_KEY = 'nobetpro_ai_chime_muted_v1';

/** Bugün çalınmalı mı? (daha önce çalınmadıysa ve ses kapalı değilse) */
export function shouldPlayChime(
  playedDateIso: string | null,
  todayIso: string,
  muted: boolean
): boolean {
  if (!todayIso) return false;
  if (muted) return false;
  return playedDateIso !== todayIso;
}

/** Ses kapalı mı? */
export function isChimeMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setChimeMuted(muted: boolean): void {
  try {
    if (muted) localStorage.setItem(MUTED_KEY, '1');
    else localStorage.removeItem(MUTED_KEY);
  } catch {
    /* yoksay */
  }
}

/** Bugüne kadar çalındı mı? (kayıt: "2026-09-14|ogretmenId" biçiminde) */
function readPlayed(): string | null {
  try {
    return localStorage.getItem(PLAYED_KEY);
  } catch {
    return null;
  }
}

function markPlayed(key: string, todayIso: string): void {
  try {
    localStorage.setItem(PLAYED_KEY, `${todayIso}|${key}`);
  } catch {
    /* yoksay */
  }
}

function playedToday(todayIso: string): boolean {
  const raw = readPlayed();
  return !!raw && raw.startsWith(`${todayIso}|`);
}

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioContext = audioContext || new Ctor();
    return audioContext;
  } catch {
    return null;
  }
}

/**
 * Yumuşak iki tonlu çan sesini çalar (A5 → D6, sönümlü).
 * Tarayıcı engellerse `false` döner; çağıran taraf ilk dokunuşta yeniden dener.
 */
export async function playDutyChime(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state !== 'running') await ctx.resume();
  } catch {
    return false;
  }
  if (ctx.state !== 'running') return false;

  try {
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.09; // kısık ve tatlı
    master.connect(ctx.destination);

    const notes: [number, number][] = [
      [880.0, 0], // A5
      [1174.66, 0.18], // D6
    ];
    notes.forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = now + delay;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(1, t0 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + 0.9);
    });
  } catch {
    return false;
  }
  return true;
}

/**
 * Günde bir kez çal (ana kullanım). Sesi kapatma tercihine ve "bugün çalındı"
 * kaydına saygı duyar; engellenirse ilk dokunuşta bir kez dener.
 */
export function playChimeOncePerDay(key: string, todayIso: string): void {
  if (!shouldPlayChime(playedToday(todayIso) ? todayIso : null, todayIso, isChimeMuted())) {
    return;
  }

  void playDutyChime().then((played) => {
    if (played) {
      markPlayed(key, todayIso);
      return;
    }
    // Tarayıcı sesi engelledi → ilk dokunuşta bir kez çal.
    const retry = () => {
      window.removeEventListener('pointerdown', retry);
      window.removeEventListener('keydown', retry);
      void playDutyChime().then((ok) => {
        if (ok) markPlayed(key, todayIso);
      });
    };
    window.addEventListener('pointerdown', retry, { once: true });
    window.addEventListener('keydown', retry, { once: true });
  });
}
