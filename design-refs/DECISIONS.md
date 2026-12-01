# Design decisions: event timeline (Guests tab)

Brief: show the host, at a glance, which stage the event is in, what happens next and when, and how long the RSVP window has left. Times come only from the uploaded file (gap and window). Rules: no login, status never by colour alone (icon + text), reduced motion respected, works on a phone, our own tokens (basil green, brass, Fraunces/Inter).

Problem with the old timeline: a thin bar with the labels laid over it; the "now" pin and labels overlapped; no countdown; the stage was not named.

Layout we build (own design, ideas from the references):
1. **Header row:** the current stage in words with an icon (e.g. "Collecting replies") on the left; on the right a big live countdown "Closes in 14:32" (from the file's window). After close: "Window closed at 19:01". [UXPin: current position; shadcn snippet: deadline in the header]
2. **Stage strip, four steps in an ordered list:** List uploaded, Invitations sent, Collecting replies (with reminders), Final headcount sent. Each step has an icon (check = done, filled dot = current, empty circle = upcoming), its name, and its time. Exactly one step has aria-current="step". [eBay accessibility; UXPin endowed progress]
3. **Rail under the strip:** one clean progress bar (elapsed share of the window) with reminder ticks; labels live in a legend row below, never on top of the bar, so nothing overlaps.
4. **Reminders as chips** under the rail: "Reminder 1 at 18:31 ✓ sent" / "Reminder 2 at 18:46 · next". Text plus icon.
States: running (above), closed (all steps done, countdown replaced by closing time), stopped (strip greyed, "Stopped by the host"), empty reminders (window shorter than two gaps: only the reminders that exist are shown). Loading is covered by the page's loading screen.
Tokens: basil-700 for done, brass-500 for current, line/mute for upcoming; the status is also written in words.
Not accessed: none.
