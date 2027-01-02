import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-qeO1hJg_.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{r as o,t as s}from"./button-Brnhof9d.js";import{c,g as l,h as u,i as d,m as f,n as p,p as m,r as h,t as g}from"./dropdown-menu-BLXl926T.js";import{n as _,t as v}from"./trash-BZe8mscs.js";import{n as y,t as b}from"./createLucideIcon-D1mkzGBb.js";import{n as x,t as ee}from"./compass-ePrumCwB.js";import{n as S,t as C}from"./next-link-Cq-y72Vi.js";var w,T;function E(){return(E=e((()=>{y(),w={name:`file-output`,size:24,node:[[`path`,{d:`M4.226 20.925A2 2 0 0 0 6 22h12a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v3.127`,key:`wfxp4w`}],[`path`,{d:`M14 2v5a1 1 0 0 0 1 1h5`,key:`wfsgrz`}],[`path`,{d:`m5 11-3 3`,key:`1dgrs4`}],[`path`,{d:`m5 17-3-3h10`,key:`1mvvaf`}]]},w.node,T=b(w)})))()}var D,O;function k(){return(k=e((()=>{y(),D={name:`folder-input`,size:24,node:[[`path`,{d:`M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1`,key:`fm4g5t`}],[`path`,{d:`M2 13h10`,key:`pgb2dq`}],[`path`,{d:`m9 16 3-3-3-3`,key:`6m91ic`}]]},D.node,O=b(D)})))()}function A({children:e,exploreHref:t,label:n,ref:r}){return(0,N.jsxs)(g,{modal:!1,children:[(0,N.jsx)(m,{render:(0,N.jsx)(s,{ref:r,"aria-label":n,className:`pointer-coarse:size-11 size-10 text-muted-foreground`,size:`icon`,variant:`ghost`,children:(0,N.jsx)(u,{})})}),(0,N.jsx)(p,{align:`end`,children:(0,N.jsxs)(h,{children:[(0,N.jsxs)(d,{render:(0,N.jsx)(C,{href:t}),children:[(0,N.jsx)(ee,{}),`Explore this note`]}),e]})})]})}function j({onDelete:e,onMove:t,...n}){return(0,N.jsxs)(A,{label:`Page actions`,...n,children:[(0,N.jsxs)(d,{disabled:!t,onClick:t,children:[(0,N.jsx)(O,{}),`Move to…`]}),(0,N.jsx)(c,{}),(0,N.jsxs)(d,{onClick:e,variant:`destructive`,children:[(0,N.jsx)(v,{}),`Delete page`]})]})}function M({moving:e=!1,onConvert:t,onMove:n,...r}){return(0,N.jsxs)(A,{label:`Entry actions`,...r,children:[n&&(0,N.jsxs)(d,{disabled:e,onClick:n,children:[(0,N.jsx)(O,{}),`Move to workspace…`]}),(0,N.jsxs)(d,{disabled:e,onClick:t,children:[(0,N.jsx)(T,{}),`Convert to page…`]})]})}var N;function P(){return(P=e((()=>{o(),f(),x(),E(),k(),l(),_(),S(),N=a()})))()}var F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=e((()=>{n(),i(),P(),F=a(),t(),{expect:I,fn:L,screen:R,waitFor:z}=__STORYBOOK_MODULE_TEST__,B=r.meta({args:{exploreHref:`#explore`,onDelete:L(),onMove:L()},component:j,decorators:[e=>(0,F.jsx)(`div`,{className:`flex justify-end p-6`,children:(0,F.jsx)(e,{})})],parameters:{a11y:{context:{exclude:[`[data-base-ui-focus-guard]`]}}}}),V={globals:{theme:`dark`}},H={globals:{viewport:{value:`mobile`}}},U=()=>R.getAllByRole(`menuitem`).map(({textContent:e})=>e),W=B.story({play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Page actions`});await n.click(r),await R.findByRole(`menu`),await I(U()).toEqual([`Explore this note`,`Move to…`,`Delete page`]),await n.click(R.getByRole(`menuitem`,{name:`Move to…`})),await I(e.onMove).toHaveBeenCalled(),await z(()=>I(R.queryByRole(`menu`)).toBeNull()),await n.click(r),await z(()=>I(R.getByRole(`menu`)).toBeVisible())}}),G=W.extend(V),K=W.extend(H),q=L(),J=B.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`button`,{name:`Entry actions`});await t.click(n),await R.findByRole(`menu`),await I(U()).toEqual([`Explore this note`,`Move to workspace…`,`Convert to page…`]),await t.click(R.getByRole(`menuitem`,{name:`Convert to page…`})),await I(q).toHaveBeenCalled(),await z(()=>I(R.queryByRole(`menu`)).toBeNull()),await t.click(n),await z(()=>I(R.getByRole(`menu`)).toBeVisible())},render:({exploreHref:e,onMove:t})=>(0,F.jsx)(M,{exploreHref:e,onConvert:q,onMove:t})}),Y=J.extend(V),X=J.extend(H),Z=B.story({play:async({canvas:e,userEvent:t})=>{await t.click(e.getByRole(`button`,{name:`Entry actions`})),await R.findByRole(`menu`),await I(U()).toEqual([`Explore this note`,`Convert to page…`])},render:({exploreHref:e})=>(0,F.jsx)(M,{exploreHref:e,onConvert:q})}),Q=[`Page`,`PageDark`,`PageOnPhone`,`Entry`,`EntryDark`,`EntryOnPhone`,`EntryWithOneWorkspace`],W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...W.input.parameters?.docs?.source},description:{story:`The menu beside the title of a page.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`Page.extend(dark)`,...G.input.parameters?.docs?.source}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`Page.extend(phone)`,...K.input.parameters?.docs?.source}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Entry actions" });
    await userEvent.click(button);
    await screen.findByRole("menu");
    await expect(items()).toEqual([
      "Explore this note",
      "Move to workspace…",
      "Convert to page…",
    ]);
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
})`,...J.input.parameters?.docs?.source},description:{story:`The menu beside the date of an entry.`,...J.input.parameters?.docs?.description}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`Entry.extend(dark)`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`Entry.extend(phone)`,...X.input.parameters?.docs?.source}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...Z.input.parameters?.docs?.source},description:{story:`There is no other workspace to move it to.`,...Z.input.parameters?.docs?.description}}}})))()}$();export{J as Entry,Y as EntryDark,X as EntryOnPhone,Z as EntryWithOneWorkspace,W as Page,G as PageDark,K as PageOnPhone,Q as __namedExportsOrder};