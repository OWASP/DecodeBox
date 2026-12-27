import { BookOpen, Download, Keyboard, Moon, Search, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { GithubMark } from '../ui/GithubMark';
import { OwaspMark } from '../ui/OwaspMark';
import { useStore } from '../../store/useStore';
import { t } from '../../i18n/en';
import { cx, modShortcut } from '../ui/helpers';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import { MobileHeaderMenu } from './MobileHeaderMenu';

function TitleButton({
  label,
  onClick,
  href,
  newTab,
  inMenu,
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  newTab?: boolean;
  inMenu: boolean;
  children: ReactNode;
}) {
  const props = {
    'aria-label': label,
    title: label,
    role: inMenu ? 'menuitem' : undefined,
    tabIndex: inMenu ? -1 : undefined,
    className: cx(
      'rounded-xs text-muted transition-colors duration-100 hover:bg-surface-3 hover:text-text',
      inMenu ? 'flex min-h-10 w-full items-center gap-2 px-3 text-start text-xs2' :
        'inline-grid h-[26px] w-[26px] place-items-center',
    ),
  };
  const content = <>{children}{inMenu && label}</>;
  return href ? (
    <a {...props} href={href} target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noreferrer noopener' : undefined}>{content}</a>
  ) : (
    <button {...props} type="button" onClick={onClick}>{content}</button>
  );
}

export function Header() {
  const isDesktop = useIsDesktop();
  const theme = useStore((s) => s.theme);
  const setTheme = useStore((s) => s.setTheme);
  const setDialog = useStore((s) => s.setDialog);
  const focusSearch = useStore((s) => s.focusSearch);
  const steps = useStore((s) => s.steps);

  const isDark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const actions = <>
    <TitleButton inMenu={!isDesktop} label={t.header.download} onClick={() => setDialog('download')}>
      <Download size={14} aria-hidden="true" />
    </TitleButton>
    <TitleButton inMenu={!isDesktop} label={t.header.documentation}
      href={window.location.protocol === 'file:' ? 'https://decodebox.owasp.org/docs/' : '/docs/'}>
      <BookOpen size={14} aria-hidden="true" />
    </TitleButton>
    <TitleButton inMenu={!isDesktop} label={t.header.theme} onClick={() => setTheme(isDark ? 'light' : 'dark')}>
      {isDark ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
    </TitleButton>
    <TitleButton inMenu={!isDesktop} label={t.header.help} onClick={() => setDialog('help')}>
      <Keyboard size={14} aria-hidden="true" />
    </TitleButton>
    <TitleButton inMenu={!isDesktop} label={t.header.github} href="https://github.com/OWASP/DecodeBox" newTab>
      <GithubMark size={14} aria-hidden="true" />
    </TitleButton>
  </>;

  return (
    <header className="flex h-[35px] shrink-0 items-center gap-2 border-b border-line bg-surface-2 px-2">
      <div className="flex shrink-0 items-center gap-1.5">
        <OwaspMark size={15} style={{ color: 'var(--accent)' }} className="shrink-0" />
        <span className="truncate font-sans text-[12px] leading-none">
          <span style={{ color: 'var(--accent-text)' }}>OWASP</span>
          <span className="ms-1 text-text">DecodeBox</span>
        </span>
      </div>

      <button
        type="button"
        onClick={() => focusSearch(isDesktop)}
        className={cx(
          'mx-auto hidden h-[22px] w-full max-w-[420px] items-center justify-center gap-2',
          'rounded-[5px] border border-line bg-surface text-[11px] text-faint',
          'transition-colors duration-100 hover:bg-surface-3 hover:text-muted sm:flex',
        )}
      >
        <Search size={11} aria-hidden="true" />
        <span className="truncate">
          {steps.length === 0 ? t.header.commandEmpty : t.header.commandSteps(steps.length)}
        </span>
        <kbd className="ms-1 rounded-xs border border-line px-1 font-mono text-[10px] leading-[14px]">
          {modShortcut('K')}
        </kbd>
      </button>

      {isDesktop ? (
        <div className="ms-auto flex shrink-0 items-center gap-0.5 sm:ms-0">{actions}</div>
      ) : <MobileHeaderMenu>{actions}</MobileHeaderMenu>}
    </header>
  );
}
