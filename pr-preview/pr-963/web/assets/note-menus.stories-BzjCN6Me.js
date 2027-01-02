import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as o,r as s,t as c}from"./note-menus-C7vS1liS.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E;function D(){return(D=e((()=>{n(),i(),s(),l=a(),t(),{expect:u,fn:d,screen:f,waitFor:p}=__STORYBOOK_MODULE_TEST__,m=r.meta({args:{exploreHref:`#explore`,onDelete:d(),onMove:d()},component:o,decorators:[e=>(0,l.jsx)(`div`,{className:`flex justify-end p-6`,children:(0,l.jsx)(e,{})})],parameters:{a11y:{context:{exclude:[`[data-base-ui-focus-guard]`]}}}}),h={globals:{theme:`dark`}},g={globals:{viewport:{value:`mobile`}}},_=()=>f.getAllByRole(`menuitem`).map(({textContent:e})=>e),v=m.story({play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Page actions`});await n.click(r),await f.findByRole(`menu`),await u(_()).toEqual([`Explore this note`,`Move to…`,`Delete page`]),await n.click(f.getByRole(`menuitem`,{name:`Move to…`})),await u(e.onMove).toHaveBeenCalled(),await p(()=>u(f.queryByRole(`menu`)).toBeNull()),await n.click(r),await p(()=>u(f.getByRole(`menu`)).toBeVisible())}}),y=v.extend(h),b=v.extend(g),x=d(),S=m.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`button`,{name:`Entry actions`});await t.click(n),await f.findByRole(`menu`),await u(_()).toEqual([`Explore this note`,`Move to workspace…`,`Convert to page…`]),await u(f.getByRole(`menuitem`,{name:`Explore this note`})).toHaveAttribute(`href`,`#explore`),await t.click(f.getByRole(`menuitem`,{name:`Convert to page…`})),await u(x).toHaveBeenCalled(),await p(()=>u(f.queryByRole(`menu`)).toBeNull()),await t.click(n),await p(()=>u(f.getByRole(`menu`)).toBeVisible())},render:({exploreHref:e,onMove:t})=>(0,l.jsx)(c,{exploreHref:e,onConvert:x,onMove:t})}),C=S.extend(h),w=S.extend(g),T=m.story({play:async({canvas:e,userEvent:t})=>{await t.click(e.getByRole(`button`,{name:`Entry actions`})),await f.findByRole(`menu`),await u(_()).toEqual([`Explore this note`,`Convert to page…`])},render:({exploreHref:e})=>(0,l.jsx)(c,{exploreHref:e,onConvert:x})}),E=[`Page`,`PageDark`,`PageOnPhone`,`Entry`,`EntryDark`,`EntryOnPhone`,`EntryWithOneWorkspace`],v.input.parameters={...v.input.parameters,docs:{...v.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Page actions" });
    await userEvent.click(button);
    await screen.findByRole("menu");
    await expect(items()).toEqual([
      "Explore this note",
      "Move to…",
      "Delete page",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Move to…" }));
    await expect(args.onMove).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    // Leave it open, so the accessibility check covers the menu too.
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
  },
})`,...v.input.parameters?.docs?.source},description:{story:`The menu beside the title of a page.`,...v.input.parameters?.docs?.description}}},y.input.parameters={...y.input.parameters,docs:{...y.input.parameters?.docs,source:{originalSource:`Page.extend(dark)`,...y.input.parameters?.docs?.source}}},b.input.parameters={...b.input.parameters,docs:{...b.input.parameters?.docs,source:{originalSource:`Page.extend(phone)`,...b.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Entry actions" });
    await userEvent.click(button);
    await screen.findByRole("menu");
    await expect(items()).toEqual([
      "Explore this note",
      "Move to workspace…",
      "Convert to page…",
    ]);
    await expect(
      screen.getByRole("menuitem", { name: "Explore this note" }),
    ).toHaveAttribute("href", "#explore");
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Convert to page…" }),
    );
    await expect(convert).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await userEvent.click(button);
    await waitFor(() => expect(screen.getByRole("menu")).toBeVisible());
  },
  render: ({ exploreHref, onMove }) => (
    <EntryMenu exploreHref={exploreHref} onConvert={convert} onMove={onMove} />
  ),
})`,...S.input.parameters?.docs?.source},description:{story:`The menu beside the date of an entry.`,...S.input.parameters?.docs?.description}}},C.input.parameters={...C.input.parameters,docs:{...C.input.parameters?.docs,source:{originalSource:`Entry.extend(dark)`,...C.input.parameters?.docs?.source}}},w.input.parameters={...w.input.parameters,docs:{...w.input.parameters?.docs,source:{originalSource:`Entry.extend(phone)`,...w.input.parameters?.docs?.source}}},T.input.parameters={...T.input.parameters,docs:{...T.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Entry actions" }),
    );
    await screen.findByRole("menu");
    await expect(items()).toEqual(["Explore this note", "Convert to page…"]);
  },
  render: ({ exploreHref }) => (
    <EntryMenu exploreHref={exploreHref} onConvert={convert} />
  ),
})`,...T.input.parameters?.docs?.source},description:{story:`There is no other workspace to move it to.`,...T.input.parameters?.docs?.description}}}})))()}D();export{S as Entry,C as EntryDark,w as EntryOnPhone,T as EntryWithOneWorkspace,v as Page,y as PageDark,b as PageOnPhone,E as __namedExportsOrder};