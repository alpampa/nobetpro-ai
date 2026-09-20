# Nöbet Asistanı - Implementation Plan

## Overview
This plan implements the "Nöbet Asistanı" (Duty Assistant) feature that delivers targeted morning notifications and recess reminders to teachers on duty, based on the school's timetable. It ensures a zarif, professional, and non-intrusive experience while avoiding any interference with the core scheduling logic.

## Open Questions
- There is currently no pre-existing school timetable / bell schedule data structure stored in the application state. I will create a new configurable `SchoolTimetable` (Zaman Çizelgesi) structure and add it to the settings so that the school management can edit it.
- Should we use the HTML5 Notification API for background OS-level notifications? The request mentions "bilgisayar ekranına... ekran / masaüstü bildirim sistemi", so I will use an in-app rich UI toast notification component that looks elegant, but will ALSO attempt to request `Notification` permissions to show OS-level notifications if the browser tab is in the background.

## Proposed Changes

### `src/types/index.ts`
- **[MODIFY]** Add `BellTime` and `SchoolTimetable` interfaces.
- **[MODIFY]** Add `DutyAssistantSettings` interface.
- **[MODIFY]** Update `AppState` to include `timetable?: SchoolTimetable` and `dutyAssistantSettings?: DutyAssistantSettings`.

### `src/services/storageService.ts`
- **[MODIFY]** Update `getInitialState()` to include default times for a typical school (e.g., 09:00 - 09:40 1. Ders, 09:40 - 09:55 Teneffüs) and default settings for `dutyAssistantSettings`.
- **[MODIFY]** Update `normalizeState()` to gracefully initialize these new fields if they are missing in older cached versions.

### `src/features/settings/SettingsView.tsx`
- **[MODIFY]** Add a new section for "Nöbet Asistanı Ayarları" (Morning notification toggle, recess reminder toggle, reminder minutes, etc.).
- **[MODIFY]** Add a new section/modal for "Zaman Çizelgesi (Zil Saatleri)" to allow admin to edit the periods and recess times.

### `src/lib/chime.ts`
- **[MODIFY]** Add a `playRecessChime()` method that creates an even shorter, softer, less intrusive sound (e.g., a single high-pitched soft bell) to be used before recess, separate from the `playDutyChime()`.

### `src/components/layout/Header.tsx` or `src/App.tsx`
- **[MODIFY]** Integrate the `DutyAssistant` component so it sits at the root (when `isTeacherMode` is true).

### `src/features/dutyAssistant/DutyAssistant.tsx` (New Component)
- **[NEW]** A background component that only activates when `currentUserRole === 'teacher'`.
- Subscribes to an interval (e.g., every 20 seconds).
- Identifies if the teacher has a duty today by reading `currentPlan.assignments` for the `todayIso` date.
- Displays the Morning Notification on first load (tracking state in `localStorage` so it doesn't repeat).
- Calculates the next recess from `AppState.timetable` and triggers the "Recess Reminder" if the current time is `reminderMinutesBefore` minutes before the recess.
- Uses `react-hot-toast` or a custom absolute DOM overlay for elegant, floating popup cards.

### `src/features/dutyAssistant/DutyAssistantCard.tsx` (New Component)
- **[NEW]** An elegant, professional notification card UI displaying the duty area, the teacher's name, and the reminder message (Morning or Recess).

## Verification Plan
### Automated Tests
- Run `npm run test:guard` to ensure G1-G17 rules are NOT affected.
### Manual Verification
- Log in as a teacher (teacher link).
- Ensure the Morning Notification triggers and plays the chime.
- Temporarily adjust a recess time in settings to be 2 minutes from now.
- Wait and verify the recess reminder triggers.
- Change the assignment to another teacher, verify the notification stops triggering for the old teacher.
