import React from 'react';
import { useColorMode } from '@docusaurus/theme-common';
import { Moon, Sun } from 'lucide-react';

export default function ThemePill() {
  const { colorMode, setColorMode } = useColorMode();
  return (
    <div className="pd-theme-pill" role="group" aria-label="Tema">
      <button type="button" className={colorMode === 'light' ? 'is-active' : ''} onClick={() => setColorMode('light')} aria-label="Modo claro" aria-pressed={colorMode === 'light'}>
        <Sun size={17} strokeWidth={1.75} />
      </button>
      <button type="button" className={colorMode === 'dark' ? 'is-active' : ''} onClick={() => setColorMode('dark')} aria-label="Modo oscuro" aria-pressed={colorMode === 'dark'}>
        <Moon size={17} strokeWidth={1.75} />
      </button>
    </div>
  );
}
