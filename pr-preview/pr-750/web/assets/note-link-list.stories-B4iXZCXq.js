import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-1PeSqTyv.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,t as s}from"./dist-BsOty10S.js";import{n as c,t as l}from"./createLucideIcon-Cp40_bsB.js";import{n as u,t as d}from"./workspace-icon-Cc-DRuec.js";import{n as f,t as p}from"./calendar-PeeFShjG.js";import{n as m,t as h}from"./file-text-ju57DI-E.js";import{n as g,r as _,t as v}from"./journal-date-Xs7usQLv.js";import{a as y,n as b,o as x,r as S}from"./command-BYAcxIR6.js";import{n as C,t as w}from"./suggestion-list-ChyZfM17.js";var T,E;function D(){return(D=e((()=>{c(),T={name:`layers`,size:24,node:[[`path`,{d:`M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z`,key:`zw3jo`}],[`path`,{d:`M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12`,key:`1wduqc`}],[`path`,{d:`M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17`,key:`kqbvx6`}]],aliases:[`layers-3`]},T.node,E=l(T)})))()}function O({active:e,everywhere:t,notes:n,onActiveChange:r,onPick:i,query:a,status:o=`ready`,today:c,workspace:l,workspaces:u,className:f,...m}){let v=u.length>1?l:void 0;return(0,A.jsxs)(w,{...m,active:n[e]?.documentId??(v&&j),busy:o===`loading`,className:s(`w-80 max-w-[calc(100vw-1rem)]`,f),label:`Link to a note`,onActiveChange:e=>{let t=n.findIndex(t=>t.documentId===e);r(t<0?n.length:t)},status:n.length?void 0:o===`loading`?`Loading notes…`:o===`failed`?`Couldn’t load your notes. Check your connection.`:a?`Nothing in ${t?`any workspace`:l?.name??`your notes`} matches “${a}”`:`No other notes here yet`,children:[n.length>0&&(0,A.jsx)(b,{className:`p-0`,heading:a?void 0:`Recent`,children:n.map((e,n)=>{let r=u.find(t=>t.id===e.workspaceId),o=e.kind===`journal`?_(e.title):e.title||`New page`;return(0,A.jsxs)(S,{className:`scroll-mb-12 max-md:min-h-11 max-md:scroll-mb-14`,onSelect:()=>i(n),value:e.documentId,children:[e.kind===`journal`?(0,A.jsx)(p,{className:`text-muted-foreground`}):(0,A.jsx)(h,{className:`text-muted-foreground`}),(0,A.jsx)(`span`,{className:`min-w-0 truncate`,children:(0,A.jsx)(k,{query:a,children:o})}),(0,A.jsx)(y,{className:`flex max-w-2/5 shrink-0 items-center gap-1.5 pl-2 tracking-normal`,children:t&&r?(0,A.jsxs)(A.Fragment,{children:[(0,A.jsx)(d,{icon:r.icon,className:`size-3`}),(0,A.jsx)(`span`,{className:`truncate`,children:r.name})]}):(0,A.jsx)(`span`,{className:`truncate`,children:e.kind===`journal`?g(e.title,c):e.folder})})]},e.documentId)})}),v&&(0,A.jsx)(b,{className:`sticky bottom-0 not-first:mt-1 rounded-none not-first:border-t bg-popover p-0 not-first:pt-1`,children:(0,A.jsxs)(S,{className:`max-md:min-h-11`,onSelect:()=>i(n.length),value:j,children:[t?(0,A.jsx)(d,{icon:v.icon,className:`text-muted-foreground`}):(0,A.jsx)(E,{className:`text-muted-foreground`}),(0,A.jsx)(`span`,{className:`truncate`,children:t?`Only search ${v.name}`:`Search all workspaces`})]})})]})}function k({children:e,query:t}){let n=t?e.toLowerCase().indexOf(t.toLowerCase()):-1;if(n<0)return e;let r=n+t.length;return(0,A.jsxs)(A.Fragment,{children:[e.slice(0,n),(0,A.jsx)(`b`,{className:`font-semibold`,children:e.slice(n,r)}),e.slice(r)]})}var A,j;function M(){return(M=e((()=>{C(),x(),o(),f(),m(),D(),v(),u(),A=a(),j=`scope`})))()}var N,P,F,I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),i(),M(),t(),{expect:N,fn:P,waitFor:F}=__STORYBOOK_MODULE_TEST__,I={icon:`House`,id:`personal`,name:`Personal`},L={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},R=(e,t=null,n=I.id)=>({documentId:`${n}/${e}`,folder:t,href:`/pages/1`,kind:/^\d{4}-/.test(e)?`journal`:`page`,title:e,workspaceId:n}),z=r.meta({args:{active:0,everywhere:!1,notes:[R(`A small balcony garden`,`Home`),R(`2026-12-18`),R(`Weekend in Lisbon`),R(`2026-12-12`)],onActiveChange:P(),onPick:P(),query:``,today:`2026-12-19`,workspace:I,workspaces:[I,L]},component:O,parameters:{docs:{description:{component:`Shown under the caret after typing @, to link to a page or a journal entry. The editor keeps the focus and sends it the arrow keys and Enter.`}}},tags:[`ai-generated`]}),B=z.story({play:async({args:e,canvas:t,userEvent:n})=>{let[r,i]=t.getAllByRole(`option`);await N(r).toHaveTextContent(`A small balcony gardenHome`),await N(i).toHaveTextContent(`December 18, 2026Yesterday`),await n.click(t.getByRole(`option`,{name:`Search all workspaces`})),await N(e.onPick).toHaveBeenLastCalledWith(4)}}),V=z.story({args:{active:1,notes:[R(`A small balcony garden`,`Home`),R(`Basil and tomatoes`,`Home`)],query:`ba`},play:async({canvas:e})=>{await N(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Basil and tomatoes`),await N(e.queryByText(`Recent`)).toBeNull()}}),H=z.story({args:{everywhere:!0,notes:[R(`A small balcony garden`,`Home`),R(`Backlog`,`Spring launch`,L.id)],query:`ba`},play:async({canvas:e})=>{await N(e.getByRole(`option`,{name:`Backlog Work`})).toBeVisible(),await N(e.getByRole(`option`,{name:`Only search Personal`})).toBeVisible()}}),U=z.story({args:{notes:[],query:`offsite`},play:async({canvas:e})=>{await N(e.getByRole(`status`)).toHaveTextContent(`Nothing in Personal matches “offsite”`),await N(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Search all workspaces`)}}),W=z.story({args:{active:11,notes:Array.from({length:12},(e,t)=>R(`Note ${t+1}`))},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e})=>{let t=e.getByRole(`option`,{selected:!0}),n=e.getByRole(`option`,{name:`Search all workspaces`});await N(t).toHaveTextContent(`Note 12`),await F(()=>N(t.getBoundingClientRect().bottom).toBeLessThanOrEqual(n.getBoundingClientRect().top));let r=e.getByRole(`listbox`).getBoundingClientRect();await N(t.getBoundingClientRect().top).toBeGreaterThanOrEqual(r.top),await N(n.getBoundingClientRect().bottom).toBeLessThanOrEqual(r.bottom);let i=e.getByRole(`option`,{name:`Note 11`});await N(getComputedStyle(i).backgroundColor).not.toBe(getComputedStyle(t).backgroundColor)}}),G=z.story({args:{workspaces:[I]},play:async({canvas:e})=>{await N(e.getAllByRole(`option`)).toHaveLength(4)}}),K=z.story({args:{notes:[],status:`failed`}}),q=[`Recent`,`Matches`,`EveryWorkspace`,`NoMatch`,`LongList`,`OneWorkspace`,`Offline`],B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first, entry] = canvas.getAllByRole("option");
    await expect(first).toHaveTextContent("A small balcony gardenHome");
    await expect(entry).toHaveTextContent("December 18, 2026Yesterday");
    await userEvent.click(
      canvas.getByRole("option", { name: "Search all workspaces" }),
    );
    await expect(args.onPick).toHaveBeenLastCalledWith(4);
  },
})`,...B.input.parameters?.docs?.source}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    active: 1,
    notes: [
      note("A small balcony garden", "Home"),
      note("Basil and tomatoes", "Home"),
    ],
    query: "ba",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Basil and tomatoes");
    await expect(canvas.queryByText("Recent")).toBeNull();
  },
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    everywhere: true,
    notes: [
      note("A small balcony garden", "Home"),
      note("Backlog", "Spring launch", work.id),
    ],
    query: "ba",
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { name: "Backlog Work" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("option", { name: "Only search Personal" }),
    ).toBeVisible();
  },
})`,...H.input.parameters?.docs?.source}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], query: "offsite" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Nothing in Personal matches “offsite”",
    );
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Search all workspaces");
  },
})`,...U.input.parameters?.docs?.source}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    active: 11,
    notes: Array.from({ length: 12 }, (_, index) => note(\`Note \${index + 1}\`)),
  },
  parameters: {
    a11y: {
      config: {
        // The editor, which this story leaves out, scrolls the list with its
        // arrow keys. The list itself never takes the focus.
        rules: [{ enabled: false, id: "scrollable-region-focusable" }],
      },
    },
  },
  play: async ({ canvas }) => {
    const active = canvas.getByRole("option", { selected: true });
    const scope = canvas.getByRole("option", { name: "Search all workspaces" });
    await expect(active).toHaveTextContent("Note 12");
    // Both are in view, and one does not cover the other.
    await waitFor(() =>
      expect(active.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        scope.getBoundingClientRect().top,
      ),
    );
    const list = canvas.getByRole("listbox").getBoundingClientRect();
    await expect(active.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      list.top,
    );
    await expect(scope.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      list.bottom,
    );
    // Only the active row stands out.
    const other = canvas.getByRole("option", { name: "Note 11" });
    await expect(getComputedStyle(other).backgroundColor).not.toBe(
      getComputedStyle(active).backgroundColor,
    );
  },
})`,...W.input.parameters?.docs?.source}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { workspaces: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("option")).toHaveLength(4);
  },
})`,...G.input.parameters?.docs?.source}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], status: "failed" },
})`,...K.input.parameters?.docs?.source}}}})))()}J();export{H as EveryWorkspace,W as LongList,V as Matches,U as NoMatch,K as Offline,G as OneWorkspace,B as Recent,q as __namedExportsOrder};