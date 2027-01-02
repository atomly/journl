import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-DmsHt6zn.js";import{s as a}from"./chunk-2VFCK2OC-CbYPBViT.js";import{a as o,i as s,n as c,o as l,r as u,t as d}from"./reference-views-fdZ0Z9bZ.js";import"./reference-B9oN0oqX.js";import"./document-editor-CE4hUDqG.js";import{a as f,i as p,n as m,o as h,r as g,t as _}from"./use-editor-W4Khy8Fk.js";import{n as v,t as y}from"./definition-DYaSeLr9.js";function b({known:e}){let t=u(),{editor:n}=m({definition:v,editable:!1,extensions:[t.extension],initialBlocks:[{content:[{styles:{},text:`Buy soil for `,type:`text`},{props:T,type:`contentReference`},{styles:{},text:` before the weekend.`,type:`text`}],id:`sentence`,type:`paragraph`},{id:`card`,props:T,type:`referenceCard`}]}),r=e&&{items:[{preview:e,target:{documentId:C,kind:`document`}}],readAt:0};return(0,x.jsx)(o.Provider,{value:w,children:(0,x.jsx)(s.Provider,{value:r,children:(0,x.jsxs)(f,{editor:n,className:`journl-document-editor mx-auto max-w-2xl p-8`,children:[(0,x.jsx)(g,{}),(0,x.jsx)(d,{store:t})]})})})}var x,S,C,w,T,E,D,O,k,A,j,M,N,P,F,I;function L(){return(L=e((()=>{n(),p(),h(),_(),y(),i(),l(),c(),x=a(),t(),{expect:S}=__STORYBOOK_MODULE_TEST__,C=`garden`,w={loadEmbedContent:()=>new Promise(()=>{}),loadPreview:()=>new Promise(()=>{}),openTarget:()=>{},resolveUrl:()=>new Promise(()=>{})},T={blockId:``,documentId:C,label:``,resolutionToken:``,targetKind:`document`,url:``,version:1},E=r.meta({component:b,parameters:{docs:{description:{component:`What a note shows for its references in the first frame, before any preview has loaded.`}}},tags:[`ai-generated`]}),D=E.story({args:{known:{href:`/pages/garden`,kind:`page`,status:`ready`,title:`Small balcony garden`}},play:async({canvas:e})=>{await S(await e.findAllByText(`Small balcony garden`)).toHaveLength(2)}}),O=E.story({play:async({canvasElement:e,canvas:t})=>{await t.findAllByText(`Referenced note`),await S(e.querySelector(`.content-reference`)).toHaveAttribute(`data-keeps-width`)}}),k=E.story({args:{known:{status:`unavailable`,unavailableReason:`target-unavailable`}},play:async({canvas:e})=>{await S(await e.findAllByText(`Referenced note`)).toHaveLength(2)}}),A={globals:{theme:`dark`}},j={globals:{viewport:{value:`mobile`}}},M=D.extend(A),N=O.extend(A),P=k.extend(A),F=O.extend(j),I=[`NameKnown`,`NameUnknown`,`NotAvailable`,`DarkNameKnown`,`DarkNameUnknown`,`DarkNotAvailable`,`PhoneNameUnknown`],D.input.parameters={...D.input.parameters,docs:{...D.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    known: {
      href: "/pages/garden",
      kind: "page",
      status: "ready",
      title: "Small balcony garden",
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findAllByText("Small balcony garden"),
    ).toHaveLength(2);
  },
})`,...D.input.parameters?.docs?.source},description:{story:`The name came with the note. Only the excerpt of a card still loads.`,...D.input.parameters?.docs?.description}}},O.input.parameters={...O.input.parameters,docs:{...O.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvasElement, canvas }) => {
    await canvas.findAllByText("Referenced note");
    await expect(
      canvasElement.querySelector(".content-reference"),
    ).toHaveAttribute("data-keeps-width");
  },
})`,...O.input.parameters?.docs?.source},description:{story:`A link that was just pasted. The chip keeps this width once it has a name.`,...O.input.parameters?.docs?.description}}},k.input.parameters={...k.input.parameters,docs:{...k.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    known: {
      status: "unavailable",
      unavailableReason: "target-unavailable",
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findAllByText("Referenced note")).toHaveLength(2);
  },
})`,...k.input.parameters?.docs?.source},description:{story:`The note was deleted, or belongs to someone else.`,...k.input.parameters?.docs?.description}}},M.input.parameters={...M.input.parameters,docs:{...M.input.parameters?.docs,source:{originalSource:`NameKnown.extend(dark)`,...M.input.parameters?.docs?.source}}},N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`NameUnknown.extend(dark)`,...N.input.parameters?.docs?.source}}},P.input.parameters={...P.input.parameters,docs:{...P.input.parameters?.docs,source:{originalSource:`NotAvailable.extend(dark)`,...P.input.parameters?.docs?.source}}},F.input.parameters={...F.input.parameters,docs:{...F.input.parameters?.docs,source:{originalSource:`NameUnknown.extend(phone)`,...F.input.parameters?.docs?.source}}}})))()}L();export{M as DarkNameKnown,N as DarkNameUnknown,P as DarkNotAvailable,D as NameKnown,O as NameUnknown,k as NotAvailable,F as PhoneNameUnknown,I as __namedExportsOrder};