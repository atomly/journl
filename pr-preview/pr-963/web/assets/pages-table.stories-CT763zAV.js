import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as s,t as c}from"./dist-CMoagn0a.js";import{n as l,t as u}from"./input-DfaksAum.js";import{n as d,t as f}from"./file-text-9Il0YQS8.js";import{n as p,t as m}from"./skeleton-CsTJHhEk.js";import{n as h,t as g}from"./utils-Dmva8Ia4.js";import{a as _,n as v}from"./field-CE8KUe7E.js";function y({className:e,...t}){return(0,T.jsx)(`div`,{"data-slot":`table-container`,className:`relative w-full overflow-x-auto`,children:(0,T.jsx)(`table`,{"data-slot":`table`,className:c(`w-full caption-bottom text-sm`,e),...t})})}function b({className:e,...t}){return(0,T.jsx)(`thead`,{"data-slot":`table-header`,className:c(`[&_tr]:border-b`,e),...t})}function x({className:e,...t}){return(0,T.jsx)(`tbody`,{"data-slot":`table-body`,className:c(`[&_tr:last-child]:border-0`,e),...t})}function S({className:e,...t}){return(0,T.jsx)(`tr`,{"data-slot":`table-row`,className:c(`border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted`,e),...t})}function C({className:e,...t}){return(0,T.jsx)(`th`,{"data-slot":`table-head`,className:c(`h-10 whitespace-nowrap px-2 text-left align-middle font-medium text-foreground [&:has([role=checkbox])]:pr-0`,e),...t})}function w({className:e,...t}){return(0,T.jsx)(`td`,{"data-slot":`table-cell`,className:c(`whitespace-nowrap p-2 align-middle [&:has([role=checkbox])]:pr-0`,e),...t})}var T;function E(){return(E=e((()=>{s(),T=o()})))()}function D({name:e,failed:t,onCancel:n,onRename:r}){let[i]=(0,O.useState)(e),a=(0,O.useRef)(void 0);return(0,k.jsxs)(`div`,{className:`flex min-w-0 flex-1 items-center gap-2`,children:[(0,k.jsx)(u,{autoFocus:!t,maxLength:500,defaultValue:i,"aria-label":`Page title`,onBlur:({target:{value:e}})=>{let o=a.current;a.current=void 0,o===`Escape`?n():e!==i||t&&o===`Enter`?r(e,i):t||n()},onFocus:e=>e.currentTarget.select(),onKeyDown:e=>{(e.key===`Enter`||e.key===`Escape`)&&(e.preventDefault(),a.current=e.key,e.currentTarget.blur())},onPointerDown:e=>e.stopPropagation(),placeholder:`New page`,className:`h-8 w-full`}),t&&(0,k.jsx)(v,{className:`text-xs`,children:`Title not saved. Your draft is kept.`})]})}var O,k;function A(){return(A=e((()=>{_(),l(),O=a(),k=o()})))()}function j({className:e,...t}){return(0,N.jsx)(S,{className:g(`group/pages-row h-12 focus-within:bg-(--row-hover) hover:bg-(--row-hover) data-[active=true]:bg-(--selected)`,e),...t})}function M({label:e,columns:[t,n],pending:r,message:i,children:a}){return(0,N.jsx)(`div`,{className:`mt-3.5 overflow-hidden rounded-xs border`,children:(0,N.jsxs)(y,{"aria-label":e,className:`table-fixed text-2sm`,children:[(0,N.jsx)(b,{children:(0,N.jsxs)(S,{className:`hover:bg-transparent [&>th]:h-9 [&>th]:text-muted-foreground [&>th]:text-xs`,children:[(0,N.jsx)(C,{className:`w-3/5 pl-3`,children:t}),(0,N.jsx)(C,{children:n}),(0,N.jsx)(C,{className:`w-12`,children:(0,N.jsx)(`span`,{className:`sr-only`,children:`Actions`})})]})}),(0,N.jsxs)(x,{className:`[&_td:first-child]:pl-3`,children:[r&&P.map(e=>(0,N.jsxs)(S,{"aria-hidden":!0,className:`h-12`,children:[(0,N.jsx)(w,{children:(0,N.jsx)(m,{className:`h-5 w-48 max-w-full`})}),(0,N.jsx)(w,{colSpan:2,children:(0,N.jsx)(m,{className:`h-5 w-20`})})]},e)),a,i&&(0,N.jsx)(S,{className:`h-12 hover:bg-transparent`,children:(0,N.jsx)(w,{colSpan:3,className:`journl-pages-meta`,children:(0,N.jsx)(`span`,{role:`status`,children:i})})})]})]})})}var N,P;function F(){return(F=e((()=>{p(),E(),h(),N=o(),P=[`one`,`two`,`three`,`four`]})))()}var I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),E(),d(),i(),A(),F(),I=o(),t(),{expect:L,fn:R}=__STORYBOOK_MODULE_TEST__,z=[{folder:`Trips`,name:`Packing list`},{folder:``,name:`A page with a long name that does not fit in its column`},{folder:`Recipes`,name:`Pancakes`}],B=r.meta({args:{children:z.map(({folder:e,name:t})=>(0,I.jsxs)(j,{children:[(0,I.jsx)(w,{className:`journl-pages-name`,children:(0,I.jsxs)(`a`,{href:`#${t}`,children:[(0,I.jsx)(f,{"aria-hidden":!0}),(0,I.jsx)(`strong`,{className:`truncate`,children:t})]})}),(0,I.jsx)(w,{colSpan:2,children:e})]},t)),columns:[`Name`,`Folder`],label:`Pages`,pending:!1},component:M}),V=B.story({play:async({canvas:e})=>{await L(e.getByRole(`table`,{name:`Pages`})).toBeVisible(),await L(e.getAllByRole(`link`)).toHaveLength(z.length)}}),H=B.story({args:{children:null,pending:!0}}),U=B.story({args:{children:null,message:`No pages yet. Create your first page.`},play:async({canvas:e})=>{await L(e.getByRole(`status`)).toHaveTextContent(`No pages yet.`)}}),W={onCancel:R(),onRename:R()},G=B.story({args:{children:(0,I.jsxs)(j,{children:[(0,I.jsx)(w,{className:`journl-pages-name`,children:(0,I.jsx)(D,{failed:!1,name:`Packing list`,...W})}),(0,I.jsx)(w,{colSpan:2,children:`Trips`})]})},play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`textbox`,{name:`Page title`});await L(n).toHaveFocus(),await t.type(n,` for Lisbon{Escape}`),await L(n).not.toHaveFocus(),await L(W.onCancel).toHaveBeenCalledOnce(),await L(W.onRename).not.toHaveBeenCalled()}}),K=B.story({args:{children:(0,I.jsxs)(j,{children:[(0,I.jsx)(w,{className:`journl-pages-name`,children:(0,I.jsx)(D,{failed:!0,name:`Packing list for Lisbon`,...W})}),(0,I.jsx)(w,{colSpan:2,children:`Trips`})]})},play:async({canvas:e,userEvent:t})=>{await L(e.getByRole(`alert`)).toHaveTextContent(`Title not saved.`);let n=e.getByRole(`textbox`,{name:`Page title`});await L(n).toHaveValue(`Packing list for Lisbon`),await L(n).not.toHaveFocus(),await t.type(n,`{Enter}`),await L(W.onRename).toHaveBeenLastCalledWith(`Packing list for Lisbon`,`Packing list for Lisbon`),await t.type(n,`{Escape}`),await L(W.onCancel).toHaveBeenCalledOnce()}}),q=[`Rows`,`Loading`,`Message`,`RenameCanceled`,`RenameNotSaved`],V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("table", { name: "Pages" })).toBeVisible();
    await expect(canvas.getAllByRole("link")).toHaveLength(pages.length);
  },
})`,...V.input.parameters?.docs?.source}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({ args: { children: null, pending: true } })`,...H.input.parameters?.docs?.source},description:{story:`The rows keep their height while they load, so nothing jumps.`,...H.input.parameters?.docs?.description}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { children: null, message: "No pages yet. Create your first page." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("No pages yet.");
  },
})`,...U.input.parameters?.docs?.source},description:{story:`Also says that a search found nothing, or that the list didn't load.`,...U.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    children: (
      <PagesTableRow>
        <TableCell className="journl-pages-name">
          <PageNameInput failed={false} name="Packing list" {...rename} />
        </TableCell>
        <TableCell colSpan={2}>Trips</TableCell>
      </PagesTableRow>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    const name = canvas.getByRole("textbox", { name: "Page title" });
    await expect(name).toHaveFocus();
    await userEvent.type(name, " for Lisbon{Escape}");
    await expect(name).not.toHaveFocus();
    await expect(rename.onCancel).toHaveBeenCalledOnce();
    await expect(rename.onRename).not.toHaveBeenCalled();
  },
})`,...G.input.parameters?.docs?.source},description:{story:`Escape gives up the new name, and leaving the field doesn't save it.`,...G.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    children: (
      <PagesTableRow>
        <TableCell className="journl-pages-name">
          <PageNameInput failed name="Packing list for Lisbon" {...rename} />
        </TableCell>
        <TableCell colSpan={2}>Trips</TableCell>
      </PagesTableRow>
    ),
  },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "Title not saved.",
    );
    const name = canvas.getByRole("textbox", { name: "Page title" });
    await expect(name).toHaveValue("Packing list for Lisbon");
    await expect(name).not.toHaveFocus();
    await userEvent.type(name, "{Enter}");
    await expect(rename.onRename).toHaveBeenLastCalledWith(
      "Packing list for Lisbon",
      "Packing list for Lisbon",
    );
    await userEvent.type(name, "{Escape}");
    await expect(rename.onCancel).toHaveBeenCalledOnce();
  },
})`,...K.input.parameters?.docs?.source},description:{story:`The name that someone gave stays, to try again or to give up.`,...K.input.parameters?.docs?.description}}}})))()}J();export{H as Loading,U as Message,G as RenameCanceled,K as RenameNotSaved,V as Rows,q as __namedExportsOrder};