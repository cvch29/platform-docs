import React from 'react';
import { useColorMode } from '@docusaurus/theme-common';
import { Moon, Sun } from 'lucide-react';

export default function ThemeToggle({ className = 'pd-icon-btn' }) {
  const { colorMode, setColorMode } = useColorMode();
  const dark = colorMode === 'dark';
  const label = dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
  return (
    <button type="button" className={className} onClick={() => setColorMode(dark ? 'light' : 'dark')} aria-label={label} title={label}>
      {dark ? <Sun size={15} strokeWidth={1.75} /> : <Moon size={15} strokeWidth={1.75} />}
    </button>
  );
}
