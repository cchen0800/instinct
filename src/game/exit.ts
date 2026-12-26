// Exit game: closes the game's window. The launcher (tools/make-app.sh) then quits its browser.
// A browser lets a page close its own window only while there is no earlier page to go back to. So
// a move between the two games, or to another map, must use location.replace, never location.assign.
let stuck = false;

/** What the menu row says. It changes only when the browser kept the window open. */
export const exitLabel = (): string => (stuck ? 'Close this window to exit' : 'Exit game');

export function exitGame(): void {
  window.close();
  setTimeout(() => (stuck = true), 600);
}
