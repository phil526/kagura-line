// Where the game is running, for the few things that differ by device.

/**
 * The Edge browser on an Xbox console (add ?xbox to the address to try the console layout on a PC).
 * On the console the controller is a mouse pointer until the player holds the Menu button and
 * chooses "Use game controls"; only then does the page see the sticks and buttons.
 */
export const XBOX = /Xbox/i.test(navigator.userAgent) || new URLSearchParams(location.search).has('xbox');

/**
 * Asks the console's browser to leave the controller to the game, and keeps its B button ("back")
 * from leaving the page. Both are requests the browser may ignore: the notice in main.ts covers that.
 */
export function claimController() {
  if (!XBOX) return;
  // Microsoft's opt-out from the controller acting as a mouse pointer (older Edge; newer ones may ignore it)
  try { (navigator as any).gamepadInputEmulation = 'gamepad'; } catch { /* not supported */ }
  // "Back" then lands on a spare copy of this page's own history entry and the game stays up
  try {
    history.pushState({ kagura: 1 }, '');
    window.addEventListener('popstate', () => { try { history.pushState({ kagura: 1 }, ''); } catch { /* ignore */ } });
  } catch { /* history is not available inside some frames */ }
}

/**
 * Played from the Trocadero Arcade website (phil526.github.io, or trocaderoarcade.com after the move on
 * 9 Dec 2026): the title and pause menus then offer
 * BACK TO ARCADE, which opens the arcade's home page. Hidden on the Claude link and elsewhere
 * (add ?arcade to the address to show it anywhere).
 */
export const ARCADE = /^(phil526\.github\.io|(www\.)?trocaderoarcade\.com)$/.test(location.hostname) || new URLSearchParams(location.search).has('arcade');
export const ARCADE_URL = (/trocaderoarcade\.com$/.test(location.hostname) ? location.origin + '/' : 'https://www.trocaderoarcade.com/');
/** Leaves for the arcade's home page, a moment after the menu sound has started. */
export function goToArcade() { setTimeout(() => { location.href = ARCADE_URL; }, 200); }
