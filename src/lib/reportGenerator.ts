import { DutyPlan, Teacher, SchoolProfile, DutyArea } from '../types';
import { formatDateTR } from './utils';
import { getDutyVicePrincipalName } from './utils';

export function generateSmartMarkdownReport(
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[],
  school: SchoolProfile,
  savedPlans?: DutyPlan[]
): string {
  const dates = Array.from(new Set(plan.assignments.map((a: any) => a.date))).sort();
  if (dates.length === 0) return '# Görev bulunamadı.';
  
  const startDateStr = formatDateTR(dates[0]);
  const endDateStr = formatDateTR(dates[dates.length - 1]);
  
  // Nöbetçi müdür yardımcısı (genel olarak ilk günü baz alırız)
  const vpName = getDutyVicePrincipalName(dates[0], teachers, plan.assignments, school.mudurYrdAdi) || school.mudurYrdAdi;
  
  let md = `# T.C.\n\n## ${school.ilce?.toUpperCase() || 'İlçe'} KAYMAKAMLIĞI\n\n### ${school.okulAdi.toUpperCase()}\n\n`;
  md += `# ${startDateStr.split(' ')[0]} ${startDateStr.split(' ')[1].toUpperCase()} – ${endDateStr.split(' ')[0]} ${endDateStr.split(' ')[1].toUpperCase()} ${endDateStr.split(' ')[2]}\n\n`;
  md += `# ÖĞRETMEN NÖBET ÇİZELGESİ\n\n`;
  md += `**Nöbetçi Müdür Yardımcısı:** ${vpName}\n\n`;
  
  // Pasif öğretmenleri bul
  const inactiveTeachers = teachers.filter((t: Teacher) => !t.active).map((t: Teacher) => t.name).join(', ');
  const inactiveText = inactiveTeachers ? `${inactiveTeachers} ${dates[0]} tarihi itibarıyla aktif nöbet listesinden çıkarılmıştır.` : '';
  
  // Önceki haftadan devir bul
  const earlierDates = new Set<string>();
  if (savedPlans) {
    savedPlans.filter((p: any) => p.status === 'published').forEach((p: any) => {
      p.assignments.forEach((a: any) => {
        if (a.date < dates[0]) earlierDates.add(a.date);
      });
    });
  }
  
  let preNote = '';
  if (earlierDates.size > 0) {
    preNote = `> **Planlama esası:** Daha önce onaylanmış nöbet çizelgeleri yeni planın başlangıç geçmişi olarak dikkate alınmıştır. Nöbet sayıları hesaplanırken adalet devri uygulanmıştır. ${inactiveText}\n\n`;
  } else {
    preNote = `> **Planlama esası:** Tüm öğretmenler eşit haklarla (sıfırdan) yeni döneme başlamıştır. ${inactiveText}\n\n`;
  }
  md += preNote;
  
  // TABLO OLUŞTURMA
  // Önce alanları sıralayalım: İlkokul Bahçe, İlkokul Kat, Okul Öncesi, Özel Eğitim
  const activeAreas = areas.filter((a: DutyArea) => plan.assignments.some((assign: any) => assign.areaId === a.id));
  
  md += `| No | Tarih | Gün | ${activeAreas.map((a: DutyArea) => `${a.block || ''} - ${a.name}`).join(' | ')} |\n`;
  md += `| --: | :-- | :-- | ${activeAreas.map(() => '---').join(' | ')} |\n`;
  
  dates.forEach((d: string, i: number) => {
    const dayObj = new Date(d);
    const days = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
    const dayName = days[dayObj.getDay()];
    
    // Satır
    let row = `| ${i+1} | ${d.split('-').reverse().join('.')} | ${dayName} | `;
    
    const rowAssignments = activeAreas.map((area: DutyArea) => {
      const assign = plan.assignments.find((a: any) => a.date === d && a.areaId === area.id);
      if (assign && assign.teacherId) {
        const teacher = teachers.find((t: Teacher) => t.id === assign.teacherId);
        // Çift nöbet kontrolü (bold yapmak için)
        const isDouble = plan.assignments.filter((a: any) => a.date === d && a.teacherId === assign.teacherId).length > 1;
        const name = teacher ? teacher.name : assign.teacherRole;
        return isDouble ? `**${name}**` : name;
      }
      return '---';
    });
    
    row += rowAssignments.join(' | ') + ' |\n';
    md += row;
  });
  
  md += '\n## Çift nöbet sırası\n\n';
  
  // Çift nöbetleri çıkar
  const doubleDutiesByWeek: Record<string, Record<string, string[]>> = {};
  
  dates.forEach((d: string) => {
    const weekStart = new Date(d);
    weekStart.setDate(weekStart.getDate() - (weekStart.getDay() === 0 ? 6 : weekStart.getDay() - 1));
    const weekKey = weekStart.toISOString().split('T')[0];
    
    if (!doubleDutiesByWeek[weekKey]) doubleDutiesByWeek[weekKey] = {};
    
    teachers.forEach((t: Teacher) => {
      const dAssigns = plan.assignments.filter((a: any) => a.date === d && a.teacherId === t.id);
      if (dAssigns.length > 1) {
        if (!doubleDutiesByWeek[weekKey][t.name]) {
          doubleDutiesByWeek[weekKey][t.name] = [];
        }
        if (!doubleDutiesByWeek[weekKey][t.name].includes(d)) {
          doubleDutiesByWeek[weekKey][t.name].push(d);
        }
      }
    });
  });
  
  Object.keys(doubleDutiesByWeek).sort().forEach(wk => {
    const wkDate = new Date(wk);
    const wkEnd = new Date(wk);
    wkEnd.setDate(wkEnd.getDate() + 4);
    
    md += `### ${wkDate.getDate()}–${wkEnd.getDate()} ${formatDateTR(wk).split(' ')[1]}\n\n`;
    
    const doubleTeachers = doubleDutiesByWeek[wk];
    let hasAny = false;
    Object.keys(doubleTeachers).forEach(tName => {
      const dd = doubleTeachers[tName].map((dx: string) => parseInt(dx.split('-')[2])).join(' ve ');
      md += `* **${tName}:** ${dd} ${formatDateTR(wk).split(' ')[1]}\n`;
      hasAny = true;
    });
    
    if (!hasAny) {
      md += `* Bu hafta çift nöbet bulunmamaktadır.\n`;
    }
    md += '\n';
  });
  
  md += `> Bu yerleşimde çift nöbetlerin iki günü farklı alanlarda olacak şekilde düzenlenmesi ve nöbet günleri arasındaki dinlenme süresinin korunması esastır.\n\n`;
  
  md += `## İlk onaylı hafta + yeni planın toplam sonucu\n\n`;
  
  // Haftalar dizisi
  const weeks = Array.from(new Set(dates.map((d: string) => {
    const w = new Date(d);
    w.setDate(w.getDate() - (w.getDay() === 0 ? 6 : w.getDay() - 1));
    return w.toISOString().split('T')[0];
  }))).sort();
  
  md += `| Öğretmen | Geçmiş | ` + weeks.map(w => `Hafta ${w}`).join(' | ') + ` | Toplam |\n`;
  md += `| :--- | --: | ` + weeks.map(() => '--:').join(' | ') + ` | --: |\n`;
  
  const sortedTeachers = teachers.filter((t: Teacher) => t.active && t.role !== 'Müdür Yardımcısı').sort((a: Teacher, b: Teacher) => a.name.localeCompare(b.name));
  
  let targetCount = -1;
  let allEqual = true;
  
  sortedTeachers.forEach((t: Teacher) => {
    let past = 0;
    if (savedPlans) {
      savedPlans.filter((p: any) => p.status === 'published').forEach((p: any) => {
        p.assignments.forEach((a: any) => {
          if (a.teacherId === t.id && a.date < dates[0]) {
            past++;
          }
        });
      });
    }
    
    const weekCounts = weeks.map(w => {
      const wEnd = new Date(w);
      wEnd.setDate(wEnd.getDate() + 4);
      return plan.assignments.filter((a: any) => a.teacherId === t.id && a.date >= w && a.date <= wEnd.toISOString().split('T')[0]).length;
    });
    
    const total = past + weekCounts.reduce((a, b) => a + b, 0);
    
    if (targetCount === -1) targetCount = total;
    else if (targetCount !== total) allEqual = false;
    
    md += `| ${t.name} | ${past} | ` + weekCounts.join(' | ') + ` | **${total}** |\n`;
  });
  
  md += '\n';
  
  if (allEqual && sortedTeachers.length > 0) {
    md += `**Sonuç:** Önceki haftalardaki başlangıç farkı yeni planda telafi edilerek, aktif ${sortedTeachers.length} öğretmenin toplam nöbet sayısı **${targetCount}'er nöbette eşitlenmektedir.**\n`;
  } else {
    md += `**Sonuç:** Öğretmenlerin toplam nöbet sayıları (geçmiş dâhil) yukarıdaki tabloda özetlenmiştir.\n`;
  }
  
  if (inactiveText) {
    md += inactiveText + '\n';
  }
  
  return md;
}
