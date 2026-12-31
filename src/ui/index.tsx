import { t } from "../i18n/i18n";
import {
  Button as ThemeButton, Dialog as ThemeDialog, DropdownMenu, Heading, Link as ThemeLink, IconButton, RadioCards, SegmentedControl, Select, Slider as ThemeSlider,
  Switch as ThemeSwitch, Table, Text, Theme,
} from "@radix-ui/themes";
import { Dialog } from "radix-ui";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ComponentProps, ReactNode } from "react";
import { isDark, radius, watchTheme } from "./themes";
import s from "./ui.module.css";

/** Everything on screen sits inside this. It wears the chosen theme. */
export const Design = ({ children }: { readonly children: ReactNode }) => {
  const dark = useSyncExternalStore(watchTheme, isDark);
  const corners = useSyncExternalStore(watchTheme, radius);
  return (
    <Theme appearance={dark ? "dark" : "light"} accentColor="gray" grayColor="gray" radius={corners}>
      {children}
    </Theme>
  );
};

/** Part of the page that is always dark, whatever the theme. */
export const Dark = ({ children }: { readonly children: ReactNode }) => (
  <Theme asChild data-night appearance="dark" accentColor="gray" grayColor="gray" radius="medium" hasBackground={false}>{children}</Theme>
);

const LOOKS = {
  /** The main thing to do on the screen. One at a time. */
  primary: { variant: "solid", highContrast: true },
  plain: { variant: "soft", highContrast: true },
} as const;

interface ButtonProps extends Omit<ComponentProps<"button">, "color"> {
  readonly look?: keyof typeof LOOKS | undefined;
  readonly big?: boolean;
}

export const Button = ({ look = "plain", big = false, ...props }: ButtonProps) => (
  <ThemeButton type="button" size={big ? "4" : "3"} {...LOOKS[look]} {...props} className={`${s.key} ${props.className ?? ""}`} data-look={look} />
);

/** One of a row of places to go: a picture with its name underneath. */
export const Tab = ({ icon, children, ...props }: Omit<ComponentProps<"button">, "color"> & { readonly icon: keyof typeof ICONS }) => (
  <ThemeButton type="button" size="3" variant="ghost" highContrast {...props} className={s.tab}>
    <Icon name={icon} />
    {children}
  </ThemeButton>
);

/** A section's title, with an optional control beside it. */
export const Title = ({ children, side }: { readonly children: ReactNode; readonly side?: ReactNode }) => (
  <div className={s.title}>
    <Heading as="h2" size="3" weight="medium">{children}</Heading>
    {side}
  </div>
);

/** A small link that leaves the app. */
export const OutLink = ({ href, children }: { readonly href: string; readonly children: ReactNode }) => (
  <ThemeLink href={href} target="_blank" rel="noreferrer" size="2" color="gray" underline="always">{children}</ThemeLink>
);

export const Muted = ({ children, ...props }: Omit<ComponentProps<"p">, "color">) => (
  <Text as="p" size="2" color="gray" {...props}>{children}</Text>
);

interface RowProps {
  readonly label: string;
  readonly children: ReactNode;
}

/** A setting: its name on the left, its control on the right. */
export const Row = ({ label, children }: RowProps) => (
  <div className={s.row}>
    <Text size="3">{label}</Text>
    {children}
  </div>
);

type Options<T extends string> = readonly (readonly [value: T, label: string])[];

/** The same function for good, which calls the latest one. Only for events, never while rendering. */
function useSteady<A extends readonly unknown[]>(latest: (...args: A) => void): (...args: A) => void {
  const current = useRef(latest);
  useLayoutEffect(() => { current.current = latest; });
  return useCallback((...args: A) => current.current(...args), []);
}
/** The same list until something in it changes. */
function useSame<T extends string>(options: Options<T>): Options<T> {
  "use no memo";
  return useMemo(() => options, [JSON.stringify(options)]);
}

interface ChoiceProps<T extends string> {
  readonly label: string;
  /** "" when nothing is chosen yet. */
  readonly value: T | "";
  readonly options: readonly (readonly [value: T, label: string])[];
  readonly onChange: (value: T) => void;
  /** Share out the whole width, for a control with many options. */
  readonly fill?: boolean;
}

