// The touch buttons are real arcade buttons rendered in Blender (tools/blender/arcade_buttons.py): an up and a pressed image per colour.
import redUp from '../assets/ui/buttons/red_up.png';
import redDown from '../assets/ui/buttons/red_down.png';
import blueUp from '../assets/ui/buttons/blue_up.png';
import blueDown from '../assets/ui/buttons/blue_down.png';
import purpleUp from '../assets/ui/buttons/purple_up.png';
import purpleDown from '../assets/ui/buttons/purple_down.png';
import orangeUp from '../assets/ui/buttons/orange_up.png';
import orangeDown from '../assets/ui/buttons/orange_down.png';
import greenUp from '../assets/ui/buttons/green_up.png';
import greenDown from '../assets/ui/buttons/green_down.png';
import darkUp from '../assets/ui/buttons/dark_up.png';
import darkDown from '../assets/ui/buttons/dark_down.png';
const IMGS: Record<string, [string, string]> = { red: [redUp, redDown], blue: [blueUp, blueDown], purple: [purpleUp, purpleDown], orange: [orangeUp, orangeDown], green: [greenUp, greenDown], dark: [darkUp, darkDown] };
export function skinButtons() {
  const st = document.documentElement.style;
  for (const [k, [u, d]] of Object.entries(IMGS)) { st.setProperty(`--bt-${k}`, `url(${u})`); st.setProperty(`--bt-${k}-on`, `url(${d})`); }
}
