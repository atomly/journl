import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-Df2a_K2L.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-242VQQM5-CCLELUHC.js";import{a as s,c,d as l,i as u,l as ee,n as te,o as ne,r as re,s as ie,t as ae,u as d}from"./save-notice-dyomwgk4.js";import{D as f,St as oe,T as se,n as ce,t as le,xt as ue}from"./definition-k8EgG7o-.js";import{a as p,i as m,n as h,o as g,r as _,t as v}from"./schemas-tkCBz9mE.js";function y(e){let t=e.replace(/[0-9a-f]/gi,e=>(15-Number.parseInt(e,16)).toString(16));if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t))return t;let n=(8|Number.parseInt(t[19]??`0`,16)&3).toString(16);return`${t.slice(0,14)}4${t.slice(15,19)}${n}${t.slice(20)}`}function b({blocks:e,definition:t,documentId:n}){let r=e?.length?f({blocks:e,definition:t}):f({blocks:[de(t,n)],definition:t});return{documentId:n,revision:0,state:d(r)}}function de(e,t){let{name:n,optionalProps:r}=ue(e);return v(e).parseBlock({id:y(t),type:n,...!r&&{props:{}}})}function x(){return(x=e((()=>{se(),oe(),h(),l()})))()}function fe({document:e,...t}){let n=m({...t,definition:e.definition},t=>ne({...t,document:e}),e),r=n.error!==void 0;return(0,S.useEffect)(()=>{if(r)return ee(e)},[e,r]),n}var S;function C(){return(C=e((()=>{S=a(),ie(),c(),_()})))()}var w;function T(){return(T=e((()=>{x(),le(),w=e=>b({definition:ce,documentId:e})})))()}function pe(){let{document:e}=s(P),{editor:t}=fe({document:e,editable:!1});return(0,E.jsx)(p,{editor:t})}var E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=e((()=>{n(),g(),C(),T(),u(),i(),te(),E=o(),t(),{expect:D,fn:O,waitFor:k,within:A}=__STORYBOOK_MODULE_TEST__,j=`/pages/1`,M=O(),N={discard:O(),href:j,kind:`refused`,unsaved:!0},P=w(`11111111-1111-4111-8111-111111111111`),F=r.meta({args:{onMinimize:O(),onReload:O(),problem:{kind:`offline`,unsaved:!1}},component:ae,decorators:[e=>(0,E.jsx)(`div`,{className:`flex justify-end`,children:(0,E.jsx)(e,{})})],parameters:{docs:{description:{component:`Shown in the app header when writing cannot be saved, instead of the save indicator. Press the label to see what happened and what to do.`}}},tags:[`ai-generated`]}),I=F.story({play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=A(t.ownerDocument.body);await D(await r.findByRole(`dialog`)).toHaveTextContent(`You can keep writing.`)}}),L=F.story({args:{documentHref:j,problem:{href:j,kind:`offline`,unsaved:!0}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=await A(t.ownerDocument.body).findByRole(`dialog`);await D(r).toHaveTextContent(`Your edits will be saved once the connection is back.`),await D(A(r).getByRole(`link`,{name:`Open document`})).toHaveAttribute(`href`,`/pages/1`)}}),R=F.story({args:{problem:{kind:`outdated`,unsaved:!1}},decorators:[e=>(0,E.jsxs)(re,{account:`storybook`,children:[(0,E.jsx)(e,{}),(0,E.jsx)(pe,{})]})],play:async({args:e,canvasElement:t,userEvent:n})=>{let r=t.ownerDocument.activeElement;await n.keyboard(`s`);let i=await A(t.ownerDocument.body).findByRole(`dialog`);await k(()=>D(i).toBeVisible()),await n.keyboard(`till writing `),await D(t.ownerDocument.activeElement).toBe(r),await D(e.onReload).not.toHaveBeenCalled(),await n.click(A(i).getByRole(`button`,{name:`Reload`})),await D(e.onReload).toHaveBeenCalledOnce()}}),z=F.story({args:{problem:{kind:`outdated`,unsaved:!1}},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{t.getByRole(`button`,{name:`Reload`}).focus(),await r.keyboard(`{Enter}`);let i=await A(n.ownerDocument.body).findByRole(`dialog`);await k(()=>D(A(i).getByRole(`button`,{name:`Reload`})).toHaveFocus()),await r.keyboard(`{Enter}`),await D(e.onReload).toHaveBeenCalledOnce()}}),B=F.story({args:{problem:{href:j,kind:`title not saved`,tryAgain:M,unsaved:!0}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Title not saved`}));let r=A(t.ownerDocument.body);await n.click(await r.findByRole(`button`,{name:`Try again`})),await D(M).toHaveBeenCalled()}}),V=F.story({args:{problem:N},play:async({args:e,canvasElement:t,userEvent:n})=>{let r=A(t.ownerDocument.body),i=await r.findByRole(`alertdialog`);await D(i).toHaveTextContent(`could not be saved`),await n.click(r.getByRole(`button`,{name:`Review my edits first`})),await D(e.onMinimize).toHaveBeenLastCalledWith(!0)}}),H=F.story({args:{minimized:!0,problem:N},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{let i=A(n.ownerDocument.body);await D(i.queryByRole(`alertdialog`)).toBeNull(),await r.click(t.getByRole(`button`,{name:`Editing paused`})),await D(e.onMinimize).toHaveBeenLastCalledWith(!1)}}),U=F.story({args:{problem:{discard:O(),href:j,kind:`missing`,unsaved:!1}},play:async({canvasElement:e})=>{let t=A(e.ownerDocument.body),n=await t.findByRole(`alertdialog`);await k(()=>D(n).toBeVisible()),await D(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),W=F.story({args:{problem:{href:j,kind:`stopped`,unsaved:!1}},play:async({canvasElement:e})=>{let t=A(e.ownerDocument.body);await D(await t.findByRole(`alertdialog`)).toHaveTextContent(`This document can’t be edited safely.`),await D(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),G=F.story({args:{problem:{href:`/w/1/journal/2026-12-23`,kind:`unreadable`,unsaved:!1}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{let r=A(t.ownerDocument.body);await D(r.queryByRole(`dialog`)).toBeNull(),await D(r.queryByRole(`alertdialog`)).toBeNull(),await n.click(e.getByRole(`button`,{name:`Entry not opened`}));let i=await r.findByRole(`dialog`);await D(i).toHaveTextContent(`Wednesday, December 23`),await D(i).toHaveTextContent(`Your other entries are saved.`)}}),K=G.extend({globals:{theme:`dark`}}),q=B.extend({globals:{theme:`dark`}}),J=V.extend({globals:{theme:`dark`}}),Y=L.extend({globals:{theme:`dark`}}),X=W.extend({globals:{theme:`dark`}}),Z=V.extend({globals:{viewport:{value:`mobile`}}}),Q=[`Offline`,`OfflineWithUnsavedEdits`,`OutdatedTab`,`OutdatedTabWithKeyboard`,`TitleNotSaved`,`EditingPaused`,`ReviewingPausedEdits`,`NoLongerAvailable`,`CannotBeOpened`,`EntryNotOpened`,`DarkEntryNotOpened`,`DarkTitleNotSaved`,`DarkEditingPaused`,`DarkOffline`,`DarkCannotBeOpened`,`PhoneEditingPaused`],I.input.parameters={...I.input.parameters,docs:{...I.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("dialog")).toHaveTextContent(
      "You can keep writing.",
    );
  },
})`,...I.input.parameters?.docs?.source}}},L.input.parameters={...L.input.parameters,docs:{...L.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    documentHref: href,
    problem: { href, kind: "offline", unsaved: true },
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
})`,...L.input.parameters?.docs?.source}}},R.input.parameters={...R.input.parameters,docs:{...R.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: { kind: "outdated", unsaved: false } },
  decorators: [
    (Story) => (
      <DocumentProvider account="storybook">
        <Story />
        <PausedNote />
      </DocumentProvider>
    ),
  ],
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
})`,...R.input.parameters?.docs?.source}}},z.input.parameters={...z.input.parameters,docs:{...z.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: { kind: "outdated", unsaved: false } },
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
})`,...z.input.parameters?.docs?.source}}},B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      href,
      kind: "title not saved",
      tryAgain,
      unsaved: true,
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
    await expect(tryAgain).toHaveBeenCalled();
  },
})`,...B.input.parameters?.docs?.source}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { minimized: true, problem: paused },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(page.queryByRole("alertdialog")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Editing paused" }),
    );
    await expect(args.onMinimize).toHaveBeenLastCalledWith(false);
  },
})`,...H.input.parameters?.docs?.source}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: { discard: fn(), href, kind: "missing", unsaved: false },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const dialog = await page.findByRole("alertdialog");
    // It fades in.
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
})`,...U.input.parameters?.docs?.source}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: { href, kind: "stopped", unsaved: false },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("alertdialog")).toHaveTextContent(
      "This document can’t be edited safely.",
    );
    await expect(page.queryByRole("button", { name: /Discard/ })).toBeNull();
  },
})`,...W.input.parameters?.docs?.source},description:{story:`The saved note is damaged, or needs a newer editor.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    problem: {
      href: "/w/1/journal/2026-12-23",
      kind: "unreadable",
      unsaved: false,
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
})`,...G.input.parameters?.docs?.source},description:{story:`The rest of the journal still works, so it waits until it is pressed.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`EntryNotOpened.extend({
  globals: { theme: "dark" },
})`,...K.input.parameters?.docs?.source}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`TitleNotSaved.extend({
  globals: { theme: "dark" },
})`,...q.input.parameters?.docs?.source}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`EditingPaused.extend({
  globals: { theme: "dark" },
})`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`OfflineWithUnsavedEdits.extend({
  globals: { theme: "dark" },
})`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`CannotBeOpened.extend({
  globals: { theme: "dark" },
})`,...X.input.parameters?.docs?.source}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`EditingPaused.extend({
  globals: { viewport: { value: "mobile" } },
})`,...Z.input.parameters?.docs?.source}}}})))()}$();export{W as CannotBeOpened,X as DarkCannotBeOpened,J as DarkEditingPaused,K as DarkEntryNotOpened,Y as DarkOffline,q as DarkTitleNotSaved,V as EditingPaused,G as EntryNotOpened,U as NoLongerAvailable,I as Offline,L as OfflineWithUnsavedEdits,R as OutdatedTab,z as OutdatedTabWithKeyboard,Z as PhoneEditingPaused,H as ReviewingPausedEdits,B as TitleNotSaved,Q as __namedExportsOrder};