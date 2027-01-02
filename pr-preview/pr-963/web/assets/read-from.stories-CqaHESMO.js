import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{c as s,n as c,s as l,t as u}from"./workspace-icon-Dcg5qc_9.js";import{n as d,t as f}from"./chevron-down-CuDGp38o.js";import{h as p,i as m,l as h,m as g,n as _,o as v,r as y,t as b}from"./dropdown-menu-Dv-FsLep.js";import{a as x,n as S,o as C,t as w}from"./input-group-DyeOoWV4.js";var T,E;function D(){return(D=e((()=>{T=a(),E=(0,T.createContext)(null)})))()}function O({activeId:e,list:t,readFrom:n}){if(t.length<2)return;let r=t.filter(e=>n===`all`||n.includes(e.id)),i=t.find(t=>t.id===e);return{active:i,all:n===`all`,canEdit:!i||r.includes(i),selected:r}}function k({disabled:e=!1,onChange:t,...n}){let r=(0,j.useContext)(E),i=O(n);if(!i)return null;let{list:a}=n,{active:o,all:s,canEdit:c,selected:d}=i,[p]=d,x=s?`All workspaces`:d.length===1?p?.name:`${d.length||`No`} workspaces`,S=(e,n)=>{let r=a.map(e=>e.id).filter(t=>t===e?n:d.some(e=>e.id===t));t(r.length===a.length?`all`:r)};return(0,M.jsxs)(b,{children:[(0,M.jsxs)(g,{disabled:e,"aria-label":`Read from ${x}`,className:`journl-chat-chip`,children:[d.length===1&&p?(0,M.jsx)(u,{icon:p.icon}):(0,M.jsx)(l,{"aria-hidden":!0}),(0,M.jsx)(`span`,{className:`truncate`,children:x}),(0,M.jsx)(f,{"aria-hidden":!0})]}),(0,M.jsxs)(y,{side:`top`,align:`start`,container:r??void 0,className:`w-64 rounded-xl`,children:[(0,M.jsxs)(m,{children:[(0,M.jsx)(v,{children:`Read from`}),(0,M.jsxs)(_,{closeOnClick:!1,checked:s,onCheckedChange:e=>t(e?`all`:o?[o.id]:[]),children:[(0,M.jsx)(l,{"aria-hidden":!0}),`All workspaces`]})]}),(0,M.jsx)(h,{}),(0,M.jsx)(m,{className:`max-h-60 overflow-y-auto`,children:a.map(e=>(0,M.jsxs)(_,{closeOnClick:!1,checked:d.includes(e),onCheckedChange:t=>S(e.id,t),children:[(0,M.jsx)(u,{icon:e.icon}),(0,M.jsx)(`span`,{className:`truncate`,children:e.name}),e===o&&(0,M.jsx)(`span`,{className:`ml-auto shrink-0 text-2xs text-muted-foreground`,children:`Current`})]},e.id))}),o&&(0,M.jsxs)(M.Fragment,{children:[(0,M.jsx)(h,{}),(0,M.jsx)(`p`,{className:`px-2 pt-0.5 pb-1.5 text-muted-foreground text-xs`,children:c?`Journl only edits in ${o.name}, where you are now.`:`Select ${o.name} to let Journl edit here.`})]})]})]})}function A(e){let t=O(e);return!t?.active||t.canEdit?null:(0,M.jsxs)(`p`,{role:`status`,className:`px-1 text-muted-foreground text-xs`,children:[`Journl can’t edit here, because `,t.active.name,` isn’t selected.`]})}var j,M;function N(){return(N=e((()=>{p(),d(),s(),j=a(),c(),D(),M=o()})))()}function P({list:e}){let[t,n]=(0,F.useState)(`all`),r={activeId:B.id,list:e,readFrom:t};return(0,I.jsxs)(`div`,{className:`flex h-90 w-80 flex-col justify-end gap-2`,children:[(0,I.jsxs)(w,{className:`journl-chat-input`,children:[(0,I.jsx)(x,{"aria-label":`Message`,placeholder:`Ask anything...`}),(0,I.jsx)(S,{align:`block-end`,children:(0,I.jsx)(k,{...r,onChange:n})})]}),(0,I.jsx)(A,{...r})]})}var F,I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),C(),F=a(),i(),N(),I=o(),t(),{expect:L,screen:R,within:z}=__STORYBOOK_MODULE_TEST__,B={icon:`House`,id:`personal`,name:`Personal`},V={icon:`BriefcaseBusiness`,id:`work`,name:`Work`},H={icon:`🌿`,id:`garden`,name:`Garden club`},U=r.meta({args:{list:[B,V,H]},component:P,parameters:{docs:{description:{component:`Which workspaces the assistant reads. It only edits in the one on screen, and only while it may read that one.`}}}}),W=U.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`button`,{name:/^Read from/});await L(n).toHaveTextContent(`All workspaces`),await t.click(n);let r=z(await R.findByRole(`menu`)),i=e=>r.getByRole(`menuitemcheckbox`,{name:e});await t.click(i(/^Personal/)),await L(n).toHaveTextContent(`2 workspaces`),await t.click(i(/^Garden club/)),await L(n).toHaveTextContent(`Work`),await L(r.getByText(`Select Personal to let Journl edit here.`)).toBeVisible(),await L(e.getByRole(`status`)).toHaveTextContent(`Journl can’t edit here, because Personal isn’t selected.`)}}),G=U.story({play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`button`,{name:/^Read from/});await t.click(n);let r=z(await R.findByRole(`menu`)),i=r.getByRole(`menuitemcheckbox`,{name:/^Personal/});await t.click(i),await t.click(i),await L(r.getByRole(`menuitemcheckbox`,{name:`All workspaces`})).toBeChecked(),await L(n).toHaveTextContent(`All workspaces`),await L(e.queryByRole(`status`)).toBeNull()}}),K=U.story({args:{list:[B]},play:async({canvas:e})=>{await L(e.queryByRole(`button`)).toBeNull()}}),q=[`WithoutTheCurrentWorkspace`,`AllAgain`,`OneWorkspace`],W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: /^Read from/ });
    await expect(button).toHaveTextContent("All workspaces");
    await userEvent.click(button);
    const menu = within(await screen.findByRole("menu"));
    const choice = (name: RegExp) =>
      menu.getByRole("menuitemcheckbox", { name });

    await userEvent.click(choice(/^Personal/));
    await expect(button).toHaveTextContent("2 workspaces");
    await userEvent.click(choice(/^Garden club/));
    await expect(button).toHaveTextContent("Work");
    await expect(
      menu.getByText("Select Personal to let Journl edit here."),
    ).toBeVisible();
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Journl can’t edit here, because Personal isn’t selected.",
    );
  },
})`,...W.input.parameters?.docs?.source}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: /^Read from/ });
    await userEvent.click(button);
    const menu = within(await screen.findByRole("menu"));
    const current = menu.getByRole("menuitemcheckbox", { name: /^Personal/ });
    await userEvent.click(current);
    await userEvent.click(current);
    await expect(
      menu.getByRole("menuitemcheckbox", { name: "All workspaces" }),
    ).toBeChecked();
    await expect(button).toHaveTextContent("All workspaces");
    await expect(canvas.queryByRole("status")).toBeNull();
  },
})`,...G.input.parameters?.docs?.source},description:{story:`Selecting the last one that was missing is the same as all of them.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { list: [personal] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
  },
})`,...K.input.parameters?.docs?.source},description:{story:`There is no choice with one workspace, so there is no button.`,...K.input.parameters?.docs?.description}}}})))()}J();export{G as AllAgain,K as OneWorkspace,W as WithoutTheCurrentWorkspace,q as __namedExportsOrder};