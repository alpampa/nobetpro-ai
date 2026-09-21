const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

const regex = /<SettingsView\s+school=\{state.school\}/;

const replacement = `<SettingsView
                  school={state.school}
                  timetable={state.timetable}
                  onUpdateTimetable={(updated) => {
                    const newState = { ...state, timetable: updated };
                    setState(newState);
                    saveState(newState);
                  }}`;

code = code.replace(regex, replacement);

fs.writeFileSync('src/App.tsx', code);
