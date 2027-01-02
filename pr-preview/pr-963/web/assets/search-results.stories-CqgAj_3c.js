import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{i as s,n as c,r as l,t as u}from"./dist-CMoagn0a.js";import{r as d,t as f}from"./button-DLjJxd3K.js";import{n as p,t as m}from"./workspace-icon-Dcg5qc_9.js";import{a as h,i as g,n as _,r as v,s as y,t as b}from"./command-C_mFvk5I.js";import{n as x,t as S}from"./skeleton-CsTJHhEk.js";import{n as C,t as w}from"./utils-Dmva8Ia4.js";import{r as T}from"./page-and-folder-names-BS-EHMFx.js";import{n as E,t as D}from"./next-link-Bs6JAJlh.js";function O({className:e,variant:t,...n}){return(0,j.jsx)(`div`,{"data-slot":`alert`,role:`alert`,className:u(M({variant:t}),e),...n})}function k({className:e,...t}){return(0,j.jsx)(`div`,{"data-slot":`alert-title`,className:u(`font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground`,e),...t})}function A({className:e,...t}){return(0,j.jsx)(`div`,{"data-slot":`alert-description`,className:u(`text-balance text-muted-foreground text-sm md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4`,e),...t})}var j,M;function N(){return(N=e((()=>{s(),c(),j=o(),M=l(`group/alert relative grid w-full gap-0.5 rounded-lg border px-2.5 py-2 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4`,{defaultVariants:{variant:`default`},variants:{variant:{default:`bg-card text-card-foreground`,destructive:`bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current`}}})})))()}function P({error:e=!1,loading:t=!1,onOpen:n,onRetry:r,query:i,results:a,workspaces:o}){let s=i.length>2,c=s&&a?.notes||[];return(0,I.jsxs)(I.Fragment,{children:[a?.aiUsageLimitReached&&!e&&(0,I.jsx)(`div`,{className:`shrink-0 px-4 pt-4 sm:px-6`,children:(0,I.jsxs)(O,{role:`status`,className:`gap-1 p-3`,children:[(0,I.jsx)(k,{children:`AI usage limit reached`}),(0,I.jsx)(A,{children:`Text search is still available.`})]})}),(0,I.jsx)(h,{className:w(`max-h-80 min-h-0 overscroll-contain`,c.length&&`px-4 py-4 sm:px-6`),label:`Results`,children:c.length>0&&(0,I.jsx)(_,{className:`p-0`,children:c.map(e=>{let t=o?.find(({id:t})=>t===e.workspaceId),r=e.type===`journal`?`/w/${e.workspaceId}/journal/${e.date}`:`/w/${e.workspaceId}/pages/${e.id}`;return(0,I.jsx)(g,{asChild:!0,className:`grid cursor-pointer grid-cols-1 gap-0 in-data-[slot=dialog-content]:rounded-none!`,onSelect:()=>n(r),children:(0,I.jsx)(D,{href:r,onNavigate:e=>e.preventDefault(),children:(0,I.jsxs)(`div`,{className:`grid min-w-0 gap-1`,children:[(0,I.jsxs)(`div`,{className:`font-normal text-base leading-6`,children:[e.type===`page`?(0,I.jsx)(F,{query:i,children:T(e.header)}):new Date(`${e.date}T00:00`).toLocaleDateString(),` · `,e.type===`journal`?`Journal`:`Page`,t&&(0,I.jsxs)(`span`,{className:`text-muted-foreground`,children:[` · `,(0,I.jsx)(m,{icon:t.icon,className:`mr-1 inline size-3.5 align-[-2px]`}),t.name]})]}),(0,I.jsxs)(`div`,{className:`flex min-w-0 items-start justify-between gap-3 text-muted-foreground`,children:[(0,I.jsx)(`div`,{className:`line-clamp-2 min-w-0 flex-1 text-2sm leading-[1.6]`,children:(0,I.jsx)(F,{query:i,maxLength:120,children:e.content})}),e.type===`page`&&(0,I.jsxs)(`time`,{dateTime:e.updated_at,className:`shrink-0 whitespace-nowrap text-2xs leading-[1.9]`,children:[`Last updated`,` `,new Date(e.updated_at).toLocaleDateString()]})]})]})})},e.id)})})}),i.length>0&&!s&&(0,I.jsxs)(`p`,{role:`status`,className:`px-4 pb-4 text-muted-foreground text-sm sm:px-6`,children:[`Enter at least `,3,` characters.`]}),s&&!c.length&&(0,I.jsx)(`div`,{className:`grid min-h-24 shrink-0 place-items-center px-4 py-4 text-sm sm:min-h-28 sm:px-6`,children:t?(0,I.jsxs)(`div`,{role:`status`,"aria-label":`Searching`,className:`flex w-full flex-col gap-5 py-2 sm:gap-6`,children:[(0,I.jsx)(S,{className:`h-6 w-full rounded-md sm:h-7`}),(0,I.jsx)(S,{className:`h-6 w-[88%] rounded-md sm:h-7`}),(0,I.jsx)(S,{className:`h-6 w-[64%] rounded-md sm:h-7`})]}):e?(0,I.jsxs)(O,{variant:`destructive`,className:`flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left`,children:[(0,I.jsx)(k,{className:`min-w-0 whitespace-normal`,children:`Couldn’t load search results.`}),(0,I.jsx)(f,{variant:`secondary`,onClick:r,children:`Try again`})]}):a?(0,I.jsx)(`p`,{role:`status`,className:`text-muted-foreground`,children:`No results found.`}):null})]})}function F({children:e,query:t,maxLength:n}){let r=n&&e.length>n?`${e.slice(0,n)}...`:e;if(!t||t.length<2)return(0,I.jsx)(I.Fragment,{children:r});let i=t.toLowerCase().split(/\s+/).filter(e=>e.length>0);if(i.length===0)return(0,I.jsx)(I.Fragment,{children:e});let a=RegExp(`(${i.map(e=>e.replace(/[.*+?^${}()|[\]\\]/g,`\\$&`)).join(`|`)})`,`gi`),o=r.split(a);return(0,I.jsx)(I.Fragment,{children:o.map((e,t)=>i.some(t=>e.toLowerCase()===t.toLowerCase())?(0,I.jsx)(`mark`,{className:`bg-transparent font-normal text-inherit`,children:e},`${e}-${t}`):e)})}var I;function L(){return(L=e((()=>{N(),d(),y(),x(),C(),E(),p(),I=o()})))()}var R,z,B,V,H,U,W,G,K,q,J,Y,X,Z;function Q(){return(Q=e((()=>{n(),y(),R=a(),i(),L(),z=o(),t(),{expect:B,fn:V}=__STORYBOOK_MODULE_TEST__,H={aiUsageLimitReached:!1,notes:[{content:`Water the basil every second day, and keep it out of the wind.`,created_at:`2026-12-14T10:00:00Z`,header:`Basil on the balcony`,id:`basil`,similarity:1,type:`page`,updated_at:`2026-12-14T10:00:00Z`,workspaceId:`garden`},{content:`Bought basil at the market.`,created_at:`2026-12-06T10:00:00Z`,date:`2026-12-06`,id:`day`,similarity:.8,type:`journal`,updated_at:`2026-12-06T10:00:00Z`,workspaceId:`personal`}]},U=r.meta({args:{onOpen:V(),onRetry:V(),query:`basil`,results:H},component:P,render:function(e){let[t,n]=(0,R.useState)(e.query);return(0,z.jsxs)(b,{className:`h-auto w-full max-w-[560px] rounded-xl border bg-popover p-0`,"data-shell-search":!0,label:`Search notes`,shouldFilter:!1,children:[(0,z.jsx)(`div`,{className:`p-6`,children:(0,z.jsx)(v,{appearance:`field`,onValueChange:n,value:t})}),(0,z.jsx)(P,{...e,query:t})]})}}),W=U.story({play:async({args:e,canvas:t,userEvent:n})=>{await n.click(t.getByRole(`combobox`)),await n.keyboard(`{ArrowDown}`),await B(t.getByRole(`option`,{name:/^12\/6\/2026 · Journal/})).toHaveAttribute(`aria-selected`,`true`),await n.keyboard(`{Enter}`),await B(e.onOpen).toHaveBeenCalledWith(`/w/personal/journal/2026-12-06`)}}),G=U.story({args:{workspaces:[{icon:`House`,id:`personal`,name:`Personal`},{icon:`🌿`,id:`garden`,name:`Garden club`}]},play:async({canvas:e})=>{await B(e.getByRole(`option`,{name:/Basil on the balcony/})).toHaveTextContent(`Garden club`)}}),K=U.story({args:{results:{...H,aiUsageLimitReached:!0}},play:async({args:e,canvas:t,userEvent:n})=>{await B(t.getByRole(`status`)).toHaveTextContent(`AI usage limit reached`),await B(t.queryByRole(`button`,{name:`Try again`})).toBeNull(),await n.click(t.getByRole(`option`,{name:/Basil on the balcony/})),await B(e.onOpen).toHaveBeenCalledWith(`/w/garden/pages/basil`)}}),q=U.story({args:{query:`ba`,results:void 0},play:async({canvas:e})=>{await B(e.getByRole(`status`)).toHaveTextContent(`Enter at least 3 characters.`)}}),J=U.story({args:{loading:!0,results:void 0},play:async({canvas:e})=>{await B(e.getByRole(`status`,{name:`Searching`})).toBeVisible()}}),Y=U.story({args:{results:{aiUsageLimitReached:!1,notes:[]}},play:async({canvas:e})=>{await B(e.getByRole(`status`)).toHaveTextContent(`No results found.`)}}),X=U.story({args:{error:!0,results:void 0},play:async({args:e,canvas:t,userEvent:n})=>{await n.click(t.getByRole(`button`,{name:`Try again`})),await B(e.onRetry).toHaveBeenCalled()}}),Z=[`Found`,`InAllWorkspaces`,`AiLimitReached`,`TooShort`,`Loading`,`Nothing`,`Failed`],W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.keyboard("{ArrowDown}");
    await expect(
      canvas.getByRole("option", { name: /^12\\/6\\/2026 · Journal/ }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect(args.onOpen).toHaveBeenCalledWith(
      "/w/personal/journal/2026-12-06",
    );
  },
})`,...W.input.parameters?.docs?.source},description:{story:`The arrow keys go through the results, and Enter opens one.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    workspaces: [
      { icon: "House", id: "personal", name: "Personal" },
      { icon: "🌿", id: "garden", name: "Garden club" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { name: /Basil on the balcony/ }),
    ).toHaveTextContent("Garden club");
  },
})`,...G.input.parameters?.docs?.source},description:{story:`A search in all workspaces says where each result is.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { results: { ...found, aiUsageLimitReached: true } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "AI usage limit reached",
    );
    await expect(
      canvas.queryByRole("button", { name: "Try again" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("option", { name: /Basil on the balcony/ }),
    );
    await expect(args.onOpen).toHaveBeenCalledWith("/w/garden/pages/basil");
  },
})`,...K.input.parameters?.docs?.source},description:{story:`Without the AI, a search still finds the words of a note.`,...K.input.parameters?.docs?.description}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { query: "ba", results: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Enter at least 3 characters.",
    );
  },
})`,...q.input.parameters?.docs?.source}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { loading: true, results: undefined },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Searching" }),
    ).toBeVisible();
  },
})`,...J.input.parameters?.docs?.source}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { results: { aiUsageLimitReached: false, notes: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "No results found.",
    );
  },
})`,...Y.input.parameters?.docs?.source}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { error: true, results: undefined },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
})`,...X.input.parameters?.docs?.source}}}})))()}Q();export{K as AiLimitReached,X as Failed,W as Found,G as InAllWorkspaces,J as Loading,Y as Nothing,q as TooShort,Z as __namedExportsOrder};