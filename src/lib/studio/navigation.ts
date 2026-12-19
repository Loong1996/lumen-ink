const smallLayout = matchMedia('(max-width: 1179px)');
const compactNav = matchMedia('(max-width: 899px)');

// Some browsers temporarily throttle History API calls during rapid navigation.
// The address is a convenience. The visible panel must always switch.
export function rememberAddress(url: string, replace = false) {
  try {
    if (replace) history.replaceState(null, '', url);
    else history.pushState(null, '', url);
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'SecurityError') throw error;
  }
}

function visiblePanel() {
  return document.querySelector<HTMLElement>('.studio-panel:not([hidden])');
}

function setList(show: boolean) {
  const panel = visiblePanel();
  if (!panel) return;
  panel.dataset.list = String(show);
  const toggle = document.querySelector<HTMLButtonElement>('[data-open-list="' + panel.id + '"]');
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(show));
    toggle.querySelector('span')!.textContent = show ? '编辑区' : '列表';
  }
}

export function showEditor() {
  setList(false);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

export function bindNavigation() {
  const nav = document.getElementById('studio-sidebar')!;
  const drawer = document.querySelector<HTMLDialogElement>('#studio-menu')!;
  const slot = document.getElementById('sidebar-slot')!;
  const trigger = document.getElementById('studio-menu-toggle')!;
  const title = document.getElementById('studio-title')!;
  const buttons = nav.querySelectorAll<HTMLButtonElement>('[data-tab-target]');
  const panels = document.querySelectorAll<HTMLElement>('.studio-panel');
  const settings = document.querySelectorAll<HTMLElement>('[data-setting-page]');
  const select = document.querySelector<HTMLSelectElement>('#setting-section')!;
  const appearance = document.getElementById('tab-appearance')!;
  const appearanceNav = appearance.querySelectorAll<HTMLButtonElement>('[data-appearance-target]');
  const appearanceSelect = appearance.querySelector<HTMLSelectElement>('#appearance-section')!;
  const arrange = () => {
    drawer.close();
    (compactNav.matches ? drawer : slot).append(nav);
  };
  arrange();
  compactNav.addEventListener('change', arrange);
  smallLayout.addEventListener('change', () => setList(false));
  trigger.addEventListener('click', () => {
    drawer.showModal();
    trigger.setAttribute('aria-expanded', 'true');
    nav.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
  });
  drawer.addEventListener('close', () => trigger.setAttribute('aria-expanded', 'false'));
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer) drawer.close();
  });
  document.getElementById('close-menu')?.addEventListener('click', () => drawer.close());

  document.querySelector('.skip-editor')?.addEventListener('click', (event) => {
    event.preventDefault();
    title.focus();
  });
  let lastSetting = 'identity';
  let lastAppearance = 'library';
  function activate(route: string, navigate = true) {
    const [requested, section] = route.split('/');
    const tab = Array.from(buttons).find((b) => b.dataset.tabTarget === requested) ?? buttons[0];
    const id = tab.dataset.tabTarget!;
    if (
      id === 'tab-profile' &&
      section &&
      Array.from(settings).some((p) => p.dataset.settingPage === section)
    )
      lastSetting = section;
    if (
      id === 'tab-appearance' &&
      section &&
      Array.from(appearanceNav).some((b) => b.dataset.appearanceTarget === section)
    )
      lastAppearance = section;
    const destination =
      id === 'tab-profile'
        ? id + '/' + lastSetting
        : id === 'tab-appearance'
          ? id + '/' + lastAppearance
          : id;
    if (navigate && location.hash !== '#' + destination) rememberAddress('#' + destination);
    try {
      sessionStorage.setItem('lumen-studio-tab', destination);
    } catch {
      /* storage is optional */
    }
    drawer.close();
    for (const b of buttons) {
      if (b === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    for (const p of panels) p.hidden = p.id !== id;
    for (const p of settings) p.hidden = p.dataset.settingPage !== lastSetting;
    for (const b of document.querySelectorAll<HTMLElement>('[data-setting-target]')) {
      if (b.dataset.settingTarget === lastSetting) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    select.value = lastSetting;
    if (id === 'tab-appearance') {
      appearance.dataset.section = lastAppearance;
      appearanceSelect.value = lastAppearance;
      for (const b of appearanceNav) {
        if (b.dataset.appearanceTarget === lastAppearance) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      }
      appearance.dispatchEvent(new Event('studio:appearance'));
    }
    title.textContent = tab.dataset.label!;
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-open-list]')) {
      b.hidden = b.dataset.openList !== id;
    }
    showEditor();
    if (id === 'tab-friend' && smallLayout.matches && !document.getElementById('pending-count')!.hidden) {
      setList(true);
    }
    if (navigate) title.focus({ preventScroll: true });
  }
  buttons.forEach((b) => b.addEventListener('click', () => activate(b.dataset.tabTarget!)));
  document
    .querySelectorAll<HTMLElement>('[data-setting-target]')
    .forEach((b) => b.addEventListener('click', () => activate('tab-profile/' + b.dataset.settingTarget)));
  document
    .getElementById('sidebar-avatar-shortcut')
    ?.addEventListener('click', () => activate('tab-profile/identity'));
  select.addEventListener('change', () => activate('tab-profile/' + select.value));
  appearanceNav.forEach((button) => {
    button.addEventListener('click', () => activate('tab-appearance/' + button.dataset.appearanceTarget));
    button.addEventListener('keydown', (event) => {
      const index = Array.from(appearanceNav).indexOf(button);
      const last = appearanceNav.length - 1;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? last
            : (index + (event.key === 'ArrowRight' ? 1 : -1) + appearanceNav.length) % appearanceNav.length;
      appearanceNav[next].focus();
    });
  });
  appearanceSelect.addEventListener('change', () => activate('tab-appearance/' + appearanceSelect.value));
  appearance.addEventListener('studio:appearance-section', (e) =>
    activate('tab-appearance/' + (e as CustomEvent<string>).detail)
  );
  document.querySelectorAll<HTMLButtonElement>('[data-open-list]').forEach((button) =>
    button.addEventListener('click', () => {
      const list = button.getAttribute('aria-expanded') !== 'true';
      setList(list);
      window.scrollTo({ top: 0, behavior: 'instant' });
      // Do not raise an on-screen keyboard just to show a list on a phone.
      if (!matchMedia('(pointer: coarse)').matches) {
        const target = list
          ? '.studio-list input'
          : '.studio-editor .field :is(input:not([type="hidden"]), textarea, select)';
        visiblePanel()?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
      }
    })
  );
  window.addEventListener('hashchange', () => activate(location.hash.slice(1), false));
  let initial = location.hash.slice(1);
  if (!initial) {
    try {
      initial = sessionStorage.getItem('lumen-studio-tab') || '';
    } catch {
      /* storage is optional */
    }
  }
  activate(initial || 'tab-post', false);
  if (!location.hash) {
    const current = visiblePanel()?.id || 'tab-post';
    const section =
      current === 'tab-profile' ? lastSetting : current === 'tab-appearance' ? lastAppearance : '';
    rememberAddress('#' + current + (section ? '/' + section : ''), true);
  }
}
