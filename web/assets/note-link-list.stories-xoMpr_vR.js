import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-DmsHt6zn.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as o,t as s}from"./dist-CMoagn0a.js";import{c,d as l,f as u,n as d,s as f,t as p}from"./workspace-icon-Dcg5qc_9.js";import{n as m,t as h}from"./file-text-9Il0YQS8.js";import{i as g,n as _,o as v,s as y}from"./command-C_mFvk5I.js";import{r as b}from"./page-and-folder-names-BS-EHMFx.js";import{n as x,r as S,t as C}from"./journal-date-BsKSNVkL.js";import{n as w,t as T}from"./suggestion-list-CnV0_K20.js";function E({active:e,everywhere:t,notes:n,onActiveChange:r,onPick:i,query:a,status:o=`ready`,today:c,workspace:u,workspaces:d,className:m,...y}){let C=d.length>1?u:void 0;return(0,O.jsxs)(T,{...y,active:n[e]?.documentId??(C&&k),busy:o===`loading`,className:s(`w-80 max-w-[calc(100vw-1rem)]`,m),label:`Link to a note`,onActiveChange:e=>{let t=n.findIndex(t=>t.documentId===e);r(t<0?n.length:t)},status:n.length?void 0:o===`loading`?`Loading notes…`:o===`failed`?`Couldn’t load your notes. Check your connection.`:a?`Nothing in ${t?`any workspace`:u?.name??`your notes`} matches “${a}”`:`No other notes here yet`,children:[n.length>0&&(0,O.jsx)(_,{className:`p-0`,heading:a?void 0:`Recent`,children:n.map((e,n)=>{let r=d.find(t=>t.id===e.workspaceId),o=e.kind===`journal`?S(e.title):b(e.title);return(0,O.jsxs)(g,{className:`scroll-mb-12 max-md:min-h-11 max-md:scroll-mb-14`,onSelect:()=>i(n),value:e.documentId,children:[e.kind===`journal`?(0,O.jsx)(l,{className:`text-muted-foreground`}):(0,O.jsx)(h,{className:`text-muted-foreground`}),(0,O.jsx)(`span`,{className:`min-w-0 truncate`,children:(0,O.jsx)(D,{query:a,children:o})}),(0,O.jsx)(v,{className:`flex max-w-2/5 shrink-0 items-center gap-1.5 pl-2 tracking-normal`,children:t&&r?(0,O.jsxs)(O.Fragment,{children:[(0,O.jsx)(p,{icon:r.icon,className:`size-3`}),(0,O.jsx)(`span`,{className:`truncate`,children:r.name})]}):(0,O.jsx)(`span`,{className:`truncate`,children:e.kind===`journal`?x(e.title,c):e.folder})})]},e.documentId)})}),C&&(0,O.jsx)(_,{className:`sticky bottom-0 not-first:mt-1 rounded-none not-first:border-t bg-glass-popup-bar p-0 not-first:pt-1`,children:(0,O.jsxs)(g,{className:`max-md:min-h-11`,onSelect:()=>i(n.length),value:k,children:[t?(0,O.jsx)(p,{icon:C.icon,className:`text-muted-foreground`}):(0,O.jsx)(f,{className:`text-muted-foreground`}),(0,O.jsx)(`span`,{className:`truncate`,children:t?`Only search ${C.name}`:`Search all workspaces`})]})})]})}function D({children:e,query:t}){let n=t?e.toLowerCase().indexOf(t.toLowerCase()):-1;if(n<0)return e;let r=n+t.length;return(0,O.jsxs)(O.Fragment,{children:[e.slice(0,n),(0,O.jsx)(`b`,{className:`font-semibold`,children:e.slice(n,r)}),e.slice(r)]})}var O,k;function A(){return(A=e((()=>{w(),y(),o(),u(),m(),c(),C(),d(),O=a(),k=`scope`})))()}var j,M,N,P,F,I,L,R,z,B,V,H,U,W,G;function K(){return(K=e((()=>{n(),i(),A(),t(),{expect:j,fn:M,waitFor:N}=__STORYBOOK_MODULE_TEST__,P={icon:`House`,id:`personal`,name:`Personal`},F={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},I=(e,t=null,n=P.id)=>({documentId:`${n}/${e}`,folder:t,href:`/pages/1`,kind:/^\d{4}-/.test(e)?`journal`:`page`,title:e,workspaceId:n}),L=r.meta({args:{active:0,everywhere:!1,notes:[I(`A small balcony garden`,`Home`),I(`2026-12-18`),I(`Weekend in Lisbon`),I(`2026-12-12`)],onActiveChange:M(),onPick:M(),query:``,today:`2026-12-19`,workspace:P,workspaces:[P,F]},component:E,parameters:{docs:{description:{component:`Shown under the caret after typing @, to link to a page or a journal entry. The editor keeps the focus and sends it the arrow keys and Enter.`}}},tags:[`ai-generated`]}),R=L.story({play:async({args:e,canvas:t,userEvent:n})=>{let[r,i]=t.getAllByRole(`option`);await j(r).toHaveTextContent(`A small balcony gardenHome`),await j(i).toHaveTextContent(`December 18, 2026Yesterday`),await n.click(t.getByRole(`option`,{name:`Search all workspaces`})),await j(e.onPick).toHaveBeenLastCalledWith(4)}}),z=L.story({args:{active:1,notes:[I(`A small balcony garden`,`Home`),I(`Basil and tomatoes`,`Home`)],query:`ba`},play:async({canvas:e})=>{await j(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Basil and tomatoes`),await j(e.queryByText(`Recent`)).toBeNull()}}),B=L.story({args:{everywhere:!0,notes:[I(`A small balcony garden`,`Home`),I(`Backlog`,`Spring launch`,F.id)],query:`ba`},play:async({canvas:e})=>{await j(e.getByRole(`option`,{name:`Backlog Work`})).toBeVisible(),await j(e.getByRole(`option`,{name:`Only search Personal`})).toBeVisible()}}),V=L.story({args:{notes:[],query:`offsite`},play:async({canvas:e})=>{await j(e.getByRole(`status`)).toHaveTextContent(`Nothing in Personal matches “offsite”`),await j(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Search all workspaces`)}}),H=L.story({args:{active:11,notes:Array.from({length:12},(e,t)=>I(`Note ${t+1}`))},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e})=>{let t=e.getByRole(`option`,{selected:!0}),n=e.getByRole(`option`,{name:`Search all workspaces`});await j(t).toHaveTextContent(`Note 12`),await N(()=>j(t.getBoundingClientRect().bottom).toBeLessThanOrEqual(n.getBoundingClientRect().top));let r=e.getByRole(`listbox`).getBoundingClientRect();await j(t.getBoundingClientRect().top).toBeGreaterThanOrEqual(r.top),await j(n.getBoundingClientRect().bottom).toBeLessThanOrEqual(r.bottom);let i=e.getByRole(`option`,{name:`Note 11`});await j(getComputedStyle(i).backgroundColor).not.toBe(getComputedStyle(t).backgroundColor)}}),U=L.story({args:{workspaces:[P]},play:async({canvas:e})=>{await j(e.getAllByRole(`option`)).toHaveLength(4)}}),W=L.story({args:{notes:[],status:`failed`}}),G=[`Recent`,`Matches`,`EveryWorkspace`,`NoMatch`,`LongList`,`OneWorkspace`,`Offline`],R.input.parameters={...R.input.parameters,docs:{...R.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first, entry] = canvas.getAllByRole("option");
    await expect(first).toHaveTextContent("A small balcony gardenHome");
    await expect(entry).toHaveTextContent("December 18, 2026Yesterday");
    await userEvent.click(
      canvas.getByRole("option", { name: "Search all workspaces" }),
    );
    await expect(args.onPick).toHaveBeenLastCalledWith(4);
  },
})`,...R.input.parameters?.docs?.source}}},z.input.parameters={...z.input.parameters,docs:{...z.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...z.input.parameters?.docs?.source}}},B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...B.input.parameters?.docs?.source}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], query: "offsite" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Nothing in Personal matches “offsite”",
    );
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Search all workspaces");
  },
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...H.input.parameters?.docs?.source}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { workspaces: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("option")).toHaveLength(4);
  },
})`,...U.input.parameters?.docs?.source}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], status: "failed" },
})`,...W.input.parameters?.docs?.source}}}})))()}K();export{B as EveryWorkspace,H as LongList,z as Matches,V as NoMatch,W as Offline,U as OneWorkspace,R as Recent,G as __namedExportsOrder};