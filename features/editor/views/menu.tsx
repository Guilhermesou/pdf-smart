'use client';
import type { ComponentProps, ReactNode } from 'react';
import { Menu } from '@base-ui/react/menu';
import { Popover } from '@base-ui/react/popover';

type Placement = {
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
};

/** A button that opens a menu; the trigger takes the prototype's button classes. */
export function AppMenu({
  trigger,
  triggerClassName,
  triggerProps,
  label,
  children,
  align = 'start',
  side = 'bottom',
  width,
  disabled,
}: Placement & {
  trigger: ReactNode;
  triggerClassName: string;
  triggerProps?: Omit<ComponentProps<typeof Menu.Trigger>, 'className' | 'children'>;
  /** Accessible name of the menu. */
  label: string;
  children: ReactNode;
  width?: number;
  disabled?: boolean;
}) {
  return (
    <Menu.Root>
      <Menu.Trigger className={triggerClassName} disabled={disabled} {...triggerProps}>
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="menu-positioner" align={align} side={side} sideOffset={6}>
          <Menu.Popup className="menu-popup" aria-label={label} style={width ? { width } : undefined}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function AppMenuItem({
  title,
  detail,
  icon,
  danger,
  disabled,
  onClick,
}: {
  title: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Menu.Item
      className="menu-item"
      data-danger={danger || undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {icon && <span className="menu-item-icon">{icon}</span>}
      <span className="menu-item-text">
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
      </span>
    </Menu.Item>
  );
}

export const AppMenuSeparator = () => <Menu.Separator className="menu-separator" />;

/** A button that opens a small panel, for menus with form fields inside. */
export function AppPopover({
  trigger,
  triggerClassName,
  label,
  children,
  open,
  onOpenChange,
  align = 'start',
  side = 'bottom',
  width,
  disabled,
}: Placement & {
  trigger: ReactNode;
  triggerClassName: string;
  label: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  width?: number;
  disabled?: boolean;
}) {
  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger className={triggerClassName} disabled={disabled}>
        {trigger}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="menu-positioner" align={align} side={side} sideOffset={6}>
          <Popover.Popup className="menu-popup" aria-label={label} style={width ? { width } : undefined}>
            {children}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
