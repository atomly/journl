import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as s,t as c}from"./button-DLjJxd3K.js";import{l,n as u,t as d,u as f}from"./workspace-icon-Dcg5qc_9.js";import{n as p,t as ee}from"./chevron-down-CuDGp38o.js";import{a as te,c as ne,i as re,l as m,n as ie,o as ae,r as oe,s as h,t as g}from"./command-C_mFvk5I.js";import{n as _,t as v}from"./utils-Dmva8Ia4.js";import{t as se}from"./page-and-folder-names-BS-EHMFx.js";import{n as y,t as b}from"./responsive-panel-B0fYTj1V.js";import{n as x,o as ce,t as le}from"./input-group-DyeOoWV4.js";function ue(e,t){let n=new Map;for(let t of e){let e=n.get(t.parent_node_id)??[];e.push(t),n.set(t.parent_node_id,e)}let r=[],i=(e,a)=>{let o=n.get(e)??[];n.delete(e);for(let e of[...o].sort((e,t)=>S(e).localeCompare(S(t)))){if(e.node_id===t)continue;let n=[...a,S(e)];r.push({folder:e,path:n}),i(e.node_id,n)}};return i(null,[]),r}function de({expanded:e,groups:t,movingId:n,query:r}){let i=r.trim().toLocaleLowerCase();return t.flatMap(t=>{let{folders:r,here:a,unavailable:o,workspace:s}=t,c=ue(r??[],n),l=i?c.filter(({path:e})=>C(e.join(` `),i)):c,u=!!i&&!C(s.name,i);if(u&&!l.length)return[];let d=!!i||e.has(s.id),f=e=>({disabled:a===e||!!o,folderId:e,group:t,here:a===e,id:`${s.id}/${e??``}`});return[{...f(null),depth:0,expanded:!i&&c.length?d:void 0,heading:u,label:s.name},...(d?l:[]).map(({folder:e,path:t})=>({...f(e.node_id),depth:i?1:t.length,heading:!1,label:i?t.join(` / `):S(e)}))]})}var S,C;function w(){return(w=e((()=>{S=e=>se(e.name),C=(e,t)=>e.toLocaleLowerCase().includes(t)})))()}function fe({groups:e,label:t,movingId:n,onChoose:r,status:i}){let[a,o]=(0,E.useState)(``),[s,u]=(0,E.useState)(()=>new Set(e.slice(0,1).map(e=>e.workspace.id))),[f,p]=(0,E.useState)(``),m=de({expanded:s,groups:e,movingId:n,query:a}),h=e.some(e=>e.folders),_=(e,t)=>u(n=>{let r=new Set(n);return t?r.add(e):r.delete(e),r});return(0,D.jsxs)(g,{className:`h-auto min-h-0 rounded-none! bg-transparent p-0`,label:`Move ${t} to`,loop:!0,onKeyDown:e=>{if(e.nativeEvent.isComposing)return;let t=m.find(({id:e})=>e===f);t?.expanded!==void 0&&e.key===(t.expanded?`ArrowLeft`:`ArrowRight`)&&(_(t.group.workspace.id,!t.expanded),e.preventDefault())},onValueChange:p,shouldFilter:!1,value:f,children:[(0,D.jsxs)(le,{className:`h-11 pointer-coarse:h-13 shrink-0 rounded-none border-0 border-border border-b bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent`,children:[(0,D.jsx)(oe,{appearance:`group`,className:`text-ellipsis pointer-fine:text-sm`,onValueChange:o,placeholder:`Move “${t}” to…`,value:a}),(0,D.jsx)(x,{className:`pl-3.5`,children:(0,D.jsx)(ne,{"aria-hidden":!0})})]}),(0,D.jsx)(te,{className:v(`max-h-none min-h-0 overscroll-contain`,m.length&&`p-1`),label:`Places`,onMouseDown:e=>e.preventDefault(),children:e.map(({workspace:e})=>{let t=m.filter(t=>t.group.workspace===e);return t.length?(0,D.jsx)(ie,{className:`p-0 **:[[cmdk-group-heading]]:p-0 **:[[cmdk-group-heading]]:text-foreground **:[[cmdk-group-heading]]:text-sm`,heading:t[0]?.heading&&(0,D.jsxs)(`div`,{className:`flex min-h-9 pointer-coarse:min-h-11 items-center gap-2 px-2 py-1.5`,children:[(0,D.jsx)(d,{icon:e.icon,className:`size-4 shrink-0`}),(0,D.jsx)(`span`,{className:`min-w-0 truncate font-semibold`,children:e.name})]}),children:t.map(e=>e.heading?null:(0,D.jsxs)(`div`,{role:`presentation`,className:`relative`,children:[(0,D.jsxs)(re,{"aria-description":e.expanded===void 0?void 0:e.expanded?`Left arrow hides its folders`:`Right arrow shows its folders`,className:v(`min-h-9 pointer-coarse:min-h-11 cursor-pointer pl-[calc(var(--spacing)*(2+var(--level)*3.5))] data-[disabled=true]:text-muted-foreground data-[disabled=true]:opacity-100`,e.expanded!==void 0&&`pointer-coarse:pr-12 pr-10`),disabled:e.disabled,onSelect:()=>r({folderId:e.folderId,workspace:e.group.workspace}),style:{"--level":e.depth},value:e.id,children:[e.folderId===null?(0,D.jsx)(d,{icon:e.group.workspace.icon}):(0,D.jsx)(l,{"aria-hidden":!0,className:`text-muted-foreground`}),(0,D.jsx)(`span`,{className:v(`min-w-0 truncate`,e.folderId===null&&`font-semibold`),children:e.label}),` `,(0,D.jsx)(ae,{className:`shrink-0 pl-2 tracking-normal`,children:e.here?`Here now`:e.folderId===null&&e.group.unavailable})]}),e.expanded!==void 0&&(0,D.jsx)(c,{"aria-hidden":!0,className:`absolute inset-y-0 right-1 my-auto text-muted-foreground`,"data-toggle-folders":e.label,onClick:()=>_(e.group.workspace.id,!e.expanded),size:`icon-sm`,tabIndex:-1,variant:`ghost`,children:(0,D.jsx)(ee,{className:v(`transition-transform motion-reduce:transition-none`,!e.expanded&&`-rotate-90`)})})]},e.id))},e.id):null})}),(i||!m.length)&&(0,D.jsx)(`p`,{role:`status`,className:`shrink-0 px-3.5 py-3.5 text-muted-foreground text-sm`,children:m.length?i:`No ${h?`folder or `:``}workspace by that name`})]})}function T({anchor:e,finalFocus:t,onOpenChange:n,open:r,side:i=`right`,...a}){let o=i===`right`;return(0,D.jsx)(b,{align:o?`start`:`end`,alignOffset:o?-6:0,anchor:e,className:`w-75`,finalFocus:t,onOpenChange:n,open:r,side:i,sideOffset:o?14:4,title:`Move ${a.label}`,children:(0,D.jsx)(fe,{...a})})}var E,D;function O(){return(O=e((()=>{s(),h(),ce(),_(),p(),f(),m(),E=a(),y(),w(),u(),D=o()})))()}function k(e){let[t,n]=(0,A.useState)(null);return(0,j.jsxs)(`div`,{className:`h-[460px] w-52 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:[(0,j.jsx)(`div`,{ref:n,className:`rounded-lg bg-sidebar-accent px-3 py-2`,children:`Reading list`}),t&&(0,j.jsx)(T,{...e,anchor:t})]})}var A,j,M,N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=e((()=>{n(),s(),A=a(),i(),O(),j=o(),t(),{expect:M,fn:N,screen:P,waitFor:F}=__STORYBOOK_MODULE_TEST__,I=(e,t=null)=>({name:e,node_id:e,parent_node_id:t}),L={icon:`House`,id:`personal`,name:`Personal`},R={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},z={icon:`🌿`,id:`garden`,name:`Garden club`},B=r.meta({args:{anchor:null,groups:[{folders:[I(`Books`),I(`Recipes`),I(`Desserts`,`Recipes`)],here:`Books`,workspace:L},{folders:[I(`Clients`),I(`Launch`,`Clients`)],workspace:R},{folders:[],workspace:z}],label:`Reading list`,onChoose:N(),onOpenChange:N(),open:!0},component:T,render:e=>(0,j.jsx)(k,{...e})}),V=e=>P.findByRole(`option`,{name:e}),H=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`,{name:`Move Reading list to`});await F(()=>M(n).toHaveFocus()),await M(await V(`Books Here now`)).toHaveAttribute(`aria-disabled`,`true`),await M(await V(`Personal`)).toHaveAttribute(`aria-selected`,`true`);let r=document.querySelector(`[data-toggle-folders="Work"]`);if(!r)throw Error(`Missing the button of Work`);await t.click(r),await M(await V(`Clients`)).toBeVisible(),await t.click(r),await M(P.queryByRole(`option`,{name:`Clients`})).toBeNull(),await M(n).toHaveFocus(),await t.hover(await V(`Personal`)),await t.keyboard(`{ArrowDown}{ArrowDown}{ArrowDown}{ArrowRight}`),await t.keyboard(`{ArrowDown}{ArrowDown}{Enter}`),await M(e.onChoose).toHaveBeenCalledWith({folderId:`Launch`,workspace:R})}}),U=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`);await F(()=>M(n).toHaveFocus()),await t.type(n,`laun`),await M(await V(`Clients / Launch`)).toHaveAttribute(`aria-selected`,`true`),await t.keyboard(`{Enter}`),await M(e.onChoose).toHaveBeenCalledWith({folderId:`Launch`,workspace:R})}}),W=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`);await F(()=>M(n).toHaveFocus()),await t.keyboard(`{End}`),await M(await V(`Garden club`)).toHaveAttribute(`aria-selected`,`true`),await t.type(n,`laun`),await M(await V(`Clients / Launch`)).toHaveAttribute(`aria-selected`,`true`),await t.keyboard(`{Enter}`),await M(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:`Launch`,workspace:R})}}),G=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`);await F(()=>M(n).toHaveFocus()),await t.keyboard(`{ArrowDown}`),await M(await V(`Recipes`)).toHaveAttribute(`aria-selected`,`true`);let r=document.querySelector(`[data-toggle-folders="Personal"]`);if(!r)throw Error(`Missing the button of Personal`);await t.click(r),await F(()=>M(P.queryByRole(`option`,{name:`Recipes`})).toBeNull()),await t.keyboard(`{Enter}`),await M(e.onChoose).not.toHaveBeenCalled(),await t.keyboard(`{ArrowDown}`),await M(await V(`Personal`)).toHaveAttribute(`aria-selected`,`true`)}}),K=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`);await F(()=>M(n).toHaveFocus()),await t.type(n,`zebra{Enter}`),await M(await P.findByRole(`status`)).toHaveTextContent(`No folder or workspace by that name`),await M(e.onChoose).not.toHaveBeenCalled()}}),q=B.story({args:{groups:[{here:null,workspace:L},{unavailable:`Already has an entry`,workspace:R},{workspace:z}],label:`December 24, 2026`},play:async({args:e,userEvent:t})=>{await M(await V(`Work Already has an entry`)).toHaveAttribute(`aria-disabled`,`true`),await t.click(await V(`Garden club`)),await M(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:null,workspace:z})}}),J=B.story({args:{groups:[{folders:[],here:null,workspace:L},{folders:[],workspace:R}],status:`Loading folders…`},play:async()=>{await M(await P.findByRole(`status`)).toHaveTextContent(`Loading folders…`)}}),Y=B.story({play:async({args:e,userEvent:t})=>{let n=await P.findByRole(`combobox`);await F(()=>M(n).toHaveFocus()),await t.keyboard(`{ArrowDown}`),await M(await V(`Work`)).toHaveAttribute(`aria-selected`,`true`),await t.type(n,`laun{Enter}`),await M(e.onChoose).not.toHaveBeenCalled(),await t.click(P.getByRole(`button`,{name:`Load the folders`})),await M(await V(`Clients / Launch`)).toHaveAttribute(`aria-selected`,`true`),await t.type(n,`{Enter}`),await M(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:`Launch`,workspace:R})},render:function(e){let[t,n]=(0,A.useState)(!1),r=e.groups.map(e=>({...e,folders:[]}));return(0,j.jsxs)(j.Fragment,{children:[(0,j.jsx)(k,{...e,groups:t?e.groups:r}),(0,j.jsx)(c,{onClick:()=>n(!0),children:`Load the folders`})]})}}),X=B.story({args:{groups:[{folders:[I(`Books`)],here:null,workspace:L},{folders:[],workspace:R}],status:`Couldn’t load every folder. Check your connection.`},play:async({args:e,userEvent:t})=>{await M(await P.findByRole(`status`)).toHaveTextContent(`Couldn’t load every folder.`),await t.click(await V(`Books`)),await M(e.onChoose).toHaveBeenCalledExactlyOnceWith({folderId:`Books`,workspace:L})}}),Z=B.story({globals:{viewport:{value:`mobile`}},play:async()=>{let e=await P.findByRole(`dialog`,{name:`Move Reading list`});await F(()=>M(e).toHaveFocus());let{bottom:t,top:n}=e.getBoundingClientRect();await M(window.innerHeight-t).toBeLessThan(n)}}),Q=[`PagesAndFolders`,`Searching`,`SearchingAfterSelectingARow`,`HidingTheSelectedFolder`,`NothingFound`,`JournalEntry`,`LoadingFolders`,`FoldersArriveLater`,`SomeFoldersFailed`,`OnAPhone`],H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...H.input.parameters?.docs?.source}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...U.input.parameters?.docs?.source}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{End}");
    await expect(await option("Garden club")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.type(search, "laun");
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Launch",
      workspace: work,
    });
  },
})`,...W.input.parameters?.docs?.source},description:{story:`A search takes the selected row away. Enter picks what it found.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Recipes")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    const toggle = document.querySelector('[data-toggle-folders="Personal"]');
    if (!toggle) throw new Error("Missing the button of Personal");
    await userEvent.click(toggle);
    await waitFor(() =>
      expect(screen.queryByRole("option", { name: "Recipes" })).toBeNull(),
    );
    await userEvent.keyboard("{Enter}");
    await expect(args.onChoose).not.toHaveBeenCalled();
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Personal")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
})`,...G.input.parameters?.docs?.source},description:{story:`Enter never picks a folder that the list doesn't show any more.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, "zebra{Enter}");
    await expect(await screen.findByRole("status")).toHaveTextContent(
      "No folder or workspace by that name",
    );
    await expect(args.onChoose).not.toHaveBeenCalled();
  },
})`,...K.input.parameters?.docs?.source}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...q.input.parameters?.docs?.source}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    const search = await screen.findByRole("combobox");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.keyboard("{ArrowDown}");
    await expect(await option("Work")).toHaveAttribute("aria-selected", "true");
    // Nothing is found yet, so there is nothing to pick.
    await userEvent.type(search, "laun{Enter}");
    await expect(args.onChoose).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Load the folders" }),
    );
    await expect(await option("Clients / Launch")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.type(search, "{Enter}");
    await expect(args.onChoose).toHaveBeenCalledExactlyOnceWith({
      folderId: "Launch",
      workspace: work,
    });
  },
  render: function Render(args) {
    const [loaded, setLoaded] = useState(false);
    const groups = args.groups.map((group) => ({ ...group, folders: [] }));
    return (
      <>
        <Beside {...args} groups={loaded ? args.groups : groups} />
        <Button onClick={() => setLoaded(true)}>Load the folders</Button>
      </>
    );
  },
})`,...Y.input.parameters?.docs?.source},description:{story:`The folders of other workspaces can arrive while someone is choosing.`,...Y.input.parameters?.docs?.description}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...Z.input.parameters?.docs?.source},description:{story:`A sheet at the bottom. The keyboard waits for a tap on the search.`,...Z.input.parameters?.docs?.description}}}})))()}$();export{Y as FoldersArriveLater,G as HidingTheSelectedFolder,q as JournalEntry,J as LoadingFolders,K as NothingFound,Z as OnAPhone,H as PagesAndFolders,U as Searching,W as SearchingAfterSelectingARow,X as SomeFoldersFailed,Q as __namedExportsOrder};