/** Pick exactly one of a few options. Scrolls sideways when they don't fit. */
export const Choice = <T extends string>({ options, onChange, ...props }: ChoiceProps<T>) =>
  <Segments {...props} options={useSame(options)} onChange={useSteady(onChange as (next: string) => void)} />;

// Costly to draw, and there are many on the page, so only when it has changed.
const Segments = memo(({ label, value, options, onChange, fill = false }: ChoiceProps<string>) => (
  <div className={s.scroll} data-fill={fill}>
    <SegmentedControl.Root size="3" aria-label={label} value={value} onValueChange={onChange}>
      {options.map(([option, text]) => (
        <SegmentedControl.Item key={option} value={option}>{text}</SegmentedControl.Item>
      ))}
    </SegmentedControl.Root>
  </div>
));

interface SwitchProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

export const Switch = ({ label, checked, onChange }: SwitchProps) => (
  <ThemeSwitch size="3" highContrast className={s.switch} aria-label={label} checked={checked} onCheckedChange={onChange} />
);

interface CardsProps {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly groups: readonly (readonly [name: string, cards: readonly (readonly [value: string, name: string, picture: ReactNode])[]])[];
}

/** Pick exactly one by its picture. */
export const Cards = ({ label, value, onChange, groups }: CardsProps) => (
  <RadioCards.Root aria-label={label} value={value} onValueChange={onChange} color="gray" highContrast className={s.cards}>
    {groups.flatMap(([group, cards]) => [
      <p key={group} className={s.cardGroup}>{group}</p>,
      ...cards.map(([id, name, picture]) => (
        <RadioCards.Item key={id} value={id} className={s.card}>
          <span className={s.cardPicture} aria-hidden="true">{picture}</span>
          <span className={s.cardName}>{name}</span>
        </RadioCards.Item>
      )),
    ])}
  </RadioCards.Root>
);

interface StepperProps {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly from?: number;
  readonly to?: number;
  readonly by?: number;
}

export const Stepper = ({ label, value, onChange, from = 0, to = Infinity, by = 1 }: StepperProps) => (
  <div className={s.stepper} role="group" aria-label={label}>
    <IconButton
      className={s.key} size="3" variant="soft" highContrast aria-label={t("Fewer {label}", { label })}
      disabled={value <= from} onClick={() => onChange(value - by)}
    >
      <Icon name="minus" />
    </IconButton>
    <output>{value}</output>
    <IconButton className={s.key} size="3" variant="soft" highContrast aria-label={t("More {label}", { label })} disabled={value >= to} onClick={() => onChange(value + by)}>
      <Icon name="plus" />
    </IconButton>
  </div>
);

interface SliderProps {
  readonly label: string;
  /** What the value means, read out. */
  readonly text: string;
  readonly max: number;
  readonly value: number;
  readonly onChange: (value: number) => void;
}

export const Slider = ({ label, text, max, value, onChange }: SliderProps) => (
  <div className={s.slider}>
    <ThemeSlider
      size="3" highContrast aria-label={label} aria-valuetext={text}
      min={0} max={max} value={[value]} onValueChange={([next]) => onChange(next!)}
    />
  </div>
);

const ICONS = {
  minus: "M3 7.5h9", plus: "M3 7.5h9M7.5 3v9", left: "M9 3.5 5 7.5l4 4", right: "m6 3.5 4 4-4 4",
  camera: "M1.5 5a1 1 0 0 1 1-1h2l1-1.5h4L10.500 4h2a1 1 0 0 1 1 1v6.500a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1ZM7.500 5.700a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600Z",
  score: "M3 12.500V8.500M7.500 12.500v-10M12 12.500v-7",
  book: "M7.500 4.200C6.300 3.200 4.500 2.800 2 2.800v8.400c2.500 0 4.300.4 5.500 1.400 1.200-1 3-1.400 5.500-1.400V2.800c-2.500 0-4.300.4-5.500 1.400ZM7.500 4.200v8.400",
  star: "m7.500 1.800 1.700 3.700 4 .5-3 2.700.8 4-3.500-2-3.500 2 .8-4-3-2.700 4-.5Z",
  dragon: "M7.500 1.500c.8 3 4 4 4 7.300a4 4 0 0 1-8 0c0-1.600.8-2.500 1.700-3.300.2 1 .6 1.500 1.200 1.700C6 5 6.500 3 7.500 1.500Z",
  settings: "M2 4.500h5.500M11.500 4.500H13M2 10.500h1.500M7.500 10.500H13M9.500 2.700a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600ZM5.500 8.700a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600Z",
  close: "M4 4l7 7M11 4l-7 7",
  more: "M3 7.5h.01M7.5 7.5h.01M12 7.5h.01",
  sound: "M2 5.800v3.400h2.300l3.200 2.800V3L4.300 5.800ZM9.700 5.500a2.800 2.800 0 0 1 0 4M11.600 3.600a5.500 5.500 0 0 1 0 7.800",
  muted: "M2 5.800v3.400h2.300l3.200 2.800V3L4.300 5.800ZM10 5.700l3.500 3.600M13.500 5.700L10 9.300",
  play: "M4.5 3v9l7-4.500Z", pause: "M5 3.500v8M10 3.500v8",
} as const;

