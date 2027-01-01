import {
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../components/icons';
import { betaState, isHidden, slug } from './beta';
import { shownKey } from './keys';

/** Icon-only button. The label is its accessible name and its tooltip, so the two can never disagree. */
export function IconButton({
  icon,
  label,
  tip,
  shortcut,
  pressed,
  size = 16,
  className = '',
  ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: IconName;
  label: string;
  tip?: string;
  shortcut?: string;
  pressed?: boolean;
  size?: number;
}) {
  if (isHidden(`button:${slug(label)}`)) return null;
  return (
    <button
      type="button"
      className={`ed-icon-btn${pressed ? ' is-on' : ''} ${className}`}
      aria-label={label}
      aria-pressed={pressed}
      data-tip={tip ?? label}
      data-shortcut={shortcut}
      {...rest}
    >
      <Icon name={icon} size={size} />
    </button>
  );
}

const TIP_DELAY = 450;
const TIP_GRACE = 300;

/**
 * One tooltip for the whole editor, driven by data-tip. After the first one has opened, neighbours show at once,
 * so scanning a toolbar does not mean waiting on every button.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<{
    text: string;
    shortcut: string | undefined;
    x: number;
    y: number;
    below: boolean;
  } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let timer = 0;
    let closedAt = 0;
    let current: Element | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      if (current) closedAt = performance.now();
      current = null;
      setTip(null);
    };
    const show = (target: Element | null, instant: boolean) => {
      const owner = target?.closest('[data-tip]') ?? null;
      if (owner === current) return;
      hide();
      if (!owner) return;
      current = owner;
      const open = () => {
        if (!owner.isConnected) return;
        const box = owner.getBoundingClientRect();
        const below = box.top < 64;
        setTip({
          text: owner.getAttribute('data-tip')!,
          shortcut: shownKey(owner.getAttribute('data-shortcut') ?? undefined),
          x: box.left + box.width / 2,
          y: below ? box.bottom + 6 : box.top - 6,
          below,
        });
      };
      timer = window.setTimeout(open, instant || performance.now() - closedAt < TIP_GRACE ? 0 : TIP_DELAY);
    };
    const over = (e: PointerEvent) => show(e.target as Element, false);
    const focus = (e: FocusEvent) => {
      if ((e.target as Element).matches?.(':focus-visible')) show(e.target as Element, true);
    };
    const key = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', key);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', key);
    };
  }, []);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !tip) return;
    const half = node.offsetWidth / 2;
    const x = Math.min(window.innerWidth - half - 6, Math.max(half + 6, tip.x));
    node.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(tip.below ? tip.y : tip.y - node.offsetHeight)}px)`;
  }, [tip]);

  if (!tip) return null;
  // The button already carries this text as its name, so the bubble is visual only.
  return createPortal(
    <div ref={ref} className="ed-tooltip" aria-hidden="true">
      {tip.text}
      {tip.shortcut ? <kbd>{tip.shortcut}</kbd> : null}
    </div>,
    document.body,
  );
}

export interface MenuItem {
  label: string;
  /** A second line that explains the choice. */
  hint?: string;
  icon?: IconName;
  shortcut?: string;
  disabled?: boolean;
  checked?: boolean;
  danger?: boolean;
  separated?: boolean;
  onSelect: () => void;
}

