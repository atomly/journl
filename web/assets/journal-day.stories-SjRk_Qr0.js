import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-DmsHt6zn.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as o,t as s}from"./note-menus-B-GiTlvj.js";import{n as c,t as l}from"./utils-Dmva8Ia4.js";import{n as u,t as d}from"./next-link-Bs6JAJlh.js";import"./document-editor-CE4hUDqG.js";import"./journal-DFH9ZAQH.js";import{Ar as f,Mr as p,dn as m,fn as h,pn as g}from"./mount-editor-DZas2L4f.js";import{a as _,i as v,n as y,o as b,r as x,t as S}from"./use-editor-W4Khy8Fk.js";import{n as C,t as w}from"./definition-DYaSeLr9.js";import{r as T,t as E}from"./journal-date-BsKSNVkL.js";import{o as D}from"./journal-dates-pcP0G80g.js";function O(e,t,n){if(e.defaultPrevented||e.button!==0||!e.isPrimary)return;let{target:r}=e;if(!(r instanceof Element)||r.closest(k)||n&&r.closest(n)||!t||t.isDestroyed||!t.isEditable)return;if(t.isEmpty){t.commands.focus(`start`);return}let{doc:i,tr:a}=t.state,o=f.findFrom(i.resolve(0),1,!0)?m(t.view,e.clientY):h(i);o&&(t.view.dispatch(a.setSelection(o)),requestAnimationFrame(()=>{t.isDestroyed||t.view.focus()}))}var k;function A(){return(A=e((()=>{p(),g(),k=`a,button,input,textarea,select,[contenteditable],[role="button"],[data-tiptap-controls]`})))()}function j({className:e,date:t,editor:n,...r}){return(0,N.jsx)(`section`,{"aria-label":T(t),"data-journal-day":t,"data-journal-entry":!0,"data-reading-surface":!0,onPointerDown:e=>O(e,n.current,`[data-journal-backlinks]`),className:l(`journal-column journal-day`,e),...r})}function M({children:e,className:t,date:n,href:r,onOpen:i,today:a,...o}){return(0,N.jsxs)(`div`,{className:l(`journal-day-heading`,t),...o,children:[(0,N.jsxs)(`div`,{className:`min-w-0 flex-1`,children:[(0,N.jsxs)(`p`,{children:[D(n),n===a&&` · Today`,n>a&&` · Upcoming`]}),(0,N.jsx)(`h2`,{className:`journl-editor-title`,children:(0,N.jsx)(d,{href:r,onClick:e=>{e.metaKey||e.ctrlKey||e.shiftKey||(e.preventDefault(),i())},children:T(n)})})]}),(0,N.jsx)(`div`,{className:`-my-1 pointer-coarse:size-11 size-10 shrink-0`,"data-journal-day-actions":!0,children:e})]})}var N;function P(){return(P=e((()=>{A(),c(),u(),E(),N=a()})))()}function F({date:e,text:t=``}){let{editor:n}=y({definition:C,initialBlocks:[{content:t,id:e,type:`paragraph`}]});return(0,I.jsxs)(j,{date:e,editor:{current:n??void 0},children:[(0,I.jsx)(M,{date:e,href:`#${e}`,onOpen:V,today:`2026-12-24`,children:t&&(0,I.jsx)(s,{exploreHref:`#explore`,onConvert:R(),onMove:R()})}),(0,I.jsx)(_,{className:`journl-document-editor`,editor:n,children:(0,I.jsx)(x,{className:`better-editor-tiptap-host`})})]})}var I,L,R,z,B,V,H,U,W,G,K,q;function J(){return(J=e((()=>{n(),v(),b(),S(),w(),o(),i(),P(),I=a(),t(),{expect:L,fn:R,userEvent:z,waitFor:B}=__STORYBOOK_MODULE_TEST__,V=R(),H=r.meta({component:F}),U={globals:{viewport:{value:`mobile`}}},W=H.story({args:{date:`2026-12-14`},play:async({canvas:e})=>{let t=e.getByRole(`region`,{name:`December 14, 2026`}),n=await e.findByRole(`textbox`);await L(n).not.toHaveFocus();let{bottom:r,left:i}=t.getBoundingClientRect(),a={clientX:i+15,clientY:r-5},o=document.elementFromPoint(a.clientX,a.clientY);if(!o)throw Error(`The day is not on screen`);await L(n).not.toContainElement(o instanceof HTMLElement?o:null),await z.pointer({coords:a,keys:`[MouseLeft]`,target:o}),await B(()=>L(n).toHaveFocus())}}),G=H.story({args:{date:`2026-12-24`,text:`Sowed the beans`},play:async({canvas:e})=>{await z.click(e.getByRole(`link`,{name:`December 24, 2026`})),await L(V).toHaveBeenCalled()}}),K=H.story({args:{date:`2026-09-23`},...U,play:async({canvas:e})=>{let[t,n]=e.getAllByRole(`heading`);if(!t||!n)throw Error(`A day is missing`);let r=Number.parseFloat(getComputedStyle(t).lineHeight);await L(Math.round(t.clientHeight/r)).toBe(1),await L(n.clientHeight).toBe(t.clientHeight),await L(n.clientWidth).toBe(t.clientWidth)},render:({date:e})=>(0,I.jsxs)(I.Fragment,{children:[(0,I.jsx)(F,{date:e}),(0,I.jsx)(F,{date:`2027-09-23`,text:`Sowed the beans`})]})}),q=[`Empty`,`Written`,`LongDateOnPhone`],W.input.parameters={...W.input.parameters,docs:{...W.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { date: "2026-12-14" },
  play: async ({ canvas }) => {
    const day = canvas.getByRole("region", { name: "December 14, 2026" });
    const editor = await canvas.findByRole("textbox");
    await expect(editor).not.toHaveFocus();
    const { bottom, left } = day.getBoundingClientRect();
    const place = { clientX: left + 15, clientY: bottom - 5 };
    const target = document.elementFromPoint(place.clientX, place.clientY);
    if (!target) throw new Error("The day is not on screen");
    await expect(editor).not.toContainElement(
      target instanceof HTMLElement ? target : null,
    );
    await userEvent.pointer({ coords: place, keys: "[MouseLeft]", target });
    await waitFor(() => expect(editor).toHaveFocus());
  },
})`,...W.input.parameters?.docs?.source},description:{story:`A press below the only line of an empty day starts writing.`,...W.input.parameters?.docs?.description}}},G.input.parameters={...G.input.parameters,docs:{...G.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { date: "2026-12-24", text: "Sowed the beans" },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("link", { name: "December 24, 2026" }),
    );
    await expect(onOpen).toHaveBeenCalled();
  },
})`,...G.input.parameters?.docs?.source}}},K.input.parameters={...K.input.parameters,docs:{...K.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { date: "2026-09-23" },
  ...phone,
  play: async ({ canvas }) => {
    const [empty, written] = canvas.getAllByRole("heading");
    if (!empty || !written) throw new Error("A day is missing");
    const lineHeight = Number.parseFloat(getComputedStyle(empty).lineHeight);
    await expect(Math.round(empty.clientHeight / lineHeight)).toBe(1);
    await expect(written.clientHeight).toBe(empty.clientHeight);
    await expect(written.clientWidth).toBe(empty.clientWidth);
  },
  render: ({ date }) => (
    <>
      <Day date={date} />
      <Day date="2027-09-23" text="Sowed the beans" />
    </>
  ),
})`,...K.input.parameters?.docs?.source},description:{story:`A long date stays on one line. The menu that comes with writing moves nothing.`,...K.input.parameters?.docs?.description}}}})))()}J();export{W as Empty,K as LongDateOnPhone,G as Written,q as __namedExportsOrder};