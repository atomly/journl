import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as s,t as c}from"./input-DfaksAum.js";import{i as l,n as u,r as d}from"./workspace-menus--keNXi8S.js";var f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D;function O(){return(O=e((()=>{n(),s(),f=a(),i(),l(),p=o(),t(),{expect:m,fn:h,screen:g,waitFor:_}=__STORYBOOK_MODULE_TEST__,v={icon:`House`,id:`personal`,name:`Personal`},y={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},b=r.meta({args:{current:v,items:[v,y,{icon:`🌿`,id:`garden`,name:`Garden club`}],onCreate:h(),onEdit:h(),onSelect:h()},component:d}),x=b.story({play:async({canvas:e,userEvent:t,args:n})=>{let r=e.getByRole(`button`,{name:`Switch workspace, current workspace Personal`});await t.click(r),await t.click(await g.findByRole(`button`,{name:`Edit Work`})),await m(n.onEdit).toHaveBeenCalledWith(y),await t.click(r),await t.click(await g.findByRole(`button`,{name:`Work`})),await m(n.onSelect).toHaveBeenCalledWith(`work`),await t.click(r),await _(()=>m(g.getByRole(`dialog`,{name:`Workspaces`})).toBeVisible())}}),S=b.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`button`,{name:`Switch workspace, current workspace Personal`}),r=()=>_(()=>m(g.queryByRole(`dialog`)).toBeNull());await t.click(n),await g.findByRole(`dialog`,{name:`Workspaces`}),await t.keyboard(`{Escape}`),await r(),await m(n).toHaveFocus(),await t.click(n),await t.click(await g.findByRole(`button`,{name:`Personal`})),await r(),await m(n).toHaveFocus(),await t.click(n),await t.click(await g.findByRole(`button`,{name:`New workspace`})),await r(),await m(e.getByRole(`textbox`,{name:`Name`})).toHaveFocus()},render:function(e){let[t,n]=(0,f.useState)(!1);return(0,p.jsxs)(p.Fragment,{children:[(0,p.jsx)(d,{...e,onCreate:()=>n(!0)}),t&&(0,p.jsx)(c,{"aria-label":`Name`,autoFocus:!0})]})}}),C=h(),w=e=>(0,p.jsx)(`div`,{className:`w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,p.jsx)(u,{...e,onDelete:C})}),T=b.story({play:async({canvas:e,userEvent:t,args:n})=>{let r=e.getByRole(`button`,{name:`Personal workspace`});await t.click(r),await m(await g.findByRole(`menuitemradio`,{name:`Personal`})).toBeChecked(),await t.click(g.getByRole(`menuitemradio`,{name:`Work`})),await m(n.onSelect).toHaveBeenCalledWith(`work`),await _(()=>m(g.queryByRole(`menu`)).toBeNull()),await t.click(r),await t.click(await g.findByRole(`menuitem`,{name:`Delete workspace…`})),await m(C).toHaveBeenCalledWith(v),await _(()=>m(g.queryByRole(`menu`)).toBeNull())},render:w}),E=b.story({args:{items:[v]},play:async({canvas:e,userEvent:t,args:n})=>{await t.click(e.getByRole(`button`,{name:`Personal workspace`})),await g.findByRole(`menu`),await m(g.getAllByRole(`menuitem`).map(e=>e.textContent)).toEqual([`Edit workspace`,`New workspace`]),await m(g.queryByRole(`menuitemradio`)).toBeNull(),await t.click(g.getByRole(`menuitem`,{name:`New workspace`})),await m(n.onCreate).toHaveBeenCalled(),await _(()=>m(g.queryByRole(`menu`)).toBeNull())},render:w}),D=[`HeaderMenu`,`HeaderMenuFocus`,`SidebarHeading`,`SidebarHeadingWithOneWorkspace`],x.input.parameters={...x.input.parameters,docs:{...x.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...x.input.parameters?.docs?.source}}},S.input.parameters={...S.input.parameters,docs:{...S.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", {
      name: "Switch workspace, current workspace Personal",
    });
    const gone = () =>
      waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(trigger);
    await screen.findByRole("dialog", { name: "Workspaces" });
    await userEvent.keyboard("{Escape}");
    await gone();
    await expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("button", { name: "Personal" }),
    );
    await gone();
    await expect(trigger).toHaveFocus();
    // But not when the menu opened something else to write in.
    await userEvent.click(trigger);
    await userEvent.click(
      await screen.findByRole("button", { name: "New workspace" }),
    );
    await gone();
    await expect(canvas.getByRole("textbox", { name: "Name" })).toHaveFocus();
  },
  render: function Render(args) {
    const [creating, setCreating] = useState(false);
    return (
      <>
        <WorkspaceMenu {...args} onCreate={() => setCreating(true)} />
        {creating && <Input aria-label="Name" autoFocus />}
      </>
    );
  },
})`,...S.input.parameters?.docs?.source},description:{story:`The button has the focus again, so a screen reader goes on from there.`,...S.input.parameters?.docs?.description}}},T.input.parameters={...T.input.parameters,docs:{...T.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...T.input.parameters?.docs?.source}}},E.input.parameters={...E.input.parameters,docs:{...E.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...E.input.parameters?.docs?.source}}}})))()}O();export{x as HeaderMenu,S as HeaderMenuFocus,T as SidebarHeading,E as SidebarHeadingWithOneWorkspace,D as __namedExportsOrder};