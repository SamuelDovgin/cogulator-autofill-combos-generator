import clsx from 'clsx';
import { type ReactNode, useId, useRef } from 'react';

const placements = {
  /** Panel hangs below the trigger and extends toward the start edge. */
  start: '[position-area:block-end_span-inline-start] justify-self-end',
  /**
   * Panel hangs below the trigger, centered on it and shifted to stay on
   * screen. Spanning the full width lets it flip above on narrow screens.
   */
  center:
    '[position-area:block-end_span-all] supports-[position-area:block-end]:mx-2',
};

/**
 * Small anchored panel for guide details. A mouse hover previews it and a click
 * pins it open; touch and keyboard users toggle it with the trigger.
 */
export function GuidePopover({
  label,
  accessibleLabel,
  icon = false,
  placement = 'start',
  widthClassName = 'w-[min(18rem,calc(100vw-5rem))]',
  children,
}: {
  label: ReactNode;
  accessibleLabel?: string;
  /** Render the label as a square icon button. */
  icon?: boolean;
  placement?: keyof typeof placements;
  widthClassName?: string;
  children: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const preview = useRef(false);

  return (
    <div
      className="shrink-0"
      onPointerLeave={() => {
        if (preview.current) panel.current?.hidePopover();
      }}
    >
      <button
        type="button"
        popoverTarget={id}
        aria-label={accessibleLabel}
        onPointerEnter={({ pointerType, currentTarget }) => {
          if (
            pointerType !== 'mouse' ||
            panel.current?.matches(':popover-open')
          )
            return;
          currentTarget.click();
          preview.current = panel.current?.matches(':popover-open') ?? false;
        }}
        onClick={(event) => {
          if (!preview.current) return;
          event.preventDefault();
          preview.current = false;
        }}
        className={clsx(
          'min-h-7 rounded-md border border-amber-400/35 bg-amber-400/10 text-xs font-semibold whitespace-nowrap text-amber-100 hover:bg-amber-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300',
          icon ? 'inline-flex w-7 items-center justify-center' : 'px-2',
        )}
      >
        {label}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        onBeforeToggle={(event) => {
          if (event.newState === 'closed') preview.current = false;
        }}
        // Using a control inside a hover preview pins it open.
        onPointerDown={() => {
          preview.current = false;
        }}
        className={clsx(
          'fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl border border-amber-400/35 bg-slate-900 p-3 text-xs leading-relaxed text-slate-200 shadow-2xl [position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline] supports-[position-area:block-end]:inset-auto supports-[position-area:block-end]:m-0',
          placements[placement],
          widthClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
