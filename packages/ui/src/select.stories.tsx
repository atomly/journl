import { expect, screen } from "storybook/test";
import preview from "../.storybook/preview";
import { Field, FieldLabel } from "./field";
import { Input } from "./input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./select";

const FOLDERS = ["Personal", "Garden", "Garden / Vegetables"].map((name) => ({
  label: name,
  value: name,
}));

const options = (
  <SelectContent alignItemWithTrigger={false}>
    {FOLDERS.map(({ label, value }) => (
      <SelectItem key={value} value={value}>
        {label}
      </SelectItem>
    ))}
  </SelectContent>
);

const meta = preview.meta({
  args: { "aria-invalid": false, disabled: false },
  component: SelectTrigger,
  parameters: {
    docs: {
      description: {
        component:
          "The default size is a field of a form and looks like Input. The small size is for a filter beside other controls.",
      },
    },
  },
  render: (args) => (
    <div className="flex w-80 flex-col gap-4">
      <Field>
        <FieldLabel htmlFor="select-title">Title</FieldLabel>
        <Input
          aria-invalid={args["aria-invalid"]}
          defaultValue="Plans for the garden"
          disabled={args.disabled}
          id="select-title"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="select-folder">Folder</FieldLabel>
        <Select defaultValue="Garden" items={FOLDERS}>
          <SelectTrigger {...args} className="w-full" id="select-folder">
            <SelectValue />
          </SelectTrigger>
          {options}
        </Select>
      </Field>
    </div>
  ),
});

export const BesideAnInput = meta.story({
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByRole("textbox", { name: "Title" });
    const select = canvas.getByRole("combobox", { name: "Folder" });
    const look = (element: HTMLElement) => {
      const { backgroundColor, borderRadius, fontSize, height, paddingLeft } =
        getComputedStyle(element);
      return { backgroundColor, borderRadius, fontSize, height, paddingLeft };
    };
    await expect(look(select)).toEqual(look(input));
    await userEvent.click(select);
    await userEvent.click(
      await screen.findByRole("option", { name: "Garden / Vegetables" }),
    );
    await expect(select).toHaveTextContent("Garden / Vegetables");
  },
});
export const Disabled = meta.story({ args: { disabled: true } });
export const Invalid = meta.story({ args: { "aria-invalid": true } });
export const Small = meta.story({
  render: () => (
    <Select defaultValue="Personal" items={FOLDERS}>
      <SelectTrigger aria-label="Folder" size="sm">
        <SelectValue />
      </SelectTrigger>
      {options}
    </Select>
  ),
});
export const DarkBesideAnInput = BesideAnInput.extend({
  globals: { theme: "dark" },
});
export const DarkDisabled = Disabled.extend({ globals: { theme: "dark" } });
export const DarkInvalid = Invalid.extend({ globals: { theme: "dark" } });
export const DarkSmall = Small.extend({ globals: { theme: "dark" } });
