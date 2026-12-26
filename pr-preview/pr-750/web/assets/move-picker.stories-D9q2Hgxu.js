import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-1PeSqTyv.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-242VQQM5-CCLELUHC.js";import{r as s,t as c}from"./button-BwGUOyGq.js";import{n as l,t as u}from"./utils-Dmva8Ia4.js";import{n as d,t as f}from"./createLucideIcon-Cp40_bsB.js";import{n as p,t as ee}from"./workspace-icon-Cc-DRuec.js";import{n as m,t as te}from"./chevron-down-DR4cQTVa.js";import{c as h,n as g,o as _,t as v}from"./dialog-B8k6YscU.js";import{a as ne,n as re,s as ie,t as ae}from"./popover-BT1Udi_Q.js";import{n as oe,t as se}from"./use-shell-viewport-Difig2ft.js";import{a as ce,c as le,i as ue,l as de,o as fe,r as pe,s as me,t as he,u as ge}from"./command-BYAcxIR6.js";var y,b;function x(){return(x=e((()=>{d(),y={name:`folder`,size:24,node:[[`path`,{d:`M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z`,key:`1kt360`}]]},y.node,b=f(y)})))()}var S,C;function w(){return(w=e((()=>{d(),S={name:`search`,size:24,node:[[`path`,{d:`m21 21-4.34-4.34`,key:`14j7rj`}],[`circle`,{cx:`11`,cy:`11`,r:`8`,key:`4ej97u`}]]},S.node,C=f(S)})))()}function _e(e,t){let n=new Map;for(let t of e){let e=n.get(t.parent_node_id)??[];e.push(t),n.set(t.parent_node_id,e)}let r=[],i=(e,a)=>{let o=n.get(e)??[];n.delete(e);for(let e of[...o].sort((e,t)=>T(e).localeCompare(T(t)))){if(e.node_id===t)continue;let n=[...a,T(e)];r.push({folder:e,path:n}),i(e.node_id,n)}};return i(null,[]),r}function ve({expanded:e,groups:t,movingId:n,query:r}){let i=r.trim().toLocaleLowerCase();return t.flatMap(t=>{let{folders:r,here:a,unavailable:o,workspace:s}=t,c=_e(r??[],n),l=i?c.filter(({path:e})=>E(e.join(` `),i)):c;if(i&&!l.length&&!E(s.name,i))return[];let u=!!i||e.has(s.id),d=e=>({disabled:a===e||!!o,folderId:e,group:t,here:a===e,id:`${s.id}/${e??``}`});return[{...d(null),depth:0,expanded:!i&&c.length?u:void 0,label:s.name},...(u?l:[]).map(({folder:e,path:t})=>({...d(e.node_id),depth:i?1:t.length,label:i?t.join(` / `):T(e)}))]})}function ye(e,t){let n=t.trim().toLocaleLowerCase(),r=e.filter(e=>!e.disabled);return n&&r.find(e=>E(e.label,n))||r[0]}var T,E;function D(){return(D=e((()=>{T=e=>e.name||`New folder`,E=(e,t)=>e.toLocaleLowerCase().includes(t)})))()}function O({groups:e,label:t,movingId:n,onChoose:r,status:i}){let a=(0,A.useRef)(null),o=(0,A.useRef)(null),[s,l]=(0,A.useState)(``),[d,f]=(0,A.useState)(()=>new Set(e.slice(0,1).map(e=>e.workspace.id))),[p,m]=(0,A.useState)(),h=ve({expanded:d,groups:e,movingId:n,query:s}),g=h.find(e=>e.id===p&&!e.disabled)??ye(h,s),_=e.some(e=>e.folders);(0,A.useEffect)(()=>{let e=[...o.current?.querySelectorAll(`[cmdk-item]`)??[]].find(e=>e.dataset.value===g?.id),t=(e,t)=>t?a.current?.setAttribute(e,t.id):a.current?.removeAttribute(e);t(`aria-controls`,o.current),t(`aria-activedescendant`,e)});let v=(e,t)=>f(n=>{let r=new Set(n);return t?r.add(e):r.delete(e),r});return(0,j.jsxs)(he,{className:`h-auto min-h-0 rounded-none! bg-transparent p-0`,loop:!0,onKeyDown:e=>{if(s||!g||e.nativeEvent.isComposing)return;let{workspace:t}=g.group;if(e.key===`ArrowLeft`&&d.has(t.id))v(t.id,!1),m(`${t.id}/`);else if(e.key===`ArrowRight`&&g.expanded===!1)v(t.id,!0);else return;e.preventDefault()},onValueChange:m,shouldFilter:!1,value:g?.id??``,children:[(0,j.jsxs)(me,{className:`h-11 pointer-coarse:h-13 shrink-0 rounded-none border-0 border-border border-b bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent`,children:[(0,j.jsx)(de,{ref:a,role:`combobox`,"aria-autocomplete":`list`,"aria-expanded":h.length>0,"aria-label":`Move ${t} to`,autoComplete:`off`,className:`text-ellipsis pointer-fine:text-sm`,onChange:e=>{l(e.target.value),m(void 0)},placeholder:`Move “${t}” to…`,spellCheck:!1,value:s}),(0,j.jsx)(le,{className:`pl-3.5`,children:(0,j.jsx)(C,{"aria-hidden":!0})})]}),h.length>0&&(0,j.jsx)(ue,{ref:o,className:`max-h-none min-h-0 overscroll-contain p-1`,label:`Places`,onMouseDown:e=>e.preventDefault(),children:h.map(e=>(0,j.jsxs)(`div`,{role:`presentation`,className:`relative`,children:[(0,j.jsxs)(pe,{"aria-description":e.expanded===void 0?void 0:e.expanded?`Left arrow hides its folders`:`Right arrow shows its folders`,className:u(`min-h-9 pointer-coarse:min-h-11 cursor-pointer pl-[calc(var(--spacing)*(2+var(--level)*3.5))] data-[disabled=true]:text-muted-foreground data-[disabled=true]:opacity-100`,e.expanded!==void 0&&`pointer-coarse:pr-12 pr-10`),disabled:e.disabled,onSelect:()=>r({folderId:e.folderId,workspace:e.group.workspace}),style:{"--level":e.depth},value:e.id,children:[e.folderId===null?(0,j.jsx)(ee,{icon:e.group.workspace.icon}):(0,j.jsx)(b,{"aria-hidden":!0,className:`text-muted-foreground`}),(0,j.jsx)(`span`,{className:u(`min-w-0 truncate`,e.folderId===null&&`font-semibold`),children:e.label}),` `,(0,j.jsx)(ce,{className:`shrink-0 pl-2 tracking-normal`,children:e.here?`Here now`:e.folderId===null&&e.group.unavailable})]}),e.expanded!==void 0&&(0,j.jsx)(c,{"aria-hidden":!0,className:`absolute inset-y-0 right-1 my-auto text-muted-foreground`,"data-toggle-folders":e.label,onClick:()=>v(e.group.workspace.id,!e.expanded),size:`icon-sm`,tabIndex:-1,variant:`ghost`,children:(0,j.jsx)(te,{className:u(`transition-transform motion-reduce:transition-none`,!e.expanded&&`-rotate-90`)})})]},e.id))}),(i||!h.length)&&(0,j.jsx)(`p`,{role:`status`,className:`shrink-0 px-3.5 py-3.5 text-muted-foreground text-sm`,children:h.length?i:`No ${_?`folder or `:``}workspace by that name`})]})}function k({anchor:e,finalFocus:t,onOpenChange:n,open:r,side:i=`right`,...a}){let o=oe(),s=(0,A.useRef)(null),c=`Move ${a.label}`;return o?(0,j.jsx)(v,{open:r,onOpenChange:n,children:(0,j.jsxs)(g,{ref:s,"data-shell-menu":!0,dimNested:!0,className:`flex translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0`,finalFocus:t,initialFocus:s,showCloseButton:!1,children:[(0,j.jsx)(_,{className:`sr-only`,children:c}),(0,j.jsx)(O,{...a})]})}):(0,j.jsx)(ae,{open:r,onOpenChange:n,children:(0,j.jsxs)(re,{align:i===`right`?`start`:`end`,alignOffset:i===`right`?-6:0,anchor:e,className:`flex max-h-[min(--spacing(108),var(--available-height))] w-75 flex-col gap-0 overflow-hidden p-0`,collisionPadding:12,finalFocus:t,side:i,sideOffset:i===`right`?14:4,children:[(0,j.jsx)(ne,{className:`sr-only`,children:c}),(0,j.jsx)(O,{...a})]})})}var A,j;function M(){return(M=e((()=>{s(),fe(),h(),ge(),ie(),l(),m(),x(),w(),A=a(),se(),D(),p(),j=o()})))()}function be(e){let[t,n]=(0,N.useState)(null);return(0,P.jsxs)(`div`,{className:`h-[460px] w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:[(0,P.jsx)(`div`,{ref:n,className:`rounded-lg bg-sidebar-accent px-3 py-2`,children:`Reading list`}),t&&(0,P.jsx)(k,{...e,anchor:t})]})}var N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=e((()=>{n(),N=a(),i(),M(),P=o(),t(),{expect:F,fn:I,screen:L,waitFor:R}=__STORYBOOK_MODULE_TEST__,z=(e,t=null)=>({name:e,node_id:e,parent_node_id:t}),B={icon:`House`,id:`personal`,name:`Personal`},V={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},H={icon:`🌿`,id:`garden`,name:`Garden club`},U=r.meta({args:{anchor:null,groups:[{folders:[z(`Books`),z(`Recipes`),z(`Desserts`,`Recipes`)],here:`Books`,workspace:B},{folders:[z(`Clients`),z(`Launch`,`Clients`)],workspace:V},{folders:[],workspace:H}],label:`Reading list`,onChoose:I(),onOpenChange:I(),open:!0},component:k,render:e=>(0,P.jsx)(be,{...e})}),W=e=>L.findByRole(`option`,{name:e}),G=U.story({play:async({args:e,userEvent:t})=>{let n=await L.findByRole(`combobox`,{name:`Move Reading list to`});await R(()=>F(n).toHaveFocus()),await F(await W(`Books Here now`)).toHaveAttribute(`aria-disabled`,`true`),await F(await W(`Personal`)).toHaveAttribute(`aria-selected`,`true`);let r=document.querySelector(`[data-toggle-folders="Work"]`);if(!r)throw Error(`Missing the button of Work`);await t.click(r),await F(await W(`Clients`)).toBeVisible(),await t.click(r),await F(L.queryByRole(`option`,{name:`Clients`})).toBeNull(),await F(n).toHaveFocus(),await t.hover(await W(`Personal`)),await t.keyboard(`{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}`),await t.keyboard(`{ArrowDown}{ArrowDown}{Enter}`),await F(e.onChoose).toHaveBeenCalledWith({folderId:`Launch`,workspace:V})}}),K=U.story({play:async({args:e,userEvent:t})=>{let n=await L.findByRole(`combobox`);await R(()=>F(n).toHaveFocus()),await t.type(n,`laun`),await F(await W(`Clients / Launch`)).toHaveAttribute(`aria-selected`,`true`),await t.keyboard(`{Enter}`),await F(e.onChoose).toHaveBeenCalledWith({folderId:`Launch`,workspace:V})}}),q=U.story({play:async({args:e,userEvent:t})=>{let n=await L.findByRole(`combobox`);await R(()=>F(n).toHaveFocus()),await t.type(n,`zebra{Enter}`),await F(await L.findByRole(`status`)).toHaveTextContent(`No folder or workspace by that name`),await F(e.onChoose).not.toHaveBeenCalled()}}),J=U.story({args:{groups:[{here:null,workspace:B},{unavailable:`Already has an entry`,workspace:V},{workspace:H}],label:`December 24, 2026`},play:async({args:e,userEvent:t})=>{await F(await W(`Work Already has an entry`)).toHaveAttribute(`aria-disabled`,`true`),await t.click(await W(`Garden club`)),await F(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:null,workspace:H})}}),Y=U.story({args:{groups:[{folders:[],here:null,workspace:B},{folders:[],workspace:V}],status:`Loading folders…`},play:async()=>{await F(await L.findByRole(`status`)).toHaveTextContent(`Loading folders…`)}}),X=U.story({args:{groups:[{folders:[z(`Books`)],here:null,workspace:B},{folders:[],workspace:V}],status:`Couldn’t load every folder. Check your connection.`},play:async({args:e,userEvent:t})=>{await F(await L.findByRole(`status`)).toHaveTextContent(`Couldn’t load every folder.`),await t.click(await W(`Books`)),await F(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:`Books`,workspace:B})}}),Z=U.story({globals:{viewport:{value:`mobile`}},play:async()=>{let e=await L.findByRole(`dialog`,{name:`Move Reading list`});await R(()=>F(e).toHaveFocus());let{bottom:t,top:n}=e.getBoundingClientRect();await F(window.innerHeight-t).toBeLessThan(n)}}),Q=[`PagesAndFolders`,`Searching`,`NothingFound`,`JournalEntry`,`LoadingFolders`,`SomeFoldersFailed`,`OnAPhone`],G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox", {
      name: "Move Reading list to",
    });
    await waitFor(() => expect(search).toHaveFocus());
    await expect(await option("Books Here now")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await expect(await option("Personal")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // The arrow button is for pointers. It leaves the focus in the field.
    const toggle = document.querySelector('[data-toggle-folders="Work"]');
    if (!toggle) throw new Error("Missing the button of Work");
    await userEvent.click(toggle);
    await expect(await option("Clients")).toBeVisible();
    await userEvent.click(toggle);
    await expect(screen.queryByRole("option", { name: "Clients" })).toBeNull();
    await expect(search).toHaveFocus();
    await userEvent.hover(await option("Personal"));
    // Down past the current place and the other folders, then into Work.
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await expect(args.onChoose).toHaveBeenCalledWith({
      folderId: "Launch",
      workspace: work,
    });
  },
})`,...G.input.parameters?.docs?.source}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "laun");
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).toHaveBeenCalledWith({
      folderId: "Launch",
      workspace: work,
    });
  },
})`,...K.input.parameters?.docs?.source}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "zebra{Enter}");
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "No folder or workspace by that name",
    );
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
})`,...q.input.parameters?.docs?.source}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    groups: [
      { here: null, workspace: personal },
      { unavailable: "Already has an entry", workspace: work },
      { workspace: garden },
    ],
    label: "December 24, 2026",
  },
  play: async ({ args, userEvent }) => {
    await expect(await option("Work Already has an entry")).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await userEvent.click(await option("Garden club"));
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: null,
      workspace: garden,
    });
  },
})`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    groups: [
      { folders: [], here: null, workspace: personal },
      { folders: [], workspace: work },
    ],
    status: "Loading folders…",
  },
  play: async () => {
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "Loading folders…",
    );
  },
})`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    groups: [
      { folders: [folder("Books")], here: null, workspace: personal },
      { folders: [], workspace: work },
    ],
    status: "Couldn’t load every folder. Check your connection.",
  },
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "Couldn’t load every folder.",
    );
    await userEvent.click(await option("Books"));
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Books",
      workspace: personal,
    });
  },
})`,...X.input.parameters?.docs?.source},description:{story:`What did load can still be chosen. Opening the panel again tries again.`,...X.input.parameters?.docs?.description}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`meta.story({
  globals: { viewport: { value: "mobile" } },
  play: async () => {
    const sheet = await screen.findByRole("dialog", {
      name: "Move Reading list",
    });
    await waitFor(() => expect(sheet).toHaveFocus());
    const { bottom, top } = sheet.getBoundingClientRect();
    await expect(window.innerHeight - bottom).toBeLessThan(top);
  },
})`,...Z.input.parameters?.docs?.source},description:{story:`A sheet at the bottom. The keyboard waits for a tap on the search.`,...Z.input.parameters?.docs?.description}}}})))()}$();export{J as JournalEntry,Y as LoadingFolders,q as NothingFound,Z as OnAPhone,G as PagesAndFolders,K as Searching,X as SomeFoldersFailed,Q as __namedExportsOrder};