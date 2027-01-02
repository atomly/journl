import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-qeO1hJg_.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{i as o,n as s,r as c}from"./workspace-menus-a0D6ftEJ.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S;function C(){return(C=e((()=>{n(),i(),o(),l=a(),t(),{expect:u,fn:d,screen:f,waitFor:p}=__STORYBOOK_MODULE_TEST__,m={icon:`House`,id:`personal`,name:`Personal`},h={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},g=r.meta({args:{current:m,items:[m,h,{icon:`🌿`,id:`garden`,name:`Garden club`}],onCreate:d(),onEdit:d(),onSelect:d()},component:c}),_=g.story({play:async({canvas:e,userEvent:t,args:n})=>{let r=e.getByRole(`button`,{name:`Switch workspace, current workspace Personal`});await t.click(r),await t.click(await f.findByRole(`button`,{name:`Edit Work`})),await u(n.onEdit).toHaveBeenCalledWith(h),await t.click(r),await t.click(await f.findByRole(`button`,{name:`Work`})),await u(n.onSelect).toHaveBeenCalledWith(`work`),await t.click(r),await p(()=>u(f.getByRole(`dialog`,{name:`Workspaces`})).toBeVisible())}}),v=d(),y=e=>(0,l.jsx)(`div`,{className:`w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,l.jsx)(s,{...e,onDelete:v})}),b=g.story({play:async({canvas:e,userEvent:t,args:n})=>{let r=e.getByRole(`button`,{name:`Personal workspace`});await t.click(r),await u(await f.findByRole(`menuitemradio`,{name:`Personal`})).toBeChecked(),await t.click(f.getByRole(`menuitemradio`,{name:`Work`})),await u(n.onSelect).toHaveBeenCalledWith(`work`),await p(()=>u(f.queryByRole(`menu`)).toBeNull()),await t.click(r),await t.click(await f.findByRole(`menuitem`,{name:`Delete workspace…`})),await u(v).toHaveBeenCalledWith(m),await p(()=>u(f.queryByRole(`menu`)).toBeNull())},render:y}),x=g.story({args:{items:[m]},play:async({canvas:e,userEvent:t,args:n})=>{await t.click(e.getByRole(`button`,{name:`Personal workspace`})),await f.findByRole(`menu`),await u(f.getAllByRole(`menuitem`).map(e=>e.textContent)).toEqual([`Edit workspace`,`New workspace`]),await u(f.queryByRole(`menuitemradio`)).toBeNull(),await t.click(f.getByRole(`menuitem`,{name:`New workspace`})),await u(n.onCreate).toHaveBeenCalled(),await p(()=>u(f.queryByRole(`menu`)).toBeNull())},render:y}),S=[`HeaderMenu`,`SidebarHeading`,`SidebarHeadingWithOneWorkspace`],_.input.parameters={..._.input.parameters,docs:{..._.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole("button", {
      name: "Switch workspace, current workspace Personal",
    });
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("button", { name: "Edit Work" }),
    );
    await expect(args.onEdit).toHaveBeenCalledWith(work);
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole("button", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("work");
    // Leave it open, so the accessibility check covers the list too.
    await userEvent.click(trigger);
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Workspaces" })).toBeVisible(),
    );
  },
})`,..._.input.parameters?.docs?.source}}},b.input.parameters={...b.input.parameters,docs:{...b.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent, args }) => {
    const trigger = canvas.getByRole("button", { name: "Personal workspace" });
    await userEvent.click(trigger);
    await expect(
      await screen.findByRole("menuitemradio", { name: "Personal" }),
    ).toBeChecked();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Work" }));
    await expect(args.onSelect).toHaveBeenCalledWith("work");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete workspace…" }),
    );
    await expect(onDelete).toHaveBeenCalledWith(personal);
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
  render: renderHeading,
})`,...b.input.parameters?.docs?.source}}},x.input.parameters={...x.input.parameters,docs:{...x.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { items: [personal] },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Personal workspace" }),
    );
    await screen.findByRole("menu");
    await expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Edit workspace", "New workspace"]);
    await expect(screen.queryByRole("menuitemradio")).toBeNull();
    await userEvent.click(
      screen.getByRole("menuitem", { name: "New workspace" }),
    );
    await expect(args.onCreate).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
  render: renderHeading,
})`,...x.input.parameters?.docs?.source}}}})))()}C();export{_ as HeaderMenu,b as SidebarHeading,x as SidebarHeadingWithOneWorkspace,S as __namedExportsOrder};