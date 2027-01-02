import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as s,t as c}from"./file-text-9Il0YQS8.js";import{a as l,c as u,i as d,n as f,o as p,r as m,s as h,t as g}from"./tree-drag-D_l87B5R.js";import{i as _,n as v}from"./sidebar-Bf_Xmp2x.js";import{n as y,t as b}from"./utils-Dmva8Ia4.js";function x({folder:e,kind:t,name:n,open:r}){let{handleProps:i,isDragging:a,itemProps:o,rowProps:s}=l({edgeId:n,item:{kind:t,nodeId:n},label:n,open:r,parentNodeId:e??null});return(0,D.jsx)(`li`,{...o,className:b(a&&`opacity-40`),children:(0,D.jsx)(`div`,{...s,children:(0,D.jsxs)(`div`,{...i,className:`flex h-8 items-center gap-2 px-2 text-sm`,style:{paddingLeft:e?20:8},children:[t===`folder`?(0,D.jsx)(f,{nodeId:n,open:r}):(0,D.jsx)(c,{className:`size-3`}),n]})})})}function S(){let[e,t]=(0,E.useState)({Recipes:!0}),n=(0,E.useCallback)((e,n)=>t(t=>({...t,[e]:n})),[]),{line:r,openFolders:i,ref:a}=p({indent:N,openFolders:e,parentNodeId:null,setFolderOpen:n});return(0,D.jsxs)(v,{ref:a,"aria-label":`Pages`,className:`relative mx-0 gap-0 border-none px-0`,children:[P.filter(({folder:e})=>!e||i[e]).map(e=>(0,D.jsx)(x,{...e,open:!!i[e.name]},e.name)),(0,D.jsx)(h,{as:`li`,at:r})]})}function C(e,t){let n=document.querySelector(`[data-tree-row="${e}"]`);if(!n)throw Error(`Missing the row of ${e}`);let{height:r,left:i,top:a}=n.getBoundingClientRect();return{clientX:i+60,clientY:a+r*t}}async function w(e){await new Promise(requestAnimationFrame),await k.mouseDown(j.getByText(e),{button:0,...C(e,.5)})}async function T(e,t,n){await w(e),await k.mouseMove(document,C(e,.9)),await M(()=>O(L()).toHaveTextContent(e)),await k.mouseMove(document,C(t,n))}var E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),_(),y(),s(),E=a(),i(),d(),u(),D=o(),t(),{expect:O,fireEvent:k,fn:A,screen:j,waitFor:M}=__STORYBOOK_MODULE_TEST__,N=12,P=[{kind:`folder`,name:`Recipes`},{folder:`Recipes`,kind:`page`,name:`Pancakes`},{folder:`Recipes`,kind:`page`,name:`Bread`},{kind:`folder`,name:`Archive`},{kind:`page`,name:`Reading list`},{kind:`page`,name:`Garden`}],F=r.meta({args:{children:(0,D.jsx)(S,{}),onDrop:A()},component:g,decorators:[e=>(0,D.jsx)(`div`,{className:`w-60 rounded-2xl bg-sidebar p-3 text-sidebar-foreground`,children:(0,D.jsx)(e,{})})],parameters:{a11y:{config:{rules:[{id:`color-contrast`,selector:`*:not([data-tree-item="Garden"] *)`}]}}}}),I=()=>document.querySelector(`[data-slot="tree-drop-line"]`),L=()=>document.querySelector(`[data-slot="tree-drag-label"]`),R=e=>e?.getBoundingClientRect().left??NaN,z=e=>e?.getBoundingClientRect().top??NaN,B=F.story({play:async()=>{let e=C(`Garden`,0).clientY;await T(`Garden`,`Pancakes`,.9),await M(()=>O(Math.abs(z(I())-C(`Pancakes`,1).clientY)).toBeLessThan(2)),await O(C(`Garden`,0).clientY).toBe(e)}}),V=F.story({play:async()=>{await w(`Garden`),await k.mouseMove(document,C(`Pancakes`,.9)),await M(()=>O(Math.abs(z(I())-C(`Pancakes`,1).clientY)).toBeLessThan(2))}}),H=F.story({play:async({args:e})=>{await T(`Garden`,`Archive`,.1),await M(()=>O(I()).not.toBeNull());let t=R(I());await k.mouseMove(document,C(`Archive`,.5)),await M(()=>O(document.querySelector(`[data-landing]`)).not.toBeNull()),await O(R(I())-t).toBeCloseTo(N,0),await O(e.onDrop).not.toHaveBeenCalled()}}),U=F.story({play:async({args:e})=>{await T(`Garden`,`Garden`,.6),await O(I()).toBeNull(),await k.mouseMove(document,C(`Recipes`,.1)),await k.mouseUp(document,C(`Recipes`,.1)),await M(()=>O(e.onDrop).toHaveBeenCalledOnce()),await O(I()).toBeNull(),await O(L()).toBeNull()}}),W=F.story({play:async({args:e,userEvent:t})=>{await T(`Garden`,`Pancakes`,.9),await M(()=>O(I()).not.toBeNull()),await t.keyboard(`{Escape}`),await M(()=>O(I()).toBeNull()),await O(L()).toBeNull(),await k.mouseUp(document,C(`Pancakes`,.9)),await O(e.onDrop).not.toHaveBeenCalled()}}),G={describe:()=>`Place in the box.`,onDrop:A(),onOver:A()},K=F.story({args:{children:(0,D.jsxs)(D.Fragment,{children:[(0,D.jsx)(S,{}),(0,D.jsx)(`p`,{...m(`box`),className:`mt-2 rounded-md border p-2 text-sm`,children:`Box`})]}),spots:G},play:async({args:e})=>{await T(`Garden`,`Pancakes`,.9),await M(()=>O(I()).not.toBeNull());let{left:t,top:n}=j.getByText(`Box`).getBoundingClientRect(),r={clientX:t+8,clientY:n+8};await k.mouseMove(document,r),await M(()=>O(G.onOver).toHaveBeenLastCalledWith(`box`)),await M(()=>O(I()).toBeNull()),await k.mouseUp(document,r),await M(()=>O(G.onDrop).toHaveBeenCalledWith(O.objectContaining({label:`Garden`}),`box`)),await O(e.onDrop).not.toHaveBeenCalled()}}),q=[`BetweenPages`,`InOneMove`,`IntoAFolder`,`Drop`,`Cancelled`,`OntoASpot`],B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    const before = on("Garden", 0).clientY;
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
    await expect(on("Garden", 0).clientY).toBe(before);
  },
})`,...B.input.parameters?.docs?.source},description:{story:`One line shows where the page lands. The rows stay where they are.`,...B.input.parameters?.docs?.description}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await press("Garden");
    await fireEvent.mouseMove(document, on("Pancakes", 0.9));
    await waitFor(() =>
      expect(Math.abs(top(line()) - on("Pancakes", 1).clientY)).toBeLessThan(2),
    );
  },
})`,...V.input.parameters?.docs?.source},description:{story:`A fast pointer can be there with the move that starts the drag.`,...V.input.parameters?.docs?.description}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Archive", 0.1);
    await waitFor(() => expect(line()).not.toBeNull());
    const outside = left(line());
    await fireEvent.mouseMove(document, on("Archive", 0.5));
    await waitFor(() =>
      expect(document.querySelector("[data-landing]")).not.toBeNull(),
    );
    await expect(left(line()) - outside).toBeCloseTo(INDENT_PX, 0);
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
})`,...H.input.parameters?.docs?.source},description:{story:`The line starts further in, and the folder's icon takes its color.`,...H.input.parameters?.docs?.description}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await hold("Garden", "Garden", 0.6);
    await expect(line()).toBeNull();
    await fireEvent.mouseMove(document, on("Recipes", 0.1));
    await fireEvent.mouseUp(document, on("Recipes", 0.1));
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
    await expect(line()).toBeNull();
    await expect(label()).toBeNull();
  },
})`,...U.input.parameters?.docs?.source},description:{story:`Letting go moves it. A place that changes nothing has no line.`,...U.input.parameters?.docs?.description}}},W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, userEvent }) => {
    await hold("Garden", "Pancakes", 0.9);
    await waitFor(() => expect(line()).not.toBeNull());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(line()).toBeNull());
    await expect(label()).toBeNull();
    await fireEvent.mouseUp(document, on("Pancakes", 0.9));
    await expect(args.onDrop).not.toHaveBeenCalled();
  },
})`,...W.input.parameters?.docs?.source},description:{story:`Escape puts the page back.`,...W.input.parameters?.docs?.description}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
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
})`,...K.input.parameters?.docs?.source},description:{story:`A place outside of the tree that things can be dropped on, without a line.`,...K.input.parameters?.docs?.description}}}})))()}J();export{B as BetweenPages,W as Cancelled,U as Drop,V as InOneMove,H as IntoAFolder,K as OntoASpot,q as __namedExportsOrder};