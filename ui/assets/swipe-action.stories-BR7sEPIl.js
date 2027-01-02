import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-cVXcgnHS.js";import{n as i,t as a}from"./preview-CMZX60go.js";import{t as o}from"./react-BGJ90fIb.js";import{s}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as c,t as l}from"./button-B0obWBHS.js";import{n as u,t as d}from"./dist-BsOty10S.js";function f({className:e,disabled:t=!1,fullSwipeThreshold:n=.4,onFullSwipe:r,style:i,...a}){let[o,s]=g.useState(0),[c,l]=g.useState(!1),[u,f]=g.useState(!1),m=g.useRef(null),h=g.useRef(!1);t&&o>0&&s(0);function b(e){m.current=null,l(!1),f(!1),s(e)}function x(e){let r=m.current;if(r?.pointerId!==e.pointerId)return;if(t){b(0);return}let i=e.currentTarget.clientWidth,a=r.from+r.x-e.clientX,o=Math.min(i,Math.max(0,a));return{aside:o,full:o>=i*n,start:r}}return(0,_.jsx)(`div`,{...a,"data-slot":`swipe-action`,"data-base-ui-swipe-ignore":`x`,"data-full-swipe":u||void 0,"data-state":o>0?`open`:`closed`,"data-swiping":c||void 0,className:d(`relative overflow-hidden`,e),style:{"--swipe-offset":`${o}px`,...i},onPointerDown:e=>{h.current=!1,e.isPrimary&&e.button===0&&(p(e.target)||(m.current={from:o,pointerId:e.pointerId,swiping:!1,x:e.clientX,y:e.clientY}))},onPointerMove:e=>{let t=x(e);if(!t)return;let{aside:n,full:r,start:i}=t;if(!i.swiping){let t=Math.abs(e.clientX-i.x),n=Math.abs(e.clientY-i.y);if(Math.max(t,n)<y)return;if(n>=t){m.current=null;return}i.swiping=!0,l(!0),e.pointerType===`mouse`&&e.currentTarget.setPointerCapture(e.pointerId)}s(n),f(r)},onPointerUp:e=>{let t=x(e);if(!t)return;let{aside:n,full:i,start:a}=t;if(h.current=a.swiping||a.from>0,!a.swiping)return b(0);b(!i&&n>v/2?v:0),i&&r()},onPointerCancel:e=>{let t=m.current;t?.pointerId===e.pointerId&&b(t.from)},onClickCapture:e=>{if(p(e.target))return;let t=h.current&&e.detail>0;h.current=!1,(t||o!==0)&&(e.preventDefault(),e.stopPropagation(),t||s(0))}})}function p(e){return e instanceof Element&&e.closest(`[data-slot=swipe-action-reveal]`)!==null}function m({className:e,...t}){return(0,_.jsx)(`div`,{"data-slot":`swipe-action-reveal`,className:d(`in-data-[state=closed]:invisible absolute inset-y-0 right-0 flex w-[max(5rem,var(--swipe-offset))] items-center justify-end overflow-hidden`,e),...t})}function h({className:e,...t}){return(0,_.jsx)(`div`,{"data-slot":`swipe-action-content`,className:d(`relative -translate-x-(--swipe-offset) touch-pan-y in-data-swiping:transition-none transition-transform duration-200`,e),...t})}var g,_,v,y;function b(){return(b=t((()=>{u(),g=e(o(),1),_=s(),v=80,y=8})))()}function x({disabled:e,fullSwipeThreshold:t,onAsk:n,onDelete:r,onOpen:i}){return(0,C.jsxs)(f,{className:`w-80`,disabled:e,fullSwipeThreshold:t,onFullSwipe:n,children:[(0,C.jsx)(m,{className:`pl-1`,children:(0,C.jsx)(l,{className:`h-10 flex-1 rounded-lg bg-destructive/10 in-data-full-swipe:bg-destructive in-data-full-swipe:text-destructive-foreground text-destructive hover:bg-destructive/15 hover:text-destructive`,onClick:r,variant:`ghost`,children:`Delete`})}),(0,C.jsx)(h,{children:(0,C.jsx)(l,{className:`w-full justify-start`,onClick:i,variant:`ghost`,children:`Water plan`})})]})}async function S(e,t,...n){let r=D.setup(),i=k(e),{right:a,top:o}=i.getBoundingClientRect(),s=({x:e,y:t=0})=>({clientX:a-20+e,clientY:o+10+t}),c=t===`finger`?`TouchA`:`MouseLeft`,l=t===`finger`?`TouchA`:void 0;await r.pointer([{coords:s({x:0}),keys:`[${c}>]`,target:i},...n.map(e=>({coords:s(e),pointerName:l,target:i})),{coords:s(n.at(-1)??{x:0}),keys:`[/${c}]`,target:i}])}var C,w,T,E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V,H,U,W;function G(){return(G=t((()=>{r(),a(),c(),b(),C=s(),n(),{expect:w,fireEvent:T,fn:E,userEvent:D}=__STORYBOOK_MODULE_TEST__,O=i.meta({args:{onAsk:E(),onDelete:E(),onOpen:E()},component:x,globals:{viewport:{value:`mobile`}},parameters:{docs:{description:{component:`Swipe a part of the way to show the action, or past a threshold to run it. A tap on the row closes it.`}}}}),k=e=>e.getByRole(`button`,{name:`Water plan`}),A=e=>e.queryByRole(`button`,{name:`Delete`}),j=O.story({play:async({args:e,canvas:t})=>{await w(A(t)).toBeNull(),await S(t,`finger`,{x:-20},{x:-60}),await w(A(t)).toBeVisible(),await w(e.onOpen).not.toHaveBeenCalled(),await D.click(t.getByRole(`button`,{name:`Delete`})),await w(e.onDelete).toHaveBeenCalledOnce(),await w(e.onAsk).not.toHaveBeenCalled()}}),M=O.story({play:async({args:e,canvas:t})=>{await S(t,`mouse`,{x:-20},{x:-60}),await w(A(t)).toBeVisible(),await w(e.onOpen).not.toHaveBeenCalled()}}),N=O.story({play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-240}),await w(e.onAsk).toHaveBeenCalledOnce(),await w(A(t)).toBeNull()}}),P=O.story({play:async({args:e,canvas:t})=>{await S(t,`mouse`,{x:-20},{x:-240}),await w(e.onAsk).toHaveBeenCalledOnce(),await w(A(t)).toBeNull(),await w(e.onOpen).not.toHaveBeenCalled()}}),F=O.story({play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-124}),await w(e.onAsk).not.toHaveBeenCalled(),await w(A(t)).toBeVisible()}}),I=O.story({play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-132}),await w(e.onAsk).toHaveBeenCalledOnce(),await w(A(t)).toBeNull()}}),L=O.story({play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-200},{x:-124}),await w(e.onAsk).not.toHaveBeenCalled(),await w(A(t)).toBeVisible()}}),R=O.story({args:{fullSwipeThreshold:.7},play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-200}),await w(e.onAsk).not.toHaveBeenCalled(),await S(t,`finger`,{x:-60},{x:-150}),await w(e.onAsk).toHaveBeenCalledOnce()}}),z=O.story({play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-30}),await w(A(t)).toBeNull(),await S(t,`finger`,{x:-100},{x:0}),await w(A(t)).toBeNull(),await w(e.onOpen).not.toHaveBeenCalled()}}),B=O.story({play:async({args:e,canvas:t})=>{for(let n of[`finger`,`mouse`])await S(t,n,{x:-20},{x:-60}),await w(A(t)).toBeVisible(),await S(t,n),await w(A(t)).toBeNull(),await w(e.onOpen).not.toHaveBeenCalled();await D.click(k(t)),await w(e.onOpen).toHaveBeenCalledOnce()}}),V=O.story({play:async({args:e,canvas:t})=>{let n=k(t),r={clientY:10,isPrimary:!0,pointerId:2};await T.pointerDown(n,{...r,clientX:200}),await T.pointerMove(n,{...r,clientX:170}),await T.pointerUp(n,{...r,clientX:170}),n.focus(),await D.keyboard(`{Enter}`),await w(e.onOpen).toHaveBeenCalledOnce()}}),H=O.story({play:async({canvas:e})=>{await S(e,`finger`,{x:-5,y:20},{x:-200,y:40}),await w(A(e)).toBeNull()}}),U=O.story({args:{disabled:!0},play:async({args:e,canvas:t})=>{await S(t,`finger`,{x:-20},{x:-240}),await w(A(t)).toBeNull(),await w(e.onAsk).not.toHaveBeenCalled()}}),W=[`Finger`,`Mouse`,`FullSwipe`,`FullSwipeWithAMouse`,`BelowTheThreshold`,`AboveTheThreshold`,`BackBelowTheThreshold`,`OwnThreshold`,`ShortSwipe`,`TapToClose`,`KeyboardAfterASwipe`,`Scroll`,`Disabled`],j.input.parameters={...j.input.parameters,docs:{...j.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await expect(action(canvas)).toBeNull();
    await swipe(canvas, "finger", { x: -20 }, { x: -60 });
    await expect(action(canvas)).toBeVisible();
    await expect(args.onOpen).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    await expect(args.onDelete).toHaveBeenCalledOnce();
    await expect(args.onAsk).not.toHaveBeenCalled();
  },
})`,...j.input.parameters?.docs?.source},description:{story:`A part of the way shows the action, which can be tapped.`,...j.input.parameters?.docs?.description}}},M.input.parameters={...M.input.parameters,docs:{...M.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "mouse", { x: -20 }, { x: -60 });
    await expect(action(canvas)).toBeVisible();
    // The click that ends a swipe doesn't open the page.
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
})`,...M.input.parameters?.docs?.source}}},N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -240 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
    await expect(action(canvas)).toBeNull();
  },
})`,...N.input.parameters?.docs?.source},description:{story:`Past the threshold, it runs the action and closes.`,...N.input.parameters?.docs?.description}}},P.input.parameters={...P.input.parameters,docs:{...P.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "mouse", { x: -20 }, { x: -240 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
    await expect(action(canvas)).toBeNull();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
})`,...P.input.parameters?.docs?.source}}},F.input.parameters={...F.input.parameters,docs:{...F.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    // The row is 320 pixels wide, and the threshold is at 128.
    await swipe(canvas, "finger", { x: -20 }, { x: -124 });
    await expect(args.onAsk).not.toHaveBeenCalled();
    await expect(action(canvas)).toBeVisible();
  },
})`,...F.input.parameters?.docs?.source},description:{story:`A swipe that ends just below the threshold only shows the action.`,...F.input.parameters?.docs?.description}}},I.input.parameters={...I.input.parameters,docs:{...I.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -132 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
    await expect(action(canvas)).toBeNull();
  },
})`,...I.input.parameters?.docs?.source}}},L.input.parameters={...L.input.parameters,docs:{...L.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -200 }, { x: -124 });
    await expect(args.onAsk).not.toHaveBeenCalled();
    await expect(action(canvas)).toBeVisible();
  },
})`,...L.input.parameters?.docs?.source},description:{story:`Someone who changes their mind goes back below the threshold.`,...L.input.parameters?.docs?.description}}},R.input.parameters={...R.input.parameters,docs:{...R.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { fullSwipeThreshold: 0.7 },
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -200 });
    await expect(args.onAsk).not.toHaveBeenCalled();
    await swipe(canvas, "finger", { x: -60 }, { x: -150 });
    await expect(args.onAsk).toHaveBeenCalledOnce();
  },
})`,...R.input.parameters?.docs?.source},description:{story:`A row can ask for a longer swipe.`,...R.input.parameters?.docs?.description}}},z.input.parameters={...z.input.parameters,docs:{...z.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -30 });
    await expect(action(canvas)).toBeNull();
    await swipe(canvas, "finger", { x: -100 }, { x: 0 });
    await expect(action(canvas)).toBeNull();
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
})`,...z.input.parameters?.docs?.source},description:{story:`Less than half the way, or back again, leaves the row as it was.`,...z.input.parameters?.docs?.description}}},B.input.parameters={...B.input.parameters,docs:{...B.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    for (const pointer of ["finger", "mouse"] as const) {
      await swipe(canvas, pointer, { x: -20 }, { x: -60 });
      await expect(action(canvas)).toBeVisible();
      await swipe(canvas, pointer);
      await expect(action(canvas)).toBeNull();
      await expect(args.onOpen).not.toHaveBeenCalled();
    }
    await userEvent.click(page(canvas));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
})`,...B.input.parameters?.docs?.source},description:{story:`A tap on an open row closes it. The next one opens the page.`,...B.input.parameters?.docs?.description}}},V.input.parameters={...V.input.parameters,docs:{...V.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas }) => {
    const target = page(canvas);
    const finger = { clientY: 10, isPrimary: true, pointerId: 2 };
    await fireEvent.pointerDown(target, { ...finger, clientX: 200 });
    await fireEvent.pointerMove(target, { ...finger, clientX: 170 });
    await fireEvent.pointerUp(target, { ...finger, clientX: 170 });
    target.focus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
})`,...V.input.parameters?.docs?.source},description:{story:`A browser may send no click after a swipe. The keyboard's still counts.`,...V.input.parameters?.docs?.description}}},H.input.parameters={...H.input.parameters,docs:{...H.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    await swipe(canvas, "finger", { x: -5, y: 20 }, { x: -200, y: 40 });
    await expect(action(canvas)).toBeNull();
  },
})`,...H.input.parameters?.docs?.source},description:{story:`A finger that goes down scrolls the page, also when it then turns.`,...H.input.parameters?.docs?.description}}},U.input.parameters={...U.input.parameters,docs:{...U.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { disabled: true },
  play: async ({ args, canvas }) => {
    await swipe(canvas, "finger", { x: -20 }, { x: -240 });
    await expect(action(canvas)).toBeNull();
    await expect(args.onAsk).not.toHaveBeenCalled();
  },
})`,...U.input.parameters?.docs?.source},description:{story:`While someone drags the row to another place, it can't be swiped.`,...U.input.parameters?.docs?.description}}}})))()}G();export{I as AboveTheThreshold,L as BackBelowTheThreshold,F as BelowTheThreshold,U as Disabled,j as Finger,N as FullSwipe,P as FullSwipeWithAMouse,V as KeyboardAfterASwipe,M as Mouse,R as OwnThreshold,H as Scroll,z as ShortSwipe,B as TapToClose,W as __namedExportsOrder};