import { themes as prismThemes } from 'prism-react-renderer';

const owner = process.env.DOCS_OWNER || 'cvch29';
const url = process.env.DOCS_URL || `https://${owner}.github.io`;
const baseUrl = process.env.DOCS_BASE_URL || '/platform-docs/';

export default {
  title: 'Plataforma DevSecOps',
  tagline: 'Documentación de la plataforma CI/CD, herramientas de AKS, seguridad y laboratorios',
  favicon: 'img/favicon.svg',
  url,
  baseUrl,
  organizationName: owner,
  projectName: 'platform-docs',
  trailingSlash: false,
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'warn',
  markdown: {
    format: 'detect',
    mermaid: true,
    hooks: { onBrokenMarkdownLinks: 'throw', onBrokenMarkdownImages: 'throw' },
  },
  i18n: { defaultLocale: 'es', locales: ['es'] },
  presets: [
    [
      'classic',
      {
        docs: {
          routeBasePath: '/',
          sidebarPath: './sidebars.js',
          editUrl: `https://github.com/${owner}/platform-docs/edit/main/`,
          breadcrumbs: true,
        },
        blog: false,
        pages: false,
        theme: { customCss: ['./src/css/custom.css', './src/css/icons.css'] },
        sitemap: false,
      },
    ],
  ],
  plugins: [
    () => ({
      name: 'mermaid-sin-elk',
      configureWebpack: () => ({ resolve: { alias: { '@mermaid-js/layout-elk': false } } }),
    }),
  ],
  themes: [
    '@docusaurus/theme-mermaid',
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        language: ['es', 'en'],
        indexBlog: false,
        indexPages: false,
        docsRouteBasePath: '/',
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
        searchBarShortcutKeymap: 'mod+k',
        searchResultLimits: 10,
        searchBarPosition: 'left',
        forceIgnoreNoIndex: true,
      },
    ],
  ],
  themeConfig: {
    metadata: [{ name: 'robots', content: 'noindex, nofollow' }],
    colorMode: { defaultMode: 'light', disableSwitch: false, respectPrefersColorScheme: true },
    docs: { sidebar: { hideable: true, autoCollapseCategories: false } },
    mermaid: { theme: { light: 'neutral', dark: 'dark' } },
    navbar: {
      title: 'Plataforma DevSecOps',
      logo: { alt: 'Plataforma DevSecOps', src: 'img/logo.svg' },
      items: [{ href: `https://github.com/${owner}`, label: 'GitHub', position: 'right' }],
    },
    tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.vsDark,
      additionalLanguages: ['bash', 'json', 'yaml', 'hcl', 'diff', 'kotlin', 'swift', 'groovy', 'properties'],
    },
  },
};