export function MenuButton({
  label,
  items,
  className = 'ed-icon-btn',
  align = 'start',
  disabled,
  children,
}: {
  label: string;
  items: MenuItem[];
  className?: string;
  align?: 'start' | 'end';
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${className}${open ? ' is-open' : ''}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-tip={open ? undefined : label}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
      >
        {children}
      </button>
      {open ? (
        <MenuPopover
          label={label}
          items={items}
          anchor={button.current!}
          align={align}
          onClose={close}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

export function MenuPopover({
  label,
  items,
  anchor,
  align,
  onClose,
  onDismiss,
}: {
  label: string;
  items: MenuItem[];
  anchor: Pick<HTMLElement, 'getBoundingClientRect' | 'contains'>;
  align: 'start' | 'end';
  onClose: () => void;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useLayoutEffect(() => {
    const node = ref.current!;
    const box = anchor.getBoundingClientRect();
    const left = align === 'end' ? box.right - node.offsetWidth : box.left;
    const below = box.bottom + 4 + node.offsetHeight <= window.innerHeight - 6;
    node.style.left = `${Math.max(6, Math.min(left, window.innerWidth - node.offsetWidth - 6))}px`;
    node.style.top = `${below ? box.bottom + 4 : Math.max(6, box.top - 4 - node.offsetHeight)}px`;
    node.style.transformOrigin = `${align === 'end' ? 'right' : 'left'} ${below ? 'top' : 'bottom'}`;
    node.querySelector<HTMLElement>('[role^=menuitem]:not(:disabled)')?.focus();
  }, [align, anchor]);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !anchor.contains(target)) dismiss.current();
    };
    const blur = () => dismiss.current();
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', blur);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', blur);
    };
  }, [anchor]);

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    const options = [...ref.current!.querySelectorAll<HTMLElement>('[role^=menuitem]:not(:disabled)')];
    const index = options.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      options[(index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      options[e.key === 'Home' ? 0 : options.length - 1]?.focus();
    }
  };

  return createPortal(
    <div ref={ref} className="ed-menu" role="menu" aria-label={label} onKeyDown={onKeyDown}>
      {items.filter((item) => !isHidden(`menu:${slug(item.label)}`)).map((item) => (
        <button
          key={item.label}
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          className={`ed-menu-item${item.danger ? ' is-danger' : ''}${item.separated ? ' is-separated' : ''}`}
          disabled={item.disabled}
          tabIndex={-1}
          onClick={() => {
            onClose();
            item.onSelect();
          }}
        >
          <span className="ed-menu-icon">
            {item.checked ? (
              <Icon name="check" size={14} />
            ) : item.icon ? (
              <Icon name={item.icon} size={14} />
            ) : null}
          </span>
          <span className="ed-menu-label">
            {item.label}
            {item.hint ? <small>{item.hint}</small> : null}
            {betaState(`menu:${slug(item.label)}`) ? <small>Experimental</small> : null}
          </span>
          {shownKey(item.shortcut) ? <kbd>{shownKey(item.shortcut)}</kbd> : null}
        </button>
      ))}
    </div>,
    document.body,
  );
}

/** Shows the tools that the simple view leaves out, in their own place. */
export function MoreButton({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" className="ed-select ed-more-tools" aria-expanded={open} aria-label={open ? `Fewer ${label}` : `More ${label}`} data-tip={open ? `Fewer ${label}` : `More ${label}`} onClick={onToggle}>
      {open ? 'Less' : 'More'}
      <Icon name={open ? 'chevronLeft' : 'chevronRight'} size={12} />
    </button>
  );
}

/** Roving-focus tabs (APG): one tab stop, arrows move and select. */
export function Tabs<T extends string>({
  label,
  value,
  tabs,
  onChange,
  controls,
  className = 'ed-tabs',
}: {
  label: string;
  value: T;
  tabs: { id: T; label: string; count?: number; icon?: IconName }[];
  onChange: (id: T) => void;
  controls: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.id === value);
    const next =
      e.key === 'ArrowRight'
        ? index + 1
        : e.key === 'ArrowLeft'
          ? index - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? tabs.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    const target = (next + tabs.length) % tabs.length;
    onChange(tabs[target]!.id);
    ref.current?.querySelectorAll<HTMLElement>('[role=tab]')[target]?.focus();
  };
  return (
    <div ref={ref} className={className} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={`${controls}-tab-${tab.id}`}
          aria-controls={controls}
          aria-selected={tab.id === value}
          tabIndex={tab.id === value ? 0 : -1}
          onClick={() => onChange(tab.id)}
        >
          {tab.icon ? <Icon name={tab.icon} size={14} /> : null}
          {tab.label}
          {tab.count !== undefined ? <span className="ed-tab-count">{tab.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Text that writes the playhead time straight to the DOM. */
export function LiveText({
  subscribe,
  read,
  className,
  label,
}: {
  subscribe: (listener: () => void) => () => void;
  read: () => string;
  className?: string;
  label?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reader = useRef(read);
  reader.current = read;
  useLayoutEffect(() => {
    const write = () => {
      const node = ref.current;
      const text = reader.current();
      if (node && node.textContent !== text) node.textContent = text;
    };
    write();
    return subscribe(write);
  });
  return <span ref={ref} className={className} role={label ? 'timer' : undefined} aria-label={label} />;
}