export const Icon = ({ name }: { readonly name: keyof typeof ICONS }) => (
  <svg width="18" height="18" viewBox="0 0 15 15" fill="none" stroke="currentColor" strokeLinecap="round"
    strokeLinejoin="round" strokeWidth={name === "more" ? 2 : 1.2} aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

export const IconAction = ({ icon, className = "", ...props }: Omit<ComponentProps<"button">, "color"> & {
  readonly icon: keyof typeof ICONS;
  readonly "aria-label": string;
}) => (
  <IconButton type="button" className={`${s.key} ${className}`} size="3" variant="soft" highContrast {...props}>
    <Icon name={icon} />
  </IconButton>
);

interface FullScreenProps {
  /** Read out, not shown. */
  readonly title: string;
  readonly children: ReactNode;
  readonly onClose: () => void;
}

/** Covers the page. Always dark, so what it shows is the brightest thing on the screen. */
export const FullScreen = ({ title, children, onClose }: FullScreenProps) => (
  <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
    <Dialog.Portal>
      <Theme asChild data-night appearance="dark" accentColor="gray" grayColor="gray" radius="medium">
        <Dialog.Content className={s.fullScreen} aria-label={title} aria-describedby={undefined}>
          <Dialog.Title hidden>{title}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Theme>
    </Dialog.Portal>
  </Dialog.Root>
);

interface MenuAction {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}
/** Something to do, or a menu of its own. */
export type MenuEntry = MenuAction | { readonly label: string; readonly items: readonly MenuAction[] };

interface MenuProps {
  /** The button that opens the menu. */
  readonly children: ReactNode;
  readonly items: readonly MenuEntry[];
}

const menuItem = ({ label, disabled = false, onSelect }: MenuAction) => (
  <DropdownMenu.Item key={label} disabled={disabled} onSelect={onSelect}>{label}</DropdownMenu.Item>
);

/** A menu inside it opens in its place: beside it, there is no room on a phone. */
export const Menu = ({ children, items }: MenuProps) => {
  const [inside, setInside] = useState<string | null>(null);
  const inner = items.find((item) => item.label === inside);
  const goTo = (label: string | null) => (event: Event) => { event.preventDefault(); setInside(label); };
  return (
    <DropdownMenu.Root modal={false} onOpenChange={(open) => open && setInside(null)}>
      <DropdownMenu.Trigger>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Content size="2" variant="soft" highContrast className={s.menu} collisionPadding={8}>
        {inner && "items" in inner ? (
          <>
            <DropdownMenu.Item key="back" ref={focusOn} onSelect={goTo(null)}><Icon name="left" />{t("Back")}</DropdownMenu.Item>
            {inner.items.map(menuItem)}
          </>
        ) : items.map((item) => "items" in item
          ? <DropdownMenu.Item key={item.label} aria-haspopup="menu" onSelect={goTo(item.label)}>{item.label}<Icon name="right" /></DropdownMenu.Item>
          : menuItem(item))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
};
/** A menu for something on the page, opened by holding it. `at` is where that is on the screen. */
export const MenuAt = ({ at, label, items, onClose }: { readonly at: DOMRect; readonly label: string; readonly items: readonly MenuAction[]; readonly onClose: () => void }) => (
  <DropdownMenu.Root open modal={false} onOpenChange={(open) => !open && onClose()}>
    <DropdownMenu.Trigger>
      <span className={s.anchor} aria-hidden="true" style={{ left: at.left, top: at.top, width: at.width, height: at.height }} />
    </DropdownMenu.Trigger>
    <DropdownMenu.Content size="2" variant="soft" highContrast className={s.menu} collisionPadding={8} aria-label={label}>
      {items.map(menuItem)}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
);
/** What had the focus has just gone. */
const focusOn = (item: HTMLElement | null) => item?.focus();

interface TogglesProps {
  readonly label: string;
  readonly names: readonly string[];
  /** Which are on, by position. */
  /** These get an outline, to look at again. */
  readonly unsure?: readonly number[];
  readonly value: readonly number[];
  readonly onChange: (value: readonly number[]) => void;
}

/** Any number of things that are each there or not, four to a row. */
export const Toggles = ({ label, names, value, unsure = [], onChange }: TogglesProps) => (
  <div className={s.toggles} role="group" aria-label={label}>
    {names.map((name, index) => {
      const on = value.includes(index);
      return (
        <Button
          key={name} look={on ? "primary" : "plain"} aria-pressed={on} data-unsure={unsure.includes(index)}
          onClick={() => onChange(on ? value.filter((other) => other !== index) : [...value, index].sort((a, b) => a - b))}
        >
          {name}
        </Button>
      );
    })}
  </div>
);

interface PickProps<T extends string> {
  /** Outlined, for a choice that changes the whole page. */
  /** Shown instead of the choice, on a button as small as an icon. */
  readonly badge?: string;
  readonly prominent?: boolean;
  readonly label: string;
  readonly value: T;
  readonly options: readonly (readonly [value: T, label: string])[];
  readonly onChange: (value: T) => void;
}

/** One of several, when there are too many to show side by side. */
export const Pick = <T extends string>({ options, onChange, ...props }: PickProps<T>) =>
  <Dropdown {...props} options={useSame(options)} onChange={useSteady(onChange as (next: string) => void)} />;

const Dropdown = memo(({ label, value, options, onChange, prominent, badge }: PickProps<string>) => (
  <Select.Root size="3" value={value} onValueChange={onChange}>
    {prominent ? (
      <Select.Trigger variant="surface" aria-label={label} className={s.prominent}>
        {options.find(([id]) => id === value)?.[1]}
      </Select.Trigger>
    ) : badge ? <Select.Trigger variant="soft" aria-label={label} data-untranslated className={`${s.key} ${s.badge}`}>{badge}</Select.Trigger>
    : <Select.Trigger variant="soft" aria-label={label} />}
    <Select.Content position="popper" variant="soft" highContrast>
      {options.map(([id, text]) => <Select.Item key={id} value={id}>{text}</Select.Item>)}
    </Select.Content>
  </Select.Root>
));

interface GridProps {
  /** Read out, not shown. */
  readonly label: string;
  readonly columns: readonly ReactNode[];
  /** The first cell of each names the row. */
  readonly rows: readonly (readonly ReactNode[])[];
}

/** Figures to look up. */
export const Grid = ({ label, columns, rows }: GridProps) => (
  <Table.Root size="1" className={s.grid}>
    <caption className={s.unseen}>{label}</caption>
    <Table.Header>
      <Table.Row>{columns.map((column, index) => <Table.ColumnHeaderCell key={index}>{column}</Table.ColumnHeaderCell>)}</Table.Row>
    </Table.Header>
    <Table.Body>
      {rows.map(([name, ...cells], index) => (
        <Table.Row key={index}>
          <Table.RowHeaderCell>{name}</Table.RowHeaderCell>
          {cells.map((cell, column) => <Table.Cell key={column}>{cell}</Table.Cell>)}
        </Table.Row>
      ))}
    </Table.Body>
  </Table.Root>
);

interface SheetProps {
  readonly title: string;
  /** The buttons at the end, if not just "Done". */
  readonly end?: ReactNode;
  readonly children: ReactNode;
  readonly onClose: () => void;
}

/** A panel over the page, for things that are set once. */
export const Sheet = ({ title, end, children, onClose }: SheetProps) => (
  <ThemeDialog.Root open onOpenChange={(open) => !open && onClose()}>
    <ThemeDialog.Content size="3" maxWidth="440px" aria-describedby={undefined}>
      <ThemeDialog.Title size="4" weight="medium">{title}</ThemeDialog.Title>
      {children}
      <div className={s.sheetEnd}>{end ?? <Button look="primary" onClick={onClose}>{t("Done")}</Button>}</div>
    </ThemeDialog.Content>
  </ThemeDialog.Root>
);
