import { expect, test } from "vitest";
import { emoji } from "./emoji";
import { iconLabel, workspaceIcons } from "./icon-names";
import { unusedWorkspaceIcon, workspaceIdentity } from "./identity";

test.each(["House", "BriefcaseBusiness", "😊", "🏳️‍🌈", "👩🏾‍💻", "🇪🇸"])(
  "Workspace accepts one icon or emoji (%s)",
  (icon) => {
    expect(workspaceIdentity.parse({ icon, name: "  Travel  " })).toEqual({
      icon,
      name: "Travel",
    });
  },
);
test.each(["", "toString", "Flask", "../icon.png", "🐶🐱", "word"])(
  "Workspace rejects invalid icon (%s)",
  (icon) => {
    expect(workspaceIdentity.safeParse({ icon, name: "Test" }).success).toBe(
      false,
    );
  },
);
test.each([" ", "x".repeat(41)])(
  "Reject an empty or oversized workspace name (%s)",
  (name) => {
    expect(workspaceIdentity.safeParse({ icon: "House", name }).success).toBe(
      false,
    );
  },
);

test("Everything in the picker can be saved", () => {
  const offered = [
    ...workspaceIcons.map(([icon]) => icon),
    ...emoji.map(({ icon }) => icon),
  ];
  expect(offered.length).toBeGreaterThan(1900);
  expect(
    offered.filter(
      (icon) => !workspaceIdentity.safeParse({ icon, name: "Test" }).success,
    ),
  ).toEqual([]);
});
test("Icons are named in plain words", () => {
  expect(["House", "Building2", "IceCreamCone"].map(iconLabel)).toEqual([
    "House",
    "Building",
    "Ice cream cone",
  ]);
});
test("A new workspace gets the first icon that is free", () => {
  expect(unusedWorkspaceIcon([])).toBe("House");
  expect(unusedWorkspaceIcon(["House", "🧳"])).toBe("BriefcaseBusiness");
});
