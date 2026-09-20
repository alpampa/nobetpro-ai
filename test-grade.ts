import { getGradeLevel } from './src/engine/scheduling/DoubleDutyQueueManager';

const teachers = [
  { id: '1', branch: 'Sınıf Öğretmeni', sinifSube: '1A' },
  { id: '2', branch: 'Sınıf Öğretmeni', sinifSube: '2A' },
  { id: '3', branch: 'Sınıf Öğretmeni', sinifSube: '2B' },
  { id: '4', branch: 'Sınıf Öğretmeni', sinifSube: '3A' },
  { id: '5', branch: 'Sınıf Öğretmeni', sinifSube: '3B' },
  { id: '6', branch: 'Sınıf Öğretmeni', sinifSube: '4A' },
  { id: '7', branch: 'Sınıf Öğretmeni', sinifSube: '4B' },
];

teachers.forEach(t => {
  console.log(`${t.sinifSube}: ${getGradeLevel(t as any)}`);
});
