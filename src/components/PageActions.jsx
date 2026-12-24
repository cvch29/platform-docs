import React, { useState } from 'react';
import Link from '@docusaurus/Link';
import { useDoc } from '@docusaurus/plugin-content-docs/client';
import { Check, Link as LinkIcon, SquarePen } from 'lucide-react';
import ThemeToggle from './ThemeToggle';

export default function PageActions() {
  const { metadata } = useDoc();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href.split('#')[0]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="pd-actions">
      <button type="button" className="pd-action" onClick={copy}>
        {copied ? <Check size={14} strokeWidth={2} /> : <LinkIcon size={14} strokeWidth={1.75} />}
        <span>{copied ? 'Copiado' : 'Copiar enlace'}</span>
      </button>
      {metadata.editUrl && (
        <Link className="pd-action" to={metadata.editUrl}>
          <SquarePen size={14} strokeWidth={1.75} />
          <span>Editar</span>
        </Link>
      )}
      <ThemeToggle />
    </div>
  );
}
