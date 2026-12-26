import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-CfH9FyMe.js";import{s as a}from"./chunk-242VQQM5-CCLELUHC.js";import{n as o,t as s}from"./dist-BsOty10S.js";import{c,m as l,n as u,p as d,s as f,t as p}from"./workspace-icon-fQjGi40Y.js";import{n as m,t as h}from"./file-text-ju57DI-E.js";import{n as g,r as _,t as v}from"./journal-date-Xs7usQLv.js";import{a as y,n as b,o as x,r as S}from"./command-Db9f4jA7.js";import{n as C,t as w}from"./suggestion-list-CpgEKqYY.js";function T({active:e,everywhere:t,notes:n,onActiveChange:r,onPick:i,query:a,status:o=`ready`,today:c,workspace:l,workspaces:u,className:m,...v}){let x=u.length>1?l:void 0;return(0,D.jsxs)(w,{...v,active:n[e]?.documentId??(x&&O),busy:o===`loading`,className:s(`w-80 max-w-[calc(100vw-1rem)]`,m),label:`Link to a note`,onActiveChange:e=>{let t=n.findIndex(t=>t.documentId===e);r(t<0?n.length:t)},status:n.length?void 0:o===`loading`?`Loading notes…`:o===`failed`?`Couldn’t load your notes. Check your connection.`:a?`Nothing in ${t?`any workspace`:l?.name??`your notes`} matches “${a}”`:`No other notes here yet`,children:[n.length>0&&(0,D.jsx)(b,{className:`p-0`,heading:a?void 0:`Recent`,children:n.map((e,n)=>{let r=u.find(t=>t.id===e.workspaceId),o=e.kind===`journal`?_(e.title):e.title||`New page`;return(0,D.jsxs)(S,{className:`scroll-mb-12 max-md:min-h-11 max-md:scroll-mb-14`,onSelect:()=>i(n),value:e.documentId,children:[e.kind===`journal`?(0,D.jsx)(d,{className:`text-muted-foreground`}):(0,D.jsx)(h,{className:`text-muted-foreground`}),(0,D.jsx)(`span`,{className:`min-w-0 truncate`,children:(0,D.jsx)(E,{query:a,children:o})}),(0,D.jsx)(y,{className:`flex max-w-2/5 shrink-0 items-center gap-1.5 pl-2 tracking-normal`,children:t&&r?(0,D.jsxs)(D.Fragment,{children:[(0,D.jsx)(p,{icon:r.icon,className:`size-3`}),(0,D.jsx)(`span`,{className:`truncate`,children:r.name})]}):(0,D.jsx)(`span`,{className:`truncate`,children:e.kind===`journal`?g(e.title,c):e.folder})})]},e.documentId)})}),x&&(0,D.jsx)(b,{className:`sticky bottom-0 not-first:mt-1 rounded-none not-first:border-t bg-popover p-0 not-first:pt-1`,children:(0,D.jsxs)(S,{className:`max-md:min-h-11`,onSelect:()=>i(n.length),value:O,children:[t?(0,D.jsx)(p,{icon:x.icon,className:`text-muted-foreground`}):(0,D.jsx)(f,{className:`text-muted-foreground`}),(0,D.jsx)(`span`,{className:`truncate`,children:t?`Only search ${x.name}`:`Search all workspaces`})]})})]})}function E({children:e,query:t}){let n=t?e.toLowerCase().indexOf(t.toLowerCase()):-1;if(n<0)return e;let r=n+t.length;return(0,D.jsxs)(D.Fragment,{children:[e.slice(0,n),(0,D.jsx)(`b`,{className:`font-semibold`,children:e.slice(n,r)}),e.slice(r)]})}var D,O;function k(){return(k=e((()=>{C(),x(),o(),l(),m(),c(),v(),u(),D=a(),O=`scope`})))()}var A,j,M,N,P,F,I,L,R,z,B,V,H,U,W;function G(){return(G=e((()=>{n(),i(),k(),t(),{expect:A,fn:j,waitFor:M}=__STORYBOOK_MODULE_TEST__,N={icon:`House`,id:`personal`,name:`Personal`},P={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},F=(e,t=null,n=N.id)=>({documentId:`${n}/${e}`,folder:t,href:`/pages/1`,kind:/^\d{4}-/.test(e)?`journal`:`page`,title:e,workspaceId:n}),I=r.meta({args:{active:0,everywhere:!1,notes:[F(`A small balcony garden`,`Home`),F(`2026-12-18`),F(`Weekend in Lisbon`),F(`2026-12-12`)],onActiveChange:j(),onPick:j(),query:``,today:`2026-12-19`,workspace:N,workspaces:[N,P]},component:T,parameters:{docs:{description:{component:`Shown under the caret after typing @, to link to a page or a journal entry. The editor keeps the focus and sends it the arrow keys and Enter.`}}},tags:[`ai-generated`]}),L=I.story({play:async({args:e,canvas:t,userEvent:n})=>{let[r,i]=t.getAllByRole(`option`);await A(r).toHaveTextContent(`A small balcony gardenHome`),await A(i).toHaveTextContent(`December 18, 2026Yesterday`),await n.click(t.getByRole(`option`,{name:`Search all workspaces`})),await A(e.onPick).toHaveBeenLastCalledWith(4)}}),R=I.story({args:{active:1,notes:[F(`A small balcony garden`,`Home`),F(`Basil and tomatoes`,`Home`)],query:`ba`},play:async({canvas:e})=>{await A(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Basil and tomatoes`),await A(e.queryByText(`Recent`)).toBeNull()}}),z=I.story({args:{everywhere:!0,notes:[F(`A small balcony garden`,`Home`),F(`Backlog`,`Spring launch`,P.id)],query:`ba`},play:async({canvas:e})=>{await A(e.getByRole(`option`,{name:`Backlog Work`})).toBeVisible(),await A(e.getByRole(`option`,{name:`Only search Personal`})).toBeVisible()}}),B=I.story({args:{notes:[],query:`offsite`},play:async({canvas:e})=>{await A(e.getByRole(`status`)).toHaveTextContent(`Nothing in Personal matches “offsite”`),await A(e.getByRole(`option`,{selected:!0})).toHaveTextContent(`Search all workspaces`)}}),V=I.story({args:{active:11,notes:Array.from({length:12},(e,t)=>F(`Note ${t+1}`))},parameters:{a11y:{config:{rules:[{enabled:!1,id:`scrollable-region-focusable`}]}}},play:async({canvas:e})=>{let t=e.getByRole(`option`,{selected:!0}),n=e.getByRole(`option`,{name:`Search all workspaces`});await A(t).toHaveTextContent(`Note 12`),await M(()=>A(t.getBoundingClientRect().bottom).toBeLessThanOrEqual(n.getBoundingClientRect().top));let r=e.getByRole(`listbox`).getBoundingClientRect();await A(t.getBoundingClientRect().top).toBeGreaterThanOrEqual(r.top),await A(n.getBoundingClientRect().bottom).toBeLessThanOrEqual(r.bottom);let i=e.getByRole(`option`,{name:`Note 11`});await A(getComputedStyle(i).backgroundColor).not.toBe(getComputedStyle(t).backgroundColor)}}),H=I.story({args:{workspaces:[N]},play:async({canvas:e})=>{await A(e.getAllByRole(`option`)).toHaveLength(4)}}),U=I.story({args:{notes:[],status:`failed`}}),W=[`Recent`,`Matches`,`EveryWorkspace`,`NoMatch`,`LongList`,`OneWorkspace`,`Offline`],L.input.parameters={...L.input.parameters,docs:{...L.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first, entry] = canvas.getAllByRole("option");
    await expect(first).toHaveTextContent("A small balcony gardenHome");
    await expect(entry).toHaveTextContent("December 18, 2026Yesterday");
    await userEvent.click(
      canvas.getByRole("option", { name: "Search all workspaces" }),
    );
    await expect(args.onPick).toHaveBeenLastCalledWith(4);
  },
})`,...L.input.parameters?.docs?.source}}},R.input.parameters={...R.input.parameters,docs:{...R.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...R.input.parameters?.docs?.source}}},z.input.parameters={...z.input.parameters,docs:{...z.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...z.input.parameters?.docs?.source}}},B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], query: "offsite" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Nothing in Personal matches “offsite”",
    );
    await expect(
      canvas.getByRole("option", { selected: true }),
    ).toHaveTextContent("Search all workspaces");
  },
})`,...B.input.parameters?.docs?.source}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { workspaces: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("option")).toHaveLength(4);
  },
})`,...H.input.parameters?.docs?.source}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { notes: [], status: "failed" },
})`,...U.input.parameters?.docs?.source}}}})))()}G();export{z as EveryWorkspace,V as LongList,R as Matches,B as NoMatch,U as Offline,H as OneWorkspace,L as Recent,W as __namedExportsOrder};