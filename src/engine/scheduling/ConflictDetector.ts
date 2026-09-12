import { DutyAssignment, Teacher, DutyArea, HardConstraints } from '../../types';
import { isExemptOnDay } from '../../lib/exemption';

export interface ConflictCheckResult {
  level: 'none' | 'warning' | 'critical';
  message: string;
  details?: string;
}

export class ConflictDetector {
  static checkAssignment(
    targetDate: string,
    targetArea: DutyArea,
    teacher: Teacher,
    allAssignments: DutyAssignment[],
    hardRules: HardConstraints,
    currentAssignmentId?: string
  ): ConflictCheckResult {
    // 1. Öğretmen pasif mi?
    if (!teacher.active) {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Öğretmen pasif durumda.',
      };
    }

    // 2. Rol uyuşumu
    const isMdArea = targetArea.block === 'İdare' || targetArea.name.toLowerCase().includes('müdür yardımcısı');
    if (isMdArea && teacher.role !== 'Müdür Yardımcısı') {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Bu alan yalnızca Müdür Yardımcıları içindir.',
      };
    }
    if (!isMdArea && teacher.role === 'Müdür Yardımcısı') {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Müdür Yardımcısı öğretmen nöbet alanına atanamaz.',
      };
    }

    // 2.1 Anaokulu / Okul Öncesi İzolasyon Kontrolü
    const isAnaokuluArea =
      targetArea.block === 'Okul Öncesi' ||
      targetArea.block === 'Anaokulu' ||
      targetArea.name.toLowerCase().includes('anasınıfı') ||
      targetArea.name.toLowerCase().includes('okul öncesi') ||
      targetArea.name.toLowerCase().includes('anaokulu');

    const isAnaokuluTeacher =
      teacher.fixedBlock === 'Okul Öncesi' ||
      teacher.fixedBlock === 'Anaokulu' ||
      teacher.branch.toLowerCase().includes('anasınıfı') ||
      teacher.branch.toLowerCase().includes('okul öncesi') ||
      teacher.branch.toLowerCase().includes('anaokulu');

    if (isAnaokuluArea && !isAnaokuluTeacher) {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Anaokulu / Anasınıfı alanlarına sadece Okul Öncesi öğretmenleri atanabilir.',
      };
    }
    if (!isAnaokuluArea && isAnaokuluTeacher) {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Okul Öncesi öğretmenleri genel nöbet alanlarına atanamaz (kendi sınıflarında nöbet tutarlar).',
      };
    }

    // 2.2 Özel Eğitim İzolasyon Kontrolü
    const isOzelEgitimArea =
      targetArea.block === 'Özel Eğitim' ||
      targetArea.name.toLowerCase().includes('özel eğitim');

    const isOzelEgitimTeacher =
      teacher.fixedBlock === 'Özel Eğitim' ||
      teacher.branch.toLowerCase().includes('özel eğitim');

    if (isOzelEgitimArea && !isOzelEgitimTeacher) {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Özel Eğitim alanlarına sadece Özel Eğitim öğretmenleri atanabilir.',
      };
    }
    if (!isOzelEgitimArea && isOzelEgitimTeacher) {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Özel Eğitim öğretmenleri genel nöbet alanlarına atanamaz (kendi sınıflarında nöbet tutarlar).',
      };
    }

    // 3. İzin veya Rapor Kontrolü
    const leave = teacher.leaves?.find(
      (l) => targetDate >= l.startDate && targetDate <= l.endDate
    );
    if (leave) {
      return {
        level: 'critical',
        message: `Kritik Çakışma: Öğretmen bu tarihte ${leave.type}li (${leave.reason}).`,
      };
    }

    // 4. Muafiyet Kontrolü (gün bazlı kısmi muafiyetler dikkate alınır)
    const exemptionCheck = isExemptOnDay(teacher, new Date(targetDate + 'T00:00:00').getDay());
    if (exemptionCheck.exempt) {
      return {
        level: 'critical',
        message: `Kritik Çakışma: Öğretmenin muafiyeti var (${exemptionCheck.reason}).`,
      };
    }

    // 5. Gün Uygunluğu (Kapalı gün)
    const dateObj = new Date(targetDate + 'T00:00:00');
    const dayOfWeek = dateObj.getDay();
    const dayAvail = teacher.availability?.[dayOfWeek];
    if (dayAvail === 'unavailable') {
      return {
        level: 'critical',
        message: 'Kritik Çakışma: Öğretmen bu gün için müsait değil olarak işaretlenmiş.',
      };
    }

    // 6. Aynı gün içinde başka bir nöbeti var mı?
    const existingSameDay = allAssignments.find(
      (a) => a.date === targetDate && a.teacherId === teacher.id && a.id !== currentAssignmentId
    );
    if (existingSameDay) {
      return {
        level: 'critical',
        message: `Kritik Çakışma: Öğretmen aynı gün '${existingSameDay.areaName}' alanında zaten görevli!`,
      };
    }

    // 7. Sabit Blok Uyuşmazlığı
    if (hardRules.enforceFixedBlockOnly && teacher.fixedBlock && teacher.fixedBlock !== targetArea.block) {
      return {
        level: 'warning',
        message: `Uyarı: Öğretmen sabit bloğu (${teacher.fixedBlock}) ile alan bloğu (${targetArea.block}) uyuşmuyor.`,
      };
    }

    // 8. Kısıtlı gün (Restricted)
    if (dayAvail === 'restricted') {
      return {
        level: 'warning',
        message: 'Uyarı: Öğretmen bu gün için kısıtlı müsaitlik belirtti.',
      };
    }

    return {
      level: 'none',
      message: 'Bu atamada herhangi bir kural veya çakışma ihlali bulunmuyor.',
    };
  }
}
