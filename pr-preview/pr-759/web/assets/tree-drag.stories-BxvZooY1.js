import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-BaNIz2fb.js";import{n as i,t as a}from"./preview-CfH9FyMe.js";import{t as o}from"./react-BGJ90fIb.js";import{t as s}from"./react-dom-DkMnPoh_.js";import{s as c}from"./chunk-242VQQM5-CCLELUHC.js";import{a as l,i as u,r as d}from"./button-BwGUOyGq.js";import{n as f,t as p}from"./utils-Dmva8Ia4.js";import{n as ee,t as te}from"./file-text-ju57DI-E.js";import{D as m,a as h,c as g,i as _,n as v,o as y,r as b,s as x,t as ne}from"./tree-drag-BqIz4mBv.js";import{t as re}from"./use-shell-viewport-Difig2ft.js";import{n as ie}from"./skeleton-BdWsuktJ.js";import{n as S}from"./input-CSX4ojWZ.js";import{t as C}from"./separator-CyYw83It.js";function w(){return(w=t((()=>{d(),c()})))()}function T(){return(T=t((()=>{c()})))()}function E({className:e,...t}){return(0,O.jsx)(`ul`,{"data-slot":`sidebar-menu-sub`,"data-sidebar":`menu-sub`,className:p(`mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-sidebar-border border-l px-2.5 py-0.5`,`group-data-[collapsible=icon]:hidden`,e),...t})}var D,O;function k(){return(k=t((()=>{d(),S(),C(),w(),ie(),T(),m(),f(),l(),D=e(o(),1),s(),re(),O=c(),D.createContext(null),u(`peer/menu-button flex w-full items-center gap-2 overflow-hidden rounded-md p-2 text-left text-sm outline-hidden ring-sidebar-ring transition-[width,height,padding] hover:bg-muted/60 hover:text-foreground focus-visible:ring-2 active:bg-muted/60 active:text-foreground disabled:pointer-events-none disabled:opacity-50 group-has-data-[sidebar=menu-action]/menu-item:pr-8 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[active=true]:bg-sidebar-accent data-[active=true]:font-semibold data-[active=true]:text-sidebar-accent-foreground data-[active=true]:hover:bg-sidebar-accent data-[active=true]:hover:text-sidebar-accent-foreground data-[active=true]:focus-visible:bg-sidebar-accent data-[active=true]:focus-visible:text-sidebar-accent-foreground data-[popup-open]:hover:bg-muted/60 data-[popup-open]:hover:text-foreground group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:p-0 [&>span:last-child]:truncate [&>svg]:size-3.5 [&>svg]:shrink-0`,{defaultVariants:{size:`default`,variant:`default`},variants:{size:{default:`h-8 text-sm`,lg:`h-12 text-sm group-data-[collapsible=icon]:p-0!`,sm:`h-7 text-xs`},variant:{default:`hover:bg-muted/60 hover:text-foreground`,outline:`bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-muted/60 hover:text-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-border))]`}}})})))()}function A({folder:e,kind:t,name:n,open:r}){let{handleProps:i,isDragging:a,itemProps:o,rowProps:s}=h({edgeId:n,item:{kind:t,nodeId:n},label:n,open:r,parentNodeId:e??null});return(0,F.jsx)(`li`,{...o,className:p(a&&`opacity-40`),children:(0,F.jsx)(`div`,{...s,children:(0,F.jsxs)(`div`,{...i,className:`flex h-8 items-center gap-2 px-2 text-sm`,style:{paddingLeft:e?20:8},children:[t===`folder`?(0,F.jsx)(v,{nodeId:n,open:r}):(0,F.jsx)(te,{className:`size-3`}),n]})})})}function j(){let[e,t]=(0,P.useState)({Recipes:!0}),n=(0,P.useCallback)((e,n)=>t(t=>({...t,[e]:n})),[]),{line:r,openFolders:i,ref:a}=y({indent:V,openFolders:e,parentNodeId:null,setFolderOpen:n});return(0,F.jsxs)(E,{ref:a,"aria-label":`Pages`,className:`relative mx-0 gap-0 border-none px-0`,children:[H.filter(({folder:e})=>!e||i[e]).map(e=>(0,F.jsx)(A,{...e,open:!!i[e.name]},e.name)),(0,F.jsx)(x,{as:`li`,at:r})]})}function M(e,t){let n=document.querySelector(`[data-tree-row="${e}"]`);if(!n)throw Error(`Missing the row of ${e}`);let{height:r,left:i,top:a}=n.getBoundingClientRect();return{clientX:i+60,clientY:a+r*t}}async function N(e,t,n){await L.mouseDown(z.getByText(e),{button:0,...M(e,.5)}),await L.mouseMove(document,M(e,.9)),await B(()=>I(G()).toHaveTextContent(e)),await L.mouseMove(document,M(t,n))}var P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q;function $(){return($=t((()=>{r(),f(),ee(),P=o(),k(),a(),_(),g(),F=c(),n(),{expect:I,fireEvent:L,fn:R,screen:z,waitFor:B}=__STORYBOOK_MODULE_TEST__,V=12,H=[{kind:`folder`,name:`Recipes`},{folder:`Recipes`,kind:`page`,name:`Pancakes`},{folder:`Recipes`,kind:`page`,name:`Bread`},{kind:`folder`,name:`Archive`},{kind:`page`,name:`Reading list`},{kind:`page`,name:`Garden`}],U=i.meta({args:{children:(0,F.jsx)(j,{}),onDrop:R()},component:ne,decorators:[e=>(0,F.jsx)(`div`,{className:`w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,F.jsx)(e,{})})],parameters:{a11y:{config:{rules:[{id:`color-contrast`,selector:`*:not([data-tree-item="Garden"] *)`}]}}}}),W=()=>document.querySelector(`[data-slot="tree-drop-line"]`),G=()=>document.querySelector(`[data-slot="tree-drag-label"]`),K=e=>e?.getBoundingClientRect().top??NaN,q=U.story({play:async()=>{let e=M(`Garden`,0).clientY;await N(`Garden`,`Pancakes`,.9),await B(()=>I(Math.abs(K(W())-M(`Pancakes`,1).clientY)).toBeLessThan(2)),await I(M(`Garden`,0).clientY).toBe(e)}}),J=U.story({play:async({args:e})=>{await N(`Garden`,`Archive`,.5),await B(()=>I(document.querySelector(`[data-landing]`)).not.toBeNull()),await I(W()).not.toBeNull(),await I(e.onDrop).not.toHaveBeenCalled()}}),Y=U.story({play:async({args:e})=>{await N(`Garden`,`Garden`,.6),await I(W()).toBeNull(),await L.mouseMove(document,M(`Recipes`,.1)),await L.mouseUp(document,M(`Recipes`,.1)),await B(()=>I(e.onDrop).toHaveBeenCalledOnce()),await I(W()).toBeNull(),await I(G()).toBeNull()}}),X={describe:()=>`Place in the box.`,onDrop:R(),onOver:R()},Z=U.story({args:{children:(0,F.jsxs)(F.Fragment,{children:[(0,F.jsx)(j,{}),(0,F.jsx)(`p`,{...b(`box`),className:`mt-2 rounded-md border p-2 text-sm`,children:`Box`})]}),spots:X},play:async({args:e})=>{await N(`Garden`,`Pancakes`,.9),await B(()=>I(W()).not.toBeNull());let{left:t,top:n}=z.getByText(`Box`).getBoundingClientRect(),r={clientX:t+8,clientY:n+8};await L.mouseMove(document,r),await B(()=>I(X.onOver).toHaveBeenLastCalledWith(`box`)),await B(()=>I(W()).toBeNull()),await L.mouseUp(document,r),await B(()=>I(X.onDrop).toHaveBeenCalledWith(I.objectContaining({label:`Garden`}),`box`)),await I(e.onDrop).not.toHaveBeenCalled()}}),Q=[`BetweenPages`,`IntoAFolder`,`Drop`,`OntoASpot`],q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    const before = on("Garden", 0).clientY;
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
    await expect(on("Garden", 0).clientY).toBe(before);
  },
})`,...q.input.parameters?.docs?.source},description:{story:`One line shows where the page lands. The rows stay where they are.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...Z.input.parameters?.docs?.source},description:{story:`A place outside of the tree that things can be dropped on, without a line.`,...Z.input.parameters?.docs?.description}}}})))()}$();export{q as BetweenPages,Y as Drop,J as IntoAFolder,Z as OntoASpot,Q as __namedExportsOrder};