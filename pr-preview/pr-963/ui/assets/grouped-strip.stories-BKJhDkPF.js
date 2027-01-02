import{a as e,n as t}from"./rolldown-runtime-sJBDdmOt.js";import{D as n,E as r}from"./emotion-cVXcgnHS.js";import{n as i,t as a}from"./preview-zKY7CwhN.js";import{t as o}from"./react-BGJ90fIb.js";import{s}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as c,t as l}from"./button-B0obWBHS.js";import{n as u,t as d}from"./dist-BsOty10S.js";import{n as f,t as p}from"./slider-BaR7AV-H.js";function m(e,t,n=`smooth`){e?.scrollTo({behavior:n,left:t*e.clientWidth})}function h(e){return e.clientWidth?Math.round(e.scrollLeft/e.clientWidth):0}function g({"aria-label":e,children:t,className:n,free:r=!1,group:i,groupSize:a,ref:o,...s}){let c=_.useRef(null),l=o??c,[u,f]=_.useState(0),g=_.Children.toArray(t),b=Math.ceil(g.length/a),x=b>1?b*a-g.length:0;return _.useLayoutEffect(()=>{m(l.current,i,`instant`)},[i,l]),_.useEffect(()=>{let e=l.current;if(!e||b<2)return;let t=0,n=n=>{n.ctrlKey||Math.abs(n.deltaX)>Math.abs(n.deltaY)||(n.preventDefault(),n.timeStamp<t||(t=n.timeStamp+y,m(e,h(e)+Math.sign(n.deltaY))))};return e.addEventListener(`wheel`,n,{passive:!1}),()=>e.removeEventListener(`wheel`,n)},[b,l]),(0,v.jsxs)(`div`,{"data-slot":`grouped-strip`,"data-base-ui-swipe-ignore":!0,className:d(`flex min-w-0 flex-col items-center [--item-size:2rem]`,n),...s,children:[(0,v.jsxs)(`div`,{ref:l,"data-slot":`grouped-strip-items`,className:d(`relative flex w-full max-w-[calc(var(--visible)*var(--item-size))] overflow-x-auto overscroll-x-contain [scrollbar-width:none]`,!r&&`snap-x snap-mandatory`),onScroll:e=>f(h(e.currentTarget)),style:{"--spare":x/2,"--visible":Math.min(a,Math.max(1,g.length))},children:[g.map((e,t)=>(0,v.jsx)(`div`,{className:d(`shrink-0 grow-0 basis-[calc(100%/var(--visible))]`,t%a===0&&`snap-start`,x>0&&t===(b-1)*a&&`ml-[calc(100%/var(--visible)*var(--spare))] scroll-ml-[calc(var(--item-size)*var(--spare))]`),children:e},_.isValidElement(e)?e.key:t)),x>0&&(0,v.jsx)(`span`,{"aria-hidden":!0,className:`shrink-0 grow-0 basis-[calc(100%/var(--visible)*var(--spare))]`})]}),b>1&&(0,v.jsx)(p,{"aria-label":e,className:`relative top-px flex h-3.5 items-center max-[701px]:top-[5px] max-[701px]:h-4.5 max-[701px]:[--dot:6px] max-[701px]:[--pitch:14px] max-[701px]:data-dragging:[--dot:8px] max-[701px]:data-dragging:[--pitch:20px]`,max:b-1,onValueChange:(e,{reason:t})=>{let n=l.current;if(!n)return;let r=t===`keyboard`?`instant`:`smooth`;m(n,Array.isArray(e)?e[0]:e,r),f(h(n))},value:u,variant:`dots`})]})}var _,v,y;function b(){return(b=t((()=>{f(),u(),_=e(o(),1),v=s(),y=260})))()}function x({count:e,start:t}){let[n,r]=(0,S.useState)(t);return(0,C.jsxs)(`div`,{className:`w-60`,children:[(0,C.jsx)(g,{"aria-label":`Groups of letters`,className:`[--item-size:44px]`,group:n,groupSize:4,children:[...`ABCDEFGHIJKLM`].slice(0,e).map(e=>(0,C.jsx)(l,{className:`w-full`,variant:`ghost`,children:e},e))}),(0,C.jsx)(l,{onClick:()=>r(1),children:`Show the second group`})]})}var S,C,w,T,E,D,O,k,A,j,M,N,P,F,I;function L(){return(L=t((()=>{r(),S=o(),a(),c(),b(),C=s(),n(),{expect:w,fireEvent:T,waitFor:E}=__STORYBOOK_MODULE_TEST__,D=i.meta({args:{count:9,start:0},component:x}),O=e=>e.getBoundingClientRect(),k=e=>{let t=e.closest(`[data-slot=grouped-strip-items]`);if(!t)throw Error(`Missing the strip`);return t},A=e=>E(()=>w(Math.abs(O(e).left-O(k(e)).left)).toBeLessThan(2)),j=D.story({play:async({canvas:e,userEvent:t})=>{let n=t=>e.getByRole(`button`,{name:t});await A(n(`A`)),await t.click(n(`Show the second group`)),await A(n(`E`));let r=e.getByRole(`slider`,{name:`Groups of letters`});await E(()=>w(r).toHaveAttribute(`aria-valuetext`,`2 of 3`)),r.focus(),await t.keyboard(`{Home}`),await A(n(`A`))}}),M=D.story({args:{count:12},play:async({canvas:e,userEvent:t})=>{let n=e.getByRole(`slider`,{name:`Groups of letters`});n.focus(),await t.keyboard(`{ArrowRight}{ArrowRight}`),await w(n).toHaveAttribute(`aria-valuetext`,`3 of 3`),await A(e.getByRole(`button`,{name:`I`}))}}),N=D.story({args:{count:10,start:2},play:async({canvas:e})=>{let t=e.getByRole(`button`,{name:`I`}),n=e.getByRole(`button`,{name:`J`}),r=O(k(t));await E(()=>w(Math.abs(O(t).left-r.left-(r.right-O(n).right))).toBeLessThan(2)),await w(O(t).left).toBeGreaterThan(r.left+30)}}),P=D.story({play:async({canvas:e})=>{let t=e.getByRole(`button`,{name:`E`});await T.wheel(t,{deltaY:120}),await A(t)}}),F=D.story({args:{count:3},play:async({canvas:e})=>{await w(e.queryByRole(`slider`)).toBeNull()}}),I=[`ShowAGroup`,`ArrowKeys`,`LastGroup`,`Wheel`,`OneGroup`],j.input.parameters={...j.input.parameters,docs:{...j.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    const letter = (name: string) => canvas.getByRole("button", { name });
    await expectFirst(letter("A"));
    await userEvent.click(letter("Show the second group"));
    await expectFirst(letter("E"));
    const dots = canvas.getByRole("slider", { name: "Groups of letters" });
    await waitFor(() =>
      expect(dots).toHaveAttribute("aria-valuetext", "2 of 3"),
    );
    dots.focus();
    await userEvent.keyboard("{Home}");
    await expectFirst(letter("A"));
  },
})`,...j.input.parameters?.docs?.source},description:{story:`The dots and the page around it can show a group.`,...j.input.parameters?.docs?.description}}},M.input.parameters={...M.input.parameters,docs:{...M.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { count: 12 },
  play: async ({ canvas, userEvent }) => {
    const dots = canvas.getByRole("slider", { name: "Groups of letters" });
    dots.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(dots).toHaveAttribute("aria-valuetext", "3 of 3");
    await expectFirst(canvas.getByRole("button", { name: "I" }));
  },
})`,...M.input.parameters?.docs?.source},description:{story:`Two quick presses of an arrow key go two groups further.`,...M.input.parameters?.docs?.description}}},N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { count: 10, start: 2 },
  play: async ({ canvas }) => {
    const first = canvas.getByRole("button", { name: "I" });
    const last = canvas.getByRole("button", { name: "J" });
    const around = box(strip(first));
    await waitFor(() =>
      expect(
        Math.abs(
          box(first).left - around.left - (around.right - box(last).right),
        ),
      ).toBeLessThan(2),
    );
    await expect(box(first).left).toBeGreaterThan(around.left + 30);
  },
})`,...N.input.parameters?.docs?.source},description:{story:`A last group that isn't full is in the middle.`,...N.input.parameters?.docs?.description}}},P.input.parameters={...P.input.parameters,docs:{...P.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas }) => {
    const letter = canvas.getByRole("button", { name: "E" });
    await fireEvent.wheel(letter, { deltaY: 120 });
    await expectFirst(letter);
  },
})`,...P.input.parameters?.docs?.source},description:{story:`One turn of the wheel goes one group further.`,...P.input.parameters?.docs?.description}}},F.input.parameters={...F.input.parameters,docs:{...F.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { count: 3 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("slider")).toBeNull();
  },
})`,...F.input.parameters?.docs?.source},description:{story:`One group needs no dots.`,...F.input.parameters?.docs?.description}}}})))()}L();export{M as ArrowKeys,N as LastGroup,F as OneGroup,j as ShowAGroup,P as Wheel,I as __namedExportsOrder};