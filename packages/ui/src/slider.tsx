// biome-ignore-all lint/suspicious/noArrayIndexKey: Slider thumbs are fixed positional slots.

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";

type SliderProps = SliderPrimitive.Root.Props & {
  /**
   * `dots` shows one dot for each value, like the dots below pictures on a
   * phone. They grow while someone presses them. Change their size with
   * `--dot` and `--pitch`, the distance from one dot to the next.
   */
  variant?: "line" | "dots";
};

function Slider({ variant = "line", ...props }: SliderProps) {
  return variant === "dots" ? <Dots {...props} /> : <Line {...props} />;
}

function Line({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  ...props
}: SliderPrimitive.Root.Props) {
  const values = value ?? defaultValue ?? min;
  const thumbCount = Array.isArray(values) ? values.length : 1;

  return (
    <SliderPrimitive.Root
      className={cn("data-vertical:h-full data-horizontal:w-full", className)}
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none select-none items-center data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col data-disabled:opacity-50">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative grow select-none overflow-hidden rounded-full bg-muted data-horizontal:h-1 data-vertical:h-full data-horizontal:w-full data-vertical:w-1"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="select-none bg-primary data-horizontal:h-full data-vertical:w-full"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbCount }, (_, index) => {
          return (
            <SliderPrimitive.Thumb
              data-slot="slider-thumb"
              key={index}
              className="relative block size-3 shrink-0 select-none rounded-full border border-ring bg-white ring-ring/50 transition-[color,box-shadow] after:absolute after:-inset-2 hover:ring-3 focus-visible:outline-hidden focus-visible:ring-3 active:ring-3 disabled:pointer-events-none disabled:opacity-50"
            />
          );
        })}
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

function Dots({
  "aria-label": label = "Page",
  className,
  max = 100,
  min = 0,
  ...props
}: SliderPrimitive.Root.Props) {
  const count = max - min + 1;
  return (
    <SliderPrimitive.Root
      className={cn(
        "w-fit [--dot:5px] [--pitch:11px] data-dragging:[--dot:7px] data-dragging:[--pitch:16px]",
        className,
      )}
      data-slot="slider"
      min={min}
      max={max}
      thumbAlignment="center"
      {...props}
    >
      <SliderPrimitive.Control
        className={cn(
          "group/dots relative h-4 w-[calc((var(--count)-1)*var(--pitch))] cursor-pointer touch-none select-none transition-[width,height] duration-180 data-dragging:h-6 motion-reduce:transition-none",
          // A finger needs more room than the dots show.
          "after:absolute after:-inset-x-4 after:-inset-y-1.5 pointer-coarse:after:-inset-y-3",
          // The pill behind them while they are pressed.
          "before:absolute before:-inset-x-4 before:inset-y-0 before:rounded-full before:bg-[color-mix(in_srgb,var(--foreground)_16%,var(--popover))] before:opacity-0 before:shadow-(--depth) before:transition-opacity before:duration-180 data-dragging:before:opacity-100 motion-reduce:before:transition-none",
        )}
        style={{ "--count": count }}
      >
        <SliderPrimitive.Track data-slot="slider-track" className="size-full">
          {Array.from({ length: count }, (_, index) => (
            <span
              key={index}
              className="-translate-1/2 absolute top-1/2 left-[calc(var(--index)*var(--pitch))] size-(--dot) rounded-full bg-foreground/30 transition-[left,width,height] duration-180 motion-reduce:transition-none forced-colors:bg-[GrayText]"
              style={{ "--index": index }}
            />
          ))}
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          className="size-(--dot) rounded-full bg-foreground outline-ring transition-[width,height] duration-180 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 motion-reduce:transition-none forced-colors:bg-[ButtonText]"
          getAriaLabel={() => label}
          getAriaValueText={(_, value) => `${value - min + 1} of ${count}`}
        />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
