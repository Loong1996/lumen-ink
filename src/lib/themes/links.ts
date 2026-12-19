import type { HomeModel, MenuLink } from './types';

export function primaryLink(model: HomeModel) {
  const { stats } = model;
  return model.projects.length
    ? { href: '/projects', label: '我的项目' }
    : stats.postCount
      ? { href: '/posts', label: '全部文稿' }
      : stats.noteCount
        ? { href: '/notes', label: '我的手记' }
        : model.curations.length
          ? { href: '/curations', label: '拾遗' }
          : { href: '/about', label: '关于我' };
}

export function assetUrl(id: string, path: string, version: string) {
  return (
    '/theme-assets/' +
    id +
    '/' +
    path.split('/').map(encodeURIComponent).join('/') +
    '?v=' +
    encodeURIComponent(version)
  );
}

export function navigation(links: MenuLink[], url: URL, activeNav: string) {
  const menu = links.map(({ label, href }) => {
    const external = href.startsWith('https://');
    const target = new URL(href, url);
    const path = target.pathname.replace(/\/+$/, '') || '/';
    return { label, href, external, target, path };
  });
  // A menu may link to individual categories as well as their archive. Mark
  // one matching destination; fall back to the channel on an article page.
  const currentPath = url.pathname.replace(/\/+$/, '') || '/';
  const section = activeNav === 'home' ? '/' : '/' + activeNav;
  const local = menu.filter(({ external, target }) => !external && !target.hash);
  const current =
    local.find(
      ({ path, target }) =>
        path === currentPath &&
        target.search &&
        [...target.searchParams].every(([key, value]) => url.searchParams.get(key) === value)
    ) ??
    local.find(({ path, target }) => path === currentPath && !target.search) ??
    local.find(({ path, target }) => path === section && !target.search);
  return menu.map((item) => {
    const { label, href, external, path } = item;
    return {
      label,
      external,
      link: {
        href,
        'aria-current': item === current ? ('page' as const) : undefined,
        'data-astro-reload': path === '/studio' || path === '/privacy' || undefined,
        target: external ? '_blank' : undefined,
        rel: external ? 'noopener noreferrer' : undefined,
      },
    };
  });
}
