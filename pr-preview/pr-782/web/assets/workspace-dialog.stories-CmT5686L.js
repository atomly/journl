import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-DbeXNZQ5.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-242VQQM5-CCLELUHC.js";import{r as s,t as c}from"./button-EWHKBhbQ.js";import{a as l,c as u,i as d,l as f,n as p,o as m,r as h,s as g,t as _}from"./workspace-icon-BsuTXX39.js";import{i as v,n as y,o as b,r as x,t as S}from"./dialog-DLKVclV0.js";import{n as C,t as w}from"./input-CKNQR8Qj.js";function T({item:e,items:t,pending:n,onSave:r,onDelete:i,onCancel:a}){let[o,s]=(0,O.useState)(e?.name??``),[p,h]=(0,O.useState)(()=>e?.icon??d(t.map(e=>e.icon))),[y,b]=(0,O.useState)(!g.safeParse(p).success),[x,S]=(0,O.useState)(``),C=(0,O.useId)(),T=f.safeParse({icon:p,name:o}),E=!!x&&!l.safeParse(x).success;return(0,k.jsxs)(`form`,{className:`grid grid-cols-1`,onSubmit:e=>{e.preventDefault(),T.success&&!E&&r(T.data)},children:[(0,k.jsx)(v,{className:`mb-4 font-semibold text-base`,children:e?`Edit workspace`:`New workspace`}),(0,k.jsxs)(`div`,{className:`flex items-center gap-2.5`,children:[(0,k.jsx)(`span`,{className:`journl-workspace-preview`,children:(0,k.jsx)(_,{icon:p,className:`size-[18px]`})}),(0,k.jsx)(w,{autoFocus:!0,"aria-label":`Name`,autoComplete:`off`,className:`h-10 rounded-[11px]`,maxLength:40,placeholder:`Name`,value:o,onChange:e=>s(e.target.value)})]}),(0,k.jsxs)(`fieldset`,{className:`journl-workspace-choices`,children:[(0,k.jsx)(`legend`,{className:`sr-only`,children:`Icon`}),(0,k.jsx)(`div`,{className:`mt-4 mb-2 flex gap-0.5`,children:[!1,!0].map(e=>(0,k.jsx)(c,{size:`sm`,variant:`ghost`,"aria-pressed":y===e,className:`pointer-coarse:h-11 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground`,onClick:()=>{b(e),S(``)},children:e?`Emoji`:`Icons`},String(e)))}),(0,k.jsx)(`div`,{className:`grid grid-cols-6 gap-1`,children:(y?m:u).map(e=>(0,k.jsx)(c,{variant:p===e?`selected`:`ghost`,"aria-pressed":p===e,"aria-label":e,className:`h-10 pointer-coarse:h-11 rounded-[9px] px-0 text-muted-foreground aria-pressed:text-accent-foreground`,onClick:()=>{h(e),S(``)},children:(0,k.jsx)(_,{icon:e,className:`size-[18px]`})},e))}),y&&(0,k.jsxs)(`div`,{className:`mt-2 grid gap-1.5`,children:[(0,k.jsx)(`label`,{className:`sr-only`,htmlFor:C,children:`Another emoji`}),(0,k.jsx)(w,{id:C,autoComplete:`off`,"aria-invalid":E,className:`h-10 rounded-[11px]`,maxLength:48,placeholder:`Or type another emoji`,value:x,onChange:e=>{let t=e.target.value.trim();S(t);let n=l.safeParse(t);n.success&&h(n.data)}}),E&&(0,k.jsx)(`p`,{className:`text-destructive text-xs`,role:`alert`,children:`Enter one emoji.`})]})]}),(0,k.jsxs)(`div`,{className:`mt-5 flex items-center justify-end gap-1.5`,children:[i&&(0,k.jsx)(c,{variant:`ghost`,className:`mr-auto -ml-2 h-9 pointer-coarse:h-11 px-2 text-destructive hover:text-destructive`,disabled:n,onClick:i,children:`Delete…`}),(0,k.jsx)(c,{variant:`ghost`,className:`h-9 pointer-coarse:h-11`,disabled:n,onClick:a,children:`Cancel`}),(0,k.jsx)(c,{type:`submit`,className:`h-9 pointer-coarse:h-11`,disabled:!T.success||E||n,children:e?`Save`:`Create`})]})]})}function E({item:e,contents:{data:t,isError:n,refetch:r},pending:i,onDelete:a,onCancel:o}){let[s,l]=(0,O.useState)(``);return(0,k.jsxs)(`form`,{className:`grid grid-cols-1`,onSubmit:n=>{n.preventDefault(),t&&s===e.name&&a()},children:[(0,k.jsxs)(v,{className:`wrap-anywhere mb-3 pr-6 font-semibold text-base leading-snug`,children:[`Delete `,e.name,`?`]}),(0,k.jsx)(x,{className:`mb-3.5`,children:n?`Couldn’t check what this workspace contains.`:t?`This permanently deletes ${A(t.pages,`page`,`pages`)}, ${A(t.folders,`folder`,`folders`)} and ${A(t.entries,`journal entry`,`journal entries`)}. You can’t undo it.`:`Checking what this workspace contains…`}),n?(0,k.jsx)(c,{variant:`outline`,className:`h-10 justify-self-start`,onClick:r,children:`Try again`}):(0,k.jsx)(w,{autoFocus:!0,"aria-label":`Type ${e.name} to confirm`,autoComplete:`off`,className:`h-10 rounded-[11px]`,placeholder:`Type “${e.name}” to confirm`,value:s,onChange:e=>l(e.target.value)}),(0,k.jsxs)(`div`,{className:`mt-5 flex justify-end gap-1.5`,children:[(0,k.jsx)(c,{variant:`ghost`,className:`h-9 pointer-coarse:h-11`,disabled:i,onClick:o,children:`Cancel`}),(0,k.jsx)(c,{type:`submit`,variant:`destructive`,className:`h-9 pointer-coarse:h-11`,disabled:!t||s!==e.name||i,children:`Delete workspace`})]})]})}function D({view:e,onViewChange:t,items:n,contents:r,onSave:i,onRemove:a}){let[o,s]=(0,O.useState)(!1),[c,l]=(0,O.useState)(!1),u=(0,O.useRef)({contents:r,view:e});e&&(u.current={contents:r,view:e});let{contents:d,view:f}=u.current,p=o||!e,m=e=>{l(!1),t(e)},h=async e=>{s(!0),l(!1);try{await e,m(null)}catch{l(!0)}finally{s(!1)}};return(0,k.jsx)(S,{open:!!e,onOpenChange:e=>{!e&&!o&&m(null)},children:(0,k.jsxs)(y,{className:`max-h-[calc(100dvh-1.5rem)] max-w-[340px] grid-cols-1 overflow-y-auto rounded-xl p-5 sm:max-w-[340px]`,showCloseButton:!1,children:[f?.kind===`delete`?(0,k.jsx)(E,{item:f.item,contents:d,pending:p,onCancel:()=>m(null),onDelete:()=>void h(a(f.item))}):f&&(0,k.jsx)(T,{item:f.kind===`edit`?f.item:void 0,items:n,pending:p,onCancel:()=>m(null),onDelete:f.kind===`edit`&&n.length>1?()=>m({item:f.item,kind:`delete`}):void 0,onSave:e=>void h(i(e,f.kind===`edit`?f.item.id:void 0))}),c&&(0,k.jsx)(`p`,{role:`alert`,className:`text-destructive text-sm`,children:`Couldn’t save this change. Check your connection and try again.`})]})})}var O,k,A;function j(){return(j=e((()=>{s(),b(),C(),O=a(),h(),p(),k=o(),A=(e,t,n)=>`${e} ${e===1?t:n}`})))()}var M,N,P,F,I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),M=a(),i(),j(),N=o(),t(),{expect:P,fn:F,screen:I,waitFor:L}=__STORYBOOK_MODULE_TEST__,R={icon:`House`,id:`personal`,name:`Personal`},z={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},B=r.meta({args:{contents:{data:{entries:14,folders:2,pages:1},isError:!1,refetch:F()},items:[R,z],onRemove:F(async()=>{}),onSave:F(async()=>{}),onViewChange:F(),view:{kind:`create`}},component:D,render:function(e){let[t,n]=(0,M.useState)(e.view);return(0,N.jsx)(D,{...e,view:t,onViewChange:t=>{e.onViewChange(t),n(t)}})}}),V=B.story({play:async({userEvent:e,args:t})=>{await P(await I.findByRole(`button`,{name:`Create`})).toBeDisabled(),await e.type(I.getByRole(`textbox`,{name:`Name`}),`Travel`),await e.click(I.getByRole(`button`,{name:`Mountain`}));let n=I.getByRole(`dialog`,{name:`New workspace`});await e.click(I.getByRole(`button`,{name:`Create`})),await P(t.onSave).toHaveBeenCalledWith({icon:`Mountain`,name:`Travel`},void 0),await P(t.onViewChange).toHaveBeenCalledWith(null),await L(()=>P(n).not.toBeInTheDocument()),await P(n).toHaveTextContent(`New workspace`)}}),H=B.story({args:{view:{item:z,kind:`edit`}},play:async({userEvent:e})=>{await e.click(await I.findByRole(`button`,{name:`Emoji`})),await e.type(I.getByRole(`textbox`,{name:`Another emoji`}),`abc`),await P(I.getByRole(`alert`)).toHaveTextContent(`Enter one emoji.`),await e.click(I.getByRole(`button`,{name:`Icons`})),await P(I.getByRole(`button`,{name:`Save`})).toBeEnabled()}}),U=B.story({args:{onSave:F(async()=>{throw Error(`Offline`)}),view:{item:z,kind:`edit`}},play:async({userEvent:e})=>{let t=await I.findByRole(`textbox`,{name:`Name`});await e.type(t,` trips`),await e.click(I.getByRole(`button`,{name:`Save`}));let n=await I.findByRole(`alert`);await L(()=>P(n).toBeVisible()),await P(t).toHaveValue(`Work trips`)}}),W=B.story({args:{items:[R],view:{item:R,kind:`edit`}},play:async()=>{await I.findByRole(`button`,{name:`Save`}),await P(I.queryByRole(`button`,{name:`Delete…`})).toBeNull()}}),G=B.story({args:{view:{item:z,kind:`edit`}},play:async({userEvent:e,args:t})=>{await e.click(await I.findByRole(`button`,{name:`Delete…`})),await L(()=>P(I.getByText(/1 page, 2 folders and 14 journal entries/)).toBeVisible());let n=I.getByRole(`button`,{name:`Delete workspace`});await P(n).toBeDisabled(),await e.type(I.getByRole(`textbox`,{name:`Type Work to confirm`}),`Work`),await e.click(n),await P(t.onRemove).toHaveBeenCalledWith(z),await L(()=>P(I.queryByRole(`dialog`)).toBeNull())}}),K=B.story({args:{contents:{isError:!0,refetch:F()},view:{item:z,kind:`delete`}},play:async({userEvent:e,args:t})=>{await e.click(await I.findByRole(`button`,{name:`Try again`})),await P(t.contents.refetch).toHaveBeenCalled(),await P(I.getByRole(`button`,{name:`Delete workspace`})).toBeDisabled()}}),q=[`Create`,`InvalidEmoji`,`SaveError`,`OnlyWorkspace`,`Delete`,`DeleteWithoutCounts`],V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ userEvent, args }) => {
    await expect(
      await screen.findByRole("button", { name: "Create" }),
    ).toBeDisabled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Name" }),
      "Travel",
    );
    await userEvent.click(screen.getByRole("button", { name: "Mountain" }));
    const dialog = screen.getByRole("dialog", { name: "New workspace" });
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    await expect(args.onSave).toHaveBeenCalledWith(
      { icon: "Mountain", name: "Travel" },
      undefined,
    );
    await expect(args.onViewChange).toHaveBeenCalledWith(null);
    // It must not turn into an empty box while it fades out.
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await expect(dialog).toHaveTextContent("New workspace");
  },
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { view: { item: work, kind: "edit" } },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Emoji" }));
    await userEvent.type(
      screen.getByRole("textbox", { name: "Another emoji" }),
      "abc",
    );
    await expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter one emoji.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Icons" }));
    await expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  },
})`,...H.input.parameters?.docs?.source},description:{story:`A mistake in the emoji field can't block saving from the other tab.`,...H.input.parameters?.docs?.description}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    onSave: fn(async () => {
      throw new Error("Offline");
    }),
    view: { item: work, kind: "edit" },
  },
  play: async ({ userEvent }) => {
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.type(name, " trips");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const alert = await screen.findByRole("alert");
    // The dialog can still be fading in.
    await waitFor(() => expect(alert).toBeVisible());
    await expect(name).toHaveValue("Work trips");
  },
})`,...U.input.parameters?.docs?.source},description:{story:`The dialog stays open with what was typed.`,...U.input.parameters?.docs?.description}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { items: [personal], view: { item: personal, kind: "edit" } },
  play: async () => {
    await screen.findByRole("button", { name: "Save" });
    await expect(screen.queryByRole("button", { name: "Delete…" })).toBeNull();
  },
})`,...W.input.parameters?.docs?.source}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { view: { item: work, kind: "edit" } },
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Delete…" }),
    );
    await waitFor(() =>
      expect(
        screen.getByText(/1 page, 2 folders and 14 journal entries/),
      ).toBeVisible(),
    );
    const remove = screen.getByRole("button", { name: "Delete workspace" });
    await expect(remove).toBeDisabled();
    await userEvent.type(
      screen.getByRole("textbox", { name: "Type Work to confirm" }),
      "Work",
    );
    await userEvent.click(remove);
    await expect(args.onRemove).toHaveBeenCalledWith(work);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
})`,...G.input.parameters?.docs?.source}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    contents: { isError: true, refetch: fn() },
    view: { item: work, kind: "delete" },
  },
  play: async ({ userEvent, args }) => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );
    await expect(args.contents.refetch).toHaveBeenCalled();
    await expect(
      screen.getByRole("button", { name: "Delete workspace" }),
    ).toBeDisabled();
  },
})`,...K.input.parameters?.docs?.source},description:{story:`Nothing can be deleted before its contents are known.`,...K.input.parameters?.docs?.description}}}})))()}J();export{V as Create,G as Delete,K as DeleteWithoutCounts,H as InvalidEmoji,W as OnlyWorkspace,U as SaveError,q as __namedExportsOrder};