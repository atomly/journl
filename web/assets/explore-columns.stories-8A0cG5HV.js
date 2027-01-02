import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-DmsHt6zn.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{n as o,t as s}from"./utils-Dmva8Ia4.js";function c({children:e,className:t,map:n,preview:r,previewClassName:i,previewLabel:a}){return(0,l.jsx)(`div`,{className:`@container min-w-0`,children:(0,l.jsxs)(`div`,{className:s(`grid min-w-0 @2xl:grid-cols-[minmax(0,1fr)_20rem] @2xl:grid-rows-[auto_1fr] gap-5`,t),children:[(0,l.jsx)(`div`,{className:`min-w-0`,children:n}),(0,l.jsx)(`aside`,{"aria-label":a,className:s(`@2xl:sticky @2xl:col-start-2 @2xl:row-span-2 @2xl:row-start-1 hidden min-w-0 @2xl:self-start @2xl:overflow-auto rounded-2xl border md:block`,i),children:r}),e&&(0,l.jsx)(`div`,{className:`min-w-0 space-y-5`,children:e})]})})}var l;function u(){return(u=e((()=>{o(),l=a()})))()}function d({room:e}){return(0,f.jsx)(`div`,{style:{width:e},children:(0,f.jsx)(c,{map:(0,f.jsx)(`section`,{"aria-label":`Map`,className:`h-80 rounded-2xl border p-4`,children:`Map`}),preview:(0,f.jsx)(`p`,{className:`p-5`,children:`Preview of the selected note`}),previewLabel:`Preview`,children:(0,f.jsx)(`section`,{"aria-label":`Notes`,className:`rounded-2xl border p-4`,children:`Notes of the thread`})})})}var f,p,m,h,g,_;function v(){return(v=e((()=>{n(),i(),u(),f=a(),t(),{expect:p}=__STORYBOOK_MODULE_TEST__,m=r.meta({component:d,globals:{viewport:{value:`desktop`}}}),h=m.story({args:{room:888},play:async({canvas:e})=>{let t=e.getByRole(`region`,{name:`Map`}),n=e.getByRole(`complementary`,{name:`Preview`});await p(n.getBoundingClientRect().left).toBeGreaterThan(t.getBoundingClientRect().right)}}),g=m.story({args:{room:472},play:async({canvas:e})=>{let[t,n,r]=[e.getByRole(`region`,{name:`Map`}),e.getByRole(`complementary`,{name:`Preview`}),e.getByRole(`region`,{name:`Notes`})].map(e=>e.getBoundingClientRect());await p(t?.width).toBe(472),await p(n?.top).toBeGreaterThan(t?.bottom??1/0),await p(r?.top).toBeGreaterThan(n?.bottom??1/0)}}),_=[`Wide`,`Narrow`],h.input.parameters={...h.input.parameters,docs:{...h.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { room: 888 },
  play: async ({ canvas }) => {
    const map = canvas.getByRole("region", { name: "Map" });
    const aside = canvas.getByRole("complementary", { name: "Preview" });
    await expect(aside.getBoundingClientRect().left).toBeGreaterThan(
      map.getBoundingClientRect().right,
    );
  },
})`,...h.input.parameters?.docs?.source},description:{story:`As with the chat closed: the preview is beside the map and the notes.`,...h.input.parameters?.docs?.description}}},g.input.parameters={...g.input.parameters,docs:{...g.input.parameters?.docs,source:{originalSource:`meta.story({
  args: { room: 472 },
  play: async ({ canvas }) => {
    const [map, aside, notes] = [
      canvas.getByRole("region", { name: "Map" }),
      canvas.getByRole("complementary", { name: "Preview" }),
      canvas.getByRole("region", { name: "Notes" }),
    ].map((part) => part.getBoundingClientRect());
    await expect(map?.width).toBe(472);
    await expect(aside?.top).toBeGreaterThan(
      map?.bottom ?? Number.POSITIVE_INFINITY,
    );
    await expect(notes?.top).toBeGreaterThan(
      aside?.bottom ?? Number.POSITIVE_INFINITY,
    );
  },
})`,...g.input.parameters?.docs?.source},description:{story:`As with the sidebar and the chat open on 1280 pixels: one below the other.`,...g.input.parameters?.docs?.description}}}})))()}v();export{g as Narrow,h as Wide,_ as __namedExportsOrder};