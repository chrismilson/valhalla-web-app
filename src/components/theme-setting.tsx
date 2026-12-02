import { useTheme } from 'next-themes';
import { SelectSetting } from '@/components/ui/select-setting';

const themeOptions = [
  { key: 'system', text: 'System', value: 'system' },
  { key: 'light', text: 'Light', value: 'light' },
  { key: 'dark', text: 'Dark', value: 'dark' },
];

/**
 * Appearance picker: system (follows the browser's prefers-color-scheme),
 * or a manual override. Sets next-themes' storage + .dark class; the map
 * reacts to the same resolved theme (see MapComponent).
 */
export const ThemeSetting = () => {
  const { theme, setTheme } = useTheme();

  return (
    <SelectSetting
      id="theme-setting"
      label="Appearance"
      description="Light or dark map and interface. System follows your device preference."
      value={theme ?? 'system'}
      options={themeOptions}
      onValueChange={setTheme}
      inline
    />
  );
};
