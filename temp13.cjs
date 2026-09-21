const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  "teacherId={state.currentUserRole === 'teacher' ? state.currentTeacherId : null}",
  "teacherId={state.currentUserRole === 'teacher' ? (state.currentTeacherId || null) : null}"
);

fs.writeFileSync('src/App.tsx', code);
