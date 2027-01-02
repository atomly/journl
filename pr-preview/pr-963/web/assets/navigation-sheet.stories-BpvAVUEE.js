import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-cVXcgnHS.js";import{n as i,t as a}from"./preview-BZkP7aMU.js";import{t as o}from"./react-BGJ90fIb.js";import{s}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as c,t as l}from"./dist-CMoagn0a.js";import{r as u,t as d}from"./button-DLjJxd3K.js";import{a as f,i as p,n as m,r as h,s as g,t as ee}from"./drawer-B1C1SbV_.js";import{n as te,t as ne}from"./createLucideIcon-D1mkzGBb.js";import{a as re,i as ie,o as ae,t as oe}from"./tree-drag-D_l87B5R.js";import{n as se,t as ce}from"./x-CQk9KQM2.js";import{a as _,i as le,n as ue,r as de}from"./sidebar-Bf_Xmp2x.js";import{n as fe,t as pe}from"./utils-Dmva8Ia4.js";import{i as me,n as he,r as ge}from"./workspace-tabs-BLq7DQi0.js";import{r as _e,t as ve}from"./use-shell-viewport-Difig2ft.js";var v,y;function ye(){return(ye=t((()=>{te(),v={name:`menu`,size:24,node:[[`path`,{d:`M4 5h16`,key:`1tepv9`}],[`path`,{d:`M4 12h16`,key:`1lakjw`}],[`path`,{d:`M4 19h16`,key:`1djgab`}]]},v.node,y=ne(v)})))()}function be({className:e,disabled:t=!1,fullSwipeThreshold:n=.4,onFullSwipe:r,style:i,...a}){let[o,s]=b.useState(0),[c,u]=b.useState(!1),[d,f]=b.useState(!1),p=b.useRef(null),m=b.useRef(!1);t&&o>0&&s(0);function h(e){p.current=null,u(!1),f(!1),s(e)}function g(e){let r=p.current;if(r?.pointerId!==e.pointerId)return;if(t){h(0);return}let i=e.currentTarget.clientWidth,a=r.from+r.x-e.clientX,o=Math.min(i,Math.max(0,a));return{aside:o,full:o>=i*n,start:r}}return(0,x.jsx)(`div`,{...a,"data-slot":`swipe-action`,"data-base-ui-swipe-ignore":`x`,"data-full-swipe":d||void 0,"data-state":o>0?`open`:`closed`,"data-swiping":c||void 0,className:l(`relative overflow-hidden`,e),style:{"--swipe-offset":`${o}px`,...i},onPointerDown:e=>{m.current=!1,e.isPrimary&&e.button===0&&(xe(e.target)||(p.current={from:o,pointerId:e.pointerId,swiping:!1,x:e.clientX,y:e.clientY}))},onPointerMove:e=>{let t=g(e);if(!t)return;let{aside:n,full:r,start:i}=t;if(!i.swiping){let t=Math.abs(e.clientX-i.x),n=Math.abs(e.clientY-i.y);if(Math.max(t,n)<C)return;if(n>=t){p.current=null;return}i.swiping=!0,u(!0),e.pointerType===`mouse`&&e.currentTarget.setPointerCapture(e.pointerId)}s(n),f(r)},onPointerUp:e=>{let t=g(e);if(!t)return;let{aside:n,full:i,start:a}=t;if(m.current=a.swiping||a.from>0,!a.swiping)return h(0);h(!i&&n>S/2?S:0),i&&r()},onPointerCancel:e=>{let t=p.current;t?.pointerId===e.pointerId&&h(t.from)},onClickCapture:e=>{if(xe(e.target))return;let t=m.current&&e.detail>0;m.current=!1,(t||o!==0)&&(e.preventDefault(),e.stopPropagation(),t||s(0))}})}function xe(e){return e instanceof Element&&e.closest(`[data-slot=swipe-action-reveal]`)!==null}function Se({className:e,...t}){return(0,x.jsx)(`div`,{"data-slot":`swipe-action-reveal`,className:l(`in-data-[state=closed]:invisible absolute inset-y-0 right-0 flex w-[max(5rem,var(--swipe-offset))] items-center justify-end overflow-hidden`,e),...t})}function Ce({className:e,...t}){return(0,x.jsx)(`div`,{"data-slot":`swipe-action-content`,className:l(`relative -translate-x-(--swipe-offset) touch-pan-y in-data-swiping:transition-none transition-transform duration-200`,e),...t})}var b,x,S,C;function w(){return(w=t((()=>{c(),b=e(o(),1),x=s(),S=80,C=8})))()}function we({material:e=`paper`,className:t,...n}){return(0,T.jsx)(`div`,{"data-slot":`surface`,"data-material":e,className:l(`rounded-3xl border border-border text-foreground`,t),...n})}var T;function E(){return(E=t((()=>{c(),T=s()})))()}function Te({children:e,footer:t}){let{openMobile:n,setOpenMobile:r}=_();return(0,D.jsx)(ee,{open:n,onOpenChange:r,showSwipeHandle:!0,children:(0,D.jsxs)(h,{"data-sidebar":`sidebar`,"data-slot":`sidebar`,"data-mobile":`true`,id:O,className:pe(`h-[calc(100dvh-72px)] max-h-none bg-sidebar text-base text-sidebar-foreground shadow-lg [--drawer-bleed-background:var(--sidebar)] data-[swipe-direction=down]:rounded-t-[18px]`,`*:data-[slot=drawer-swipe-handle]:mt-[5px] *:data-[slot=drawer-swipe-handle]:after:w-8! *:data-[slot=drawer-swipe-handle]:after:bg-slate-400`,`[--peek:0px] [--stack-step:0] data-nested-drawer-open:h-[calc(100dvh-72px)]! data-nested-drawer-open:brightness-100 *:data-[slot=drawer-content]:opacity-100!`,`min-[701px]:-translate-1/2 min-[701px]:inset-x-auto! min-[701px]:top-1/2! min-[701px]:bottom-auto! min-[701px]:left-1/2! min-[701px]:h-[min(754px,calc(100dvh-48px))]! min-[701px]:w-[560px] min-[701px]:max-w-[calc(100vw-48px)] min-[701px]:*:data-[slot=drawer-swipe-handle]:hidden min-[701px]:[--bleed:0px]`),finalFocus:()=>document.querySelector(`header [data-sidebar="trigger"]`),children:[(0,D.jsx)(we,{material:`glass`,className:`shrink-0 rounded-none border-0 px-4 min-[701px]:border-b`,children:(0,D.jsx)(p,{className:`sr-only min-[701px]:not-sr-only min-[701px]:flex min-[701px]:min-h-[78px] min-[701px]:justify-center min-[701px]:p-0 min-[701px]:pr-16 min-[701px]:text-left!`,children:(0,D.jsx)(f,{className:`font-semibold text-lg min-[701px]:text-2xl`,children:`Notebook navigation`})})}),(0,D.jsx)(`div`,{"data-shell-navigation-body":!0,className:`min-h-0 w-full flex-1 overflow-auto px-0 min-[701px]:px-3`,children:e}),t,(0,D.jsx)(m,{"aria-label":`Close navigation`,render:(0,D.jsx)(d,{variant:`ghost`,size:`icon`,className:`absolute top-5 right-3 size-11 rounded-full min-[701px]:top-3`}),children:(0,D.jsx)(ce,{})})]})})}function Ee(){let{openMobile:e,setOpenMobile:t}=_(),n=_e();return(0,D.jsx)(d,{"data-sidebar":`trigger`,disabled:!n,variant:`ghost`,size:`icon`,"aria-controls":O,"aria-expanded":e,"aria-label":`Toggle Sidebar`,className:`size-11 touch-manipulation rounded-full min-[701px]:hidden`,onClick:()=>t(!0),children:(0,D.jsx)(y,{className:`size-5`})})}var D,O;function k(){return(k=t((()=>{u(),g(),le(),E(),fe(),ye(),se(),ve(),D=s(),O=`notebook-navigation`})))()}function De({name:e}){let{handleProps:t,isDragging:n,itemProps:r,rowProps:i}=re({edgeId:e,item:{kind:`page`,nodeId:e},label:e,parentNodeId:null});return(0,N.jsx)(`li`,{...r,children:(0,N.jsx)(`div`,{...i,children:(0,N.jsxs)(be,{disabled:n,onFullSwipe:I(),children:[(0,N.jsx)(Se,{children:`Delete`}),(0,N.jsx)(Ce,{...t,className:`px-4 py-3`,children:e})]})})})}function Oe({count:e}){let{ref:t}=ae({indent:12,openFolders:{},parentNodeId:null,setFolderOpen:I()});return(0,N.jsx)(ue,{ref:t,"aria-label":`Pages`,className:`mx-0 px-0`,children:Array.from({length:e},(e,t)=>(0,N.jsx)(De,{name:`Page ${t+1}`},`page-${t+1}`))})}function ke({count:e,onDrop:t,onReorder:n}){return(0,N.jsxs)(de,{children:[(0,N.jsx)(oe,{onDrop:t,children:(0,N.jsx)(Te,{footer:(0,N.jsx)(ge,{children:(0,N.jsx)(he,{currentId:`Personal`,items:[`Personal`,`Work`].map(e=>({href:`#${e}`,icon:`Star`,id:e,name:e})),onReorder:n,onSelect:I()})}),children:(0,N.jsx)(Oe,{count:e})})}),(0,N.jsx)(`header`,{children:(0,N.jsx)(Ee,{})})]})}async function A(){await R.click(V()),await z(()=>P(H()).toBeVisible()),await z(()=>P(H()).not.toHaveAttribute(`data-starting-style`)),await z(()=>P(H()?.getAnimations()).toHaveLength(0))}async function j(){await z(()=>P(H()).toBeNull()),await z(()=>P(V()).toHaveFocus())}async function M(e){let t=e.getBoundingClientRect(),n={x:t.left+t.width/2,y:t.top+t.height/2},r=n,i=()=>new Touch({clientX:r.x,clientY:r.y,identifier:1,target:e}),a=async t=>{let n={clientX:r.x,clientY:r.y},a=i(),o=t===`Up`?[]:[a];await F[`pointer${t}`](e,{...n,isPrimary:!0,pointerId:2,pointerType:`touch`}),await F[U[t]](e,{changedTouches:[a],touches:o})};return await a(`Down`),{lift:()=>a(`Up`),slide:async(e,t)=>{let i=r;for(let o of[.25,.5,.75,1])r={x:i.x+(n.x+e-i.x)*o,y:i.y+(n.y+t-i.y)*o},await a(`Move`)},touch:i}}var N,P,F,I,L,R,z,B,V,H,U,W,G,K,q,J,Y,X,Z,Q,$,Ae;function je(){return(je=t((()=>{r(),le(),w(),ie(),me(),a(),k(),N=s(),n(),{expect:P,fireEvent:F,fn:I,screen:L,userEvent:R,waitFor:z}=__STORYBOOK_MODULE_TEST__,B=i.meta({args:{count:40,onDrop:I(),onReorder:I()},component:ke,globals:{viewport:{value:`mobile`}}}),V=()=>L.getByRole(`button`,{name:`Toggle Sidebar`}),H=()=>L.queryByRole(`dialog`,{name:`Notebook navigation`}),U={Down:`touchStart`,Move:`touchMove`,Up:`touchEnd`},W=e=>L.getByText(e),G=()=>H()?.getBoundingClientRect().top,K=B.story({play:async()=>{await A(),await R.click(L.getByRole(`button`,{name:`Close navigation`})),await j(),await A(),await R.keyboard(`{Escape}`),await j()}}),q=B.story({play:async()=>{await A();let e=G()??0,t=await M(W(`Page 2`));await t.slide(0,200),await P(G()).toBeGreaterThan(e+150),await t.slide(0,500),await t.lift(),await j()}}),J=B.story({args:{count:3},play:async()=>{await A();let e=await M(W(`Page 2`));await e.slide(0,500),await e.lift(),await j()}}),Y=B.story({play:async()=>{await A();let e=G();W(`Page 20`).scrollIntoView();let t=await M(W(`Page 22`));await t.slide(0,300),await P(G()).toBe(e),await t.lift(),await P(H()).toBeVisible()}}),X=B.story({play:async()=>{await A();let e=G(),t=await M(W(`Page 2`));await t.slide(-70,30),await P(G()).toBe(e),await t.lift(),await P(W(`Page 2`).parentElement?.querySelector(`[data-slot=swipe-action-reveal]`)).toBeVisible(),await P(G()).toBe(e)}}),Z=B.story({play:async({args:e})=>{await A();let t=G(),n=await M(W(`Page 2`)),r=()=>document.querySelector(`[data-slot="tree-drag-label"]`);await z(()=>P(r()).toHaveTextContent(`Page 2`)),await n.slide(0,160),await P(G()).toBe(t),await n.lift(),await z(()=>P(e.onDrop).toHaveBeenCalledOnce()),await P(H()).toBeVisible()}}),Q=B.story({play:async({args:e})=>{await A();let t=await M(W(`Page 2`)),n=()=>document.querySelector(`[data-slot="tree-drag-label"]`);await z(()=>P(n()).toHaveTextContent(`Page 2`));let r=W(`Page 6`),i={clientX:20,clientY:20,identifier:2,target:r};await F.touchEnd(r,{changedTouches:[new Touch(i)],touches:[t.touch()]}),await P(n()).toHaveTextContent(`Page 2`),await t.slide(0,160),await t.lift(),await z(()=>P(e.onDrop).toHaveBeenCalledOnce())}}),$=B.story({play:async({args:e})=>{await A();let t=G(),n=L.getByRole(`link`,{name:`Personal`}),{height:r,left:i,top:a,width:o}=n.getBoundingClientRect(),s=await M(n),c=()=>document.querySelector(`.journl-workspace-lifted`);await z(()=>P(c()).toBeVisible()),await s.slide(o,6),await z(()=>{let e=c()?.getBoundingClientRect(),t=(e?.left??0)+(e?.width??0)/2;P(Math.abs(t-(i+o*1.5))).toBeLessThan(6),P(Math.abs((e?.top??0)-a)).toBeLessThan(r/2)}),await P(G()).toBe(t),await s.lift(),await z(()=>P(e.onReorder).toHaveBeenCalledWith([`Work`,`Personal`]))}}),Ae=[`Buttons`,`PullTheList`,`PullAShortList`,`ScrolledList`,`SwipeAPage`,`DragAPage`,`SecondFinger`,`DragAWorkspace`],K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await open();
    await userEvent.click(
      screen.getByRole("button", { name: "Close navigation" }),
    );
    await expectClosed();
    await open();
    await userEvent.keyboard("{Escape}");
    await expectClosed();
  },
})`,...K.input.parameters?.docs?.source},description:{story:`A button in the header opens it, and gets the focus back.`,...K.input.parameters?.docs?.description}}},q.input.parameters={...q.input.parameters,docs:{...q.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await open();
    const before = top() ?? 0;
    const finger = await touch(page("Page 2"));
    await finger.slide(0, 200);
    await expect(top()).toBeGreaterThan(before + 150);
    await finger.slide(0, 500);
    await finger.lift();
    await expectClosed();
  },
})`,...q.input.parameters?.docs?.source},description:{story:`Pulled down from the first pages of the list, it follows and closes.`,...q.input.parameters?.docs?.description}}},J.input.parameters={...J.input.parameters,docs:{...J.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { count: 3 },
  play: async () => {
    await open();
    const finger = await touch(page("Page 2"));
    await finger.slide(0, 500);
    await finger.lift();
    await expectClosed();
  },
})`,...J.input.parameters?.docs?.source},description:{story:`A list that is shorter than the sheet can be pulled too.`,...J.input.parameters?.docs?.description}}},Y.input.parameters={...Y.input.parameters,docs:{...Y.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await open();
    const before = top();
    page("Page 20").scrollIntoView();
    const finger = await touch(page("Page 22"));
    await finger.slide(0, 300);
    await expect(top()).toBe(before);
    await finger.lift();
    await expect(sheet()).toBeVisible();
  },
})`,...Y.input.parameters?.docs?.source},description:{story:`Further down in the list, a finger scrolls it and the sheet stays.`,...Y.input.parameters?.docs?.description}}},X.input.parameters={...X.input.parameters,docs:{...X.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async () => {
    await open();
    const before = top();
    const finger = await touch(page("Page 2"));
    await finger.slide(-70, 30);
    await expect(top()).toBe(before);
    await finger.lift();
    await expect(
      page("Page 2").parentElement?.querySelector(
        "[data-slot=swipe-action-reveal]",
      ),
    ).toBeVisible();
    await expect(top()).toBe(before);
  },
})`,...X.input.parameters?.docs?.source},description:{story:`A finger that goes to the side shows "Delete", also when it goes down a bit.`,...X.input.parameters?.docs?.description}}},Z.input.parameters={...Z.input.parameters,docs:{...Z.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await open();
    const before = top();
    const finger = await touch(page("Page 2"));
    const label = () => document.querySelector('[data-slot="tree-drag-label"]');
    await waitFor(() => expect(label()).toHaveTextContent("Page 2"));
    await finger.slide(0, 160);
    await expect(top()).toBe(before);
    await finger.lift();
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
    await expect(sheet()).toBeVisible();
  },
})`,...Z.input.parameters?.docs?.source},description:{story:`A page that is held first moves in the list, and the sheet stays.`,...Z.input.parameters?.docs?.description}}},Q.input.parameters={...Q.input.parameters,docs:{...Q.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await open();
    const finger = await touch(page("Page 2"));
    const label = () => document.querySelector('[data-slot="tree-drag-label"]');
    await waitFor(() => expect(label()).toHaveTextContent("Page 2"));
    const other = page("Page 6");
    const point = { clientX: 20, clientY: 20, identifier: 2, target: other };
    await fireEvent.touchEnd(other, {
      changedTouches: [new Touch(point)],
      touches: [finger.touch()],
    });
    await expect(label()).toHaveTextContent("Page 2");
    await finger.slide(0, 160);
    await finger.lift();
    await waitFor(() => expect(args.onDrop).toHaveBeenCalledOnce());
  },
})`,...Q.input.parameters?.docs?.source},description:{story:`A second finger elsewhere on the screen doesn't drop the page.`,...Q.input.parameters?.docs?.description}}},$.input.parameters={...$.input.parameters,docs:{...$.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args }) => {
    await open();
    const before = top();
    const icon = screen.getByRole("link", { name: "Personal" });
    const { height, left, top: y, width } = icon.getBoundingClientRect();
    const finger = await touch(icon);
    const lifted = () => document.querySelector(".journl-workspace-lifted");
    await waitFor(() => expect(lifted()).toBeVisible());
    await finger.slide(width, 6);
    await waitFor(() => {
      const box = lifted()?.getBoundingClientRect();
      const x = (box?.left ?? 0) + (box?.width ?? 0) / 2;
      expect(Math.abs(x - (left + width * 1.5))).toBeLessThan(6);
      expect(Math.abs((box?.top ?? 0) - y)).toBeLessThan(height / 2);
    });
    await expect(top()).toBe(before);
    await finger.lift();
    await waitFor(() =>
      expect(args.onReorder).toHaveBeenCalledWith(["Work", "Personal"]),
    );
  },
})`,...$.input.parameters?.docs?.source},description:{story:`A workspace that is held stays under the finger, and the sheet stays.`,...$.input.parameters?.docs?.description}}}})))()}je();export{K as Buttons,Z as DragAPage,$ as DragAWorkspace,J as PullAShortList,q as PullTheList,Y as ScrolledList,Q as SecondFinger,X as SwipeAPage,Ae as __namedExportsOrder};