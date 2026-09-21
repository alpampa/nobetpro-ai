const fs = require('fs');
let code = fs.readFileSync('src/features/settings/SettingsView.tsx', 'utf8');

// 1. Import TimetableEditorCard
code = code.replace(
  `import { YearRolloverOptions, YearRolloverSummary } from '../../services/yearRolloverService';`,
  `import { YearRolloverOptions, YearRolloverSummary } from '../../services/yearRolloverService';
import { TimetableEditorCard } from './TimetableEditorCard';
import { SchoolTimetable } from '../../types';`
);

// 2. Add to Props
code = code.replace(
  `interface SettingsViewProps {
  school: SchoolProfile;`,
  `interface SettingsViewProps {
  school: SchoolProfile;
  timetable?: SchoolTimetable;
  onUpdateTimetable?: (timetable: SchoolTimetable) => void;`
);

// 3. Add to component args
code = code.replace(
  `export const SettingsView: React.FC<SettingsViewProps> = ({
  school,`,
  `export const SettingsView: React.FC<SettingsViewProps> = ({
  school,
  timetable,
  onUpdateTimetable,`
);

// 4. Render it inside the "Kurum" tab
code = code.replace(
  `                <p className="text-sm text-slate-500 mb-6">Kurum tǬrǬnǬze gre ekrandaki szcǬkler (Okul/Kurum)
 ve mǬhǬr dǬzeni otomatik uyarlanr.</p>
              </CardContent>
            </Card>
          </div>`,
  `                <p className="text-sm text-slate-500 mb-6">Kurum türünüze göre ekrandaki sözcükler (Okul/Kurum) ve mühür düzeni otomatik uyarlanır.</p>
              </CardContent>
            </Card>

            {/* TIMETABLE EDITOR */}
            {onUpdateTimetable && (
              <TimetableEditorCard 
                timetable={timetable} 
                onUpdate={onUpdateTimetable} 
              />
            )}
          </div>`
);

fs.writeFileSync('src/features/settings/SettingsView.tsx', code);
