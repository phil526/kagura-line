// The HUD's painted ability and weapon icons (0.4.0): one 4 x 4 sheet painted in ChatGPT (art/concept 14), cut by name.
const files = import.meta.glob('../assets/ui/icons/*.webp', { eager: true, import: 'default', query: '?url' }) as Record<string, string>;
export const icon = (name: string) => files[`../assets/ui/icons/${name}.webp`] || '';
