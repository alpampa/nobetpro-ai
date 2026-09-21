const fs = require('fs');
let code = fs.readFileSync('src/features/settings/SettingsView.tsx', 'utf8');

const regex = /(<\/CardContent>\s*<\/Card>\s*<\/div>)/;

const replacement = `</CardContent>
            </Card>

            {/* TIMETABLE EDITOR */}
            {onUpdateTimetable && (
              <TimetableEditorCard 
                timetable={timetable} 
                onUpdate={onUpdateTimetable} 
              />
            )}
          </div>`;

code = code.replace(regex, replacement);

fs.writeFileSync('src/features/settings/SettingsView.tsx', code);
