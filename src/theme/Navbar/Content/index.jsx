import React from 'react';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useNavbarMobileSidebar } from '@docusaurus/theme-common/internal';
import NavbarMobileSidebarToggle from '@theme/Navbar/MobileSidebar/Toggle';
import NavbarLogo from '@theme/Navbar/Logo';
import SearchBar from '@theme/SearchBar';
import { CircleHelp, FolderGit2 } from 'lucide-react';
import ThemePill from '@site/src/components/ThemePill';

export default function NavbarContent() {
  const mobileSidebar = useNavbarMobileSidebar();
  const { siteConfig } = useDocusaurusContext();
  return (
    <div className="navbar__inner pd-nav">
      <div className="pd-nav__left">
        {!mobileSidebar.disabled && <NavbarMobileSidebarToggle />}
        <NavbarLogo />
      </div>
      <div className="pd-nav__center">
        <SearchBar />
      </div>
      <div className="pd-nav__right">
        <ThemePill />
        <Link className="pd-round-btn" to="/empezar/vision-general" aria-label="Empezar" title="Empezar">
          <CircleHelp size={18} strokeWidth={1.75} />
        </Link>
        <Link className="pd-round-btn" to={`https://github.com/${siteConfig.organizationName}`} aria-label="GitHub" title="GitHub">
          <FolderGit2 size={18} strokeWidth={1.75} />
        </Link>
      </div>
    </div>
  );
}
