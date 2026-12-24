import React from 'react';
import Link from '@docusaurus/Link';

export default function SidebarFooter() {
  return (
    <div className="pd-side-card">
      <div className="pd-side-card__head">
        <span>¿Eres nuevo?</span>
        <span>5 min</span>
      </div>
      <div className="pd-side-card__bar" aria-hidden="true">
        <span />
      </div>
      <p>Empieza por la visión general y la guía de values de tu servicio.</p>
      <Link className="pd-side-card__btn" to="/empezar/vision-general">
        Empezar aquí
      </Link>
    </div>
  );
}
