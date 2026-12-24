import { expect, test } from "vitest";
import { workspaceIdentity } from "./identity";

test.each(["House", "BriefcaseBusiness", "😊", "🏳️‍🌈", "👩🏾‍💻", "🇪🇸"])(
  "Workspace accepts one icon or emoji (%s)",
  (icon) => {
    expect(workspaceIdentity.parse({ icon, name: "  Travel  " })).toEqual({
      icon,
      name: "Travel",
    });
  },
);
test.each(["", "Flask", "../icon.png", "🐶🐱", "word"])(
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
