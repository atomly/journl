import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-DmsHt6zn.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{a as ee,c as te,i as o,l as s,n as c,o as ne,r as l,s as re,t as ie,u}from"./save-notice-chTfOwsx.js";import{Ln as d,Rn as f,gt as p,yt as m}from"./mount-editor-DZas2L4f.js";import{n as h,t as g}from"./definition-DYaSeLr9.js";import{n as ae,t as oe}from"./schemas-CaSF_mhd.js";function se(e){let t,n=()=>(t??=ee(e),t),r={blocks:()=>n().doc.blocks(),definition:e.definition,edit:e=>n().edit(e),id:e.snapshot.documentId,async saveNow(){let e=n();try{await e.flush()}catch(e){let t=e instanceof te?e.reason:`unreachable`;throw new _(t,{cause:e})}},sync:()=>n().sync()};return re(r,n),r}var _;function v(){return(v=e((()=>{u(),ne(),_=class extends Error{kind;constructor(e,t){super(`The edits are not saved: ${e}.`,t),this.kind=e,this.name=`NotSavedError`}}})))()}function y({blocks:e,definition:t,documentId:n}){return{documentId:n,revision:0,state:s(m({blocks:e,definition:t}))}}function b(e){let{definition:t,documentId:n}=e,{block:r}=oe(t),i=d(t,x(n));return y({blocks:[r.parse(i)],definition:t,documentId:n})}function x(e){let t=e.replace(/[0-9a-f]/gi,e=>(15-Number.parseInt(e,16)).toString(16));if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t))return t;let n=(8|Number.parseInt(t[19]??`0`,16)&3).toString(16);return`${t.slice(0,14)}4${t.slice(15,19)}${n}${t.slice(20)}`}function S(){return(S=e((()=>{p(),f(),ae(),u()})))()}var C;function w(){return(w=e((()=>{S(),g(),C=e=>b({definition:h,documentId:e})})))()}function T({kept:e=0}={}){let t,n=0,r={clear:async()=>{},count:async()=>e,onClear:()=>()=>{},onTabClosed:()=>()=>{},put:async()=>{},remove:async()=>{},take:async()=>[]},i={follow:()=>()=>{},onSaved:()=>()=>{},storage:r,transport:{async commit(){if(t)throw t;return{latest:{revision:++n},saved:!0}},read:async()=>({revision:n})}};return{failWith(e){t=e},sync:i,type(e,t){let n=C(e),a=se({definition:h,snapshot:n,storage:r,transport:i.transport});return a.edit([{data:{content:t,type:`paragraph`},id:x(e),type:`update`}]),a}}}function E(){return(E=e((()=>{v(),S(),g(),w()})))()}function D(){let e=document.createElement(`div`);document.body.append(e);let t=l({attributes:{"aria-label":`Note`},document:T().type(`11111111-1111-4111-8111-111111111111`,`Written before the update`),editable:!1,element:e});return()=>{t.destroy(),e.remove()}}var O,k,A,j,M,N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=e((()=>{n(),o(),E(),i(),c(),O=a(),t(),{expect:k,fn:A,waitFor:j,within:M}=__STORYBOOK_MODULE_TEST__,N={busy:!0,discard:A(),href:`/pages/1`,id:`page:1`,retry:A(),status:`ready`},P={kind:`conflict`,unsaved:!0,write:{...N,issue:`These edits could not be saved. You can copy them from the editor before you discard them.`,status:`conflict`}},F=r.meta({args:{onMinimize:A(),onReload:A(),problem:{kind:`offline`,unsaved:!1}},component:ie,decorators:[e=>(0,O.jsx)(`div`,{className:`flex justify-end`,children:(0,O.jsx)(e,{})})],parameters:{docs:{description:{component:`Shown in the app header when writing cannot be saved, instead of the save indicator. Press the label to see what happened and what to do.`}}},tags:[`ai-generated`]}),I=F.story({play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=M(t.ownerDocument.body);await k(await r.findByRole(`dialog`)).toHaveTextContent(`You can keep writing.`)}}),L=F.story({args:{documentHref:N.href,problem:{kind:`offline`,unsaved:!0,write:N}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Offline`}));let r=await M(t.ownerDocument.body).findByRole(`dialog`);await k(r).toHaveTextContent(`Your edits will be saved once the connection is back.`),await k(M(r).getByRole(`link`,{name:`Open document`})).toHaveAttribute(`href`,`/pages/1`)}}),R=F.story({args:{problem:{kind:`reload`,unsaved:!1}},beforeEach:D,play:async({args:e,canvasElement:t,userEvent:n})=>{let r=t.ownerDocument.activeElement;await n.keyboard(`s`);let i=await M(t.ownerDocument.body).findByRole(`dialog`);await j(()=>k(i).toBeVisible()),await n.keyboard(`till writing `),await k(t.ownerDocument.activeElement).toBe(r),await k(e.onReload).not.toHaveBeenCalled(),await n.click(M(i).getByRole(`button`,{name:`Reload`})),await k(e.onReload).toHaveBeenCalledOnce()}}),z=F.story({args:{problem:{kind:`reload`,unsaved:!1}},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{t.getByRole(`button`,{name:`Reload`}).focus(),await r.keyboard(`{Enter}`);let i=await M(n.ownerDocument.body).findByRole(`dialog`);await j(()=>k(M(i).getByRole(`button`,{name:`Reload`})).toHaveFocus()),await r.keyboard(`{Enter}`),await k(e.onReload).toHaveBeenCalledOnce()}}),B=F.story({args:{problem:{kind:`failed`,unsaved:!0,write:{...N,status:`failed`}}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{await n.click(e.getByRole(`button`,{name:`Title not saved`}));let r=M(t.ownerDocument.body);await n.click(await r.findByRole(`button`,{name:`Try again`})),await k(N.retry).toHaveBeenCalled()}}),V=F.story({args:{problem:P},play:async({args:e,canvasElement:t,userEvent:n})=>{let r=M(t.ownerDocument.body),i=await r.findByRole(`alertdialog`);await k(i).toHaveTextContent(`could not be saved`),await n.click(r.getByRole(`button`,{name:`Review my edits first`})),await k(e.onMinimize).toHaveBeenLastCalledWith(!0)}}),H=F.story({args:{minimized:!0,problem:P},play:async({args:e,canvas:t,canvasElement:n,userEvent:r})=>{let i=M(n.ownerDocument.body);await k(i.queryByRole(`alertdialog`)).toBeNull(),await r.click(t.getByRole(`button`,{name:`Editing paused`})),await k(e.onMinimize).toHaveBeenLastCalledWith(!1)}}),U=F.story({args:{problem:{kind:`conflict`,unsaved:!1,write:{...N,busy:!1,issue:`This document is no longer available.`,status:`conflict`}}},play:async({canvasElement:e})=>{let t=M(e.ownerDocument.body),n=await t.findByRole(`alertdialog`);await j(()=>k(n).toBeVisible()),await k(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),W=F.story({args:{problem:{kind:`unavailable`,unsaved:!1,write:{...N,busy:!1,issue:`Try reopening this document. If it still won’t open, contact support.`,status:`unavailable`}}},play:async({canvasElement:e})=>{let t=M(e.ownerDocument.body);await k(await t.findByRole(`alertdialog`)).toHaveTextContent(`This document can’t be edited safely.`),await k(t.queryByRole(`button`,{name:/Discard/})).toBeNull()}}),G=F.story({args:{problem:{kind:`unreadable`,unsaved:!1,write:{busy:!1,id:`view:1`,issue:`The writing of Wednesday, December 23 can’t be shown. It has not been changed.`,status:`unreadable`}}},play:async({canvas:e,canvasElement:t,userEvent:n})=>{let r=M(t.ownerDocument.body);await k(r.queryByRole(`dialog`)).toBeNull(),await k(r.queryByRole(`alertdialog`)).toBeNull(),await n.click(e.getByRole(`button`,{name:`Entry not opened`}));let i=await r.findByRole(`dialog`);await k(i).toHaveTextContent(`Wednesday, December 23`),await k(i).toHaveTextContent(`Your other entries are saved.`)}}),K=G.extend({globals:{theme:`dark`}}),q=B.extend({globals:{theme:`dark`}}),J=V.extend({globals:{theme:`dark`}}),Y=L.extend({globals:{theme:`dark`}}),X=W.extend({globals:{theme:`dark`}}),Z=V.extend({globals:{viewport:{value:`mobile`}}}),Q=[`Offline`,`OfflineWithUnsavedEdits`,`OutdatedTab`,`OutdatedTabWithKeyboard`,`TitleNotSaved`,`EditingPaused`,`ReviewingPausedEdits`,`NoLongerAvailable`,`CannotBeOpened`,`EntryNotOpened`,`DarkEntryNotOpened`,`DarkTitleNotSaved`,`DarkEditingPaused`,`DarkOffline`,`DarkCannotBeOpened`,`PhoneEditingPaused`],I.input.parameters={...I.input.parameters,docs:{...I.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Offline" }));
    const page = within(canvasElement.ownerDocument.body);
    await expect(await page.findByRole("dialog")).toHaveTextContent(
      "You can keep writing.",
    );
  },
})`,...I.input.parameters?.docs?.source}}},L.input.parameters={...L.input.parameters,docs:{...L.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...L.input.parameters?.docs?.source}}},R.input.parameters={...R.input.parameters,docs:{...R.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { problem: { kind: "reload", unsaved: false } },
  beforeEach: showPausedNote,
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
})`,...z.input.parameters?.docs?.source}}},B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...U.input.parameters?.docs?.source}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...W.input.parameters?.docs?.source},description:{story:`The saved note is damaged, or needs a newer editor.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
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