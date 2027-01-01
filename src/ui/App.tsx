import { ResponsiveShell } from './shell/ResponsiveShell';
import { UpdateModal } from './components/UpdateModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PassageOpener } from './components/PassageOpener';
import { DiagnosticsBanner } from './components/DiagnosticsBanner';
import { FirstRunTutorial } from './tutorial/FirstRunTutorial';

/**
 * Application shell. The responsive layout (mobile / tablet / desktop) and the
 * three user-facing modes (Explore / Edit / Sermon Prep) are decided by
 * {@link ResponsiveShell}; everything edits or displays ONE shared document
 * model. This component only mounts the shell plus the global overlays.
 */
export function App() {
  return (
    <ErrorBoundary>
      <ResponsiveShell />
      {/* Opens the passage of a link, or restores the last one; shows a message
          when a link cannot be opened. */}
      <PassageOpener />
      {/* Mounted for the mandatory "Update available" overlay; the manual
          updates/cache utility was retired with the top-bar ⟳ button. */}
      <UpdateModal open={false} onClose={() => undefined} />
      {/* Shows the on-device error log after a reload (pinch white-screen
          diagnostic); renders nothing when the log is empty. */}
      <DiagnosticsBanner />
      {/* Optional first-launch walkthrough (auto-offers once; replayable from
          the Guide). Renders nothing outside an active tour. */}
      <FirstRunTutorial />
    </ErrorBoundary>
  );
}
