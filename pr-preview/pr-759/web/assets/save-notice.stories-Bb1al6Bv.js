import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-CfH9FyMe.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,t as s}from"./save-notice-BUkBFu4z.js";var c,l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j,M;function N(){return(N=e((()=>{n(),i(),o(),c=a(),t(),{expect:l,fn:u,waitFor:d,within:f}=__STORYBOOK_MODULE_TEST__,p={busy:!0,discard:u(),href:`/pages/1`,id:`page:1`,retry:u(),status:`ready`},m={kind:`conflict`,unsaved:!0,write:{...p,issue:`These edits could not be saved. You can copy them from the editor before you discard them.`,status:`conflict`}},h=r.meta({args:{onMinimize:u(),onReload:u(),problem:{kind:`offline`,unsaved:!1}},component:s,decorators:[e=>(0,c.jsx)(`div`,{className:`flex justify-end`,children:(0,c.jsx)(e,{})})],parameters:{docs:{description:{component:`Shown in the app header when writing cannot be saved, instead of the save indicator. Press the label to see what happened and what to do.`}}},tags:[`ai-generated`]}),g=h.story({play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=f(t.ownerDocument.body);await l(await r.findByRole(`dialog`)).toHaveTextContent(`You can keep writing.`)}}),_=h.story({args:{documentHref:p.href,problem:{kind:`offline`,unsaved:!0,write:p}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=await f(t.ownerDocument.body).findByRole(`dialog`);await l(r).toHaveTextContent(`Your edits will be saved once the connection is back.`),await l(f(r).getByRole(`link`,{name:`Open document`})).toHaveAttribute(`href`,`/pages/1`)}}),v=h.story({args:{problem:{kind:`reload`,unsaved:!1}},play:async({args:e,canvasElement:t,userEvent:n})=>{let r=t.ownerDocument.activeElement;await n.keyboard(`s`);let i=await f(t.ownerDocument.body).findByRole(`dialog`);await d(()=>l(i).toBeVisible()),await n.keyboard(`till writing `),await l(t.ownerDocument.activeElement).toBe(r),await l(e.onReload).not.toHaveBeenCalled(),await n.click(f(i).getByRole(`button`,{name:`Reload`})),await l(e.onReload).toHaveBeenCalledOnce()}}),y=h.story({args:{problem:{kind:`reload`,unsaved:!1}},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{t.getByRole(`button`,{name:`Reload`}).focus(),await r.keyboard(`{Enter}`);let i=await f(n.ownerDocument.body).findByRole(`dialog`);await d(()=>l(f(i).getByRole(`button`,{name:`Reload`})).toHaveFocus()),await r.keyboard(`{Enter}`),await l(e.onReload).toHaveBeenCalledOnce()}}),b=h.story({args:{problem:{kind:`failed`,unsaved:!0,write:{...p,status:`failed`}}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Title not saved`}));let r=f(t.ownerDocument.body);await n.click(await r.findByRole(`button`,{name:`Try again`})),await l(p.retry).toHaveBeenCalled()}}),x=h.story({args:{problem:m},play:async({args:e,canvasElement:t,userEvent:n})=>{let r=f(t.ownerDocument.body),i=await r.findByRole(`alertdialog`);await l(i).toHaveTextContent(`could not be saved`),await n.click(r.getByRole(`button`,{name:`Review my edits first`})),await l(e.onMinimize).toHaveBeenLastCalledWith(!0)}}),S=h.story({args:{minimized:!0,problem:m},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{let i=f(n.ownerDocument.body);await l(i.queryByRole(`alertdialog`)).toBeNull(),await r.click(t.getByRole(`button`,{name:`Editing paused`})),await l(e.onMinimize).toHaveBeenLastCalledWith(!1)}}),C=h.story({args:{problem:{kind:`conflict`,unsaved:!1,write:{...p,busy:!1,issue:`This document is no longer available.`,status:`conflict`}}},play:async({canvasElement:e})=>{let t=f(e.ownerDocument.body),n=await t.findByRole(`alertdialog`);await d(()=>l(n).toBeVisible()),await l(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),w=h.story({args:{problem:{kind:`unavailable`,unsaved:!1,write:{...p,busy:!1,issue:`Try reopening this document. If it still won’t open, contact support.`,status:`unavailable`}}},play:async({canvasElement:e})=>{let t=f(e.ownerDocument.body);await l(await t.findByRole(`alertdialog`)).toHaveTextContent(`This document can’t be edited safely.`),await l(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),T=h.story({args:{problem:{kind:`unreadable`,unsaved:!1,write:{busy:!1,id:`view:1`,issue:`The writing of Wednesday, December 23 can’t be shown. It has not been changed.`,status:`unreadable`}}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{let r=f(t.ownerDocument.body);await l(r.queryByRole(`dialog`)).toBeNull(),await l(r.queryByRole(`alertdialog`)).toBeNull(),await n.click(e.getByRole(`button`,{name:`Entry not opened`}));let i=await r.findByRole(`dialog`);await l(i).toHaveTextContent(`Wednesday, December 23`),await l(i).toHaveTextContent(`Your other entries are saved.`)}}),E=T.extend({globals:{theme:`dark`}}),D=b.extend({globals:{theme:`dark`}}),O=x.extend({globals:{theme:`dark`}}),k=_.extend({globals:{theme:`dark`}}),A=w.extend({globals:{theme:`dark`}}),j=x.extend({globals:{viewport:{value:`mobile`}}}),M=[`Offline`,`OfflineWithUnsavedEdits`,`OutdatedTab`,`OutdatedTabWithKeyboard`,`TitleNotSaved`,`EditingPaused`,`ReviewingPausedEdits`,`NoLongerAvailable`,`CannotBeOpened`,`EntryNotOpened`,`DarkEntryNotOpened`,`DarkTitleNotSaved`,`DarkEditingPaused`,`DarkOffline`,`DarkCannotBeOpened`,`PhoneEditingPaused`],g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("dialog")).toHaveTextContent(
      "You can keep writing.",
    );
  },
})`,...g.input.parameters?.docs?.source}}},_.input.parameters={..._.input.parameters,docs:{..._.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    documentHref: unsavedPage.href,
    problem: { kind: "offline", unsaved: true, write: unsavedPage },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await expect(details).toHaveTextContent(
      "Your edits will be saved once the connection is back.",
    );
    await expect(
      within(details).getByRole("link", { name: "Open document" }),
    ).toHaveAttribute("href", "/pages/1");
  },
})`,..._.input.parameters?.docs?.source}}},v.input.parameters={...v.input.parameters,docs:{...v.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  play: async ({ args, canvasElement, userEvent }) => {
    const typingIn = canvasElement.ownerDocument.activeElement;
    // The notice opens in the middle of a sentence and leaves the focus there.
    await userEvent.keyboard("s");
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() => expect(details).toBeVisible());
    await userEvent.keyboard("till writing ");
    await expect(canvasElement.ownerDocument.activeElement).toBe(typingIn);
    await expect(args.onReload).not.toHaveBeenCalled();
    await userEvent.click(
      within(details).getByRole("button", { name: "Reload" }),
    );
    await expect(args.onReload).toHaveBeenCalledOnce();
  },
})`,...v.input.parameters?.docs?.source}}},y.input.parameters={...y.input.parameters,docs:{...y.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    canvas.getByRole("button", { name: "Reload" }).focus();
    await userEvent.keyboard("{Enter}");
    const page = within(canvasElement.ownerDocument.body);
    const details = await page.findByRole("dialog");
    await waitFor(() =>
      expect(
        within(details).getByRole("button", { name: "Reload" }),
      ).toHaveFocus(),
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onReload).toHaveBeenCalledOnce();
  },
})`,...y.input.parameters?.docs?.source}}},b.input.parameters={...b.input.parameters,docs:{...b.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      kind: "failed",
      unsaved: true,
      write: { ...unsavedPage, status: "failed" },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Title not saved" }),
    );
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await page.findByRole("button", { name: "Try again" }),
    );
    await expect(unsavedPage.retry).toHaveBeenCalled();
  },
})`,...b.input.parameters?.docs?.source}}},x.input.parameters={...x.input.parameters,docs:{...x.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: paused },
  play: async ({ args, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("could not be saved");
    await userEvent.click(
      page.getByRole("button", { name: "Review my edits first" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(true);
  },
})`,...x.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { minimized: true, problem: paused },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Editing paused" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(false);
  },
})`,...S.input.parameters?.docs?.source}}},C.input.parameters={...C.input.parameters,docs:{...C.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      kind: "conflict",
      unsaved: false,
      write: {
        ...unsavedPage,
        busy: false,
        issue: "This document is no longer available.",
        status: "conflict",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    // It fades in.
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
})`,...C.input.parameters?.docs?.source}}},w.input.parameters={...w.input.parameters,docs:{...w.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      kind: "unavailable",
      unsaved: false,
      write: {
        ...unsavedPage,
        busy: false,
        issue:
          "Try reopening this document. If it still won’t open, contact support.",
        status: "unavailable",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("alertdialog")).toHaveTextContent(
      "This document can’t be edited safely.",
    );
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
})`,...w.input.parameters?.docs?.source},description:{story:`The saved note is damaged, or needs a newer editor.`,...w.input.parameters?.docs?.description}}},T.input.parameters={...T.input.parameters,docs:{...T.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      kind: "unreadable",
      unsaved: false,
      write: {
        busy: false,
        id: "view:1",
        issue:
          "The writing of Wednesday, December 23 can’t be shown. It has not been changed.",
        status: "unreadable",
      },
    },
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.queryByRole("dialog")).toBeNull();
    await expect(page.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry not opened" }),
    );
    const details = await page.findByRole("dialog");
    await expect(details).toHaveTextContent("Wednesday, December 23");
    await expect(details).toHaveTextContent("Your other entries are saved.");
  },
})`,...T.input.parameters?.docs?.source},description:{story:`The rest of the journal still works, so it waits until it is pressed.`,...T.input.parameters?.docs?.description}}},E.input.parameters={...E.input.parameters,docs:{...E.input.parameters?.docs,source:{originalSource:`EntryNotOpened.extend({
  globals: { theme: "dark" },
})`,...E.input.parameters?.docs?.source}}},D.input.parameters={...D.input.parameters,docs:{...D.input.parameters?.docs,source:{originalSource:`TitleNotSaved.extend({
  globals: { theme: "dark" },
})`,...D.input.parameters?.docs?.source}}},O.input.parameters={...O.input.parameters,docs:{...O.input.parameters?.docs,source:{originalSource:`EditingPaused.extend({
  globals: { theme: "dark" },
})`,...O.input.parameters?.docs?.source}}},k.input.parameters={...k.input.parameters,docs:{...k.input.parameters?.docs,source:{originalSource:`OfflineWithUnsavedEdits.extend({
  globals: { theme: "dark" },
})`,...k.input.parameters?.docs?.source}}},A.input.parameters={...A.input.parameters,docs:{...A.input.parameters?.docs,source:{originalSource:`CannotBeOpened.extend({
  globals: { theme: "dark" },
})`,...A.input.parameters?.docs?.source}}},j.input.parameters={...j.input.parameters,docs:{...j.input.parameters?.docs,source:{originalSource:`EditingPaused.extend({
  globals: { viewport: { value: "mobile" } },
})`,...j.input.parameters?.docs?.source}}}})))()}N();export{w as CannotBeOpened,A as DarkCannotBeOpened,O as DarkEditingPaused,E as DarkEntryNotOpened,k as DarkOffline,D as DarkTitleNotSaved,x as EditingPaused,T as EntryNotOpened,C as NoLongerAvailable,g as Offline,_ as OfflineWithUnsavedEdits,v as OutdatedTab,y as OutdatedTabWithKeyboard,j as PhoneEditingPaused,S as ReviewingPausedEdits,b as TitleNotSaved,M as __namedExportsOrder};