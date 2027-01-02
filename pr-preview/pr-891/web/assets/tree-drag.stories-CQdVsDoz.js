import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-BaNIz2fb.js";import{n as i,t as a}from"./preview-qeO1hJg_.js";import{t as o}from"./react-BGJ90fIb.js";import{t as s}from"./react-dom-DkMnPoh_.js";import{s as c}from"./chunk-242VQQM5-CCLELUHC.js";import{a as l,i as u,r as d}from"./button-Brnhof9d.js";import{n as f,t as p}from"./utils-Dmva8Ia4.js";import{a as ee}from"./tooltip-CITSlViA.js";import{n as te,t as m}from"./file-text-9Il0YQS8.js";import{a as h,c as g,i as ne,n as re,o as ie,r as ae,s as _,t as v}from"./tree-drag-DR2vyOW3.js";import{t as y}from"./use-shell-viewport-BkWkSkQ6.js";import{n as b}from"./skeleton-BdWsuktJ.js";import{n as x}from"./separator-4U04Qbq1.js";import{n as oe}from"./input-CYyNNAnG.js";function S(){return(S=t((()=>{d(),c()})))()}function C(){return(C=t((()=>{c()})))()}function w({className:e,...t}){return(0,E.jsx)(`ul`,{"data-slot":`sidebar-menu-sub`,"data-sidebar":`menu-sub`,className:p(`mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-sidebar-border border-l px-2.5 py-0.5`,`group-data-[collapsible=icon]:hidden`,e),...t})}var T,E;function D(){return(D=t((()=>{d(),oe(),x(),S(),b(),C(),ee(),f(),l(),T=e(o(),1),s(),y(),E=c(),T.createContext(null),u(`peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden ring-sidebar-ring transition-[width,height,padding] hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 active:bg-muted/60 active:text-foreground disabled:pointer-events-none disabled:opacity-50 group-has-data-[sidebar=menu-action]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:hover:bg-sidebar-accent data-[active=true]:hover:text-sidebar-accent-foreground data-[active=true]:focus-visible:bg-sidebar-accent data-[active=true]:focus-visible:text-sidebar-accent-foreground data-[popup-open]:hover:bg-muted/60 data-[popup-open]:hover:text-foreground group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:p-0 [&>span:last-child]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0`,{defaultVariants:{size:`default`,variant:`default`},variants:{size:{default:`h-8 text-sm`,lg:`h-12 text-sm group-data-[collapsible=icon]:p-0!`,sm:`h-7 text-xs`},variant:{default:`hover:bg-muted/60 hover:text-foreground`,outline:`bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-muted/60 hover:text-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-border))]`}}})})))()}function O({folder:e,kind:t,name:n,open:r}){let{handleProps:i,isDragging:a,itemProps:o,rowProps:s}=h({edgeId:n,item:{kind:t,nodeId:n},label:n,open:r,parentNodeId:e??null});return(0,P.jsx)(`li`,{...o,className:p(a&&`opacity-40`),children:(0,P.jsx)(`div`,{...s,children:(0,P.jsxs)(`div`,{...i,className:`flex h-8 items-center gap-2 px-2 text-sm`,style:{paddingLeft:e?20:8},children:[t===`folder`?(0,P.jsx)(re,{nodeId:n,open:r}):(0,P.jsx)(m,{className:`size-3`}),n]})})})}function k(){let[e,t]=(0,N.useState)({Recipes:!0}),n=(0,N.useCallback)((e,n)=>t(t=>({...t,[e]:n})),[]),{line:r,openFolders:i,ref:a}=ie({indent:B,openFolders:e,parentNodeId:null,setFolderOpen:n});return(0,P.jsxs)(w,{ref:a,"aria-label":`Pages`,className:`relative mx-0 gap-0 border-none px-0`,children:[V.filter(({folder:e})=>!e||i[e]).map(e=>(0,P.jsx)(O,{...e,open:!!i[e.name]},e.name)),(0,P.jsx)(_,{as:`li`,at:r})]})}function A(e,t){let n=document.querySelector(`[data-tree-row="${e}"]`);if(!n)throw Error(`Missing the row of ${e}`);let{height:r,left:i,top:a}=n.getBoundingClientRect();return{clientX:i+60,clientY:a+r*t}}async function j(e){await new Promise(requestAnimationFrame),await I.mouseDown(R.getByText(e),{button:0,...A(e,.5)})}async function M(e,t,n){await j(e),await I.mouseMove(document,A(e,.9)),await z(()=>F(W()).toHaveTextContent(e)),await I.mouseMove(document,A(t,n))}var N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=t((()=>{r(),f(),te(),N=o(),D(),a(),ne(),g(),P=c(),n(),{expect:F,fireEvent:I,fn:L,screen:R,waitFor:z}=__STORYBOOK_MODULE_TEST__,B=12,V=[{kind:`folder`,name:`Recipes`},{folder:`Recipes`,kind:`page`,name:`Pancakes`},{folder:`Recipes`,kind:`page`,name:`Bread`},{kind:`folder`,name:`Archive`},{kind:`page`,name:`Reading list`},{kind:`page`,name:`Garden`}],H=i.meta({args:{children:(0,P.jsx)(k,{}),onDrop:L()},component:v,decorators:[e=>(0,P.jsx)(`div`,{className:`w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,P.jsx)(e,{})})],parameters:{a11y:{config:{rules:[{id:`color-contrast`,selector:`*:not([data-tree-item="Garden"] *)`}]}}}}),U=()=>document.querySelector(`[data-slot="tree-drop-line"]`),W=()=>document.querySelector(`[data-slot="tree-drag-label"]`),G=e=>e?.getBoundingClientRect().top??NaN,K=H.story({play:async()=>{let e=A(`Garden`,0).clientY;await M(`Garden`,`Pancakes`,.9),await z(()=>F(Math.abs(G(U())-A(`Pancakes`,1).clientY)).toBeLessThan(2)),await F(A(`Garden`,0).clientY).toBe(e)}}),q=H.story({play:async()=>{await j(`Garden`),await I.mouseMove(document,A(`Pancakes`,.9)),await z(()=>F(Math.abs(G(U())-A(`Pancakes`,1).clientY)).toBeLessThan(2))}}),J=H.story({play:async({args:e})=>{await M(`Garden`,`Archive`,.5),await z(()=>F(document.querySelector(`[data-landing]`)).not.toBeNull()),await F(U()).not.toBeNull(),await F(e.onDrop).not.toHaveBeenCalled()}}),Y=H.story({play:async({args:e})=>{await M(`Garden`,`Garden`,.6),await F(U()).toBeNull(),await I.mouseMove(document,A(`Recipes`,.1)),await I.mouseUp(document,A(`Recipes`,.1)),await z(()=>F(e.onDrop).toHaveBeenCalledOnce()),await F(U()).toBeNull(),await F(W()).toBeNull()}}),X={describe:()=>`Place in the box.`,onDrop:L(),onOver:L()},Z=H.story({args:{children:(0,P.jsxs)(P.Fragment,{children:[(0,P.jsx)(k,{}),(0,P.jsx)(`p`,{...ae(`box`),className:`mt-2 rounded-md border p-2 text-sm`,children:`Box`})]}),spots:X},play:async({args:e})=>{await M(`Garden`,`Pancakes`,.9),await z(()=>F(U()).not.toBeNull());let{left:t,top:n}=R.getByText(`Box`).getBoundingClientRect(),r={clientX:t+8,clientY:n+8};await I.mouseMove(document,r),await z(()=>F(X.onOver).toHaveBeenLastCalledWith(`box`)),await z(()=>F(U()).toBeNull()),await I.mouseUp(document,r),await z(()=>F(X.onDrop).toHaveBeenCalledWith(F.objectContaining({label:`Garden`}),`box`)),await F(e.onDrop).not.toHaveBeenCalled()}}),Q=[`BetweenPages`,`InOneMove`,`IntoAFolder`,`Drop`,`OntoASpot`],K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    const before = on("Garden", 0).clientY;
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
    await expect(on("Garden", 0).clientY).toBe(before);
  },
})`,...K.input.parameters?.docs?.source},description:{story:`One line shows where the page lands. The rows stay where they are.`,...K.input.parameters?.docs?.description}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await press("Garden");
    await fireEvent.mouseMove(document, on("Pancakes", 0.9));
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
  },
})`,...q.input.parameters?.docs?.source},description:{story:`A fast pointer can be there with the move that starts the drag.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Archive", 0.5);
    await waitFor(() =>
      expect(document.querySelector("[data-landing]")).not.toBeNull(),
    );
    await expect(line()).not.toBeNull();
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
})`,...J.input.parameters?.docs?.source},description:{story:`The line starts further in, and the folder's icon takes its color.`,...J.input.parameters?.docs?.description}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Garden", 0.6);
    await expect(line()).toBeNull();
    await fireEvent.mouseMove(document, on("Recipes", 0.1));
    await fireEvent.mouseUp(document, on("Recipes", 0.1));
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
    await expect(line()).toBeNull();
    await expect(label()).toBeNull();
  },
})`,...Y.input.parameters?.docs?.source},description:{story:`Letting go moves it. A place that changes nothing has no line.`,...Y.input.parameters?.docs?.description}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    children: (
      <>
        <Rows />
        <p {...dropSpot("box")} className="mt-2 rounded-md border p-2 text-sm">
          Box
        </p>
      </>
    ),
    spots,
  },
  play: async ({ args }) => {
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() => expect(line()).not.toBeNull());
    const { left, top } = screen.getByText("Box").getBoundingClientRect();
    const box = { clientX: left + 8, clientY: top + 8 };
    await fireEvent.mouseMove(document, box);
    await waitFor(() => expect(spots.onOver).toHaveBeenLastCalledWith("box"));
    await waitFor(() => expect(line()).toBeNull());
    await fireEvent.mouseUp(document, box);
    await waitFor(() =>
      expect(spots.onDrop).toHaveBeenCalledWith(
        expect.objectContaining({ label: "Garden" }),
        "box",
      ),
    );
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
})`,...Z.input.parameters?.docs?.source},description:{story:`A place outside of the tree that things can be dropped on, without a line.`,...Z.input.parameters?.docs?.description}}}})))()}$();export{K as BetweenPages,Y as Drop,q as InOneMove,J as IntoAFolder,Z as OntoASpot,Q as __namedExportsOrder};